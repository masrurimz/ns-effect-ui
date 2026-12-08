import { TasksRpc } from "@ns-effect-ui/contracts";
import { UiRpc } from "effect/ui";

import { ApiClient } from "../api/api-client.ts";
import { TasksTag } from "./tasks-query.ts";

export class CreateTaskCommand extends UiRpc.CommandService<CreateTaskCommand>()(
  "pulse/CreateTask",
  {
    client: ApiClient,
    group: TasksRpc,
    invalidates: () => [TasksTag],
    tag: "tasks.create",
  }
) {}
