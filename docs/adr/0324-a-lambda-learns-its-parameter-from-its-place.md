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

- Inference first reads each program as before. Only after an error, and only when the type of the
  place has an optional field or a union that is more than strings, it reads the lambda a second time:
  - The lambda of a binding with a written type gets that type for its parameters.
  - In a call, the arguments that are not lambdas go first, and then each lambda with the parameter
    types that are now known. `xs |> map(f)` is the call `map(f)(xs)`, and both parts are one call
    here.
- A parameter gets a type only when it is a plain name without a written type.
- If the second reading of a call also fails, the message is the first one, except when the new error
  is inside a lambda. That error is more exact: `o.size + 1` is now an error at `o.size`. A binding
  with a written type always gives the message of the second reading: in
  `let f : Opts -> number = o => o.size`, the lambda does not have the written type.
- A plugin that gives a type or an error for a call has the last word. In a pipe, it is asked once,
  before the other arguments are read, and the second reading does not join its call with the rest of
  the pipe.
- A call inside a lambda that is read twice is a question to the plugins in each reading. The second one
  has the types that are now known, and its answer counts.

## Consequences

- Each program that was correct before is still correct, and has the same types. A lambda may use its
  parameter as a wider type than the written one: in `let same : Opts -> bool = o => o == wide`,
  `o` still has the type of `wide`.
- The emitted code is the same as with a written type on the parameter.
- The type of an argument that is not a lambda is found once, and each reading uses it. Without this,
  a chain of `n` piped calls would need `3 ^ n` steps, because each argument is itself such a call.
- The first reading keeps the order of the text when two parts of the same call use a name with an open
  type, such as a parameter without a type. The first read or use of such a name can set its type. The
  arguments of such a call are found again for the second reading.
- A lambda inside a lambda can be read twice at each level, so ten levels that all read an optional
  field need about 60 ms.
- When a lambda and another argument of the same call each have an error inside them, the message is
  about the other argument. Before, it was about the first one in the text.

## Not covered

- A lambda with its own name and no type: `let size = o => o.size`, then `map(size, xs)`. Its type is
  known before its use, and there the field is a required one.
- A plain argument whose type depends on another one in the same call, next to a lambda that needs the second
  reading: `use(o, o.a, x => x.a)`, where `o` has no type yet. A written type for `o` or `x` is necessary.
- A pattern as the parameter, `({ size }) => size`, or an arm `{ size: Some(n) }`. A pattern reads a
  field as it is, also with a written type.

## Alternatives rejected

- **Always read the lambdas of a call last, or give the written type first.** A lambda that uses its
  parameter as a wider type was then an error, and it is correct today.
- **A read that does not say yet if the field is optional.** The type of `o.size` would be open until
  the record is known. Each type, scheme and message would then have one more kind of variable.
