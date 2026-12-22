# 0252 Typed `==` on closed records compares their fields

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0171](0171-native-operators-in-both-backends.md) (typed `==` as `===`)
- **Refs:** [ADR 0084](0084-structural-eq.md), [ADR 0098](0098-optional-record-fields-and-labeled-props.md), [ADR 0251](0251-benchmarks-compare-with-handwritten-js.md)

## Context

`==` on two records called the runtime `eq`, which finds the keys at run time.
On two records of two numbers it was 21x slower than handwritten JavaScript on
Bun and 26x slower on Node. Inference knows the fields. A record with an extra
field does not fit a closed record type, so the type names every field of the value.

## Decision

- When inference types both operands as the same closed record, both backends
  emit `(a === b || (a.x === b.x && a.y === b.y))`, and `!(…)` for `!=`.
- The identity test comes first, because a record that holds `NaN` is equal to
  itself (`docs/semantics.md`, "Equality").
- A field that ADR 0171 compares with `===` uses it. Any other field calls `eq`,
  so a nested record is one call, not a longer expression.
- `eq` stays for a record with an optional field, an open row, no fields, or more
  than eight fields, and when an operand is not a name or a field path. The
  output reads each operand once per field, so a call must not appear in it.
- The types reach codegen as the `recordOperand` hook on `GenOpts`, next to
  `primOperand`.

## Consequences

- Record equality no longer counts fields that the type does not name. Only a
  host value with a wrong `extern` type can have one. The wasm backend already
  ignores such a field.
- A program that compares only records of strings, numbers and bools leaves `eq`
  out of its output.
- `test/native-operators.spec.mochi` checks that the fields agree with `eq`.

## Rejected

- A faster `eq` without types: measured at 1.1x.
- One comparison function per record type: less text for large records, but a new
  kind of generated name. Reconsider it if large records matter.
- Tuples and variants: no workload shows them yet.
