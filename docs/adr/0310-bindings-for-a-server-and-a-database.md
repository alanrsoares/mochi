# 0310 Bindings for a server and a database

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0063](0063-bun-standard-library.md)

## Context

The bindings covered the browser well and the server almost not at all. A program that keeps data and
answers requests had to declare each extern itself.

## Decision

1. `@mochi/web/http` and `@mochi/web/socket` are the client side. They work in a browser and in Bun, on
   JavaScript and wasm.
2. `@mochi/bun/server` is `Bun.serve`: a function from a `Request` to a `Task` of a `Reply`, and one
   more function for sockets. ADR 0063 left HTTP to `@mochi/web`, but only Bun can listen.
3. `@mochi/bun/sqlite` is `bun:sqlite`. **A row is `Json`.** The compiler does not know the tables, so a
   row with a type that the program only claims could be wrong at run time. With `Json`, the program
   says what it expects, and a wrong column is a `None`.
4. Each failure is a `Result` or a `Task`. An error in the server goes to the log, and the client gets
   the status 500 with no reason.

## Consequences

- The body of a request and of an answer is text. Files and streams need another function.
- A column with bytes is an error, because `Json` has no bytes.
- The server and the database run on JavaScript only, where Bun is.

## Alternatives rejected

- **A row of any record type, as in `rows : … -> [a]`.** It is shorter, and it lies when a column changes.
- **`Task` for the database.** `bun:sqlite` does not wait, and a `Result` keeps `atomic` simple.
