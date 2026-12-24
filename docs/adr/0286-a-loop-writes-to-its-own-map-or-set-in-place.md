# 0286 A loop writes to its own `Map` or `Set` in place

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0253](0253-a-loop-grows-its-own-array-in-place.md), [ADR 0254](0254-a-fold-writes-to-its-own-map-in-place.md), [ADR 0262](0262-a-tail-call-and-a-fold-append-in-place.md)
- **Refs:** [ADR 0159](0159-persistent-map-set.md), [ADR 0265](0265-an-append-in-a-branch-of-an-argument-is-in-place.md)

## Context

`recur(i + 1, Set.add(x, seen))` copied `seen` for each new member until it had 512
entries, and then wrote to a trie. A self tail call did the same. A set of visited nodes
and a map of counts are common loop state. A fold already wrote in place (ADR 0254), and a
loop already pushed to its own array (ADR 0253).

## Decision

A `loop` parameter, or a parameter of a self tail call, owns its `Map` or `Set` when:

- it starts as a new one: `Map.empty`, `Set.empty`, a literal, `Set.fromArray(xs)` or
  `Map.fromEntries(es)`. For a self tail call, each caller gives one, and the function obeys
  the rules of ADR 0262;
- each `recur` passes the collection itself, one write to it, or an empty collection. A
  branch of the argument can do this too (ADR 0265);
- on each path to `recur`, every other use is one of the reads of ADR 0254, no closure names
  the collection, and no later argument reads it;
- inference types each written key as a string, number or bool.

A write that is the whole argument is a statement, `seen.add(x);`. A write in a branch is an
expression, `c ? seen : seen.add(x)`.

A path that leaves the loop may use the collection in any way. In each place where other code
can get it, the output is `_built(seen)`. ADR 0254 gives the reason: a program may extend a
large result many times, and without the mark each write converts all of it to a trie. A read
such as `Set.size(seen)` has no mark. A closure can mark the same value many times, so a
second mark keeps the trie. When the value hides the name of the collection, as in
`reduce((seen, x) => …)`, one mark goes before it.

## Consequences

Microseconds for 1,000 items with 300 different values, on an Apple M5. Median of 6 processes:

| Work | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Collect a `Set` in a loop | 130 | 4.6 | 4.5 | 119 | 5.5 | 5.5 |
| Collect a `Set` in a self tail call | 132 | 4.7 | 4.7 | 119 | 5.6 | 5.4 |
| Count words in a self tail call | 1051 | 12.8 | 12.4 | 5393 | 14.2 | 13.1 |

- The time now grows with the number of items, from 100 to 6,400 different values.
- Three loops of the compiler write in place.
- These keep the copies: a key that may be an object or has a type variable, two writes in one
  argument, `Map.delete` and `Set.delete`, a collection in a record or tuple, a loop that needs
  the step protocol, and a loop with an inner loop that reads the collection.
- `test/loop.spec.mochi` checks the values, the forms and the collections that must not change.
  The strict TypeScript corpus has the same shapes.

## Rejected

- One `_built` around the whole result: the collection can be in a tuple, a record, a closure
  or a call.
- A start value with a name and a copy at the start: a call that returns at once would take
  O(N) time (ADR 0262).
