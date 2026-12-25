# 0300 A local function with only complete calls has no wrapper

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0149](0149-saturated-direct-calls.md)
- **Refs:** [ADR 0067](0067-local-recursion.md), [ADR 0200](0200-js-backend-agrees-with-wasm.md), [ADR 0258](0258-a-saturated-helper-call-skips-curry.md)

## Context

A function of two or more parameters is `_curry(n, …)`, so that a caller can give some of the
arguments. [ADR 0149](0149-saturated-direct-calls.md) lets a complete call of a top-level function
go to the function itself. It left out the functions that a `let … in` binds, so this code made a
wrapper each time the outer function ran, and each call went through it:

```js
const h = (n) => {
  const go = _curry(2, (i, acc) => (i === 0 ? acc : 1 + go(i - 1, acc)));
  return go(n, 0);
};
```

## Decision

A local function is a plain arrow when each of its uses is a call with all the arguments:

```js
const go = (i, acc) => (i === 0 ? acc : 1 + go(i - 1, acc));
```

- `bareLocals` in `forms.mochi` finds these functions in one walk, before codegen. It follows the
  scopes, so another function or parameter of the same name does not count. The module-wide rule of
  ADR 0149, by name, would exclude common names such as `go`.
- A complete call is `f(a, b)`, `a->f(b)`, `a |> f(b)`, or a pipe with a `_`. The pipe `a |> f(b)` of a
  local function now prints as `f(b, a)` in JavaScript too.
- All other uses keep the wrapper: a partial call, a call with too many arguments, a use as a value,
  and a function with labels. One such use is enough.
- The walk identifies a function by the span of its lambda. `curries` is the one place that decides
  on `_curry`, for the printer and for the list of helpers.
- TypeScript output follows the same rule, but only if the `let` gets a written type. Without one,
  `tsc --strict` can report the plain arrow: a parameter is an implicit `any` (TS7006), and so is the
  result of a function that calls itself (TS7023). `_curry` hides both. So a local function that uses
  a type variable of the function around it keeps the wrapper in TypeScript.

## Consequences

- A recursive local function (`fib` of 24) takes 0.19 ms on Bun and 0.28 ms on Node. It took 0.43 ms on
  both.
- A small function that the engine inlines gains about 5%.
- The port of the steering code of a game has one such function. Its time did not change within noise.
- The compiler has the walk as extra work, and its own local functions are faster. The time to compile
  its 129 modules is the same within noise.
- A module left without a wrapper no longer carries `_curry`.

## Rejected

- **A second binding, as ADR 0149 has (`f$` and `f`), for a function with both kinds of use.** Each run
  of the outer function would still make the wrapper. Few functions have both kinds.
