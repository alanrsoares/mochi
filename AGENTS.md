# AGENTS.md — working in the `mochi` repo

This is the canonical instruction file for every coding agent. Tool-specific files
(`CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`) only point here; do not
duplicate policy in editor-specific configuration.

`mochi` is a small statically-typed functional language that compiles to readable JS
**and** to strict-`tsc`-clean typed TypeScript — the two backends share one codegen
(`docs/compiler.md`). A self-hosted core with TypeScript host tooling on [Bun](https://bun.sh). Hindley–Milner
(Algorithm W) with row-polymorphic records and parametric variants; LSP/`.d.ts`/formatter
are first-class. The self-hosted compiler graph emits **0 `tsc --strict` errors** —
the compiler is written in a language whose TS output typechecks.

Read this, then `CONTEXT.md` for vocabulary and `docs/` for the language, compiler, and tooling.

## Commands

```bash
bun run qa                    # default gate = biome + bun check + workspace + fmt + tests (skip north-stars)
bun run qa:full               # CI / pre-push gate = qa, qa:north-star, test:mochi:coverage
bun run qa:north-star         # fixpoint + bootstrap:self-tsc + wasm self-host + seed:check (own CI job)
bun run mochi <file.mochi>       # compile one file to JS on stdout (also: ts, fmt, dts, build)
bun packages/cli/src/cli.ts ts <file.mochi>   # emit typed TypeScript (build --emit=ts for the graph)
bun run bootstrap:self-tsc    # north-star: self-hosted emitter emits itself with 0 tsc --strict errors
bun run test | test:north-star | test:full | typecheck | lint | lint:fix | format | build:ext | loc
bun run lint:mochi [globs…]     # LSP diagnostics over .mochi sources (graph-aware; not in the gate)
bun run seed:refresh            # after a compiler change: committed seed, freeze twice, check; one line
bun run emit:snap save|diff     # JS + TS of every .mochi program, before and after a refactor
bun run outline:mochi <file>    # names, lengths, users and call cycles of a module, without bodies
bun run unused:mochi [paths…]   # exports no other module uses: dead, private or test only
bun run bench [suite…]          # fmt / fmt:repo / compile timings; --save, --compare, --profile (docs/tooling.md)
codspeed run -m simulation      # CodSpeed cases (codspeed.yml → scripts/bench-case.ts), as CI runs them
```

`qa` and `qa:north-star` run on `belt-fanout`; `fanout.json` lists their tasks.
Install and flags: `docs/tooling.md`, "QA gate".

## Pipeline

Two-track railway; lex/parse return `Result<_, Diagnostic>`; check/infer return
`Result<_, Diagnostic[]>` (ADR 0004). Codegen/`format` do not fail with diagnostics.

```
string ─lex→ Located[] ─parse→ Program ─check→ Program ─typecheck→ Program ─codegen→ string
```

| Module | Responsibility |
|---|---|
| `packages/compiler/src/lexer/lexer.mochi` | text → tokens with half-open spans and attached docs |
| `packages/compiler/src/parser/parser.mochi` | Pratt parser → `Program`; errors are values, with recovery holes; `cursor.mochi` reads tokens, also for plugins; `parse-type`, `parse-pat`, `parse-expr` and `parse-stmt` read each part (ADR 0244) |
| `packages/compiler/src/ast/ast.mochi` · `packages/compiler/src/ast/` | core tagged AST and host DTOs; types, ctors, and the shared walks: `spans`, `walk`, `names` (scope rules), `pipe` (ADR 0243), `shift` (ADR 0247); `operators` (precedence) and `externs` (JS conventions, ADR 0244) |
| `packages/compiler/src/check/check.mochi` · `packages/compiler/src/check/symbols.mochi` | runs the rules in order: `name-rules`, `type-rules`, `loop-rules`, `match-rules`, one collector per rule (ADR 0246); symbol index for IDE |
| `packages/compiler/src/infer/infer.mochi` | Algorithm W (SCC), unification, schemes, type display; one entry, `inferProgram`; `infer-expr.mochi` infers expressions and groups, `initial-env.mochi` seeds the scope (ADR 0243) |
| `packages/compiler/src/codegen/codegen.mochi` · `packages/compiler/src/codegen/typescript.mochi` | **pure, non-failing** AST → JS / strict-clean TS; `forms.mochi` picks each node's form, `expr.mochi` prints it, `refs.mochi` counts its names (ADR 0242); `ts-hooks` types the nodes for TS, and `ts-decls`, `ts-bindings`, `ts-aliases`, `ts-names` and `ts-externs` print types, also for `.d.ts` (ADR 0248) |
| `packages/compiler/src/extensions/extensions.mochi` | `CompilerPlugin` seam, typed in `plugin.mochi`; `packages/compiler/src/extensions/plugins/jsx.mochi` builtin; packages take vendor hooks (`plugins/preact.mochi`, `plugins/re-reduced.mochi`, `plugins/styled-cva.mochi`) from `@mochi-lang/compiler/extensions/vendor` |
| `packages/compiler/src/format/format.mochi` | the formatter (ADR 0114): `surface.mochi` says how a node prints, `print-expr` and `print-stmt` lay it out, `comments` attaches comments to the nodes that print (ADR 0245) |
| `packages/compiler/src/doc/doc.mochi` | Wadler-style `Doc` IR + layout engine, for the formatter and hover type text |
| `packages/compiler/src/query/` | pure editor queries: unused bindings, document outline, hover text, scope and occurrence lookups, rename rules, module specifiers, completion triggers and items; hosts import `@mochi-lang/compiler/query` (ADR 0240) |
| `packages/compiler/src/module/module.mochi` | builds a graph from its entry, one function per output; `load` parses it in dependency order and finds cycles, `type-module` types each module once, `shaders` puts the text of `shader(…)` in its place (ADR 0284), `check-graph` collects every error, `infer-graph`, `ts-graph`, `wasm-graph` and `glsl-graph` make the other outputs (ADR 0247); host façade returns `ResultAsync` |
| `prelude/` | builtin HM signatures + namespace tables; `runtime.ts` is the runtime source of truth, `js-defs.gen.ts` its stripped JS view (ADR 0075) |
| `packages/compiler/src/gpu/gpu.mochi` | the module `mochi:gpu`: vectors and the functions of a shader, also on the CPU; it is not in the compiler's own graph (ADR 0283) |
| `packages/compiler/src/dts/dts.mochi` | `.d.ts` emit (TS backend shares printers) |
| `packages/compiler/src/wasm/emit.mochi` | wasm backend, a stack of passes from `lower.mochi` to `binary.mochi` (`docs/compiler.md`): number/bool functions, module variants (generic ones per instance), closed records, tuples, closures, generic functions, arrays and strings → module bytes; `unpattern.mochi`, `collections.mochi` and `eta.mochi` write out surface syntax and type the nodes they make (ADR 0249); `mono.mochi` monomorphization; `lift.mochi` closure conversion; `link.mochi` links a module graph into one module; top-level values are globals; `runtime.mochi` helpers; `arrays.mochi` (arrays, `Set`, `Map`, `Dict`, `List`, `Option`, `Result`, `Task`) and `strings.mochi` helpers in Mochi; `portable-strings.mochi` the string imports as wasm, for a build without a JS host; `host.ts` string, `mochi:host` and extern convention imports (ADR 0163, 0166, 0167, 0168, 0169, 0170, 0172, 0173, 0175, 0176, 0177, 0178, 0179, 0180, 0181, 0182, 0183, 0184, 0185, 0186, 0187, 0188, 0189, 0190, 0191, 0192, 0193, 0194, 0195, 0196, 0197, 0198, 0199, 0200, 0201, 0206, 0207, 0208, 0209, 0210, 0211, 0212, 0213, 0215, 0216, 0217, 0218, 0219, 0238, 0239, 0241; `docs/semantics.md`; `test/wasm-oracle.spec.ts` is the differential oracle) |
| `packages/compiler/src/glsl/glsl.mochi` | GLSL backend (ADR 0282, `docs/compiler.md`): one function of a graph as a fragment shader; `glsl-expr.mochi` walks the code and runs what it knows at build time, `glsl-state` holds what it made, `glsl-code` prints expressions, `glsl-names` picks names; it reads the vector marks before a pass writes them out |
| `packages/compiler/src/compile/compile.mochi` · `packages/compiler/src/compile/` | single-file railway and host compile/emit façades |
| `@mochi-lang/cli` | the `mochi` command, in Mochi: `cli.mochi` has the commands and composes compiler + `@mochi-lang/dx` (`fmt`) + `@mochi-lang/codemod`; `cli.ts` starts its bundle, so run `bun run seed:bundle` after an edit (ADR 0336) |
| `@mochi-lang/codemod` · `@mochi-lang/dx` · `@mochi-lang/lsp` · `@mochi-lang/vite-plugin` | codemods; format + IDE queries; LSP adapter; Vite (ADR 0048) |

## Conventions

- **Errors are values.** Every pass returns `Result`/`ResultAsync` (`@onrails/result`).
  One host union `Diagnostic` (`kind: lex|parse|check|type`); Mochi passes use
  tagged diagnostics. Inference attaches spans to unification errors.
- **No throws** in ordinary compiler control flow; codegen may emit an invariant failure.
- **Core is authored only in Mochi.** Change `packages/compiler/src/**/*.mochi` (CLI: `packages/cli/src/*.mochi`), extend seed-owned
  specs or ADR 0105 conformance, then refresh the generated `bootstrap/seed/` with
  `bun run seed:freeze`. Never hand-edit the seed or port changes to a TS twin:
  the hand-authored core is gone (ADR 0131, superseding ADR 0078's dual-write rule).
- **`ResultAsync<T,E>`, never `Promise<Result<…>>`** (`no-promise-result.grit`).
- **One host match lib:** `@onrails/pattern` `.exhaustive()` in TypeScript tooling.
  Core Mochi uses exhaustive `switch`; emitted switches normally use ternaries (ADR 0113).
- **Spans travel** on every token/node/type — hover/diagnostics depend on it.
- **Named types, not inline object params** (`no-inline-struct-type.grit`).
- **Immutable data** — `prefer-immutable-{arrays,objects}.grit` (not enforced under tests).
- **Naming:** `tVar`/`tCon`/… type constructors; `_`-prefixed emitted runtime helpers;
  `$`-prefixed synthetic destructure temps (excluded from hover/export).
- **No attribution trailers** on commits/PRs — no `Co-Authored-By`, “Made with X”,
  “Generated by …”, or other tool credit. Issue lines (`Closes #N` / `Refs #N`) are fine.
  **Enforced for every agent** via lefthook `prepare-commit-msg` (strip) +
  `commit-msg` (refuse if any remain). Enable with `bun install` → `prepare`
  (`scripts/setup-hooks.ts` → `lefthook install`). Also lefthook `pre-commit`
  runs `bun run qa`; `pre-push` runs `bun run qa:full` (same as CI). Cursor
  users should also turn off **Settings → Agents → Attribution** (commit + PR).

## Definition of done

1. `bun run qa:full` green.
2. Language-visible change adds a guard: a case in `test/*.spec.mochi`, and/or a
   property with `check` from `@mochi-lang/test` (`*.pbt.spec.ts` only when it needs the host).
3. A decision (not just an impl) gets an ADR in `docs/adr/`.

## Tests

- **Unit / package specs** — colocated as `packages/<pkg>/src/**/*.spec.ts` (compiler
  passes, DX queries, plugins). Test one module or package surface in isolation.
  Mochi specs are `*.spec.mochi` (`import { test, testEach, testTask, check, checkTask, assertEq, ok } from "@mochi-lang/test"`,
  ADR 0086 / 0088 / 0089) — `bun test` discovers them via bunfig `[loader] ".mochi" = "js"`.
  Compiler unit specs colocate as `packages/compiler/src/**/*.spec.mochi` and `packages/cli/src/driver.spec.mochi`; black-box compiler
  contracts live in the ADR 0105 conformance corpus.
- **Smoke / integration** — `test/` only: compiler façades and bootstrap north-stars,
  module graphs, examples, playground, cross-package seams, and language guards that
  exercise the full pipeline. Write a language guard as `test/*.spec.mochi`: assert
  the value directly, and use `test/support.mochi` for errors, types and emitted code.
  `mochi fmt` rewrites some syntax (`f(1)(2)` to `f(1, 2)`), so keep a case about that
  syntax as source text and read it with `valueOf`. Use TypeScript only when a test
  needs a host callback, the AST, files or a process.
- **Shared harness** — `@mochi-lang/test-support` (`compileJs`, `compileAndEval`, `pos`,
  `memRead`, `repoRoot`/`readRepo`, `formatSrc`; `./bootstrap` for self-host diffs).
  Dev-only; not published.

## Biome plugins (`biome/plugins/*.grit`)

`no-promise-result` · `no-inline-struct-type` · `prefer-immutable-arrays` (`.push` exempt)
· `prefer-immutable-objects`. `biome-ignore` cannot suppress plugin diagnostics — fix the code.

## Docs

`skills/mochi-bindings/SKILL.md` (read it before you write or review a binding of a library or a host API) ·
`CONTEXT.md` (domain model) · `docs/README.md` (index) · `docs/language.md` (the surface
language) · `docs/compiler.md` (pipeline, backends, self-hosting) · `docs/tooling.md`
(CLI/LSP/formatter/dts) · `docs/adr/` (decisions, going forward).
