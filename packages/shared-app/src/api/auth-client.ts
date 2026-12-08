import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { AuthFailure } from "./auth-failure.ts";
import { TokenStore } from "./token-store.ts";

export interface AuthCredentials {
  readonly email: string;
  readonly password: string;
}

export interface AuthClientService {
  readonly baseUrl: string;
  readonly signIn: (input: AuthCredentials) => Effect.Effect<void, AuthFailure>;
  readonly signUp: (input: AuthCredentials) => Effect.Effect<void, AuthFailure>;
}

const normalizeBaseUrl = (baseUrl: string) => baseUrl.replace(/\/+$/u, "");

export class AuthClient extends Context.Service<
  AuthClient,
  AuthClientService
>()("shared/AuthClient") {
  static layer(options: {
    readonly baseUrl: string;
  }): Layer.Layer<AuthClient, never, TokenStore> {
    return Layer.effect(
      AuthClient,
      Effect.gen(function* build() {
        const tokenStore = yield* TokenStore;
        const httpClient = yield* HttpClient.HttpClient;
        const baseUrl = normalizeBaseUrl(options.baseUrl);

        const authenticate = (
          path: string,
          input: AuthCredentials
        ): Effect.Effect<void, AuthFailure> =>
          Effect.gen(function* send() {
            const response = yield* httpClient
              .execute(
                HttpClientRequest.post(`${baseUrl}${path}`).pipe(
                  HttpClientRequest.bodyJsonUnsafe({
                    email: input.email,
                    name: input.email,
                    password: input.password,
                  })
                )
              )
              .pipe(
                Effect.mapError(
                  (error) => new AuthFailure({ reason: error.message })
                )
              );

            if (response.status < 200 || response.status >= 300) {
              return yield* new AuthFailure({
                reason: `Authentication failed (${response.status})`,
              });
            }

            const token = response.headers["set-auth-token"];

            if (token === undefined) {
              return yield* new AuthFailure({
                reason: "The server did not return an auth token",
              });
            }

            return yield* tokenStore.set(Option.some(token));
          });

        return {
          baseUrl,
          signIn: (input) => authenticate("/api/auth/sign-in/email", input),
          signUp: (input) => authenticate("/api/auth/sign-up/email", input),
        };
      })
    ).pipe(Layer.provide(FetchHttpClient.layer));
  }

  static layerTest(): Layer.Layer<AuthClient, never, TokenStore> {
    return Layer.effect(
      AuthClient,
      Effect.gen(function* build() {
        const tokenStore = yield* TokenStore;

        const authenticate = (
          input: AuthCredentials
        ): Effect.Effect<void, AuthFailure> =>
          Effect.gen(function* send() {
            if (input.email.trim() === "" || input.password === "") {
              return yield* new AuthFailure({
                reason: "Email and password are required",
              });
            }

            return yield* tokenStore.set(
              Option.some(`test-token-${input.email}`)
            );
          });

        return {
          baseUrl: "test://api",
          signIn: authenticate,
          signUp: authenticate,
        };
      })
    );
  }
}
