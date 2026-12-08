import { TasksRpc } from "@ns-effect-ui/contracts";
import { Query, UiRpc } from "effect/ui";

import { ApiClient } from "../../../shared/api/index.ts";

export const TasksTag = Query.Tag("pulse/tasks");

export class TasksQuery extends UiRpc.QueryService<TasksQuery>()(
  "pulse/Tasks",
  {
    client: ApiClient,
    group: TasksRpc,
    staleTime: "30 seconds",
    tag: "tasks.list",
    tags: [TasksTag],
  }
) {}
