import { BunHttpServer } from "@effect/platform-bun";
import { PgClient } from "@effect/sql-pg";
import { CurrentUserProviderLive, makeAuth } from "@ns-effect-ui/auth";
import type { Auth } from "@ns-effect-ui/auth";
import {
  Api,
  CurrentUserHttpLive,
  CurrentUserRpcLive,
  TasksRpc,
} from "@ns-effect-ui/contracts";
import { Database } from "@ns-effect-ui/db";
import { drizzle } from "drizzle-orm/pg-proxy";
import type { PgRemoteDatabase } from "drizzle-orm/pg-proxy";
import { Context, Effect, Layer, ManagedRuntime, Redacted } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { config } from "./config.ts";
import type { AppConfig } from "./config.ts";
import {
  createHandler,
  deleteHandler,
  listHandler,
  toggleHandler,
} from "./handlers.ts";
import { McpLive } from "./mcp.ts";

const tasksRpcLive = TasksRpc.toLayer({
  "tasks.create": (payload) => createHandler(payload),
  "tasks.delete": (payload) => deleteHandler(payload.id),
  "tasks.list": () => listHandler(),
  "tasks.toggle": (payload) => toggleHandler(payload.id),
});

const healthLive = HttpApiBuilder.group(Api, "health", (endpoints) =>
  endpoints.handle("health", () => Effect.succeed({ status: "ok" as const }))
);

const tasksApiLive = HttpApiBuilder.group(Api, "tasks", (endpoints) =>
  endpoints
    .handle("list", () => listHandler())
    .handle("create", (request) => createHandler(request.payload))
    .handle("toggle", (request) => toggleHandler(request.params.id))
    .handle("remove", (request) => deleteHandler(request.params.id))
);

const authRoute = (auth: Auth) =>
  HttpRouter.use((router) =>
    router.add(
      "*",
      "/api/auth/*",
      Effect.gen(function* routeAuth() {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const webRequest = yield* HttpServerRequest.toWeb(request);

        const webResponse = yield* Effect.promise(() =>
          auth.handler(webRequest)
        );

        return HttpServerResponse.fromWeb(webResponse);
      })
    )
  );

class AuthDb extends Context.Service<
  AuthDb,
  { readonly db: PgRemoteDatabase }
>()("@ns-effect-ui/api/AuthDb") {}

const authDbLayer = Layer.unwrap(
  Effect.gen(function* buildAuthDb() {
    const pgClient = yield* PgClient.PgClient;

    const runtime = yield* Effect.acquireRelease(
      Effect.sync(() =>
        ManagedRuntime.make(Layer.succeed(PgClient.PgClient, pgClient))
      ),
      (opened) => Effect.promise(() => opened.dispose())
    );

    const callback = (
      sql: string,
      params: readonly unknown[],
      method: "all" | "execute"
    ) =>
      runtime.runPromise(
        Effect.gen(function* execute() {
          const client = yield* PgClient.PgClient;

          const statement = client.unsafe(sql, params);

          if (method === "all") {
            const rows = yield* statement.values;

            return { rows: rows.map((row) => [...row]) };
          }

          yield* statement.raw;

          return { rows: [] };
        })
      );

    const db: PgRemoteDatabase = drizzle(callback);

    return Layer.succeed(AuthDb, { db });
  })
);

const apiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(healthLive),
  Layer.provide(tasksApiLive),
  Layer.provide(CurrentUserHttpLive)
);

const rpcLive = RpcServer.layerHttp({
  group: TasksRpc,
  path: "/rpc",
  protocol: "http",
}).pipe(
  Layer.provide(tasksRpcLive),
  Layer.provide(CurrentUserRpcLive),
  Layer.provide(
    Layer.succeed(RpcSerialization.RpcSerialization, RpcSerialization.json)
  )
);

export const makeApp = (cfg: AppConfig) =>
  Layer.unwrap(
    Effect.gen(function* buildAuth() {
      const { db } = yield* AuthDb;

      const auth = makeAuth({
        baseURL: `http://localhost:${cfg.port}`,
        db,
        secret: cfg.authSecret,
        trustedOrigins: cfg.trustedOrigins
          .split(",")
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      });

      return Layer.mergeAll(rpcLive, apiLive, McpLive, authRoute(auth)).pipe(
        Layer.provide(CurrentUserProviderLive(auth))
      );
    })
  ).pipe(Layer.provideMerge(authDbLayer));

export const main = Effect.gen(function* main() {
  const cfg = yield* config;

  yield* Effect.logInfo(`API listening on port ${cfg.port}`);

  const pgLayer = PgClient.layer({ url: Redacted.make(cfg.databaseUrl) });

  return yield* Layer.launch(
    HttpRouter.serve(makeApp(cfg)).pipe(
      Layer.provide(
        Layer.mergeAll(
          Database.layer.pipe(Layer.provide(pgLayer)),
          pgLayer,
          SecureRandom.layerWebCrypto
        )
      ),
      Layer.provide(BunHttpServer.layer({ port: cfg.port }))
    )
  );
});
