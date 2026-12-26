# 0311 Typed queries, as data that a database or Drizzle can run

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0310](0310-bindings-for-a-server-and-a-database.md)

## Context

A row from `@mochi/bun/sqlite` is `Json`, so the compiler finds no wrong column and no wrong type.
Drizzle finds them in TypeScript: it computes the type of a row from the type of a table, with mapped
and conditional types. Mochi types have no such computation, so a direct binding of Drizzle would give
rows with no type.

The goal is a binding of Drizzle, with its migrations and its Postgres. The part that Mochi must
have first is the same for both: columns that carry a type.

## Decision

A new package `@mochi/query` describes tables and queries. It has no database in it.

```mochi
type Notes = Notes

let notes : Table<Notes> = table("notes")
let id = notes->column("id", number)
let body = notes->column("body", text)
let due = notes->column("due", optional(number))

let open = notes
  ->find(pick((id, body, due) => { id, body, due })->get(id)->get(body)->get(due))
  ->where(due->is(None))
  ->orderBy([down(id)])

let add = text => notes->insert([body->to(text)])
let rename = (n, text) => notes->update([body->to(text)], id->is(n))
let drop = n => notes->remove(id->is(n))
```

1. **A column has two types: its table and its value**, `Column<Notes, string>`. `Notes` is a variant
   with one constructor, because a type alias would be equal to every other table.
2. **`pick` takes a function, and each `get` gives it one more column.** Currying gives the type: after
   the last `get`, the query has the type that the function returns. So a row is a record that the
   program chooses, and only the columns in use are read.
3. **A query is data: a variant, not SQL text.** The module `@mochi/bun/query` has `all`, `first` and
   `change`, which turn it into SQL with `?` for each value and run it on SQLite. A binding of Drizzle
   will turn the same data into its `eq`, `and` and `select`, and programs keep their queries.
4. **`update` and `remove` always take a condition.** `everyRow` says it when a program means all rows.
5. **A test is true or false.** `None` is equal to `None`, a comparison with an empty column is false, and
   `opposite` makes that true. SQL has a third answer there, which a program with `Option` does not
   expect.
6. **A row that does not fit its columns is an `Err`** that names the table and the column.

The compiler needs no change. It finds each of these: a value of a wrong type, a column of another
table in a condition, in a `pick` or in an `insert`, two columns in the wrong order, and an `optional`
column that is read as a plain value.

## Consequences

- The program says what the tables are, and nobody compares that with the database before a query
  runs. The binding of Drizzle can do this, from one schema.
- An `insert` that leaves out a column with no default is an `Err` of the database, not of the compiler.
- Queries over two tables are not in the first version. `rows` with SQL stays for them.

## Alternatives rejected

- **A compiler plugin that reads a Drizzle schema.** It gives the shortest programs, but it types only
  Drizzle, and it must follow each change of it.
- **A record of columns that becomes a record of values.** It needs a type that maps over the fields of
  a record. That is a change of the type system for one library.
- **SQL text with types**, as in `sql<{ id: number }>`. The type is a promise that nobody checks.
