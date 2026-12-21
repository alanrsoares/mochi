# 0222 — Wasm: a struct key hashes its scalar fields

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0221](0221-wasm-map-set-hash-index.md), issue #214

## Context

ADR 0221 hashes number, bool and string keys. Every tuple, record, variant
or array key hashed to 0, so those keys shared one collision list and each
lookup scanned it. Tuple keys such as `(x, y)` are common.

## Decision

`__wasm_hash` on a struct is inline and shallow:

- A record or tuple mixes the hash of each number, bool and string field as
  `h * 31 + f`, masked to 30 bits.
- A variant hashes its tag; an array its length.
- A nested struct, `Set` or `Map` field adds 0.

Equal values under `keyEq` still hash alike: `-0` hashes as `0`, and strings
hash by code unit. A deep hash would need a hash function per struct type,
with its own table, as the eq functions have (ADR 0179). The shallow hash
needs none.

`__wasm_hashes` reports a record, tuple, variant or array key as one that
hashes. A bulk index build (`Set.diff`, `Set.intersect`) then inserts each
key by the hash that a lookup reads, not into one list under hash 0.

## Consequences

- 5,000 `(number, number, string)` keys, set then got: 25 ms, against 95 ms
  with the shared collision list (Bun).
- Keys that differ only in nested structs, or variants that differ only in
  payload, still collide and scan.
