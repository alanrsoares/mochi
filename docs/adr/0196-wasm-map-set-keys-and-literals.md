# 0196 — Wasm: `Map` and `Set` keys, `empty` and literals

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0152](0152-structural-map-set-keys.md),
  [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0179](0179-wasm-structural-equality.md),
  [ADR 0185](0185-wasm-map-as-array-of-entries.md),
  [ADR 0187](0187-wasm-generic-values-per-instance.md)

## Context

ADR 0176 and ADR 0185 compiled `Set` and `Map` only where `==` on the key is
a wasm opcode or a builtin call: numbers, bools and strings. `Set.empty` and
`Map.empty` are values, and helpers had only functions. A map literal with
entries was a diagnostic. Four oracle cases were outside the subset for
these reasons.

The JS runtime finds a key with `_keyOf`: a primitive by SameValueZero, an
object by structural `eq` against each stored key (ADR 0152).

## Decision

1. **`__wasm_keyEq` finds a key.** The emitter compiles it by the operands'
   rep: on numbers SameValueZero (`a == b`, or both NaN); on any other rep
   the same code as `__wasm_eq`, so a struct type calls its eq function
   (ADR 0179). The `Set` and `Map` helpers compare keys only with it.
2. **The gate is `eqDeep`.** `Set.x` and `Map.x` resolve to their helpers
   where the key type holds no function, `Set` or `Map`, as for `==`.
3. **Helper values.** `Set.empty` and `Map.empty` are generic values in
   `arrays.mochi`. Mono places each helper value instance before the
   program's statements, since a helper value reads no program value.
4. **Map literals with distinct literal keys.** `#{ k1: v1, k2: v2 }` whose
   keys are number, string or bool literals, all different, is the array of
   its `(key, value)` entries. Other map literals stay a diagnostic: their
   keys need a lookup.
5. **Map entries are children.** `lift.mochi`'s `children` and
   `mapChildren` walk map literal entries, so the string scan, mono and
   closure conversion see them.

## Consequences

- The four oracle cases agree, and a new case covers record, `Option` and
  tuple keys, NaN and `-0` keys, and `empty`.
- `==` on a `Set` or a `Map` is still a diagnostic, and so is `Dict`.
- A `Set<T>` still shares the struct type of `[T]`.
