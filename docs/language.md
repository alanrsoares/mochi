# The mochi language (contributor & ADR reference)

This file is the **contributor and ADR reference** for surface-language rules and edge cases.
It intentionally omits beginner tutorials, prelude API tables, and runnable code examples —
those live in the checked manual so every example compiles on every build.

## Owners

Each topic has one canonical file:

| Topic | Owner | Checked by |
|---|---|---|
| Learning the language & runnable examples | [`apps/docs/content/`](../apps/docs/content/) ([manual](https://alanrsoares.github.io/mochi/docs/)) | `bun --cwd apps/docs run qa` |
| Prelude signatures & descriptions | [`packages/compiler/src/prelude/`](../packages/compiler/src/prelude/) → [`apps/docs/content/prelude.md`](../apps/docs/content/prelude.md) | `bun --cwd apps/docs run qa` |
| Common errors, surprises & limits | [`apps/docs/content/mistakes.md`](../apps/docs/content/mistakes.md) | `bun --cwd apps/docs run qa` |
| End-to-end runnable feature tour | [`examples/example.mochi`](../examples/example.mochi) | `bun run test` |
| Contributor rules & ADR map | `docs/language.md` (this file) | — |
| Backend-independent runtime semantics | [`docs/semantics.md`](semantics.md) | differential tests (`test/wasm-oracle.spec.ts`) |
| Pipeline, backends & self-hosting | [`docs/compiler.md`](compiler.md) | `bun run qa:north-star` |
| WasmGC target & limits | [`docs/wasm.md`](wasm.md) | `bun run test` |
| CLI, LSP, formatter & `.d.ts` | [`docs/tooling.md`](tooling.md) | `bun run test` |
| Binding JS/TS libraries | [`skills/mochi-bindings/SKILL.md`](../skills/mochi-bindings/SKILL.md) | — |

## Core model, operators, strings, and shaders

Manual: [values & functions](../apps/docs/content/values-and-functions.md), [shaders](../apps/docs/content/shaders.md), [mistakes](../apps/docs/content/mistakes.md).

- Hindley–Milner (Algorithm W), parametric variants, row-polymorphic records, exhaustive pattern matching. Type annotations are optional (`let x : T = v` at an export or seam when inference would generalize the wrong shape, [ADR 0044](adr/0044-let-binding-type-annotations.md)). A curried surface compiles to uncurried JS.
- Operator sections `(+ 1)` / `(1 +)` ([ADR 0000](adr/0000-operator-sections.md)); `(- x)` stays unary negation.
- `&&` and `||` short-circuit; named `and`/`or` are eager values. Operators always resolve to prelude functions, so local `add`/`eq` bindings do not shadow `+`/`==` ([ADR 0161](adr/0161-short-circuit-and-operator-resolution.md)). `&&` and `||` share the same precedence and associate left-to-right.
- String escapes are `\n`, `\t`, `\r`, `\\`, `\"`, and `\$`; any other escape is a compile error ([ADR 0321](adr/0321-made-up-names-have-a-mark.md)).
- `+`, `-`, `*`, `/` and prefix `-` lift over vector records (`{ x, y }`, `{ x, y, z }`, `{ x, y, z, w }` of `number`, [ADR 0281](adr/0281-operators-on-vectors.md)). An untyped operand defaults to `number`; next to a vector it must have a known type.
- Vector swizzles (`q.xz`, `q.xyy`, `{ ...q, xz: v }`) require `q` to have a known vector type; otherwise `q.xz` is a normal field read ([ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)).
- `mochi:gpu` is compiler-supplied (`Vec2`, `Vec3`, `Vec4`, GLSL functions; `mochi build` writes `mochi-gpu.js`/`.ts` beside the entry, [ADR 0283](adr/0283-the-compiler-supplies-mochi-gpu.md)). `length`, `dot`, `normalize`, `reflect` require a known vector type; vector calls must be saturated; bare `let m = mix` specializes to `number`.
- `shader(Mod.fn)` and `vertexShader(fn)` are compile-time intrinsics returning `Shader<Uniforms>` / vertex shader GLSL text (not first-class values; require graph compilation, [ADR 0284](adr/0284-the-compiler-puts-the-text-of-a-shader-in-place-of-the-call.md), [ADR 0291](adr/0291-a-vertex-shader-is-a-function-to-a-record.md)). `texture(u.uImage, at)` reads a `Texture` uniform; `textureOf` provides a CPU test double ([ADR 0290](adr/0290-a-texture-is-a-uniform-that-the-build-knows.md)).

## Bindings and functions

Manual: [values & functions](../apps/docs/content/values-and-functions.md), [pipes](../apps/docs/content/pipes.md).

- Nullary functions have domain `unit` (`() -> T` ≡ `unit -> T`, `f()` ≡ `f(())`, [ADR 0014](adr/0014-nullary-unit.md), [ADR 0015](adr/0015-preact-host-adapter.md)).
- Fast pipe `->` inserts into the first argument when the call has no `_` placeholder, requires a call on the right, and binds tighter than `++`/`+`/`*`; `|>` stays pipeline-loose ([ADR 0073](adr/0073-fast-pipe-precedence.md)). Bare `_` marks the pipe slot for either `|>` or `->` (`5 |> f(a, _, b)`, `5 -> f(a, _, b)`, [ADR 0153](adr/0153-pipe-placeholder.md)).
- Brace arrow bodies: `{` after `=>` starts a record when `}`, `...`, or `label : | , | }` follows, and a `do` block otherwise ([ADR 0309](adr/0309-small-gaps-that-the-games-showed.md)). `let`/`let?`/`let!`/tuple-`let` followed by `;` in a block scopes to the remaining statements ([ADR 0272](adr/0272-a-let-statement-in-a-block.md)). The formatter canonicalizes nested `let _ = … in` to `do { … }` and uses brace form for arrow bodies.
- Top-level expressions of type `()` are statements; non-unit expressions at top level are type errors ([ADR 0087](adr/0087-expr-statements.md)).
- Trailing labeled parameters (`~name`, `~name = default`, `~name?`) desugar to one record parameter: plain `~name` is a required field, while `~name = default` and `~name?` are optional fields. Defaults are filled in the callee (`~x?` without default is `Option<T>` in the body). Positional params stay curried in front and cannot follow a labeled param ([ADR 0098](adr/0098-optional-record-fields-and-labeled-props.md) §2).
- Parameter lists and patterns forbid duplicate names except `_`; inner lambdas may shadow outer params ([ADR 0263](adr/0263-a-parameter-list-has-each-name-once.md)).
- Top-level bindings are inferred in Tarjan SCC order (mutual recursion works in any order); each top-level value name is declared once. Local `let … in` is non-recursive and let-polymorphic.
- Value restriction on calls: a type variable in a record or non-prelude type produced by a call gets one monomorphic type across uses; exports must annotate it ([ADR 0303](adr/0303-a-place-has-one-type.md)).

## Types

Manual: [types](../apps/docs/content/types.md), [variants](../apps/docs/content/variants.md), [records & tuples](../apps/docs/content/records-and-tuples.md).

- **Variants** compile to `{ _tag: "Ctor", … }`. `@tag("key")` and `@as("lit")` override discriminants for TS discriminated unions ([ADR 0156](adr/0156-variant-discriminants.md)).
- **Records** are structural rows (no runtime tag; aliases fold back in hover/`.d.ts`). Duplicate fields in literals, types, or constructors are errors (overriding a `...` spread field is allowed). Anonymous record types are valid in type position ([ADR 0275](adr/0275-a-record-type-without-a-name.md)). Record type spread `{ ...A, extra: T }` supports applied and qualified types ([ADR 0154](adr/0154-record-type-spread.md)).
- **Optional record fields** (`?`): omitted at runtime in JS; reading yields `Option<T>`; present satisfies optional, not vice versa ([ADR 0098](adr/0098-optional-record-fields-and-labeled-props.md) §1). Open records accept optional fields they do not read ([ADR 0322](adr/0322-an-open-record-takes-an-optional-field.md)), optional fields may be absent inside nested types ([ADR 0323](adr/0323-an-optional-field-can-be-absent-inside-a-type.md)), bidirectional typing flows expected types into literals/branches ([ADR 0325](adr/0325-a-literal-takes-the-type-of-its-place.md)), updates ([ADR 0327](adr/0327-a-field-of-an-update-takes-the-type-of-the-base.md)), unannotated lambda params ([ADR 0324](adr/0324-a-lambda-learns-its-parameter-from-its-place.md)), and annotated lambda returns ([ADR 0270](adr/0270-a-lambda-returns-its-annotated-type.md)).
- **Record spread** `{ ...p, z: 3 }` may add new fields when `p` is a known closed record; on an open/unknown `p`, `z` must already exist ([ADR 0292](adr/0292-a-record-spread-can-add-fields.md)).
- **Fixed-size uniform arrays** `[T; n]` (`n >= 1`) are only allowed as fields of declared non-optional uniform records (`number`/`bool`/closed records/sized arrays) and erase to `[T]` for inference and emit ([ADR 0282](adr/0282-a-subset-of-mochi-gives-a-shader.md)).
- **Numbers & tuples**: tuples erase to JS arrays; `int`/`float` are zero-semantics aliases for `number` ([ADR 0085](adr/0085-int-float-aliases.md)).
- **Lower-case type names**: must be a primitive, declared type parameter, or single-letter type variable; other lower-case names (e.g. `boolean`) are errors ([ADR 0337](adr/0337-a-type-variable-has-one-letter.md)).
- **Literal & mixed unions**: string singletons widen to `string` unless annotated; `|` binds tighter than `->` ([ADR 0081](adr/0081-string-literal-unions.md)). String unions are accepted in `${…}` template holes ([ADR 0307](adr/0307-a-template-hole-takes-a-string-union.md)) and propagate bidirectionally through `switch`, ternaries, and arrays; smaller unions fit wider ones ([ADR 0304](adr/0304-a-string-literal-takes-its-union-from-its-use.md)). Non-string union members (`"auto" | number`) widen in but do not narrow out in fallback arms ([ADR 0316](adr/0316-a-member-fits-its-union.md), [ADR 0333](adr/0333-a-pattern-tests-the-member-of-a-union.md)). A part fits inside a member too: `Some(1)` is an `Option<number | string> | bool` ([ADR 0341](adr/0341-a-part-fits-inside-a-member-of-a-union.md)).
- **`unit` & `ignore`**: `()` emits `undefined`; `ignore : a -> ()` is the sanctioned discard when sibling arms must agree on `()` ([ADR 0054](adr/0054-unit-value-and-ignore.md)).

## Pattern matching

Manual: [pattern matching](../apps/docs/content/pattern-matching.md).

- `switch` exhaustiveness covers imported variants, string unions ([ADR 0269](adr/0269-a-switch-over-a-string-union-is-exhaustive.md)), and every member of a mixed union ([ADR 0334](adr/0334-a-switch-covers-each-member-of-a-union.md)). A name in a pattern that matches two or more members has the union of their types ([ADR 0340](adr/0340-a-pattern-can-match-more-than-one-member.md)). `when` guards receive no exhaustiveness credit.
- Lazy-List patterns (`@{…}`) must be top-level in an arm and cannot combine with `when` guards. Nested record, constructor, tuple, and eager-Array patterns have no such restriction.
- Parameter/let/let? patterns may carry a trailing type annotation (`({ x, y }: Point) => …`, [ADR 0301](adr/0301-a-parameter-pattern-can-have-a-type.md)) and nest tuples/records ([ADR 0309](adr/0309-small-gaps-that-the-games-showed.md)). Array patterns belong only in `switch`.
- Lambda parens are load-bearing ([ADR 0083](adr/0083-lambda-paren-rule.md)): `(x) =>` is grouping, `(a, b) =>` is two args, `((a, b)) =>` is one tuple. Repeated `_` discards keep independent inferred types.

## Collections

Manual: [collections](../apps/docs/content/collections.md).

- Literals: `[…]` (Array), `@{…}` (lazy List, [ADR 0080](adr/0080-collection-literals.md)), `#{a, b}` (Set), `#{k: v}` / `#{}` (Map — no empty-Set literal, use `Set.empty`). `Dict` is a null-prototype plain object (`Record<string, A>` in TS, [ADR 0150](adr/0150-dict-string-keyed-dictionary.md)).
- `...` spreads require the same collection kind ([ADR 0001](adr/0001-array-spread.md)). Mixed-element literals widen to a common supertype (e.g. optional record fields) regardless of element order ([ADR 0331](adr/0331-a-literal-takes-its-widest-part.md)).
- Persistent `Map`/`Set` ([ADR 0159](adr/0159-persistent-map-set.md)): `set`/`add` on a native collection copy it, and promote it to a persistent hash trie subclass at ≥512 entries; demotion happens below 256. `Map.fromEntries` returns a native `Map` at any size, building a hash index from ≥64 object keys to avoid O(N²) construction ([ADR 0330](adr/0330-many-object-keys-make-an-index.md)). Only the persistent subclass throws on native mutators (`set`/`add`/`delete`/`clear`) and appears empty to host APIs inspecting internal slots (e.g. `structuredClone`) — convert with `toArray` first.
- Unqualified `map`/`filter`/`reduce`/`length` are Array aliases; piping `List`/`Set` into them yields a diagnostic naming `List.map` / `Set.toArray`.

## Loops (`loop` / `recur`)

Manual: [loops](../apps/docs/content/loops.md).

- `loop`/`recur` compiles to a JS `while` loop ([ADR 0056](adr/0056-language-loops.md)); `let` bodies (including destructuring) remain in tail position. `recur` outside a loop, outside tail position, across a lambda, or with wrong arity is a check error. Use `Array.forEach` or a `()`-returning loop for effects ([ADR 0054](adr/0054-unit-value-and-ignore.md)).
- Saturated self-tail-recursive functions usually compile to a `while` loop on JS too, except in cases such as guarded `switch` arms — use `loop`/`recur` when stack safety is mandatory ([ADR 0202](adr/0202-js-self-tail-calls-are-loops.md)).

## Prelude highlights

Manual: [prelude](../apps/docs/content/prelude.md), [Option and Result](../apps/docs/content/option-and-result.md).

- **Structural `eq`/`compare`/`show`** are deep runtime walks — a deliberate guarantee instead of typeclasses, keeping JS free of dictionaries ([ADR 0084](adr/0084-structural-eq.md), [ADR 0145](adr/0145-structural-ordering.md)). Use `-By` combinators (`sortBy`, `dedupeBy`, `maxBy`) for custom keys.
  - Functions compare by reference; `Task`/`Promise` are opaque (walks do not enter their type args); `show` prints `<List>` without forcing; `eq`/`compare` reject reachable lazy Lists (convert with `toArray` first).
  - `compare` sorts record keys lexically, compares variant tags before payloads (positional by index, named lexically), distinguishes missing vs `undefined` fields (`undefined < null < value`), and keeps JS `NaN` behavior.
- Builtin `Option`/`Result` match `@onrails/maybe` and `@onrails/result` field names. Redeclaring either type is allowed only with the builtin shape; unlabelled `Some(a)` takes the builtin `value` label ([ADR 0257](adr/0257-a-redeclared-option-or-result-has-the-builtin-shape.md)).
- `let?` dispatches on the inferred head constructor (`Option` vs `Result`; unresolved type variable defaults to `Result`; chains cannot mix the two, [ADR 0079](adr/0079-generic-let-question-bind.md)). `let!` is `Task`-only.
- `Regex` wraps JS RegExp under `Regex.*` ([ADR 0279](adr/0279-regular-expressions-in-the-prelude.md)).

## Task

Manual: [Task](../apps/docs/content/task.md), [prelude](../apps/docs/content/prelude.md).

- Opaque lazy async value (`() => Promise<Result<A, E>>` at runtime; not a tagged variant, not switchable, [ADR 0005](adr/0005-prelude-task.md), [ADR 0006](adr/0006-task-result-async.md)).
- Unlike `ResultAsync`'s memoized promise, `Task.run` re-fires the effect on every call (IO-action model, ADR 0006 decision 4). `let!` desugars to `Task.andThen`; chains stay mono-`e` (`mapErr`/`recover` align error types).
- `Task.all` fails fast on the first `Err` while preserving input order; `Task.race` settles on the first `Ok` or `Err` (`race([])` never settles, [ADR 0074](adr/0074-task-fan-out.md)).
- Cooperative cancellation via `AbortSignal` (`Task.runWith`, `Task.all`/`race` abort losing children; effects ignoring the signal are abandoned, [ADR 0155](adr/0155-task-cooperative-cancellation.md)). `Task.fromPromise` catches rejections and synchronous throws into `HostError` ([ADR 0278](adr/0278-an-extern-says-how-its-host-fails.md)).
- Effects are a convention, not a checked effect system. Saturated `extern` calls bypass `_curry` in JS ([ADR 0294](adr/0294-a-complete-call-of-an-extern-goes-to-the-host.md)).

## Host interop (preference order)

Manual: [use JavaScript from Mochi](../apps/docs/content/externs.md). Binding guide: [`skills/mochi-bindings/SKILL.md`](../skills/mochi-bindings/SKILL.md).

Preference order ([ADR 0012](adr/0012-host-interop-end-state.md)):
1. **Typed `extern`** with an honest HM signature.
2. **Core literals / unions** so prop unions are checked by inference and emitted to `.d.mochi.ts`.
3. **Thin sugar plugins** for shapes a signature cannot name (e.g. CVA keys → literal unions); assign core types, do not invent a separate typechecker.
4. **Heavy host generics** approximated in HM with `import("pkg").Type<…>` in outbound `.d.mochi.ts`.

Conventions & rules:
- Zero-runtime JS conventions: `global`, `variadic`, `get_index`, `send`, `get`, `set`, `new` (receiver first for `send`/`get`/`set`, [ADR 0059](adr/0059-js-extern-conventions.md)); `meta` (`import.meta`) and `lazy` (dynamic `import()` as `Task`).
- `curried` marks a host whose JS export is `a => b => c` rather than `(a, b) => c` ([ADR 0064](adr/0064-curried-extern-hosts.md)).
- Multi-arg callback parameters written with explicit arrows in an `extern` signature are passed uncurried `(a, b) => …` to non-`curried` hosts ([ADR 0305](adr/0305-a-host-calls-a-callback-with-all-its-arguments.md)).
- A `()` parameter ends the host call, so `… -> () -> ()` binds an effect returning a cleanup thunk with no extra convention ([ADR 0267](adr/0267-a-unit-parameter-ends-the-call-to-a-host.md)).
- `nullable` maps `null`/`undefined` to `None`; `try` catches throws into `Result<_, HostError>` ([ADR 0278](adr/0278-an-extern-says-how-its-host-fails.md)).
- `extern type Name` / `extern type Name<a, …>` declares an opaque nominal foreign type with zero runtime emit.

## Other surface features

Manual: [modules](../apps/docs/content/modules.md), [mistakes](../apps/docs/content/mistakes.md).

- Ternary `cond ? a : b` is looser than `|>`/`->` and right-associative.
- `///` doc comments attach to the following binding and flow into hover and `.d.ts`.
- Namespace imports `import * as S from "./mod"` scope both members and constructor patterns (`| S.Circle`, [ADR 0002](adr/0002-namespace-imports.md), [ADR 0082](adr/0082-scoped-ctor-imports.md)); named imports do not leak sibling constructors.
- Named imports can import values, constructors, or types; type-only imports emit no JS import ([ADR 0274](adr/0274-a-type-is-imported-by-name.md)).
- Side-effect imports (`import "./start"`, `import "./index.css"`) bind no name; non-`.mochi` paths emit verbatim in JS/TS and are errors on Wasm ([ADR 0273](adr/0273-an-import-for-effects.md)).
