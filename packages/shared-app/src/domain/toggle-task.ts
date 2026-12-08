import { TasksRpc } from "@ns-effect-ui/contracts";
import { UiRpc } from "effect/ui";

import { ApiClient } from "../api/api-client.ts";
import { TasksTag } from "./tasks-query.ts";

export class ToggleTaskCommand extends UiRpc.CommandService<ToggleTaskCommand>()(
  "pulse/ToggleTask",
  {
    client: ApiClient,
    group: TasksRpc,
    invalidates: () => [TasksTag],
    tag: "tasks.toggle",
  }
) {}
