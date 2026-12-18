# 0198 — Wasm: prelude name hygiene

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0169](0169-wasm-arrays.md),
  [ADR 0177](0177-wasm-modules-link-into-one-module.md),
  [ADR 0181](0181-wasm-constructors-link-per-module.md),
  [ADR 0184](0184-wasm-let-bind-and-result.md),
  [ADR 0197](0197-wasm-complete-tree-walks.md)

## Context

Link gives each dependency's top-level names the prefix `stem:index.`. The
entry keeps its names, so its exports keep theirs. A dependency's reference
to a prelude name, such as `map`, has no binding in its module, so link
left it bare. When the entry defined `map`, the linked program bound the
dependency's `map` to the entry's function. JS gave `[2, 4]` and wasm gave
`[0]`.

The helpers in `arrays.mochi` and `strings.mochi` compile with the program.
They call `floor`, `ceil`, `Some`, `None`, `Ok` and `Err`. A program that
defined `floor` or `ceil` changed `Array.take`, `Array.drop` and
`Array.sort`. A program that defined a function `Some` made a module that
did not validate.

The `let?` rewrite made `None` and `Err` references, which a program name
could bind too.

## Decision

1. **A prelude reference has its own spelling.** `prelude:x` means the
   prelude's `x`. No identifier can spell it, so no program name binds it.
2. **Link spells a dependency's prelude references so.** In a dependency, a
   bare name that its module does not bind is the prelude's. A namespace,
   such as `Array` in `Array.length`, keeps its name. The entry keeps its
   bare references, so a single file and a graph compile the same way.
3. **Mono spells the helpers' prelude references so.** Before it walks the
   helpers, mono renames each name they do not define. The `let?` rewrite
   makes its `None` and `Err` in the same spelling.
4. **A prelude spelling resolves only in the prelude.** Mono resolves
   `prelude:x` to the helper of `x` and ignores the program's names. The
   emitter reads `prelude:x` as an unbound `x`: a constructor, `floor`,
   `ceil`, `abs`, `compare`, `show` or `pi`. No binding or extern shadows
   it.
5. **The runtime helpers see no program extern.** `runtime.mochi` calls
   `floor` and `abs`, so an extern of those names must not bind them.
6. **The entry keeps bare names.** Its exports need them, and so do its
   diagnostics. A name in the entry that shadows a prelude name binds only
   the entry's own references, as in JS.

## Consequences

- Two oracle cases and two module graph cases guard the fixes.
- A diagnostic names `x`, not `prelude:x`.
- The JS backend has the same capture for a program function named `Some`:
  `let Some = (x: number) => x + 1` makes `Array.head([5])` give `6`,
  because the inlined runtime calls the program's `Some`. Wasm gives
  `Some(5)`. That is a JS issue, outside this ADR, so the oracle has no case
  for it.
