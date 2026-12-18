# 0210 — Wasm: a generic local lambda that captures nothing moves to top level

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0067](0067-local-recursion.md),
  [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0190](0190-wasm-local-lets-pinned-to-their-use.md),
  [semantics](../semantics.md), issue #214 (Stage 2)

## Context

Inference generalizes a `let … in`, so a local lambda such as
`let id = x => x in id(n) + Str.length(id("ab"))` has two uses at two types.
Mono compiles a generic top-level function once per type: each copy gets its
own span table. A local lambda has no copy of its own. Its nodes have one
entry each in the owner's span table, so one body cannot be typed twice.
ADR 0190 pins a local whose uses agree on one type. Uses at two types stayed
a diagnostic.

## Decision

1. Before mono, a local lambda moves to a new top-level function when its
   type has a type variable and its body names no local but itself: no
   parameter of the owner, no sibling of its group (ADR 0067), no other
   `let`. Its name is `<owner>#loc<start>`, so it takes its owner's place
   (ADR 0200).
2. Each reference to the local in its scope, a recursive one included,
   names the new function. Its scheme quantifies every variable of its
   type, so mono makes one copy per type that a use needs.
3. A local lambda that captures a local stays as it was: lift converts it
   to a closure (ADR 0168). If its uses need two types, it stays a
   diagnostic.

## Consequences

- A capture-free helper, such as `id`, `pair` or a recursive `len`, works
  at any number of types in one function.
- A moved lambda is a direct call, not a closure, so it costs less than a
  lifted one.
- A capturing lambda at two types needs its captures as parameters before
  mono. That is not done: it would add span table entries for each use.
