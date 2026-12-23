# 0275 A record type without a name

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md), [ADR 0154](0154-record-type-spread.md)
- **Refs:** #324

## Context

`let f : { x: number } -> number = a => a.x` was a parse error: `expected id, got lbrace`.
A record type could be written only as the whole body of a `type` declaration. So a
function that takes one small record needed a declaration for it.

## Decision

`{ x: number }` is a type in each position that takes a type: an annotation, an `extern`,
a constructor field, a type argument, and a field of another record type.

It has the syntax and the meaning of the body of a `type` declaration: `y?: T` is an
optional field, `...A` takes the fields of `A`, and a field that occurs twice is an error.
A declared record type already stands for its fields, so the two forms are one
type.

The syntax tree has one new node, `TyFields`, with the field list of a declaration.
`type P = { x: number }` keeps its own form, because its name is used in hover, `.d.ts`
and error messages.

## Consequences

- A record type without a name is closed, as the named one is. A function that accepts
  each record with an `x` has no annotation, as before.
- The formatter prints the type on one line, as each other type in an annotation. A type
  that is too long for one line can have a name.
- The older form of a type argument, `Task a`, does not take a record type.
  `Task<{ x: number }>` does.

## Rejected

- **`{ x: number, ... }` for an open record.** The issue does not ask for it, and a
  parameter without an annotation is open already.
