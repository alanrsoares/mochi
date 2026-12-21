# 0220 — Playground: a WebAssembly view

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0186](0186-wasm-unit-and-nullary-functions.md), [ADR 0207](0207-compiler-builds-to-wasm.md), issue #214

## Context

Issue #214 Stage 2 asks for a wasm target in the playground. A wasm module
is bytes, and the repo has no WAT printer. The compiler already runs in the
playground's Web Worker.

## Decision

1. **"WebAssembly" is a fourth Generated-code format.** Its text is a
   summary: the module's size, its imports by module, its exports, and the
   value of each export that takes no argument, run on the wasm backend.
   A program outside the wasm subset shows the wasm diagnostics instead.
2. **The worker builds it after the JS emit,** so the status time stays the
   JS compiler's.
3. **An export's arity comes from the source.** The wasm backend passes
   unit as a parameter (ADR 0186), so a module function's `length` counts
   `()` as one.
4. **The lexer's scan is a `loop`.** It called `go` and `emit` in turn once
   per token. V8's stack in a browser overflowed on the wasm helpers'
   source; Bun's did not.

## Consequences

- A no-argument export that never returns stalls the compile worker until
  the page reloads, as the JS preview stalls the page.
- The worker bundle grows by about 40 kB.
- A WAT printer would let the view show the module's code.
