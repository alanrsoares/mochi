# 0318 Wasm: a value that holds a member converts to one that holds its union

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0217](0217-wasm-mixed-unions-are-js-values.md),
  [ADR 0316](0316-a-member-fits-its-union.md)
- **Refs:** #436

## Context

`[1, 2]` can be used where `[string | number]` is expected. On wasm the two have different layouts: an
array of `f64`, and an array of JS values. The backend boxed a member alone (ADR 0217), but not a
member in an array, an `Option` or a tuple. The module then failed validation, which the compiler
reported as its own bug.

## Decision

- Such a value converts where it meets the other type: an argument, a payload, a written type, a
  result, a branch and an argument of `recur`. It goes to its JS value and back, with the converters
  that an export uses (ADR 0180). A module gets these converters only for the types in it that
  differ by a mixed union.
- An argument of `recur` that is a member alone boxes too.
- `Set`, `Map` and `List` have no converters, and the index of a `Set` or a `Map` uses a hash that is
  not the same for a member and for the union. For them it is a diagnostic at the place of the use.

## Consequences

- The conversion copies the value, so its cost grows with the size of the value. A program without
  a mixed union does not change.
- A program with one can grow. The program `runtime-tuple-let-union` went from 2,153 to 3,201 bytes.
- For a collection, make it with the union from the start: `Set.add` on a `Set<string | number>`, or
  `Set.fromArray` of an array with that type.

## Not chosen

- **A literal takes the layout of the type that is expected.** It is faster for `[1, 2]`, but a value
  with a name still needs the conversion.
- **One layout for all arrays.** Each `[number]` would hold boxed values.
