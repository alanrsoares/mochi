import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "./schema-pg";

/** A new Postgres in this process, with no rows. */
export const open = () => {
  const client = new PGlite();
  // PGlite does the statements in order, so the first query waits for this one.
  void client.exec(`
    CREATE TABLE people (id SERIAL PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE notes (
      id SERIAL PRIMARY KEY, body TEXT NOT NULL, due_at TIMESTAMP,
      is_done BOOLEAN NOT NULL DEFAULT false, level TEXT NOT NULL DEFAULT 'low', type JSONB,
      author INTEGER REFERENCES people (id), size BIGINT);`);
  return drizzle(client, { schema });
};
