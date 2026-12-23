# 0256 Emitted code does not read a name that the module hides

- **Status:** Accepted
- **Date:** 2026-12-23
- **Extends:** [ADR 0161](0161-short-circuit-and-operator-resolution.md) (from operators to every inlined helper)
- **Refs:** [ADR 0075](0075-runtime-source-of-truth.md)

## Context

The JS backend puts the prelude helpers that a program uses at the top of the
module, in the same scope as the module's own names. A top-level name of the module
then hides a name that a helper reads:

- `type Json = Number(number) | …` made `Str.codeAt` throw, because the helper calls
  `Number.isInteger`. `Math`, `String`, `Object` and `JSON` had the same effect.
- `let eq = …` changed the result of `Array.contains`, which calls the prelude `eq`.
  The result was wrong and there was no error.

ADR 0161 solved this for operators only. Codegen itself also writes
`throw new Error(…)`, which used a constructor `Error` of the module. In TypeScript
output that is a type error.

## Decision

- When a helper that a module inlines reads a name that the module binds, the helpers
  go in a scope of their own, and the module takes from it the ones it uses:

  ```js
  const { _curry, Some, None, _Str_codeAt } = (() => {
  const { Number } = globalThis;
  …
  return { _curry, Some, None, _Str_codeAt };
  })();
  ```

  A hidden helper is defined in that scope, and a hidden host global comes from
  `globalThis`. An operator alias (ADR 0161) takes its host globals the same way.
- `runtimeDeps` lists the host globals that each helper reads, after the helpers.
  `gen-prelude-defs.ts` finds them.
- Codegen writes `globalThis.Error` and `globalThis.Number` when the module binds
  the name (`hostName` in `gen-ctx.mochi`).
- A module cannot bind `globalThis` itself. The checker reserves the name.
- The constructors of a module's own `Option` or `Result` are not in this rule. They
  make the same values as the prelude's ([ADR 0257](0257-a-redeclared-option-or-result-has-the-builtin-shape.md)).

## Consequences

- A module that hides nothing has the same output as before.
- With `runtime: false` the helpers are the caller's, so nothing changes.
- `test/hidden-names.spec.mochi` checks each kind of name in both backends.

## Rejected

- Reserve the names of the host globals: `Number`, `String` and `Object` are the
  natural constructors of a JSON type.
- `globalThis.Number` in the runtime source: every program would pay in size and
  readability for a rare case.
