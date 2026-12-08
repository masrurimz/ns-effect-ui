import { BunRuntime } from "@effect/platform-bun";

import { main } from "./server.ts";

BunRuntime.runMain(main);
