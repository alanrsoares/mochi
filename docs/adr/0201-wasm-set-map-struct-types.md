# 0201 — Wasm: `Set` and `Map` have struct types of their own

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0179](0179-wasm-structural-equality.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [ADR 0185](0185-wasm-map-as-array-of-entries.md),
  [ADR 0193](0193-wasm-structural-compare-and-sort.md),
  [ADR 0196](0196-wasm-map-set-keys-and-literals.md),
  [semantics](../semantics.md)
- **Supersedes:** the shared struct type of ADR 0176 and ADR 0185, and the
  consequence "A `Set<T>` still shares the struct type of `[T]`" of
  ADR 0196.

## Context

ADR 0176 made a `Set<T>` the array `[T]` of its distinct elements, and
ADR 0185 made a `Map<K, V>` the array `[(K, V)]` of its entries. The two
shared one struct type with the array. `==` on a set must ignore order,
and `==` on an array must not. So the emitter marked the shared type, and
`==`, `compare`, `Array.sort` and export of the array type were
diagnostics in any program that also had the `Set` or the `Map`.

`==` on a `Set` or a `Map` was a diagnostic, and so was `Array.contains`
on a record, a tuple, a variant or an array.

## Decision

1. **A `Set` and a `Map` are records with one field.** The emitter reads
   `Set<T>` as the record `{ "#set": [T] }` and `Map<K, V>` as the record
   `{ "#map": [(K, V)] }`. No identifier can spell the labels, so each is
   a struct type of its own. The record machinery lays them out.
2. **The helpers wrap and unwrap.** `__wasm_setOf` and `__wasm_mapOf` put
   the array in the struct (`struct.new`). `__wasm_setElems` and
   `__wasm_mapEntries` read it (`struct.get`). A set literal and a map
   literal type their array from the struct. A spread of a `Set` in a set
   literal reads its array.
3. **`==` on a `Set` or a `Map` ignores order,** as the JS `eq` does. Two
   sets are equal when they have the same size and each member of one has
   a member of the other that `__wasm_keyEq` finds equal: SameValueZero on
   a number, `==` on any other type. Two maps are equal when they have the
   same size, and for each key of one the other has the key and the two
   values are equal by `==`. A value is equal to itself first, as for any
   struct type.
4. **`compare` on a `Set` or a `Map` stays a diagnostic.** The JS
   `_compare` sorts the members first. `Array.sort` of sets is a
   diagnostic for the same reason. Mono's `ordDeep` gates `sort` and
   `sortBy`; `eqDeep` now admits `Set` and `Map` and gates the others.
5. **An export does not convert a `Set` or a `Map`.** ADR 0180 item 6
   stays: a signature that reaches one is a diagnostic.
6. **`Array.contains` and `Option.contains` compare by `__wasm_eq`.** So
   they resolve where `==` can compare the value, as `Array.dedupe` does.
7. **The scan stays linear.** A lookup is still a scan of the array. The
   struct is the place for a hashed representation later.

## Consequences

- `==`, `Array.sort` and export of `[T]` and `[(K, V)]` work next to a
  `Set<T>` or a `Map<K, V>`. Six oracle cases cover this: the array type
  next to a `Set` and a `Map`, `Set.toArray` as an export, `==` on sets
  and maps in a different insertion order, a set as a map key and a
  `dedupe` element, and `contains` on records and arrays.
- Each `Set` and `Map` value is one more allocation than before.
- `Dict` is still a diagnostic.
