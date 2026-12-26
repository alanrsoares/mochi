# 0322 An open record takes an optional field

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md)

## Context

`r => r.b` has an open record type: it takes any record that has `b`. When unification meets a
record with one more field, it adds that field to the open part. It always added the field as
required, so an optional field failed at once:

```mochi
type R = { a?: number, b: number }
let each : (R -> number) -> number = f => …
let n = each(r => r.b)
// record field 'a' is optional but required on the other side
```

The function does not read `a`, so the program is correct. The result also depended on the side:
`[x] |> map(r => r.b)` passed, and `[(r: R) => 1, r => r.b]` did not.

A call compared the parameter with the argument, but the error text is about the argument. So
`f({ x: 1, y: 2 })` for a parameter `{ x: number }` said "missing field 'y'".

## Decision

- A field that an open record gets from another record is optional if it is optional there.
- A call compares the argument with the parameter, in that order. An error names what is wrong
  with the argument: `cannot unify "s" with number`, and `record has extra field 'y'`.

A function that reads the field as required still fails, because then the field is already in its
type. No program that passed before fails now because of the first rule.
