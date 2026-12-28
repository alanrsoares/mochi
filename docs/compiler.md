# The compiler

## Pipeline

A two-track railway. The lexer stops at its first error. The parser recovers and
reports several ([ADR 0045](adr/0045-parser-error-recovery.md)), and check/infer return
`Result<_, Diagnostic[]>` (ADR 0004). Codegen/`format` do not fail with diagnostics.
The compile entry points return every error as an array.

```
string ─lex→ Located[] ─parse→ Program ─check→ Program ─typecheck→ Program ─codegen→ string
```

| Stage | Module | Responsibility |
|---|---|---|
| lex | `packages/compiler/src/lexer/lexer.mochi` | text → tokens with half-open spans and attached docs |
| parse | `packages/compiler/src/parser/parser.mochi` | Pratt parser → `Program`; errors are values, recovery preserves holes |
| check | `packages/compiler/src/check/check.mochi` | reserved and duplicate names, type declarations, `loop` / `recur`, `switch` exhaustiveness (incl. imported variants); one rules module each ([ADR 0246](adr/0246-the-checker-has-one-collector-per-rule.md)) |
| typecheck | `packages/compiler/src/infer/infer.mochi` | Algorithm W (mutual recursion via Tarjan SCC), row+type unification (`unify`, `schemes`) |
| codegen | `packages/compiler/src/codegen/codegen.mochi` | **pure, non-failing** AST → JS; TS backend in `typescript.mochi` |

Compiler sources live under `packages/compiler/src/`; the hand-authored TypeScript core
has been deleted (ADR 0131). The public API runs through component-owned TypeScript
façades. Compiler contracts live in seed-owned specs,
conformance cases, and host integration tests.

`packages/compiler/src/module/module.mochi` builds multi-file graphs, with one function per
output. `load.mochi` parses the graph in dependency order and finds import cycles,
`type-module.mochi` types each module once against what its imports published, and
`check-graph.mochi` collects every error
([ADR 0247](adr/0247-a-module-is-typed-once.md)). `packages/compiler/src/prelude/` holds the builtin HM signatures
and the namespace tables; its `runtime.ts` is the runtime itself — TypeScript source
both backends share, with `js-defs.gen.ts` the type-stripped view the JS backend
inlines from ([ADR 0075](adr/0075-runtime-source-of-truth.md)). `packages/compiler/src/compile/compile.mochi` is the single-file
railway; `@mochi-lang/cli` is the command, in Mochi ([ADR 0336](adr/0336-the-cli-is-mochi-in-a-bundle.md)); `@mochi-lang/lsp` is a thin adapter over `@mochi-lang/dx`
surfaces ([ADR 0048](adr/0048-core-dx-package-boundary.md)).

## The plugin seam

Core (the lexer, parser, inference, declaration, and formatter modules) carries no
kit-specific or JSX-specific knowledge. `packages/compiler/src/extensions/plugin.mochi`
defines the `CompilerPlugin` protocol, exposed by the host options façade, and
`extensions.mochi` runs the hooks.
Parse, inference, formatting, binding-type, and completion hooks are
consulted at their pass seams. `resolvePlugins` implements the opt-in/opt-out rule
every entry point (`compile`, the module graph, `dts`, `@mochi-lang/vite-plugin`, the LSP) uses:
a caller's `plugins` list omitted resolves to the builtin list; `[]` is a hard opt-out
(no plugins, not even builtins); a non-empty list gets builtins **prepended**. JSX is
the first builtin, `packages/compiler/src/extensions/plugins/jsx.mochi`'s plugin — parsing `<tag/>` into
`h(tag, props, children)`, its prop-row inference, the formatter's re-fold (as a `Doc`,
`packages/compiler/src/doc/doc.mochi`), and its component `.d.ts`/TS binding type, all in one file instead of four
core seams. `@mochi-lang/plugin-styled-cva` is a vendor plugin built the same way, outside
the compiler tree. See [ADR 0011](adr/0011-language-plugins.md).

