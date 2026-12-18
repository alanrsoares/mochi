# 0202 — JS: a self tail call is a loop

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0147](0147-function-tail-match-statements.md),
  [ADR 0149](0149-saturated-direct-calls.md),
  [ADR 0200](0200-js-backend-agrees-with-wasm.md),
  [semantics](../semantics.md)

## Context

On wasm, a call in tail position does not grow the stack. On JS it did:
engines do not eliminate tail calls. So a function that recurses through
its own tail, such as a lexer's `go` or an accumulator fold, overflowed
the JS stack on a long input. On wasm the same program ran. Only
`loop`/`recur` was stack-safe on both backends.

A loop is also faster than a call on JS. It does not allocate a frame,
and the engine optimizes it as one function body.

## Decision

1. **Codegen rewrites a self tail call to `recur`.** Before it emits a
   program, codegen finds each `let f = (a, b, …) => body`, at the top
   level or in a `let … in`. When `body` calls `f` in tail position with
   all of its arguments, the body becomes
   `loop (a = a, b = b, …) { body' }`. In `body'`, each such call is
   `recur(…)`. Tail position is a ternary branch, a `let … in` body, the
   last expression of a `do`, or a `switch` arm body.
2. **A loop with identity inits declares nothing.** The parameters are
   already the loop variables. The function body is `while (true)`, and
   a `recur` assigns the parameters.
3. **The rewrite applies only where the loop is cheaper than the call.**
   It does not apply when:
   - a parameter is not a plain name (a destructured parameter);
   - a parameter is named `f`;
   - the loop would need the step protocol (a guarded arm, or an arm
     that the statement form cannot lower). The step protocol allocates
     per iteration;
   - the call is under a binder that shadows `f` or a parameter. That
     call stays a call, and the other calls still become `recur`.
4. **Other calls do not change.** A call that is not in tail position,
   a call with fewer arguments, and mutual recursion stay calls.
5. **A bindless catch-all arm of a loop `switch` emits no block.**
   A `recur` with more than one argument emits its temps without a
   block of its own. The seed lint allows parameter assignment.

## Consequences

- A self tail call that the rewrite takes is stack-safe on JS and on
  wasm. A call that it leaves, such as one in a `switch` with a guarded
  arm, can still exhaust the JS stack: use `loop`/`recur` there. Mutual
  recursion is stack-safe on wasm only.
- A lambda made in an iteration keeps that iteration's parameters, as
  in a written `loop` (ADR 0200).
- The rewrite is in codegen, after the checker. The checker rule that
  a binding must not shadow a loop parameter does not see the loop, so
  the rewrite does not descend under such a binding (item 3).
- The test `a self tail call is a loop (ADR 0202)` in
  `codegen.spec.mochi` pins where the rewrite applies.
  `test/examples.spec.ts` runs a million-deep self tail call, and the
  oracle compares it with wasm.
