# 0306 Arithmetic runs as it is written

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

`(a + b) + c` and `a + (b + c)` can differ in the last bit. A simulation that must give the same
state on each run, or replay an input log after a compiler upgrade, needs each operation to stay
where the program has it. The compiler did this, but no document promised it and no test checked
it, so a later optimization could change the numbers.

## Decision

- JS, TypeScript and WebAssembly output does each `+ - * / %` and unary `-` that the program
  writes, with the same operands and in the same order. An output does not reorder, join, split,
  drop or add an operation.
- The compiler computes no arithmetic at build time in these outputs, not even `a + 0` or
  `0.1 + 0.2`.
- `mochi fmt` keeps the parentheses that decide the order.
- `test/arithmetic.spec.mochi` compares random sums with their operations, one at a time, bit
  for bit, before and after `mochi fmt`. `test/wasm-emit.spec.ts` does it for WebAssembly.

## Consequences

- An optimization of number code must keep each bit. To fold constants needs a new decision.
- `Math.sin` and the other functions of the host can differ between engines. This decision does
  not cover them.

## Not covered

- **GLSL output.** A shader has 32-bit floats, and the backend computes known values at build
  time (ADR 0282).
