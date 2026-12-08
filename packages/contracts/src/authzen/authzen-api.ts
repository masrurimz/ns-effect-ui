import {
  AuthZenConfigurationSchema,
  AuthZenEvaluationResponseSchema,
  AuthZenEvaluationSchema,
  AuthZenEvaluationsRequestSchema,
  AuthZenEvaluationsResponseSchema,
  Forbidden,
  InvalidEvaluation,
  TenantSelectionRequired,
} from "@ns-effect-ui/domain";
import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CurrentUserHttp } from "../current-user/current-user.ts";

const authZenErrors = [
  Forbidden,
  InvalidEvaluation,
  TenantSelectionRequired,
] as const;

const AuthZenGroup = HttpApiGroup.make("authzen")
  .add(
    HttpApiEndpoint.post("evaluation", "/access/v1/evaluation", {
      error: authZenErrors,
      payload: AuthZenEvaluationSchema,
      success: AuthZenEvaluationResponseSchema,
    })
  )
  .add(
    HttpApiEndpoint.post("evaluations", "/access/v1/evaluations", {
      error: authZenErrors,
      payload: AuthZenEvaluationsRequestSchema,
      success: Schema.Union([
        AuthZenEvaluationsResponseSchema,
        AuthZenEvaluationResponseSchema,
      ]),
    })
  )
  .middleware(CurrentUserHttp);

const AuthZenMetadataGroup = HttpApiGroup.make("metadata").add(
  HttpApiEndpoint.get("configuration", "/.well-known/authzen-configuration", {
    success: AuthZenConfigurationSchema,
  })
);

export const AuthZenApi = HttpApi.make("authzen")
  .add(AuthZenGroup)
  .add(AuthZenMetadataGroup);
