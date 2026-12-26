# 0324 A lambda learns its parameter from its place

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md),
  [ADR 0323](0323-an-optional-field-can-be-absent-inside-a-type.md)

## Context

An optional field reads as an `Option`. A lambda whose parameter has no written type could not read
one, though its place says what the parameter is:

```mochi
type Opts = { size?: number, name: string }
let sizes = (xs: [Opts]) => xs |> map(o => o.size)      // record field 'size' is optional but
                                                        // required on the other side
let size : Opts -> Option<number> = o => o.size         // the same error
```

Inference read the lambda first. A read of a field from an unknown record takes the field as a
required one, and that record did not fit later. So each such lambda needed `(o: Opts) =>`, and the
message did not say so.

## Decision

- A lambda that has a written type gives that type to its parameters before its body is read.
- When a call fails at one of its arguments, inference tries it a second time: first the arguments
  that are not lambdas, then each lambda with the parameter types that are now known.
  `xs |> map(f)` is the call `map(f)(xs)`, and both parts are one call here.
- In both cases a parameter gets a type only when it is a plain name without a written type, and when
  the known type has an optional field or a union that is more than strings. For any other type
  the order does not matter.
- If the second try also fails, the message is the first one, except when the new error is inside a
  lambda. That error is more exact: `o.size + 1` is now an error at `o.size`.

## Consequences

- Each program that was correct before is still correct, and has the same types: a call is only tried
  again when it was an error.
- The emitted code is the same as with a written type on the parameter.
- A call of a call in a lambda can be read more than twice. The cost grows with the square of the
  depth, and only for calls that read an optional field.

## Not covered

- A lambda with its own name and no type: `let size = o => o.size`, then `map(size, xs)`. Its type is
  known before its use, and there the field is a required one.
- A pattern as the parameter, `({ size }) => size`, or an arm `{ size: Some(n) }`. A pattern reads a
  field as it is, also with a written type.

## Alternatives rejected

- **Always read the lambdas of a call last.** It changes which argument an error is about in programs
  that have nothing to do with optional fields.
- **A read that does not say yet if the field is optional.** The type of `o.size` would be open until
  the record is known. Each type, scheme and message would then have one more kind of variable.
