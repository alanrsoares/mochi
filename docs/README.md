# mochi docs

`mochi` is a small statically-typed functional language. It runs on [Bun](https://bun.sh)
with a Mochi-authored core and TypeScript host tooling, and compiles a single surface language to **three** backends:
readable JavaScript and typed TypeScript that is clean under `tsc --strict`, which share
one codegen, and [WebAssembly](wasm.md) with WasmGC.

**Current state:**

- **Self-hosting.** The compiler is authored only in mochi under `packages/compiler/src/` (ADR 0131). The
  shipped binary compiles that source and reproduces itself byte-for-byte at the
  fixpoint — `bun run fixpoint` is green.
- **Dual backend, strict-clean.** The self-hosted graph emits **0 `tsc --strict`
  errors** (`bun run bootstrap:self-tsc`). JS and TS share one emitter, with
  inferred TS annotations and a different lowering for some generic nested
  patterns ([compiler](compiler.md#two-backends-one-codegen)).
- **Tooling.** Hover, a width-based formatter, `.d.ts` generation, and structured
  diagnostics all ship, driven from the compiler (the LSP is a thin adapter).

## Map

| Doc | What's in it |
|---|---|
| [The manual](https://alanrsoares.github.io/mochi/docs/) | For people who write Mochi. The source is [`apps/docs/content`](../apps/docs/content). |
| [`language.md`](language.md) | Contributor & ADR rule index, plus the one-owner map for every language doc. |
| [`compiler.md`](compiler.md) | The pipeline, the three backends, and how self-hosting works. |
| [`semantics.md`](semantics.md) | What a program computes, backend-independent; each rule backed by a differential test. |
| [`wasm.md`](wasm.md) | The WasmGC backend: how to build and run a module, host requirements and known limits. |
| [`tooling.md`](tooling.md) | The CLI, the LSP surfaces, the formatter, and `.d.ts` emission. |
| [`docs-reframe.md`](docs-reframe.md) | The voice of the docs site: rules for the text of the landing page and the manual. |
| [`adr/0053-path-to-wasm3.md`](adr/0053-path-to-wasm3.md) | The plan that led to the WasmGC backend; [the Stage 0 report](wasm/stage0-report.md) has its first measurements. |
| [`research/`](research/) | Dated studies of other work: [ReScript ergonomics](research/2026-08-29-rescript-ergonomics.md) and [Cordis](research/2026-08-21-cordis-spatiotemporal-composability.md). Input for decisions, not a plan. |
| [`adr/`](adr/) | Architectural Decision Records — one file per decision, going forward. |

## Benchmarks

Each report has its date and method. Some have their raw data beside them in
[`benchmarks/`](benchmarks/).

| Report | What it measures |
|---|---|
| [Mochi and handwritten JavaScript](benchmarks/runtime-comparison-benchmark.md) | The numbers in the README: eleven workloads on Bun and Node. |
| [Wasm and the JS backend](benchmarks/wasm-ast-benchmark.md) | Kernels on trees, arrays, maps, sorts and text. |
| [The games](benchmarks/games-benchmark.md) | Frame times in Safari, Firefox and on a phone. |
| [Structural comparison](benchmarks/structural-compare-benchmark.md) | Order of records and variants ([ADR 0145](adr/0145-structural-ordering.md)). |
| [Builtin match dispatch](benchmarks/builtin-match-benchmark.md) | `Result` and `Option` matches ([ADR 0146](adr/0146-builtin-match-dispatch.md)). |
| [Function-tail matches](benchmarks/function-tail-match-benchmark.md) | Native `switch` for a match at a function tail ([ADR 0147](adr/0147-function-tail-match-statements.md)). |
| [`loop` and `recur`](benchmarks/loop-recur-benchmark.md) | New values for the names of a loop ([ADR 0134](adr/0134-scalar-direct-recur.md)). |
| [Optional reads](benchmarks/optional-read-benchmark.md) | A match on an optional field ([ADR 0139](adr/0139-fuse-optional-field-matches.md)). |
| [Tail switch in a loop](benchmarks/tail-switch-benchmark.md) | A `switch` that ends in `recur` ([ADR 0140](adr/0140-scalar-tail-switch-recur.md)). |
| [`Array.dedupeBy`](benchmarks/dedupe-by-benchmark.md) | Primitive keys ([ADR 0141](adr/0141-primitive-dedupe-by.md)). |

For working *in* the repo (commands, conventions, definition of done) see
[`../AGENTS.md`](../AGENTS.md); for the precise domain vocabulary see
[`../CONTEXT.md`](../CONTEXT.md). The complete, runnable feature tour is
[`../examples/example.mochi`](../examples/example.mochi).
