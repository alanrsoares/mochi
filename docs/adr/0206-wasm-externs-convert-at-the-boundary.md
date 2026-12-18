# 0206 — Wasm: externs convert records, variants, arrays and bools at the boundary

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0175](0175-wasm-show-str-and-externs-as-imports.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [semantics](../semantics.md), issue #214 (Stage 2)

## Context

ADR 0175 imports an extern as a wasm function when it takes numbers and
strings and returns a number, a bool or a string. A bool parameter was a
diagnostic, because JS would get 0 or 1 and not `true` or `false`.

After ADR 0204 and ADR 0205, the last gap in the compiler graph on wasm was
`readFile : string -> Result<string, string>`. User programs have the same
need: a host function that returns an `Option`, a `Result` or a record.

ADR 0180 already converts records, variants and arrays to and from the JS
backend's values, for exports.

## Decision

1. **An extern converts at the boundary.** When every struct type that an
   extern's signature reaches converts (ADR 0180), the extern is imported
   with `externref` for each record, variant or array. The call converts
   each such argument to the JS value, and converts such a result from the
   JS value. The converters are the ones that exports use, one pair per
   struct type.
2. **A bool argument is a JS boolean.** The call boxes it with the host's
   `boxBool`. A bool result stays the `i32` that JS gives for `true` and
   `false`.
3. **Numbers and strings do not convert.** They keep their wasm types
   (`f64`, `externref`), so a scalar extern costs what it did before.
4. **What does not convert stays a diagnostic.** A `Set`, a `Map`, a closure
   and a record with an optional field do not convert, as for exports.

## Consequences

- Every module of the compiler graph builds on wasm when its own exports
  are left out (the census counts 0 unique gaps).
- An extern that a program calls in a loop pays one conversion per call for
  its struct values. A scalar extern pays nothing.
- `test/wasm-emit.spec.ts` checks Result, Option, record, array and bool
  values across an extern against the JS backend.
