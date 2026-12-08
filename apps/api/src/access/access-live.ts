import { Access, InviteRejected } from "@ns-effect-ui/contracts";
import type {
  Authorized,
  WriteChange,
  WriteManyContext,
} from "@ns-effect-ui/contracts";
import {
  AccessRepo,
  Database,
  accessDecisions,
  currentTenantId,
} from "@ns-effect-ui/db";
import {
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
  WriteAction,
} from "@ns-effect-ui/domain";
import { Data, DateTime, Effect, Layer, Option, Result } from "effect";
import { SecureRandom } from "effect/crypto";

import { CurrentSubject } from "./current-subject.ts";
import { DenialRecorder } from "./request-context.ts";

type Config = typeof model.config;

interface AuditEntry {
  readonly actChain?: readonly string[] | undefined;
  readonly actorId?: string | undefined;
  readonly after?: unknown;
  readonly approvalId?: string | undefined;
  readonly action: string;
  readonly before?: unknown;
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

const tenantMissing = () =>
  new DatabaseError({
    cause: new Error("tenant context missing"),
  });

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

    const withTenant = <A, E, R>(
      tenantId: string | undefined,
      effect: Effect.Effect<A, E, R>
    ): Effect.Effect<A, DatabaseError | E, R> =>
      tenantId === undefined
        ? Effect.fail(tenantMissing())
        : db.withTenant(tenantId, effect);

    const insertAudit = Effect.fn("access.audit")(function* insertAudit(
      entries: readonly AuditEntry[]
    ) {
      if (entries.length === 0) {
        return yield* Effect.void;
      }

      const tenantId = yield* currentTenantId(db).pipe(
        Effect.mapError(toDatabaseError)
      );

      if (tenantId === undefined) {
        return yield* Effect.fail(tenantMissing());
      }

      const rows = yield* Effect.all(
        entries.map((entry) =>
          random.uuidV4().pipe(
            Effect.map((id) => ({
              actChain: entry.actChain === undefined ? [] : [...entry.actChain],
              action: entry.action,
              actorId: entry.actorId ?? entry.subjectId,
              after: entry.after ?? null,
              approvalId: entry.approvalId ?? null,
              before: entry.before ?? null,
              decision: entry.decision,
              id,
              reasons: [...entry.reasons],
              resourceId: entry.resourceId,
              resourceType: entry.resourceType,
              subjectId: entry.subjectId,
              tenantId,
            }))
          )
        )
      );

      yield* db
        .insert(accessDecisions)
        .values(rows)
        .pipe(Effect.mapError(toDatabaseError));

      return yield* Effect.void;
    });

    const compileForSubject = Effect.fn("access.compileForSubject")(
      function* compileForSubject(subject: Grants["subject"]) {
        const delegations =
          subject.type === "Agent"
            ? yield* repo.loadDelegations(subject.id)
            : [];

        const ownerId =
          subject.type === "Agent" ? subject.delegatingUserId : subject.id;

        const seats = yield* repo.loadSeats(ownerId, true);
        const overrides = yield* repo.loadOverrides(seats, true);
        const now = yield* DateTime.now;

        return model.compileGrants(
          seats,
          overrides,
          now,
          subject,
          delegations[0]
        );
      }
    );

    const currentSubject = yield* CurrentSubject;
    const { subject, tenantId } = currentSubject;

    const grants = yield* db.withTenant(tenantId, compileForSubject(subject));

    const recordAudits = Effect.fn("access.recordAudits")(
      function* recordAudits(entries: readonly AuditEntry[]) {
        const recorder = yield* Effect.serviceOption(DenialRecorder);

        if (Option.isSome(recorder)) {
          for (const entry of entries) {
            yield* recorder.value.record(entry);
          }

          return yield* Effect.void;
        }

        yield* withTenant(tenantId, insertAudit(entries));

        return yield* Effect.void;
      }
    );

