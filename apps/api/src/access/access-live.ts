import { Access } from "@ns-effect-ui/contracts";
import type { Authorized, WriteManyContext } from "@ns-effect-ui/contracts";
import { AccessRepo, Database, accessDecisions } from "@ns-effect-ui/db";
import {
  CurrentUser,
  DatabaseError,
  DeniedSchema,
  Forbidden,
  NotFound,
  model,
  subjectUserId,
  userSubject,
} from "@ns-effect-ui/domain";
import type {
  ActionName,
  ConditionValue,
  Decision,
  Grants,
  ResourceValue,
  ScopeFilter,
  WriteAction,
} from "@ns-effect-ui/domain";
import { Data, DateTime, Effect, Layer, Result, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlError } from "effect/sql";

type Config = typeof model.config;

interface AuditEntry {
  readonly action: string;
  readonly decision: "allow" | "deny";
  readonly reasons: readonly string[];
  readonly resourceId: string | null;
  readonly resourceType: string;
  readonly subjectId: string;
}

interface ResourceRef {
  readonly id: string;
  readonly type: string;
  readonly hierarchy?: string;
}

class RowsRefused extends Data.TaggedError("RowsRefused")<{
  readonly entries: readonly AuditEntry[];
  readonly failure: Forbidden;
}> {}

const toDatabaseError = (cause: unknown) => new DatabaseError({ cause });

const isSqlError = Schema.is(SqlError.SqlError);

const toTransactionError = <E>(
  error: E | SqlError.SqlError
): E | DatabaseError => (isSqlError(error) ? toDatabaseError(error) : error);

const grantReason = (grant: {
  readonly seatId: string;
  readonly source: string;
}) => `grant:${grant.seatId}:${grant.source}`;

const denial = (
  action: string,
  subjectId: string,
  ref: ResourceRef,
  reasons: readonly string[]
): AuditEntry => ({
  action,
  decision: "deny",
  reasons,
  resourceId: ref.id,
  resourceType: ref.type,
  subjectId,
});

const placeholder = (id: string, type: string): ResourceValue => ({
  facts: {},
  id,
  placements: [],
  type,
});

const authorized = <R extends string>(
  resource: ResourceValue,
  ref: { readonly id: string; readonly type: R }
): Authorized<R> => ({
  ...resource,
  type: ref.type,
});

const denyError = (
  grants: Grants,
  resource: ResourceValue,
  decision: Decision
): Effect.Effect<never, Forbidden | NotFound> => {
  const readAction = model.readActionFor(resource.type);

  const [second] =
    readAction === undefined
      ? []
      : model.check(grants, [{ action: readAction, resource }]);

  if (second?.allowed === true) {
    return Effect.fail(
      new Forbidden({
        decisionId: grants.version,
        message: "Forbidden",
        rules: decision.reasons,
      })
    );
  }

  return Effect.fail(
    new NotFound({ id: resource.id, resourceType: resource.type })
  );
};

const evaluate = (
  grants: Grants,
  action: ActionName<Config>,
  resource: ResourceValue,
  context?: ConditionValue
): Decision => {
  const [decision] = model.check(grants, [{ action, context, resource }]);

  return (
    decision ??
    DeniedSchema.make({
      allowed: false,
      decision: false,
      reasons: ["no_grant"],
    })
  );
};

