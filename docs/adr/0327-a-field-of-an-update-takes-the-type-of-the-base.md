# 0327 A field of an update takes the type of the base

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0021](0021-record-update-spread.md),
  [ADR 0325](0325-a-literal-takes-the-type-of-its-place.md)

## Context

After ADR 0325 each part of a literal takes the type of its place, but not in an update:

```mochi
type Opt = { size?: number, name: string }
type Order = { id: number, items: [Opt] }
let first : Order = { id: 1, items: [{ name: "a" }, { size: 1, name: "b" }] }  // correct
let next = (o: Order) =>
  { ...o, items: [{ name: "a" }, { size: 1, name: "b" }] }                     // record missing field 'size'
```

An update keeps the type of its base, so the type of `items` is known: it is the one that `o` has.
An update is the usual way to change a state, and there the literal is as correct as in a new record.

## Decision

- Inference first reads each program as before. Only after an error in a literal or in a branch of a
  field, it reads the fields a second time, after the base. A field then takes the type that the base
  has for it.
- The second reading happens only when the base has a type with an optional field or a union for the wrong field.
  Another type gives the same error again, and at each level of nested updates that would double the time.
- When the update itself has a written type, a field takes its type there first. This is for a field that
  the base does not have (ADR 0292).
- An update is a part of a literal, as in ADR 0325: `[{ ...o, items: […] }, o]`, and an update in a field of
  another update.

## Consequences

- A program that was correct before is still correct, with the same types and the same emitted code.
- An error about a part that is wrong names that part: `record has extra field 'c'`, where it said
  `record missing field 'c'`.
- An update in an update is read again one time for each level around it.

## Not covered

- A base without a known type: `o => { ...o, items: [{ name: "a" }, { size: 1, name: "b" }] }` is an error, as
  a literal without an expected type is.
- An array that spreads another one, `[...o.items, { name: "c" }]`, follows the rule of arrays.

## Alternatives rejected

- **Only the written type of the update.** `(o: Order) => { ...o, items: […] }` has none, and this is the most
  usual form.
- **Read the base first in each update.** Then the order of the constraints changes for programs that are
  correct now.
