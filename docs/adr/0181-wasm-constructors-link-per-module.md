# 0181 — Wasm: constructors link per module

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0177](0177-wasm-modules-link-into-one-module.md) item 3,
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0177 kept types and constructors under their bare names, so two modules
could not declare one type or constructor name. With the lexer on wasm
(ADR 0180), the parser graph was next. It failed first on this rule: `ast`
and `lexer` both declare a constructor `PLit`. Ten of the 37 compiler module
graphs failed on it, and five more record type names repeat across modules
(`QualScope`, `Ctx`, `Registry`, `CtorInfo`, `VariantInfo`).

The JS backend and inference allow both. A constructor is a value of its
module, and inference expands a record type name to its row.

## Decision

1. **A dependency's constructors get the module prefix.** Each constructor
   of a dependency becomes `stem:index.C`, as its top-level values do
   (ADR 0177 item 2). The entry keeps its names.
2. **Patterns rename too.** Each constructor pattern, `C` or `Alias.C`, is
   renamed through the same scope as a reference. A constructor out of scope,
   such as `Some`, keeps its name.
3. **The JS tag stays.** A renamed constructor keeps its `tagLit`, so an
   export converts it to the JS backend's value as before (ADR 0180).
4. **Only variant type names must be unique.** A record type name may repeat.
   Two modules that declare one variant type name are still a diagnostic,
   because inferred types name a variant by its bare name.

## Consequences

- `test/wasm-emit.spec.ts` ("two modules may declare one constructor name",
  "two modules may declare one record type name") checks a constructor name
  in three modules, through named and namespace imports, and a record type
  name in two.
- No compiler module graph fails on a name clash. The parser graph now fails
  on its own constructs: tuples, parameter patterns and the `jsx` plugin's
  polymorphic functions.
- A diagnostic and the name section show a dependency's constructor with its
  prefix, as they show its values.
- The linker renames constructor patterns only in `switch` arms. A lambda
  parameter holds only names, so it has none. A `let?` binding is not
  renamed; it is a diagnostic in this slice.

## Alternatives rejected

- **Rename only on a clash.** Fewer names change, but the result depends on
  module order, and the clash check stays.
- **Resolve constructors by type in the emitter.** Each pattern and
  constructor call would look up its type at its span. That moves module
  structure into the emitter, which ADR 0177 keeps out of it.
