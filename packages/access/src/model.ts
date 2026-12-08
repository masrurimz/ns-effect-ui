import type { DateTime } from "effect";
import type * as Schema from "effect/Schema";

import {
  context as contextOperand,
  resource as resourceOperand,
  subject as subjectOperand,
  toCondition,
} from "./condition.ts";
import type {
  Condition,
  ConditionInput,
  ConditionValue,
  OperandBuilder,
} from "./condition.ts";
import {
  canDecision,
  checkDecisions,
  decide as decideWith,
  secondPassDecision,
} from "./decide.ts";
import type { Decision, DecideInput, ResourceValue } from "./decide.ts";
import { compileGrants } from "./grants.ts";
import type { CompiledGrants, Grants, Override, Seat } from "./grants.ts";
import { filterGrants } from "./scope-filter.ts";
import type { ScopeFilter } from "./scope-filter.ts";
import type { Scope } from "./scope.ts";

export type ActionKind = "read" | "write" | "create";

export interface ResourceDef<
  Read extends string = string,
  Owner extends boolean = boolean,
  Facts extends readonly string[] = readonly string[],
> {
  readonly read: Read;
  readonly owner?: Owner;
  readonly facts?: Facts;
}

export interface ActionDef<
  On extends string = string,
  Kind extends ActionKind = ActionKind,
  ContextSchema extends Schema.ConstraintDecoder<ConditionValue> =
    Schema.ConstraintDecoder<ConditionValue>,
> {
  readonly on: On;
  readonly kind: Kind;
  readonly context?: ContextSchema;
}

export interface ModelConfig {
  readonly resources: Record<string, Readonly<ResourceDef>>;
  readonly actions: Record<string, Readonly<ActionDef>>;
  readonly subject?: Schema.Schema<unknown>;
  readonly ceiling: string;
  readonly locked?: readonly string[];
}

export type ModelResources<C extends ModelConfig> = C["resources"];

export type ModelActions<C extends ModelConfig> = C["actions"];

export type ResourceName<C extends ModelConfig> = keyof ModelResources<C> &
  string;

export type ActionName<C extends ModelConfig> = keyof ModelActions<C> & string;

export type ActionDefFor<
  C extends ModelConfig,
  A extends ActionName<C>,
> = ModelActions<C>[A];

export type ActionResourceName<C extends ModelConfig, A extends ActionName<C>> =
  A extends ActionName<C>
    ? ActionDefFor<C, A> extends { readonly on: infer R extends string }
      ? R
      : never
    : never;

export type ActionKindFor<C extends ModelConfig, A extends ActionName<C>> =
  A extends ActionName<C>
    ? ActionDefFor<C, A> extends { readonly kind: infer K extends ActionKind }
      ? K
      : never
    : never;

export type ActionContextFor<C extends ModelConfig, A extends ActionName<C>> =
  A extends ActionName<C>
    ? ActionDefFor<C, A> extends { readonly context: infer S }
      ? S extends Schema.Schema<infer T>
        ? T
        : undefined
      : undefined
    : undefined;

export type ResourceDefFor<C extends ModelConfig, R extends ResourceName<C>> =
  R extends ResourceName<C> ? ModelResources<C>[R] : never;

export type ResourceFacts<C extends ModelConfig, R extends ResourceName<C>> =
  R extends ResourceName<C>
    ? ResourceDefFor<C, R> extends { readonly facts: infer F }
      ? F extends readonly (infer Fact extends string)[]
        ? Fact
        : never
      : never
    : never;

export type FactName<C extends ModelConfig> = {
  [R in ResourceName<C>]: ResourceFacts<C, R>;
}[ResourceName<C>];

export type SubjectFor<C extends ModelConfig> =
  C["subject"] extends Schema.Schema<infer T> ? T : { readonly id: string };

export type SubjectField<C extends ModelConfig> = keyof SubjectFor<C> & string;

export type ContextField<C extends ModelConfig, A extends ActionName<C>> =
  A extends ActionName<C>
    ? ActionContextFor<C, A> extends Readonly<Record<string, ConditionValue>>
      ? keyof ActionContextFor<C, A> & string
      : never
    : never;

