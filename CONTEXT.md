# CONTEXT.md — the mochi domain model

The shared vocabulary for designing and discussing the compiler. When a term here has
a precise meaning, use it precisely. Core authoring lives in `packages/compiler/src/**/*.mochi`;
TypeScript files contain host façades and compatibility DTOs, not a
second compiler (ADR 0131). The committed generated seed compiles its successor;
core changes do not require a TypeScript port.

Companion to `AGENTS.md` (how to work) and `docs/` (the language, compiler, and tooling).
This file is the
ubiquitous language the planning/design skills (`domain-modeling`, `grill-with-docs`,
`improve-codebase-architecture`) build on.

## The pipeline (terms)

```
string ─lex→ Located[] ─parse→ Program ─check→ Program ─typecheck→ Program ─codegen→ string
```

- **lex** — text to tokens. **parse** — tokens to AST. **check** — semantic validation
  (names, exhaustiveness), AST unchanged. **typecheck** — Algorithm W inference over the
  AST. **codegen** — AST to JavaScript or TypeScript text. The WebAssembly and GLSL backends
  also start from the typed `Program`.
- `check` passes the same `Program` through. `typecheck` adds **marks** where a node
  needs them: the decisions that only inference can make, such as which type a `let?` is for
  ([ADR 0204](docs/adr/0204-inference-returns-marked-ast.md)). It changes no input.

## Lexing

- **Token** (`Tok`) — `{ t, ... }` where `t` names the kind (`let`, `type`, `extern`,
  `switch`, `import`, `export`, `eq`, `arrow`, `tarrow`, `pipe`, `bar`, `lparen`,
  `at`, `hash`, `dot`, `colon`, `comma`, `num`, `bool`, `str`, `id`, `eof`, …).
  Digraphs: `|>` → `pipe`, `=>` → `arrow`, `->` → `tarrow`. Sigil punct: `@` → `at`,
  `#` → `hash`.
- **Located** — a token plus its `Span`.
- **Doc comment** — a `///` line. The lexer joins the lines and attaches them to
  the next token. Plain `//` is a throwaway comment.

## Span

- **Span** — `{ start, end }`, **half-open byte offsets** into the source.
- **LineCol** — `{ line, col }`, 1-based, via `lineCol(src, offset)`.
- **Location** — `{ path, span }` — a span anchored to a source file (absolute path).
  Used by diagnostic labels, suggestions, and symbol-index hits so cross-module
  “defined here” / go-to-definition share one shape. Same-file sites still carry
  `path` (the file under check). LSP adapters map `path` → `file:` URI.
- Every `Located`, every AST node, and every inferred `TypeAt` carries a `Span`. This
  is what makes hover, inlay hints, and diagnostics possible.

## AST (`packages/compiler/src/ast/ast.mochi`; host DTOs in `packages/compiler/src/ast/`)

The lowercase `kind` shapes below describe host DTOs. The self-hosted graph
uses tagged unions (`ENum`, `SLet`, `TyVar`, etc.); façades adapt them at the boundary.

- **Expr** kinds: `num`, `unit`, `bool`, `str`, `interp`, `ref`, `call`, `lambda`,
  `letin`, `letbind`, `pipe`, `do`, `ternary`, `match`, `record`, `field`, `tuple`,
  `arr`, `list`, `set`, `map`, `loop`, `recur`.
- **Stmt** kinds: `let`, `type`, `extern`, `import`, `expr` (top-level unit
  expression — ADR 0087), `error`. A `type` stmt is **either** a variant
  (`ctors` non-empty) **or** a transparent record alias (`alias` present, `ctors: []`) —
  never both. An `import` is either named (`names`, `alias: null`) or a namespace import
  (`import * as Alias`, `alias` set, `names: []` — ADR 0002).
- **Pattern** kinds: `pwild` (`_`), `punit`, `pbind` (names the scrutinee), `pas`
  (`pat as name`), `plit`, `pbool`, `pstr`, `ptuple`, `por` (alternatives), `precord`,
  `pctor` (optional `ns` for `Alias.Ctor` after a namespace import), `parr`, `plist`. `ArrPat`/`ListPat` carry `elems: Pattern[]` and `rest: Pattern | null`.
- **LamParam** kinds: `name`, `precord` (record-destructuring), `ptuple`
  (tuple-destructuring), `labeled` (`~name`, ADR 0098).
- **Ctor** — `{ name, fields: CtorField[] }`. **CtorField** — `{ name: string | null, type }`.
  Labelled field → the label is the runtime key; unlabelled → positional `_0`, `_1`, ….
- **TypeExpr** kinds: `tname`, `tarrow`, `tapp`, `ttuple`, `tlist`, `tqual`
  (`Alias.Type`), `tlit`, `tunion`, `tfields` (a record type).
