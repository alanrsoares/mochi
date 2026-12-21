# 0229 — Wasm: a `Map` or `Set` delete leaves a hole

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0221](0221-wasm-map-set-hash-index.md), [ADR 0227](0227-wasm-map-set-reroot.md), issue #214

## Context

After ADR 0227, `Set.add` and `Map.set` did O(1) work for each write on the
newest version, but a delete still copied the entries without the deleted
one. The index (`WasmHamt_`) holds positions, so the delete also rebuilt the
whole trie to move each later position down by one. To delete each key of a
`Map` of 20,000 keys took 17.8 s on wasm, against 19 ms on JS.

A delete must keep insertion order, as JS does, so it cannot move the last
entry into the gap.

## Decision

1. **A delete leaves a hole.** It removes the key's position from the index
   along the key's hash path (`__wasm_hDel`, O(trie depth)). It does not
   change the array. The other positions do not move.
2. **A `Set` or `Map` record has a fill field** between the count and the
   index. The first `fill` slots of the array belong to the version. The
   count is the number of entries. A slot is an entry if the index maps the
   slot's key to that slot; otherwise it is a hole. An add appends at
   `fill`. A key that comes back after a delete goes to the end, as on JS.
3. **A delete gives the new version a new log cell** (`__wasm_jMove` with
   the entry that is still at the slot). Two records never share a cell, so
   a reroot of one cannot make the other read an array that is not its own.
4. **A dense read compacts.** `__wasm_setDense` and `__wasm_mapDense` reroot,
   then copy the entries in order to a new array with a new index, if the
   version has holes. The emitter calls them, not the reroot functions, for
   `==` and for a dense copy, where the program deletes. `==` stores the
   compacted version in its parameter.
5. **A delete compacts when the holes outnumber the entries**
   (`fill > 2 * count`). So `fill` is never more than twice the count, a
   dense read stays O(count), and the cost of a compaction is spread over
   the deletes that made its holes.

## Consequences

- A delete on the newest version does O(1) work, plus an index path.
  20,000 deletes from a `Map` of 20,000 keys: 17.8 s → 19 ms (JS: 19 ms).
  A 20,000-step queue fold (add one key, delete the oldest): 180 ms → 10 ms
  (JS: 24 ms).
- A dense read of a version with holes does a lookup for each slot to find
  the entries. With keys that do not hash (one collision list), this is
  O(count²).
- A trie node whose children are all empty after a delete stays until the
  next compaction.
