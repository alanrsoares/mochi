# 0330 Many object keys make an index

- **Status:** Accepted
- **Date:** 2026-12-27
- **Extends:** [ADR 0152](0152-structural-map-set-keys.md)

## Context

`Map` and `Set` compare a record, an array or a tuple as a key with `==`. A native JavaScript collection cannot
do that, so a lookup of such a key compares it with each stored key. `Set.fromArray`, `Map.fromEntries` and
`Set.union` therefore took O(N²) time for N records, and each lookup in the result took O(N).

## Decision

- These functions, `Set.diff` and `Set.intersect` give a native collection, as before. When it has 64 or more
  keys and an object key, it also has an index, from the hash of each object key to the key.
- The index is made at the eighth lookup of an object key that is not in the collection by identity. A scan costs
  less for a few lookups.
- When the index does not agree with the size of the collection, it is dropped, and made again after eight more
  lookups. A loop writes keys that are not objects without the index. When the index gives a key that is not in the
  collection, it is made again at once.
- Host code that deletes one object key and adds another keeps the size, so the index does not see it, and a lookup of
  the new key by an equal record finds nothing. Such host code breaks the rule that a value does not change.
- When inference types the array of `Set.fromArray` or `Map.fromEntries` with strings, numbers or bools as keys,
  the JavaScript output is `new Set(xs)` or `new Map(xs)`, without a helper. The order, the key that stays
  and the value that stays are the same as with the helper. TypeScript output still calls the helper.

## Consequences

- Time for a build and for lookups with equal records grows with N, not with N².
- The collection is native, so all JavaScript code can read it, and the loops that own a new collection can
  write to it (ADR 0254). The index has only object keys, and such a loop writes only other keys.
- A hash reads all of a key, and `==` stops at the first difference. With 65 or more long arrays as keys, a build is
  slower than before: 2.4 ms and not 0.03 ms for 100 arrays of 1,000 numbers. `Array.dedupe` has the same cost
  (ADR 0158).
- A write to the collection gives a copy without an index below 512 entries, and a trie above.
- A key that has no hash, such as a record with a `Map` in it, is still compared with each key.
- A program with one of these functions carries the code of the index, but not the code of the trie.

## Not chosen

- A trie as the result. It was the first version. A loop that owned the result wrote to it with a native method,
  which throws, and `structuredClone` of the result was empty.
- An index for each native collection. Most have few keys, or keys that JavaScript compares itself.
