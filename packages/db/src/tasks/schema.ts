import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const tasks = pgTable("tasks", {
  createdAt: timestamp("created_at").notNull().defaultNow(),
  done: boolean("done").notNull().default(false),
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  priority: text("priority").notNull(),
  tag: text("tag").notNull(),
  title: text("title").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
