# 0197 — Wasm: complete tree walks and local groups

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0067](0067-local-recursion.md),
  [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0177](0177-wasm-modules-link-into-one-module.md),
  [ADR 0187](0187-wasm-generic-values-per-instance.md),
  [ADR 0195](0195-wasm-labeled-parameters.md),
  [ADR 0196](0196-wasm-map-set-keys-and-literals.md)

## Context

`lift.mochi` has four walks over expressions: `freeRefs`, `mapChildren`,
`children` and `lift`. Link, mono and closure conversion use them. Each walk
had a wildcard arm, and the walks did not agree on the node kinds they saw.
`freeRefs` and `lift` did not see map literal entries. So a map literal in a
closure lost its captures, a generic or prelude call in a map literal kept
no instance, and a dependency's map literal kept unlinked references.

The walks skipped the callee of every call with an `origin`. Only an
operator's callee is the prelude's. A labeled call has the origin
`Some("labeled")`, and link ran before that tag went away, so the callee of
a labeled call in a dependency kept its unlinked name.

A run of adjacent local lambdas is one group (ADR 0067). When two members
had one name, the group mapped the name to the last member. An earlier
member that called itself called the later one.

Mono tested whether a generic name had an instance with the key prefix
`name:`. A linked name is `stem:index.name`, so a value named `geometry`
matched the instances of a dependency `geometry.mochi`.

When `matchTy` could not match a reference's type to its generic type, mono
dropped the reference without a diagnostic.

## Decision

1. **Each walk has one arm per node kind.** `freeRefs`, `mapChildren`,
   `children` and `lift` have no wildcard arm. A new node kind is a
   non-exhaustive `switch`, which is a compile error. The walks now see
   map, list and set literals.
2. **Only an operator's callee is skipped.** The walks skip the callee
   only when the origin is `Some("op")`. The callee of a labeled call is a
   reference that link renames.
3. **A repeated name starts the next group.** A local lambda whose name is
   already in its group starts a new group. In a group, each name means one
   lambda. `localGroup` and mono's `localLetsIn` use this rule. `freeRefs`
   and `callLifted` walk a group from its first member, so each member sees
   the same group.
4. **Mono keeps the instance keys of each generic name.** The map `made`
   goes from a generic name to its instance keys. Mono reads it to find
   whether a name has an instance. No key text is tested.
5. **A failed match is an internal error.** When `matchTy` fails, mono
   reports `wasm: internal error` with the two types. The oracle counts it
   as a mismatch, not a capability.

## Consequences

- Three oracle cases and two module graph cases guard the fixes.
- A local lambda that repeats a name in its group calls itself, as ADR
  0067 says. The JS backend emits such a lambda in an IIFE, where its name
  is the earlier binding. A program that depends on this difference does
  not agree. That is a JS issue, outside this ADR.
- Inference uses the same rule: a repeated name ends the chain that it
  infers as one group. A lambda cannot call a lambda past the repeated name,
  which lift and the JS output cannot do either. Such a call is now a type
  error, or it names an outer binding.
