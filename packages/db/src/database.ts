import { PgClient } from "@effect/sql-pg";
import * as PgDrizzle from "drizzle-orm/effect-postgres";
import type { Effect } from "effect";
import { Context, Layer, Redacted } from "effect";

const dbEffect = PgDrizzle.makeWithDefaults();

export class Database extends Context.Service<
  Database,
  Effect.Success<typeof dbEffect>
>()("db/Database") {
  static readonly layer = Layer.effect(Database, dbEffect);

  static readonly layerFromUrl = (url: string) =>
    Database.layer.pipe(
      Layer.provide(PgClient.layer({ url: Redacted.make(url) }))
    );
}
