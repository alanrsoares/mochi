# 0257 A redeclared Option or Result has the builtin shape

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0256](0256-emitted-code-does-not-read-a-name-the-module-hides.md) (the rule for `Some`, `None`, `Ok` and `Err`)

## Context

A module can declare its own `Option` or `Result`, and "the module's version wins".
The type checker compares types by name, so it takes the module's `Option<a>` for the
prelude's. The values were different:

- `type Option<a> = Some(a) | None` kept the payload under `_0`. The prelude uses
  `value`. `Option.unwrapOr(0, Some(3))` and a `switch` on `Map.get(…)` gave
  `undefined`, with no error.
- `type Option<a> = Some(a) | None | Maybe` let `Maybe` go to a prelude function
  that does not know it.
- `type May<a> = Some(a) | Nil` gave `Map.get` the module's `Some`, because the
  inlined helper read it.

## Decision

- A module's own `Option` or `Result` must have the builtin's shape: the same number
  of type parameters, the same constructors, and the same payload in each. The names
  of the parameters and the order of the constructors are free, but a
  parameter cannot have the name of a primitive. Another shape is a
  check error, which shows the correct declaration.
- A payload without a label takes the builtin's label: `value`, or `error` for `Err`.
  The checker puts it in the program that it returns (`labelBuiltins`), so every later
  pass and every backend sees it. The formatter reads the parsed program, so it does
  not print the label.
- A helper may read the module's `Some`, `None`, `Ok` and `Err` only when the module
  declares the builtin type itself. If not, the constructor hides the helper's name,
  and ADR 0256 applies.

## Consequences

- **Breaking:** a declaration with another shape must change its name, and a host that
  reads `_0` from a redeclared `Option` or `Result` must read `value` or `error`.
- `test/redeclared-builtins.spec.mochi` checks the values, the types and the errors.

## Rejected

- Reserve the two names, as for `Map` and `Array`: the documentation and existing
  programs declare them, and with the builtin shape they are correct.
- Make the module's type a different type from the prelude's: a `switch` on
  `Map.get(…)` with the module's `Some` would then be a type error in programs that
  work today.
