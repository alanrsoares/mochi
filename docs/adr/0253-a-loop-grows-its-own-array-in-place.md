# 0253 A loop grows its own array in place

- **Status:** Accepted
- **Date:** 2026-12-23
- **Extends:** [ADR 0056](0056-language-loops.md), [ADR 0202](0202-js-self-tail-calls-are-loops.md)
- **Amended by:** [ADR 0262](0262-a-tail-call-and-a-fold-append-in-place.md) (a self tail call whose callers give it a literal), [ADR 0265](0265-an-append-in-a-branch-of-an-argument-is-in-place.md) (an append in a branch of an argument), [ADR 0286](0286-a-loop-writes-to-its-own-map-or-set-in-place.md) (a `Map` or `Set`)
- **Refs:** [ADR 0159](0159-persistent-map-set.md), [ADR 0251](0251-benchmarks-compare-with-handwritten-js.md)

## Context

`recur(i + 1, Array.append(x, acc))` copied `acc` on each iteration, so a loop
that builds an array of N elements took O(N²) time. For 2,000 elements it was
about 800x slower than `push` on Bun and 370x slower on Node.

ADR 0159 rejected writes in place, because the language has no uniqueness
analysis. That is true for any value in a program. The state of one loop is a
smaller problem: the whole life of the array is in one expression.

## Decision

A `loop` parameter owns its array when:

- it starts as an array literal, and each `recur` passes the array itself, an
  append to it, or a new array literal;
- on each path to `recur`, every other use is an argument of `Array.length`,
  `Array.head`, `Array.get` or `Array.contains` with all its arguments;
- no closure, `let?` or `let!` body, lazy `List` or inner loop on such a path
  names it.

For an owned array, `Array.append(x, acc)`, `acc ++ [x, y]` and
`[...acc, x]` emit `acc.push(…)`. `acc ++ ys` emits a `for … of` that pushes each
element, because `push(...ys)` overflows the stack on a long array.

- A parameter that each `recur` only pushes to is a `const`.
- A path that leaves the loop may use the array in any way: nothing changes it
  after that.
- The push runs in the place of its argument, so effects keep their order. When a
  later argument of the same `recur` names the array, the loop keeps the copies.
- `rewriteLoops` in `loops.mochi` puts a marker call at the argument, and
  `growOf` reads it. The reference count sees the rewritten program, so an unused
  `_Array_append` is not in the output.
- Both backends do this. The wasm backend does not change.

## Consequences

- These loops take O(N) time. Thirteen loops of the compiler now push.
- These loops keep the copies: a self tail call, whose array comes from the
  caller; a loop that needs the step protocol; and an append inside a ternary
  argument, `recur(i + 1, c ? Array.append(x, acc) : acc)`. Put the ternary
  around `recur` instead.
- `test/loop.spec.mochi` checks the values, and the arrays that must not change.

## Rejected

- A runtime owner flag on arrays: each array operation would pay for it.
- `Map.set` and `Set.add` in the same change: a large `Map` is a trie (ADR 0159),
  and most such folds use `Array.reduce`, not `loop`.
