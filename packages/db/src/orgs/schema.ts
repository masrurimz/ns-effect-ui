import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const orgs = pgTable(
  "orgs",
  {
    createdAt: timestamp("created_at").notNull().defaultNow(),
    endsAt: timestamp("ends_at"),
    id: text("id").primaryKey(),
    kind: text("kind"),
    name: text("name"),
    parentId: text("parent_id"),
    path: text("path").notNull().unique(),
  },
  (table) => [
    check("orgs_id_format", sql`${table.id} ~ '^[a-z0-9]+$'`),
    check(
      "orgs_path_format",
      sql`${table.path} ~ '^[a-z0-9]+(\\.[a-z0-9]+)*$'`
    ),
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: "orgs_parent_id_orgs_id_fkey",
    }),
    index("orgs_path_idx").on(table.path),
    index("orgs_parent_idx").on(table.parentId),
  ]
);
