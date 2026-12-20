# 0213 — Wasm: every local `let` gets a unique name before any rewrite

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0067](0067-local-recursion.md),
  [ADR 0197](0197-wasm-complete-tree-walks.md),
  [ADR 0210](0210-wasm-generic-local-lambdas-move-to-top-level.md),
  [ADR 0212](0212-wasm-lazy-list-as-a-variant-of-thunks.md), PR #257

## Context

Lift and mono find a local recursive group (ADR 0067) from the tree as it
is: adjacent local lambdas, split at a repeated name (ADR 0197). Rewrites
before them change that adjacency. Eta-expansion turns a constructor
reference into a lambda, which then joined the group before it. Hoisting
(ADR 0210) removed a repeated name, which joined two groups. In both cases a
reference that inference resolved to an outer binding then resolved to a
group member, and the program computed a different value. The first fixes
kept each boundary in place by hand: an eta lambda ended a group, and the
first member of a group after a group never moved. The second fix left a
generic lambda at such a boundary as a diagnostic.

## Decision

1. Before `lowerLists`, `uniqueLocals` renames each `let … in` binder and
   its references to `name$<binder start>`. It resolves names with
   inference's scopes: a local lambda sees its adjacent group, any other
   initializer does not see its own name, and a parameter, pattern or loop
   name hides an outer local of that name.
2. Only `let … in` binders get new names. A parameter, pattern or loop name
   never joins a group, so a merged group cannot capture it. Labeled
   parameters keep their names, as calls name them.
3. Group boundaries no longer carry meaning after the pass: a rewrite may
   join two groups, and the only change is that names nobody references
   come into scope. The two hand-kept boundaries are removed.

## Consequences

- A generic local lambda moves to top level wherever it is (ADR 0210).
- A new rewrite before lift need not keep group boundaries.
- A diagnostic that names a local shows its unique name.
