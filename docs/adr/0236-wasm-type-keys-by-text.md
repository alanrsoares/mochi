# 0236 — Wasm: look a type up by its text, do not walk it again

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0232](0232-wasm-interned-type-scan.md), [ADR 0233](0233-wasm-separate-compilation-route.md), issue #288

## Context

ADR 0232 interns each distinct type node, but it still walks every repeat to
find that it is one: 837,574 visits for 26,514 distinct nodes, each with a
persistent `Map` lookup. The rest of the emitter did not use the result. The
signature of each function, and each partial application of a function used as
a value, made the keys (`tyKey`) of all its types again. The self-host graph
spent about 0.75 s in the walk and 0.65 s in those keys.

Issue #288 proposed to hash-cons types where inference makes them.

## Decision

1. **The scan finds a repeat by its text.** `internTy` looks up `tyRepr` of a
   type before it walks the type. A repeat costs one text and one lookup. The
   stamps, and so the order of the outputs, do not change.
2. **The scan answers for its types.** `scanAll` returns `keyAt`, the key of
   any type it met. `repIn` reads it, and falls back to `repOf` for a type that
   the scan did not meet.
3. **A signature comes from the arrow types.** `arrowsOf` looks up the full
   function type once. Each arrow's result is the next arrow, so the
   parameters, the result and the partial applications need no more keys.
4. **A type that names no alias is not copied.** The pass that replaces
   `Dict`, `List`, `Task` and the extern types rebuilt all 255,637 span types.
   `mentions` now keeps a type that names none of them.
5. **Types are not hash-consed in inference.** A canonical type needs a walk of
   each type that inference makes, and that walk is most of the cost that is
   left. It would also change inference for the JS and TS backends, which do
   not need it.

## Consequences

- A cold build of the self-host graph takes 17% fewer instructions (117 G to
  97 G), and about 4.5 s, from 6.0 s, on the same machine. The bytes of the
  self-host graph, the examples and the conformance corpus are unchanged.
- `distinctTys` still makes the text of every span type, about 0.4 s.
