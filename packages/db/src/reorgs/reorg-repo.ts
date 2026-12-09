import { DatabaseError } from "@ns-effect-ui/domain";
import { sql } from "drizzle-orm";
import { Effect, Schema } from "effect";

import type { DatabaseClient } from "../database.ts";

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
