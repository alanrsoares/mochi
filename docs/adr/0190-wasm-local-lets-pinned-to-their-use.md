# 0190 — Wasm: a local let is pinned to the one type its uses need

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0188](0188-wasm-unfixed-type-variables-default-to-unit.md) (amends
  item 2), [semantics](../semantics.md)

## Context

Inference generalizes every `let … in`. A local helper such as
`let distinct = xs => …` in `emitWasm` gets a type with a quantified variable,
even when each of its uses is at `[number]`. ADR 0188 item 2 keeps such
variables open, so that a lambda used at two types is not miscompiled. The
lifted lambda then has an open type, and `fnOf` reports "unsupported type
of '…'".

A census over the compiler's modules split this bucket by the type. All
146 distinct (name, type) pairs had open type variables:

- 84 are generic functions that the census entry exports, such as `fail`,
  `freshVar` and `spanKey`. The census builds each module as an entry, so
  these are artifacts of the method, like the "exported" buckets. In a
  module that another module imports, link removes `exported`, and mono
  makes one copy per use.
- 9 are lambdas inside two of those exports (`primOperandAt`, `tsGenOpts`),
  also artifacts.
- 53 are lifted local lambdas, in 19 distinct lambdas such as
  `emitWasm`'s `distinct`, `eqBody`'s `payload`, eight in `monomorphize`,
  and lambdas under a local value let with an open type in
  `runtimeAnnotation`. Each binding's uses need one type only.

## Decision

1. **A local binding whose uses need one type has that type.** Before mono
   walks a program, `pinLets` visits each `let … in` whose type has open
   variables. It reads the type that inference recorded at each reference
   in the body. When all uses agree, it matches the binding's type against
   the use type and applies the substitution to the spans of that
   `let … in`. A binding is pinned the same as if it were annotated.
2. **Uses agree when they differ only in variables that no binding
   generalizes, and in literal types.** Such variables default to unit
   (ADR 0188), so two uses at `['a]` and `[unit]` agree. A use at the
   binding's own type is a recursive one and fixes nothing.
3. **The substitution applies inside the `let … in` only.** The variables a
   `let` generalizes appear in no other span. Link places each module at
   its own span offset, so the substitution cannot touch another module,
   even when two modules use the same variable ids.
4. **Inner bindings are pinned first.** In
   `let f = x => x in let g = y => f(y) in g(1)`, pinning `g` to `number`
   first makes the use of `f` concrete, so `f` is pinned to `number` too.
5. **A binding with no use is defaulted.** Its variables are unit, as other
   unfixed variables are. Adjacent local lambdas are one recursive group, so
   the uses of a binding include the values of the members before it, as in
   `let f = x => g(x) in let g = y => y in f(n)`. A member of the same name
   is left out, because its uses are its own. *(Amended 2026-12-18.)*
6. **A binding that two uses need at different types keeps its variables.**
   `let id = x => x in id(n) + Str.length(id("ab"))` stays a diagnostic.
   This replaces ADR 0188 item 2: only such bindings are left open, not every
   variable that a `let … in` may generalize.
7. **Pinned types reach `collectTypes`.** `monomorphize` returns the types
   that pinning changed, so their records and variant instances get struct
   types.

## Consequences

- `test/wasm-emit.spec.ts` ("a local let its uses fix at one type is pinned
  to it") checks a generic local helper, a recursive one over an open row,
  nested bindings, a value let at `None`, an unused binding and a use at a
  literal type against the JS backend, with fast-check. Two bindings used at
  two types stay diagnostics. The diagnostic case `let id = x => x in id(n)`
  now compiles, so it uses `id` at two types.
- Over the compiler's modules, distinct diagnostics drop from 556 to 475
  (367 to 339 normalized), and the total from 4,194 to 4,170. Lifted local
  lambdas in the bucket drop from 53 to 2 pairs. "Type of '…' here (its uses
  must fix every type variable)" drops from 12 to 1.
- Three new normalized messages appear in other buckets, from code that now
  gets past its types: calls to `Str.startsWith` and `Option.map`, and a
  reference to `Map`.
- A use whose open variable another use fixes still blocks pinning. In
  `collectTypes`, `plain` holds `inst: None` and one use leaves the
  variable open. Treating such a variable as a wildcard would also have to
  rewrite the use site, and the variable can escape the `let`.

## Alternatives rejected

- **One copy of a local binding per use type.** Every use would compile, but
  copies share their spans, and the span table holds one type per span. The
  census found no binding that needs two types, so this can wait.
- **Pin in each instance's table, after `instTable`.** That would also pin a
  binding whose uses differ only through the enclosing function's type
  variables. Pinning once on the program's table is simpler, and no such
  binding showed up.
