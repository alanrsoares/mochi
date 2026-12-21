# 0233 — Wasm separate compilation: front-end caches, then a static linker

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0230](0230-wasm-whole-program-build-first.md), [ADR 0177](0177-wasm-modules-link-into-one-module.md), issue #214

## Context

ADR 0230 kept a graph as one wasm module and left separate compilation for
later. It named two routes: one wasm instance per Mochi module, linked at
instantiation, or a static linker that merges per-module objects into one
module. The compiler graph now builds in about 5.9 s, and an edit to any
module rebuilds all of it.

The emitter uses global positions everywhere. Spans come from the pad of
spaces before each module. A link prefix holds the module's graph index, and
a mono instance name holds a global counter. Type, function, global, string
and elem indices are positions in the whole program. The helper instances,
`collRoots` and the init order are program-wide.

## Decision

1. **No instance per module.** It repeats the helper lib and the generic
   instances in each module, the engine cannot inline calls between
   instances, and the loader, portable mode and the north-star test all
   assume one module.
2. **Front-end caches first.** These slices do not change the output bytes:
   - Span shift: the wasm build reuses the loader's parsed statements and
     shifts their spans to the module's graph offset. It does not lex and
     parse each module a second time behind its pad.
   - Infer each module at base 0, then shift its span table.
   - Cache each module's parse and infer results, keyed by its source and
     by the interface of its imports.
   - Infer the helper lib and the runtime once per process.
3. **Then a static linker.** Stable names come first: the link prefix uses
   the module path, and a mono instance uses its key. The emitter then
   writes symbolic references that one link pass resolves. Then come
   per-module objects that dedupe shared instances, and a cache of the
   objects. The output stays one wasm module, so the loader does not change.

## Stable names

The first static-linker slice names things by what they are, not by their
place in the graph:

- A dependency's prefix is the shortest tail of its path that no other
  module of the graph ends with (`dep.mochi:f`, or `bun/terminal.mochi:f`
  when two files share a name). It was `stem:index.`, which moved when a
  module was added before it.
- A generic instance is `f#<type>`, the printed type of its instance key. It
  was `f#<count>`, which depended on the order mono found instances.
- The `name` section shows an instance or lifted function as `f#<index>`,
  so the longer names do not grow the module.

The code sections do not change; only the `name` section and the linked
names in diagnostics do.

## Static linker stopped after stable names

A profile of the self graph's rebuild with every module cached (4.5 s) puts
only about 0.4 s in function bodies (`fnBody`). The rest is whole-program
work: type collection (about 0.8 s), monomorphization (about 0.7 s),
lowering, closure conversion and assembly. Symbolic emit and per-module
objects would cache the bodies only, so a rebuild after a leaf edit would
stay near 4 s. Reaching 1-2 s would also need per-module monomorphization
and type collection.

So the static-linker work stops after stable names. The next work cuts the
whole-program passes directly, which helps cold builds as well.

## Consequences

- Each slice ships alone, with a byte check on the self graph and on the
  examples and conformance corpus.
- An edit to one module still runs monomorphization and emit over the
  whole graph.
