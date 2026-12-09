import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  timestamp,
  text,
} from "drizzle-orm/pg-core";

import { orgs } from "../orgs/schema.ts";

export const orgEdges = pgTable(
  "org_edges",
  {
    changeEventId: text("change_event_id").notNull(),
    childId: text("child_id"),
    hierarchy: text("hierarchy"),
    parentId: text("parent_id").notNull(),
    tenantId: text("tenant_id"),
    validFrom: timestamp("valid_from", { withTimezone: true }),
    validTo: timestamp("valid_to", { withTimezone: true }),
  },
  (table) => [
    primaryKey({
      columns: [
        table.tenantId,
        table.hierarchy,
        table.childId,
        table.validFrom,
      ],
      name: "org_edges_pkey",
    }),
    check(
      "org_edges_hierarchy",
      sql`${table.hierarchy} IN ('ledger','structure')`
    ),
    check(
      "org_edges_valid_range",
      sql`${table.validTo} IS NULL OR ${table.validTo} > ${table.validFrom}`
    ),
    foreignKey({
      columns: [table.tenantId, table.parentId],
      foreignColumns: [orgs.tenantId, orgs.id],
      name: "org_edges_parent_org_fkey",
    }),
    foreignKey({
      columns: [table.tenantId, table.childId],
      foreignColumns: [orgs.tenantId, orgs.id],
      name: "org_edges_child_org_fkey",
    }),
    index("org_edges_parent_idx").on(
      table.tenantId,
      table.hierarchy,
      table.parentId
    ),
  ]
);

export const orgChangeEvents = pgTable(
  "org_change_events",
  {
    actorId: text("actor_id").notNull(),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    id: text("id"),
    tenantId: text("tenant_id"),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.id],
      name: "org_change_events_pkey",
    }),
    index("org_change_events_due_idx").on(table.tenantId, table.effectiveAt),
    index("org_change_events_applied_idx").on(table.appliedAt),
  ]
);
