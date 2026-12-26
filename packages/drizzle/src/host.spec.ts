// What only Postgres has: two schemas with one table name, and a value in the text of an error.
import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { pgSchema, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { change, rows } from "./host";

const columns = { id: uuid("id"), body: text("body") };
const schema = {
  notes: pgTable("notes", columns),
  old: pgSchema("archive").table("notes", columns),
};

const open = async () => {
  const client = new PGlite();
  await client.exec(`
    CREATE SCHEMA archive;
    CREATE TABLE notes (id UUID, body TEXT);
    CREATE TABLE archive.notes (id UUID, body TEXT);`);
  return drizzle(client, { schema });
};

const add = (table: string, column: string, value: string) =>
  ({
    _tag: "Insert",
    _0: {
      table,
      values: [{ _0: { column, value: { _tag: "JStr", value } } }],
      test: { _tag: "EveryRow" },
    },
  }) as const;

test("a table in another schema is another table", async () => {
  const db = await open();
  await change(db, [add("archive.notes", "body", "old")]);
  const count = async (table: string) =>
    (await rows(db, table, ["body"], { _tag: "EveryRow" }, [], -1)).length;
  expect([await count("notes"), await count("archive.notes")]).toEqual([0, 1]);
}, 30_000);

test("an error does not show a value of the statement", async () => {
  const db = await open();
  const failed = change(db, [add("notes", "id", "my-secret")]);
  await expect(failed).rejects.toThrow('invalid input syntax for type uuid: "…"');
}, 30_000);
