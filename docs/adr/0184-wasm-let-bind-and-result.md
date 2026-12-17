# 0184 — Wasm: `let?` is a switch, `Result` has helpers

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0079](0079-generic-let-question-bind.md),
  [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0182](0182-wasm-tuples-are-records-of-positions.md),
  [ADR 0183](0183-wasm-parameter-patterns-are-switches.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

After parameter patterns (ADR 0183), the parser's own wasm blockers were
`let?` (six "unsupported expression" sites) and calls to `Result.map` and
`Result.flatMap` (51 in the parser, lexer and plugins). Inference writes
`Option` or `Result` into each `let?` node (ADR 0079), so the monad is known
after type checking.

## Decision

1. **`let?` lowers to a `switch`.** The ADR 0183 pre-pass rewrites
   `let? p = v in b` to `switch v { | Some(p) => b | None => None }` or
   `switch v { | Ok(p) => b | Err($e) => Err($e) }`. `p` becomes a pattern:
   a name, a tuple or a record. The new `None` and `Err($e)` take the
   `let?`'s span, which has the result type, so the emitter picks the
   right instance of the generic variant (ADR 0170). `let!` (`Task`) stays a
   diagnostic.
2. **The linker sees through `let?`.** `freeRefs` and `mapChildren` handle
   `ELetBind`, so a reference inside a `let?` is renamed to its linked name
   (ADR 0177), and the names that `p` binds are bound.
3. **`Result.x` resolves to a helper.** `arrays.mochi` gets
   `__wasm_Result_map`, `mapErr`, `flatMap`, `unwrapOr`, `isOk` and `isErr`,
   as `Option` has (ADR 0176). A helper rebuilds an `Err` that it passes on,
   because `Result<a, e>` and `Result<b, e>` are two struct types.

## Consequences

- `test/wasm-emit.spec.ts` ("let? and Result agree with the JS backend")
  checks `let?` on `Result` and `Option`, with name, tuple and record binds,
  nested and piped, each `Result` member, and a `let?` that calls another
  module's function where both modules have a top-level `k`.
- The slice found a bug in ADR 0182: closure conversion did not walk into a
  tuple literal, so a lambda inside one stayed unlifted. `lift` now does.
  "tuples agree with the JS backend" covers it.
- The parser's own diagnostics drop from 14 to 7. The rest come from the
  plugin hooks in its signatures: `parse` and `parseWith` take hooks whose
  types reach `infer/types.mochi` and its `Map`s.

## Alternatives rejected

- **Call the helpers from `let?`.** `let? p = v in b` as
  `Result.flatMap(p => b, v)` needs a closure per bind, and a lifted
  function per `let?`. A `switch` needs neither.
