import * as Layer from "effect/Layer";

import { TriggerHaptic } from "./domain/haptic.ts";
import { FetchPulseSnapshot } from "./domain/snapshot.ts";

export { FetchPulseSnapshot } from "./domain/snapshot.ts";

export { TriggerHaptic } from "./domain/haptic.ts";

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
  TriggerHaptic.layer
);
