# 0223 — Wasm: a `Map` or `Set` appends in place when it owns the tail

- **Status:** Superseded in part by [0227](0227-wasm-map-set-reroot.md) — the fill cell is gone; the newest version of an array appends in place
- **Date:** 2026-12-21
- **Refs:** [ADR 0221](0221-wasm-map-set-hash-index.md), issue #214

## Context

After ADR 0221, a lookup walks a hash index, but every `Map.set` or
`Set.add` of a new key copied the whole array. A fold of N writes still
cost O(N²) copies. That was most of the time in a 20,000-entry fold.

## Decision

1. **A `Set` or `Map` record has four fields, sorted by label:** the array
   (`#set` or `#map`), the count (`…Count`), a one-element fill cell
   (`…Fill`) and the index (`…Idx`). The first `count` slots of the array
   belong to the value. The array may be longer.
2. **An append writes in place when the value owns the tail:** its fill
   cell holds its count, and the array has room. The append writes slot
   `count`, sets the cell to `count + 1`, and the new value shares the array
   and the cell. No other version can see the slot: each version reads only
   its first `count` slots, and an older version now finds the cell past its
   count, so its next append copies.
3. **Otherwise an append copies into an array of `2n + 4`,** with a new
   cell. Changing an existing key's value, and deleting, still copy.
4. `__wasm_setElems` and `__wasm_mapEntries` return a copy of the owned
   slots. Lookups read the array in place (`__wasm_setRaw`, `__wasm_mapRaw`).
   `==` on two collections reads the count field.

## Consequences

- A fold of 20,000 string-keyed `Map.set` calls, then 20,000 `Map.get`
  calls: 9.1 ms, against 123 ms with ADR 0221 alone. 100,000 takes 58 ms.
- Each value carries two extra fields and a cell, and an array can hold up
  to twice its count.
- `Map.keys`, `Map.values` and `Set.toArray` copy the owned slots first.
