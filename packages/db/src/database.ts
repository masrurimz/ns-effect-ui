import { PgClient } from "@effect/sql-pg";
import { Context, Effect, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";

export class Database extends Context.Service<Database, SqlClient.SqlClient>()(
  "db/Database"
) {
  static readonly layer = Layer.effect(
    Database,
    Effect.gen(function* build() {
      const sql = yield* SqlClient.SqlClient;

      return Database.of(sql);
    })
  );

  static readonly layerFromUrl = (url: string) =>
    Database.layer.pipe(
      Layer.provide(PgClient.layer({ url: Redacted.make(url) }))
    );
}
