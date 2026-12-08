import { fileURLToPath } from "node:url";

import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Config, Effect, FileSystem, Layer } from "effect";

import { Database } from "./database.ts";

const migrationsDir = fileURLToPath(new URL("../migrations/", import.meta.url));

const migrate = Effect.gen(function* migrate() {
  const fs = yield* FileSystem.FileSystem;
  const sql = yield* Database;

  const files = (yield* fs.readDirectory(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .toSorted();

  const statements = yield* Effect.all(
    files.map((file) => fs.readFileString(`${migrationsDir}${file}`))
  );

  const steps = statements
    .flatMap((text) => text.split("--> statement-breakpoint"))
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);

  yield* Effect.forEach(steps, (statement) => sql.unsafe(statement), {
    discard: true,
  });
  yield* Effect.logInfo("migrated");
});

const DatabaseLive = Layer.unwrap(
  Effect.map(Config.String("DATABASE_URL"), (url) => Database.layerFromUrl(url))
);

BunRuntime.runMain(
  migrate.pipe(Effect.provide(Layer.mergeAll(DatabaseLive, BunServices.layer)))
);