Declaration hosts can supply `dtsTypeNames`, for example
`{ VNode: 'import("preact").VNode' }`, to preserve JSX result types and host types
inside props and containers. Local declarations take precedence. This option
affects `.d.ts` only; JS and typed TypeScript keep their existing emit contract.
See [ADR 0144](adr/0144-host-types-in-declarations.md). A plugin gives the TypeScript of the
types that it makes in `typeNames`, for both outputs ([ADR 0326](adr/0326-a-plugin-names-the-types-that-it-makes.md)).

Host interop end state ([ADR 0012](adr/0012-host-interop-end-state.md)): prefer typed
`extern`, then core literal/union formers, then thin sugar plugins that *assign*
those formers; keep heavy host generics in outbound `.d.mochi.ts`. Wave 6 AST→string
dts adapters are bridges (ReScript: declared FFI type is ground truth; genType is
outbound-only). Tracker: Wave 7 in [`dx-tracer-bullets.md`](dx-tracer-bullets.md).

Unification failures gain their source spans at the inference seam. Compiler
tagged diagnostics become host `Diagnostic` values (`kind: lex | parse | check | type`)
through the façades.

## Parsing

The lexer knows when it is between two JSX tags, and gives the text there as one
`TJsxText` token ([ADR 0268](adr/0268-jsx-text-is-text.md)).

`parser/parser.mochi` has the entries and the recovery. `parse-stmt.mochi`,
`parse-expr.mochi`, `parse-pat.mochi` and `parse-type.mochi` each parse one part,
and all of them read tokens through `cursor.mochi`, as the JSX plugin does.

`ast/operators.mochi` holds the symbol and precedence of each operator, for the
parser and the formatter. `ast/externs.mochi` reads and writes the text that stands
for a JS convention in an `extern`
([ADR 0244](adr/0244-parser-parts-and-shared-token-reading.md)).

## Inference

`inferProgram` in `infer/infer.mochi` is the one entry. It takes the program, the
prelude's types and a `ModuleImports`, and returns the final environment, the
program with its marks, and the type of each node. `initial-env.mochi` builds the
scope that a module starts from. `let-groups.mochi` groups `let`s that refer to
each other and generalizes each group. `infer-expr.mochi` infers expressions and
groups, and `infer-pat.mochi` patterns.

Four modules in `ast/` hold what every pass must agree on: `spans.mochi` (the span
of a node), `walk.mochi` (its subexpressions), `names.mochi` (what binds and what
refers) and `pipe.mochi` (the call a pipe stands for)
([ADR 0243](adr/0243-one-inference-entry-and-shared-walks.md)). `freeRefs`,
`uniqueLocals` and closure conversion all read an expression's scopes from
`scopedChildren` in `names.mochi`
([ADR 0249](adr/0249-a-wasm-lowering-types-the-nodes-it-makes.md)).

## Formatting

`formatProgram` in `format/format.mochi` prints a program with the comments and
blank lines of its source. `surface.mochi` reads the sugar back from the AST: it
gives each node one form, and the printer and the rules for parentheses both use
that form. `print-stmt.mochi` and `print-expr.mochi` lay the forms out as a `Doc`.
They also mark each node that prints, and `comments.mochi` attaches a comment to
one of those marks ([ADR 0245](adr/0245-a-node-has-one-printed-form.md)).

## Two backends, one codegen

Structural pattern compilation lives in `packages/compiler/src/codegen/pattern.mochi`.
Its three operations render ordered tests, binding slots, and refined TS types
from a checked pattern and constructor field keys. Both emitters and lazy-List
arm elements use this interface; expression emission and iterator pulling stay
in `expr.mochi` ([ADR 0135](adr/0135-structural-pattern-codegen.md)).

