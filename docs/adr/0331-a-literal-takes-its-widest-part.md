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
  reading, that part may have the wider type: when the parts before it fit its type, the literal takes that type.
  This is the rule of ADR 0316 for branches.
- When neither of the two takes the other, as in `[{ id: 1 }, { id: 2, text: "b" }, full]`, inference looks for a later
  part whose type takes both, and reads that part first.
- Only the part that failed can widen the type. If the next failure is at another part, there is one more reading. After
  eight parts, the next reading may widen each part of each literal in the binding.
- When the wider literal then does not fit its place, the error is at the part that made it wider, as before.
- Only a type that a part already has can be the result. The literal does not make a new type from two parts.
- A spread must be a collection. A union that has a collection as one member is still an error.

## Consequences

- Each program that was correct before is still correct, and has the same types and the same emitted code, because
  it never gets the second reading.
- `[{ a: 1 }, { b: 2 }]` and `[1, "s"]` are still errors, with the same messages.
- Each part keeps its own type, so another use of `short` does not see the field `text`.
- A binding with such parts is read at most ten times. A table with 800 of them takes about 0.1 s.
- In a binding with more than eight such parts, a parameter without a type inside a literal can get a narrower type than
  the place of that literal says. A written type on the parameter prevents this.
- On wasm, a `Set`, `Map` or `List` that must change the layout of a part after it is made, such as a `Map` with the
  values `short` and `full`, is a diagnostic, in both orders, as before.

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
- **One more reading for each part, without a limit.** A table with 800 such rows took 14 s.
- **Widen in the first reading.** It is less code, but a literal in a place with a type then succeeds too early. In
  `p => take([short, p, full])`, where `take` has a `[Note]` parameter, `p` lost the field `text`.
