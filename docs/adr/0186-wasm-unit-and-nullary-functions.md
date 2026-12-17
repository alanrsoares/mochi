# 0186 — Wasm: unit is the i32 0, nullary functions take it

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0183](0183-wasm-parameter-patterns-are-switches.md),
  [semantics](../semantics.md)

## Context

After ADR 0185, a census of the compiler's modules found 665 distinct wasm
diagnostics. 53 of them were functions whose type holds `()`: thunks such as
`orElse(o, () => …)` in `check/symbols.mochi`, `generalizeAgainst` in
`infer/schemes.mochi`, and `Result.map` over `Ok(())`. Inference types
`() => b` as `unit -> b` and `f()` as a call with a unit argument, but the
wasm backend had no rep for `unit` and rejected nullary functions.

The census also found that the JS backend lost a call level. `collapseLambda`
merged `(a) => () => b` into `(a) => b`, so `f(a)()` called a number.

## Decision

1. **Unit is the i32 0.** `repOf` gives `unit` the `i32` rep, and `tyKey`
   gives it the key `unit`, so it can be a record field, a payload or a
   parameter. `()` emits `i32.const 0`, and `==` on unit is `i32.eq`.
2. **Nullary functions take one unit parameter.** `unpattern` rewrites
   `() => b` to a lambda with one unit parameter, and `f()` to `f(())`, so
   mono, lifting and emission see the arity that inference recorded.
3. **A record literal finds its struct by its type.** Unit and bool share
   the `i32` rep, so the field value reps cannot tell `{ s: () }` from
   `{ s: true }`. The literal's inferred type comes first, and the value reps
   are the fallback.
4. **An export takes unit only as a parameter.** JS can leave out a trailing
   unit argument, and the missing `i32` is 0. So JS calls a nullary export
   with no arguments, but it must still pass each argument before a unit
   one. A unit result or a unit inside another type would reach JS as 0, not
   `undefined`, so it is a diagnostic. That includes a unit in a variant's
   payload, as in `Wrap(())` of `type Box = Wrap(value: unit)`, directly or
   through another variant. A unit payload that stays inside the module is
   allowed.
5. **`collapseLambda` stops at a nullary lambda.** The JS and TS backends
   emit `(a) => () => b`, so `f(a)()` agrees with the wasm backend. The TS
   annotations stop at the same arrow, so the return type is `() => b`.

## Consequences

- `test/wasm-emit.spec.ts` ("unit and nullary functions agree with the JS
  backend") checks thunks, closures that return thunks, `Ok(())` and a
  record with a unit field against the JS backend. `test/examples.spec.ts`
  guards the JS call level.
- Distinct diagnostics over the compiler's modules drop from 665 to 604.
- A nullary extern stays a diagnostic: externs take number and string
  parameters, and a unit parameter has the `i32` rep.
- A `unit` pattern in a `switch` stays a diagnostic.

## Alternatives rejected

- **Emit nullary functions with no wasm parameter.** Closures share one
  arrow struct per type key. A `unit -> b` closure would need an arity of 0,
  and every call site and lifted lambda would special-case it.
- **Give unit the key of bool.** The struct types would merge, but a record
  with a unit field would convert to JS as `false`.
