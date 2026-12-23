# 0269 A `switch` over a string union is exhaustive

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0081](0081-string-literal-unions.md)
- **Refs:** #324

## Context

The checker runs before inference, so it sees patterns and no types. A string has always
one more value for it. For `(size: "small" | "large")` with both cases it said
`'""' is not matched`, and the only way out was a `_` case. That case then hid each new
member of the union.

## Decision

A string column of a `switch` is complete when the type of the column is a union of
strings and the arms name every member. The error names a member that no arm has.

- The checker finds each gap that a type cannot close: a constructor, a bool, a number, a
  length. For this it takes the strings in the arms as all the strings.
- Inference finds the strings that no arm has (`literal-switches.mochi`). It runs when the
  whole module has typed, because a later use can still give a value its type. It finds the
  union at each place of a pattern: a constructor field, a tuple, a record or an array.
- Both use one algorithm, `checkExhaustiveM`. Its `StrDomain` argument says what a string
  pattern knows about the other strings of its type.

## Consequences

- A `switch` on a plain `string` still needs `_`. Its error is now a `type` error, not a
  `check` error, and it shows when the module has no other type error.
- `check` alone does not report a missing string. Every output of the compiler runs
  inference after it.
- `ModuleImports` has the constructors that a module imports, `reg`.
- The emitted code does not change. A value from a host that is not a member reaches the
  `non-exhaustive match` error in JS, and a trap in WebAssembly, as for a variant.
- `let f : Size -> number = size => switch size { ... }` still fails when the arms name two
  members. Inference reads the lambda before the annotation, and gives `size` the type
  `string`. Write the type on the parameter.

## Rejected

- **Give the checker the types.** The checker would run after inference, and a module with
  an error in its patterns would show type errors first.
- **Collect the open string columns in the checker, for inference to test.** An open column
  matters only when no other arm covers the row, so inference would run the same algorithm
  again on part of the data.
