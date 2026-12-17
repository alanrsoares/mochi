# 0194 — Wasm: optional record fields

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md),
  [ADR 0167](0167-wasm-records-slice.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [ADR 0192](0192-wasm-differential-oracle.md),
  [semantics](../semantics.md)

## Context

ADR 0098 adds optional record fields: `{ a?: T }`. A read of `r.a` has type
`Option<T>`. The JS backend erases the field: it is absent from the object
when the record does not have it. Inference accepts a record without the
field, or with a required `a: T`, where a record with `a?: T` is expected.
It does this with `fits`, at annotations and at calls whose parameter has an
optional field. So one value can have two record types: the literal's, and
the one that it fits.

The wasm backend made each closed record a struct of its fields, and
reported an optional field as a capability diagnostic. The differential
oracle had 11 cases outside the subset for this reason. It was the largest
bucket at the start of Stage 2 (#214).

## Decision

1. **An optional field holds an `Option`.** In the struct type of a record,
   a field `a?: T` has the type of `Option<T>`. Absent is `None`. A read of
   `r.a` is a `struct.get`, the same as a required field.
2. **Its key keeps it apart.** The key of the record marks the field as
   `a?:`. So `{ a?: T }` and `{ a: Option<T> }` are two struct types. They
   cross to JS in different ways, and `fits` never relates them.
3. **A fit converts the struct.** Where a value of one record type stands
   for another record type, emit makes a new struct of the target type. It
   copies a field of the same type, wraps a required field in `Some`, and
   puts `None` in a field that the value does not have. This happens at the
   arguments of direct calls and closure calls, at a function's result, at
   a top-level value, and at an annotated local `let`. Other values do not
   change.
4. **Exports do not convert them yet.** An export whose signature reaches a
   record with an optional field is a capability diagnostic. The JS value
   leaves the field out when it is absent, so the converters must skip it,
   and the host has no import to test for `undefined` yet.

## Consequences

- The 11 oracle cases now agree. A new case covers closures, results, an
  annotated spread, a nested record and a bool field.
- `==` and `compare` see an absent field as `None`. `compare` walks the
  fields in label order, and `None` orders before any `Some`.
- Amended 2026-12-18 ([ADR 0199](0199-wasm-emit-validity.md)): the JS
  runtime compared the key names first when two records had different key
  sets. So a record without an optional field that sorts before a shared
  field ordered after the record with it, on JS only. The JS runtime is the
  source of truth, but here it did not follow `docs/semantics.md`. We keep
  the rule of the semantics: `_compareRecords` now walks the sorted union
  of the keys, and an absent key orders before a present one. A `Dict`
  orders the same way, so the order stays transitive.
- Labeled parameters (ADR 0098 §2) are still a diagnostic: their record
  parameter is a pattern.
- Spread of a record that has an optional field (`{ ...opts, name: "w" }`)
  fails in inference with "optional but required on the other side". That
  is a type-checker gap, not a wasm one.
