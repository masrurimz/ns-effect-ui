import {
  CurrentUserProvider,
  CurrentUserRpcLive,
  TasksRpc,
} from "@ns-effect-ui/contracts";
import {
  can,
  CurrentUser,
  Forbidden,
  TaskNotFound,
} from "@ns-effect-ui/domain";
import type { Action, Task } from "@ns-effect-ui/domain";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { RpcClient, RpcSerialization, RpcTest } from "effect/rpc";
import type * as RpcClientError from "effect/rpc/RpcClientError";

import { TokenStore } from "./token-store.ts";

export type TasksRpcClient = RpcClient.FromGroup<
  typeof TasksRpc,
  RpcClientError.RpcClientError
>;

const authorize = (action: Action) =>
  Effect.gen(function* checkAccess() {
    const user = yield* CurrentUser;

    if (!can(user, action)) {
      return yield* new Forbidden({
        decisionId: "legacy",
        message: "Forbidden",
        rules: ["no_grant"],
      });
    }

    return user.id;
  });

const normalizeBaseUrl = (baseUrl: string) => baseUrl.replace(/\/+$/u, "");

export class ApiClient extends Context.Service<ApiClient, TasksRpcClient>()(
  "shared/ApiClient"
) {
  static layer(options: {
    readonly baseUrl: string;
  }): Layer.Layer<ApiClient, never, TokenStore> {
    return Layer.effect(
      ApiClient,
      Effect.gen(function* build() {
        const tokenStore = yield* TokenStore;

        const baseUrl = normalizeBaseUrl(options.baseUrl);

        const protocolLayer = RpcClient.layerProtocolHttp({
          transformClient: (client) =>
            client.pipe(
              HttpClient.mapRequestEffect((request) =>
                tokenStore.get.pipe(
                  Effect.map((token) =>
                    Option.isSome(token)
                      ? HttpClientRequest.bearerToken(token.value)(request)
                      : request
                  )
                )
              )
            ),
          url: `${baseUrl}/rpc`,
        }).pipe(
          Layer.provide(
            Layer.succeed(
              RpcSerialization.RpcSerialization,
              RpcSerialization.json
            )
          )
        );

        return yield* RpcClient.make(TasksRpc).pipe(
          Effect.provide(protocolLayer)
        );
      })
    ).pipe(Layer.provide(FetchHttpClient.layer));
  }

  static layerTest(
    seed: readonly Task[] = []
  ): Layer.Layer<ApiClient, never, TokenStore> {
    return Layer.effect(
      ApiClient,
      Effect.gen(function* build() {
        const tasks: Task[] = seed.map((task) => ({ ...task }));
        let nextId = tasks.length + 1;

        const handlers = TasksRpc.toLayer({
          "tasks.create": (payload) =>
            Effect.gen(function* create() {
              yield* authorize("task.create");
              const id = `test-task-${nextId}`;
              nextId += 1;

              const task: Task = {
                done: false,
                id,
                priority: payload.priority,
                tag: payload.tag,
                title: payload.title,
              };

              tasks.unshift(task);

              return { ...task };
            }),
          "tasks.delete": (payload) =>
            Effect.gen(function* remove() {
              yield* authorize("task.delete");

              const index = tasks.findIndex((task) => task.id === payload.id);

              if (index === -1) {
                return yield* new TaskNotFound({ id: payload.id });
              }

              tasks.splice(index, 1);

              return yield* Effect.void;
            }),
          "tasks.list": () =>
            Effect.gen(function* list() {
              yield* authorize("task.read");

              return tasks.map((task) => ({ ...task }));
            }),
          "tasks.toggle": (payload) =>
            Effect.gen(function* toggle() {
              yield* authorize("task.toggle");
              const target = tasks.find((task) => task.id === payload.id);

              if (target === undefined) {
                return yield* new TaskNotFound({ id: payload.id });
              }

              const updated = { ...target, done: !target.done };

              tasks.splice(tasks.indexOf(target), 1, updated);

              return { ...updated };
            }),
        });

        const testUser = {
          id: "test-user",
          name: "Test User",
          role: "admin" as const,
        };

        const provider = Layer.succeed(CurrentUserProvider, {
          get: () => Effect.succeed(testUser),
        });

        const server = Layer.mergeAll(handlers, CurrentUserRpcLive).pipe(
          Layer.provideMerge(provider)
        );

        return yield* RpcTest.makeClient(TasksRpc).pipe(Effect.provide(server));
      })
    );
  }
}
