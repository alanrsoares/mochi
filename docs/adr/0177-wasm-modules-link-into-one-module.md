# 0177 — Wasm: a module graph links into one wasm module

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0002](0002-namespace-imports.md), [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

Modules and imports are next in the ADR 0165 order. The lexer, the next
target, imports `./str-scan.mochi`. Until now `mochi build --emit=wasm`
compiled the entry file alone, and an `import` was a diagnostic.

The JS backend emits one JS module per Mochi module. Wasm could do the same
and link the modules at instantiation through imports. But each module would
then declare its own GC types, and a generic function would need one copy per
importing module, because monomorphization (ADR 0168) needs every use.

## Decision

1. **One wasm module per graph.** `buildWasmWith(entry)`
   (`@mochi/compiler/module`) loads the graph and infers each module with
   its imports, as the JS build does. `wasm/link.mochi` then merges the
   modules into one program, which `emitWasm` compiles unchanged. Only the
   entry's exports are the module's exports.
2. **Dependency names get a prefix.** A dependency's top-level names become
   `stem:index.name`. No identifier can spell this, so it cannot meet the
   entry's names or another module's. Each reference, plain or `Alias.x`,
   is renamed to the name it binds. A reference that a rename misses is a
   link diagnostic, not a call to another module's function of the same name.
   The entry keeps its names.
3. **Types and constructors keep their names.** Variants cross modules under
   their bare names, as in the JS backend and in inference. So two modules may
   not declare one type or constructor name; that is a diagnostic. A
   qualified constructor (`G.Circle`, in an expression or a pattern) is the
   bare constructor.
   Superseded for constructors and record type names by
   [ADR 0181](0181-wasm-constructors-link-per-module.md).
4. **Unique spans.** The span tables of the modules concatenate, so spans
   must not collide. Each module is parsed again behind as many spaces as the
   modules before it have characters. A diagnostic maps back to its module
   by offset and names that module, at its own offset.

## Consequences

- `test/wasm-emit.spec.ts` ("modules and imports link into one module")
  checks named and namespace imports, private names of the same spelling in
  two modules, qualified constructors, a diamond, a tail call across
  modules, the exports, and where diagnostics point.
- The space pad makes the parse quadratic in the number of modules. A
  span-shift pass on the AST replaces it when a graph build is slow.
- A diagnostic about a dependency's top-level value can show its linked
  name (`str-scan:0.noDirectives`).
- The single-file `compileWasm` still rejects an `import`. The playground
  and `compileWasmSync` stay single-file.
- The lexer graph now compiles as far as its own constructs: top-level
  values, a record with an array field, and the non-scalar signature of
  `lex`. Those are the next slices.

## Alternatives rejected

- **One wasm module per Mochi module, linked by imports.** Each module would
  repeat its GC types and its generic instances, and a call across modules
  could not be a `return_call` to a known function.
- **Infer the concatenated source as one program.** Spans would collide
  between files, and module scopes would merge.
