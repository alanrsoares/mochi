# 0298 A wasm extern is a function value

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0175](0175-wasm-show-str-and-externs-as-imports.md), [ADR 0216](0216-wasm-user-ffi-externs.md), [ADR 0215](0215-wasm-task-through-jspi.md)
- **Refs:** [ADR 0296](0296-a-function-crosses-between-wasm-and-js.md), [ADR 0278](0278-an-extern-says-how-its-host-fails.md)

## Context

A wasm import is a function that a call names, and not a closure. So a program could call an extern
only with all its arguments. `queries |> map(matches)` and `field(record)` were diagnostics.

`packages/web` showed three more limits:

- `extern write<A> : Cell<A> -> A -> () = set "value"` was a diagnostic. An import for a `set` gets a
  JS copy of a record, so a `set` on a record is a struct operation in the program (ADR 0216). That
  needs the struct type, and `Cell<A>` has one for each `A`.
- `Task.fromPromise` was a diagnostic (ADR 0278).
- The hole `_` of a pipe was a diagnostic in each module other than the entry.

## Decision

1. **An extern that is not called with all its arguments becomes a function of the program.** The
   lowering makes one function for such an extern, `(a, b) => extern(a, b)`, with the type of the
   extern, and each such use refers to it. A call with all the arguments still calls the import. The
   passes for functions then give partial calls, one copy for each type, and one closure for each name
   (ADR 0296).
2. **A `get` or `set` on a record with a type variable finds its struct type at each call.** The
   checker knows the type of the argument there, and the operation is the same as for a record
   without a type variable. A field that such a `set` names is mutable in each record that has it.
3. **`Task.fromPromise` gives its function to the host**, as a function crosses to JS (ADR 0296). The
   host runs the runtime's `Task.fromPromise`, so a rejection and an exception are the same
   `HostError` as on JS. The task waits as it does for an extern that returns a `Task`.
4. **The linker leaves the hole `_` as it is.** It gave the hole the name of a prelude function.

## Consequences

- A program can use each module of `packages/web` on wasm. `packages/web/src/fixtures/page.mochi`
  uses all nine, and its tests run on both backends.
- A program that calls its externs with all their arguments has the same bytes as before.
- JS code that gets an extern as a value gets a function that calls the host's function. On JS it gets
  the host's function itself.
- An extern that returns a `Task`, and one with `meta` or `lazy`, are still diagnostics as values.
- A module of `packages/web` alone is not always a wasm program. A generic export, and an export with
  a `Task` or a `Dict` in its type, are still diagnostics for an entry module.

## Rejected

- **An exact closure for each import, made by the code generator.** Generic externs, partial calls and
  the identity of a function would each need a second implementation.
- **Send the record of a generic `set` to the host.** The host would write to a copy, and the program
  would not see it.
