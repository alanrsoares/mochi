# 0312 Drizzle keeps the schema, and Mochi gets its columns from it

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0311](0311-typed-queries-as-data.md)

## Context

The queries of `@mochi/query` are data, so that Drizzle can run them. Drizzle adds what
`@mochi/bun/query` does not have: Postgres, migrations, and one schema that says what the tables are.

Two sides need that schema. `drizzle-kit` reads a TypeScript or JavaScript file to make the
migrations. Mochi needs a type for each column. If a person writes both, they will differ one day.

## Decision

A new package `@mochi/drizzle`, with `drizzle-orm` as a peer dependency.

1. **The schema stays a file of Drizzle**, `schema.ts`. `drizzle-kit` and other TypeScript code use it
   with no change.
2. **`mochi-drizzle schema.ts schema.mochi` writes the Mochi side.** It loads the schema and asks
   Drizzle for each column. With `--check` it only says whether the file is current. For a table
   `notes` it makes:
   - `notesTable` and `notes`, a record of columns, so a test is `notes.body->is("tea")`;
   - `notesRow`, which reads each column, and the type of that row;
   - `addNotes`, which takes a record. A column that must have a value is a field that must be there.
3. **The types come from the schema.** A column that can be empty is an `Option`, a column with a list
   of texts is a union of strings, and a date is a number of milliseconds. A column that Mochi has no
   type for, such as `bigint`, is left out, and a comment in the file says so. When such a column must have
   a value, the table has no `add` function. A name that cannot be in the file, or that would be in it
   two times, is an error of the generator.
4. **`all`, `first` and `change` give a `Task`**, because Postgres answers later. SQLite gets the same
   functions. An error has the message of the database, without the values of the statement.
5. **`changeAll` does a list of changes, all or nothing.** Changes of two tables have two types, so
   each one goes in as a `step`. It takes no function: the transaction of
   Drizzle for SQLite ends before a promise in it does, and then it keeps half of the work.
6. **The program makes the connection in TypeScript**, as Drizzle documents it, and gives it the
   schema: `drizzle(client, { schema })`.

A prototype ran one Mochi program on SQLite and on Postgres, with migrations from `drizzle-kit`. The
compiler found a missing field, an unknown field, a text that is not in the list of the column, a
column of another table, and an `Option` that is read as a plain value.

## Consequences

- A project has about two small files of TypeScript: the schema and the connection.
- After a change of the schema, somebody must run the generator. `--check` finds that in CI.
- An `insert` with `addNotes` finds a missing column. The plain `insert` of `@mochi/query` does not.
- The tests of the repository get `drizzle-orm` and PGlite, a Postgres that runs in the process.

## Not in the first version

Queries over two tables, relations, a transaction that reads and then writes, MySQL, and views.

## Alternatives rejected

- **The schema in Mochi.** It needs a Mochi form for each default, key, index and reference of
  Drizzle, and `drizzle-kit` cannot read a `.mochi` file.
- **A compiler plugin that reads `schema.ts`.** The compiler would run code of the project, and an
  editor would not see the types without it.
- **Columns that a person writes, with a check at the start of the program.** It finds the difference
  only when the program runs.
