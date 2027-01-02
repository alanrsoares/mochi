# 0172 — Wasm `%` fast path for safe integers

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0163](0163-minimum-wasm-emit-slice.md) item 4 (exact `%`)
- **Refs:** [semantics](../semantics.md), [wasm AST benchmark](../benchmarks/wasm-ast-benchmark.md)

## Context

Wasm has no `f64` remainder. ADR 0163 lowers `%` to the runtime helper
`floorMod`, which is `((a % b) + b) % b` over an exact fmod. The fmod
subtracts `b * 2^k` in a loop, so one `%` costs many iterations. In
`docs/benchmarks/wasm-ast-benchmark.md` a kernel with about four `%` per node ran 1.3x
slower in wasm than in JS. Most `%` in practice has integer operands:
hashes, counters, indexes.

## Decision

`floorMod` (`packages/compiler/src/wasm/runtime.mochi`) first checks whether
both operands are integers with `|x| <= 2^52` and `b != 0`. If so, it returns
`r = a - b * floor(a / b)`, and a zero result takes the sign of `b`. Other
operands take the fmod path, as before.

The result is the same value as the JS runtime's formula, bit for bit:

- `|a| < 2^53`, so the rounding of `a / b` cannot reach an integer, and
  `floor` gives the exact floored quotient `k`.
- `|b * k| <= |a| + |b| <= 2^53`, so the product and the difference are exact.
- In JS, `(a % b) + b` has magnitude below `2|b| <= 2^53`, so it is also
  exact, and the formula is the true floored modulo.
- A zero result is `+0` for a positive `b` and `-0` for a negative `b` in JS.
  `a - b * k` gives `+0`, so the helper sets the sign from `b`.

The helper is Mochi source, so it needs no new emitter code. `floor` and `abs`
already lower to `f64.floor` and `f64.abs`.

## Consequences

- A `%` loop over 1,000,000 iterations (`(h * 31 + i) % 1000003`) went from
  22.6 ms to 5.5 ms on Bun 1.4.5. The JS backend takes 7.5 ms on the same loop.
- Programs see no change. `test/wasm-emit.spec.ts` compares wasm against JS
  with `Object.is` over safe integers, and over the signed zeros and the 2^52
  bound.
- `docs/semantics.md` is unchanged: it states the result, not the method.
- The JS backend still calls the prelude's `mod`; ADR 0171 keeps it a call.
