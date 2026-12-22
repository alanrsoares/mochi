# 0246 The checker has one collector per rule

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** follows [ADR 0245](0245-a-node-has-one-printed-form.md); [ADR 0004](0004-multi-error-diagnostics.md); [ADR 0056](0056-language-loops.md); [ADR 0243](0243-one-inference-entry-and-shared-walks.md)

## Context

`check/check.mochi` had 1840 lines. Most rules were written twice: one function
returned the first error and one returned all of them. `checkWith` and
`checkAllWith` then listed the rules in the same order, by hand.

Each rule also had its own walk over expressions. The match walk and the loop walk
did not visit the default of a labelled parameter, so these programs passed:

```mochi
type T = | A | B
let f = (t, ~n = switch t { | A => 1 }) => n   // `B` is missing
let g = (~n = loop (a = 1, a = 2) { a }) => n  // `a` is there twice
```

## Decision

1. **A rule has one function, and it collects every error.** `checkWith` returns
   the first error of `checkAllWith`, so the two cannot disagree.
2. **The rules are in four modules**, each with one export: `name-rules`,
   `type-rules`, `loop-rules` and `match-rules`. `check.mochi` runs them in order
   and builds the constructor registry.
3. **The walks use `children` from `ast/walk.mochi`.** A rule writes an arm only for
   a node that changes its answer. `typeChildren` and `stmtExprs` are new there.

## Consequences

- A `switch` or a `loop` in a parameter default is now checked. A program that
  passed because of this gap can now fail to compile.
- `check` does the work of every rule before it returns the first error. A valid
  program always did that work.
- When one expression breaks a rule more than once, the first error can be a
  different one, because the order is now the order of the collector.
