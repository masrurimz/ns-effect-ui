import {
  BunHttpPlatform,
  BunHttpServer,
  BunServices,
} from "@effect/platform-bun";
import { PgClient } from "@effect/sql-pg";
import {
  Api,
  CurrentUserHttpLive,
  CurrentUserRpcLive,
  TasksRpc,
} from "@ns-effect-ui/contracts";
import { Database, TasksRepo } from "@ns-effect-ui/db";
import { AuthBackendError } from "@ns-effect-ui/domain";
import { BetterAuth, CurrentUserProviderLive } from "@ns-effect-ui/identity";
import { Config, Effect, Layer, Option, Predicate } from "effect";
import { SecureRandom } from "effect/crypto";
import {
  Etag,
  FetchHttpClient,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { OtlpSerialization, OtlpTracer } from "effect/observability";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { AuthDb, AuthDbLive } from "./auth/auth-db.ts";
import { McpLive } from "./mcp.ts";
import {
  createHandler,
  deleteHandler,
  listHandler,
  toggleHandler,
} from "./tasks/handlers.ts";

const logAuthBackendError = (error: AuthBackendError) =>
  Effect.logError("Auth backend failed", { cause: error.cause });

const authBackendResponse = () =>
  Effect.succeed(HttpServerResponse.empty({ status: 500 }));

const toAuthBackendError = <E>(error: E) =>
  Predicate.isTagged(error, "AuthBackendError")
    ? error
    : new AuthBackendError({ cause: error });

const PgLive = PgClient.layerConfig({
  url: Config.Redacted("DATABASE_URL"),
});

const TasksRepoLive = TasksRepo.layer.pipe(
  Layer.provide(Database.layer),
  Layer.provide(SecureRandom.layerWebCrypto)
);

const BetterAuthLive = Layer.unwrap(
  AuthDb.pipe(Effect.map(({ db }) => BetterAuth.layer(db)))
);

const AuthDbFull = AuthDbLive.pipe(Layer.provide(PgLive));

const BetterAuthFull = BetterAuthLive.pipe(Layer.provide(AuthDbFull));

const CurrentUserProviderFull = CurrentUserProviderLive.pipe(
  Layer.provide(BetterAuthFull)
);

const tasksRpcLive = Layer.unwrap(
  Effect.gen(function* buildTasksRpc() {
    const repo = yield* TasksRepo;

    return TasksRpc.toLayer({
      "tasks.create": (payload) =>
        Effect.provideService(createHandler(payload), TasksRepo, repo),
      "tasks.delete": (payload) =>
        Effect.provideService(deleteHandler(payload.id), TasksRepo, repo),
      "tasks.list": () => Effect.provideService(listHandler(), TasksRepo, repo),
      "tasks.toggle": (payload) =>
        Effect.provideService(toggleHandler(payload.id), TasksRepo, repo),
    });
  })
).pipe(Layer.provide(TasksRepoLive));

const healthLive = HttpApiBuilder.group(Api, "health", (endpoints) =>
  endpoints.handle("health", () => Effect.succeed({ status: "ok" as const }))
);

const tasksApiLive = HttpApiBuilder.group(
  Api,
  "tasks",
  Effect.fn(function* buildTasksHandlers(handlers) {
    const repo = yield* TasksRepo;

    return handlers.handleAll({
      create: ({ payload }) =>
        Effect.provideService(createHandler(payload), TasksRepo, repo),
      list: () => Effect.provideService(listHandler(), TasksRepo, repo),
      remove: ({ params }) =>
        Effect.provideService(deleteHandler(params.id), TasksRepo, repo),
      toggle: ({ params }) =>
        Effect.provideService(toggleHandler(params.id), TasksRepo, repo),
    });
  })
);

const authRoute = Layer.unwrap(
  Effect.gen(function* buildAuthRoute() {
    const { auth } = yield* BetterAuth;

    return HttpRouter.use((router) =>
      router.add("*", "/api/auth/*", (request) =>
        Effect.gen(function* routeAuth() {
          const webRequest = yield* HttpServerRequest.toWeb(request);

          const response = yield* Effect.tryPromise({
            catch: (cause) => new AuthBackendError({ cause }),
            try: () => auth.handler(webRequest),
          });

          return HttpServerResponse.fromWeb(response);
        }).pipe(
          Effect.mapError(toAuthBackendError),
          Effect.tapErrorTag("AuthBackendError", logAuthBackendError),
          Effect.catchTag("AuthBackendError", authBackendResponse)
        )
      )
    );
  })
).pipe(Layer.provide(BetterAuthFull));

const apiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(healthLive),
  Layer.provide(tasksApiLive),
  Layer.provide(CurrentUserHttpLive),
  Layer.provide(
    Layer.mergeAll(BunServices.layer, BunHttpPlatform.layer, Etag.layer)
  )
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

export const AppLive = Layer.mergeAll(
  rpcLive,
  apiLive,
  McpLive,
  authRoute
).pipe(
  Layer.provide(
    Layer.mergeAll(CurrentUserProviderFull, BetterAuthFull, TasksRepoLive)
  )
);

const ObservabilityLive = Layer.unwrap(
  Effect.gen(function* buildObservability() {
    const url = yield* Config.URL("OTLP_TRACES_URL").pipe(Config.option);

    if (Option.isNone(url)) {
      return Layer.empty;
    }

    return OtlpTracer.layer({
      resource: { serviceName: "ns-effect-ui-api" },
      url: url.value.toString(),
    }).pipe(
      Layer.provide(OtlpSerialization.layerJson),
      Layer.provide(FetchHttpClient.layer)
    );
  })
);

export const main = Effect.gen(function* main() {
  const port = yield* Config.Port("PORT").pipe(Config.withDefault(3000));

  return yield* Layer.launch(
    HttpRouter.serve(AppLive).pipe(
      Layer.provide(ObservabilityLive),
      Layer.provide(BunHttpServer.layer({ port })),
      Layer.tap(() => Effect.logInfo(`API listening on port ${port}`))
    )
  );
});
