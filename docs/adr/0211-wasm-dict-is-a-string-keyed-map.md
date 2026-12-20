# 0211 — Wasm: a `Dict` is a `Map` with string keys, in JS own-key order

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0150](0150-dict-string-keyed-dictionary.md),
  [ADR 0185](0185-wasm-map-as-array-of-entries.md), [ADR 0201](0201-wasm-set-map-struct-types.md),
  [semantics](../semantics.md), issue #214 (Stage 2)

## Context

On JS a `Dict<a>` is a null-prototype object (ADR 0150). Wasm had no form for
it. A wasm `Map` already holds its `(key, value)` entries in insertion order
in a struct of its own, with `==` that ignores order.

A JS object does not list its keys in insertion order. `Object.keys` lists
the integer-like keys first, in numeric order, then the other keys in
insertion order. An integer-like key is the canonical decimal form of an
integer from `0` to `2^32 - 2`: `"7"` is one, `"07"`, `"-1"` and
`"4294967295"` are not.

## Decision

1. Before mono, each `Dict<v>` in the span table and the schemes is
   `Map<string, v>`. A `Dict` shares the `Map` struct, its `==` and its
   lookups.
2. `Dict.x` resolves to helper `__wasm_Dict_x` in `arrays.mochi`. `keys`,
   `values`, `entries` and `map` read the entries in JS own-key order: the
   integer-like keys sorted by value, then the rest as stored.
3. `get`, `has`, `set`, `remove`, `size` and `fromEntries` are the `Map`
   helpers. `set` on a key that is there keeps its place, as a JS object
   does.

## Consequences

- `Dict` costs no new struct or equality code.
- `keys`, `values`, `entries` and `map` sort on each call. The cost is in
  the number of integer-like keys.
- `compare`, `show` and the boundary treat a `Dict` as a `Map`, so each is
  a diagnostic, as for a `Map`.
