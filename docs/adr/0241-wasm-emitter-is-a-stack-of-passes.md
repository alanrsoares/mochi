# 0241 The wasm emitter is a stack of passes, not one module

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** amends [ADR 0163](0163-minimum-wasm-emit-slice.md); [ADR 0240](0240-editor-queries-in-mochi.md)

## Context

`wasm/emit.mochi` grew slice by slice to 7159 lines and 356 top-level names. Its
only caller needs one of them, `emitWasm`. That function was 878 lines. It
rewrote the program, chose the imports, gave every function an index and wrote
the sections. Five places repeated the same sum of list lengths to find a
function's index, so a new kind of function had to change all five.

## Decision

1. **One module per pass, in one direction.** From the bottom: `code`, `keys`,
   `layout`, `context`, `match`, `compare`, `imports`, `boundary`, `show`,
   `extern`, `lower`, `closures`, `gen`, `binary`, `emit`. A module imports only
   modules before it in this list.
2. **A pass hides its steps.** `lowerProgram` runs every rewrite, `mono` and
   `lift`. `compare`, `show` and `boundary` each decide which struct types need
   a function, and make those functions.
3. **Only `encodeModule` knows the binary format.** It takes functions, globals
   and exports as lists, and owns the section order, the type indices and the
   name section.
4. **A record type crosses modules through its namespace** (`Code.WasmRep`). A
   constructor or a function is imported by name.

## Consequences

- The emitted bytes and the diagnostics did not change.
- A new kind of function is one more list in `emitWasm`.
- `gen.mochi` is still long. `gen` and its helpers call each other, so a split
  there would only add an interface.
- A new module needs a line in `scripts/fixpoint.ts` and in
  `test/bootstrap-fixpoint-binary.spec.ts`.

## Alternatives rejected

- **Split by line count.** It leaves modules that import most of each other.
- **Pass the context as a record of functions**, so that `gen` could split. Only
  one implementation exists, so the seam would be hypothetical.
