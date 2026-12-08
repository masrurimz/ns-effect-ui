import * as Layer from "effect/Layer";

import { Authenticate } from "./domain/authenticate.ts";
import { CreateTaskCommand } from "./domain/create-task.ts";
import { DeleteTaskCommand } from "./domain/delete-task.ts";
import { TriggerHaptic } from "./domain/haptic.ts";
import { SessionQuery } from "./domain/session.ts";
import { FetchPulseSnapshot } from "./domain/snapshot.ts";
import { TasksQuery } from "./domain/tasks-query.ts";
import { ToggleTaskCommand } from "./domain/toggle-task.ts";

export { FetchPulseSnapshot } from "./domain/snapshot.ts";

export { TriggerHaptic } from "./domain/haptic.ts";

export { ApiBaseUrl, normalizeApiBaseUrl } from "./api/api-base-url.ts";

export { ApiClient } from "./api/api-client.ts";

export type { TasksRpcClient } from "./api/api-client.ts";

export { AuthClient } from "./api/auth-client.ts";

export type { AuthClientService, AuthCredentials } from "./api/auth-client.ts";

export { AuthFailure, AuthFailureReasonSchema } from "./api/auth-failure.ts";

export type { AuthFailureReason } from "./api/auth-failure.ts";

export {
  decodeStoredToken,
  TokenStore,
  tokenValueSchema,
} from "./api/token-store.ts";

export type { TokenStoreService } from "./api/token-store.ts";

export { AuthModeSchema, Authenticate } from "./domain/authenticate.ts";

export type { AuthMode } from "./domain/authenticate.ts";

export { SessionQuery } from "./domain/session.ts";

export { TasksQuery, TasksTag } from "./domain/tasks-query.ts";

export { CreateTaskCommand } from "./domain/create-task.ts";

export { ToggleTaskCommand } from "./domain/toggle-task.ts";

export { DeleteTaskCommand } from "./domain/delete-task.ts";

export type { PulseSnapshot } from "./domain/snapshot.ts";

export {
  FilterSchema,
  initialTasks,
  PrioritySchema,
  TaskSchema,
} from "@ns-effect-ui/domain";

export type { Filter, Priority, Task } from "@ns-effect-ui/domain";

export {
  PulseApp,
  PulseMessageSchema,
  PulseModelSchema,
} from "./components/app.ts";

export type { PulseMessage, PulseModel } from "./components/app.ts";

export const SharedDomainLayer = Layer.mergeAll(
  FetchPulseSnapshot.layer,
  TriggerHaptic.layer,
  SessionQuery.layer,
  TasksQuery.layer,
  Authenticate.layer,
  CreateTaskCommand.layer,
  ToggleTaskCommand.layer,
  DeleteTaskCommand.layer
);
