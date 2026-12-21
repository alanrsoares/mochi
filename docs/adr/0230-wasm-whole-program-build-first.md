# 0230 — Wasm: a graph stays one module; make the whole-program build fast first

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0177](0177-wasm-modules-link-into-one-module.md), [ADR 0168](0168-wasm-closures-and-monomorphization.md), [ADR 0187](0187-wasm-generic-values-per-instance.md), issue #214 (ADR 5 in its list)

## Context

A module graph compiles to one wasm module (ADR 0177). The linker joins the
modules' ASTs, and monomorphization runs over the whole program. #214 left
"separate compilation" open. Separate compilation would compile each module
once, and a change to one module would not rebuild the others.

The largest graph is the compiler itself (`test/wasm-self/entry.mochi`).
It took 15.7 s to build on Bun (2.2 MB of wasm). A CPU profile put 2.1 s
in the front end (load, parse, infer), 1.2 s in monomorphization and about
11 s in emit. Most of that time went to work that does not need a new
architecture:

- `instTable` filtered the program's whole span table for each generic
  instance (1.7 s).
- `Array.dedupe` over every type of the span table (2 s, in two places):
  the runtime hash stops at depth 3, so deep types shared buckets, and `==`
  scanned them.
- Type keys (`tyKey`, `recKey`, `widenLits`, `scanTy`), built again at each
  use (about 4 s, spread over many call sites).

`scripts/wasm-probe-link.mjs` shows that separate instances can share GC
values. Two modules that declare the same rec group link through an import
on V8 (Node 26), JSC (Bun 1.5) and wasmtime 51. A module whose rec group
differs fails with a `LinkError`.

## Decision

1. **A graph stays one wasm module.** Whole-program monomorphization and one
   rec group stay.
2. **Make the whole-program build fast first.** Each generic function gets
   the part of the span table inside its statement, found by binary search
   over the table sorted once, and kept in table order, so the output bytes
   do not change. The emitter dedupes types by `(showType(t), t)`. Equal
   types print the same, so the result is the same as `Array.dedupe`, but
   the printed form spreads the hash.
3. **Per-module instances are the later step**, if builds are still too
   slow: one wasm module per Mochi module, linked at instantiation through
   imports and exports. Each type goes in a canonical rec group (its SCC),
   generics are instantiated in each importer, and a brand keeps two
   variants of the same shape apart. A static wasm linker (relocatable
   objects per module, merged into one module) is the alternative. It keeps
   today's output, but the emitter must make relocations.
4. **Unboxing and evidence passing are not needed for this.**
   Monomorphization already unboxes numbers and bools in each instance, and
   a per-module design instantiates generics in the importer.

## Consequences

- The compiler graph builds in 12.0 s, not 15.7 s. The emitted bytes for
  the examples do not change.
- A change to one module still rebuilds the whole graph.
- Next targets: the type keys (about 4 s), and per-module caches of the
  front end's results.
