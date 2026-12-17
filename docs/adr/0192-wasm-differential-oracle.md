# 0192 — Wasm: a differential oracle over the runtime corpora

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0105](0105-bootstrap-conformance-oracle.md),
  [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [ADR 0178](0178-wasm-top-level-values-are-globals.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214) (Stage 1)

## Context

Stage 1 of #214 asks that `test/examples.spec.ts` and the runtime cases in
`test/conformance/` run on JS and on wasm, with the same result. Until now,
wasm agreed with JS only through per-feature tests in
`test/wasm-emit.spec.ts`. No test ran the shared corpora on both backends.

The issue says "stdout must match". The corpora do not print. A conformance
`runtime` case pins the values of named top-level bindings. The programs in
`test/examples.spec.ts` are read through `compileAndEval`, also by name.

A wasm module cannot export a top-level value (ADR 0178 item 5). It can
export a function, and the function's result crosses as the JS backend's
value (ADR 0180).

## Decision

1. **The oracle compares named top-level values.** `test/wasm-oracle.spec.ts`
   compiles each case on both backends. The JS side reads the named bindings
   from the evaluated module. The wasm side gets one nullary export per name,
   `export let __oracle_<name> = () => <name>`, appended to the source, and
   calls it. The values must be deeply equal, with `Object.is` on numbers, so
   `-0` and `NaN` must agree too. A top-level `bool` crosses as `0` or `1`.
2. **The corpus is the shared runtime corpora.** It holds every `runtime`
   case of the conformance manifest, the `examples/` programs that
   `test/examples.spec.ts` runs, and the inline programs of that file that run
   to a value. A program that the JS test drives with host callbacks or
   JS-only values gets a Mochi driver: the same calls, as a top-level `out`.
   A module graph builds in a copy of its directory, with its exported values
   made plain lets.
3. **Each case ends in one of three classes.** *Agree*: wasm compiles, runs,
   and every value equals the JS value. *Capability*: the wasm compile returns
   only `wasm: unsupported …` diagnostics. *Mismatch or crash*: wasm compiles,
   and a value differs or the run traps. Any other compile error is a
   mismatch too.
4. **An allowlist pins the capability cases.** The spec maps each such case
   to a substring of one of its diagnostics. A case that is not listed must
   agree. A listed case must still get a diagnostic with its text, so a fix
   that makes it agree fails the test until the entry goes. A mismatch always
   fails.
5. **A gap is marked.** An entry whose feature is inside the Stage 1 subset
   has a `// gap:` comment. The gaps are the work list for the next slices.
6. **When JS breaks a rule of `docs/semantics.md`, JS is fixed.** The JS
   backend is the reference for what the semantics do not say. Where a rule
   says more, a JS miscompile is a bug like a wasm one.

## Consequences

- The oracle runs 49 cases in about 1.5 s, so it stays in `bun run check`.
  24 agree, 25 get a capability diagnostic, and none mismatch.
- The first run found one mismatch, in the JS backend. A loop lowers to
  `while (true)` with its parameters as `let`s, and `recur` assigns them. A
  JS closure made in the loop body captures the binding, so it saw a later
  iteration's value. `docs/semantics.md` says that a lambda captures by value.
  Now, when a closure in the body names a parameter, the parameters are
  `$`-named `let`s and each iteration binds them as `const`s. Other loops emit
  the same code as before.
- The first run also found three cheap gaps, which are fixed: the prelude's
  `square`, `sqrt`, `add`, `sub`, `mul`, `min`, `max` and `negate`; the pipe
  placeholder `_` (ADR 0153); and a call of a field of a top-level record.
- Three gaps stay: `compare` and `Array.sort` on records and variants,
  `Array.dedupeBy`, and an exported function that is generic only in its
  result. *(Amended 2026-12-18.)* All three are now fixed (ADR 0188 item 6,
  ADR 0189 item 4, ADR 0193), so 27 cases agree and 22 get a capability
  diagnostic. The prelude's `pi` is now an `f64.const` of `Math.PI`, and
  `capitalize` a string helper that upper-cases the first code unit through
  the `toUpper` host import. `test/wasm-emit.spec.ts` ("prelude pi and
  capitalize agree with the JS backend") checks both.
- 11 cases use optional record fields (ADR 0098). The subset lists open,
  closed and spread records only, so these are not marked as gaps.
- The values are compared, not stdout. A program that prints through an
  extern is out of the subset (no user FFI), so stdout adds no case yet.

## Alternatives rejected

- **Compare stdout through an `env.print` import.** No corpus program prints,
  so each case would need a rewrite to print its values, and the printed text
  would compare less than the values do.
- **Pin a per-case expected value for wasm.** The conformance and examples
  specs already pin the JS values. The oracle compares the two backends, so a
  JS change cannot leave it stale.
