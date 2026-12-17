# 0189 — Wasm: `compare`, `Array.sort`, `sortBy` and `contains`

Status: Accepted

## Context

The wasm backend had no `compare`, `Array.sort`, `Array.sortBy` or
`Array.contains`. The compiler's own modules call them. JS orders with
`_compare`: `<` on numbers, strings and bools, and a structural walk on the
rest. `Array.prototype.sort` is stable.

## Decision

1. `compare(a, b)` compiles on two numbers or two strings. On numbers it is
   `(a > b) - (a < b)` in two locals, so `NaN` gives `0` and `0` equals `-0`.
   On strings it calls a new `wasm:js-string` import, `compare`, which gives
   `-1`, `0` or `1` by UTF-16 code units, as JS `<` does. The engine has no
   such builtin; `wasm/host.ts` supplies it. Other types stay a diagnostic.
2. `Array.sort` and `Array.sortBy` are a stable merge sort in `arrays.mochi`.
   They order by the intrinsic `__wasm_lt`, which `emit.mochi` compiles by
   the operands' representation: `f64.lt` on numbers, the string `compare` on
   strings. `mono.mochi` resolves the call only when the element, or the key
   of `sortBy`, is a number or a string. The intrinsic does not depend on the
   type of a reference inside a helper, which a graph can lose.
3. `Array.contains` compares by `==`, so it takes the elements that `==`
   takes (`eqArg`), as `Option.contains` does.

## Consequences

- A sort over a key that is `NaN` has no specified order. JS has none either.
- Sorts of bools, tuples, records and variants stay a diagnostic.
- Each module that uses strings imports one more function.
