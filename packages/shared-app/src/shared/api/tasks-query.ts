import { TasksRpc } from "@ns-effect-ui/contracts";
import { Query, UiRpc } from "effect/ui";

import { ApiClient } from "./api-client.ts";

export const TasksTag = Query.Tag("app/tasks");

export class TasksQuery extends UiRpc.QueryService<TasksQuery>()("app/Tasks", {
  client: ApiClient,
  group: TasksRpc,
  staleTime: "30 seconds",
  tag: "tasks.list",
  tags: [TasksTag],
}) {}
