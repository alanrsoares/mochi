# 0262 A self tail call and a fold append in place

- **Status:** Accepted
- **Date:** 2026-12-23
- **Extends:** [ADR 0253](0253-a-loop-grows-its-own-array-in-place.md), [ADR 0254](0254-a-fold-writes-to-its-own-map-in-place.md)
- **Amended by:** [ADR 0264](0264-a-fold-owns-the-arrays-in-its-record.md) (an array in a record or tuple, and a fold whose arguments are calls), [ADR 0265](0265-an-append-in-a-branch-of-an-argument-is-in-place.md) (an append in a branch of an argument), [ADR 0286](0286-a-loop-writes-to-its-own-map-or-set-in-place.md) (a `Map` or `Set` parameter)
- **Refs:** [ADR 0202](0202-js-self-tail-calls-are-loops.md)

## Context

ADR 0253 made an append in a written `loop` a `push`. Two other ways to build an array
still copied it for each element:

- a self tail call, `go(i + 1, Array.append(x, acc))`, because its first array comes from
  the caller;
- `Array.reduce((acc, x) => Array.append(x, acc), [], xs)`, because the callback must
  return the array, and `push` returns a length.

## Decision

**Self tail call.** The function owns its array parameter when the rules of ADR 0253 hold
in its body, and no caller can keep the array that it gives:

- the function is not exported;
- each use of its name, except the self tail calls, is a call with all its arguments and
  an array literal for that parameter. For a local function, this includes the lambdas
  directly before it, which can call it too (ADR 0067).

Each evaluation of an array literal makes a new array, so only the function has it. A
function that is used as a value, or that has a partial call, keeps the copies.

**Fold.** `Array.reduce` with all three arguments and an array literal as its start value
follows the rules of ADR 0254. The callback returns `_push(acc, x)`, or
`_pushAll(acc, ys)` for more than one item. These runtime helpers push and return the
array. The result does not go through `_built`, because an array has no trie.

The output `xs.reduce(f, init)` evaluates `xs` before `init`. So the start value or the
array must be free of calls: names, literals and lambdas only. If not, the fold copies.

## Consequences

Microseconds for 2,000 elements, on an Apple M5:

| Work | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Append in a self tail call | 2119 | 2.7 | 3.0 | 1574 | 4.5 | 4.3 |
| Keep the even numbers in a fold | 519 | 3.2 | 2.3 | 376 | 8.9 | 2.2 |

- On Node, the rest of the fold's time is the native `reduce`: a callback with the `push`
  in a block takes as long as one with the helper.
- These keep the copies: a function with a caller that gives a named array; an append
  inside a ternary argument, `go(i + 1, c ? Array.append(x, acc) : acc)`; a `Map` or `Set`
  parameter of a self tail call; and an array in a record or tuple accumulator.
- `test/loop.spec.mochi` and `test/fold.spec.mochi` check the values, the forms and the
  arrays that must not change. The strict TypeScript corpus has the same shapes.

## Rejected

- A copy of the array when the function starts: a call that returns at once would take
  O(N) time.
- A flag that the first append sets after its copy: it also covers named arrays, but each
  append would test it, and the output is harder to read.
- A fold as a `while` loop: about 3.5x faster on Node, but it needs a second way to bind
  the callback's parameters. The gain over the copy is already 42x.