- **Constructor name** — `/^[A-Z]/` — an identifier is a constructor iff it is capitalized.

## Collection sigils

| Surface | Token(s) | AST kind | Type |
|---|---|---|---|
| `[1, 2, 3]` | `lbracket`/`rbracket` | `arr` | eager `Array<a>` |
| `@{1, 2, 3}` | `at` + `lbrace` | `list` | lazy `List<a>` (pull-sequence) |
| `#{1, 2}` | `hash` + `lbrace` (no `:`) | `set` | native `Set<a>` (dedupes) |
| `#{"a": 1}` | `hash` + `lbrace` (`k: v`) | `map` | native `Map<k, v>` |
| `{x: 1, y: 2}` | `lbrace` (no sigil) | `record` | open/closed row |

Empty `#{}` is Map. Array / List / Set literals share expression spreads (`[a, ...xs]`,
`@{a, ...xs}`, `#{a, ...s}` — ADR 0001). `List` is lazy — its patterns lower to a
buffered pull, not to `@onrails/pattern`.

## Types & schemes (`packages/compiler/src/infer/types.mochi`, `packages/compiler/src/infer/schemes.mochi`)

- **Type** — `var | con | arrow | record | lit | union`. Constructors `tVar`, `tCon`, `tArrow`,
  `tRecord`, `tLit`, `tUnion`. A string literal starts as a variable that knows its strings (`strVar`), and
  becomes `string` or a union that has them (ADR 0304).
- **Row** — `empty | rvar | extend` (`extend` carries `optional: bool`, ADR 0098).
  Constructors `rEmpty`, `rVar`, `rExtend` (optionality defaults to required). Records
  are rows; **row polymorphism** is real (open tails), not faked subtyping.
- **Scheme** — a generalized (∀-quantified) type: host `{ vars, rvars, type }`,
  core `{ vars, rvars, ty }` in `packages/compiler/src/infer/schemes.mochi`. **Env** —
  `Map<string, Scheme>`; `mono`, `generalize`, and `instantiate` manage schemes.
  A **place** is a `let` made by a call whose type a host can write to: its variables are
  not quantified (ADR 0303).
- **Fresh supply** — `St.next` in the core; fresh-variable allocation threads
  immutable inference state alongside the new type.
- **Aliases** — host `AliasDef` / core `AliasInfo`. `foldAliases(t, aliases)` folds a
  matching closed record back to its alias name **for display only** (ADR 0092).
- **Numeric:** one runtime type, `number`. `int`/`float` are transparent aliases today —
  same checking, erase to `number` — with the names reserved for a future split.

## Unification (`packages/compiler/src/infer/types.mochi`)

- **St** — immutable threaded core state containing type/row substitutions,
  the fresh-variable supply, and recorded types. `mkSt` initializes it.
- **Unification error** — a narrow error value, enriched with a source span
  when lifted at the inference seam; façades adapt tagged diagnostics to host DTOs.
- `resolve`/`resolveRow` (follow substitutions), `zonk`/`zonkRow` (fully apply them),
  the `occurs` family (occurs-check), `bindVar`/`bindRowVar`, and `rewriteRow` — which
  brings a label to a row's head, extending an open `rvar` tail with a fresh field +
  fresh tail. That is the mechanism behind row polymorphism.
- **`fits`** — directional record check (ADR 0098): a value may omit optional
  expected fields; a required field satisfies an optional one, not the reverse.
  Used at annotations, and at application when the domain record has optional
  fields. `unify` itself stays invariant.
- **Labeled parameter** — a `~name` lambda parameter (ADR 0098 §2). A *trailing*
  labeled group is folded into ONE record parameter, so labels are sugar over
  optional fields rather than a second calling convention: a label with a default
  or written `~x?` is an optional row field, `f(~k=v)` is parsed straight into
  `f({ k: v })` (`origin: "labeled"`), and `f()` applies `{}` when every label is
  omittable. Defaults are filled in the **callee**. The self-hosted inference,
  codegen and formatter passes own their labeled-parameter lowering.

## Diagnostics & editor DX

Editor features (hover, go-to-definition, find-refs, rename, helpful checker
errors) share one compiler-side model — the LSP stays a thin adapter (ADR 0003).

- **Diagnostic** — one structured error value. Kind remains `lex | parse | check |
  type`. Carries a **primary** span, optional **labels** (secondary spans, e.g.
  "defined here"), optional **help**, and optional **suggestions**. The
  lexer stops at its first error. The parser recovers and reports several
  (ADR 0045); check/infer return `Diagnostic[]` (ADR 0004): check collects all
  independent findings; infer collect-and-bails per top-level/SCC member (first-error
  inside one expression). CLI and LSP only *render* what passes emit. _Avoid_:
  `AlangError` (retired name).
