# 0249 A wasm lowering types the nodes it makes

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** follows [ADR 0241](0241-wasm-emitter-is-a-stack-of-passes.md) and [ADR 0243](0243-one-inference-entry-and-shared-walks.md); [ADR 0168](0168-wasm-closures-and-monomorphization.md); [ADR 0212](0212-wasm-lazy-list-as-a-variant-of-thunks.md); [ADR 0221](0221-wasm-map-set-hash-index.md)

## Context

`wasm/lift.mochi` had 1185 lines and 14 exported functions. Closure conversion was
less than half of it. The rest rewrote surface syntax: patterns in parameters,
`let?`, pipe placeholders, collection literals, lazy switches and constructors used
as values.

A rewrite makes nodes that inference did not type. `lift.mochi` gave each such node
a numbered span, for example `synSpan(sp, 12 * i + 8)`. `lower.mochi` typed the same
spans, with the same numbers written again. A change to a rewrite was correct only
if the reader found the other file and changed its numbers too.

Closure conversion had its own switch over all node kinds, 195 lines long, because
it carries state from one child to the next and `mapChildren` cannot. The scope rules
(what a parameter, pattern or loop binds, and where) were written four times: in
`freeRefs`, `uniqueLocals`, `callLifted` and `lift`.

## Decision

1. **The module that makes a node also types it.** Each lowering has one function
   that rewrites and one that gives the types: `lowerCollections` and
   `collectionTys`, `unpattern` and `unpatternTys`, `etaCtors` and `etaTys`. The
   span numbers are private to the module.
2. **`scopedChildren` in `ast/names.mochi` holds the scope rules.** It gives each
   child of an expression and the names that the expression binds in it. `freeRefs`,
   `uniqueLocals` and closure conversion use it. A group of adjacent local lambdas
   spans more than one expression, so a caller takes it apart with `localGroup`
   first.
3. **`withChildren` in `ast/walk.mochi` puts children back.** A pass that carries
   state maps the children itself, then rebuilds the node. `mapChildren` keeps its
   own switch: with `mapChildren` written as `withChildren` over `children`, the
   largest wasm build was about 4% slower.
4. **`lift.mochi` holds closure conversion only**, and exports `liftProgram`.
   `closures.mochi` finds which functions are used as values itself.

## Consequences

- The JS and TypeScript of 1475 programs did not change. The wasm bytes of the 91
  golden modules and of the self-hosted compiler did not change.
- A spec checks that each node with a numbered span has a type. Before, a missing
  type showed only when a test program used the node.
- `mono.mochi` puts moved children back by position. It searched for them by
  structural equality before.
