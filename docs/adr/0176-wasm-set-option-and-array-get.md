# 0176 — Wasm `Set` as an array of distinct elements, all of `Option`, and `Array.get`

- **Status:** Accepted
- **Date:** 2026-12-17
- **Amends:** [ADR 0169](0169-wasm-arrays.md) (its helpers)
- **Refs:** [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [ADR 0175](0175-wasm-show-str-and-externs-as-imports.md),
  [semantics](../semantics.md), issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

The next target of the wasm backend is the lexer (ADR 0165 order). After
ADR 0175, the lexer still needs `Set.fromArray`, `Set.has`,
`Option.contains`, `Option.unwrapOr`, `Option.exists` and `Array.get`. The JS
backend's `Set` is a JS `Set`, whose members compare by SameValueZero, and
its `Option.contains` compares with structural `eq`.

## Decision

1. **A `Set` is an array.** A `Set<a>` is the array of its distinct elements
   in insertion order, with the wasm type of `[a]`. The emitter reads every
   `Set<a>` as `[a]`. Two intrinsics, `__wasm_setOf` and `__wasm_setElems`,
   change only the type, so the helpers in `arrays.mochi` type-check.
2. **Members compare by SameValueZero.** `NaN` is a member of a set that
   holds `NaN`, and `0` and `-0` are the same member, as in a JS `Set`.
   A set stores `-0` as `0`, through the intrinsic `__wasm_setKey`, which
   adds `0` to a number and changes no other value.
3. **Only where `==` is native.** `mono.mochi` resolves `Set.x` only when the
   element type is a number, bool or string, and `Option.contains` only when
   the value is one. On other types `==` is not in the slice, so these stay a
   diagnostic at the call.
4. **Every function of `Set`, all of `Option`, and `Array.get`.** These are
   Mochi helpers in `arrays.mochi`. `Set.empty` is a value, and the slice has
   no top-level values, so it stays a diagnostic.
5. **Intrinsic `__wasm_get` is now `__wasm_at`.** `Array.get` resolves to
   helper `__wasm_get`, like every other `Array.x`.

## Consequences

- `test/wasm-emit.spec.ts` checks every `Set` function, all of `Option` and
  `Array.get` against the JS backend, on both the builtins host and the
  polyfill host.
- `Set.has` and `Set.add` scan the set, so they take linear time. A hash set
  comes when a benchmark needs it.
- `Array.get` at a non-integer index truncates toward zero in wasm. The JS
  backend gives `Some(undefined)` there, as with `Str.get` (ADR 0175).
