import { fileURLToPath } from "node:url";

import { BunRuntime } from "@effect/platform-bun";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Effect } from "effect";

import { Database } from "./database.ts";

const migrationsDir = fileURLToPath(new URL("../migrations/", import.meta.url));

const program = Effect.gen(function* migrateDatabase() {
  const db = yield* Database;
  yield* migrate(db, { migrationsFolder: migrationsDir });
  yield* Effect.logInfo("migrated");
});

BunRuntime.runMain(program.pipe(Effect.provide(Database.layer)));

