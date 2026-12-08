import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { user } from "../auth/schema.ts";
import { orgs } from "../orgs/schema.ts";

export const seats = pgTable(
  "seats",
  {
    createdAt: timestamp("created_at").notNull().defaultNow(),
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id),
    roleKey: text("role_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    validFrom: timestamp("valid_from").notNull().defaultNow(),
    validTo: timestamp("valid_to"),
  },
  (table) => [
    index("seats_user_idx").on(table.userId),
    index("seats_org_idx").on(table.orgId),
  ]
);

export const roleOverrides = pgTable(
  "role_overrides",
  {
    action: text("action").notNull(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id),
    roleKey: text("role_key").notNull(),
    scope: text("scope").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.orgId, table.roleKey, table.action],
      name: "role_overrides_pkey",
    }),
    check(
      "role_overrides_scope",
      sql`${table.scope} IN ('self','own_org','subtree')`
    ),
    check("role_overrides_role", sql`${table.roleKey} <> ''`),
    check(
      "role_overrides_locked",
      sql`${table.action} NOT IN ('org.create','org.role.edit','org.seat.assign_chair','org.seat.assign_member','org.seat.assign_officer','org.seat.remove')`
    ),
  ]
);

export const accessDecisions = pgTable(
  "access_decisions",
  {
    action: text("action").notNull(),
    at: timestamp("at").notNull().defaultNow(),
    decision: text("decision").notNull(),
    id: text("id").primaryKey(),
    reasons: jsonb("reasons")
      .notNull()
      .default(sql`'[]'::jsonb`),
    resourceId: text("resource_id"),
    resourceType: text("resource_type"),
    subjectId: text("subject_id").notNull(),
  },
  (table) => [
    index("access_decisions_subject_idx").on(table.subjectId),
    check(
      "access_decisions_decision",
      sql`${table.decision} IN ('allow','deny')`
    ),
  ]
);
