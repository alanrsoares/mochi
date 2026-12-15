# 0163 — Minimum wasm emit slice ahead of the Stage 1 gate

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0162](0162-wasmgc-stage-1-design.md) (waives its Stage 1 gate for this slice only)
- **Refs:** [0053](0053-path-to-wasm3.md), [0161](0161-short-circuit-and-operator-resolution.md), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0162 says Stage 1 code does not start until `docs/semantics.md` exists and is
test-backed. The goal is a first wasm emit in the main tree now, so the backend
has a seam, a CLI flag and a differential test to grow from. The Stage 0 spike
stays unmerged at its tag.

## Decision

1. **The gate is waived for this slice only.** Everything past it (Core, GC types,
   strings, records, variants, closures) still waits for ADR 0162's gates.
2. **Scope.** Monomorphic top-level functions whose parameters and result are
   `number` (f64) or `bool` (i32). The body may use literals, parameters,
   `let … in`, ternaries, `loop`/`recur`, pipes (`|>`, `->`), `+ - * / %`,
   unary `-`, `< <= > >=`, `==`/`!=`, `!`, short-circuit `&&`/`||`, and
   saturated direct calls to the module's own top-level functions. `export`ed
   functions become wasm exports by name. Nothing is imported.
3. **Tail calls.** A call in tail position is `return_call`, so self and mutual
   tail recursion run in constant stack (ADR 0162 item 6).
4. **Exact `%`.** `%` is the JS runtime's `((a % b) + b) % b` over an exact
   fmod, as ADR 0162 item 9 requires. The helpers are Mochi source in
   `wasm/runtime.mochi`. The emitter compiles them with itself and links them
   into every module, unexported. The fmod subtracts `y * 2^k` steps; the
   Sterbenz lemma makes each step exact.
5. **Every unsupported construct is a diagnostic.** `compileWasmWith` returns a
   `check` diagnostic (`wasm: unsupported …`) for each construct outside the
   slice, in the whole module. A call to a function that already failed adds
   no second diagnostic. The emitter never miscompiles. The host façade also
   runs `WebAssembly.validate`. An invalid module is reported as a compiler bug
   at compile time, not when the host loads it.
6. **Binary emit in Mochi, no binaryen.** `packages/compiler/src/wasm/emit.mochi`
   writes the module bytes directly: type, function, export, code and `name`
   sections, LEB128 and IEEE 754 `f64.const`. The slice needs no GC types, so
   binaryen adds nothing yet, and leaving it out keeps the tests in
   `bun run check`. ADR 0162 item 10 applies again when GC types arrive.
7. **No Core IR yet.** The emitter walks the typed surface AST, as the spike did.
   Core (ADR 0162 item 1) comes with the first feature that needs it (patterns,
   closures).
8. **Surface.** `mochi build --emit=wasm <file.mochi>` writes `<file>.wasm`
   beside the source. It compiles that one file; imports are unsupported.
9. **Not in this slice.** Diagnostics in the LSP: an editor has no compile
   target, so a wasm capability check has nothing to run against until a
   target is declared per file or project. `docs/semantics.md` stays the gate
   for everything after this slice.

## Consequences

- `test/wasm-emit.spec.ts` compares wasm and JS on Bun for each slice feature,
  with fast-check over arbitrary doubles (`%` included). It also runs a million
  tail calls, the CLI and the same module on Node, and checks the diagnostics.
- `emit.pbt.spec.ts` checks `f64.const` bytes against `DataView` for every double.
- Operators follow the parser: `&&` and `||` share one precedence, so
  `a || b && c` is `(a || b) && c` in both backends.
- A generic helper that returns `Err` inside a `loop` arm emits TS that widens to
  `Result<unknown, …>`, because ADR 0043 casts only constructor calls.
  `emit.mochi` writes a literal `Err(…)` there. [ADR 0164](0164-ts-emit-casts-for-generic-calls-and-guards.md) proposes the general fix.
  A `switch` over a tuple of generic Results also loses `Ok` narrowing in TS
  emit, so `both` nests its switches.
- The wasm modules are now part of the seed graph, so a change to it needs
  `bun run seed:freeze`.
