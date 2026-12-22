# 0238 Wasm: unit, collection order and lifted local lambdas

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0186](0186-wasm-unit-and-nullary-functions.md), [ADR 0193](0193-wasm-structural-compare-and-sort.md), [ADR 0210](0210-wasm-generic-local-lambdas-move-to-top-level.md), [ADR 0226](0226-wasm-native-show.md)

## Context

`docs/semantics.md` listed programs that the JS backend runs and the wasm
backend rejected or read in another way:

- Unit had the representation of a bool. A value that held `()` could not
  cross to JS or go to `show`, because it would arrive as `false`.
- `compare` and `Array.sort` rejected a `Set`, a `Map` and a variant with its
  own `@tag` key.
- A generic local lambda that captures a local could not be used at two types.
- A present optional field of type `unit` read as `Some(())`. On JS it reads as
  `None`.

## Decision

1. **Unit has its own value type in the emitter.** It is still an `i32` 0 in
   the module, but it crosses to JS as `undefined` through `mochi:host.unit`.
   An export with a unit result has no wasm result, which JS reads as
   `undefined`. A present optional unit field reads as `None`.
2. **`compare` reads the members of a `Set` or `Map` in sorted order**, as the
   JS `_compare` does, and orders a variant with its own tag key by that key.
   `show` prints a `Set`, a `Map` and a `List` as the JS `show` does.
3. **A capturing lambda moves to the top level too.** When its uses need two
   types, `hoistIn` adds each capture as a leading parameter, and each
   reference passes the captures. Monomorphization then makes one copy per
   type. A lambda with one type stays a closure.
   A capture whose name an inner binder reuses goes by an alias, so a call
   under that binder passes the captured value.
4. **Functions stay out.** `==`, `compare` and `show` on a function are still
   diagnostics: JS compares identity and prints source text, and neither has a
   stable wasm form.

## Consequences

- A `Dict` is a `Map<string, v>` in wasm (ADR 0211), but JS compares and shows
  it as a record. A program that names `Dict` gets a diagnostic for `compare`
  or `show` on a string-keyed map.
- The comparison of two collections selects the next least member at each
  place. Two large collections with a long equal prefix take quadratic time.
- A module that sends unit to JS has one more import.
