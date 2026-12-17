# 0182 — Wasm: tuples are records of their positions

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0167](0167-wasm-records-slice.md),
  [ADR 0179](0179-wasm-structural-equality.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [ADR 0036](0036-tuple-literal-helper.md), [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

After the constructor clash (ADR 0181), tuples and tuple patterns were the
widest blocker left in the compiler module graphs: 16 of 37 failed on them,
the parser among them. The JS backend erases a tuple to a JS array
(ADR 0036). Inference types it as `TyCon("tuple", elements)`.

## Decision

1. **A tuple is a closed record.** Its labels are its positions, `"0"`,
   `"1"` and on. No identifier can spell them, so no record type shares a
   tuple's key. A tuple type gets the record struct type of those labels.
2. **Literals and patterns lower to records.** `(e1, e2)` is emitted as the
   record literal `{ "0": e1, "1": e2 }`, and `(p1, p2)` as the record
   pattern of those labels. Equality (ADR 0179) needs no change.
3. **An export converts a tuple to a JS array.** The converter to JS starts
   from a JS array, not an object, and sets each position as a key. The
   converter from JS reads each position as a key, which a JS array answers.

## Consequences

- `test/wasm-emit.spec.ts` ("tuples agree with the JS backend") checks
  literals, nested tuple patterns, a tuple in `Option`, a 12-element tuple,
  `==`, and tuples across the export boundary, against the JS backend.
- No compiler module graph fails on a tuple now.
- `let (a, b) = e in …` and a lambda with a tuple parameter are still
  diagnostics. Both are parameter patterns, the next slice.
- A record struct's fields are in sorted label order, so a tuple of more than
  ten elements stores `"10"` before `"2"`. Only the converter to JS sees the
  order, and a JS array set by index does not depend on it.

## Alternatives rejected

- **A separate tuple struct kind.** Layout, literals, patterns, equality and
  converters would each need a tuple case next to the record case, for the
  same struct.
- **Labels `$0`, `$1`.** An identifier can start with `$`, so a record could
  spell a tuple's key.
