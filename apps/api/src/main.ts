import { BunRuntime } from "@effect/platform-bun";
import { Effect } from "effect";

import { main } from "./server.ts";

BunRuntime.runMain(Effect.scoped(main));
