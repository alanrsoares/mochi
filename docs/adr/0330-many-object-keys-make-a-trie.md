# 0330 Many object keys make a trie

- **Status:** Accepted
- **Date:** 2026-12-27
- **Extends:** [ADR 0329](0329-a-small-map-is-persistent-too.md), [ADR 0159](0159-persistent-map-set.md)
- **Refs:** [ADR 0152](0152-structural-map-set-keys.md)

## Context

`Map` and `Set` compare a record, an array or a tuple as a key with `==`. A native JavaScript collection cannot
do that, so a lookup of such a key compares it with each stored key. `Set.fromArray`, `Map.fromEntries`,
`Set.union`, `Set.diff` and `Set.intersect` always returned a native collection. With N records, a build took
O(N²) time, and each read of the result took O(N). A fold with `Set.add` did not have this problem, because it
makes a trie, which finds the key by its hash.

## Decision

- These functions continue in a trie when the result has 64 keys and the next key is an object.
- `Set.diff` and `Set.intersect` return a trie when the result has 64 or more keys and one of them is an object.
- A collection of strings, numbers and bools stays native, as before.
- When inference types the array of `Set.fromArray` or `Map.fromEntries` with such keys, the JavaScript output is
  `new Set(xs)` or `new Map(xs)`, without a helper. JavaScript compares these keys as `==` does, a repeated key
  keeps its first place, and the last value stays.

## Consequences

Microseconds on Linux x86_64 for an array of N records in which each occurs one or more times:

| N | `Set.fromArray` before, after (Bun) | N reads before, after (Bun) | `Set.fromArray` before, after (Node) |
|--:|--:|--:|--:|
| 64 | 67, 72 | 72, 83 | 72, 71 |
| 256 | 1,049, 133 | 1,057, 39 | 1,091, 126 |
| 1,000 | 8,069, 253 | 8,010, 140 | 8,376, 212 |
| 4,000 | 129,258, 789 | 128,117, 576 | 132,829, 711 |

- The insertion order, and which of two equal keys stays, do not change.
- JavaScript code that writes to the result gets the error of ADR 0159 also for these collections.
- A standalone program carries the code of the trie when it uses one of these functions with keys that inference
  does not type as primitive, or `Set.union`, `Set.diff` or `Set.intersect`: 11.3 kB, and 3.5 kB before, not
  minified. With `new Set(xs)` a program is smaller than before: 3.2 kB. A program that imports the runtime does
  not change.
- A key that has no hash, such as a record with a `Map` in it, is still compared with each key.

## Not chosen

- `new Set(xs)` in TypeScript output. It imports the runtime, so the helper costs no size there.
- An index of hashes beside a native collection. It needs most of the same code, and a later write would still
  make a trie.
