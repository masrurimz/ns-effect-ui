import { BunHttpServer } from "@effect/platform-bun";
import { CurrentUserProviderLive, makeAuth } from "@ns-effect-ui/auth";
import type { Auth } from "@ns-effect-ui/auth";
import {
  Api,
  CurrentUserHttpLive,
  CurrentUserRpcLive,
  TasksRpc,
} from "@ns-effect-ui/contracts";
import { Database } from "@ns-effect-ui/db";
import { Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { RpcSerialization, RpcServer } from "effect/rpc";
import { Pool } from "pg";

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

export const makeApp = (cfg: AppConfig) =>
  Layer.unwrap(
    Effect.gen(function* buildApp() {
      const pool = yield* Effect.acquireRelease(
        Effect.sync(() => new Pool({ connectionString: cfg.databaseUrl })),
        (opened) => Effect.promise(() => opened.end())
      );

      const auth = makeAuth({
        baseURL: `http://localhost:${cfg.port}`,
        pool,
        secret: cfg.authSecret,
        trustedOrigins: cfg.trustedOrigins
          .split(",")
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0),
      });

      const rpcLive = RpcServer.layerHttp({
        group: TasksRpc,
        path: "/rpc",
        protocol: "http",
      }).pipe(
        Layer.provide(tasksRpcLive),
        Layer.provide(CurrentUserRpcLive),
        Layer.provide(
          Layer.succeed(
            RpcSerialization.RpcSerialization,
            RpcSerialization.json
          )
        )
      );

      const apiLive = HttpApiBuilder.layer(Api).pipe(
        Layer.provide(healthLive),
        Layer.provide(tasksApiLive),
        Layer.provide(CurrentUserHttpLive)
      );

      return Layer.mergeAll(rpcLive, apiLive, McpLive, authRoute(auth)).pipe(
        Layer.provide(CurrentUserProviderLive(auth))
      );
    })
  );

export const main = Effect.gen(function* main() {
  const cfg = yield* config;
  yield* Effect.logInfo(`API listening on port ${cfg.port}`);

  return yield* Layer.launch(
    HttpRouter.serve(makeApp(cfg)).pipe(
      Layer.provide(
        Layer.mergeAll(
          Database.layerFromUrl(cfg.databaseUrl),
          SecureRandom.layerWebCrypto
        )
      ),
      Layer.provide(BunHttpServer.layer({ port: cfg.port }))
    )
  );
});
