import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";

/** A new database in memory, with no rows. */
export const open = () => {
  const client = new Database(":memory:");
  client.run("CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  client.run(`CREATE TABLE notes (
    id INTEGER PRIMARY KEY, body TEXT NOT NULL, due_at INTEGER,
    is_done INTEGER NOT NULL DEFAULT 0, level TEXT NOT NULL DEFAULT 'low', type TEXT,
    author INTEGER REFERENCES people (id))`);
  return drizzle(client, { schema });
};
