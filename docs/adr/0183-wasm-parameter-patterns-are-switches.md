# 0183 — Wasm: parameter patterns are switches

- **Status:** Accepted
- **Date:** 2026-12-17
- **Refs:** [ADR 0168](0168-wasm-closures-and-monomorphization.md),
  [ADR 0177](0177-wasm-modules-link-into-one-module.md),
  [ADR 0182](0182-wasm-tuples-are-records-of-positions.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

A lambda parameter can be a record pattern, `({ a, b }) => …`, or a tuple
pattern, `((a, b)) => …`. The parser also lowers `let (a, b) = e in body`
to a lambda with a tuple parameter, applied to `e`. The wasm emitter took
only named parameters, and 21 of the 37 compiler module graphs failed on a
parameter pattern.

`freeRefs` also counted only named parameters as bound. So the linker could
rename a name that a parameter pattern binds to a top-level name of the same
module.

## Decision

1. **A pre-pass removes parameter patterns.** Before monomorphization,
   `unpattern` (`lift.mochi`) gives each record or tuple parameter a fresh
   name, `$p<start>_<index>`, which no identifier can spell. The lambda's
   body becomes a `switch` on that name with one arm, the parameter's
   pattern. Mono, lift and the emitter see only named parameters.
2. **Types come from the lambda.** The lambda keeps its span, so its
   inferred type types the new parameters, and the pattern binds by the
   record and tuple layout (ADR 0182). The new nodes take an empty span,
   which the span table has no type at, so a lookup there fails and does not
   find a wrong type.
3. **A pattern's names are bound.** `freeRefs` counts every name that a
   parameter binds, so the linker, mono and lift do not rename them.
4. **Labeled parameters stay diagnostics.** `~k` and `~k = e` fold into a
   record at the call site (ADR 0098), which is a separate slice.

## Consequences

- `test/wasm-emit.spec.ts` ("parameter patterns agree with the JS backend")
  checks record and tuple parameters, `let (a, b) =`, nested and mixed
  patterns, a pattern lambda passed to `map`, one that captures, and a
  pattern name that shadows a top-level name in a graph.
- No compiler module graph fails on a parameter pattern now.
- A parameter pattern cannot fail to match, because it holds only names, so
  the one-arm `switch` needs no fallback.

## Alternatives rejected

- **Parameter patterns in the emitter.** `fnOf` and `liftFns` would each bind
  a pattern's names from a parameter local. The `switch` path already does
  that.
