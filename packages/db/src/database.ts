import { PgClient } from "@effect/sql-pg";
import * as PgDrizzle from "drizzle-orm/effect-postgres";
import { Config, Context, Layer } from "effect";
import type { Effect } from "effect";

const dbEffect = PgDrizzle.makeWithDefaults();

export class Database extends Context.Service<
  Database,
  Effect.Success<typeof dbEffect>
>()("db/Database") {
  static readonly layer = Layer.effect(Database, dbEffect).pipe(
    Layer.provide(
      PgClient.layerConfig({ url: Config.Redacted("DATABASE_URL") })
    )
  );
}
