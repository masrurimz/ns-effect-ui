import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import * as Redacted from "effect/Redacted";

import { AuthClient } from "../auth/auth-client.ts";
import { TokenStore } from "../auth/token-store.ts";
import { ApiBaseUrl } from "./api-base-url.ts";
import { ApiClient } from "./api-client.ts";

it.effect("sends the token obtained after the RPC client is built", () => {
  const authorization: (string | null)[] = [];

  const fetchLayer = Layer.succeed(FetchHttpClient.Fetch, (input, init) => {
    const request = new Request(input, init);
    authorization.push(request.headers.get("authorization"));

    if (request.url.endsWith("/api/auth/sign-in/email")) {
      return Promise.resolve(
        Response.json(
          {
            token: "test-token-user@example.com",
            user: {
              email: "user@example.com",
              id: "1",
              name: "user@example.com",
            },
          },
          { status: 200 }
        )
      );
    }

    return Promise.resolve(new Response("", { status: 401 }));
  });

  const clients = Layer.mergeAll(ApiClient.layer, AuthClient.layer).pipe(
    Layer.provideMerge(TokenStore.layerMemory),
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(fetchLayer),
    Layer.provide(Layer.succeed(ApiBaseUrl, "http://api.test"))
  );

  return Effect.gen(function* test() {
    const client = yield* ApiClient;
    const auth = yield* AuthClient;
    yield* auth.signIn({
      email: "user@example.com",
      password: Redacted.make("password-123"),
    });
    yield* Effect.result(client["tasks.list"]());
    expect(authorization).toEqual([null, "Bearer test-token-user@example.com"]);
  }).pipe(Effect.provide(clients));
});
