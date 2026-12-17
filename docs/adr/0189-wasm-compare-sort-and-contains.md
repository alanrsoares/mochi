# 0189 — Wasm: `compare`, `Array.sort`, `sortBy` and `contains`

Status: Accepted (items 1 and 2 amended by [ADR 0193](0193-wasm-structural-compare-and-sort.md))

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
4. **`Array.dedupe` and `Array.dedupeBy` compare by structural `==`.**
   *(Amended 2026-12-18.)* They are helpers in `arrays.mochi` that keep the
   first representative, as `_Array_dedupe` and `_Array_dedupeBy` in
   `runtime.ts` do. `dedupe` keeps an element that equals itself and no
   earlier element, so it drops every `NaN`. `dedupeBy` keeps an element
   whose key equals no kept key, so a `NaN` key is always kept. They compare
   by a new intrinsic, `__wasm_eq`, which `emit.mochi` compiles by the
   operands' representation, as `==` does: `f64.eq`, `i32.eq`, the `equals`
   import, or the eq function of a struct type (ADR 0179). The eq functions
   of a helper instance come from its signature, not from its span table.
   `mono.mochi` resolves the call when the element or key type holds no
   function, `Set` or `Map`. A variant that holds a function gets a
   diagnostic from the emitter.

## Consequences

- A sort over a key that is `NaN` has no specified order. JS has none either.
- Sorts of bools, tuples, records and variants stay a diagnostic. (ADR 0193
  now compiles them.)
- `test/wasm-emit.spec.ts` ("Array.dedupe and dedupeBy agree with the JS
  backend") checks numbers with `NaN` and `-0`, strings, and record, tuple,
  array and variant keys. The oracle case `dedupeBy keeps first
  representatives` now agrees.
- Each module that uses strings imports one more function.
