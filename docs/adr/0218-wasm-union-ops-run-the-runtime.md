# 0218 — Wasm: `==`, `compare`, `show` on a mixed union run the runtime's

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0209](0209-wasm-show-through-the-runtime.md),
  [ADR 0217](0217-wasm-mixed-unions-are-js-values.md)

## Context

A mixed union is a JS value (ADR 0217). `==`, `compare`, `show` and an
interpolation hole on one were a diagnostic, because each reached a string
builtin. The JS backend runs the runtime's `eq`, `compare` and `show` on
the same values, and a template literal makes a hole a string.

## Decision

1. **The host runs them.** A module that holds a mixed union imports
   `eqAny`, `compareAny` and `jsString` from `mochi:host`, and the `show`
   that ADR 0209 added. `eqAny` and `compareAny` are the runtime's `eq` and
   `compare`; `jsString` is `` `${v}` ``.
2. **Each operand boxes first.** An operand that is a member, such as the
   `1` in `x == 1`, boxes as at any other fit point (ADR 0217).
3. **`!=` follows.** It is `not(eq(a, b))`, so it needs no import of its own.
4. **Other operators stay a diagnostic.** `<` on `number | string` is JS
   coercion, not an order that Mochi defines.
5. **`wasmImportsSource` embeds the runtime definitions it uses,** closed
   over `runtimeDeps` ([ADR 0075](0075-runtime-source-of-truth.md)), so a Worker gets the same `eq` and
   `compare`.

## Consequences

- `==`, `compare`, `show` and interpolation on a mixed union agree with the
  JS backend, also when a member is a record, a variant or an array.
- `show` on a closure in a union is `{}`: the closure is an opaque
  `externref`. On JS it is the function's text.
- An `extern type` value is still a `string` by the time the wasm emitter
  sees it (ADR 0216), so its `==`, `compare` and `show` still trap. A type
  marker that survives to the emitter would let it use these imports.
