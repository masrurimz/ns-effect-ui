import * as Schema from "effect/Schema";

export const AuthZenSubjectSchema = Schema.Struct({
  id: Schema.String,
  properties: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  type: Schema.String,
});

export type AuthZenSubject = typeof AuthZenSubjectSchema.Type;

export const AuthZenActionSchema = Schema.Struct({
  name: Schema.String,
  properties: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

export type AuthZenAction = typeof AuthZenActionSchema.Type;

export const AuthZenResourceSchema = Schema.Struct({
  id: Schema.String,
  properties: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  type: Schema.String,
});

export type AuthZenResource = typeof AuthZenResourceSchema.Type;

export const AuthZenEvaluationSchema = Schema.Struct({
  action: AuthZenActionSchema,
  context: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  resource: AuthZenResourceSchema,
  subject: AuthZenSubjectSchema,
});

export type AuthZenEvaluation = typeof AuthZenEvaluationSchema.Type;

export const AuthZenEvaluationResponseSchema = Schema.Struct({
  context: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  decision: Schema.Boolean,
});

export type AuthZenEvaluationResponse =
  typeof AuthZenEvaluationResponseSchema.Type;

export const AuthZenEvaluationSemanticSchema = Schema.Literals([
  "execute_all",
  "deny_on_first_deny",
  "permit_on_first_permit",
]);

export type AuthZenEvaluationSemantic =
  typeof AuthZenEvaluationSemanticSchema.Type;

const AuthZenPartialEvaluationSchema = Schema.Struct({
  action: Schema.optional(AuthZenActionSchema),
  context: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  resource: Schema.optional(AuthZenResourceSchema),
  subject: Schema.optional(AuthZenSubjectSchema),
});

export const AuthZenEvaluationsRequestSchema = Schema.Struct({
  action: Schema.optional(AuthZenActionSchema),
  context: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  evaluations: Schema.optional(Schema.Array(AuthZenPartialEvaluationSchema)),
  options: Schema.optional(
    Schema.Struct({
      evaluations_semantic: Schema.optional(AuthZenEvaluationSemanticSchema),
    })
  ),
  resource: Schema.optional(AuthZenResourceSchema),
  subject: Schema.optional(AuthZenSubjectSchema),
});

export type AuthZenEvaluationsRequest =
  typeof AuthZenEvaluationsRequestSchema.Type;

export const AuthZenEvaluationsResponseSchema = Schema.Struct({
  evaluations: Schema.Array(AuthZenEvaluationResponseSchema),
});

export type AuthZenEvaluationsResponse =
  typeof AuthZenEvaluationsResponseSchema.Type;

export const AuthZenConfigurationSchema = Schema.Struct({
  access_evaluation_endpoint: Schema.String,
  access_evaluations_endpoint: Schema.optional(Schema.String),
  policy_decision_point: Schema.String,
});

export type AuthZenConfiguration = typeof AuthZenConfigurationSchema.Type;
