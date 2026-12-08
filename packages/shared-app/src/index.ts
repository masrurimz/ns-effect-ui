import * as Layer from "effect/Layer";

import { TriggerHaptic } from "./domain/haptic.ts";
import { FetchPulseSnapshot } from "./domain/snapshot.ts";

export { FetchPulseSnapshot } from "./domain/snapshot.ts";

export { TriggerHaptic } from "./domain/haptic.ts";

export {
  FilterSchema,
  initialTasks,
  PrioritySchema,
  PulseSnapshotSchema,
  TaskSchema,
} from "./domain/task.ts";

export type { Filter, Priority, PulseSnapshot, Task } from "./domain/task.ts";

export {
  PulseApp,
  PulseMessageSchema,
  PulseModelSchema,
} from "./components/app.ts";

export type { PulseMessage, PulseModel } from "./components/app.ts";

export const SharedDomainLayer = Layer.mergeAll(
  FetchPulseSnapshot.layer,
  TriggerHaptic.layer
);
