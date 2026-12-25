# 0287 A lambda that gets all its arguments is not curried

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0258](0258-a-saturated-helper-call-skips-curry.md)
- **Refs:** [ADR 0242](0242-codegen-asks-for-a-form-once.md), [ADR 0254](0254-a-fold-writes-to-its-own-map-in-place.md), [ADR 0276](0276-array-position-and-test-functions.md)

## Context

`Array.reduce((acc, x) => …, init, xs)` printed `reduce$(_curry(2, (acc, x) => …), init, xs)`.
The helper calls `f(acc)(x)`, because a callback can be any function of the language. So each
item made one closure and went through two rest parameters. `Array.mapIndexed` did the same.
A sum of one field took 8.5x the time of handwritten JavaScript on Bun and 21x on Node.

## Decision

In JavaScript that carries its own helpers, a complete call with a lambda of exactly two
parameters prints the native method:

```js
const total = (points) => points.reduce((sum, p) => (sum + p.x), 0);
const placed = (points) => points.map((p, i) => (p.x * i));
```

- `a => x => …` is a lambda of two parameters too. A lambda that has one parameter and gives a
  function, a lambda of three parameters, and a callback with a name keep the helper.
- `Array.reduce` evaluates its start value before its array, and the native method does not. So
  one of the two has to be a name, a literal with no spread, or an empty `Map` or `Set`. This is the rule that a
  fold in place already had (ADR 0254). `Array.reduce(f, o.start, source())` keeps the helper.
- A module that binds the name `reduce` keeps its own function.

`walkForm` in `forms.mochi` decides. The form `CfWalk` also prints the folds that write in
place.

## Consequences

Microseconds for 2,000 records, on an Apple M5. Median of 4 processes:

| Work | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Sum a field | 8.98 | 1.06 | 1.05 | 15.79 | 0.74 | 0.75 |
| Fold to a record of three fields | 17.00 | 6.27 | 6.11 | 19.30 | 12.25 | 11.96 |
| Map with the index | 9.91 | 2.18 | 2.15 | 15.13 | 1.96 | 2.01 |

- These are the times of a warm program. Node needs about 0.1 s of calls before `map` with the index
  takes 1.96, for handwritten JavaScript too. Until then it takes about 8.6.
- A program with only such calls has no `_curry` and no `reduce$`.
- A program of 400 folds takes about 2% more time to compile.
- `test/array-callbacks.spec.mochi` checks the forms. `test/array-callbacks.spec.ts` compares the
  native method with the helper: order of effects, `NaN`, `-0`, holes and callbacks that throw.

## Rejected

- The native method in TypeScript output. The type of `_curry` accepts any function, and the
  native method makes `tsc` check the callback. In
  `reduce((acc: Kind, x) => x == "a" ? acc : x, "a", xs)` the lambda gives its item the type
  `string`, not `Kind`, so a program that was correct gets TS2345. `arrayCallbacks` in
  `test/ts-emit-tsc.spec.ts` has the case.
- A change of the order of a field and a call: a field of a host object can change in the call.

## Left

A local function, `let sq = (a, b) => … in sq(1, 2)`, still goes through `_curry`. It needs a
rule for the scope of its name, as in [ADR 0149](0149-saturated-direct-calls.md).
