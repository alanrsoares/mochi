# 0187 — Wasm: a generic value compiles once per type instance

- **Status:** Accepted; the open-use rule in item 4 amended by [ADR 0188](0188-wasm-unfixed-type-variables-default-to-unit.md)
- **Date:** 2026-12-17
- **Refs:** [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0178](0178-wasm-top-level-values-are-globals.md) (supersedes item 5),
  [semantics](../semantics.md)

## Context

ADR 0178 item 5 kept generic top-level values as diagnostics, because a value
such as `let none = None` has no single wasm type. The compiler's sources
have many of them: `emptyVarSets = { tv: Set.fromArray([]), … }` in
`infer/schemes.mochi`, `eofTok = { …, doc: None }` in the parser,
`noSubst = { tv: #{}, rv: #{} }` in `wasm/mono.mochi`. Each one failed, and so
did every function that read it.

## Decision

1. **A generic value is monomorphized as a generic function is.** `mono.mochi`
   treats a top-level value with a generic scheme as it treats a generic
   function (ADR 0168 item 1). Each use renames the reference to the instance
   of the type the use fixes. The instance's span table is the value's,
   under the substitution. A value with no use emits nothing, unless it
   reaches an extern (item 3). Then it gets one instance with its type
   variables at unit and its rows closed (ADR 0188), so its externs run once,
   as in JS.
2. **The instances take the value's place.** The start function sets values
   in source order (ADR 0178 item 2), and the read-before-set check uses that
   order. So a value's instances replace it in the statement list, where a
   function's instances go to the end.
3. **A generic value that reaches an extern has one type only.** JS evaluates
   the value once, and each wasm instance evaluates it again. A second
   instance of a value whose expression reaches an extern, through the
   functions it names, is a diagnostic. A read of another value does not
   count: its externs ran when that value was set. A value whose type holds a
   function, such as `let alias = mk`, does count: a use may call it, so the
   check follows what its expression names.
4. **Exported generic values stay diagnostics** (ADR 0178 item 5's export
   rule). A use that leaves a type variable open stays a diagnostic, as for
   functions.

## Consequences

- `test/wasm-emit.spec.ts` ("top-level values agree with the JS backend")
  checks `None` and a record with an empty array at two types each, against
  the JS backend. It also checks that the instances are set in the value's
  place, through an extern that records its calls, and checks the extern
  rule, through a function-valued alias too. It checks that a value with
  no use still calls its extern once.
- Distinct diagnostics over the compiler's modules drop from 604 to 585.
- A value is evaluated once per instance. That is invisible without externs,
  since values do not change.
- Many of the open uses that are left read a field of a generic value and do
  not fix its other type variables, for example `eofTok.tok`, which leaves
  `doc: Option<'a>` open. A default type for such variables needs its own
  decision, because a generic local lambda has open variables of the same
  kind.

## Alternatives rejected

- **Inline the value at each use.** That evaluates it once per use, not once
  per type, and loses ADR 0178's evaluation order.
- **One `anyref` global, cast at each use.** That brings back the uniform rep
  that ADR 0168 replaced, for values only.