export const AccessLive = Layer.effect(
  Access,
  Effect.gen(function* buildAccessLive() {
    const repo = yield* AccessRepo;
    const db = yield* Database;
    const random = yield* SecureRandom.SecureRandom;

    const inTransaction = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      db.transaction(() => effect).pipe(Effect.mapError(toTransactionError));

    const insertAudit = Effect.fn("access.audit")(function* insertAudit(
      entries: readonly AuditEntry[]
    ) {
      if (entries.length === 0) {
        return;
      }

      const rows = yield* Effect.all(
        entries.map((entry) =>
          random.uuidV4().pipe(
            Effect.map((id) => ({
              ...entry,
              id,
              reasons: [...entry.reasons],
            }))
          )
        )
      );

      yield* db
        .insert(accessDecisions)
        .values(rows)
        .pipe(Effect.mapError(toDatabaseError));
    });

    const loadGrants = Effect.fn("access.loadGrants")(function* loadGrants(
      userId: string
    ) {
      const [seats, now] = yield* Effect.all([
        repo.loadSeats(userId),
        DateTime.now,
      ]);

      const overrides = yield* repo.loadOverrides(seats);

      const compiled = model.compileGrants(
        seats,
        overrides,
        now,
        userSubject(userId)
      );

      return compiled satisfies Grants;
    });

    const current = yield* CurrentUser;
    const grants = yield* loadGrants(current.id);

    const writeMany = <A extends WriteAction<Config>, P, E, R>(
      action: A,
      refs: { readonly ids: readonly string[] },
      _context: WriteManyContext | undefined,
      payload: P,
      body: (
        scope: ScopeFilter<Config, A>,
        payload: P
      ) => Effect.Effect<readonly string[], E, R>
    ): Effect.Effect<readonly string[], Forbidden | DatabaseError | E, R> => {
      const ids = [...new Set(refs.ids)];
      const scope = model.scopeFilter(grants, action);
      const resourceType = model.config.actions[action].on;
      const reasons = scope.grants.map(grantReason);

      return inTransaction(
        Effect.gen(function* writeRows() {
          const rows = yield* body({ ...scope, ids }, payload);
          const changed = new Set(rows);
          const missing = ids.filter((id) => !changed.has(id));

          if (missing.length > 0) {
            const bulk = [
              `bulk:requested:${ids.length}`,
              `bulk:missing:${missing.length}`,
            ];

            return yield* new RowsRefused({
              entries: [
                {
                  action,
                  decision: "deny",
                  reasons: bulk,
                  resourceId: null,
                  resourceType,
                  subjectId: subjectUserId(grants.subject),
                },
              ],
              failure: new Forbidden({
                decisionId: grants.version,
                message: `Forbidden: ${missing.length} of ${ids.length} rows refused`,
                rules: bulk,
              }),
            });
          }

          yield* insertAudit(
            rows.map((id): AuditEntry => ({
              action,
              decision: "allow",
              reasons,
              resourceId: id,
              resourceType,
              subjectId: subjectUserId(grants.subject),
            }))
          );

          return rows;
        })
      ).pipe(
        Effect.catchIf(
          (error): error is RowsRefused => error instanceof RowsRefused,
          (refused) =>
            insertAudit(refused.entries).pipe(
              Effect.andThen(Effect.fail(refused.failure))
            )
        )
      );
    };

    const service: Access["Service"] = {
      check: (items) =>
        Effect.gen(function* checkItems() {
          const resources = yield* repo.loadFacts(
            items.map((item) => ({ id: item.ref.id, type: item.ref.type }))
          );

          const byKey = new Map(
            resources.map((resource) => [
              `${resource.type}:${resource.id}`,
              resource,
            ])
          );

          return items.map((item) =>
            evaluate(
              grants,
              item.action,
              byKey.get(`${item.ref.type}:${item.ref.id}`) ??
                placeholder(item.ref.id, item.ref.type),
              item.context
            )
          );
        }),
      filter: (action) => Effect.succeed(model.scopeFilter(grants, action)),
      grants: Effect.succeed(grants),
      require: (action, ref) =>
        Effect.gen(function* requireResource() {
          const [loaded] = yield* repo.loadFacts([
            { hierarchy: ref.hierarchy, id: ref.id, type: ref.type },
          ]);

          const resource = loaded ?? placeholder(ref.id, ref.type);
          const decision = evaluate(grants, action, resource);

          if (decision.allowed) {
            return authorized(resource, ref);
          }

          yield* insertAudit([
            denial(
              action,
              subjectUserId(grants.subject),
              ref,
              decision.reasons
            ),
          ]);

          return yield* denyError(grants, resource, decision);
        }),
      write: (action, ref, context, body) =>
        Effect.gen(function* writeResource() {
          const outcome = yield* inTransaction(
            Effect.gen(function* writeLocked() {
              const [loaded] = yield* repo.loadFactsLocked([
                { hierarchy: ref.hierarchy, id: ref.id, type: ref.type },
              ]);

              const resource = loaded ?? placeholder(ref.id, ref.type);
              const decision = evaluate(grants, action, resource, context);

              if (!decision.allowed) {
                yield* insertAudit([
                  denial(
                    action,
                    subjectUserId(grants.subject),
                    ref,
                    decision.reasons
                  ),
                ]);

                return Result.fail(
                  yield* Effect.flip(denyError(grants, resource, decision))
                );
              }

              const value = yield* body(authorized(resource, ref));

              yield* insertAudit([
                {
                  action,
                  decision: "allow",
                  reasons: decision.reasons,
                  resourceId: ref.id,
                  resourceType: ref.type,
                  subjectId: subjectUserId(grants.subject),
                },
              ]);

              return Result.succeed(value);
            })
          );

          if (Result.isFailure(outcome)) {
            return yield* outcome.failure;
          }

          return outcome.success;
        }),
      writeMany,
    };

    return Access.of(service);
  })
);
