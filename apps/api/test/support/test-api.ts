import { expect } from "@effect/vitest";
import { AccessRepo, Database, user } from "@ns-effect-ui/db";
import { TestPostgres } from "@ns-effect-ui/db/testing";
import { eq } from "drizzle-orm";
import { ConfigProvider, Context, Effect, Layer, Schema } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServer,
} from "effect/http";

import { AppLive } from "../../src/server.ts";

export const baseUrl = "http://api.test";

export class TestApi extends Context.Service<
  TestApi,
  { readonly databaseUrl: string }
>()("test/TestApi") {}

export const TestApiLive = Layer.unwrap(
  Effect.gen(function* startApi() {
    const databaseUrl = yield* (yield* TestPostgres).database;

    const app = yield* Effect.acquireRelease(
      Effect.sync(() =>
        HttpRouter.toWebHandler(
          AppLive.pipe(
            Layer.provide(
              ConfigProvider.layer(
                ConfigProvider.fromUnknown({
                  BETTER_AUTH_SECRET: "test-secret-for-api-tests-only-32",
                  BETTER_AUTH_URL: baseUrl,
                  DATABASE_URL: databaseUrl,
                })
              )
            ),
            Layer.provide(HttpServer.layerServices)
          ),
          { disableLogger: true }
        )
      ),
      (handler) => Effect.promise(() => handler.dispose())
    );

    return Layer.mergeAll(
      Layer.succeed(TestApi, { databaseUrl }),
      FetchHttpClient.layer,
      Layer.succeed(FetchHttpClient.Fetch, (input, init) =>
        app.handler(new Request(input, init))
      )
    );
  })
).pipe(Layer.provide(TestPostgres.layer));

const SignUpResponse = Schema.Struct({
  user: Schema.Struct({ id: Schema.String }),
});

export const signUp = Effect.fn("signUp")(function* signUp(email: string) {
  const response = yield* HttpClient.execute(
    HttpClientRequest.post(`${baseUrl}/api/auth/sign-up/email`).pipe(
      HttpClientRequest.bodyJsonUnsafe({
        email,
        name: email,
        password: "password-123",
      })
    )
  );

  expect(response.status).toBe(200);

  const body = yield* Schema.decodeUnknownEffect(SignUpResponse)(
    yield* response.json
  );

  return {
    token: response.headers["set-auth-token"] ?? "",
    userId: body.user.id,
  };
});

export const promoteToAdmin = Effect.fn("promoteToAdmin")(
  function* promoteToAdmin(databaseUrl: string, userId: string) {
    yield* Effect.gen(function* promote() {
      const db = yield* Database;

      yield* db.update(user).set({ role: "admin" }).where(eq(user.id, userId));
    }).pipe(
      Effect.provide(Database.layer),
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromUnknown({ DATABASE_URL: databaseUrl })
      )
    );
  }
);

export const membersForUser = Effect.fn("membersForUser")(
  function* membersForUser(databaseUrl: string, userId: string) {
    return yield* Effect.gen(function* readMembers() {
      const repo = yield* AccessRepo;

      return yield* repo.loadTenantMembers(userId);
    }).pipe(
      Effect.provide(AccessRepo.layer.pipe(Layer.provideMerge(Database.layer))),
      Effect.provideService(
        ConfigProvider.ConfigProvider,
        ConfigProvider.fromUnknown({ DATABASE_URL: databaseUrl })
      )
    );
  }
);
