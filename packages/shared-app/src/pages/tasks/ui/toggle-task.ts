import { TasksRpc } from "@ns-effect-ui/contracts";
import { UiRpc } from "effect/ui";

import { ApiClient, TasksTag } from "../../../shared/api/index.ts";

export class ToggleTaskCommand extends UiRpc.CommandService<ToggleTaskCommand>()(
  "pulse/ToggleTask",
  {
    client: ApiClient,
    group: TasksRpc,
    invalidates: () => [TasksTag],
    tag: "tasks.toggle",
  }
) {}
