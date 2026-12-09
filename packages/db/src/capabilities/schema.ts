import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  timestamp,
  text,
  unique,
} from "drizzle-orm/pg-core";

import { orgs } from "../orgs/schema.ts";

export const orgCapabilities = pgTable(
  "org_capabilities",
  {
    capability: text("capability").notNull(),
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    ownerOrgId: text("owner_org_id"),
    tenantId: text("tenant_id").notNull(),
    validFrom: timestamp("valid_from", { withTimezone: true }).notNull(),
    validTo: timestamp("valid_to", { withTimezone: true }),
  },
  (table) => [
    unique("org_capabilities_tenant_id_key").on(table.tenantId, table.id),
    check(
      "org_capabilities_valid_range",
      sql`${table.validTo} IS NULL OR ${table.validTo} > ${table.validFrom}`
    ),
    foreignKey({
      columns: [table.tenantId, table.orgId],
      foreignColumns: [orgs.tenantId, orgs.id],
      name: "org_capabilities_org_fkey",
    }),
    foreignKey({
      columns: [table.tenantId, table.ownerOrgId],
      foreignColumns: [orgs.tenantId, orgs.id],
      name: "org_capabilities_owner_org_fkey",
    }),
    index("org_capabilities_org_idx").on(
      table.tenantId,
      table.orgId,
      table.capability
    ),
  ]
);
