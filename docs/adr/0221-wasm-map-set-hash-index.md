# 0221 — Wasm: a `Map` or `Set` keeps a hash index

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0159](0159-persistent-map-set.md), [ADR 0185](0185-wasm-map-as-array-of-entries.md), [ADR 0196](0196-wasm-map-set-keys-and-literals.md), [ADR 0201](0201-wasm-set-map-struct-types.md), issue #214

## Context

On wasm, a `Map` was a struct that held its entries in insertion order, and
a `Set` one that held its members. Each lookup was a linear `keyEq` scan, so
folding N writes cost O(N²) key compares. The compiler built to wasm
(ADR 0207) folds large maps. The emitter's `==`, `compare`, `show`, the
spread of a set and the literals all read the ordered array.

## Decision

1. **Keep the ordered array; add an index.** A `Map` is
   `{ #map: [(k, v)], #mapIdx: WasmHamt_<k> }` and a `Set` is
   `{ #set: [a], #setIdx: WasmHamt_<a> }`. Every emitter path that reads
   field 0 stays the same, and iteration order is still insertion order.
2. **The index is a 32-way hash trie of positions** (`arrays.mochi`):
   empty, a leaf (hash, position), a collision list (hash, positions), or a
   node of 32 children. It holds no keys, so a lookup compares the key with
   the array entry at the position, by `keyEq` (SameValueZero, or `==` on a
   struct). Hashes have 30 bits: 6 levels of 5.
3. **`__wasm_hash` is an intrinsic by rep.** A number hashes its bits after
   `x + 0` (so `-0` is `0`), and every NaN hashes to 0. A bool is its i32. A
   string mixes its UTF-16 code units in an inline loop. The string rep also
   holds host values and mixed unions' values, on which `length` traps, so
   `wasm:js-string` `test` guards the loop and such a value hashes to 0.
   Another rep (a tuple, record or variant key) hashes to 0, so its keys
   share one collision list: a linear scan, as before.
4. **A write still copies the array** (O(N) memcpy); a new key adds one trie
   path. A delete maps the trie once (`__wasm_hDrop`): it drops the deleted
   position and moves each later one down. A bulk build (`intersect`,
   `diff`, `Dict.map`) of keys whose rep does not hash (`__wasm_hashes`)
   makes their one collision list at once, not by one copy per key.
5. **Only helpers build a `Map` or `Set`.** A map literal lowers to
   `Map.fromEntries` (`Dict.fromEntries` for a `Dict`), as a set literal
   lowers to `Set.fromArray`. So a map literal with computed or repeated
   keys now compiles: a repeated key keeps its first position and its last
   value, as JS `new Map` does. The JS backend still builds a map literal
   with `new Map`, so it does not yet merge a record, tuple, variant or
   array key by `==`, as for a set literal. Until its codegen lowers such a
   literal to `_Map_fromEntries`, the backends differ there.
6. `WasmHamt_<k>` has a phantom key parameter: the emitter collects only
   generic library variants, so a program with no `Map` or `Set` gets no
   trie types.

## Consequences

- Folding 20,000 string-keyed `Map.set` calls, then 20,000 `Map.get` calls,
  takes 123 ms on Bun, against 1,501 ms with the linear scan (2,000: 4.5 ms
  against 18 ms).
- Composite keys gain nothing until a structural hash exists.
- A module with a `Map` or `Set` carries the trie helpers and types.
