import {
  Forbidden,
  TaskNotFound,
  TaskSchema,
  TenantSelectionRequired,
} from "@ns-effect-ui/domain";
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import { CreateTask, CurrentUserRpc } from "../current-user/current-user.ts";

const errors = Schema.Union([TaskNotFound, Forbidden, TenantSelectionRequired]);

export const TasksRpc = RpcGroup.make(
  Rpc.make("tasks.list", { error: errors, success: Schema.Array(TaskSchema) }),
  Rpc.make("tasks.create", {
    error: errors,
    payload: CreateTask,
    success: TaskSchema,
  }),
  Rpc.make("tasks.toggle", {
    error: errors,
    payload: Schema.Struct({ id: Schema.String }),
    success: TaskSchema,
  }),
  Rpc.make("tasks.delete", {
    error: errors,
    payload: Schema.Struct({ id: Schema.String }),
  })
).middleware(CurrentUserRpc);
