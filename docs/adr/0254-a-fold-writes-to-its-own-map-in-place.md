# 0254 A fold writes to its own `Map` or `Set` in place

- **Status:** Accepted
- **Date:** 2026-12-23
- **Extends:** [ADR 0253](0253-a-loop-grows-its-own-array-in-place.md)
- **Amends:** [ADR 0159](0159-persistent-map-set.md) (a large collection that a fold built is native)
- **Amended by:** [ADR 0262](0262-a-tail-call-and-a-fold-append-in-place.md) (a fold from an array literal), [ADR 0286](0286-a-loop-writes-to-its-own-map-or-set-in-place.md) (a loop and a self tail call)
- **Refs:** [ADR 0171](0171-native-operators-in-both-backends.md), [ADR 0242](0242-codegen-asks-for-a-form-once.md)

## Context

`Array.reduce((m, w) => Map.set(w, …, m), Map.empty, words)` copied the map for
each word until it had 512 entries, and then wrote to a trie. A count of 4,000
words with 1,000 keys was 23x slower than handwritten JavaScript on Bun and 81x
slower on Node.

A fold is a loop with one parameter: each tail of the callback is the next value.
So the ownership rule of ADR 0253 also decides when a fold may write in place.

## Decision

`Array.reduce` with all three arguments emits the native `reduce`, and `Map.set` and
`Set.add` on the accumulator emit `m.set(k, v)` and `s.add(x)`, when:

- the callback is a lambda with two parameters, and the start value is an empty
  `Map` or `Set`;
- each tail of the callback is the accumulator, one write to it, or an empty
  collection;
- every other use of the accumulator is the last argument of `Map.has`, `Map.get`,
  `Map.getOr`, `Map.size`, `Set.has` or `Set.size`, with no closure between;
- inference types each written key as a string, number or bool (`primOperand`).
  Native keys compare objects by identity, not by `==`.

The start value must be in the call. `let f = Array.reduce(g, Map.empty)` makes one
`Map` for all calls of `f`, so it keeps the copies.

The result goes through the runtime's `_built`. One write to a native map of 1,000
entries converts it to a trie in about 170 µs, and one write to a trie takes 0.2 µs.
Before this change a large fold result was a trie, and a program may extend one
result many times: a scope, for example. `_built` marks a result of 512 entries or
more, the first later write keeps the trie on it, and each next write uses that
trie. The mark is a property that is not enumerable, not a `WeakMap`, because each
JS module can inline its own runtime.

## Consequences

- These folds take O(N) time, and reads of a large result are native reads.
- A map that the host made has no mark, because the host may change it. It still
  converts on each write, as before.
- These folds keep the copies: a start value that has a name, a key that may be an
  object or has a type variable, a `Map.delete` in the callback, two nested writes in
  one tail, a record or tuple accumulator, and an array accumulator.
- The unqualified `reduce` keeps the copies too: a module may bind that name.
- `test/fold.spec.mochi` compares the values with a fold that copies.
  `runtime.spec.ts` checks branching histories from a marked value.

## Rejected

- A trie at the end of the fold: the conversion costs more than the fold itself.
- `push` for an array accumulator: the callback must return the array, and
  `(acc.push(x), acc)` uses the comma operator, which common lint rules reject.
