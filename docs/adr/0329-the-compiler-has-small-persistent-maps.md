# 0329 The maps of the compiler are persistent from 64 entries

- **Status:** Accepted
- **Date:** 2026-12-27
- **Amends:** [ADR 0159](0159-persistent-map-set.md)

## Context

A write to a `Map` or a `Set` with fewer than 512 entries copies all of it. In a profile of the compiler, 17 % of
the time was in these copies. ADR 0159 chose 512 because a trie reads 3 to 4 times slower than a native
collection, and up to 10 times slower with long strings as keys, because each read hashes the key.

A trie has another cost, which is not about speed. It is a subclass of `Map` or `Set`, and its native slots are
empty. JavaScript code that reads the slots, such as `structuredClone` or the native `Set.prototype.union`, gets no
entries and no error. ADR 0159 accepted this for 512 or more entries. A lower limit for all programs would
bring it to common sizes.

## Decision

- The limit for programs stays 512, and 256 for a delete.
- The seed bundles of the compiler have their own copy of the runtime, with a limit of 64.
  `scripts/lib/seed-bundles.ts` sets it.
- In all runtimes, a persistent value counts its reads. After as many reads as it has entries, it makes a native
  `Map` from each key to its leaf, and reads from that. The values of the trie do not change, so the index
  stays right. An object as a key still goes to the trie, because it needs `==`.

## Consequences

- The compiler builds the JavaScript of its own graph in 7 % less time and the TypeScript in 12 % less than with a
  limit of 512. Median of 5 processes on Bun.
- Some results of the JavaScript API of the compiler are such maps, for example `env` of `inferTypesSync`. From 64
  entries, and not only from 512, a caller must copy one with `new Map(env)` before it writes to it or clones it.
- A read from a value with an index takes about 3 ns more than from a native collection, which takes 6 to 7 ns.
- The index costs O(N) one time for each value that is read more than N times, and it needs memory for N entries.
- A value that gets a write after each few reads never makes an index.

## Not chosen

- A limit of 64 for all programs. Beside the empty slots, 100 writes to one native base of 128 entries were 26
  times slower on Bun, because each write made a trie.
- A limit of 32 or 24 for the compiler. It was not faster.
- A different table of type variables in the compiler. Other sizes for its parts were slower.
