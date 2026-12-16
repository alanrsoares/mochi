# 0179 — Wasm: structural `==` through one eq function per struct type

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0178](0178-wasm-top-level-values-are-globals.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0178 left the lexer graph blocked on `==` between two tokens
(`ht.tok == TEof`). The wasm backend had `==` only on numbers, bools and
strings.

The JS backend calls the runtime `eq`. It returns `true` when `x === y`.
Otherwise it compares arrays by length and elements, `Map` and `Set` by
their entries, and objects by their own keys. A record, a variant value and
an array are all compared field by field. A function is equal only to itself.

## Decision

1. **One eq function per struct type.** Each record, variant and array type
   that a `==` compares gets a function `(ref $t) (ref $t) -> i32`, named
   `__eq@<key>`. The functions follow the start function. A `==` on a struct
   type calls the function of its type.
2. **Same reference first.** Each function returns 1 when `ref.eq` holds,
   as JS `===` does. So a record that holds `NaN` equals itself and no copy
   of itself, as in JS.
3. **Field by field.** A record compares its fields. A variant compares its
   tags and then the payload of its constructor. An array compares its
   lengths and then each element in a loop. A number field uses `f64.eq`, a
   bool `i32.eq`, a string the `equals` import, and a struct field the eq
   function of its type. A recursive type calls its own function.
4. **The emitter collects the types first.** It walks every function and
   value for `==`, reads each operand's type from the span table, and adds
   every struct type that the comparison reaches. Function indices are then
   known before any body is generated.
5. **Closures and sets stay diagnostics.** A closure is a fresh struct for
   each partial application, so `ref.eq` would not agree with JS `===` on a
   function. A `Set` shares its struct type with the array of its elements
   (ADR 0176), but JS compares sets without order. A `==` that reaches a
   closure, or an array type that some `Set` in the program is read as,
   gets no function and stays a diagnostic at the operator.

## Consequences

- `test/wasm-emit.spec.ts` ("structural == agrees with the JS backend")
  checks variants, a recursive variant, records with string and `Option`
  fields, arrays, nested arrays of variants, `!=`, a value that holds `NaN`,
  and `==` inside a lifted lambda against the JS backend.
- The `Set` check is conservative. A program that uses `Set<number>` gets a
  diagnostic on `[number] == [number]`, which JS runs.
- `Option.contains` and `Set` still resolve only on number, bool and string
  (ADR 0176). `Option.contains` could now take any type that has an eq
  function.
- A deep recursive value compares with recursion, as the JS `eq` does. A
  very deep value can exhaust the wasm stack.
- The lexer graph now stops at the non-scalar signature of `lex`, and at
  the `Ok` and `Err` patterns on its result.

## Alternatives rejected

- **Inline the comparison at each `==`.** A recursive variant needs a
  function anyway, and inlining repeats the code at each site.
- **An eq function for every struct type in the module.** It is simpler to
  index, but each module would carry functions that no `==` calls.
- **Compare sets by their elements in order.** Two sets with the same
  members in a different insertion order would compare unequal, where JS
  says they are equal.
