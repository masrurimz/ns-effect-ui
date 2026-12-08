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
import { HttpClient, HttpClientRequest } from "effect/http";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Ref from "effect/Ref";
import { RpcClient, RpcSerialization, RpcTest } from "effect/rpc";
import type * as RpcClientError from "effect/rpc/RpcClientError";

import { TokenStore } from "../auth/token-store.ts";
import { ApiBaseUrl, normalizeApiBaseUrl } from "./api-base-url.ts";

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

export class ApiClient extends Context.Service<ApiClient, TasksRpcClient>()(
  "shared/ApiClient"
) {
  static readonly layer = Layer.effect(
    ApiClient,
    Effect.gen(function* build() {
      const tokenStore = yield* TokenStore;

      const baseUrl = normalizeApiBaseUrl(yield* ApiBaseUrl);

      const protocolLayer = RpcClient.layerProtocolHttp({
        transformClient: (client) =>
          client.pipe(
            HttpClient.mapRequestEffect((request) =>
              tokenStore.get.pipe(
                Effect.map((token) =>
                  Option.isSome(token)
                    ? HttpClientRequest.bearerToken(
                        Redacted.value(token.value)
                      )(request)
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
  );

  static layerTest(
    seed: readonly Task[] = []
  ): Layer.Layer<ApiClient, never, TokenStore> {
    return Layer.effect(
      ApiClient,
      Effect.gen(function* build() {
        const state = yield* Ref.make({
          nextId: seed.length + 1,
          tasks: seed.map((task) => ({ ...task })),
        });

        const handlers = TasksRpc.toLayer({
          "tasks.create": (payload) =>
            Effect.gen(function* create() {
              yield* authorize("task.create");

              const task = yield* Ref.modify(state, (current) => {
                const created: Task = {
                  done: false,
                  id: `test-task-${current.nextId}`,
                  priority: payload.priority,
                  tag: payload.tag,
                  title: payload.title,
                };

                return [
                  created,
                  {
                    nextId: current.nextId + 1,
                    tasks: [created, ...current.tasks],
                  },
                ];
              });

              return { ...task };
            }),
          "tasks.delete": (payload) =>
            Effect.gen(function* remove() {
              yield* authorize("task.delete");

              const current = yield* Ref.get(state);

              const index = current.tasks.findIndex(
                (task) => task.id === payload.id
              );

              if (index === -1) {
                return yield* new TaskNotFound({ id: payload.id });
              }

              yield* Ref.set(state, {
                ...current,
                tasks: current.tasks.filter((_, i) => i !== index),
              });

              return yield* Effect.void;
            }),
          "tasks.list": () =>
            Effect.gen(function* list() {
              yield* authorize("task.read");

              const current = yield* Ref.get(state);

              return current.tasks.map((task) => ({ ...task }));
            }),
          "tasks.toggle": (payload) =>
            Effect.gen(function* toggle() {
              yield* authorize("task.toggle");

              const current = yield* Ref.get(state);

              const target = current.tasks.find(
                (task) => task.id === payload.id
              );

              if (target === undefined) {
                return yield* new TaskNotFound({ id: payload.id });
              }

              const updated = { ...target, done: !target.done };

              yield* Ref.set(state, {
                ...current,
                tasks: current.tasks.map((task) =>
                  task.id === payload.id ? updated : task
                ),
              });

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
