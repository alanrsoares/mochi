# 0232 — Wasm: scan each distinct type node once

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0230](0230-wasm-whole-program-build-first.md), issue #214

## Context

`collectTypes` finds the struct types of a program: for each type in the
span table, its key (`tyKey`), and each closed record, arrow and array type
that it mentions. `scanWith` walked each type in full, and `scanOf` joined
the lists of each node's children at every level.

In the wasm self-host graph (`test/wasm-self/entry.mochi`), the scan takes
17,278 distinct types. They have 837,574 nodes, but only 26,514 distinct
subterms, so the walk repeats each subterm about 32 times. Only 488,816 of
the nodes are distinct objects, so a cache by object identity removes less
than half of the work. `collectTypes` took 1.1 s of the 6.6 s build.

## Decision

1. **`scanAll` interns the nodes.** A node's key is made from its root, with
   its literals widened (`widenLits`), and the ids of the children that the
   scan walks. Each name and label carries its length, so two nodes share a
   key exactly when their scans agree. The walk makes the children first,
   so the scan of a new node reads its children's keys and is computed once.
2. **Order is the order of a walk of each type in full.** A node is stamped
   when the walk enters it, and the outputs are sorted by stamp. A repeat
   adds no new node. Every consumer dedupes the outputs by key and keeps
   the first, so the struct types, their order and the module bytes do not
   change.
3. **The intern table is per scan.** The keys depend on `gens` and `bases`,
   and `collectTypes` scans with two sets of these. The table does not go
   past `collectTypes`. Types are not hash-consed where inference makes them.

## Consequences

- `collectTypes` 1.1 s → 0.67 s. The self-host graph builds in 5.9 s, from
  6.6 s. The bytes of the self-host graph, the examples and the conformance
  corpus are unchanged.
- The remaining cost of the scan is the walk itself: persistent `Map`
  operations and the key strings, over all 837k nodes. Hash-consing types
  where they are made would remove the walk, but it changes inference and
  monomorphization, and it is not done here.
- `scanTy` is `scanAll` of one type. Its lists now hold a repeated shape
  once.
