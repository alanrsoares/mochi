import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const people = pgTable("people", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
});

export const notes = pgTable("notes", {
  id: serial("id").primaryKey(),
  body: text("body").notNull(),
  due: timestamp("due_at"),
  isDone: boolean("is_done").notNull().default(false),
  level: text("level", { enum: ["low", "high"] })
    .notNull()
    .default("low"),
  type: jsonb("type"),
  author: integer("author").references(() => people.id),
  size: bigint("size", { mode: "bigint" }),
});
