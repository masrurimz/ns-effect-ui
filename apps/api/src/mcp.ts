import { CreateTask, CurrentUserProvider } from "@ns-effect-ui/contracts";
import { AccessRepo, Database, TasksRepo } from "@ns-effect-ui/db";
import {
  CurrentUser,
  Forbidden,
  TaskNotFound,
  TaskSchema,
} from "@ns-effect-ui/domain";
import { Effect, Layer, Predicate, Schema } from "effect";
import { McpProtocol, McpSchema, McpServer, Tool, Toolkit } from "effect/ai";
import { SecureRandom } from "effect/crypto";

import { AccessLive } from "./access/access-live.ts";
import {
  createHandler,
  deleteHandler,
  listHandler,
  toggleHandler,
} from "./tasks/handlers.ts";

class McpUnauthorized extends Schema.Error<
  McpUnauthorized,
  { readonly brand: unique symbol }
>("McpUnauthorized")({
  ...McpSchema.McpErrorBase.fields,
  _tag: Schema.tag("McpUnauthorized"),
  code: Schema.tag(-32_001),
}) {}

const TaskFailure = Schema.Union([Forbidden, TaskNotFound]);

const TaskId = Schema.Struct({ id: Schema.String });

const ListTasks = Tool.make("tasks.list", {
  dependencies: [CurrentUser],
  description: "List the current user's tasks",
  failure: TaskFailure,
  success: Schema.Struct({ tasks: Schema.Array(TaskSchema) }),
});

const CreateTaskTool = Tool.make("tasks.create", {
  dependencies: [CurrentUser],
  description: "Create a task for the current user",
  failure: TaskFailure,
  parameters: CreateTask,
  success: TaskSchema,
});

const ToggleTask = Tool.make("tasks.toggle", {
  dependencies: [CurrentUser],
  description: "Toggle whether the current user's task is done",
  failure: TaskFailure,
  parameters: TaskId,
  success: TaskSchema,
});

const DeleteTask = Tool.make("tasks.delete", {
  dependencies: [CurrentUser],
  description: "Delete a task owned by the current user",
  failure: TaskFailure,
  parameters: TaskId,
});

const TasksToolkit = Toolkit.make(
  ListTasks,
  CreateTaskTool,
  ToggleTask,
  DeleteTask
);

const AccessLiveFull = AccessLive.pipe(
  Layer.provide(AccessRepo.layer),
  Layer.provide(Database.layer),
  Layer.provide(SecureRandom.layerWebCrypto)
);

const Registrations = Layer.unwrap(
  Effect.gen(function* buildRegistrations() {
    const repo = yield* TasksRepo;
    const accessRepo = yield* AccessRepo;
    const provider = yield* CurrentUserProvider;

    const Auth = McpServer.middleware<{ provides: CurrentUser }>()(
      (effect, { headers }) =>
        Effect.gen(function* authenticate() {
          const subject = yield* provider
            .get(headers)
            .pipe(
              Effect.mapError((error) =>
                Predicate.isTagged(error, "Unauthorized")
                  ? new McpUnauthorized({ message: "Unauthorized" })
                  : new McpSchema.InternalError({ message: "Internal error" })
              )
            );

          return yield* Effect.provideService(effect, CurrentUser, subject);
        })
    );

    return McpServer.toolkit(TasksToolkit).pipe(
      Layer.provide(Auth.layer),
      Layer.provide(
        TasksToolkit.toLayer({
          "tasks.create": (input) =>
            Effect.provideService(createHandler(input), TasksRepo, repo).pipe(
              Effect.provideService(AccessRepo, accessRepo),
              Effect.provide(AccessLiveFull),
              Effect.catchTag("DatabaseError", Effect.die),
              Effect.catchTag("ConfigError", Effect.die),
              Effect.catchTag("SqlError", Effect.die)
            ),
          "tasks.delete": (input) =>
            Effect.provideService(
              deleteHandler(input.id),
              TasksRepo,
              repo
            ).pipe(
              Effect.provide(AccessLiveFull),
              Effect.catchTag("DatabaseError", Effect.die),
              Effect.catchTag("ConfigError", Effect.die),
              Effect.catchTag("SqlError", Effect.die)
            ),
          "tasks.list": () =>
            Effect.map(
              Effect.provideService(listHandler(), TasksRepo, repo).pipe(
                Effect.provideService(AccessRepo, accessRepo),
                Effect.provide(Layer.merge(AccessLiveFull, Database.layer)),
                Effect.catchTag("DatabaseError", Effect.die),
                Effect.catchTag("ConfigError", Effect.die),
                Effect.catchTag("SqlError", Effect.die)
              ),
              (tasks) => ({ tasks })
            ),
          "tasks.toggle": (input) =>
            Effect.provideService(
              toggleHandler(input.id),
              TasksRepo,
              repo
            ).pipe(
              Effect.provide(AccessLiveFull),
              Effect.catchTag("DatabaseError", Effect.die),
              Effect.catchTag("ConfigError", Effect.die),
              Effect.catchTag("SqlError", Effect.die)
            ),
        })
      )
    );
  })
);

export const McpLive = McpServer.layerHttp({
  name: "ns-effect-ui-api",
  path: "/mcp",
  protocols: [McpProtocol.v2025_11_25],
  registrations: Registrations,
  version: "0.1.0",
});
