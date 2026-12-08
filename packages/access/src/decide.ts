import { Option, Result } from "effect";
import * as Schema from "effect/Schema";

import { FactsSchema, evaluateCondition } from "./condition.ts";
import type { ConditionValue } from "./condition.ts";
import type { Grants } from "./grants.ts";
import type {
  AccessModel,
  ActionContextFor,
  ActionName,
  ActionResourceName,
  ModelConfig,
} from "./model.ts";
import { isWithin, rootOf } from "./scope.ts";

export interface ResourceValue<R extends string = string> {
  readonly facts?: unknown;
  readonly id: string;
  readonly ownerId?: string;
  readonly placements: readonly string[];
  readonly type: R;
}

const conditionFacts = (
  resource: ResourceValue
): Readonly<Record<string, ConditionValue>> =>
  Option.getOrElse(
    Schema.decodeUnknownOption(FactsSchema)(resource.facts ?? {}),
    () => ({})
  );

export interface SubjectValue {
  readonly id: string;
  readonly [field: string]: ConditionValue;
}

export type DecideInput<C extends ModelConfig, A extends ActionName<C>> = {
  readonly subject: SubjectValue;
  readonly action: A;
  readonly resource: ResourceValue<ActionResourceName<C, A>>;
} & (ActionContextFor<C, A> extends undefined
  ? { readonly context?: undefined }
  : { readonly context: ActionContextFor<C, A> });

export interface Decision {
  readonly decision: boolean;
  readonly allowed: boolean;
  readonly reasons: readonly string[];
}

const deny = (reasons: readonly string[]): Decision => ({
  allowed: false,
  decision: false,
  reasons,
});

const allow = (grant: {
  readonly seatId: string;
  readonly source: string;
}): Decision => ({
  allowed: true,
  decision: true,
  reasons: [`grant:${grant.seatId}:${grant.source}`],
});

const grantCovers = (
  grant: { readonly scope: string; readonly anchor: { readonly path: string } },
  subjectId: string,
  resource: ResourceValue
): boolean => {
  if (grant.scope === "none") {
    return false;
  }

  return resource.placements.some((placement) => {
    if (grant.scope === "self") {
      return placement === grant.anchor.path && resource.ownerId === subjectId;
    }

    if (grant.scope === "own_org") {
      return placement === grant.anchor.path;
    }

    if (grant.scope === "subtree") {
      return isWithin(grant.anchor.path, placement);
    }

    return rootOf(placement) === rootOf(grant.anchor.path);
  });
};

const findActionDef = <C extends ModelConfig>(
  model: AccessModel<C>,
  action: ActionName<C>
) =>
  Object.entries(model.config.actions).find(
    ([entryAction]) => entryAction === action
  )?.[1];

const decideInternal = <C extends ModelConfig>(
  model: AccessModel<C>,
  grants: Grants,
  subject: SubjectValue,
  action: ActionName<C>,
  resource: ResourceValue,
  context: ConditionValue | undefined
): Decision => {
  const actionDef = findActionDef(model, action);

  if (actionDef === undefined) {
    return deny(["no_grant"]);
  }

  if (resource.type !== actionDef.on) {
    return deny(["no_grant"]);
  }

  if (grants.subjectId !== subject.id) {
    return deny(["no_grant"]);
  }

  let contextValue = context;
  const contextSchema = actionDef.context;

  if (contextSchema !== undefined) {
    if (context === undefined) {
      return deny(["missing_context"]);
    }

    const decoded = Result.try(() =>
      Schema.decodeUnknownSync(contextSchema)(context)
    );

    if (Result.isFailure(decoded)) {
      return deny(["missing_context"]);
    }

    contextValue = decoded.success;
  }

  const matchingForbids = model.forbids.filter(
    (forbid) =>
      forbid.actions.includes(action) &&
      evaluateCondition(forbid.condition, {
        context: contextValue,
        resource: conditionFacts(resource),
        subject,
      })
  );

  if (matchingForbids.length > 0) {
    return deny(matchingForbids.map((forbid) => `forbid:${forbid.name}`));
  }

  const grant = grants.grants.find(
    (item) => item.action === action && grantCovers(item, subject.id, resource)
  );

  if (grant === undefined) {
    return deny(["no_grant"]);
  }

  return allow(grant);
};

export const decide = <C extends ModelConfig, A extends ActionName<C>>(
  model: AccessModel<C>,
  grants: Grants,
  input: DecideInput<C, A>
): Decision =>
  decideInternal(
    model,
    grants,
    input.subject,
    input.action,
    input.resource,
    "context" in input ? input.context : undefined
  );

export const canDecision = <C extends ModelConfig, A extends ActionName<C>>(
  model: AccessModel<C>,
  grants: Grants,
  action: A,
  resource: ResourceValue<ActionResourceName<C, A>>,
  context?: ActionContextFor<C, A>
): boolean =>
  decideInternal(
    model,
    grants,
    { id: grants.subjectId },
    action,
    resource,
    context
  ).allowed;

export const checkDecisions = <C extends ModelConfig>(
  model: AccessModel<C>,
  grants: Grants,
  items: readonly {
    readonly action: ActionName<C>;
    readonly resource: ResourceValue;
    readonly context?: ConditionValue;
  }[]
): readonly Decision[] =>
  items.map((item) =>
    decideInternal(
      model,
      grants,
      { id: grants.subjectId },
      item.action,
      item.resource,
      item.context
    )
  );

export const secondPassDecision = <
  C extends ModelConfig,
  A extends ActionName<C>,
>(
  model: AccessModel<C>,
  grants: Grants,
  input: DecideInput<C, A>
): Decision => {
  const readAction = model.readActionFor(input.resource.type);

  if (readAction === undefined) {
    return deny(["no_grant"]);
  }

  return decideInternal(
    model,
    grants,
    input.subject,
    readAction,
    input.resource,
    "context" in input ? input.context : undefined
  );
};

export const formatTrace = (decision: Decision): string =>
  `${decision.allowed ? "allow" : "deny"} ${decision.reasons.join(" ")}`;
