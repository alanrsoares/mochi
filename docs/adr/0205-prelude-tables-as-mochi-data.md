# 0205 — The prelude and JSX schema tables are generated Mochi data

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0075](0075-runtime-source-of-truth.md),
  [ADR 0097](0097-jsx-schema-single-source.md), issue #214 (Stage 2)
- **Supersedes:** the host seam of ADR 0075 for the five prelude tables, and
  the `jsx-schema.gen.mjs` seam of ADR 0097.

## Context

The compiler graph read its data tables through `extern`s of generated JS
shims. `prelude.gen.mjs` carried `builtins`, `namespaces`, `namespaceRuntime`,
`preludeJsDefs` and `runtimeDeps`, and `jsx-schema.gen.mjs` carried
`intrinsicElements`. The wasm backend imports an extern only when it has
number and string parameters and a number, bool or string result. A map of
types is none of these. The census of the compiler graph on wasm counted 41
unique gaps; 32 of them were these tables.

## Decision

1. **The generators emit Mochi.** `bun run gen:prelude` also writes
   `prelude/prelude.gen.mochi`, with the tables as `#{…}` literals of
   `Types.Ty` constructors. `bun run gen:jsx-schema` writes
   `extensions/plugins/jsx-schema.gen.mochi`, one binding per distinct
   attribute table. The Mochi formatter formats both files.
2. **The graph imports them.** `compile.mochi`, `module.mochi`,
   `format.mochi`, `jsx.mochi` and `styled-cva.mochi` import the tables. No
   compiler module reads a data table through an extern.
3. **The sources of truth do not move.** `prelude.ts` and `jsx-schema.ts`
   stay authoritative. A parity spec pins each generated file, as before.
4. **`prelude.gen.mjs` stays for TypeScript hosts and specs.** Specs that
   inject the tables into sandboxed passes still import it.
   `jsx-schema.gen.mjs` is gone: nothing outside the graph read it.

## Consequences

- The wasm census of the compiler graph drops from 41 unique gaps to 1:
  `readFile`, an extern with a `Result` result.
- The frozen seed carries the tables as compiled TypeScript
  (`prelude.gen.ts`, `jsx-schema.gen.ts`), not as copied `.mjs` shims.
- The graph has two more modules. Compiling the whole graph takes about
  80 ms longer (869 → 949 ms). A single-file compile and CLI startup do not
  change.
