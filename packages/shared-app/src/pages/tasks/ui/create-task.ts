import { TasksRpc } from "@ns-effect-ui/contracts";
import { UiRpc } from "effect/ui";

import { ApiClient } from "../../../shared/api/index.ts";
import { TasksTag } from "../api/tasks-query.ts";

export class CreateTaskCommand extends UiRpc.CommandService<CreateTaskCommand>()(
  "pulse/CreateTask",
  {
    client: ApiClient,
    group: TasksRpc,
    invalidates: () => [TasksTag],
    tag: "tasks.create",
  }
) {}
