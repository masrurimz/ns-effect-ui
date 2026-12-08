import { expect, layer } from "@effect/vitest";
import { TasksRpc } from "@ns-effect-ui/contracts";
import { Unauthorized } from "@ns-effect-ui/domain";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import { RpcClient, RpcSerialization } from "effect/rpc";

import {
  TestApi,
  TestApiLive,
  baseUrl,
  membersForUser,
  promoteToAdmin,
  signUp,
} from "./support/test-api.ts";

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

    it.effect(
      "lets a user read their own tasks over REST but not create in another tenant",
      () =>
        Effect.gen(function* viewerRest() {
          const { databaseUrl } = yield* TestApi;
          const first = yield* signUp("viewer-rest@example.com");
          const second = yield* signUp("viewer-rest-other@example.com");

          const [firstMember] = yield* membersForUser(
            databaseUrl,
            first.userId
          );

          const firstRootOrgId = yield* Effect.fromNullishOr(
            firstMember?.orgId
          ).pipe(Effect.orDie);

          const list = yield* HttpClient.execute(
            HttpClientRequest.get(`${baseUrl}/api/tasks`).pipe(
              HttpClientRequest.bearerToken(second.token)
            )
          );

          expect(list.status).toBe(200);
          expect(yield* list.json).toEqual([]);

          const created = yield* HttpClient.execute(
            HttpClientRequest.post(`${baseUrl}/api/tasks`).pipe(
              HttpClientRequest.bearerToken(second.token),
              HttpClientRequest.bodyJsonUnsafe({
                orgId: firstRootOrgId,
                priority: "high",
                tag: "Core",
                title: "Write tests",
              })
            )
          );

          expect(created.status).toBe(404);

          const firstList = yield* HttpClient.execute(
            HttpClientRequest.get(`${baseUrl}/api/tasks`).pipe(
              HttpClientRequest.bearerToken(first.token)
            )
          );

          expect(firstList.status).toBe(200);
          expect(yield* firstList.json).toEqual([]);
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

        yield* promoteToAdmin(databaseUrl, userId);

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
