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
6. **The library helpers follow (2026-12-27).** `Set`, `Map`, `Array.contains`,
   `Array.dedupe`, `Array.sort` and `Option.contains` are generic, and a value's
   wasm type does not tell a string from a mixed union. In a module that holds a
   mixed union they call `eqAny` and `compareAny`, and so does a string pattern.
   Before, they called a string builtin, which stopped the program on a number.
   Three more imports treat such a value as a key: `sameKey` (`NaN` is itself),
   `storeKey` (`-0` is stored as `0`) and `numOrZero` (the number to hash, so
   that number keys do not share one list).
   A number or bool pattern on a union also calls `eqAny`, with the literal in its JS
   form (`boxNum`, `boxBool`). Before, it was a diagnostic. A name for such a pattern
   (`1 as n`) is the plain number or bool. A name for a larger pattern with such a literal
   in it (`{ k: 1 } as r`) has another struct type than the value, and is a diagnostic.

## Consequences

- `==`, `compare`, `show` and interpolation on a mixed union agree with the
  JS backend, also when a member is a record, a variant or an array.
- `show` on a closure in a union is `{}`: the closure is an opaque
  `externref`. On JS it is the function's text.
- An `extern type` value uses the same imports
  ([ADR 0219](0219-wasm-extern-type-ops-run-the-runtime.md)).
- In a module with a mixed union, a helper and a string pattern call the host for
  plain strings too. 200,000 calls of a `switch` on strings took 3.5 ms and not
  2.4 ms; 4,000 insertions and lookups in a `Set` of strings took the same time.