`forms.mochi` decides which JavaScript form a call, pipe, field access or match
takes. `expr.mochi` prints that form, and `refs.mochi` counts the names in it, so
the prelude helpers a module defines or imports are the ones its code calls.
A lambda with two parameters in a complete call of `Array.reduce` or `Array.mapIndexed`
prints as the native method, with no `_curry`
([ADR 0287](adr/0287-a-lambda-that-gets-all-its-arguments-is-not-curried.md)).
A complete call of an extern goes to the host, also with no `_curry`
([ADR 0294](adr/0294-a-complete-call-of-an-extern-goes-to-the-host.md)).
A local function whose uses are all complete calls is a plain arrow
([ADR 0300](adr/0300-a-local-function-with-complete-calls-has-no-wrapper.md)).
`loops.mochi` turns `loop` and self tail calls into statements, and an append to an
array that only the loop holds into a `push`
([ADR 0253](adr/0253-a-loop-grows-its-own-array-in-place.md)). A fold from an empty `Map` or
`Set` writes to it the same way ([ADR 0254](adr/0254-a-fold-writes-to-its-own-map-in-place.md)),
and so do a fold from an array literal and a private function whose callers each give it one
([ADR 0262](adr/0262-a-tail-call-and-a-fold-append-in-place.md)). The array can also be in a
record or tuple that the fold builds ([ADR 0264](adr/0264-a-fold-owns-the-arrays-in-its-record.md)).
A loop also pushes in a branch of an argument
([ADR 0265](adr/0265-an-append-in-a-branch-of-an-argument-is-in-place.md)), and writes to its
own new `Map` or `Set` ([ADR 0286](adr/0286-a-loop-writes-to-its-own-map-or-set-in-place.md)).
A loop that switches on the characters of a string reads them without an `Option`
([ADR 0255](adr/0255-a-loop-scans-a-string-by-raw-characters.md)), and one that switches on
`Array.get` tests the bounds and reads the element
([ADR 0260](adr/0260-a-loop-scans-an-array-by-raw-elements.md)). A guard in a loop's tail
`switch` falls through to the next arm ([ADR 0261](adr/0261-a-guarded-loop-arm-falls-through.md)).
`decls.mochi`
prints types, externs and imports, and `codegen.mochi` assembles the module
([ADR 0242](adr/0242-codegen-asks-for-a-form-once.md)).

mochi emits **JavaScript** and **strict-`tsc`-clean TypeScript** from the same AST. The
JS backend (`packages/compiler/src/codegen/codegen.mochi`) is pure and non-failing. `typescript.mochi` wraps it, feeding type
annotations pulled from the inference table through `ts-hooks.mochi`. A type is written
only where each of its variables has a letter in scope
([ADR 0248](adr/0248-the-typescript-backend-has-one-rule-for-a-written-type.md)). Both outputs share expression and
pattern lowering, and both use native operators on numbers
([ADR 0171](adr/0171-native-operators-in-both-backends.md)). Inference marks an operator on
vectors and each swizzle, and `infer/vectors.mochi` writes them as records of numbers before any
backend reads them ([ADR 0281](adr/0281-operators-on-vectors.md),
[ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)). It does the same for a call of
`mochi:gpu` with vectors. That module is `gpu/gpu.mochi`, and `resolveImport` in `module/host.mjs`
finds it ([ADR 0283](adr/0283-the-compiler-supplies-mochi-gpu.md)). A type does not keep the size of
`[Vec3; 10]`. It stays in the AST as `TySized`, and `infer/sized-arrays.mochi` checks the record
around it. `==` on two values of
one closed record type compares the fields
([ADR 0252](adr/0252-typed-equality-compares-record-fields.md)); `%` calls the prelude's
`mod`, which is floored. The main difference is that some generic nested patterns need a
TS matcher fallback.
The self-hosted graph typechecks under
`tsc --strict`. The only `any` is inside an extern, because its host has no types; its name has the
type of the signature ([ADR 0315](adr/0315-an-extern-has-its-type-in-typescript.md)).

