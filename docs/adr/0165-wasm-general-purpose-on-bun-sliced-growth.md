# 0165 — Wasm is a general-purpose target on Bun, grown slice by slice

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0162](0162-wasmgc-stage-1-design.md) (gates, measure of progress, binaryen)
- **Refs:** [0053](0053-path-to-wasm3.md), [0105](0105-bootstrap-conformance-oracle.md), [0163](0163-minimum-wasm-emit-slice.md), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0162 pins the WasmGC design. It also says Stage 1 code waits until
`docs/semantics.md` exists in full, the surface stops moving, and there is real
demand. ADR 0163 waived that gate for one numeric slice. That slice now emits
bytes directly from Mochi, with no binaryen, and it is tested against the JS
backend.

The goal is that wasm runs any Mochi program on the hosts Bun supports, not one
niche workload. "Real demand" names no consumer, so it cannot tell when a slice
is done. A complete `docs/semantics.md` written before any code also delays
every slice to the end of one large document.

## Decision

1. **Goal.** Wasm is a general-purpose backend for the JS hosts in ADR 0162:
   Bun first, Node second. Portable mode (WASI, wasmtime) stays out of scope.
   Cloudflare Workers is a third target if it proves feasible (item 6).
2. **Measure.** Progress is the share of the ADR 0105 conformance corpus and
   `test/examples` that compiles to wasm and matches the JS backend. The north
   star is the compiler itself compiled to wasm and passing `fixpoint`.
3. **Gate per slice.** `docs/semantics.md` grows one slice at a time. A slice
   adds the semantics sections it relies on, each backed by the differential
   test, before its emit code merges. This replaces ADR 0162's
   whole-document gate and its demand gate.
4. **Slice order.** Variants and `switch`; records; closures, `$__applyN` and
   arrays; strings and host imports; modules and imports; then the rest (open
   rows, optional fields, `do`). Core (ADR 0162 item 1) arrives in parts, with
   the first slice that needs each part. Pattern compilation comes with
   variants (as a backtracking automaton, [ADR 0166](0166-wasm-variants-and-switch-slice.md)).
5. **No binaryen for now.** The emitter keeps writing bytes directly, GC types
   included. binaryen may come back later as an optional optimizing pass. ADR
   0162 item 10 applies only then.
6. **Keep Cloudflare Workers possible.** Workers claim feature parity with
   Chrome, but instantiate only modules compiled ahead of time, from a module
   import. Two rules follow:
   - The backend never compiles wasm at run time. It already emits ahead of
     time.
   - No slice may depend on compile options that a Worker's module import
     may not pass, such as JS String Builtins and `importedStringConstants`
     (ADR 0162 item 8). Strings keep a working plain-import path.

   `test/wasm-workerd.spec.ts` runs the numeric slice on `workerd` (through
   Miniflare), loaded as a Worker loads it: a `CompiledWasm` module import.
   It agrees with the JS backend, including exact `%` and a million
   `return_call`s. A module import cannot use JS String Builtins: workerd
   does not apply them and disallows compiling at run time. The strings slice
   passes the same imports as JS functions there
   ([ADR 0173](0173-wasm-strings-and-host-imports.md)).
7. **JS and TS stay on the surface AST.** Moving them to Core waits until the
   wasm Core is complete, because of the `fixpoint` byte-identity cost.

## Consequences

- Each slice is one PR that moves the coverage number and adds its semantics
  sections.
- Wasm competes with the JS backend on the same hosts. ADR 0162 measured
  records 2.2x to 5.6x slower than JS, so the gain comes from numeric code
  and deep tail calls until unboxed layouts (Stage 2) land.
- Strings on Workers may be slower than on Bun if they go through plain JS
  imports instead of builtins.
- The hand-written GC type encoding must be checked by `WebAssembly.validate`
  and by running on Bun and Node, as the numeric slice already is.

## Alternatives rejected

- **Keep ADR 0162's gates.** No slice could merge until one large document is
  written, and the demand gate names no consumer.
- **Portable mode now.** WASI would widen where wasm wins, but the target is
  the hosts Bun supports.
- **binaryen from the next slice.** It is about 108 MB, made the LSP specs
  flaky, and adds nothing that validation does not already check.
