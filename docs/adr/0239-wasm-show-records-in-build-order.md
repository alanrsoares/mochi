# 0239 Wasm: `show` prints a record in build order

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0167](0167-wasm-records-slice.md), [ADR 0238](0238-wasm-unit-collections-and-lifted-lambdas.md)

## Context

JS `show({ b: 1, a: 2 })` prints `{ b: 1, a: 2 }`: a JS object keeps the order
in which its fields were set. A wasm record is a struct in label order, so the
order was lost, and `show` of a record with two or more fields was a
diagnostic. A change to the JS `show` to sort labels was rejected before.

## Decision

1. **Only a record type that a `show` reaches gets an order.** Its struct has
   one more `f64` field. Every other record keeps its layout, and a program
   without such a `show` keeps its bytes.
2. **The order is a number with one base-16 digit per label**, the first label
   lowest. A literal has a constant. A spread copies the order of its base, as
   JS does. A JS object that enters through an export gets its order from
   `mochi:host.keyOrder`.
3. **A record type with the same labels gets an order too**, because a value of
   one may stand for the other when a field is a union.
4. **13 labels is the limit**, which an `f64` holds exactly. A wider record, a
   record with an optional field, one with a `_tag` label and one with a
   number as a label stay diagnostics.

## Consequences

- `==`, `compare` and hashing do not read the order, so two equal records can
  print differently, as on JS.
- A record that a `show` reaches takes 8 more bytes per value.
