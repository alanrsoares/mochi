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
- In a call with a lambda, the types of the other arguments are found first. When one of them, or a
  parameter of the function, has an optional field or a union, those arguments are passed first,
  and then each lambda with the parameter types that are now known.
  `xs |> map(f)` is the call `map(f)(xs)`, and both parts are one call here.
- In both cases a parameter gets a type only when it is a plain name without a written type, and when
  the known type has an optional field or a union that is more than strings. For any other type
  the order does not matter.
- When that order fails at an argument, the call takes its arguments in their written order, and the
  message is from there. An error inside a lambda is reported at once, because it is more exact:
  `o.size + 1` is now an error at `o.size`.

## Consequences

- Each program that was correct before is still correct: a call that fails with its lambdas last is
  read in the written order, as before.
- The emitted code is the same as with a written type on the parameter.
- The type of an argument that is not a lambda is found once, and each order reads it. Without this, a
  chain of `n` piped calls would need `3 ^ n` steps, because each argument is itself such a call.
- When a lambda and another argument of the same call each have an error inside them, the message is
  about the other argument. Before, it was about the first one in the text.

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
