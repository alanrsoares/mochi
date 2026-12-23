# 0264 A fold owns the arrays in its record or tuple

- **Status:** Accepted
- **Date:** 2026-12-23
- **Extends:** [ADR 0262](0262-a-tail-call-and-a-fold-append-in-place.md)
- **Amended by:** [ADR 0265](0265-an-append-in-a-branch-of-an-argument-is-in-place.md) (the order of the items of two appends)
- **Refs:** [ADR 0254](0254-a-fold-writes-to-its-own-map-in-place.md)

## Context

ADR 0262 made an append in a fold a `push`, but only when the accumulator is the array.
Most folds with state keep the array in a record or a tuple, and they still copied it for
each element:

```
Array.reduce((acc, x) => { ...acc, codes: acc.codes ++ [x] }, { codes: [], n: 0 }, xs)
```

Eleven modules of the compiler have such a fold.

## Decision

A fold owns each array literal in its start value, through records and tuples. For each
one, the callback returns `_push(acc.codes, x)` or `_pushAll(acc.codes, ys)` in that place,
when:

- each tail of the callback gives, in that place, the same array, appends to it, or a new
  array literal. A record tail can take the array from `...acc`;
- every other use of the array is a read of ADR 0253, with no closure between;
- the accumulator, and each part that has the array, is only taken apart, read by field,
  spread into the next value, or returned;
- no value after the append, in the order of the output, reads the array.

`let (done, n) = acc in`, `let s = acc.state in` and a tuple or record parameter give new
names to parts of the accumulator, and the analysis follows them. Each array is decided on
its own, so a fold can own one and copy another.

The callback still makes a new record or tuple for each element. Only the array is shared
between the old value and the new one, and no code can read the old value.

When both the start value and the array argument can have effects, the fold keeps the
helper call `reduce(f, init, xs)`, which evaluates them in source order. This also applies
to a plain array accumulator, which ADR 0262 left as a copy.

## Consequences

Microseconds for 2,000 elements, on an Apple M5:

| Work | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Split into two arrays of a record | 479 | 17 | 2.5 | 390 | 22 | 4.2 |
| Array and counter in a tuple | 821 | 15 | 2.7 | 718 | 20 | 4.5 |

- The time that is left is mostly the new record or tuple for each element.
- These keep the copies: a `Map` or `Set` in a record or tuple; an array with a name in the
  start value; a `switch` that takes the accumulator apart; and an append that a `let`
  names before the tail.
- `test/fold.spec.mochi` checks the values, the forms and the arrays that must not change.
  The strict TypeScript corpus has the same shapes.

## Rejected

- One mutable record for the whole fold: it saves the new record for each element, but then
  no field may be read after its write, and `{ ...acc }` no longer prints as a spread.
- `Map` and `Set` fields in the same change: their result needs the mark of `_built`
  (ADR 0254), and the output has no place for it inside a record.
