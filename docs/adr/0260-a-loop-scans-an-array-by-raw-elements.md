# 0260 A loop scans an array by raw elements

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0255](0255-a-loop-scans-a-string-by-raw-characters.md) (it rejected `Array.get`)
- **Amended by:** [ADR 0261](0261-a-guarded-loop-arm-falls-through.md) (guards, and a `_` for both sides)
- **Refs:** [ADR 0140](0140-scalar-tail-switch-recur.md), [ADR 0202](0202-js-self-tail-calls-are-loops.md), [ADR 0251](0251-benchmarks-compare-with-handwritten-js.md)

## Context

`switch Array.get(i, xs)` in a loop is the usual way to walk an array, and the most
common scan in the compiler's own code. It made an `Option` for each element, and took
about 9x the time of handwritten JavaScript on Bun and 8x on Node.

ADR 0255 left it out, because an element can be any value, so no value can stand for
`None`. A bounds test needs no such value.

## Decision

In a loop tail with a `recur`, a `switch` on `Array.get(i, xs)` prints as a bounds test.
The arms over `Some` match the raw element, and the body for `None` is the `else`:

```js
if (Number.isInteger(i) && i >= 0 && i < xs.length) {
  const $loopMatch = xs[i];
  …
} else { return sum; }
```

This applies when:

- the index and the array are names, as in ADR 0255;
- no arm has a guard;
- each arm is `None`, `_` or `Some(p)`, with any pattern `p`. An arm that names the whole
  `Option` needs the `Option`;
- a `_` does not take both `None` and an element.

`rewriteLoops` in `loops.mochi` does this before it asks if the loop needs the step
protocol. `Some(Circle(r))` becomes the flat pattern `Circle(r)`, so its loop needs no
steps, and a self tail call with such a pattern is now a loop. Both backends do this. The
wasm backend does not change.

## Consequences

- The scan takes about 1.6x the time of handwritten JavaScript on Bun and 1.0x on Node.
- More self tail calls do not grow the stack.
- A guard keeps the `Option`. The TypeScript backend also types a guarded switch by the
  type at the scrutinee, which is the type of the `Option`.
- `test/scan.spec.mochi` checks the values and the forms that must not change.

## Rejected

- Printing the body of a shared `_` twice, once for each side: nested switches would
  double the output at each level.
- The same rewrite outside loops: the output is longer, and one read is cheap.