What ships runs `packages/compiler/src/codegen/typescript.mochi` and
`packages/compiler/src/dts/dts.mochi`. That covers the CLI `ts`/`dts`/`build --emit=ts`
commands, `gen-mochi-dts`, and the `@mochi-lang/compiler` barrel's `compile`,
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
with direct returns ([ADR 0147](adr/0147-function-tail-match-statements.md)), also on `Result` and `Option`
([ADR 0259](adr/0259-a-tail-match-on-result-or-option-is-a-switch.md)). Any other match at a
tail is one `if` for each arm, or one test of an optional field
([ADR 0285](adr/0285-a-tail-match-prints-as-statements.md)), and so is a `let` or a `loop` in a
branch of a ternary ([ADR 0295](adr/0295-a-tail-let-prints-as-statements.md)). In expression
position, simple exhaustive `Result` and `Option` matches use flat `_Result_match` /
`_Option_match` runtime dispatch ([ADR 0146](adr/0146-builtin-match-dispatch.md)). Only the TS backend falls back to a
`match()` chain for a nested arm on a scrutinee type it cannot name
([ADR 0113](adr/0113-switch-lowers-to-ternaries.md)).

## The WasmGC backend

`mochi build --emit=wasm` writes one WebAssembly module for a module graph.
[`wasm.md`](wasm.md) tells how to build and run one, what a host needs and what
does not compile. [`semantics.md`](semantics.md) pins what a program computes.
Unlike the other two backends, this one can fail: a construct that it does not
have is an `unsupported` diagnostic with a source position
([ADR 0163](adr/0163-minimum-wasm-emit-slice.md)).

The passes run in this order, all in `packages/compiler/src/wasm/`:

| Pass | Module | Responsibility |
|---|---|---|
| link | `link.mochi` | renames each dependency's top-level names, so a graph is one program ([ADR 0177](adr/0177-wasm-modules-link-into-one-module.md)) |
| write out | `unpattern.mochi`, `collections.mochi`, `eta.mochi` | parameter patterns, `let?`, `let!` and pipe placeholders as plain syntax; collection syntax as helper calls; constructors used as values as lambdas. Each module makes its nodes and types them ([ADR 0249](adr/0249-a-wasm-lowering-types-the-nodes-it-makes.md)) |
| monomorphize | `mono.mochi` | one copy of a generic function per type instance ([ADR 0168](adr/0168-wasm-closures-and-monomorphization.md)); moves generic local lambdas to the top level ([ADR 0238](adr/0238-wasm-unit-collections-and-lifted-lambdas.md)) |
| lift | `lift.mochi` | turns inner lambdas into top-level functions that take their captures |
| layout | `layout.mochi` | gives every type the program reaches a struct, array or function type; `keys.mochi` names each type |
| generate | `gen.mochi` | the code of each function; `match.mochi` plans patterns, `extern.mochi` resolves externs and `closures.mochi` makes function values |
| derive | `compare.mochi`, `show.mochi`, `boundary.mochi` | one `==`, `compare`, `show` or JS conversion function per struct type that needs it; `imports.mochi` picks the host functions they call |
| encode | `binary.mochi` | the module's sections and function indices |

`emit.mochi` runs the passes from `lower.mochi`, which rewrites the typed AST
into what `gen.mochi` compiles, to `binary.mochi`. `code.mochi` holds the value
types and instruction bytes that all of them share, and `context.mochi` what the
code of one function can refer to
([ADR 0241](adr/0241-wasm-emitter-is-a-stack-of-passes.md)).

How values are stored:

- A `number` is an `f64`, and a `bool` and `()` are an `i32`.
- A record is a final struct ([ADR 0167](adr/0167-wasm-records-slice.md)). A
  variant is a base struct with a tag, and one struct per constructor, laid out
  per type instance ([ADR 0166](adr/0166-wasm-variants-and-switch-slice.md),
  [ADR 0170](adr/0170-wasm-generic-variants.md)).
- An array is a WasmGC array per element type ([ADR 0169](adr/0169-wasm-arrays.md)).
  A `Set` and a `Map` are an array of members with a hash index
  ([ADR 0221](adr/0221-wasm-map-set-hash-index.md)).
- A string is a JS string in an `externref`
  ([ADR 0173](adr/0173-wasm-strings-and-host-imports.md)).
- A function value is a struct with its code and captures, called with
  `call_ref`. A top-level value is a global that the start function sets
  ([ADR 0178](adr/0178-wasm-top-level-values-are-globals.md)).

