# 0227 — Wasm: the newest version of a `Map` or `Set` writes in place

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0221](0221-wasm-map-set-hash-index.md), [ADR 0223](0223-wasm-map-set-append-in-place.md), issue #214
- **Supersedes:** the fill cell of ADR 0223

## Context

After ADR 0223, an append wrote in place, but `Map.set` on a key that was
already there copied all the entries. A fold that counts words did O(N)
work for each write: 100,000 writes over 10,000 keys took 442 ms on wasm,
against 21 ms on JS.

An in-place write to slot `i` is visible to every version that shares the
array and holds slot `i`. Only an older version can hold it, but the
emitter does not know which versions are still alive.

## Decision

A `Set` or `Map` is a persistent array in the style of Baker's "shallow
binding". The versions of one array form a chain, and only the newest
version reads the array directly.

1. **A `Set` or `Map` record has four fields, sorted by label:** the array
   (the one mutable field), the count, the hash index, and a log cell. The
   log cell is a one-element array of `WasmJ_<e>`. It holds
   `WasmJR_(array)` while the version is the newest of its array. Otherwise
   it holds `WasmJD_(slot, entry, next)`: the entry that this version had
   at `slot` before the write that made the version whose cell is `next`.
   An append records slot `-1`. The cell is an array, not the record, so
   the record type does not refer to itself.
2. **Every write starts at the newest version.** `__wasm_setRoot` and
   `__wasm_mapRoot` turn a stale version into the newest version of a new
   array. They copy the array at the end of the chain, then walk the chain
   from this version. The first undo that they find for a slot gives that
   slot's value. Then they set the version's array (struct.set) and its
   cell. Older versions whose chains pass through this cell still read
   correct values, because this version's values do not change.
3. **The newest version writes in place:** an append when the array has
   room, and a value update on a key that is there. It gives the new
   version a new cell, `WasmJR_(array)`, and turns its own cell into an
   undo that points to the new cell. A delete still copies the entries and
   makes a new array.
4. **The emitter reroots before it reads the array:** in `==` on two
   collections and in a dense copy (`__wasm_setElems`, `__wasm_mapEntries`,
   a set literal's spread). It calls the program's instance of the reroot
   function for that struct type. A type without an instance has no
   in-place writes, so none of its versions can be stale.

## Consequences

- A fold that keeps only its newest version does O(1) work per write, plus
  an index path. 100,000 counting writes over 10,000 keys take 18 ms
  (21 ms on JS). An all-append fold of 20,000 keys is unchanged.
- The first read of a stale version costs O(count + chain length), once.
  After that the version owns a private array. A program that reads two
  versions in turn, each time after a write to the other, pays this cost
  on each read.
- An undo keeps the old entry alive while an older version is reachable.
  The newest version holds no undos, so a fold keeps none.
- Delete is still O(N). [ADR 0229](0229-wasm-map-set-delete-holes.md) makes it O(1).
