# 0212 — Wasm: a lazy `List` is a variant of thunks, and its literals and switches lower to helpers

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0080](0080-collection-literals.md),
  [ADR 0186](0186-wasm-unit-and-nullary-functions.md),
  [ADR 0198](0198-wasm-prelude-name-hygiene.md),
  [ADR 0211](0211-wasm-dict-is-a-string-keyed-map.md),
  [semantics](../semantics.md), issue #214 (Stage 2)

## Context

On JS a `List` is an iterable over a generator (ADR 0080). Nothing computes
until a pull, an element of `@{...}` computes when a pull reaches it, and
each read runs the generator again. A lazy switch pulls only as many
elements as an arm needs. Wasm has no generators.

## Decision

1. `arrays.mochi` declares
   `type WasmList_<a> = | WasmNil_ | WasmCons_(a, WasmList_<a>) | WasmLazy_(() -> WasmList_<a>)`.
   Before mono, each `List<a>` in the span table and the schemes is
   `WasmList_<a>`, as a `Dict` is a `Map` (ADR 0211). `collectTypes` takes
   the generic variants that the helper source declares.
2. `__wasm_lforce` forces a list in a loop. A thunk gives a list that may
   be lazy again, so a long chain of forces needs no stack.
3. The `List.x` names and the globals `range`, `iterate`, `repeat`, `take`,
   `takeWhile`, `drop`, `fromArray` and `toArray` resolve to helpers
   `__wasm_List_x`. `concat` and `++` on lists resolve to
   `__wasm_List_concat`.
4. Before mono, `lowerLists` rewrites:
   - `@{a, ...s}` to `List.lcons(() => a, List.lspread(() => s,
     List.empty))`, so a spread computes when a pull reaches it;
   - a lazy switch to a `let` of its scrutinee, then per arm a `let` of
     `List.lbuf(n, l)`, the list with its first `n` cells forced once, and
     an array switch on `List.lpull(n, l)`, the first `n` elements. A later
     arm and the rest read the forced cells. `@{p, q, ...r}` pulls 2,
     `@{p, q}` pulls 3, and `r` is `drop(2, l)`. A pull forces no cell past
     the `n`th;
   - `a ++ b` on lists to `List.concat(a, b)`.
   The new nodes take spans that end before they start, inside the node's
   span. No source node has such a span, and a generic function's span
   table holds them. The emitter types them from the literal's or the
   scrutinee's type.
5. The helper statements go through `unpattern`, so a nullary lambda or
   call in a helper takes a unit, as in a program (ADR 0186).

## Consequences

- `examples/example.mochi` agrees with the JS backend.
- Each read of a list computes its elements again, as on JS. One switch
  computes each element that its arms pull once, as on JS, where the
  switch buffers them (amended after the PR #257 review).
- One difference stays: on JS a second read of a switch's rest gives only
  the elements that the switch pulled. On wasm it gives the whole rest.
- `==`, `compare`, `show` and the boundary on a `List` are diagnostics: the
  variant holds a function.
- The JS backend bound no name in a lazy switch's name arm (`| other =>`).
  It now binds the whole list, as a rest `@{...other}` does.