The library helpers are Mochi source in `arrays.mochi` and `strings.mochi`,
compiled with the program. `==`, `compare` and `show` are one generated function
per struct type ([ADR 0179](adr/0179-wasm-structural-equality.md)). `host.ts`
makes the imports of a JS host, and an export that holds a struct gets a wrapper
that converts to and from the JS backend's values
([ADR 0180](adr/0180-wasm-exports-convert-js-values.md)).

## The GLSL printer

`buildGlslWith(entry, name, opts)` from `@mochi-lang/compiler/module` gives one function of a
module graph as a GLSL ES 3.00 fragment shader
([ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)). The function has the type
`(uniforms, varyings) => Option<Vec4>`, and `None` discards the pixel. As the wasm backend,
the printer can fail. Each error has the place of the code that a shader cannot use, and
names the shader.

A program gets the text with `shader(Lantern.fragment)`
([ADR 0284](adr/0284-the-compiler-puts-the-text-of-a-shader-in-place-of-the-call.md)). Inference
marks the call, and `module/shaders.mochi` puts the text in its place when `type-module` has typed
the module. So every output and the editor have the same text and the same errors. The call keeps
its type, and its mark `glsl` tells each backend to print only the text.

`module/glsl-graph.mochi` types the graph once and gives it to `packages/compiler/src/glsl/`:

| Module | Responsibility |
|---|---|
| `glsl.mochi` | the uniforms, the varyings and `main`, and the order of the parts in the text |
| `glsl-expr.mochi` | the walk of the code: expressions, statements, patterns and loops |
| `glsl-state.mochi` | what the walk has made: types, functions, names, lines and errors |
| `glsl-code.mochi` | the text of an expression, with only the parentheses that it needs |
| `glsl-names.mochi` | names that GLSL accepts |

The walk starts at the entry and runs each expression as far as it can at build time. A
function, a record of functions and the uniforms are values that it knows. So
`piece.distance(u, p)` becomes a call of the function that the record has, and `u` does not
become an argument. All else becomes text. The printer reads the marks that inference puts
on vectors ([ADR 0281](adr/0281-operators-on-vectors.md),
[ADR 0283](adr/0283-the-compiler-supplies-mochi-gpu.md)) before another pass writes them
out, so the text has `a + b`, `q.xz` and `mix(a, b, t)`.

- A call makes one GLSL function for each set of function arguments and types.
- A local function that reads local names has no place at the top level. Its body goes to
  the place of the call.
- A `switch`, a `loop`, a `let?`, and a ternary with a `let` or with structs become
  statements that write one variable.
- A `loop` that counts up to a constant is a `for` with an `int`, which the GPU compiler can
  unroll. Each other loop is `while (true)`
  ([ADR 0289](adr/0289-a-loop-with-a-constant-end-is-a-for-in-glsl.md)).
- `Option<T>` is a struct with the fields `some` and `value`.
- A vertex shader writes `position` to `gl_Position` and each other field to an `out`
  ([ADR 0291](adr/0291-a-vertex-shader-is-a-function-to-a-record.md)).
- `Array.get(i, u.uRings)` is the only function of `Array`. It gives `None` outside the
  array, as on the CPU.
- A top-level value is a `const`. If it needs statements, it is a function. A function
  or a record of functions cannot have such a value beside it.
- The host sets the uniforms and the varyings by name. So each of them keeps its name, also
  a field of a struct, and all else in the shader gets another one.

`glsl.spec.mochi` has the text of small shaders and one test for each error.
`test/glsl.spec.ts` prints the paper lantern of Flappy Mochi. `test/glsl-compiler.spec.ts`
compiles and links the shaders of the game in an installed Chrome. No test looks at the pixels,
so draw a shader before and after you change an expected text.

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
the formatter (ADR 0112), which DX also uses.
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
  `tsc --strict` errors. It does the same for `packages/web`, which is made of externs. The
  north-star number is **0**; a ratchet fails the build if it regresses above 0.

`qa:full` runs these invariants alongside `seed:check`. The duplicate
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
