# 0288 The shape of an alias comes from its own module

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0092](0092-record-alias-index.md)
- **Refs:** [ADR 0106](0106-pin-record-alias-vars.md), [ADR 0107](0107-prefer-printable-record-alias.md), [ADR 0248](0248-the-typescript-backend-has-one-rule-for-a-written-type.md)

## Context

The TypeScript backend finds the name of a record type by the shape of its row (ADR 0092). A
module can print the names of all modules before it, so a graph build merges the aliases of
those modules in one map.

Each module computed the shape of every alias in that map again. The build of the compiler's
command line has 129 modules, and it computed about 104 000 shapes. The cost grew with the
square of the number of modules.

The shape also came from the merged map. When two modules each declared a type `Foo`, the
second `Foo` changed the shape of an alias of the first module that had a `Foo` in it. The
output then had the name of the wrong alias, and `tsc` gave a TS2322.

## Decision

- `aliasShapes` computes the shapes of one module from the aliases in scope there, which is
  the scope that inference uses. `emitTsGraph` merges the shapes as it merges the aliases.
- An alias that is not a record without parameters has the shape `None`. The entry stays in
  the map, so it replaces the shape that an earlier module gave to the same key.
- `emitTsModule` takes the index of names from its caller. It prints the declarations of a
  module with the module's own aliases, so an alias and its declaration always agree.

## Consequences

- The same build computes 10 601 shapes. The table has milliseconds on an Apple M5, as the
  median of 8 processes of each build, in turns.

  | Build as TypeScript | Before | After |
  |---|---:|---:|
  | command line, 129 modules, Bun | 2365 | 1858 |
  | command line, 129 modules, Node | 2566 | 2122 |
  | 10 small modules, Bun | 10.0 | 8.9 |
  | 80 small modules, Bun | 181 | 83 |

- The output of 140 module graphs in this repository is the same, byte for byte.
- When two modules share a type name, the output changes: `module.spec.mochi` has the cases.

## Left

- An alias `One.Foo` counts as `Foo`, also in a module where `Foo` is another type: one that it
  declares, or one that it imports from a third module. A row with the shape of `One.Foo` then
  prints the wrong name there, as before.
- The old build sometimes hid this error by chance: a second shared name gave `One.Foo` a shape
  that no row had, so the row itself printed. Such a graph can now have a TS2322 that it did not
  have before.