- **PublishDiagnostic** — the LSP-shaped DTO `{ range, message, … }` that
  `diagnostics.ts` builds from a `Diagnostic` for the editor. Not the compiler
  error type.
- **Label** — `{ location, message }` on a `Diagnostic` — a related site (e.g.
  "defined here"), not a separate diagnostic. _Avoid_: relatedInformation (LSP wire
  name only).
- **Help** — a short guidance string on a `Diagnostic` (rustc/gleam `help:`).
- **Suggestion** — a machine-applicable fix on a `Diagnostic` (`location` +
  replacement text). Rendered in CLI/LSP and exposed as a **code action**; shares
  the edit path with rename. Distinct from Help: Help explains, Suggestion edits.
- **Binding** — a name in scope identified by its **def span** (not the string), so
  shadowing stays precise for nav and for error labels.
- **Symbol index** — lexical def/use map over a `Program` (+ import origins + prelude
  virtual defs + same-file record **field** names). Powers go-to-definition, find-refs,
  rename, document highlight, and "defined here" / did-you-mean labels. Built without
  typechecking so it still works when inference fails. Builtin names resolve to
  `mochi:/prelude.mochi` (a virtual buffer); they are not renameable. Field nav is a
  same-file name heuristic (row polymorphism) — F12 prefers a type-alias field when
  present; rename of fields is refused.
- **Go-to-type** — from a typed expression, jump to the nominal type’s def (variant /
  record alias / prelude) using the infer table + type-space / export-origin lookup.
  Absent when inference failed or the type is structural/primitive.

## Effects — a convention, not a feature

mochi's type system does **not** track effects. There is no effect row and no checker
rule that forces effectful work into `Task`. The discipline is: effectful `extern`s
*should* return `Task<A, E>`, and effects stay at the FFI boundary. That is unenforceable
mechanically (the compiler can't inspect a JS export's body) and deliberate
([ADR 0005](docs/adr/0005-prelude-task.md), [ADR 0006](docs/adr/0006-task-result-async.md)).

- **Task** — opaque applied constructor for a lazy async computation with an
  error channel (`() => Promise<Result<a, e>>` at runtime, ADR 0006). Prelude
  namespace `Task.of` / `Task.fail` / `Task.map` / `Task.mapErr` / `Task.andThen`
  / `Task.recover` / `Task.fromResult` / `Task.match` / `Task.delay` / `Task.run` /
  `Task.runWith`.
  Not a tagged variant; not switchable. Only `Task.run` and `Task.runWith`
  start it, and each yields a host **Promise** of the `Result` (also an open applied ctor at the
  type level). The promise can stay pending: an aborted `Task.delay` never settles, so do not
  await a task after you abort its signal
  ([ADR 0155](docs/adr/0155-task-cooperative-cancellation.md)). Unlike `ResultAsync.resolve()`, `run` is not memoized — it
  re-fires the effect every call (IO-action model, not the Promise model).
  Domain IO remains `extern`; sequencing uses `Task.*`. Surface bind: `let!`
  (mirrors Result’s `let?`); infix bind deferred.

## Language plugins ([ADR 0011](docs/adr/0011-language-plugins.md))

- **Core (surface)** — HM + rows + variants + `Expr.call`; no kit-specific or
  JSX-specific knowledge lives in the core parser, inference, formatter, and declaration modules
  (ADR 0011).
- **`CompilerPlugin`** — the shipped cross-pass registration seam
  (typed in `packages/compiler/src/extensions/plugin.mochi`, run by `extensions.mochi`,
  host `extensions/options.ts`): Result/token-cursor
  parse hooks, inference, formatting, binding-type, and completion hooks consumed
  by compile, module graphs, DX, Vite, and LSP. Parse hooks extend atom syntax
  after core prefix tokens; errors are values, with no `ParseAbort`. Typed TS and
  declaration emit share binding-type hooks. The unused `LanguagePlugin` /
  `HostExtension` host protocol was retired by
  [ADR 0132](docs/adr/0132-simplify-seed-host-seams.md).
- **Builtin plugin** — ships in the compiler itself and is registered by
  default on every standard compile path (`DEFAULT_PLUGINS`). `jsxPlugin`
  (`packages/compiler/src/extensions/plugins/jsx.mochi`) is the first and owns all of JSX: parsing `<tag/>` →
  `h(tag, props, children)`, JSX inference, the formatter's `<tag>` re-fold, and
  `VNode` component dts. The lexer stays generic — `<` is a plain `lt` token.