    const writeMany = <A extends WriteAction<Config>, P, E, R>(
      action: A,
      refs: { readonly ids: readonly string[] },
      _context: WriteManyContext | undefined,
      payload: P,
      body: (
        before: readonly Authorized<Config["actions"][A]["on"]>[],
        payload: P
      ) => Effect.Effect<readonly WriteChange[], E, R>
    ): Effect.Effect<
      readonly WriteChange[],
      Forbidden | DatabaseError | E,
      R
    > => {
      const ids = [...new Set(refs.ids)];
      const scope = model.scopeFilter(grants, action);

      const resourceType: Config["actions"][A]["on"] =
        model.config.actions[action].on;

      const reasons = scope.grants.map(grantReason);

      return withTenant(
        tenantId,
        Effect.gen(function* writeRows() {
          const lockedGrants = yield* compileForSubject(grants.subject);

          const beforeRows = yield* repo.loadFactsLocked(
            ids.map((id) => ({ id, type: resourceType }))
          );

          const beforeById = new Map(
            beforeRows.map((resource) => [resource.id, resource])
          );

          const missingBefore = ids.filter((id) => !beforeById.has(id));

          if (missingBefore.length > 0) {
            const bulk = [
              `bulk:requested:${ids.length}`,
              `bulk:missing:${missingBefore.length}`,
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
                message: `Forbidden: ${missingBefore.length} of ${ids.length} rows refused`,
                rules: bulk,
              }),
            });
          }

          const denied = beforeRows.filter(
            (resource) => !evaluate(lockedGrants, action, resource).allowed
          );

          if (denied.length > 0) {
            const bulk = [
              `bulk:requested:${ids.length}`,
              `bulk:missing:${denied.length}`,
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
                message: `Forbidden: ${denied.length} of ${ids.length} rows refused`,
                rules: bulk,
              }),
            });
          }

          const before: readonly Authorized<Config["actions"][A]["on"]>[] =
            beforeRows.map((resource) => ({
              ...resource,
              type: resourceType,
            }));

          const changed = yield* body(before, payload);
          const changedIds = new Set(changed.map((change) => change.id));
          const missing = ids.filter((id) => !changedIds.has(id));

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
            changed.map((change): AuditEntry => ({
              action,
              after: change.after,
              before: beforeById.get(change.id) ?? null,
              decision: "allow",
              reasons,
              resourceId: change.id,
              resourceType,
              subjectId: subjectUserId(grants.subject),
            }))
          );

          return changed;
        })
      ).pipe(
        Effect.catchIf(
          (error): error is RowsRefused => error instanceof RowsRefused,
          (refused) =>
            Effect.gen(function* recordRefused() {
              yield* recordAudits(refused.entries);

              return yield* refused.failure;
            })
        )
      );
    };

    const assignActionByRole = {
      chair: "org.seat.assign_chair",
      member: "org.seat.assign_member",
      officer: "org.seat.assign_officer",
    } as const;

    const assignActionForRole = (roleKey: string) => {
      switch (roleKey) {
        case "chair": {
          return assignActionByRole.chair;
        }

        case "member": {
          return assignActionByRole.member;
        }

        case "officer": {
          return assignActionByRole.officer;
        }

        default: {
          return null;
        }
      }
    };

    const acceptInvite = (input: {
      readonly email: string;
      readonly tokenHash: string;
      readonly userId: string;
    }) =>
      Effect.gen(function* acceptInviteEffect() {
        const invite = Option.getOrUndefined(
          yield* repo.lookupInvite(input.tokenHash)
        );

        if (invite === undefined) {
          return yield* new InviteRejected({ reason: "invite-not-found" });
        }

        return yield* db.withTenant(
          invite.tenantId,
          Effect.gen(function* acceptLocked() {
            const lockedInvite = yield* repo.lockInviteForAccept(invite.id);

            if (lockedInvite === null || lockedInvite === undefined) {
              return yield* new InviteRejected({ reason: "invite-not-found" });
            }

            const now = yield* DateTime.now;
            const nowMs = DateTime.toEpochMillis(now);
            const expiresAt = lockedInvite.expiresAt.getTime();
            const usedAt = lockedInvite.usedAt?.getTime();
            const revokedAt = lockedInvite.revokedAt?.getTime();

            if (
              revokedAt !== undefined ||
              usedAt !== undefined ||
              expiresAt <= nowMs ||
              lockedInvite.email !== input.email ||
              lockedInvite.invitedBy === input.userId
            ) {
              return yield* new InviteRejected({
                reason: "invite-rejected",
              });
            }

            const inviterSeats = yield* repo.loadSeats(
              lockedInvite.invitedBy,
              true
            );

            const inviterOverrides = yield* repo.loadOverrides(
              inviterSeats,
              true
            );

            const inviterGrants = model.compileGrants(
              inviterSeats,
              inviterOverrides,
              now,
              userSubject(lockedInvite.invitedBy)
            ) satisfies Grants;

            const orgFacts = yield* repo.loadFactsLocked([
              { id: lockedInvite.targetOrgId, type: "Org" },
            ]);

            if (orgFacts.length === 0) {
              return yield* new InviteRejected({
                reason: "invite-target-missing",
              });
            }

            const assignAction = assignActionForRole(lockedInvite.roleKey);

            if (assignAction === null) {
              return yield* new InviteRejected({
                reason: "invite-role-unknown",
              });
            }

            const context =
              assignAction === "org.seat.assign_member"
                ? { targetUserId: input.userId }
                : undefined;

            for (const resource of orgFacts) {
              const inviteDecision = evaluate(
                inviterGrants,
                "org.invite",
                resource
              );

              const assignDecision = evaluate(
                inviterGrants,
                assignAction,
                resource,
                context
              );

              if (!inviteDecision.allowed || !assignDecision.allowed) {
                return yield* new InviteRejected({
                  reason: "invite-not-allowed",
                });
              }
            }

            const seatId = yield* random
              .uuidV4()
              .pipe(Effect.map((id) => `seat-${id}`));

            const inserted = yield* repo.insertSeat({
              id: seatId,
              orgId: lockedInvite.targetOrgId,
              roleKey: lockedInvite.roleKey,
              tenantId: lockedInvite.tenantId,
              userId: input.userId,
            });

            const [seat] = inserted;

            yield* repo.recordDecision({
              actChain: [],
              action: assignAction,
              actorId: input.userId,
              after: {
                roleKey: lockedInvite.roleKey,
                seatId: seat?.id ?? seatId,
              },
              approvalId: undefined,
              before: null,
              decision: "allow",
              id: yield* random.uuidV4(),
              reasons: ["invite:accepted"],
              resourceId: lockedInvite.targetOrgId,
              resourceType: "Org",
              subjectId: input.userId,
            });
            yield* repo.markInviteUsed(lockedInvite.id);

            return yield* Effect.void;
          })
        );
      });

    const service: Access["Service"] = {
      acceptInvite,
      check: (items) =>
        withTenant(
          tenantId,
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

            const decisions = items.map((item) =>
              evaluate(
                grants,
                item.action,
                byKey.get(`${item.ref.type}:${item.ref.id}`) ??
                  placeholder(item.ref.id, item.ref.type),
                item.context
              )
            );

            const audits: AuditEntry[] = [];

            for (const [index, item] of items.entries()) {
              const decision = decisions[index];

              if (decision !== undefined && !decision.allowed) {
                audits.push(
                  denial(
                    item.action,
                    subjectUserId(grants.subject),
                    item.ref,
                    decision.reasons
                  )
                );
              } else if (decision?.allowed && grants.subject.type === "Agent") {
                audits.push({
                  action: item.action,
                  decision: "allow",
                  reasons: decision.reasons,
                  resourceId: item.ref.id,
                  resourceType: item.ref.type,
                  subjectId: subjectUserId(grants.subject),
                });
              }
            }

            yield* recordAudits(audits);

            return decisions;
          })
        ),
      filter: (action) => Effect.succeed(model.scopeFilter(grants, action)),
      grants: Effect.succeed(grants),
      require: (action, ref) =>
        withTenant(
          tenantId,
          Effect.gen(function* requireResource() {
            const [loaded] = yield* repo.loadFacts([
              { hierarchy: ref.hierarchy, id: ref.id, type: ref.type },
            ]);

            const resource = loaded ?? placeholder(ref.id, ref.type);
            const decision = evaluate(grants, action, resource);

            if (decision.allowed) {
              if (grants.subject.type === "Agent") {
                yield* recordAudits([
                  {
                    action,
                    decision: "allow",
                    reasons: decision.reasons,
                    resourceId: ref.id,
                    resourceType: ref.type,
                    subjectId: subjectUserId(grants.subject),
                  },
                ]);
              }

              return authorized(resource, ref);
            }

            yield* recordAudits([
              denial(
                action,
                subjectUserId(grants.subject),
                ref,
                decision.reasons
              ),
            ]);

            return yield* denyError(grants, resource, decision);
          })
        ),
      write: (action, ref, context, payload, body) =>
        Effect.gen(function* writeResource() {
          const outcome = yield* withTenant(
            tenantId,
            Effect.gen(function* writeLocked() {
              const lockedGrants = yield* compileForSubject(grants.subject);

              const [loaded] = yield* repo.loadFactsLocked([
                { hierarchy: ref.hierarchy, id: ref.id, type: ref.type },
              ]);

              const resource = loaded ?? placeholder(ref.id, ref.type);

              const decision = evaluate(
                lockedGrants,
                action,
                resource,
                context
              );

              if (!decision.allowed) {
                yield* recordAudits([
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

              const value = yield* body(authorized(resource, ref), payload);

              yield* insertAudit([
                {
                  action,
                  after: value,
                  before: resource,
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
