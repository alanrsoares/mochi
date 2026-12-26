import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const people = sqliteTable("people", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
});

export const notes = sqliteTable("notes", {
  id: integer("id").primaryKey(),
  body: text("body").notNull(),
  due: integer("due_at", { mode: "timestamp_ms" }),
  isDone: integer("is_done", { mode: "boolean" }).notNull().default(false),
  level: text("level", { enum: ["low", "high"] })
    .notNull()
    .default("low"),
  type: text("type", { mode: "json" }),
  author: integer("author").references(() => people.id),
});
