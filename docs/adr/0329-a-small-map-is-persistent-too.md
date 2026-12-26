# 0329 A `Map` or `Set` of 64 entries is persistent

- **Status:** Accepted
- **Date:** 2026-12-27
- **Amends:** [ADR 0159](0159-persistent-map-set.md)

## Context

A write to a `Map` or a `Set` with fewer than 512 entries copied all of it. In a profile of the compiler, 17 % of
the time was in these copies. ADR 0159 chose 512 because a trie reads 3 to 4 times slower than a native
collection, and up to 10 times slower with long strings as keys, because each read hashes the key.

Nanoseconds with short strings as keys, on Linux x86_64:

| Entries | Write, copy (Bun, Node) | Write, trie (Bun, Node) | Read, native (Bun) | Read, trie (Bun) |
|--:|--:|--:|--:|--:|
| 64 | 798, 1,853 | 138, 143 | 7 | 23 |
| 128 | 689, 3,581 | 185, 162 | 6 | 24 |
| 256 | 2,943, 7,057 | 120, 86 | 7 | 25 |

## Decision

- `_P_MIN` is 64. A delete makes a collection native again below 32 entries.
- A persistent value counts its reads. After as many reads as it has entries, it makes a native `Map` from
  each key to its leaf, and reads from that. The values of the trie do not change, so the index stays right.
- An object as a key still goes to the trie, because it needs `eq`.

## Consequences

- The compiler builds the JS of its own graph in 6 % less time (1,805 ms, and 1,929 ms before) and the TypeScript in
  8 % less (2,942 ms, and 3,188 ms before). Median of 5 processes on Bun.
- A read from a value with an index takes about 3 ns more than from a native collection (9 and 7 ns).
- The index costs O(N) one time for each value that is read N times, and it needs memory for N entries.
- A value that gets a write after each few reads never makes an index.
- With 64 to 511 entries, a lookup with a record as the key uses a hash, where it compared each key before.
- Reading all entries of a new version is slower on Bun for some sizes: a write and a full read of 128 entries
  take 1.5 µs, and 1.0 µs before. On Node they take 1.6 µs, and 4.2 µs before.

## Not chosen

- A limit of 32 or 24. The compiler was not faster, and a copy of 32 entries is about as fast as a trie on Bun.
- A lower limit without the index. A table that is built one time and read often would be 3 times slower.
- A different table of type variables in the compiler only. Other sizes for its parts were slower, and the gain
  would not reach other programs.
