# 0276 `Array` has the position and the tests of an array

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0176](0176-wasm-set-option-and-array-get.md), [ADR 0203](0203-eager-array-range.md)
- **Refs:** #324

## Context

`Array` could find an item but not its position, and it had no test for one item or for
all. Programs wrote a loop for the position, `Array.length(filter(p, xs)) > 0` for "one
item passes", which reads all of the items, and `Array.find(p, xs) |> Option.isSome`,
which makes an `Option` to drop it. The snake example had its own `mapIndexed`.

## Decision

`Array` gets four functions. The array comes last, as in all of `Array`.

| Function | Type |
|---|---|
| `Array.findIndex` | `(a -> bool) -> [a] -> Option<number>` |
| `Array.some` | `(a -> bool) -> [a] -> bool` |
| `Array.every` | `(a -> bool) -> [a] -> bool` |
| `Array.mapIndexed` | `(a -> number -> b) -> [a] -> [b]` |

- **`findIndex`, `some` and `every` stop at the first answer.** They keep the names from
  JavaScript, because `find` and `filter` do too.
- **`findIndex` gives `None`, not `-1`.** So does each other search in the prelude.
- **`mapIndexed` gives the item first, then the position.** That is the order in
  JavaScript. It is also the order of the function that the snake example had.

## Consequences

- The four functions work in JavaScript, in TypeScript and in WebAssembly.
- `Option.exists` keeps its name. It asks about one value, not about one of many.

## Rejected

- **Give the position to the function of `map`.** The type `a -> b` has one argument, and
  a function with two would get a partial call in each program that has one now.
- **An indexed form of `filter`, `reduce` and `forEach`.** `Array.mapIndexed` in front of
  them gives the pairs, and no program here needs more.
