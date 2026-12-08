import { PgClient } from "@effect/sql-pg";
import { DatabaseError } from "@ns-effect-ui/domain";
import { sql } from "drizzle-orm";
import * as PgDrizzle from "drizzle-orm/effect-postgres";
import { Config, Context, Effect, Layer, Schema } from "effect";
import type { Effect as EffectType } from "effect";

const dbEffect = PgDrizzle.makeWithDefaults();

export type DatabaseClient = Effect.Success<typeof dbEffect>;

const TenantRow = Schema.Struct({ tenant: Schema.NullOr(Schema.String) });

export const currentTenantId = (db: DatabaseClient) =>
  Effect.gen(function* readTenant() {
    const rows = yield* db
      .execute(
        sql`SELECT nullif(current_setting('app.tenant_id', true), '') AS tenant`
      )
      .pipe(Effect.mapError((cause: unknown) => new DatabaseError({ cause })));

    const [first] = rows.rows;

    const decoded = yield* Schema.decodeUnknownEffect(TenantRow)(
      first ?? { tenant: null }
    ).pipe(Effect.mapError((cause: unknown) => new DatabaseError({ cause })));

    return decoded.tenant ?? undefined;
  });

export type DatabaseService = Effect.Success<typeof dbEffect> & {
  readonly withTenant: <A, E, R>(
    tenantId: string | undefined,
    effect: EffectType.Effect<A, E, R>
  ) => EffectType.Effect<A, E | DatabaseError, R>;
};

export class Database extends Context.Service<Database, DatabaseService>()(
  "db/Database"
) {
  static readonly layer = Layer.effect(
    Database,
    Effect.gen(function* makeDatabase() {
      const db = yield* dbEffect;

      const withTenant = <A, E, R>(
        tenantId: string | undefined,
        effect: EffectType.Effect<A, E, R>
      ) =>
        Effect.gen(function* runInTenant() {
          if (tenantId === undefined) {
            return yield* new DatabaseError({
              cause: new Error("tenant context missing"),
            });
          }

          return yield* db
            .transaction((tx) =>
              Effect.gen(function* inTx() {
                yield* tx
                  .execute(
                    sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`
                  )
                  .pipe(
                    Effect.mapError(
                      (cause: unknown) => new DatabaseError({ cause })
                    )
                  );

                return yield* effect;
              })
            )
            .pipe(
              Effect.catchTag("SqlError", (cause) =>
                Effect.fail(new DatabaseError({ cause }))
              )
            );
        });

      const service: DatabaseService = Object.assign(db, { withTenant });

      return Database.of(service);
    })
  ).pipe(
    Layer.provide(
      PgClient.layerConfig({ url: Config.Redacted("DATABASE_URL") })
    )
  );
}

export const listDueReorgTenants = (db: DatabaseClient) =>
  Effect.gen(function* listDue() {
    const rows = yield* db
      .execute(sql`SELECT tenant_id FROM list_due_reorg_tenants()`)
      .pipe(Effect.mapError((cause: unknown) => new DatabaseError({ cause })));

    const TenantIdRow = Schema.Struct({ tenant_id: Schema.String });

    const decoded = yield* Schema.decodeUnknownEffect(
      Schema.Array(TenantIdRow)
    )(rows.rows).pipe(
      Effect.mapError((cause: unknown) => new DatabaseError({ cause }))
    );

    return decoded.map((row) => row.tenant_id);
  });
