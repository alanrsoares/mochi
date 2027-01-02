# Architectural Decision Records

Each ADR records one decision: the context, what was chosen, the consequences, and the
alternatives rejected — with a source (commit + file/section) so the reasoning is
traceable.

Keep them short (a screen or less). Status is one of **Proposed**, **Accepted**,
**Superseded by NNNN**. Don't rewrite history — supersede.

## Numbering rule

- ADRs are numbered **`ADR-00NN`**, monotonically increasing from `0000`, assigned once
  and **never reused or renumbered** — even a rejected/superseded ADR keeps its number.
- Always cite the prefixed form (`ADR-0025`), never a bare number, in source comments, docs,
  or commit messages.
- A citation to a decision that hasn't been written up yet is a bug: write the retro record,
  and keep the number that the citation already uses.

## Adding an ADR

1. Pick the next unused number after the current highest ADR below.
2. Copy the template, fill in Context / Decision / Consequences / Alternatives rejected,
   and a real **Source** (commit hash and/or file/section) so a reader can verify the
   claim against code.
3. Add a row to the index table below, in number order.
4. If the ADR is written after the fact (the decision already shipped, just undocumented
   until now), add a line: `Recorded retroactively (<date>) — implemented in <files>.`

## Template

```markdown
# NNNN — Title

- **Status:** Accepted
- **Source:** <commit hash>, <file/section>

## Context
Why a decision was needed.

## Decision
What we chose.

## Consequences
What follows — good and bad.

## Alternatives rejected
What else was on the table and why not.
```

## Index

