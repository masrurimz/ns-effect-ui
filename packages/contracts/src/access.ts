import {
  Forbidden,
  NotFound,
  hierarchy,
  model,
  placement,
  subjectId,
} from "@ns-effect-ui/domain";
import type {
  DatabaseError,
  ConditionValue,
  ActionContextFor,
  ActionName,
  ActionResourceName,
  Decision,
  Grants,
  NoContextAction,
  ResourceValue,
  ScopeFilter,
  WriteAction,
  WriteOrCreateAction,
} from "@ns-effect-ui/domain";
import { Context, Effect, Layer } from "effect";

import { InviteRejected } from "./invite-rejected.ts";

export type Model = typeof model;

export type Config = Model["config"];

export interface Ref<R extends string = string> {
  readonly type: R;
  readonly id: string;
  readonly hierarchy?: string;
}

export type Authorized<R extends string = string> = ResourceValue & {
  readonly type: R;
};

export interface ResourceFacts {
  readonly placements: readonly string[];
  readonly ownerId?: string;
  readonly facts?: ResourceValue["facts"];
}

export type FactStore = Readonly<Record<string, ResourceFacts>>;

export type WriteContext<A extends ActionName<Config>> =
  ActionContextFor<Config, A> extends undefined
    ? undefined
    : ActionContextFor<Config, A>;

export interface WriteManyContext {
  readonly approvalId?: string;
}

export { InviteRejected } from "./invite-rejected.ts";

export interface WriteChange {
  readonly after: unknown;
  readonly id: string;
}

export interface AccessService {
  readonly require: <A extends ActionName<Config>>(
    action: A,
    ref: Ref<ActionResourceName<Config, A>>
  ) => Effect.Effect<
    Authorized<ActionResourceName<Config, A>>,
    Forbidden | NotFound | DatabaseError
  >;
  readonly write: <A extends WriteOrCreateAction<Config>, E, P, T, R>(
    action: A,
    ref: Ref<ActionResourceName<Config, A>>,
    context: WriteContext<A>,
    payload: P,
    body: (
      resource: Authorized<ActionResourceName<Config, A>>,
      payload: P
    ) => Effect.Effect<T, E, R>
  ) => Effect.Effect<T, Forbidden | NotFound | DatabaseError | E, R>;
  readonly writeMany: <A extends WriteAction<Config>, P, E, R>(
    action: A,
    refs: {
      readonly ids: readonly string[];
    },
    context: WriteManyContext | undefined,
    payload: P,
    body: (
      before: readonly Authorized<Config["actions"][A]["on"]>[],
      payload: P
    ) => Effect.Effect<readonly WriteChange[], E, R>
  ) => Effect.Effect<readonly WriteChange[], Forbidden | DatabaseError | E, R>;
  readonly filter: <A extends NoContextAction<Config>>(
    action: A
  ) => Effect.Effect<ScopeFilter<Config, A>>;
  readonly check: (
    items: readonly {
      readonly action: ActionName<Config>;
      readonly ref: Ref;
      readonly context?: ConditionValue;
    }[]
  ) => Effect.Effect<readonly Decision[], DatabaseError>;
  readonly acceptInvite: (input: {
    readonly email: string;
    readonly tokenHash: string;
    readonly userId: string;
  }) => Effect.Effect<void, InviteRejected | DatabaseError>;
  readonly grants: Effect.Effect<Grants>;
}

export class Access extends Context.Service<Access, AccessService>()(
  "contracts/Access"
) {
  static layerTest(grants: Grants, facts: FactStore): Layer.Layer<Access> {
    const resolve = <R extends string>(ref: Ref<R>): Authorized<R> => {
      const keyed = facts[`${ref.type}:${ref.id}`] ?? facts[ref.id];

      const base = {
        facts: keyed?.facts ?? {},
        hierarchy: hierarchy(ref.hierarchy ?? "ledger"),
        id: ref.id,
        placements: (keyed?.placements ?? []).map((item) =>
          placement(ref.hierarchy ?? "ledger", item)
        ),
        type: ref.type,
      };

      return keyed?.ownerId === undefined
        ? base
        : { ...base, ownerId: subjectId(keyed.ownerId) };
    };

    const deny = (
      resource: ResourceValue,
      decision: Decision | undefined
    ): Effect.Effect<never, Forbidden | NotFound> => {
      const readAction = model.readActionFor(resource.type);

      const [secondPass] =
        readAction === undefined
          ? []
          : model.check(grants, [{ action: readAction, resource }]);

      if (secondPass?.allowed === true) {
        return Effect.fail(
          new Forbidden({
            decisionId: grants.version,
            message: "Forbidden",
            rules: decision?.reasons ?? ["no_grant"],
          })
        );
      }

      return Effect.fail(
        new NotFound({ id: resource.id, resourceType: resource.type })
      );
    };

    const checkOne = <A extends ActionName<Config>>(
      action: A,
      ref: Ref<ActionResourceName<Config, A>>,
      context?: ConditionValue
    ): Effect.Effect<
      Authorized<ActionResourceName<Config, A>>,
      Forbidden | NotFound
    > =>
      Effect.gen(function* run() {
        const resource = resolve(ref);

        const [decision] = model.check(grants, [{ action, context, resource }]);

        if (decision?.allowed === true) {
          return resource;
        }

        return yield* deny(resource, decision);
      });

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
    > =>
      Effect.gen(function* run() {
        const ids = [...new Set(refs.ids)];

        const resourceType: Config["actions"][A]["on"] =
          model.config.actions[action].on;

        const before = ids.map((id) => resolve({ id, type: resourceType }));

        const changed = yield* body(before, payload);
        const changedIds = new Set(changed.map((change) => change.id));
        const missing = ids.filter((id) => !changedIds.has(id));

        if (missing.length > 0) {
          return yield* new Forbidden({
            decisionId: grants.version,
            message: `Forbidden: ${missing.length} of ${ids.length} rows refused`,
            rules: [
              `bulk:requested:${ids.length}`,
              `bulk:missing:${missing.length}`,
            ],
          });
        }

        return changed;
      });

    const service: AccessService = {
      acceptInvite: () =>
        Effect.fail(new InviteRejected({ reason: "invite-not-found" })),
      check: (items) =>
        Effect.succeed(
          model.check(
            grants,
            items.map((item) => ({
              action: item.action,
              context: item.context,
              resource: resolve(item.ref),
            }))
          )
        ),
      filter: (action) => Effect.succeed(model.scopeFilter(grants, action)),
      grants: Effect.succeed(grants),
      require: (action, ref) =>
        Effect.gen(function* run() {
          return yield* checkOne(action, ref);
        }),
      write: (action, ref, context, payload, body) =>
        Effect.gen(function* run() {
          const resource = yield* checkOne(action, ref, context);

          return yield* body(resource, payload);
        }),
      writeMany,
    };

    return Layer.succeed(Access, service);
  }
}
