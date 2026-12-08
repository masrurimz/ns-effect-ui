import { PgClient } from "@effect/sql-pg";
import { expect, layer } from "@effect/vitest";
import { TasksRpc } from "@ns-effect-ui/contracts";
import { Database, user } from "@ns-effect-ui/db";
import { TestPostgres } from "@ns-effect-ui/db/testing";
import { Unauthorized } from "@ns-effect-ui/domain";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer, Redacted, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServer,
} from "effect/http";
import { RpcClient, RpcSerialization } from "effect/rpc";

import { makeApp } from "../src/server.ts";

const baseUrl = "http://api.test";

class TestApi extends Context.Service<
  TestApi,
  { readonly databaseUrl: string }
>()("test/TestApi") {}

const TestApiLive = Layer.unwrap(
  Effect.gen(function* startApi() {
    const databaseUrl = yield* (yield* TestPostgres).database;
    const pgLayer = PgClient.layer({ url: Redacted.make(databaseUrl) });

    const app = yield* Effect.acquireRelease(
      Effect.sync(() =>
        HttpRouter.toWebHandler(
          makeApp({
            authSecret: "test-secret-for-api-tests-only-32",
            databaseUrl,
            port: 0,
            trustedOrigins: "",
          }).pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                Database.layer.pipe(Layer.provide(pgLayer)),
                pgLayer,
                SecureRandom.layerWebCrypto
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

const signUp = Effect.fn("signUp")(function* signUp(email: string) {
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

const rpcClient = Effect.fn("rpcClient")(function* rpcClient(token?: string) {
  return yield* RpcClient.make(TasksRpc).pipe(
    Effect.provide(
      RpcClient.layerProtocolHttp({
        transformClient: (client) =>
          token === undefined
            ? client
            : HttpClient.mapRequest(
                client,
                HttpClientRequest.bearerToken(token)
              ),
        url: `${baseUrl}/rpc`,
      }).pipe(
        Layer.provide(
          Layer.succeed(
            RpcSerialization.RpcSerialization,
            RpcSerialization.json
          )
        )
      )
    )
  );
});

layer(TestApiLive, { excludeTestServices: true, timeout: "120 seconds" })(
  "api over http",
  (it) => {
    it.effect("serves health and rejects anonymous task reads", () =>
      Effect.gen(function* healthAndAuth() {
        const health = yield* HttpClient.get(`${baseUrl}/api/health`);
        expect(health.status).toBe(200);
        const anonymous = yield* HttpClient.get(`${baseUrl}/api/tasks`);
        expect(anonymous.status).toBe(401);
      })
    );

    it.effect("lets a viewer read tasks over REST but not create them", () =>
      Effect.gen(function* viewerRest() {
        const { token } = yield* signUp("viewer-rest@example.com");

        const list = yield* HttpClient.execute(
          HttpClientRequest.get(`${baseUrl}/api/tasks`).pipe(
            HttpClientRequest.bearerToken(token)
          )
        );

        expect(list.status).toBe(200);
        expect(yield* list.json).toEqual([]);

        const created = yield* HttpClient.execute(
          HttpClientRequest.post(`${baseUrl}/api/tasks`).pipe(
            HttpClientRequest.bearerToken(token),
            HttpClientRequest.bodyJsonUnsafe({
              priority: "high",
              tag: "Core",
              title: "Write tests",
            })
          )
        );

        expect(created.status).toBe(403);
      })
    );

    it.effect("requires a bearer token for tasks RPC", () =>
      Effect.gen(function* rpcAuth() {
        const { token } = yield* signUp("viewer-rpc@example.com");
        const authed = yield* rpcClient(token);
        expect(yield* authed["tasks.list"]()).toEqual([]);
        const anonymous = yield* rpcClient();
        expect(yield* Effect.flip(anonymous["tasks.list"]())).toBeInstanceOf(
          Unauthorized
        );
      })
    );

    it.effect("lets an admin create, toggle and delete a task over RPC", () =>
      Effect.gen(function* adminRpc() {
        const { databaseUrl } = yield* TestApi;
        const { token, userId } = yield* signUp("admin-rpc@example.com");
        yield* Effect.gen(function* promote() {
          const db = yield* Database;
          yield* db
            .update(user)
            .set({ role: "admin" })
            .where(eq(user.id, userId));
        }).pipe(Effect.provide(Database.layerFromUrl(databaseUrl)));
        const client = yield* rpcClient(token);

        const created = yield* client["tasks.create"]({
          priority: "high",
          tag: "Core",
          title: "Admin task",
        });

        expect(created).toMatchObject({
          done: false,
          priority: "high",
          tag: "Core",
          title: "Admin task",
        });
        expect((yield* client["tasks.toggle"]({ id: created.id })).done).toBe(
          true
        );
        yield* client["tasks.delete"]({ id: created.id });
        expect(yield* client["tasks.list"]()).toEqual([]);
      })
    );
  }
);
