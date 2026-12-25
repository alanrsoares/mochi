# 0258 A saturated call of a prelude helper skips `_curry`

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0149](0149-saturated-direct-calls.md) (raw twins cover prelude helpers and pipes)
- **Extended by:** [ADR 0287](0287-a-lambda-that-gets-all-its-arguments-is-not-curried.md) (a lambda in `Array.reduce` and `Array.mapIndexed`), [ADR 0294](0294-a-complete-call-of-an-extern-goes-to-the-host.md) (externs)
- **Refs:** [ADR 0075](0075-runtime-source-of-truth.md), [ADR 0242](0242-codegen-asks-for-a-form-once.md), [ADR 0251](0251-benchmarks-compare-with-handwritten-js.md)

## Context

A chain of `Result` helpers took 5.0x the time of handwritten JavaScript on Bun and
8.3x on Node. Most of that time was in `_curry`: `_Result_map(f)(r)` makes a closure
and goes through two rest parameters. ADR 0149 gives a direct twin to the functions
of the module, but not to the prelude helpers, and not to a call through `|>`.

## Decision

`gen-prelude-defs` writes each curried helper as two definitions:

```js
const _Result_map$ = (f, r) => (r._tag === "Ok" ? Ok(f(r.value)) : r);
const _Result_map = _curry(2, _Result_map$);
```

In JavaScript that carries its own helpers, a call with all its arguments names the
twin: a plain call, `x |> Result.map(f)`, an operator such as `%`, and `let?`. A
pipe into a function of the module does the same: `x |> f(a)` is `f(a, x)`. The order
of evaluation does not change, because `f(a)(x)` also evaluates `a` first.

`helperTwin` in `forms.mochi` decides, and reads the arity from the generated
definition. `runtime.ts` keeps one typed definition for each helper.

The other outputs keep the public names. With `runtime: false` the caller supplies the
helpers, and TypeScript imports them from the runtime module. Neither has twins.

## Consequences

- The `Result` chain takes less than half the time it did on Bun, and less than a
  quarter on Node.
- The record pipeline of the benchmark is about 6% slower on Bun and 2% faster on Node.
  The cause on Bun is not known.
- A program that only makes complete calls does not contain `_curry`. Over the programs
  in this repository, the standalone output is 10% smaller. A program that uses a
  helper in both ways is a few bytes longer.
- A name that the module binds, such as `mod$`, wins over the twin, and the call goes
  through the curried helper. An operator whose helper has an alias (ADR 0161) also
  stays curried.
- A binding that replaces a helper no longer brings the parts of that helper.
- `test/helper-twins.spec.mochi` checks the forms, the values and the name clashes.

## Rejected

- Twins for the `Result` helpers only: `%` in the same chain also goes through `_curry`.
- Twins in the typed runtime module: each helper would need a second typed export, and
  the time that they save in TypeScript output has not been measured.
