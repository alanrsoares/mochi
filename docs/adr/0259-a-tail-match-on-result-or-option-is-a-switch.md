# 0259 A tail match on `Result` or `Option` is a `switch`

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0146](0146-builtin-match-dispatch.md) (the helper is for expression position), [ADR 0147](0147-function-tail-match-statements.md) (builtin pairs are not an exception)
- **Refs:** [ADR 0242](0242-codegen-asks-for-a-form-once.md), [ADR 0251](0251-benchmarks-compare-with-handwritten-js.md), [ADR 0258](0258-a-saturated-helper-call-skips-curry.md)

## Context

A match at the end of a function prints as a `switch` with direct returns, except on
`Result` and `Option`. Those kept `_Result_match(value, onErr, onOk)`, because the call
is compact. The call makes two closures. After ADR 0258 it was the largest cost left in
a chain of `Result` helpers.

On the emitted chain, three runs each, relative to handwritten JavaScript:

| Form | Bun | Node |
|---|---|---|
| Helper with two closures | 2.1x to 2.6x | 1.4x to 1.7x |
| `switch` at the tail | 1.5x to 2.1x | 1.3x to 1.5x |
| `switch` in a function that is called at once | 2.0x to 2.5x | 1.7x to 2.2x |

## Decision

A tail match on `Result` or `Option` prints as the same `switch` as any other variant,
in JavaScript and TypeScript. The body of a `let` that binds by a function call is a
tail too.

In expression position the helper stays. A `switch` there needs a function around it,
which is only 5% faster on Bun and is slower on Node.

`tailSwitch` in `forms.mochi` decides, and both the printer and the reference counter
ask it. A module that has only tail matches no longer defines or imports the helper.

## Consequences

- The emitted code of a small match is longer: about eight formatted lines, not one call.
- A match that goes on with a loop still counts the helper, so a module can define one
  that it does not call. That was so before.

## Rejected

- `if` statements: no clear difference in time from `switch`, and a second form for the
  same thing.
