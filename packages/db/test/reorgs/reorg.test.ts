import { expect, layer } from "@effect/vitest";
import { sql } from "drizzle-orm";
import { ConfigProvider, DateTime, Effect } from "effect";

import { Database } from "../../src/database.ts";
import { orgChangeEvents } from "../../src/reorgs/schema.ts";
import { TestPostgres } from "../support/postgres.ts";

const Tenant = "tenant";

layer(TestPostgres.layer, {
  excludeTestServices: true,
  timeout: "120 seconds",
})("reorg database behavior", (it) => {
  it.effect(
    "list_due_reorg_tenants returns tenants with due unapplied events",
    () =>
      Effect.gen(function* dueTenants() {
        const url = yield* (yield* TestPostgres).database;
        const provider = ConfigProvider.fromEnv({ env: { DATABASE_URL: url } });

        yield* Effect.gen(function* check() {
          const db = yield* Database;

          yield* db.withTenant(
            Tenant,
            db.insert(orgChangeEvents).values({
              actorId: "inviter",
              effectiveAt: DateTime.toDateUtc(
                DateTime.makeUnsafe("2026-12-01T00:00:00Z")
              ),
              id: "event-1",
              tenantId: Tenant,
            })
          );

          const rows = yield* db.execute(
            sql`SELECT tenant_id FROM list_due_reorg_tenants()`
          );

          expect(rows.rows).toEqual([{ tenant_id: Tenant }]);
        }).pipe(
          Effect.provide(Database.layer),
          Effect.provideService(ConfigProvider.ConfigProvider, provider)
        );
      })
  );
});
