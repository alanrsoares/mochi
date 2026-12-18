# 0207 — The compiler builds to wasm, guarded by a differential north-star

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0090](0090-bootstrap-chain.md),
  [ADR 0162](0162-wasmgc-stage-1-design.md),
  [ADR 0204](0204-inference-returns-marked-ast.md),
  [ADR 0205](0205-prelude-tables-as-mochi-data.md),
  [ADR 0206](0206-wasm-externs-convert-at-the-boundary.md), issue #214

## Context

After ADR 0204 to 0206, the single-file compiler (lex, parse, check, infer,
codegen) builds with the wasm backend. The module is about 1.8 MB and needs
no host imports other than the JS String Builtins, the string literals and
`mochi:host`. On the corpus it gives the same output as the JS build, at
about the same speed (666 ms against 621 ms for 144 files).

Nothing keeps it so. A change to the compiler or to the wasm backend can
break the wasm build, or make it give other output, and every other gate
passes.

## Decision

1. **`test/wasm-self/entry.mochi` exports the compiler.** Its one export,
   `compileJs : string -> string`, is the JS output or the diagnostics with
   their spans.
2. **`test/bootstrap-wasm.spec.ts` is a north-star.** It builds the entry
   with the wasm backend and checks that the module needs no host imports.
   For each `.mochi` file in `examples/`, `test/conformance/` and
   `packages/compiler/src/`, the wasm compiler's text must equal the JS
   build's. `test:north-star` runs it, so `check:north-star` and CI do. The
   default `test` skips it, as it does the other north-stars.
3. **The reference is the frozen seed.** `compileSync` runs the seed, and
   `seed:check` in the same job keeps the seed current with the sources.

## Consequences

- A compiler change that the wasm backend cannot build, or builds wrong,
  fails the north-star job.
- The job is about 17 seconds longer: 15 for the build, 2 for the corpus.
- The façade's other exports, which take closures and Maps, stay off the
  wasm build. The module graph (`module.mochi`) needs `readFile` through
  a host, which a wasm host can now give (ADR 0206).
