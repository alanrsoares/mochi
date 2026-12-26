/** Runtime adapter: SQLite values <-> the `Json` variant of `@mochi-lang/json`. Each error is thrown;
 * the externs of `sqlite.mochi` have `try`. */

import { Database, type SQLQueryBindings } from "bun:sqlite";
import { fromHost, type Json, toHost } from "@mochi-lang/json/runtime";

type Done = { readonly changes: number; readonly lastId: number };

const toValue = (json: Json): SQLQueryBindings => {
  const value = toHost(json);
  return typeof value === "object" && value !== null
    ? JSON.stringify(value)
    : (value as SQLQueryBindings);
};

const toRow = (row: unknown): Json => {
  for (const [name, value] of Object.entries(row as Record<string, unknown>))
    if (value instanceof Uint8Array) throw new TypeError(`column '${name}' has bytes`);
  return fromHost(row);
};

export const open = (path: string): Database => new Database(path);

export const run = (db: Database, sql: string, values: readonly Json[]): Done => {
  const done = db.run(sql, values.map(toValue));
  return { changes: done.changes, lastId: Number(done.lastInsertRowid) };
};

export const rows = (db: Database, sql: string, values: readonly Json[]): readonly Json[] =>
  db
    .query(sql)
    .all(...values.map(toValue))
    .map(toRow);
