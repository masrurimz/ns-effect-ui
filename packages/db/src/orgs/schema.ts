import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  timestamp,
  text,
  unique,
} from "drizzle-orm/pg-core";

import { user } from "../auth/schema.ts";

export const orgs = pgTable(
  "orgs",
  {
    endsAt: timestamp("ends_at", { withTimezone: true }),
    id: text("id").notNull(),
    kindId: text("kind_id").notNull(),
    name: text("name"),
    tenantId: text("tenant_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tenantId, table.id], name: "orgs_pkey" }),
    unique("orgs_tenant_id_key").on(table.tenantId, table.id),
    check("orgs_id_format", sql`${table.id} ~ '^[a-z0-9]+$'`),
    index("orgs_tenant_idx").on(table.tenantId),
  ]
);

export const orgKinds = pgTable(
  "org_kinds",
  {
    baseKind: text("base_kind").notNull(),
    id: text("id").notNull(),
    tenantId: text("tenant_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tenantId, table.id], name: "org_kinds_pkey" }),
    check("org_kinds_id_format", sql`${table.id} ~ '^[a-z0-9]+$'`),
    check(
      "org_kinds_base_kind",
      sql`${table.baseKind} IN ('board','committee','team','personal')`
    ),
  ]
);

export const orgPaths = pgTable(
  "org_paths",
  {
    hierarchy: text("hierarchy").notNull(),
    orgId: text("org_id").notNull(),
    path: text("path").notNull(),
    tenantId: text("tenant_id").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.hierarchy, table.orgId],
      name: "org_paths_pkey",
    }),
    unique("org_paths_path_key").on(
      table.tenantId,
      table.hierarchy,
      table.path
    ),
    check(
      "org_paths_path_format",
      sql`${table.path} ~ '^[a-z0-9]+(\.[a-z0-9]+)*$'`
    ),
    foreignKey({
      columns: [table.tenantId, table.orgId],
      foreignColumns: [orgs.tenantId, orgs.id],
      name: "org_paths_org_fkey",
    }),
    index("org_paths_path_idx").on(table.tenantId, table.hierarchy, table.path),
  ]
);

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

export const invites = pgTable(
  "invites",
  {
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    email: text("email").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    id: text("id").primaryKey(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => user.id),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    roleKey: text("role_key").notNull(),
    targetOrgId: text("target_org_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [
    unique("invites_tenant_id_key").on(table.tenantId, table.id),
    check("invites_role_key", sql`${table.roleKey} <> ''`),
    foreignKey({
      columns: [table.tenantId, table.targetOrgId],
      foreignColumns: [orgs.tenantId, orgs.id],
      name: "invites_target_org_fkey",
    }),
    index("invites_tenant_email_idx").on(table.tenantId, table.email),
  ]
);
