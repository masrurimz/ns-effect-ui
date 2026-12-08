import { CreateTask, CurrentUserProvider } from "@ns-effect-ui/contracts";
import { Database } from "@ns-effect-ui/db";
import {
  CurrentUser,
  Forbidden,
  TaskNotFound,
  TaskSchema,
} from "@ns-effect-ui/domain";
import { Effect, Layer, Schema } from "effect";
import { McpProtocol, McpSchema, McpServer, Tool, Toolkit } from "effect/ai";
import { SecureRandom } from "effect/crypto";

import {
  createHandler,
  deleteHandler,
  listHandler,
  toggleHandler,
} from "./handlers.ts";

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

const Registrations = Layer.unwrap(
  Effect.gen(function* buildRegistrations() {
    const database = yield* Database;
    const provider = yield* CurrentUserProvider;
    const random = yield* SecureRandom.SecureRandom;

    const Auth = McpServer.middleware<{ provides: CurrentUser }>()(
      (effect, { headers }) =>
        Effect.gen(function* authenticate() {
          const subject = yield* provider
            .get(headers)
            .pipe(
              Effect.mapError(
                () => new McpUnauthorized({ message: "Unauthorized" })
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
            Effect.provideService(
              Effect.provideService(createHandler(input), Database, database),
              SecureRandom.SecureRandom,
              random
            ),
          "tasks.delete": (input) =>
            Effect.provideService(deleteHandler(input.id), Database, database),
          "tasks.list": () =>
            Effect.map(
              Effect.provideService(listHandler(), Database, database),
              (tasks) => ({ tasks })
            ),
          "tasks.toggle": (input) =>
            Effect.provideService(toggleHandler(input.id), Database, database),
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
