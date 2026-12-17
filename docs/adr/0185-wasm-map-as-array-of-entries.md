# 0185 — Wasm `Map` as an array of entries

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0182](0182-wasm-tuples-are-records-of-positions.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

After ADR 0184, `Map` was the largest wasm blocker in the compiler's own
graph. The compiler sources call `Map.get` 236 times and `Map.set` 170
times, and write `#{}` 304 times. A `Map` type in a signature made the
function unsupported, so the diagnostics cascaded through `infer`, `check`,
`module` and the parser's plugin hooks. The JS backend's `Map` is a JS `Map`:
keys compare by SameValueZero, iteration is in insertion order, and `set` on
a key that is there keeps its position. Each operation returns a new map.

## Decision

1. **A `Map` is an array of entries.** A `Map<k, v>` is the array of its
   `(k, v)` tuples in insertion order, with the wasm type of `[(k, v)]`.
   The emitter reads every `Map<k, v>` as `[(k, v)]`, as it reads `Set<a>`
   as `[a]` (ADR 0176). The intrinsics `__wasm_mapOf` and
   `__wasm_mapEntries` change only the type.
2. **Keys compare by SameValueZero, as `Set` members do.** `NaN` is a key,
   and `0` and `-0` are one key, stored as `0`. `Map.set` on a key that is
   there replaces the value in place and keeps the stored key.
3. **Only where `==` on the key is native.** `mono.mochi` resolves `Map.x`
   to `__wasm_Map_x` only when the key type is a number, bool or string. The
   key is that of the function's last `Map` parameter, or of its result for
   `fromEntries`. Other key types stay a diagnostic at the call.
4. **Every function of `Map`, and `#{}`.** `has`, `get`, `getOr`, `set`,
   `delete`, `size`, `keys`, `values` and `fromEntries` are Mochi helpers
   in `arrays.mochi`. The empty literal `#{}` is the empty array. A map
   literal with entries, and the value `Map.empty`, stay a diagnostic.
5. **`==` and exports treat a `Map` as they treat a `Set`.** `==` on a type
   that may hold a `Map`, and a `Map` in an exported signature, are
   diagnostics.

## Consequences

- `test/wasm-emit.spec.ts` ("Map agrees with the JS backend") checks every
  `Map` function against the JS backend on number, bool and string keys,
  with `NaN`, `0` and `-0` keys, re-set keys and maps as values.
- Diagnostics over the compiler's modules drop from about 11,300 to 4,348.
  For example, `infer.mochi` goes from 453 to 40 and `parser.mochi` from
  191 to 23.
- Every operation scans the entries, so it takes linear time. `fromEntries`
  takes quadratic time. A hash map can come when a benchmark needs it.
- A `Map<k, v>` and a `[(k, v)]` share one struct type, so `==` on a
  `[(k, v)]` is also a diagnostic in a program that has the `Map`.

## Alternatives rejected

- **Lower `#{k: v}` to `Map.fromEntries`.** The rewritten reference has no
  type in the span table, so `mono.mochi` cannot pick an instance. The
  compiler has one such literal outside its specs.
- **A struct with parallel key and value arrays.** `keys` and `values` would
  not need a copy, but `set` and `delete` would copy two arrays, and the
  helpers would need intrinsics for a new struct type.
