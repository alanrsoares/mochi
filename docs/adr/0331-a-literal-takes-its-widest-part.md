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

- Inference first reads each top-level binding by the old rule: the parts before give the type of the next one, or
  the place gives it (ADR 0325).
- When that fails at a part of an array, `List`, `Set` or `Map` literal, inference reads the binding again. In this
  reading that literal takes the widest type: inference reads each of its parts once, and then compares their types.
  When a part does not fit the type so far, the literal takes the type of the first part from there on that takes both.
- Only a top-level binding or expression starts a new reading, also for a literal in a local function.
- Only the literal that failed changes. If the next failure is in another literal, there is one more reading. After eight
  literals, the next reading may change each literal of the binding.
- When a value with the wider literal then does not fit its place, the error is at the part that failed first, as before.
- Only a type that a part already has can be the result. The literal does not make a new type from two parts.
- A spread must be a collection. A union that has a collection as one member is still an error.

## Consequences

- Each program that was correct before is still correct, and has the same types and the same emitted code, because
  it never gets the second reading.
- `[{ a: 1 }, { b: 2 }]` and `[1, "s"]` are still errors, with the same messages.
- Each part keeps its own type, so another use of `short` does not see the field `text`.
- A binding with such literals is read at most ten times. A table with 800 of them takes about 0.1 s.
- Callbacks in callbacks that each return such a literal still take two times as long for each level, because of the
  second reading of ADR 0325: ten levels take about 0.1 s.
- In a binding with more than eight such literals, a parameter without a type inside a literal can get a narrower type than
  the place of that literal says. A written type on the parameter prevents this.
- On wasm, a `Map`, and a `List` that another `List` spreads, cannot change the layout of their parts. A `Map` with the
  values `short` and `full` is a diagnostic in both orders, as before. `@{ Some(1), ...@{ None }, Some(word) }`, with
  `word : number | string`, is a diagnostic, and with `Some(word)` first it is correct, because the spread takes its
  type from the part before it.

## Not covered

- Three parts where no part has the widest type: `{ a?: number, c: number }` and `{ b?: number, c: number }` do not
  join to a record with both fields. The program must write the type.
- A parameter without a type takes the type of the parts before it. With `x => [short, full, x]` the function takes a
  `Note`; with `x => [short, x, full]` it takes a `{ id: number }`. A conditional has the same limit.
- The branches of a conditional or a `switch` do not look at later branches.
- Two functions whose parameters differ in an optional field do not join, in both orders. A conditional has the same
  limit.

## Alternatives rejected

- **Make a record with optional fields from the parts.** ADR 0325 gives the reason: a wrong field name would not be an
  error.
- **One more reading for each literal, without a limit.** A table with 800 such rows took 14 s.
- **Let each local function start its own readings.** The readings of all levels then multiplied: ten levels took 2 s.
- **Move the widest part to the front and read the literal again.** Nested literals then took `2 ^ n` steps, and a `Map`
  with the wide key in one entry and the wide value in another one did not end.
- **Widen in the first reading.** It is less code, but a literal in a place with a type then succeeds too early. In
  `p => take([short, p, full])`, where `take` has a `[Note]` parameter, `p` lost the field `text`.
