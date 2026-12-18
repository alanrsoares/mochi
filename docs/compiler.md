# The compiler

## Pipeline

A two-track railway. Lex/parse return `Result<_, Diagnostic>`; check/infer return
`Result<_, Diagnostic[]>` (ADR 0004). Codegen/`format` do not fail with diagnostics.
Pipeline seams wrap a single lex/parse error as a one-element array.

```
string ─lex→ Located[] ─parse→ Program ─check→ Program ─typecheck→ Program ─codegen→ string
```

| Stage | Module | Responsibility |
|---|---|---|
| lex | `packages/compiler/src/lexer/lexer.mochi` | text → tokens with half-open spans and attached docs |
| parse | `packages/compiler/src/parser/parser.mochi` | Pratt parser → `Program`; errors are values, recovery preserves holes |
| check | `packages/compiler/src/check/check.mochi` | name registry, duplicate-decl, `switch` exhaustiveness (incl. imported variants) |
| typecheck | `packages/compiler/src/infer/infer.mochi` | Algorithm W (mutual recursion via Tarjan SCC), row+type unification (`unify`, `schemes`) |
| codegen | `packages/compiler/src/codegen/codegen.mochi` | **pure, non-failing** AST → JS; TS backend in `typescript.mochi` |

Compiler sources live under `packages/compiler/src/`; the hand-authored TypeScript core
has been deleted (ADR 0131). The public API runs through component-owned TypeScript
façades. Compiler contracts live in seed-owned specs,
conformance cases, and host integration tests.

`packages/compiler/src/module/module.mochi` drives multi-file graphs: DFS load, cycle detection,
cross-module inference and exhaustiveness. `packages/compiler/src/prelude/` holds the builtin HM signatures
and the namespace tables; its `runtime.ts` is the runtime itself — TypeScript source
both backends share, with `js-defs.gen.ts` the type-stripped view the JS backend
inlines from ([ADR 0075](adr/0075-runtime-source-of-truth.md)). `packages/compiler/src/compile/compile.mochi` is the single-file
railway; `@mochi/cli` is the host CLI; `@mochi/lsp` is a thin adapter over `@mochi/dx`
surfaces ([ADR 0048](adr/0048-core-dx-package-boundary.md)).

## The plugin seam

Core (the lexer, parser, inference, declaration, and formatter modules) carries no
kit-specific or JSX-specific knowledge. `packages/compiler/src/extensions/extensions.mochi`
defines the `CompilerPlugin` protocol, exposed by the host options façade.
Parse, inference, formatting, binding-type, and completion hooks are
consulted at their pass seams. `resolvePlugins` implements the opt-in/opt-out rule
every entry point (`compile`, the module graph, `dts`, `@mochi/vite-plugin`, the LSP) uses:
a caller's `plugins` list omitted resolves to the builtin list; `[]` is a hard opt-out
(no plugins, not even builtins); a non-empty list gets builtins **prepended**. JSX is
the first builtin, `packages/compiler/src/extensions/plugins/jsx.mochi`'s plugin — parsing `<tag/>` into
`h(tag, props, children)`, its prop-row inference, the formatter's re-fold (as a `Doc`,
`packages/compiler/src/doc/doc.mochi`), and its component `.d.ts`/TS binding type, all in one file instead of four
core seams. `@mochi/plugin-styled-cva` is a vendor plugin built the same way, outside
the compiler tree. See [ADR 0011](adr/0011-language-plugins.md).

Declaration hosts can supply `dtsTypeNames`, for example
`{ VNode: 'import("preact").VNode' }`, to preserve JSX result types and host types
inside props and containers. Local declarations take precedence. This option
affects `.d.ts` only; JS and typed TypeScript keep their existing emit contract.
See [ADR 0144](adr/0144-host-types-in-declarations.md).

Host interop end state ([ADR 0012](adr/0012-host-interop-end-state.md)): prefer typed
`extern`, then core literal/union formers, then thin sugar plugins that *assign*
those formers; keep heavy host generics in outbound `.d.mochi.ts`. Wave 6 AST→string
dts adapters are bridges (ReScript: declared FFI type is ground truth; genType is
outbound-only). Tracker: Wave 7 in [`dx-tracer-bullets.md`](dx-tracer-bullets.md).

Unification failures gain their source spans at the inference seam. Compiler
tagged diagnostics become host `Diagnostic` values (`kind: lex | parse | check | type`)
through the façades.

## Two backends, one codegen

Structural pattern compilation lives in `packages/compiler/src/codegen/pattern.mochi`.
Its three operations render ordered tests, binding slots, and refined TS types
from a checked pattern and constructor field keys. Both emitters and lazy-List
arm elements use this interface; expression emission and iterator pulling stay
in `codegen.mochi` ([ADR 0135](adr/0135-structural-pattern-codegen.md)).

