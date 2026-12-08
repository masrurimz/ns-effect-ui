import { Array, Match, Option, Result } from "effect";
import * as Schema from "effect/Schema";

import {
  ConditionValueSchema,
  FactsSchema,
  evaluateCondition,
} from "./condition.ts";
import type { ConditionValue } from "./condition.ts";
import type { Grants } from "./grants.ts";
import type {
  AccessModel,
  ActionContextFor,
  ActionName,
  ModelConfig,
} from "./model.ts";
import { OrgPathSchema, SubjectIdSchema, isWithin, rootOf } from "./scope.ts";

export const ResourceValueSchema = Schema.Struct({
  facts: Schema.optional(FactsSchema),
  id: Schema.String,
  ownerId: Schema.optional(SubjectIdSchema),
  placements: Schema.Array(OrgPathSchema),
  type: Schema.String,
});

export type ResourceValue = typeof ResourceValueSchema.Type;

export const SubjectValueSchema = Schema.StructWithRest(
  Schema.Struct({
    id: SubjectIdSchema,
  }),
  [Schema.Record(Schema.String, ConditionValueSchema)]
);

export type SubjectValue = typeof SubjectValueSchema.Type;

export type DecideInput<C extends ModelConfig, A extends ActionName<C>> = {
  readonly subject: SubjectValue;
  readonly action: A;
  readonly resource: ResourceValue;
} & (ActionContextFor<C, A> extends undefined
  ? { readonly context?: undefined }
  : { readonly context: ActionContextFor<C, A> });

export const DeniedReasonSchema = Schema.Union([
  Schema.Literal("no_grant"),
  Schema.Literal("missing_context"),
  Schema.TemplateLiteral(["forbid:", Schema.String]),
]);

export const AllowedSchema = Schema.TaggedStruct("Allowed", {
  allowed: Schema.Literal(true),
  decision: Schema.Literal(true),
  reasons: Schema.Array(Schema.String),
});

export type Allowed = typeof AllowedSchema.Type;

export const DeniedSchema = Schema.TaggedStruct("Denied", {
  allowed: Schema.Literal(false),
  decision: Schema.Literal(false),
  reasons: Schema.Array(DeniedReasonSchema),
});

export type Denied = typeof DeniedSchema.Type;

export const DecisionSchema = Schema.Union([AllowedSchema, DeniedSchema]);

export type Decision = typeof DecisionSchema.Type;

const deny = (reasons: Denied["reasons"]): Decision =>
  DeniedSchema.make({ allowed: false, decision: false, reasons });

const allow = (grant: {
  readonly seatId: string;
  readonly source: string;
}): Decision =>
  AllowedSchema.make({
    allowed: true,
    decision: true,
    reasons: [`grant:${grant.seatId}:${grant.source}`],
  });

const conditionFacts = (resource: ResourceValue) => ({
  id: resource.id,
  ownerId: resource.ownerId,
  placements: resource.placements,
  type: resource.type,
  ...resource.facts,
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
) => model.config.actions[action];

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
    return deny(
      matchingForbids.map(
        (forbid): Denied["reasons"][number] => `forbid:${forbid.name}`
      )
    );
  }

  const grant = Option.getOrUndefined(
    Array.findFirst(
      grants.grants,
      (item) =>
        item.action === action && grantCovers(item, subject.id, resource)
    )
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
  resource: ResourceValue,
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
  Match.valueTags(decision, {
    Allowed: (result) => `allow ${result.reasons.join(" ")}`,
    Denied: (result) => `deny ${result.reasons.join(" ")}`,
  });
