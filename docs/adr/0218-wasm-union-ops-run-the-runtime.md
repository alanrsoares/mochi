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
7. **A member has its JS form, or it is a diagnostic (2026-12-27).** A `Set` and a `Map`
   in a union become a JS `Set` and `Map`. Before, they stayed wasm structs, in which the
   runtime sees no fields: `==` was true for each two of them, and `show` was `{}`. A
   `List`, a `Task`, and a `Map` with string keys in a program that names `Dict` have no
   converter, so they are a diagnostic. A function that takes or returns one of
   these can be in a union, and so can one that takes a `Set` or a `Map`; when JS calls
   it, the value that has no converter stops the program. A record in a union that the program shows keeps
   its build order ([ADR 0239](0239-wasm-show-records-in-build-order.md)); with an optional
   field beside another field, or with more than 13 fields, that `show` is a diagnostic.

## Consequences

- `==`, `compare`, `show` and interpolation on a mixed union agree with the
  JS backend, also when a member is a record, a variant or an array.
- Each value that enters a union becomes a new JS object. So `f(m) == f(m)` is false when
  `m` holds a `NaN`, because `NaN != NaN` and the two objects are not the same one. On JS
  it is true.
- `show` on a function in a union is the text of the host's wrapper (ADR 0296). On JS it is
  the text of the function.
- An `extern type` value uses the same imports
  ([ADR 0219](0219-wasm-extern-type-ops-run-the-runtime.md)).
- In a module with a mixed union, a helper and a string pattern call the host for
  plain strings too. 200,000 calls of a `switch` on strings took 3.5 ms and not
  2.4 ms; 4,000 insertions and lookups in a `Set` of strings took the same time.