export type ResourceOwner<C extends ModelConfig, R extends ResourceName<C>> =
  R extends ResourceName<C>
    ? ResourceDefFor<C, R> extends { readonly owner: true }
      ? true
      : false
    : false;

export type ScopeForAction<C extends ModelConfig, A extends ActionName<C>> =
  A extends ActionName<C>
    ? ResourceOwner<C, ActionResourceName<C, A>> extends true
      ? Scope
      : Exclude<Scope, "self">
    : Scope;

export type RoleTableInput<
  C extends ModelConfig,
  T extends Record<string, Partial<Record<ActionName<C>, Scope>>>,
> = T & {
  readonly [Role in keyof T]: {
    readonly [Action in keyof T[Role] & string]: Action extends ActionName<C>
      ? ScopeForAction<C, Action>
      : never;
  };
};

export type NormalizedRoleTable<
  C extends ModelConfig,
  R extends string,
> = Record<R, Record<ActionName<C>, Scope>>;

export type WriteAction<C extends ModelConfig> = {
  [A in ActionName<C>]: ActionKindFor<C, A> extends "write"
    ? ActionContextFor<C, A> extends undefined
      ? A
      : never
    : never;
}[ActionName<C>];

export type ReadActionFor<C extends ModelConfig, R extends ResourceName<C>> =
  ResourceDefFor<C, R> extends { readonly read: infer A extends string }
    ? A
    : never;

export type ReadAction<C extends ModelConfig> = {
  [R in ResourceName<C>]: ReadActionFor<C, R> & ActionName<C>;
}[ResourceName<C>];

export type WriteOrCreateAction<C extends ModelConfig> = {
  [A in ActionName<C>]: ActionKindFor<C, A> extends "write" | "create"
    ? A
    : never;
}[ActionName<C>];

export type ContextAction<C extends ModelConfig> = {
  [A in ActionName<C>]: ActionContextFor<C, A> extends undefined ? never : A;
}[ActionName<C>];

export type NoContextAction<C extends ModelConfig> = {
  [A in ActionName<C>]: ActionContextFor<C, A> extends undefined ? A : never;
}[ActionName<C>];

export interface Forbid<A extends string = string> {
  readonly name: string;
  readonly actions: readonly A[];
  readonly condition: Condition;
}

export interface ForbidBuilder {
  named: (name: string) => NamedForbidBuilder;
}

export interface NamedForbidBuilder {
  when: (condition: ConditionInput) => Forbid;
}

export interface PolicyBuilders<C extends ModelConfig> {
  forbid: (...actions: [ActionName<C>, ...ActionName<C>[]]) => ForbidBuilder;
  resource: <F extends FactName<C>>(field: F) => OperandBuilder<"resource", F>;
  subject: <F extends SubjectField<C>>(
    field: F
  ) => OperandBuilder<"subject", F>;
  context: <F extends ContextField<C, ActionName<C>>>(
    field: F
  ) => OperandBuilder<"context", F>;
}

export interface Policy<
  C extends ModelConfig,
  T extends Record<string, Partial<Record<ActionName<C>, Scope>>>,
> {
  readonly roles: RoleTableInput<C, T>;
  readonly forbids?: readonly Forbid[];
}

