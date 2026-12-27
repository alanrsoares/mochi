# 0331 A literal takes the type of its widest part

- **Status:** Accepted
- **Date:** 2026-12-27
- **Extends:** [ADR 0316](0316-a-member-fits-its-union.md),
  [ADR 0323](0323-an-optional-field-can-be-absent-inside-a-type.md)
- **Amends:** [ADR 0325](0325-a-literal-takes-the-type-of-its-place.md) (a literal without an expected type)

## Context

The first part of a literal gave the type of the others. So the order of the parts decided whether a
program was correct:

```mochi
type Note = { id: number, text?: string }
let full : Note = { id: 1, text: "a" }
let short = { id: 2 }
let one = [full, short]     // [Note]
let two = [short, full]     // record missing field 'text'
```

The same was true for a spread, `[...shorts, ...fulls]`, and for the keys and values of a `Map`. The branches of
a conditional accept both orders since ADR 0316.

## Decision

- An array, `List`, `Set` or `Map` literal without an expected type joins its parts as the branches of a
  conditional do. When a part does not fit the type of the parts before it, and that type fits the part, the
  literal takes the type of the part.
- Only a type that a part already has can be the result. The literal does not make a new type from two parts.
- With an expected type, nothing changes (ADR 0325).

## Consequences

- Each program that was correct before is still correct, and has the same types and the same emitted code.
- `[{ a: 1 }, { b: 2 }]` and `[1, "s"]` are still errors.
- Each part keeps its own type, so another use of `short` does not see the field `text`.
- On wasm, the parts of an array or a tuple are converted to the layout of the result. A `Map` or a `List` with
  such parts is a diagnostic there, in both orders, as before.

## Not covered

- Three parts where no part has the widest type: `{ a?: number, c: number }` and `{ b?: number, c: number }` do not
  join to a record with both fields. The program must write the type.

## Alternatives rejected

- **Make a record with optional fields from the parts.** ADR 0325 gives the reason: a wrong field name would not be an
  error.
