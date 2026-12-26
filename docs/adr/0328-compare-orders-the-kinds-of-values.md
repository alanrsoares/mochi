# 0328 `compare` orders the kinds of values

- **Status:** Accepted
- **Date:** 2026-12-27
- **Amends:** [ADR 0145](0145-structural-ordering.md)

## Context

A union such as `number | string` puts values of two kinds in one array. `compare` used the `<` of JavaScript for
them, which turns a string into a number:

- `"2" < 3`, `3 < "10"` and `"10" < "2"` are all true. So the result of `Array.sort` depended on the order
  of the elements, and JS and wasm gave different results.
- A number and a string that is not a number, and a number and a record, compared as equal (`0`), though `==`
  says that they are different.

ADR 0145 left such values without an order.

## Decision

Two values of different kinds compare by their kind: a bool is before a function, then a number, then an array, a
record, a variant or a collection, then a string. This is the order of the `typeof` names, so it is one comparison of
two strings. Two values of one kind compare as before. `undefined` and `null` stay before all values.

## Consequences

- `Array.sort` on a `number | string` array puts the numbers first, for each order of the elements, on JS and on
  wasm.
- `compare` never gives `0` for two values of different kinds, so it agrees with `==` there.
- The result of a sort of mixed values can change: `[3, "2"]` was `["2", 3]` and is now `[3, "2"]`.
- `compare({ v: 1 }, { v: "x" })` was `0`, and is now `-1`.
- `NaN` still compares as `0` with each number.

## Alternatives rejected

- **Say that the order is not fixed.** Then a sort of a correct program gives different results on the two
  backends.
- **Refuse `compare` on a mixed union.** `compare` takes any type, and programs that only need some fixed order would
  no longer compile.
