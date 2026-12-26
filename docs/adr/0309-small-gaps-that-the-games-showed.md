# 0309 Small gaps that the games showed

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0068](0068-parse-only-syntax-batch.md)
- **Refs:** #344

## Context

Mochi Snake met five small gaps. Each one stopped the work with a parse error that did not say what to
write instead:

| Code | Error of today |
|---|---|
| `x => { f(x) }` | expected rbrace, got lparen |
| `((a, (b, c))) => a` | expected id, got lparen |
| `let [a, b] = xs` | expected id, got lbracket |
| `import { a as b } from "./m.mochi"` | expected rbrace, got id |
| `sin(x)` | unbound variable 'sin' |

## Decision

1. **A body in braces that cannot be a record is a block.** After `=>`, `{` starts a record only when
   `}`, `...`, or a name with `:`, `,` or `}` comes next. So `x => { f(x) }` is a block with one
   expression, and `x => { x }` stays a record.
2. **A pattern in a parameter or a `let` can have patterns in it**, when each of them always matches:
   a tuple or a record in a tuple, as in `((a, (b, { c }))) => …`. A name of its own holds the inner
   value, and the body takes it apart. That name has a `·` in it, which source code cannot write.
   A type comes only after the whole pattern. No new node reaches the type checker or a backend. The formatter prints the
   pattern as it was.
3. **The prelude gets `sin`, `cos`, `atan` and `exp`**, as `mochi:gpu` has them, so `atan` takes `y`
   and `x`. They work as `pow` does on each backend. A program with a name of its own keeps it.
4. **`let [a, b] = xs` stays an error, with a help text.** The type of an array does not say its
   length, so this `let` could fail. The text names `switch` and the tuple `let (a, b)`.
5. **`import { a as b }` stays an error, with a help text.** `import * as M` already solves a name that
   two modules share. The text shows it.

## Consequences

- A program that compiled before compiles to the same code.
- `{ f(x) }` after `=>` no longer needs a second statement or `do`. The formatter writes it as
  `do { f(x) }`, the form that files of today have.

## Alternatives rejected

- **An array `let` that gives an `Option`.** It would look like a `let` that always works.
- **A new name for an import.** 25 modules read the names of an import, in the type checker, each
  backend, the linker and the editor. The gain is one line in a rare case.
- **`log` and `random` in the prelude.** `log` looks like a message to the console, and `random` is not
  a pure function.
