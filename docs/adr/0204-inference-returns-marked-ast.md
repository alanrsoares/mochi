# 0204 — Inference returns the marked AST; it does not mutate it

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0079](0079-generic-let-question-bind.md),
  [ADR 0175](0175-wasm-show-str-and-externs-as-imports.md), issue #214 (Stage 2)
- **Supersedes:** the AST mutation of ADR 0079 (`setLetBindMonad`) and the
  optional-field mutation in `inferFieldAccess` (`setFieldOptional`).

## Context

Inference decides two facts that codegen needs on the AST node: the monad of
a `let?` (Option or Result, ADR 0079), and whether a field read reads an
optional row field. It wrote them onto the input AST with `set` externs.
The wasm backend has immutable structs and no `set` extern, so `infer.mochi`
could not compile on wasm. The mutation also changed the caller's AST as a
side effect.

## Decision

1. **Inference records decisions in its state.** `Types.St.marks` maps a
   node's span (`start:end`) to `Option`/`Result` for a `let?`, or
   `optional` for a field read.
2. **Inference returns the marked program.** The result has `stmts`: the
   input with the marks applied by one walk (`applyMarks`). With no marks,
   it is the input itself. The input is not changed.
3. **Callers emit from `r.stmts`.** `typedProgramWith`, `compileTsWith`,
   module.mochi's JS, TS and `.d.ts` emission, and the wasm graph use the
   returned statements.
4. **One expression mapper.** `mapKids` moves from codegen to infer.mochi,
   which exports it. It also maps labeled parameter defaults. Codegen
   imports it, and the bootstrap sandbox specs inject it.

## Consequences

- The compiler has no `set` extern left.
- A caller that infers and then emits from its own input AST loses the
  decisions: a `let?` on an Option lowers as Result. The facades above are
  the only emit paths. `infer.spec.mochi` pins that the input stays unmarked.
- Two nodes with the same span share a mark. Only `let?` and field reads
  read marks, and two of them cannot have one span.
