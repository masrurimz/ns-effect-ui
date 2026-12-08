import { Forbidden, TaskNotFound, TaskSchema } from "@ns-effect-ui/domain";
import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CreateTask, CurrentUserHttp } from "./current-user.ts";

const taskErrors = [TaskNotFound, Forbidden] as const;

export const HealthGroup = HttpApiGroup.make("health").add(
  HttpApiEndpoint.get("health", "/health", {
    success: Schema.Struct({ status: Schema.Literal("ok") }),
  })
);

export const TasksGroup = HttpApiGroup.make("tasks")
  .add(
    HttpApiEndpoint.get("list", "/tasks", {
      error: taskErrors,
      success: Schema.Array(TaskSchema),
    })
  )
  .add(
    HttpApiEndpoint.post("create", "/tasks", {
      error: taskErrors,
      payload: CreateTask,
      success: TaskSchema,
    })
  )
  .add(
    HttpApiEndpoint.post("toggle", "/tasks/:id/toggle", {
      error: taskErrors,
      params: Schema.Struct({ id: Schema.String }),
      success: TaskSchema,
    })
  )
  .add(
    HttpApiEndpoint.delete("remove", "/tasks/:id", {
      error: taskErrors,
      params: Schema.Struct({ id: Schema.String }),
    })
  )
  .middleware(CurrentUserHttp);

export const Api = HttpApi.make("ns-effect-ui")
  .add(HealthGroup)
  .add(TasksGroup)
  .prefix("/api");
