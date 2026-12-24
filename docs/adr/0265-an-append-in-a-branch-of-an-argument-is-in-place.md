# 0265 An append in a branch of an argument is in place

- **Status:** Accepted
- **Date:** 2026-12-23
- **Extends:** [ADR 0253](0253-a-loop-grows-its-own-array-in-place.md), [ADR 0262](0262-a-tail-call-and-a-fold-append-in-place.md)
- **Amended by:** [ADR 0286](0286-a-loop-writes-to-its-own-map-or-set-in-place.md) (a `Map` or `Set`)
- **Refs:** [ADR 0264](0264-a-fold-owns-the-arrays-in-its-record.md)

## Context

A loop that owns its array pushed to it only when the whole `recur` argument was one
append. An append in a branch still copied the array for each element:

```
go(i + 1, c ? Array.append(x, acc) : acc)
```

ADR 0253 told the writer to put the ternary around `recur` instead. A fold had no such
limit: it follows each branch of its callback (ADR 0264).

## Decision

An argument of `recur`, or of a self tail call, that is not one append follows the rules of
a fold's next value. Each branch of a ternary, `switch`, `let` or `do` gives the array, an
append to it, or a new array literal. Two appends in a row also count.

The append is `_push(acc, x)` or `_pushAll(acc, ys)`, which return the array, so the
argument stays one expression. An argument that is one append stays the statement
`acc.push(x)`.

The rules for who owns the array do not change.

`Array.append(f(x), Array.append(g(x), acc))` runs `f` before `g`, but the pushes would run
`g` first. So two appends in a row push only when at most one of them has an item that can
have an effect. This also corrects folds, where ADR 0264 changed the order. Items in
`acc ++ [f(x)] ++ [g(x)]` already run in the order of the pushes.

## Consequences

Microseconds for 2,000 iterations, on an Apple M5:

| Work | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Keep the even numbers in a self tail call | 464 | 1.8 | 1.3 | 346 | 2.7 | 2.1 |
| Put a separator between the items | 6863 | 6.4 | 6.1 | 5399 | 6.0 | 7.8 |

- Five functions of the compiler now push, `joinFrom` in `doc.mochi` with them.
- These keep the copies: a `Map` or `Set` parameter of a self tail call, and a loop that
  needs the step protocol.
- `test/loop.spec.mochi` checks the values, the forms and the arrays that must not change.
  The strict TypeScript corpus has the same shapes.

## Rejected

- An `if` statement with `acc.push(x)` in each branch: it was at most 1.4x faster in these
  two workloads, but it needs a second way to print each kind of branch.