mochi emits **JavaScript** and **strict-`tsc`-clean TypeScript** from the same AST. The
JS backend (`packages/compiler/src/codegen/codegen.mochi`) is pure and non-failing. `typescript.mochi` wraps it, feeding type
annotations pulled from the inference table. Both outputs share expression and
pattern lowering, with targeted differences: TS uses native arithmetic where JS
uses prelude helpers, and some generic nested patterns need a TS matcher fallback.
The self-hosted graph typechecks under
`tsc --strict` with no `any` and no escape hatches.

What ships runs `packages/compiler/src/codegen/typescript.mochi` and
`packages/compiler/src/dts/dts.mochi`. That covers the CLI `ts`/`dts`/`build --emit=ts`
commands, `gen-mochi-dts`, and the `@mochi/compiler` barrel's `compile`,
`codegenTs`, `emitDts` and `compileTargets`, whose `plugins` are
`CompilerPlugin`s ([ADR 0125](adr/0125-bootstrap-compile-targets.md),
[ADR 0126](adr/0126-barrel-typed-emit-on-bootstrap.md),
[ADR 0127](adr/0127-barrel-takes-bootstrap-plugins.md)). There are no
hand-authored TypeScript emitters or differential oracle (ADR 0131).

CLI stdout and file output are formatted with Biome at the host boundary;
the playground uses its browser formatter. Core codegen and compiler APIs retain
their raw, pure emission contract
([ADR 0148](adr/0148-format-emitted-output-at-host-boundaries.md)).
`seed:freeze` also formats seed JS/TS modules and declarations before recording
their artifact hashes. The runnable `.bundle.*` files are not tracked: `bun run
seed:bundle` builds them from the graph, and `prepare`, the lefthook
checkout/merge/rewrite hooks and `seed:freeze` all run it
([ADR 0174](adr/0174-untracked-seed-bundles.md)).

Core Mochi uses exhaustive `switch`; TypeScript host tooling uses
`@onrails/pattern`'s `.exhaustive()`. Ordinary emitted code does not use it: a `switch`
in expression position normally lowers to a ternary chain over its scrutinee.
Flat, unguarded constructor matches at function tails emit native switch cases
with direct returns ([ADR 0147](adr/0147-function-tail-match-statements.md)), except eligible builtin pairs. Simple exhaustive builtin
Result and Option matches use flat `_Result_match` / `_Option_match` runtime
dispatch in both expression and function-tail positions ([ADR 0146](adr/0146-builtin-match-dispatch.md)). Only the TS backend falls back to a
`match()` chain for a nested arm on a scrutinee type it cannot name
([ADR 0113](adr/0113-switch-lowers-to-ternaries.md)).

A third backend is starting: `wasm/emit.mochi` writes WebAssembly module bytes
for monomorphic `number`/`bool` functions, with tail calls and an exact `%` (`compileWasmWith`,
`mochi build --emit=wasm`), for the module's own variants as WasmGC structs,
matched by `switch` ([ADR 0166](adr/0166-wasm-variants-and-switch-slice.md)), and for
closed records, one final struct per record type ([ADR 0167](adr/0167-wasm-records-slice.md)),
and for closures: `wasm/lift.mochi` lifts inner lambdas to top-level functions, and every
function value is a typed partial application called with `call_ref`, and for
generic functions: `wasm/mono.mochi` compiles one copy per type instance
([ADR 0168](adr/0168-wasm-closures-and-monomorphization.md)), and for arrays, one
WasmGC array type per element type, whose helpers are Mochi in `wasm/arrays.mochi`
([ADR 0169](adr/0169-wasm-arrays.md)), and for generic variants, `Option` and `Result`
among them, one variant layout per type instance
([ADR 0170](adr/0170-wasm-generic-variants.md)), and for strings, JS strings
passed as `externref` through the imported JS String Builtins, with literals as
imported constants and `Str` helpers in `wasm/strings.mochi`. A host without
the builtins, such as a Worker, gets the same imports from `wasmImports`
(`@mochi/compiler/wasm/host`) ([ADR 0173](adr/0173-wasm-strings-and-host-imports.md)).
An `extern` is an imported function, and `show` and the rest of `Str` import
their host helpers the same way, from `mochi:host`
([ADR 0175](adr/0175-wasm-show-str-and-externs-as-imports.md)).
A `Set` is the array of its distinct elements, and `Set`, `Option` and
`Array.get` are helpers in `wasm/arrays.mochi`
([ADR 0176](adr/0176-wasm-set-option-and-array-get.md)).
A module graph links into one wasm module: `wasm/link.mochi` renames each
dependency's top-level names and their references, and only the entry's
exports are exported ([ADR 0177](adr/0177-wasm-modules-link-into-one-module.md)).
A top-level value is a mutable global, which a start function sets in source
order at instantiation ([ADR 0178](adr/0178-wasm-top-level-values-are-globals.md)).
`==` on records, variants and arrays calls one generated eq function per
struct type ([ADR 0179](adr/0179-wasm-structural-equality.md)).
An export whose signature holds a record, variant or array is a wrapper that
converts its values to and from the JS backend's values
([ADR 0180](adr/0180-wasm-exports-convert-js-values.md)).
Every other construct is an `unsupported` diagnostic
([ADR 0163](adr/0163-minimum-wasm-emit-slice.md)). The slices grow by
[ADR 0165](adr/0165-wasm-general-purpose-on-bun-sliced-growth.md), each pinned in
[`semantics.md`](semantics.md); the full WasmGC design is
[ADR 0162](adr/0162-wasmgc-stage-1-design.md).

