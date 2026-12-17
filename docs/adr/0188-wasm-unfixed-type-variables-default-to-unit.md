# 0188 — Wasm: type variables no use fixes default to unit

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0168](0168-wasm-closures-and-monomorphization.md) (amends
  item 1), [ADR 0170](0170-wasm-generic-variants.md) (raises its cap),
  [ADR 0186](0186-wasm-unit-and-nullary-functions.md),
  [ADR 0187](0187-wasm-generic-values-per-instance.md) (amends item 4),
  [semantics](../semantics.md)

## Context

ADR 0168 made a use that leaves a type variable open a diagnostic. After
ADR 0187, many such uses were left in the compiler's sources. Each one
reads a value or calls a function at a type that nothing fixes:
`eofTok.kind` leaves `doc: Option<'a>` open, `Array.length([])` leaves the
element type open, and `konst(n, id)` leaves `id`'s type open. Inference
finishes with these variables free, because no constraint ever reaches them.

A generic local lambda has open variables of the same kind. In
`let id = x => x in id(n) + Str.length(id("ab"))`, the type of `id`'s
definition keeps its quantified variable. A default type there would
miscompile the two uses.

## Decision

1. **An open type variable is unit, and an open row is closed.** Before
   `mono.mochi` walks a function or a top-level value, each type variable
   that is still open in its span table becomes `unit` (ADR 0186), and each
   open row becomes the empty row. No operation depends on such a variable:
   a value of it can only come from code that is generic in it, such as
   `None`, `[]` or a parameter that is not used.
2. **A variable that a `let … in` may generalize keeps its diagnostic.**
   Inference records each local binding's type at its name. Each variable in
   such a type is left open, so a generic local lambda is still a diagnostic.
   This set is larger than needed: a local value whose type has an open
   variable keeps the diagnostic too.
3. **The defaulted types reach `collectTypes`.** `monomorphize` returns the
   types that defaulting changed, so their variant instances and records
   get struct types.
4. **The generic variant cap is 1024, not 256.** With more uses instantiated,
   two of the compiler's graphs needed more than 256 variant instances. Past
   the cap, all instances are dropped, so every function that used one
   failed. 1024 is the cap of generic function instances.
5. **A variant that holds itself at other arguments is a diagnostic at
   once.** `T<a> = | L(a) | N(T<[a]>)` has no last instance, so the search
   used to run to the cap. Each new key re-keys the nested type, so at 1024
   instances that took about 25 seconds. `collectTypes` now stops when it
   finds an instance of such a variant. The cap stays for variants that
   nest each other.
6. **An export generic only in its result defaults too.** *(Amended
   2026-12-18.)* An exported function has no uses that fix its type, so a
   generic one was a diagnostic. When no type variable or row of its type
   is in a parameter, as in `export let read = () => Ok(20)`, it compiles
   once, under its own name, with each variable at unit and each row closed.
   No value of such a variable exists, so none reaches JS, and the ADR 0180
   conversion gives the JS backend's value. The ADR 0186 check for unit in
   an export's signature reads the declared type, so a real unit, as in
   `() => (None, ())`, stays a diagnostic. A variable in a parameter keeps
   the diagnostic: JS may pass any value there.

## Consequences

- `test/wasm-emit.spec.ts` ("type variables no use fixes default to unit")
  checks a field read from a generic value, an empty array, `[] == []`, an
  unused argument, `switch None` and an open record row against the JS
  backend. It also checks that a generic local lambda stays a diagnostic.
  Two diagnostic cases (`konst(n, id)`, `switch None`) now compile.
- Distinct diagnostics over the compiler's modules drop from 585 to 555
  (369 to 363 with instance suffixes removed). The lexer, `str-scan` and
  `ast` graphs build with no diagnostics.
- `test/wasm-emit.spec.ts` ("an export generic only in its result defaults
  to unit") checks `Result`, empty arrays, tuples with `None` and a generic
  top-level value read through a nullary export against the JS backend.
  The oracle case `let? dispatches Option and Result` now agrees.
- An equality on two values of a defaulted variable compares two units, and
  is true. In JS both values come from the same generic code, so it agrees,
  for example `[] == []`.

## Alternatives rejected

- **Monomorphize local lets.** A generic local lambda would get one copy per
  instance, and then every open variable could default. That is a larger
  change to `mono.mochi` and `lift.mochi`, and it can come as its own slice.
- **Default to a fresh empty struct type.** Unit already has a rep, a key
  and equality, and no value of the variable is read.
