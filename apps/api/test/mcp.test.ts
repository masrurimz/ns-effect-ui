import { PgClient } from "@effect/sql-pg";
import { expect, layer } from "@effect/vitest";
import { Database, user } from "@ns-effect-ui/db";
import { TestPostgres } from "@ns-effect-ui/db/testing";
import { TaskSchema } from "@ns-effect-ui/domain";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer, Option, Redacted, Schema } from "effect";
import { McpClient, McpProtocol } from "effect/ai";
import type { McpSchema } from "effect/ai";
import { SecureRandom } from "effect/crypto";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServer,
} from "effect/http";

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

const requireTool = Effect.fn("requireTool")(
  (tools: readonly McpSchema.Tool[], name: string) =>
    Effect.sync(() =>
      Option.getOrThrowWith(
        Option.fromUndefinedOr(
          tools.find((candidate) => candidate.name === name)
        ),
        () => new Error(`Missing MCP tool ${name}`)
      )
    )
);

const createAndList = Effect.fn("createAndList")(function* createAndList() {
  const client = yield* McpClient.McpClient;
  const tools = yield* client.listTools();

  expect(tools.map((tool) => tool.name)).toEqual([
    "tasks.list",
    "tasks.create",
    "tasks.toggle",
    "tasks.delete",
  ]);

  const create = yield* requireTool(tools, "tasks.create");

  const created = yield* client.callTool({
    arguments: { priority: "high", tag: "Core", title: "MCP task" },
    schema: TaskSchema,
    tool: create,
  });

  expect(created).toMatchObject({
    done: false,
    priority: "high",
    tag: "Core",
    title: "MCP task",
  });

  const list = yield* requireTool(tools, "tasks.list");

  const listed = yield* client.callTool({
    arguments: {},
    schema: Schema.Struct({ tasks: Schema.Array(TaskSchema) }),
    tool: list,
  });

  expect(listed.tasks).toEqual([created]);

  return created;
});

layer(TestApiLive, { excludeTestServices: true, timeout: "120 seconds" })(
  "mcp over http",
  (it) => {
    it.effect("initializes, lists tools, creates and lists tasks", () =>
      Effect.gen(function* adminMcp() {
        const { databaseUrl } = yield* TestApi;
        const { token, userId } = yield* signUp("admin-mcp@example.com");
        yield* Effect.gen(function* promote() {
          const db = yield* Database;
          yield* db
            .update(user)
            .set({ role: "admin" })
            .where(eq(user.id, userId));
        }).pipe(Effect.provide(Database.layerFromUrl(databaseUrl)));

        yield* createAndList().pipe(
          Effect.provide(
            McpClient.layerHttp({
              headers: { authorization: `Bearer ${token}` },
              name: "ns-effect-ui-test",
              protocol: McpProtocol.v2025_11_25,
              url: `${baseUrl}/mcp`,
              version: "0.1.0",
            })
          ),
          Effect.scoped
        );
      })
    );

    it.effect("rejects calls without a bearer token", () =>
      Effect.gen(function* anonymousMcp() {
        const failure = yield* Effect.gen(function* anonymous() {
          const client = yield* McpClient.McpClient;
          const tools = yield* client.listTools();
          const create = yield* requireTool(tools, "tasks.create");

          return yield* client.callTool({
            arguments: { priority: "high", tag: "Core", title: "Nope" },
            tool: create,
          });
        }).pipe(
          Effect.provide(
            McpClient.layerHttp({
              name: "ns-effect-ui-test",
              protocol: McpProtocol.v2025_11_25,
              url: `${baseUrl}/mcp`,
              version: "0.1.0",
            })
          ),
          Effect.scoped,
          Effect.flip
        );

        expect(failure._tag).toBe("McpClientError");
      })
    );
  }
);
