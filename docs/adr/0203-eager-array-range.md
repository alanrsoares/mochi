# 0203 — `Array.range`: an eager range

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0056](0056-language-loops.md), [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [semantics](../semantics.md)

## Context

The prelude had only the lazy `range : number -> number -> List<number>`.
To get an array of indices, code wrote `range(lo, hi) |> toArray`, or a
`loop` that appends with `acc ++ [i]`. The append copies the array at each
step, so it is quadratic on JS and on wasm. The wasm backend has no lazy
`List`, so the first form is a diagnostic there. The wasm emitter itself
used both forms, so the self-hosted compiler could not compile on wasm.

## Decision

1. **`Array.range : number -> number -> [number]`.** `Array.range(lo, hi)`
   gives the values of `range(lo, hi)` in an array: `lo`, then the last
   value plus 1, while the value is below `hi`.
2. **One pass on JS, two on wasm.** JS pushes into one array. Wasm counts the
   values, then fills an array of that size. Both use the same `+ 1` steps, so
   fractional bounds give the same values.

## Consequences

- `Array.range(0, n) |> map(f)` is linear on both backends.
- An infinite `hi` does not end, as with `List.toArray(range(lo, hi))`.
