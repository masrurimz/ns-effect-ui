import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import type { HttpClientError } from "effect/http";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { ApiBaseUrl, normalizeApiBaseUrl } from "../api/api-base-url.ts";
import {
  AuthFailure,
  DecodeFailedReasonSchema,
  ForbiddenReasonSchema,
  NetworkReasonSchema,
  RateLimitedReasonSchema,
  UnauthorizedReasonSchema,
} from "./auth-failure.ts";
import type { AuthFailureReason } from "./auth-failure.ts";
import { TokenStore } from "./token-store.ts";

export interface AuthCredentials {
  readonly email: string;
  readonly password: Redacted.Redacted;
}

export interface AuthClientService {
  readonly baseUrl: string;
  readonly signIn: (input: AuthCredentials) => Effect.Effect<void, AuthFailure>;
  readonly signUp: (input: AuthCredentials) => Effect.Effect<void, AuthFailure>;
}

const AuthBodySchema = Schema.Struct({
  token: Schema.String,
  user: Schema.Struct({
    email: Schema.String,
    id: Schema.String,
    name: Schema.String,
  }),
});

const AuthResponseSchema = Schema.Struct({
  body: AuthBodySchema,
  headers: Schema.Record(Schema.String, Schema.UndefinedOr(Schema.String)),
  status: Schema.Number,
});

const toAuthFailureReason = (
  error: HttpClientError.HttpClientError
): AuthFailureReason => {
  const status = error.response?.status;

  if (status === 429) {
    return RateLimitedReasonSchema.make({
      message: "Too many attempts. Try again later.",
    });
  }

  if (status === 401) {
    return UnauthorizedReasonSchema.make({
      message: "Email or password is incorrect.",
    });
  }

  if (status === 403) {
    return ForbiddenReasonSchema.make({ rules: [] });
  }

  return NetworkReasonSchema.make({ cause: error });
};

export class AuthClient extends Context.Service<
  AuthClient,
  AuthClientService
>()("shared/AuthClient") {
  static readonly layer = Layer.effect(
    AuthClient,
    Effect.gen(function* build() {
      const tokenStore = yield* TokenStore;

      const httpClient = HttpClient.filterStatusOk(
        yield* HttpClient.HttpClient
      );

      const baseUrl = normalizeApiBaseUrl(yield* ApiBaseUrl);

      const authenticate = Effect.fn("shared/AuthClient.authenticate")(
        function* authenticateWithPath(path: string, input: AuthCredentials) {
          const response = yield* httpClient
            .execute(
              HttpClientRequest.post(`${baseUrl}/api/auth${path}`).pipe(
                HttpClientRequest.bodyJsonUnsafe({
                  email: input.email,
                  name: input.email,
                  password: Redacted.value(input.password),
                })
              )
            )
            .pipe(
              Effect.mapError(
                (error) =>
                  new AuthFailure({
                    cause: error,
                    reason: toAuthFailureReason(error),
                  })
              )
            );

          const { body } = yield* HttpClientResponse.schemaJson(
            AuthResponseSchema
          )(response).pipe(
            Effect.mapError(
              (error) =>
                new AuthFailure({
                  cause: error,
                  reason: DecodeFailedReasonSchema.make({ cause: error }),
                })
            )
          );

          yield* tokenStore.set(Option.some(Redacted.make(body.token)));
        }
      );

      return AuthClient.of({
        baseUrl,
        signIn: (input) => authenticate("/sign-in/email", input),
        signUp: (input) => authenticate("/sign-up/email", input),
      });
    })
  );

  static layerTest() {
    return Layer.effect(
      AuthClient,
      Effect.gen(function* buildTest() {
        const tokenStore = yield* TokenStore;

        const authenticate = (input: AuthCredentials) =>
          tokenStore.set(
            Option.some(Redacted.make(`test-token-${input.email}`))
          );

        return AuthClient.of({
          baseUrl: "test://api",
          signIn: authenticate,
          signUp: authenticate,
        });
      })
    );
  }
}
