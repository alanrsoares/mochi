# 0307 A template hole takes a string union

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0023](0023-string-interpolation.md), [ADR 0304](0304-a-string-literal-takes-its-union-from-its-use.md)
- **Refs:** #344

## Context

A hole of a template string took only `string`. With `type Button = "south" | "east"`, the text
`"${button} is down"` was an error, and a program needed a `switch` that gives each string back. The
second game of #344 met this with the names of the gamepad buttons.

## Decision

A hole takes `string`, or a type whose values are all written strings: one string literal type or a
union of them. Nothing is converted, because such a value is a string on each backend.

## Consequences

- A program that compiled before compiles to the same code.
- The rule of ADR 0081 for a union with another member, such as `"auto" | number`, does not change. Such
  a union already passes as `string`, in a hole and elsewhere.
- A lambda parameter with no known type still becomes `string` in a hole, so
  `map(b => "${b}!", buttons)` needs `(b: Button) => …`.

## Alternatives rejected

- **A union fits `string` everywhere.** A list of a union does not fit a list of `string`, because a
  host can write to it, so the rule would need exceptions. ADR 0304 keeps the two apart.
- **`show` in the hole.** ADR 0023 has no implicit conversion, and here there is nothing to convert.
