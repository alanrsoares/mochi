# 0301 A parameter pattern can have a type

- **Status:** Accepted
- **Date:** 2026-12-25
- **Refs:** [ADR 0083](0083-lambda-paren-rule.md), [ADR 0098](0098-optional-record-fields-and-labeled-props.md), [ADR 0282](0282-a-subset-of-mochi-gives-a-shader.md), issue [#344](https://github.com/alanrsoares/mochi/issues/344)

## Context

A shader takes its uniforms and its varyings as records with a written type, because the host sets
their fields. A parameter could have a type or take its record apart, but not both. A local
`let { x, y } = at in …` did not parse either, although `let (a, b) = p in …` did. So a shader read
each field through the name of its record.

`mochi fmt` already printed `(({ x, y }) => e)(at)` as `let { x, y } = at in e`, which it could not
read again.

## Decision

- A record or tuple pattern of a parameter can have a type after it: `({ x, y }: Point) => …`,
  `((a, b): (number, string)) => …`. All patterns that the parser reads as a parameter get it, so
  the binder of a local `let`, `let?` and `let!` too.
- `let { x, y } = v in e` is a call of a lambda with one parameter, as the tuple form is. No other
  pass gets a new node. Inference reads the value before the body for both forms.
- The type of a pattern must be equal to the type that the pattern reads. A field that the type makes
  optional is an error: the pattern reads the field as it is, and the name would have the type
  `string` for a value that can be absent. The value of a `let` can leave such a field out if the
  pattern does not read it.
- The type of a `let?` or `let!` binder is now checked. The parser took `let? x: string = v in e`
  before, but nothing compared the type with the value.

## Consequences

- `LPRecord` and `LPTuple` in the AST have the type, as `LPName` does. `annotOf` in `walk.mochi` reads
  it for all kinds of parameters.
- Code with a wrong type on a `let?` or `let!` binder no longer compiles.
- A top-level `let { x, y } = v` still has no place for a type.

## Alternatives rejected

- **A type for each field, `({ x: number, y: number })`.** `x: number` in a pattern reads as "bind the
  field `x` to the name `number`", which is what it means in a `switch` pattern.
- **`Option` for an optional field in a pattern.** `at.q` gives an `Option`. A pattern could do the
  same, but only when its type is known at that place, so the same pattern would have two meanings.