| ADR | Title | Status |
|---|---|---|
| [0000](0000-operator-sections.md) | Operator sections | Accepted |
| [0001](0001-array-spread.md) | Sequence expression spread (Array / List / Set) | Accepted |
| [0002](0002-namespace-imports.md) | Namespace imports (`import * as`) | Accepted |
| [0003](0003-rich-diagnostics.md) | Rich diagnostics in the compiler | Accepted |
| [0004](0004-multi-error-diagnostics.md) | Multi-error diagnostics (check + infer) | Accepted |
| [0005](0005-prelude-task.md) | Prelude `Task` (lazy async values) | Accepted |
| [0006](0006-task-result-async.md) | `Task` gets an error channel (`Task a e`, `ResultAsync`-aligned) | Accepted |
| [0007](0007-jsx-desugar.md) | Universal JSX/TSX syntax desugaring (`<tag />` to `h(tag, props, children)`) | Accepted |
| [0008](0008-vite-mochi-docs-app.md) | Vite Plugin & GitHub Pages Documentation Architecture | Proposed |
| [0009](0009-styled-cva-host-interop.md) | Host styled-cva interop (`$`-labels + default `extern`) | Accepted |
| [0010](0010-host-type-interop.md) | Host type interop (Mochi → TS/TSX) | Accepted |
| [0011](0011-language-plugins.md) | Language plugins (`HostExtension` → `LanguagePlugin`; JSX as builtin plugin) | Accepted |
| [0012](0012-host-interop-end-state.md) | Host interop end state (typed seam + thin sugar; ReScript-informed) | Accepted |
| [0013](0013-lsp-completion.md) | LSP completion provider (compiler-first + plugin member hook) | Accepted |
| [0014](0014-nullary-unit.md) | Nullary functions via internal `unit` | Accepted |
| [0015](0015-preact-host-adapter.md) | Preact/React host adapter (typed hooks module) | Accepted |
| [0016](0016-ternary-expression.md) | Ternary as a boolean conditional expression | Accepted |
| [0017](0017-letbind-monadic.md) | `let? param = value in body`: monadic bind on Result/Task | Superseded by 0079 |
| [0020](0020-reserved-word-binding-check.md) | Reject JS-reserved-word binding names (no mangling) | Accepted |
| [0021](0021-record-update-spread.md) | Record update via leading spread | Accepted |
| [0022](0022-or-patterns.md) | Or-patterns (`p1 \| p2 => body`) with shared bindings | Accepted |
| [0023](0023-string-interpolation.md) | String interpolation (`"…${expr}…"`) | Accepted |
| [0025](0025-doc-ir-layout-engine.md) | Wadler/Prettier-style `Doc` IR and layout engine | Accepted |
| [0026](0026-codegen-ts-strict-clean-backend.md) | `codegen-ts.ts`: strict-`tsc`-clean typed TS backend | Accepted |
| [0028](0028-lsp-hover-namespace-cleanup.md) | Drop inlay hints; hover-only type surface, namespace cleanup | Accepted |
| [0031](0031-bootstrap-freeinscheme-parity.md) | `freeInScheme` parity between `src/` and `bootstrap/` | Accepted |
| [0032](0032-pipe-flattening-typed-arrow-inference.md) | Flatten `\|>` pipelines before typed-arrow inference | Accepted |
| [0034](0034-open-row-record-generic-param.md) | Open-row record params emit as a scoped `<R>` generic | Accepted |
| [0035](0035-empty-collection-seed-typing.md) | Type empty collection literals from their inferred element type | Accepted |
| [0036](0036-tuple-literal-helper.md) | Emit tuple literals via a `_tuple(a, b)` runtime helper | Accepted |
| [0037](0037-curried-function-partial-application-overloads.md) | Partial-application overloads for concrete curried functions | Superseded in part by 0093 |
| [0038](0038-eager-array-match-catchall.md) | Eager-array match with no catch-all: emit an exhaustive-check helper | Accepted |
| [0039](0039-nullary-ctor-empty-seed-annotation.md) | Annotate nullary-constructor refs like empty-collection seeds | Accepted |
| [0040](0040-generalize-resolves-through-subst.md) | `generalize` resolves mono-scheme bindings through the substitution | Accepted |
| [0041](0041-generalize-stops-at-scheme-bound-vars.md) | `generalize`'s free-variable walk stops at a scheme's own bound vars | Accepted |
| [0042](0042-enclosing-letters-scope.md) | Scope a binding's generic "letters" (type-param names) to its subtree | Accepted |
| [0043](0043-applied-ctor-phantom-param-widening.md) | Applied-constructor phantom type param widens to `unknown` | Accepted |
| [0044](0044-let-binding-type-annotations.md) | `let x : T = v` binding type annotations (a language feature) | Accepted |
| [0045](0045-parser-error-recovery.md) | Parser error recovery: sync points, error nodes, no-cascade | Accepted |
| [0046](0046-qualified-type-names.md) | Qualified type names in type position (`Alias.T`), one `tqual` variant | Accepted |
| [0047](0047-dollar-identifiers.md) | `$` is an identifier character | Accepted |
| [0048](0048-core-dx-package-boundary.md) | Core vs DX package boundary (bootstrap = core) | Accepted |
| [0049](0049-plugin-name-shadowing.md) | Builtin plugin replacement via name shadowing | Accepted |
| [0050](0050-plugin-claims-table-dispatch.md) | Plugin claims as declarations, table dispatch, and clash rejection | Superseded by 0128 |
| [0051](0051-rank2-builder-call-sites.md) | Rank-2 builder DSLs: type the call sites, never the builder | Accepted |
| [0052](0052-js-bundles-via-host-not-compiler.md) | JS bundles via host bundler; compiler ships clean ESM | Accepted |
| [0053](0053-path-to-wasm3.md) | Path to Wasm 3.0 (WasmGC third backend; no Rust rewrite) | Accepted |
| [0054](0054-unit-value-and-ignore.md) | `unit` as an ordinary type: `()` value, `()` pattern, `ignore` | Accepted |
| [0055](0055-component-prop-contracts.md) | Component prop contracts: named types as the JSX seam | Accepted |
| [0056](0056-language-loops.md) | Loops in the surface language: `loop`/`recur` | Accepted |
| [0057](0057-styled-cva-class-string-reflow.md) | styled-cva class-string reflow in the formatter | Accepted |
| [0058](0058-runtime-components.md) | Runtime components: owned resources + declared capabilities | Accepted |
| [0059](0059-js-extern-conventions.md) | JS extern calling conventions | Accepted |
| [0060](0060-module-externs-and-opaque-types.md) | Module extern constructors and opaque foreign types | Accepted |
| [0061](0061-web-standard-library.md) | Web standard-library bindings | Accepted |
| [0062](0062-extern-generic-binders.md) | Explicit generic binders on externs | Accepted |
| [0063](0063-bun-standard-library.md) | Bun standard-library bindings | Accepted |
| [0064](0064-curried-extern-hosts.md) | Host call shape is a calling convention, not type syntax | Accepted |
| [0065](0065-canonical-flat-calls.md) | `fmt` canonicalizes `f(a)(b)` to `f(a, b)` where arity is known statically | Accepted |
| [0066](0066-pattern-matrix-exhaustiveness.md) | Exhaustiveness as a pattern matrix, not a constructor name set | Accepted |
| [0067](0067-local-recursion.md) | Local recursion: a `let … in` whose RHS is a lambda scopes its own name | Accepted |
| [0068](0068-parse-only-syntax-batch.md) | Param annotations, as-patterns, record field shorthand (parse-only) | Accepted |
| [0069](0069-fast-pipe.md) | Fast pipe inserts into a call's first argument | Accepted |
| [0070](0070-lsp-unused-locals.md) | Unused local bindings are LSP warnings | Extended by 0094 |
| [0071](0071-do-notation.md) | `do` is the canonical sequencing expression | Accepted |
| [0072](0072-use-open-directive.md) | Open-world mode uses a header directive | Accepted |
| [0073](0073-fast-pipe-precedence.md) | Fast pipe is method-call tight (above every infix) | Accepted |
| [0074](0074-task-fan-out.md) | `Task.all` / `race` / `traverse` — fail-fast, no cancellation | Accepted |
| [0075](0075-runtime-source-of-truth.md) | The runtime is TS source; the JS def table is generated from it | Accepted |
| [0076](0076-open-mode-locally-bound-names.md) | Open mode does not trust a name the file itself binds | Accepted |
| [0077](0077-mochi-keywords-as-labels.md) | mochi keywords are legal as record/attribute labels | Accepted |
| [0078](0078-mochi-first-self-hosted-core.md) | Mochi-first authoring for the self-hosted core | Accepted |
| [0079](0079-generic-let-question-bind.md) | `let?` dispatches between `Option` and `Result` | Accepted |
| [0080](0080-collection-literals.md) | Collection literals, `Set.empty`, and the prelude namespace rule | Accepted |
| [0081](0081-string-literal-unions.md) | String literal types and finite unions as surface TypeExpr | Accepted |
| [0082](0082-scoped-ctor-imports.md) | Named/namespace imports scope the constructor registry | Accepted |
| [0083](0083-lambda-paren-rule.md) | Keep the lambda paren rule; name it on tuple/arity mismatch | Accepted |
| [0084](0084-structural-eq.md) | `eq`/`show`/`compare` stay structural; `-By` is the override | Accepted |
| [0085](0085-int-float-aliases.md) | `int`/`float` are documentation aliases of `number` | Accepted |
| [0086](0086-bun-test-bindings.md) | bun:test bindings for Mochi specs | Accepted |
| [0087](0087-expr-statements.md) | Top-level expression statements are unit | Accepted |
| [0088](0088-table-and-pbt.md) | Table tests (`testEach`) and PBT (`check`) | Accepted |
| [0089](0089-task-tests.md) | Async Task tests, `checkTask`, timeouts | Accepted |
| [0090](0090-bootstrap-chain.md) | Mochi-emitted TypeScript for stage 1 | Accepted |
| [0091](0091-eta-partial-format.md) | `fmt` eta-contracts `x => f(a, x)` to `f(a)` when that is a clean refactor | Withdrawn 2026-12-27: `fmt` keeps the lambda |
| [0092](0092-record-alias-index.md) | the TS backend re-attaches record alias names at the print boundary | Accepted |
| [0093](0093-curry-type-not-overloads.md) | a concrete curried binding types as `_Curry<[params], R>`, not an overload set | Accepted |
| [0094](0094-lsp-unused-top-level.md) | the LSP warns on unexported top-level bindings with no use | Accepted |
| [0095](0095-module-context-cache.md) | `moduleContext` takes a caller-owned per-module memo | Accepted |
| [0096](0096-jsx-intrinsic-element-prop-types.md) | Intrinsic JSX element prop types, validation, and DX | Accepted |
| [0097](0097-jsx-schema-single-source.md) | One source of truth for the intrinsic JSX schema | Accepted |
| [0098](0098-optional-record-fields-and-labeled-props.md) | Optional record fields and labeled props | Accepted |
| [0099](0099-retain-docstrings-in-emitted-js-ts.md) | Retain docstrings in emitted JS, TS, and .d.ts | Accepted |
| [0100](0100-readable-ts-and-tsx-emit.md) | Readable TypeScript and TSX emission | Accepted |
| [0101](0101-bootstrap-query-boundary.md) | Bootstrap typed-query boundary | Accepted |
| [0102](0102-lambda-param-name-spans.md) | Lambda parameter name spans | Accepted |
| [0103](0103-binding-identity-is-the-declaration-span.md) | Binding identity is the declaration span | Accepted |
| [0104](0104-self-hosted-core-takes-the-compile-options.md) | The self-hosted core takes the compile options | Accepted |
| [0105](0105-bootstrap-conformance-oracle.md) | Bootstrap conformance corpus replaces the TS core oracle | Accepted |
| [0106](0106-pin-record-alias-vars.md) | Pin scheme variables that one record alias explains | Accepted |
| [0107](0107-prefer-printable-record-alias.md) | Prefer a printable alias when the winning name is ambiguous | Accepted |
| [0108](0108-bun-mochi-loader.md) | The Bun `.mochi` loader ships in `@mochi-lang/bun` | Accepted |
| [0109](0109-bootstrap-ast-is-the-public-ast.md) | The bootstrap AST is the public AST | Accepted |
| [0110](0110-plugin-manifest-bootstrap-first.md) | Plugin manifests list self-hosted-core plugins first | Accepted |
| [0111](0111-bootstrap-graph-per-module-slices.md) | Bootstrap graph caches hold one slice per module | Accepted |
| [0112](0112-bootstrap-format-doc-hook.md) | Bootstrap plugins may lay a node out themselves | Accepted |
| [0113](0113-switch-lowers-to-ternaries.md) | `switch` lowers to a ternary chain | Accepted |
| [0114](0114-bootstrap-formatter-ships.md) | The self-hosted formatter ships; the TypeScript one is retired | Accepted |
| [0115](0115-curry-fast-paths-and-exact-comparisons.md) | `_curry` fast paths, and exact comparisons as operators | Accepted |
| [0116](0116-compose-lexes-as-two-gt.md) | `>>` lexes as two `>`; nested type arguments close without a space | Accepted |
| [0117](0117-generalize-over-scope-names.md) | Generalize against the names that can be open, not the whole env | Accepted |
| [0118](0118-bootstrap-symbol-index.md) | Full symbol index in bootstrap | Accepted |
| [0119](0119-bootstrap-binder-records.md) | Binder records in bootstrap infer | Accepted |
| [0120](0120-bootstrap-completion.md) | Completion on the bootstrap core | Accepted |
| [0121](0121-bootstrap-complete-members.md) | Plugin member completion on the bootstrap core | Accepted |
| [0122](0122-bootstrap-hover.md) | Hover on the bootstrap core | Accepted |
| [0123](0123-manifest-drops-dx-plugins.md) | Plugin manifests drop `dxPlugins` | Accepted |
| [0124](0124-plugin-seam-types-off-core.md) | Plugin-seam types live outside the TypeScript core | Accepted |
| [0125](0125-bootstrap-compile-targets.md) | Every emit target from one bootstrap inference | Accepted |
| [0126](0126-barrel-typed-emit-on-bootstrap.md) | The barrel's typed emit runs on bootstrap | Accepted |
| [0127](0127-barrel-takes-bootstrap-plugins.md) | The barrel takes bootstrap plugins, and exports only compile and emit | Accepted |
| [0128](0128-bootstrap-plugin-shadowing.md) | Bootstrap plugins shadow builtins by name; claims and clash checks retire | Accepted |
| [0129](0129-seed-parity-diagnostics-and-dts-aliases.md) | Seed parity: per-let type errors, graph diagnostic kinds, `.d.ts` alias folding | Accepted |
| [0130](0130-retire-core-specs-and-exports.md) | Retire TypeScript-core specs and public subpaths | Accepted |
| [0131](0131-delete-hand-authored-typescript-core.md) | Delete the hand-authored TypeScript compiler core | Accepted |
| [0132](0132-simplify-seed-host-seams.md) | Simplify the seed's host seams | Accepted |
| [0133](0133-preserve-singleton-literal-unions.md) | Preserve singleton literal unions | Accepted |
| [0134](0134-scalar-direct-recur.md) | Scalar temporaries for direct recur | Accepted |
| [0135](0135-structural-pattern-codegen.md) | Structural pattern compilation behind a small interface | Accepted |
| [0136](0136-playground-task-preview.md) | Run Task-valued playground previews | Accepted |
| [0137](0137-playground-result-workspace.md) | Organize the playground around results | Accepted |
| [0138](0138-equality-safety-constraints.md) | Static safety for structural equality and ordering | Accepted |
| [0139](0139-fuse-optional-field-matches.md) | Fuse immediate optional-field matches | Accepted |
| [0140](0140-scalar-tail-switch-recur.md) | Scalar recur for shallow tail switches | Accepted |
| [0141](0141-primitive-dedupe-by.md) | Cache primitive projection keys in Array.dedupeBy | Accepted |
| [0142](0142-runtime-benchmark-comparisons.md) | Separate optimization snapshots from JS comparisons | Superseded in part by 0250 |
| [0143](0143-compiler-module-layout.md) | Colocate compiler modules and retire migration names | Accepted |
| [0144](0144-host-types-in-declarations.md) | Preserve host types in declaration output | Accepted |
| [0145](0145-structural-ordering.md) | Structural ordering for records and variants | Accepted |
| [0146](0146-builtin-match-dispatch.md) | Flat dispatch for builtin Result and Option matches | Accepted |
| [0147](0147-function-tail-match-statements.md) | Flat switches for function-tail constructor matches | Accepted |
| [0148](0148-format-emitted-output-at-host-boundaries.md) | Format emitted output at host boundaries | Accepted |
| [0149](0149-saturated-direct-calls.md) | Saturated calls go direct to a raw twin | Accepted |
| [0150](0150-dict-string-keyed-dictionary.md) | `Dict<a>`: uniform string-keyed dictionary | Accepted |
| [0151](0151-json-ast-package.md) | `@mochi-lang/json`: first-class `Json` AST | Accepted |
| [0152](0152-structural-map-set-keys.md) | Structural keys for `Map` and `Set` | Accepted |
| [0153](0153-pipe-placeholder.md) | Pipe placeholder `_` | Accepted |
| [0154](0154-record-type-spread.md) | Record type spread | Accepted |
| [0155](0155-task-cooperative-cancellation.md) | Cooperative `Task` cancellation via `AbortSignal` | Accepted |
| [0156](0156-variant-discriminants.md) | Custom variant discriminants (`@tag` / `@as`) | Accepted |
| [0157](0157-variadic-extern.md) | `variadic`, `get_index` and `set_index` extern conventions | Accepted |
| [0158](0158-hash-structural-dedupe-by-keys.md) | Hash structural keys in Array.dedupeBy | Accepted |
| [0159](0159-persistent-map-set.md) | Persistent `Map`/`Set` for large collections | Accepted |
| [0160](0160-directive-prologue.md) | Directive prologue passes host directives through | Accepted |
| [0161](0161-short-circuit-and-operator-resolution.md) | `&&` / `\|\|` short-circuit; operators resolve to the prelude | Accepted |
| [0162](0162-wasmgc-stage-1-design.md) | WasmGC Stage 1 design, from the Stage 0 findings | Accepted |
| [0163](0163-minimum-wasm-emit-slice.md) | Minimum wasm emit slice ahead of the Stage 1 gate | Accepted |
| [0164](0164-ts-emit-casts-for-generic-calls-and-guards.md) | TS emit casts generic calls and guard bases it can name | Accepted |
| [0165](0165-wasm-general-purpose-on-bun-sliced-growth.md) | Wasm is a general-purpose target on Bun, grown slice by slice | Accepted |
| [0166](0166-wasm-variants-and-switch-slice.md) | Wasm variants and `switch` slice | Accepted |
| [0167](0167-wasm-records-slice.md) | Wasm records slice | Accepted |
| [0168](0168-wasm-closures-and-monomorphization.md) | Wasm closures, and monomorphization for generic code | Accepted |
| [0169](0169-wasm-arrays.md) | Wasm arrays, with their helpers in Mochi | Accepted |
| [0170](0170-wasm-generic-variants.md) | Wasm generic variants, one layout per instance | Accepted |
| [0171](0171-native-operators-in-both-backends.md) | Native operators in both backends, typed `==` as `===` | Accepted |
| [0172](0172-wasm-integer-mod-fast-path.md) | Wasm `%` fast path for safe integers | Accepted |
| [0173](0173-wasm-strings-and-host-imports.md) | Wasm strings through the JS String Builtins, with a polyfill for Workers | Accepted |
| [0174](0174-untracked-seed-bundles.md) | The seed bundles are built at install, not tracked | Accepted |
| [0175](0175-wasm-show-str-and-externs-as-imports.md) | Wasm `show`, the rest of `Str`, and externs as imported functions | Accepted |
| [0176](0176-wasm-set-option-and-array-get.md) | Wasm `Set` as an array of distinct elements, all of `Option`, and `Array.get` | Accepted |
| [0177](0177-wasm-modules-link-into-one-module.md) | Wasm: a module graph links into one wasm module | Accepted |
| [0178](0178-wasm-top-level-values-are-globals.md) | Wasm: top-level values are globals set by a start function | Accepted |
| [0179](0179-wasm-structural-equality.md) | Wasm: structural `==` through one eq function per struct type | Accepted |
| [0180](0180-wasm-exports-convert-js-values.md) | Wasm: exports convert to and from the JS backend's values | Accepted |
| [0181](0181-wasm-constructors-link-per-module.md) | Wasm: constructors link per module | Accepted |
| [0182](0182-wasm-tuples-are-records-of-positions.md) | Wasm: tuples are records of their positions | Accepted |
| [0183](0183-wasm-parameter-patterns-are-switches.md) | Wasm: parameter patterns are switches | Accepted |
| [0184](0184-wasm-let-bind-and-result.md) | Wasm: `let?` is a switch, `Result` has helpers | Accepted |
| [0185](0185-wasm-map-as-array-of-entries.md) | Wasm `Map` as an array of entries | Accepted |
| [0186](0186-wasm-unit-and-nullary-functions.md) | Wasm: unit is the i32 0, nullary functions take it | Accepted |
| [0187](0187-wasm-generic-values-per-instance.md) | Wasm: a generic value compiles once per type instance | Accepted |
| [0188](0188-wasm-unfixed-type-variables-default-to-unit.md) | Wasm: type variables no use fixes default to unit | Accepted |
| [0189](0189-wasm-compare-sort-and-contains.md) | Wasm: `compare`, `Array.sort`, `sortBy` and `contains` | Accepted |
| [0190](0190-wasm-local-lets-pinned-to-their-use.md) | Wasm: a local let is pinned to the one type its uses need | Accepted |
| [0191](0191-wasm-instance-cap-4096.md) | Wasm: the cap of generic function instances is 4096 | Accepted |
| [0192](0192-wasm-differential-oracle.md) | Wasm: a differential oracle over the runtime corpora | Accepted |
| [0193](0193-wasm-structural-compare-and-sort.md) | Wasm: structural `compare` and sort | Accepted |
| [0194](0194-wasm-optional-record-fields.md) | Wasm: optional record fields | Accepted |
| [0195](0195-wasm-labeled-parameters.md) | Wasm: labeled parameters | Accepted |
| [0196](0196-wasm-map-set-keys-and-literals.md) | Wasm: `Map` and `Set` keys, `empty` and literals | Accepted |
| [0197](0197-wasm-complete-tree-walks.md) | Wasm: complete tree walks and local groups | Accepted |
| [0198](0198-wasm-prelude-name-hygiene.md) | Wasm: prelude name hygiene | Accepted |
| [0199](0199-wasm-emit-validity.md) | Wasm: emit validity | Accepted |
| [0200](0200-js-backend-agrees-with-wasm.md) | The JS backend agrees with wasm | Accepted |
| [0201](0201-wasm-set-map-struct-types.md) | Wasm: `Set` and `Map` have struct types of their own | Accepted |
| [0202](0202-js-self-tail-calls-are-loops.md) | JS: a self tail call is a loop | Accepted |
| [0203](0203-eager-array-range.md) | `Array.range`: an eager range | Accepted |
| [0204](0204-inference-returns-marked-ast.md) | Inference returns the marked AST; it does not mutate it | Accepted |
| [0205](0205-prelude-tables-as-mochi-data.md) | The prelude and JSX schema tables are generated Mochi data | Accepted |
| [0206](0206-wasm-externs-convert-at-the-boundary.md) | Wasm: externs convert records, variants, arrays and bools at the boundary | Accepted |
| [0207](0207-compiler-builds-to-wasm.md) | The compiler builds to wasm, guarded by a differential north-star | Accepted |
| [0208](0208-wasm-prelude-functions-inline.md) | Wasm: prelude functions work as values, and their calls are inline | Accepted |
| [0209](0209-wasm-show-through-the-runtime.md) | Wasm: `show` on a compound value runs the runtime's `show` | Accepted |
| [0210](0210-wasm-generic-local-lambdas-move-to-top-level.md) | Wasm: a generic local lambda that captures nothing moves to top level | Accepted |
| [0211](0211-wasm-dict-is-a-string-keyed-map.md) | Wasm: a `Dict` is a `Map` with string keys, in JS own-key order | Accepted |
| [0212](0212-wasm-lazy-list-as-a-variant-of-thunks.md) | Wasm: a lazy `List` is a variant of thunks, and its literals and switches lower to helpers | Accepted |
| [0213](0213-wasm-unique-local-names.md) | Wasm: every local `let` gets a unique name before any rewrite | Accepted |
| [0214](0214-bun-1-5-and-the-qa-gate.md) | Bun 1.5: the gate is `qa`, and `bun check` type-checks | Accepted |
| [0215](0215-wasm-task-through-jspi.md) | Wasm: a `Task` is a closure that suspends through JSPI | Accepted |
| [0216](0216-wasm-user-ffi-externs.md) | Wasm: user FFI externs and `extern type` | Accepted |
| [0217](0217-wasm-mixed-unions-are-js-values.md) | Wasm: a mixed union is a JS value | Accepted |
| [0218](0218-wasm-union-ops-run-the-runtime.md) | Wasm: `==`, `compare`, `show` on a mixed union run the runtime's | Accepted |
| [0219](0219-wasm-extern-type-ops-run-the-runtime.md) | Wasm: an `extern type` keeps a host marker | Accepted |
| [0220](0220-playground-wasm-view.md) | Playground: a WebAssembly view | Accepted |
| [0221](0221-wasm-map-set-hash-index.md) | Wasm: a `Map` or `Set` keeps a hash index | Accepted |
| [0222](0222-wasm-shallow-struct-hash.md) | Wasm: a struct key hashes its scalar fields | Accepted |
| [0223](0223-wasm-map-set-append-in-place.md) | Wasm: a `Map` or `Set` appends in place when it owns the tail | Superseded in part by 0227 |
| [0224](0224-wasm-portable-strings.md) | Wasm: portable strings come from companion modules | Accepted |
| [0225](0225-wasm-portable-host.md) | Wasm: the portable `mochi:host` is Mochi compiled to wasm | Accepted |
| [0226](0226-wasm-native-show.md) | Wasm: `show` of a struct type is a wasm function | Accepted |
| [0227](0227-wasm-map-set-reroot.md) | Wasm: the newest version of a `Map` or `Set` writes in place | Accepted |
| [0228](0228-wasm-jsx-and-callbacks.md) | Wasm: JSX elements, records and closures cross to JS | Accepted |
| [0229](0229-wasm-map-set-delete-holes.md) | Wasm: a `Map` or `Set` delete leaves a hole | Accepted |
| [0230](0230-wasm-whole-program-build-first.md) | Wasm: a graph stays one module; make the whole-program build fast first | Accepted |
| [0231](0231-aot-release-binaries.md) | Release binaries compile ahead of time | Accepted |
| [0232](0232-wasm-interned-type-scan.md) | Wasm: scan each distinct type node once | Accepted |
| [0233](0233-wasm-separate-compilation-route.md) | Wasm separate compilation: front-end caches, then a static linker | Accepted |
| [0234](0234-wasm-cli-watch-and-portable.md) | CLI: `mochi build --emit=wasm` gets `--watch` and `--portable` | Accepted |
| [0235](0235-qa-gate-runs-on-belt-fanout.md) | The QA gate runs on `belt-fanout` | Accepted |
| [0236](0236-wasm-type-keys-by-text.md) | Wasm: look a type up by its text, do not walk it again | Accepted |
| [0237](0237-tagged-binary-releases.md) | Releases are tagged binaries | Accepted |
| [0238](0238-wasm-unit-collections-and-lifted-lambdas.md) | Wasm: unit, collection order and lifted local lambdas | Accepted |
| [0239](0239-wasm-show-records-in-build-order.md) | Wasm: `show` prints a record in build order | Accepted |
| [0240](0240-editor-queries-in-mochi.md) | Pure editor queries are Mochi, in the compiler core | Accepted |
| [0241](0241-wasm-emitter-is-a-stack-of-passes.md) | The wasm emitter is a stack of passes, not one module | Accepted |
| [0242](0242-codegen-asks-for-a-form-once.md) | Codegen asks once which form a node takes | Accepted |
| [0243](0243-one-inference-entry-and-shared-walks.md) | Inference has one entry, and the passes share one set of AST walks | Accepted |
| [0244](0244-parser-parts-and-shared-token-reading.md) | The parser is parts over one token reader, which plugins share | Accepted |
| [0245](0245-a-node-has-one-printed-form.md) | The formatter decides once how a node prints | Accepted |
| [0246](0246-the-checker-has-one-collector-per-rule.md) | The checker has one collector per rule | Accepted |
| [0247](0247-a-module-is-typed-once.md) | A module of a graph is typed once | Accepted |
| [0248](0248-the-typescript-backend-has-one-rule-for-a-written-type.md) | The TypeScript backend has one rule for a written type | Accepted |
| [0249](0249-a-wasm-lowering-types-the-nodes-it-makes.md) | A wasm lowering types the nodes it makes | Accepted |
| [0250](0250-the-readme-chart-shows-current-output.md) | The README chart shows current output against handwritten JS | Accepted |
| [0251](0251-benchmarks-compare-with-handwritten-js.md) | Runtime benchmarks compare with handwritten JS, on one workload list | Accepted |
| [0252](0252-typed-equality-compares-record-fields.md) | Typed `==` on closed records compares their fields | Accepted |
| [0253](0253-a-loop-grows-its-own-array-in-place.md) | A loop grows its own array in place | Accepted |
| [0254](0254-a-fold-writes-to-its-own-map-in-place.md) | A fold writes to its own `Map` or `Set` in place | Accepted |
| [0255](0255-a-loop-scans-a-string-by-raw-characters.md) | A loop scans a string by raw characters | Accepted |
| [0256](0256-emitted-code-does-not-read-a-name-the-module-hides.md) | Emitted code does not read a name that the module hides | Accepted |
| [0257](0257-a-redeclared-option-or-result-has-the-builtin-shape.md) | A redeclared `Option` or `Result` has the builtin shape | Accepted |
| [0258](0258-a-saturated-helper-call-skips-curry.md) | A saturated call of a prelude helper skips `_curry` | Accepted |
| [0259](0259-a-tail-match-on-result-or-option-is-a-switch.md) | A tail match on `Result` or `Option` is a `switch` | Accepted |
| [0260](0260-a-loop-scans-an-array-by-raw-elements.md) | A loop scans an array by raw elements | Accepted |
| [0261](0261-a-guarded-loop-arm-falls-through.md) | A guarded loop arm falls through | Accepted |
| [0262](0262-a-tail-call-and-a-fold-append-in-place.md) | A self tail call and a fold append in place | Accepted |
| [0263](0263-a-parameter-list-has-each-name-once.md) | A parameter list has each name once | Accepted |
| [0264](0264-a-fold-owns-the-arrays-in-its-record.md) | A fold owns the arrays in its record or tuple | Accepted |
| [0265](0265-an-append-in-a-branch-of-an-argument-is-in-place.md) | An append in a branch of an argument is in place | Accepted |
| [0266](0266-the-manual-is-static-html-with-compiled-samples.md) | The manual is static HTML with compiled samples | Accepted |
| [0267](0267-a-unit-parameter-ends-the-call-to-a-host.md) | A unit parameter ends the call to a host | Accepted |
| [0268](0268-jsx-text-is-text.md) | JSX text is text | Accepted |
| [0269](0269-a-switch-over-a-string-union-is-exhaustive.md) | A `switch` over a string union is exhaustive | Accepted |
| [0270](0270-a-lambda-returns-its-annotated-type.md) | A lambda returns its annotated type | Accepted |
| [0271](0271-the-branches-of-a-child-may-differ.md) | The branches of a JSX child may differ | Accepted |
| [0272](0272-a-let-statement-in-a-block.md) | A `let` statement in a block | Accepted |
| [0273](0273-an-import-for-effects.md) | An import for effects | Accepted |
| [0274](0274-a-type-is-imported-by-name.md) | A type is imported by name | Accepted |
| [0275](0275-a-record-type-without-a-name.md) | A record type without a name | Accepted |
| [0276](0276-array-position-and-test-functions.md) | `Array` has the position and the tests of an array | Accepted |
| [0277](0277-vite-imports-a-module-as-wasm.md) | Vite imports a Mochi module as WebAssembly | Accepted |
| [0278](0278-an-extern-says-how-its-host-fails.md) | An extern says how its host fails | Accepted |
| [0279](0279-regular-expressions-in-the-prelude.md) | Regular expressions are in the prelude | Accepted |
| [0280](0280-a-cell-keeps-state-between-browser-events.md) | A cell keeps state between browser events | Accepted |
| [0281](0281-operators-on-vectors.md) | `+`, `-` and `*` work on vectors | Accepted |
| [0282](0282-a-subset-of-mochi-gives-a-shader.md) | A subset of Mochi gives a shader | Accepted |
| [0283](0283-the-compiler-supplies-mochi-gpu.md) | The compiler supplies the module `mochi:gpu` | Accepted |
| [0284](0284-the-compiler-puts-the-text-of-a-shader-in-place-of-the-call.md) | The compiler puts the text of a shader in the place of the call | Accepted |
| [0285](0285-a-tail-match-prints-as-statements.md) | A tail match prints as statements | Accepted |
| [0286](0286-a-loop-writes-to-its-own-map-or-set-in-place.md) | A loop writes to its own `Map` or `Set` in place | Accepted |
| [0287](0287-a-lambda-that-gets-all-its-arguments-is-not-curried.md) | A lambda that gets all its arguments is not curried | Accepted |
| [0288](0288-the-shape-of-an-alias-comes-from-its-own-module.md) | The shape of an alias comes from its own module | Accepted |
| [0289](0289-a-loop-with-a-constant-end-is-a-for-in-glsl.md) | A loop with a constant end is a `for` in GLSL | Accepted |
| [0290](0290-a-texture-is-a-uniform-that-the-build-knows.md) | A texture is a uniform that the build knows | Accepted |
| [0291](0291-a-vertex-shader-is-a-function-to-a-record.md) | A vertex shader is a function to a record | Accepted |
| [0292](0292-a-record-spread-can-add-fields.md) | A record spread can add fields | Accepted |
| [0293](0293-wasm-imports-carry-the-host-words.md) | A wasm import carries the words of its host | Accepted |
| [0294](0294-a-complete-call-of-an-extern-goes-to-the-host.md) | A complete call of an extern goes to the host | Accepted |
| [0295](0295-a-tail-let-prints-as-statements.md) | A tail `let` prints as statements in each branch | Accepted |
| [0296](0296-a-function-crosses-between-wasm-and-js.md) | A function crosses between wasm and JS | Accepted |
| [0297](0297-a-wasm-export-can-be-a-value.md) | A wasm export can be a value | Accepted |
| [0298](0298-a-wasm-extern-is-a-function-value.md) | A wasm extern is a function value | Accepted |
| [0299](0299-a-wasm-regex-is-a-regexp-of-the-host.md) | A wasm Regex is a RegExp of the host | Accepted |
| [0300](0300-a-local-function-with-complete-calls-has-no-wrapper.md) | A local function with only complete calls has no wrapper | Accepted |
| [0301](0301-a-parameter-pattern-can-have-a-type.md) | A parameter pattern can have a type | Accepted |
| [0302](0302-a-written-type-variable-does-not-fold.md) | A written type variable does not fold into a record alias | Accepted |
| [0303](0303-a-place-has-one-type.md) | A place that a host can write has one type | Accepted |
| [0304](0304-a-string-literal-takes-its-union-from-its-use.md) | A string literal takes its union from its use | Accepted |
| [0305](0305-a-host-calls-a-callback-with-all-its-arguments.md) | A host calls a callback with all its arguments | Accepted |
| [0306](0306-arithmetic-runs-as-it-is-written.md) | Arithmetic runs as it is written | Accepted |
| [0307](0307-a-template-hole-takes-a-string-union.md) | A template hole takes a string union | Accepted |
| [0308](0308-a-re-reduced-store-without-preact.md) | A re-reduced store without Preact | Accepted |
| [0309](0309-small-gaps-that-the-games-showed.md) | Small gaps that the games showed | Accepted |
| [0310](0310-bindings-for-a-server-and-a-database.md) | Bindings for a server and a database | Accepted |
| [0311](0311-typed-queries-as-data.md) | Typed queries, as data that a database or Drizzle can run | Accepted |
| [0312](0312-drizzle-keeps-the-schema.md) | Drizzle keeps the schema, and Mochi gets its columns from it | Accepted |
| [0313](0313-packages-on-npm-for-bun.md) | The packages are on npm, for Bun | Accepted |
| [0314](0314-no-native-target.md) | Mochi programs have no native target | Accepted |
| [0315](0315-an-extern-has-its-type-in-typescript.md) | An extern has its type in the TypeScript output | Accepted |
| [0316](0316-a-member-fits-its-union.md) | A member fits its union, and not the reverse | Accepted |
| [0317](0317-a-store-has-its-tests-and-its-own-intents.md) | A store has its tests and its own intents | Accepted |
| [0318](0318-wasm-a-value-that-holds-a-member-converts.md) | Wasm: a value that holds a member converts to one that holds its union | Accepted |
| [0319](0319-a-package-for-what-games-share.md) | A package for what games share | Accepted |
| [0320](0320-new-code-gets-the-state-of-the-page.md) | New code gets the state of the page | Accepted |
| [0321](0321-made-up-names-have-a-mark.md) | Names that the compiler makes up have a mark | Accepted |
| [0322](0322-an-open-record-takes-an-optional-field.md) | An open record takes an optional field | Accepted |
| [0323](0323-an-optional-field-can-be-absent-inside-a-type.md) | An optional field can be absent inside a type | Accepted |
| [0324](0324-a-lambda-learns-its-parameter-from-its-place.md) | A lambda learns its parameter from its place | Accepted |
| [0325](0325-a-literal-takes-the-type-of-its-place.md) | A literal takes the type of its place | Accepted |
| [0326](0326-a-plugin-names-the-types-that-it-makes.md) | A plugin names the types that it makes | Accepted |
| [0327](0327-a-field-of-an-update-takes-the-type-of-the-base.md) | A field of an update takes the type of the base | Accepted |
| [0328](0328-compare-orders-the-kinds-of-values.md) | `compare` orders the kinds of values | Accepted |
| [0329](0329-the-compiler-has-small-persistent-maps.md) | The maps of the compiler are persistent from 64 entries | Accepted |
| [0330](0330-many-object-keys-make-an-index.md) | Many object keys make an index | Accepted |
| [0331](0331-a-literal-takes-its-widest-part.md) | A literal takes the type of its widest part | Accepted |
| [0332](0332-a-name-beside-a-literal-takes-the-type-of-the-value.md) | A name beside a literal takes the type of the value | Accepted |
| [0333](0333-a-pattern-tests-the-member-of-a-union.md) | A pattern tests the member of a union | Accepted |
| [0334](0334-a-switch-covers-each-member-of-a-union.md) | A switch covers each member of a union | Accepted |
| [0335](0335-each-command-reads-the-project-of-its-file.md) | Each command reads the project of its file | Accepted |
| [0336](0336-the-cli-is-mochi-in-a-bundle.md) | The CLI is Mochi, compiled into a bundle | Accepted |
| [0337](0337-a-type-variable-has-one-letter.md) | A type variable has one letter | Accepted |
| [0338](0338-a-failed-assertion-shows-its-place.md) | A failed assertion shows its place | Accepted |
| [0339](0339-a-search-of-every-state-of-a-model.md) | A search of every state of a model | Accepted |
| [0340](0340-a-pattern-can-match-more-than-one-member.md) | A pattern can match more than one member of a union | Accepted |
| [0341](0341-a-part-fits-inside-a-member-of-a-union.md) | A part fits inside a member of a union | Accepted |

Numbers not listed above (`0018`, `0019`, `0024`, `0027`, `0029`, `0030`, `0033`) have
never been assigned to an ADR — no source citation pins a decision to them, so none was
backfilled. If a future citation uses one of these, write the retro ADR with that number, or
correct the citation.
