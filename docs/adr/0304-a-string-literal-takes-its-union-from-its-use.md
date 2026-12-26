# 0304 A string literal takes its union from its use

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0081](0081-string-literal-unions.md)
- **Extended by:** [ADR 0316](0316-a-member-fits-its-union.md), for a union with other members
- **Refs:** #324

## Context

A string literal had its own type, and two different literals became `string`. The order of the
checks then decided what a program could do. With `type N = "a" | "b"`:

```mochi
let f : string -> N = p => switch p { | "x" => "a" | _ => "b" }   // refused
let g : string -> N = p => p == "x" ? "a" : "z"                   // compiled, and gave "z"
let xs : [N] = ["a", "b"]                                         // refused
```

A ternary had only the type of its first branch, so a wrong second branch had no error. Also, a value
of type `"a" | "b"` was refused where `"a" | "b" | "c"` was expected.

## Decision

- The type of a string literal, in an expression or a pattern, is a type variable that knows its
  strings. Where two of them meet, the result knows the strings of both.
- Such a variable can become `string`, or a union that has all of its strings. Any other type is an
  error.
- If its use says nothing, it is `string`: at a `let` that makes it generic, and at the end of the
  module.
- A union with fewer strings can be used where a larger union is expected: as an argument, as the
  value of a `let` with a type, and as the result of a lambda whose type is known. These are the
  places where a record can leave out an optional field (ADR 0098, ADR 0270).

## Consequences

- No program in the repository needed a change.
- An error text shows such a variable as its strings. To do that it reads what is known when the error
  occurs, so other parts are clearer too: `{ name: string }` where it was `{ name: 't1007 }`.
- Each string literal is a variable, so inference of the compiler's own modules takes about 5 % longer.
- A literal has the type `string` or its union in the types that the backends read. On wasm,
  `Err("oops")` now gives the same module as `Err(e)` with a string `e`. For one test program that is
  270 bytes more.

## Not covered

- A union inside another type stays exact: `[N]` does not fit `[M]`, because a host can write to an
  array.
- A union does not fit `string`, as before.
- Branches do not make a larger union: an arm of type `N` and an arm `"c"` do not give `M`.
- A union that has other members than strings, such as `string | number`, takes no smaller union.
  Its values have another form on wasm (ADR 0217).

## Alternatives rejected

- **Push the written type into each branch.** It finds `f`, but not a branch in an argument of a
  generic constructor, such as `Some("a")`.
- **Give two literals the union of both.** Then `["a", "b"]` has the type `["a" | "b"]`, and a later
  `string` does not fit it.
