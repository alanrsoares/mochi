# 0208 — Wasm: prelude functions work as values, and their calls are inline

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0169](0169-wasm-arrays.md),
  [ADR 0198](0198-wasm-prelude-name-hygiene.md),
  [semantics](../semantics.md), issue #214 (Stage 2)

## Context

On wasm, `add`, `abs`, `compare` and the other prelude functions worked only
in a saturated call, because the emitter wrote that call as an instruction.
A prelude function used as a value, as in `Array.reduce(add, 0, xs)` or
`Array.map(abs, xs)`, was a diagnostic. `round`, `sign`, `pow`, `hypot`,
`identity`, `always`, `compose`, `ignore` and `Array.max`, `min`, `maxBy`,
`minBy` and `forEach` had no wasm form.

The obvious fix makes each prelude function a helper in Mochi, as the
`Array` functions already are. A helper is a function, so every saturated
call would cost a wasm `call` where an `f64.add` did the job before.

## Decision

1. Each of these functions is a helper in `wasm/arrays.mochi`. A value use
   names the helper, which mono makes an instance of, as for any generic.
2. A saturated call to a helper in the emitter's `inlineCalls` table is
   inline: an operator (`add` → `f64.add`, `eq` → `==`), a `Math` import
   (`pow`, `hypot`), or the prelude spelling that the emitter already writes
   as an instruction (`abs`, `floor`, `ceil`, `compare`). A program that
   shadows the name gets its own function, as before.
3. Mono makes no instance for such a call. The helper is in the module only
   when a value use needs it, so `add(n, 1)` gives the same bytes as
   `n + 1`.
4. `round` is `Math.round`: halves go up, and `-0.5` gives `-0`. `sign`
   keeps `-0` and `NaN`. `Array.max` and `min` order with `compare`, as the
   JS runtime does, so they work on every type that `compare` works on.

## Consequences

- The value forms cost one function each, and only in programs that use
  them. Direct calls cost nothing new.
- `eq` and `compare` calls reach the struct comparison code as `==` and
  `compare` do, so they work on records.
- `test/wasm-emit.spec.ts` checks each function against the JS backend, and
  checks that a call to `add` and `abs` adds no `call` instruction.
