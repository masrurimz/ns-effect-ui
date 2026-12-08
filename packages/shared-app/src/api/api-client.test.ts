import { expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";

import { ApiClient } from "./api-client.ts";
import { AuthClient } from "./auth-client.ts";
import { TokenStore } from "./token-store.ts";

it.effect("sends the token obtained after the RPC client is built", () => {
  const authorization: (string | null)[] = [];

  const fetchLayer = Layer.succeed(FetchHttpClient.Fetch, (input, init) => {
    authorization.push(new Request(input, init).headers.get("authorization"));

    return Promise.resolve(new Response("", { status: 401 }));
  });

  const clients = Layer.mergeAll(
    ApiClient.layer({ baseUrl: "http://api.test" }),
    AuthClient.layerTest()
  ).pipe(Layer.provideMerge(TokenStore.layerMemory), Layer.provide(fetchLayer));

  return Effect.gen(function* test() {
    const client = yield* ApiClient;
    const auth = yield* AuthClient;
    yield* auth.signIn({ email: "user@example.com", password: "password-123" });
    yield* Effect.result(client["tasks.list"]());
    expect(authorization).toEqual(["Bearer test-token-user@example.com"]);
  }).pipe(Effect.provide(clients));
});
