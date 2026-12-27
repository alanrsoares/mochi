# 0332 A name beside a literal takes the type of the value

- **Status:** Accepted
- **Date:** 2026-12-27
- **Extends:** [ADR 0316](0316-a-member-fits-its-union.md)

## Context

The elements of an array pattern shared one type, and a number or bool literal gave it. So the
names beside the literal got the type of that literal, also when the array holds a union:

```mochi
let f = (xs: [bool | string]) => switch xs { | [true, b] => !b | _ => false }
f([true, "on"])   // `b` had the type `bool`, and is the string "on"
```

The type check accepted wrong programs. The backends trust the types, so a `switch` on `b` gave
one result on JavaScript and another on wasm. A string literal did not have the fault, because its
type is a variable (ADR 0304).

The parts of a constructor with one type parameter had a related fault: `P(true, b)` on
`P<bool | string>` was refused, because the type parameter became `bool`.

## Decision

- When a part of the type of the value is a union that is more than strings, inference gives that
  type to the pattern. An array or a list pattern takes the type of its elements from there, and a
  constructor takes its type parameters. Each part of the pattern must then fit its place.
- So `b`, `...rest` and `[true, ..._] as r` have the type of the value.
- A name for a pattern that is only that part keeps the narrow type. `1 as a` is a `number`,
  `Some(1) as r` is an `Option<number>`, and `{ k: 1 } as r` is a `{ k: number }`.
- The alternatives of an or-pattern can be literals of different types when the value is a union of
  these types: `| 0 | false`. Two arms already did this.

## Consequences

- A program that uses such a name as the narrow type is refused. It could give a wrong result.
- When the type of the value is not known at the `switch`, inference works as before: `[1, b]` makes
  an array of numbers.
- When two members of a union have the same shape, such as two records with one field name, inference
  does not choose one, and the pattern works as before.
