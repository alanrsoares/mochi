# 0248 The TypeScript backend has one rule for a written type

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** follows [ADR 0247](0247-a-module-is-typed-once.md); [ADR 0042](0042-enclosing-letters-scope.md); [ADR 0092](0092-record-alias-index.md); [ADR 0106](0106-pin-record-alias-vars.md); [ADR 0164](0164-ts-emit-casts-for-generic-calls-and-guards.md)

## Context

`codegen/typescript.mochi` had 1495 lines and 25 exports. Nine of the exports
were used only by its spec. The `.d.ts` backend used 13 of the others and put
the parts together again by itself. The two copies had different results:

- The `.ts` backend did not export an opaque type. A module that imported one was
  a TS2459 in `tsc`. The `.d.ts` backend did export it.
- Two walks over expressions, for the empty collections and for JSX, had their own
  list of node kinds. Both left out the default of a labeled parameter. JSX in a
  default had no `@jsx` pragma, and an empty map there had no type.

The declaration file of a JS host had two faults of its own. It named the opaque
types of the graph and did not import them (TS2304). A host function with no
argument had a parameter of type `undefined`, so the emitted call `make()` was a
TS2554. The test that checks a graph with `tsc` skipped declaration files.

## Decision

1. **A type is written only where each of its variables has a letter.** One
   function, `nameable` in `ts-hooks.mochi`, answers this for parameters, empty
   collections, scrutinees, casts and `let` values. Before, four functions did.
2. **Each part answers one question, for both backends.** `ts-decls` prints a
   `type` statement, `ts-bindings` the type of a binding, `ts-aliases` picks the
   name of a record type, and `ts-names` lists the names that a file needs.
   `ts-externs` declares JS hosts and `ts-hooks` answers codegen.
   `typescript.mochi` puts the file together, and it exports `emitTsModule` only.
3. **A `.d.ts` gives the declaration printer a function that renames types.** It
   qualifies imported names (ADR 0046) with it, and does not rebuild declarations.
4. **The walks use `children` from `ast/walk.mochi`.** A new node kind is then a
   compile error in one place.
5. **A host declaration file imports the types it names**, as a module does. A
   `unit` parameter that is alone in its call is optional, because `f()` passes no
   argument and `f(())` passes `undefined`.
6. **A host is declared with the calls that it takes.** An uncurried host has one
   signature with all its parameters. It had an overload for each grouping
   (ADR 0037), but only the `_curry` wrapper in the emitted code takes a part of
   the arguments. Runtime helpers are wrapped already, so they keep the overloads.

## Consequences

- The emitted code of 1432 programs changed in seven. Each of the seven now
  exports an opaque type.
- In a `.d.ts`, the comment of an opaque type is on the type. It was on the
  constant that makes the type unique, where an editor does not show it.
- `test/build-emit-ts.spec.ts` checks declaration files too.
- `emitTsModule` reads the prelude tables itself, as `compile.mochi` does. Its
  callers pass six values. They passed thirteen.
