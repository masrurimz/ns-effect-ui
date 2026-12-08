import { TasksRpc } from "@ns-effect-ui/contracts";
import { UiRpc } from "effect/ui";

import { ApiClient, TasksTag } from "../../../shared/api/index.ts";

export class DeleteTaskCommand extends UiRpc.CommandService<DeleteTaskCommand>()(
  "pulse/DeleteTask",
  {
    client: ApiClient,
    group: TasksRpc,
    invalidates: () => [TasksTag],
    tag: "tasks.delete",
  }
) {}
