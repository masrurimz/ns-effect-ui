import * as Schema from "effect/Schema";

export const AuthZenSubjectSchema = Schema.Struct({
  id: Schema.String,
  type: Schema.optional(Schema.String),
});

export type AuthZenSubject = typeof AuthZenSubjectSchema.Type;

export const AuthZenActionSchema = Schema.Struct({
  name: Schema.String,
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

export const AuthZenEvaluationsRequestSchema = Schema.Struct({
  evaluations: Schema.Array(AuthZenEvaluationSchema),
  options: Schema.optional(
    Schema.Struct({
      evaluations_semantic: Schema.Literals(["all", "any"]),
    })
  ),
});

export type AuthZenEvaluationsRequest =
  typeof AuthZenEvaluationsRequestSchema.Type;

export const AuthZenEvaluationsResponseSchema = Schema.Struct({
  evaluations: Schema.Array(AuthZenEvaluationResponseSchema),
});

export type AuthZenEvaluationsResponse =
  typeof AuthZenEvaluationsResponseSchema.Type;

export const AuthZenConfigurationSchema = Schema.Struct({
  authorization_api: Schema.Struct({
    endpoint: Schema.String,
    evaluation_endpoint: Schema.String,
    evaluations_endpoint: Schema.String,
  }),
  openid: Schema.optional(Schema.String),
});

export type AuthZenConfiguration = typeof AuthZenConfigurationSchema.Type;