export interface AccessModel<C extends ModelConfig = ModelConfig> {
  readonly config: C;
  readonly resources: ModelResources<C>;
  readonly actions: ModelActions<C>;
  readonly ceiling: string;
  readonly locked: ReadonlySet<string>;
  readonly roles: NormalizedRoleTable<C, string>;
  readonly forbids: readonly Forbid[];
  compileGrants: (
    seats: readonly Seat[],
    overrides: readonly Override[],
    now: DateTime.Utc,
    subjectId?: string
  ) => CompiledGrants;
  decide: <A extends ActionName<C>>(
    grants: Grants,
    input: DecideInput<C, A>
  ) => Decision;
  can: <A extends ActionName<C>>(
    grants: Grants,
    action: A,
    resource: ResourceValue<ActionResourceName<C, A>>,
    context?: ActionContextFor<C, A>
  ) => boolean;
  canWithContext: <A extends ActionName<C>>(
    grants: Grants,
    input: DecideInput<C, A>
  ) => boolean;
  scopeFilter: <A extends NoContextAction<C>>(
    grants: Grants,
    action: A
  ) => ScopeFilter<C, A>;
  check: (
    grants: Grants,
    items: readonly {
      readonly action: ActionName<C>;
      readonly resource: ResourceValue;
      readonly context?: ConditionValue;
    }[]
  ) => readonly Decision[];
  secondPass: <A extends ActionName<C>>(
    grants: Grants,
    input: DecideInput<C, A>
  ) => Decision;
  readActionFor: (resource: ResourceName<C>) => ActionName<C> | undefined;
}

export type AnyAccessModel = AccessModel;

const objectFromEntries = <V>(
  entries: Iterable<readonly [string, V]>
): Record<string, V> => Object.fromEntries(entries);

const readAction = <C extends ModelConfig>(
  config: C,
  resource: ResourceName<C>
): ActionName<C> | undefined => {
  const entry = Object.entries(config.resources).find(
    ([name]) => name === resource
  );

  const actionNames = Object.keys(config.actions).filter(
    (action): action is ActionName<C> => Object.hasOwn(config.actions, action)
  );

  return actionNames.find((action) => action === entry?.[1].read);
};

const normalizeRoles = <C extends ModelConfig>(
  config: C,
  table: Readonly<Record<string, Partial<Record<ActionName<C>, Scope>>>>
): NormalizedRoleTable<C, string> => {
  const actionNames = Object.keys(config.actions).filter(
    (action): action is ActionName<C> => Object.hasOwn(config.actions, action)
  );

  const roleNames = Object.keys(table);

  return objectFromEntries(
    roleNames.map(
      (role) =>
        [
          role,
          objectFromEntries<Scope>(
            actionNames.map(
              (action) => [action, table[role]?.[action] ?? "none"] as const
            )
          ),
        ] as const
    )
  );
};

const builders = <C extends ModelConfig>(): PolicyBuilders<C> => ({
  context: (field) => contextOperand(field),
  forbid: (...actions) => ({
    named: (name) => ({
      when: (conditionInput) => ({
        actions,
        condition: toCondition(conditionInput),
        name,
      }),
    }),
  }),
  resource: (field) => resourceOperand(field),
  subject: (field) => subjectOperand(field),
});

export const model = <
  const C extends ModelConfig,
  const T extends Record<string, Partial<Record<ActionName<C>, Scope>>>,
>(
  config: C,
  policy: (builder: PolicyBuilders<C>) => Policy<C, T>
): AccessModel<C> => {
  const { forbids = [], roles: table } = policy(builders<C>());
  const roles = normalizeRoles(config, table);

  const self: AccessModel<C> = {
    actions: config.actions,
    can: (grants, action, resource, context) =>
      canDecision(self, grants, action, resource, context),
    canWithContext: (grants, input) => decideWith(self, grants, input).allowed,
    ceiling: config.ceiling,
    check: (grants, items) => checkDecisions(self, grants, items),
    compileGrants: (seats, overrides, now, subjectId) =>
      compileGrants(self, roles, seats, overrides, now, subjectId),
    config,
    decide: (grants, input) => decideWith(self, grants, input),
    forbids,
    locked: new Set(config.locked),
    readActionFor: (resource) => readAction(config, resource),
    resources: config.resources,
    roles,
    scopeFilter: (grants, action) => filterGrants(self, grants, action),
    secondPass: (grants, input) => secondPassDecision(self, grants, input),
  };

  return self;
};

export const Access = {
  model,
} as const;

export { canDecision as can } from "./decide.ts";

export { decide } from "./decide.ts";

export { formatTrace } from "./decide.ts";

export { secondPassDecision as secondPassDecisionForModel } from "./decide.ts";

export type { SubjectValue } from "./decide.ts";