- **Vendor plugin** — a library-owned adapter a project opts into, not part of
  the compiler (`@mochi-lang/plugin-styled-cva`, `@mochi-lang/plugin-re-reduced`). Thin
  **sugar** only: derive what a typed `extern` cannot name (e.g. CVA variant
  keys → core literal unions). Not a per-kit reverse typechecker
  ([ADR 0012](docs/adr/0012-host-interop-end-state.md)).
- **Project plugin list** — the one place a project registers its plugins,
  consumed by Vite/dts/LSP instead of hand-duplicated arrays
  (`apps/docs/mochi.plugins.ts`).
- **Sugar provenance** — an optional `origin` field on a desugared AST node
  (e.g. a JSX-sourced call), written once at parse time. Replaces heuristic
  detection (`JSX_ORIGIN` WeakSet, `fn.name === "h"`) with a structural fact.
- **Boundary:** core is plugin-free; JSX is a *builtin* plugin, not core —
  **opt-out rule:** an empty plugin list disables JSX parsing (parse
  diagnostic on `<…>`), the `.ts`/`.tsx` equivalent for non-UI compiles.

## Extern / FFI ([ADR 0012](docs/adr/0012-host-interop-end-state.md))

- Surface: `extern name<T, U> : type = "module" "export"`; the angle binder is
  optional, and makes uppercase signature variables generic rather than nominal types.
- **Preference order (ReScript-informed):** (1) typed `extern` when HM can be
  honest; (2) core literal/union formers so prop types are real in infer;
  (3) thin sugar plugins that *assign* those formers; (4) heavy host generics
  only in outbound `.d.mochi.ts` (`import("pkg").Type<…>`). Opaque `: a`
  only when a precise arrow would lie (e.g. dual-arity `tw.div`).
- Lowers to `import { <export> as <name> } from "<module>";` (bare `import { name }` if
  they match), plus `export { name };` if the extern is exported.
- Arity ≥ 2 signatures are wrapped with `_curry(n, …)` at the import binding so host
  functions written as flat `(a, b) => …` also take a partial call `f(a)`. In JS
  output, most complete calls `f(a, b)` go to the host with no wrapper; TS output keeps it
  (ADR 0294). Prefer flat hosts; nested-curried hosts break under the wrap.
- **Not primary:** inbound “read host `.d.ts` into HM” (ReScript genType is
  outbound-only). Plugins that print declarations from the AST are **bridges**.

## Module graph (`packages/compiler/src/module/module.mochi`; host `module/host.ts` façade)

- **ModuleOutput** — `{ path, js }`. Core **Loaded** — `{ path, src, stmts }`.
  Host **ReadFile** — `(path) => Promise<string>`.
- `loadGraph` does DFS with cycle detection (`import cycle through '…'`); `compileGraph`
  compiles each module against its dependencies' already-built `Env`/registry; a missing
  export errors `'<mod>' has no export '<name>'`, and all of them are reported.
- **Published** — what a typed module gives its importers: schemes, variant types,
  constructor keys and type names. **Typed** — a module after inference; each output
  (JS, TS, `.d.ts`, wasm, editor types) is a step over it (ADR 0247).
- The driver returns `ResultAsync`, never `Promise<Result>` — one railway across the seam.

## Currying

- The prelude is **data-last** so operations compose under `|>`.
- Surface types stay curried (`a -> b -> c`), but codegen emits **flat** JS functions.
  `_curry(n, f)` wraps one that needs it, such as an export or a function with a partial
  call, a use as a value or labels. ADR 0300 has the rule for local functions, and its
  exception in TS output. `collapseLambda` flattens curried lambda chains at
  arity ≥ 2.

## Invariants (always true)

- No pass mutates the AST. `check` returns the same `Program`, and `typecheck` a marked one.
- `codegen` is pure and cannot fail (returns `string`, not `Result`). The WebAssembly and GLSL
  backends can: a construct that they do not have is a `Diagnostic`.
- Every stage except `codegen` and `format` returns a `Result` whose error is one or more
  `Diagnostic` values.
- `format` runs lex + parse only — it never type-checks.
- A `switch` is checked for exhaustiveness (including over imported variants) before codegen.
- Generated `switch` normally uses ternaries (`_tag` discriminant); typed output
  may use `@onrails/pattern` for nested generic arms (ADR 0113). Lazy-`List` matches
  lower to a self-contained pull IIFE instead. Simple exhaustive builtin Result
  and Option matches use flat runtime dispatch (ADR 0146).
  Eligible function-tail constructor matches emit native switches with direct
  returns (ADR 0147, 0259); any other match at a function tail is one `if` for each
  arm (ADR 0285), and expression contexts retain the existing lowering.