## Self-hosting

The compiler is authored in mochi under `packages/compiler/src/` (`lexer/lexer.mochi`,
`parser/parser.mochi`, `check/check.mochi`, `infer/infer.mochi`,
`codegen/codegen.mochi`, `module/module.mochi`, …).
The graph retains one `.mjs` host seam: hand-written `host.mjs` (IO/resolver
shims). The prelude and JSX schema tables are generated, checked Mochi modules
(`prelude.gen.mochi`, `jsx-schema.gen.mochi`; ADR 0205), so every backend can
compile them. Compiler passes are compiled from the `.mochi` sources.

The single-file compiler also builds with the wasm backend. The north-star
`test/bootstrap-wasm.spec.ts` builds `test/wasm-self/entry.mochi` and checks
that the wasm compiler gives the JS build's output for every corpus source
(ADR 0207).

The self-hosted graph implements the JSX-as-plugin seam (Wave 8 / ADR 0011 §6): parse +
inferCall live in `packages/compiler/src/extensions/plugins/jsx.mochi`, registered through
`packages/compiler/src/extensions/extensions.mochi` (`resolvePlugins` — same opt-in/opt-out rule as
the host façades). Hooks are Result/(toks, pos) shaped (no imperative `ParserApi`);
typed and declaration emission share binding-type hooks. The JSX
plugin's `formatDoc` hook re-folds its `h(...)` calls back into tags in
`format.mochi` (ADR 0112), which is also the formatter used by DX.
`fixpoint` (below) still compares *emitted output*. The checked-in
`bootstrap/seed/` graph is the stage-1 TypeScript snapshot. It is a
reviewed emitted artifact with a SHA-256 manifest, not an editable source;
ADR 0090's chain is Mochi → that graph → stage-2 JS → stage-3 JS. ADR 0105's
reviewed conformance corpus replaced the temporary TypeScript differential build;
the CLI itself has no TypeScript path. `mochi <file>`, `ts`, `dts` and `build` all run the frozen
graph under every flag, because the self-hosted core takes `open`, `docs`,
`moduleExt` and `strictEntry` as real options
([ADR 0104](adr/0104-self-hosted-core-takes-the-compile-options.md)).

Three invariants are enforced in CI-style scripts:

- **`bun run fixpoint`** — the frozen stage-1 TypeScript graph compiles the compiler and CLI source graph,
  and the output reproduces itself byte-for-byte across stages (stage2 ≡ stage3).
  Refresh the snapshot with `bun run seed:freeze`.
- **`bun run bootstrap:conformance`** — checked-in black-box contracts guard
  emitted output, diagnostics, graph behavior, runtime behavior, and typed TS.
- **`bun run bootstrap:self-tsc`** — emit the whole graph with the self-hosted
  backend as TypeScript and count
  `tsc --strict` errors. The north-star number is **0**; a ratchet fails the build if it
  regresses above 0.

`check:full` runs these invariants alongside `seed:check`. The duplicate
TypeScript-oracle `bootstrap:tsc` ratchet was folded into `bootstrap:self-tsc`
(ADR 0130).

### Development ownership

For compiler behavior covered by the self-hosted graph, Mochi is the authoring source:
make the semantic change in the self-hosted graph and extend its conformance
contract when it changes an observable. Refresh the generated seed with
`seed:freeze`; do not hand-edit it or maintain a TypeScript twin. This does
**not** make the whole repository Mochi-only: the runtime, host seams, and DX
adapters remain TypeScript-owned. Strict TS and declaration emission are
self-hosted. See [ADR 0131](adr/0131-delete-hand-authored-typescript-core.md),
which supersedes ADR 0078's dual-write requirement.
