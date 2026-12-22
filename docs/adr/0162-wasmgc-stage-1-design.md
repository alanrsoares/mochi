# 0162 — WasmGC Stage 1 design, from the Stage 0 findings

- **Status:** Accepted, as amended by the slices from [ADR 0163](0163-minimum-wasm-emit-slice.md) on
- **Date:** 2026-12-09
- **Source:** [Stage 0 report](../wasm/stage0-report.md) ([#216](https://github.com/alanrsoares/mochi/pull/216), spike at tag `wasm-stage0-spike`, `c5ed7ee`); umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)
- **Amends:** [ADR 0053](0053-path-to-wasm3.md) (records that the phase 2 spike ran before the gates; reorders phase 1; pins the phase 3 design)
- **Refs:** [0098](0098-optional-record-fields-and-labeled-props.md), [0138](0138-equality-safety-constraints.md), [0145](0145-structural-ordering.md), [0152](0152-structural-map-set-keys.md), [0161](0161-short-circuit-and-operator-resolution.md)

## Context

Stage 0 compiled the typed AST to WasmGC for six programs. On Bun and Node the results
matched the JS backend, except two known gaps (float `%` in wasm; the JS or-pattern guard
bug, now fixed). Node was checked on function-call cases only (306 of 313). Wasm was
faster on 14 of 16 workloads on Node and 12 of 16 on Bun, and 2.2x to 5.6x slower on record
allocation. The verdict was go-with-changes: several assumptions in #214 were wrong. The
three JS-backend bugs the spike found are fixed (#217–#219, ADR 0161).

The spike ran before ADR 0053's gates were met. This ADR records that, and pins the design
Stage 1 starts from.

## Decision

**Scope.** Stage 1 targets JS hosts that were tested: Bun and Node. A browser without JS
String Builtins needs the plain-import polyfill; the module stays compatible with it, but
browsers are not a supported target until one is tested. Portable mode (wasmtime) and async
(JSPI or CPS) are out of scope.

**Gates and ordering** (amends ADR 0053):
- Phases map to stages: phase 0 is `docs/semantics.md`, phase 1 is Core, phase 2 is the
  Stage 0 spike (done), phase 3 is Stage 1.
- Core is wasm-only at first (as #214 decided and the report kept). JS and TS keep
  walking the surface AST; they move to Core later, and only if output stays byte-identical
  (`fixpoint`, `bootstrap:self-tsc`).
- Stage 1 code does not start until all hold: `docs/semantics.md` exists and is test-backed,
  the language surface has stopped moving month to month, and there is real demand
  (ADR 0053 gate 1 and the demand gate stay).
  [ADR 0163](0163-minimum-wasm-emit-slice.md) waives this gate for one numeric
  slice only (f64/bool functions, no GC types).
  [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md) (proposed) replaces
  this gate with per-slice semantics sections and a conformance-coverage measure.

**Design:**

1. **Core.** Typed ANF with left-to-right evaluation, closure conversion with exact free
   variables, and decision trees for patterns.
2. **Values.** Expression reps are `f64` (number), `i32` (bool), `externref` (string) and
   `anyref` (everything else). When boxed: bool is `i31ref`, number is `$BoxF64` (never
   `i31`), unit is `ref.null none`. Boxing happens only where reps meet.
3. **Rec groups.** All GC types go in one `(rec …)` group. This avoids canonicalization
   surprises and the binaryen text-parser limit, and allows one subtype per constructor.
   Exception: a type named by a builtin signature (the `(array (mut i16))` for
   `fromCharCodeArray`) lives in its own singleton group, because wasm types are
   iso-recursive and the builtin expects the canonical type. This is untested; Stage 1
   adds a test before relying on it.
4. **Records.** Shapes are static, one per literal layout; spread keeps the source shape;
   label ids are assigned at compile time. This needs whole-program compilation. Optional
   fields (ADR 0098) are absent at runtime, so values of one closed type can differ in
   shape. Stage 1 fills absent optional fields with a sentinel when building the record, so
   closed-row access stays at a constant index. Open-row lookup scans linearly; binary search
   or a per-site cache comes later.
5. **Variants and equality.** One subtype per constructor, each with an `i32` tag and a
   descriptor index. The descriptor tables (`$__ctorDescs`, `$__labelNames`) feed `show`,
   `eq`, `compare` and hash. Eq-constrained polymorphic values use descriptor-based
   structural eq, not dictionaries: the language already restricts eq (ADR 0138; functions
   compare by reference), and `compare` and Map/Set keys are structural (ADR 0145,
   0152). Eq of NaN and `-0` follows the JS backend until `docs/semantics.md` fixes it.
6. **Calls.** Eval/apply. Direct `call` or `return_call` for known saturated callees; a
   generic `$__applyN` with partial-application objects otherwise. Closure arity is capped
   at 6.
7. **Host boundary.** Exports and imports use only `externref`, `i32` or `f64`. Conversion
   happens inside wasm. Exported bools reach JS as 0/1 and every other value is opaque, so
   the wasm export API differs from the JS backend's. Reflection exports are opt-in. Host
   imports: `env.print`, `env.numStr` (`String`), `env.quote` (`JSON.stringify`), `env.pow`.
8. **Strings.** JS String Builtins with `importedStringConstants`. No `stringref`. Literals
   with lone surrogates are built with `fromCharCodeArray`.
9. **Semantics** (recorded in `docs/semantics.md` before Stage 1 code):
   - `%` is exactly `((a % b) + b) % b` (`runtime.ts`) over an exact IEEE fmod. The spike's
     `a - trunc(a/b)*b` is wrong for `5.5 % 0.1` and `1e17 % 3`. The fmod is ported
     (for example from musl) into the wasm runtime, not imported. Note the formula gives
     `NaN` for `5 % Infinity`; the semantics doc decides whether that stays.
   - `&&` and `||` short-circuit and operands evaluate left to right (ADR 0161).
   - `round` ties go toward +infinity; `sign` and `round` need helpers for `-0`.
   - `show` of unit in a record is `undefined`, of `{}` is `[object Object]`, of a closure is
     `<fn>`. JS `show` currently prints the function source, so `<fn>` is a language-visible
     change to the JS runtime and needs a test guard.
10. **binaryen.** Pin version 132.0.0 and an explicit feature list (gc, reference-types,
    tail-call, mutable-globals, multivalue, sign-ext, nontrapping-float-to-int). Never use
    `Features.All` or `--all-features`. Validate optimized output by instantiating it on Node
    and Bun. binaryen is about 108 MB and made the LSP specs flaky, so it stays out of the
    default install.
11. **Oracle and CI.** Runtime cases are marked `js | ts | wasm` and compare stdout; values
    cross as strings so `-0` and NaN survive. The wasm cases run in a separate gated job
    (like `check:north-star`) that installs binaryen; `bun run check` skips them. Keep
    recursion shallow. Deep tail calls are wasm-only tests.
12. **Layout.** `core/{core,lower,closure,match}.mochi`, `wasm/{layout,emit}.mochi`,
    `prelude/wasm/runtime.wat`; `wasm` in `compileTargets`; `mochi build --emit=wasm|wat`;
    a capability diagnostic in `check.mochi`; a name section for debugging.

## Open

- Probes not run: `exnref`, JSPI end to end, wasmtime GC.
- Unboxed per-shape record layouts (Stage 2). Keep the record bench as a regression measure.
- Features the spike skipped: tuples, Array, record patterns, parameter destructuring,
  optional fields, nullary functions, structural `==`, eq-constrained polymorphism.

## Consequences

- Records are slower than JS until unboxed layouts land.
- Non-tail recursion over long lists can overflow in Bun's cold wasm (about 5000–8000
  frames) where JS does not. This affects users, not only the oracle. Tail calls do not.
- Core adds a second lowering path until JS/TS migrate to it.
- The wasm export API differs from the JS backend's (item 7).

## Alternatives rejected

- **`stringref`.** Node needs a flag and Bun cannot parse it.
- **Runtime shape interning.** Spread never creates a shape, so static shapes suffice.
- **Dictionaries for eq.** Descriptors reuse the tables `show` and `compare` need.
- **Numbers as `i31`.** Numbers are `f64`; `i31` cannot hold them.
- **`anyref` at the host boundary.** About 10 ns per call on Node and 21 ns on Bun, against
  0.24–2.9 ns for `externref`.
- **`Features.All`.** It enables compact-imports, which both runtimes reject.
- **Several rec groups.** Same-shaped types in different groups merge, and
  `binaryen.parseText` rejects them. The singleton group in item 3 is the one exception.
