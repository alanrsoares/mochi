# 0171 — Native operators in both backends, typed `==` as `===`

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0100](0100-readable-ts-and-tsx-emit.md) (the JavaScript backend's rewrites), [ADR 0115](0115-curry-fast-paths-and-exact-comparisons.md) (rejected alternative: typed `eq`)
- **Amended by:** [ADR 0252](0252-typed-equality-compares-record-fields.md) (closed records)
- **Refs:** issue [#227](https://github.com/alanrsoares/mochi/issues/227), [semantics](../semantics.md)

## Context

The JavaScript backend emitted every operator as a curried prelude call
(`add(a, b)`, `eq(i, n)`), and both backends emitted `==` as the structural
`eq` unless one side was a literal or a nullary constructor. In
`docs/benchmarks/wasm-ast-benchmark.md` the JavaScript backend ran 1.1x to 3.1x slower
than the TypeScript backend on the same kernels. Loop conditions such as
`i == n` went through `eq` in both.

ADR 0100 kept the JavaScript backend free of rewrites so the bootstrap
sources and the seed mirrored the TypeScript oracle. ADR 0131 retired that
oracle, so the reason is gone.

## Decision

- **Both backends** lower the calls whose runtime behavior is exactly
  JavaScript's operator: `add sub mul div lt lte gt gte` to `+ - * / < <= > >=`,
  `not` to `!`, and the `eq` cases below to `===` / `!==`. `mod` stays a call
  (true modulo), and `and` / `or` stay eager calls (ADR 0161).
- **Typed `==`.** `a == b` and `a != b` become `===` / `!==` when inference
  types **both** operands as `string`, `number` or `bool`, or a union of their
  literals. The runtime `eq` returns `x === y` whenever either side is not an
  object, so the change cannot be seen. Both operands, so one stale or shared
  span cannot turn a structural comparison into `===`. The literal and
  nullary-constructor cases of ADR 0115 still need only one side.
- The span types reach codegen as the `primOperand` hook on `GenOpts`
  (`typedJsGenOpts` in `codegen.mochi`). The single-file JavaScript path now
  runs the same typed inference as the TypeScript one (`typedProgramWith`).
  `codegen` and other untyped callers pass no hook and keep the structural
  `eq`.
- A lowered call names no prelude helper, so the standalone preamble and the
  TypeScript import line leave the helper out.

## Consequences

- `let f = (a: number, b: number) => a == b ? a + b : a * b` emits
  `(a === b ? a + b : a * b)` from both backends, with no `add`, `mul` or
  `eq` in the preamble.
- `test/native-operators.spec.mochi` checks that the folded `==` / `!=`
  agrees with the polymorphic `eq` on any numbers, strings and bools, and that
  arrays, records and type variables keep `eq`.
- Output pins across the specs, the two JavaScript conformance goldens and the
  docs emit panels change. The seed is refrozen; fixpoint and
  `bootstrap:self-tsc` pin the compiler's own output.
- With `runtime: false`, a top-level binding that hides a helper an
  operator calls is an error (ADR 0161). An operator that always lowers, such
  as `+`, no longer calls its helper, so it no longer counts. The check has no
  types, so a typed `==` still counts as a call to `eq`.
