import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { orgs } from "../orgs/schema.ts";

export const tasks = pgTable("tasks", {
  createdAt: timestamp("created_at").notNull().defaultNow(),
  done: boolean("done").notNull().default(false),
  id: text("id").primaryKey(),
  orgId: text("org_id")
    .notNull()
    .references(() => orgs.id),
  ownerId: text("owner_id").notNull(),
  priority: text("priority").notNull(),
  tag: text("tag").notNull(),
  title: text("title").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
