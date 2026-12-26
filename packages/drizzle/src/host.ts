/** Runtime adapter: the data of `@mochi-lang/query` -> Drizzle (ADR 0312). Each error is thrown;
 * `drizzle.mochi` turns the promises into tasks. */

import { fromHost, type Json, toHost } from "@mochi-lang/json/runtime";
import {
  and,
  asc,
  type Column,
  DrizzleQueryError,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  isTable,
  lt,
  lte,
  ne,
  or,
  type SQL,
  sql,
  type Table,
} from "drizzle-orm";
import { nameOf } from "./name";

// A variant of `@mochi-lang/query` at run time.
type Order = "Equal" | "NotEqual" | "Above" | "AtLeast" | "Below" | "AtMost";
type Compare = {
  readonly column: string;
  readonly order: { readonly _tag: Order };
  readonly value: Json;
};
type OneOf = { readonly column: string; readonly values: readonly Json[] };
type Test =
  | { readonly _tag: "EveryRow" }
  | { readonly _tag: "Compare"; readonly _0: Compare }
  | { readonly _tag: "OneOf"; readonly _0: OneOf }
  | { readonly _tag: "Both" | "Either"; readonly _0: Test; readonly _1: Test }
  | { readonly _tag: "Not"; readonly _0: Test };
type Sort = { readonly _0: { readonly column: string; readonly isDown: boolean } };
type Value = { readonly _0: { readonly column: string; readonly value: Json } };
type Rows = { readonly table: string; readonly values: readonly Value[]; readonly test: Test };
type Change = { readonly _tag: "Insert" | "Update" | "Remove"; readonly _0: Rows };
type Row = Readonly<Record<string, unknown>>;

// The builders of Drizzle have one type per database, and this file is for each of them.
// biome-ignore lint/suspicious/noExplicitAny: no common type
type Db = any;

const tableOf = (db: Db, name: string): Table => {
  for (const table of Object.values(db._.fullSchema ?? {}))
    if (isTable(table) && nameOf(table) === name) return table;
  throw new Error(`the database has no table '${name}'. Give the schema to \`drizzle\``);
};

/** The name of a column in the schema, and the column with the name `name` in the database. */
const columnOf = (table: Table, name: string): readonly [string, Column] => {
  const found = Object.entries(getTableColumns(table)).find(([, column]) => column.name === name);
  if (!found) throw new Error(`table '${nameOf(table)}' has no column '${name}'`);
  return found;
};

const toValue = (column: Column, json: Json): unknown => {
  const value = toHost(json);
  return column.dataType === "date" && typeof value === "number" ? new Date(value) : value;
};

// `None` is equal to `None`, and an empty column is not equal to a value (ADR 0311).
const COMPARE: Record<Order, (column: Column, value: unknown) => SQL | undefined> = {
  Equal: (column, value) => (value === null ? isNull(column) : eq(column, value)),
  NotEqual: (column, value) =>
    value === null ? isNotNull(column) : or(ne(column, value), isNull(column)),
  Above: gt,
  AtLeast: gte,
  Below: lt,
  AtMost: lte,
};

const testOf = (table: Table, test: Test): SQL | undefined => {
  switch (test._tag) {
    case "EveryRow":
      return sql`1 = 1`;
    case "Compare": {
      const [, column] = columnOf(table, test._0.column);
      return COMPARE[test._0.order._tag](column, toValue(column, test._0.value));
    }
    case "OneOf": {
      const [, column] = columnOf(table, test._0.column);
      const values = test._0.values.map((value) => toValue(column, value));
      const given = values.filter((value) => value !== null);
      return or(
        given.length > 0 ? inArray(column, given) : sql`1 = 0`,
        given.length < values.length ? isNull(column) : undefined,
      );
    }
    case "Both":
      return and(testOf(table, test._0), testOf(table, test._1));
    case "Either":
      return or(testOf(table, test._0), testOf(table, test._1));
    case "Not":
      // A comparison with an empty column is neither true nor false in SQL. Here it is false.
      return sql`(${testOf(table, test._0)}) is not true`;
  }
};

const toRow = (row: Row): Json =>
  fromHost(
    Object.fromEntries(
      Object.entries(row).map(([name, value]) => [
        name,
        value instanceof Date ? value.getTime() : value,
      ]),
    ),
  );

/** The error of the database, without the values of the statement. Drizzle puts it into one that
 * has them, and Postgres puts a value that it cannot read between quotes. */
const causeOf = (error: unknown): unknown => {
  if (!(error instanceof DrizzleQueryError && error.cause)) return error;
  const { name, message } = error.cause;
  const safe = new Error(
    error.params.reduce<string>((text, value) => text.replaceAll(`"${value}"`, '"…"'), message),
  );
  safe.name = name;
  return safe;
};

export const rows = async (
  db: Db,
  name: string,
  columns: readonly string[],
  test: Test,
  sorts: readonly Sort[],
  limit: number,
): Promise<readonly Json[]> => {
  const table = tableOf(db, name);
  const fields =
    columns.length > 0
      ? Object.fromEntries(columns.map((column) => [column, columnOf(table, column)[1]]))
      : { one: sql`1` };
  const query = db
    .select(fields)
    .from(table)
    .where(testOf(table, test))
    .orderBy(
      ...sorts.map(({ _0: { column, isDown } }) =>
        (isDown ? desc : asc)(columnOf(table, column)[1]),
      ),
    );
  try {
    const found: readonly Row[] = await (limit < 0 ? query : query.limit(limit));
    return found.map(toRow);
  } catch (error) {
    throw causeOf(error);
  }
};

/** A change that gives one row for each row that it changed. */
const statement = (db: Db, table: Table, { _tag, _0: { values, test } }: Change) => {
  const row = () =>
    Object.fromEntries(
      values.map(({ _0: { column: name, value } }) => {
        const [key, column] = columnOf(table, name);
        return [key, toValue(column, value)];
      }),
    );
  const query =
    _tag === "Insert"
      ? db.insert(table).values(row())
      : _tag === "Update"
        ? db.update(table).set(row()).where(testOf(table, test))
        : db.delete(table).where(testOf(table, test));
  return query.returning({ one: sql`1` });
};

export const step = (change: Change): Change => change;

/** Does all changes or none, and gives the number of rows that they changed. */
export const change = async (db: Db, changes: readonly Change[]): Promise<number> => {
  const on = (tx: Db, what: Change) => statement(tx, tableOf(db, what._0.table), what);
  try {
    const [only] = changes;
    if (only && changes.length === 1) return (await on(db, only)).length;
    // A synchronous SQLite ends the transaction when the function returns, so it has no `await`.
    if (db.resultKind === "sync")
      return db.transaction((tx: Db) =>
        changes.reduce((count, what) => count + on(tx, what).all().length, 0),
      );
    return await db.transaction(async (tx: Db) => {
      let count = 0;
      for (const what of changes) count += (await on(tx, what)).length;
      return count;
    });
  } catch (error) {
    throw causeOf(error);
  }
};
