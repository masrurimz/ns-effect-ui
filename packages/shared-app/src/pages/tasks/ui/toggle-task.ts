import { TasksRpc } from "@ns-effect-ui/contracts";
import { UiRpc } from "effect/ui";

import { ApiClient } from "../../../shared/api/index.ts";
import { TasksTag } from "../api/tasks-query.ts";

export class ToggleTaskCommand extends UiRpc.CommandService<ToggleTaskCommand>()(
  "pulse/ToggleTask",
  {
    client: ApiClient,
    group: TasksRpc,
    invalidates: () => [TasksTag],
    tag: "tasks.toggle",
  }
) {}
