# 0341 A part fits inside a member of a union

- **Status:** Accepted
- **Date:** 2027-01-02
- **Extends:** [ADR 0316](0316-a-member-fits-its-union.md),
  [ADR 0332](0332-a-name-beside-a-literal-takes-the-type-of-the-value.md)
- **Amends:** [ADR 0325](0325-a-literal-takes-the-type-of-its-place.md) (a literal in a union)

## Context

`Some(1)` fits an `Option<number | string>`, because a part of a value can be a member of the union that
the type has there (ADR 0316). The same value did not fit `Option<number | string> | bool`. To find the
member of that union, inference compared the types for equality, so the direction was lost:

```mochi
let f = (x: Option<number | string> | bool) => x
let r = f(Some(1))   // cannot unify Option<number> with Option<number | string> | bool
```

Two related programs were refused also:

- `[1, "a"]` for a `[number | string] | bool`: a literal in a union did not get the type of its place.
- The pattern `Box(1)` on a `Box<number | string>`, where the program declares `Box`. The pattern had the
  type `Box<number>`, and a declared type is not in the list of ADR 0316.

## Decision

- To find the member of a union for a value, inference first looks for an equal member, as before. Only
  when there is none, it takes the first member that the value fits by the rules of ADR 0316 and ADR 0323.
  A union as the value does this for each of its members.
- In the second reading of ADR 0325, a literal in the place of a union gets the type of a member, when only
  that member has the shape of the literal. The shapes are an array, a `List`, a `Set`, a `Map`, a
  tuple of the same length, a record, a lambda, and the type of a constructor.
- These two rules are only for a union without a type variable. With `(x: a | [number], d: a)` the call
  `f([1, "a"], true)` works as before: the variable can take the literal too, so the literal keeps its own type.
- A constructor pattern of a declared type takes its type parameters from the value, also when it has one part
  only. A name for that pattern has the type of the value: in `Box(1) as b`, `b` is a
  `Box<number | string>`. For `Option` and the other types of ADR 0316 the name keeps the narrow type.

## Consequences

- Each program that was correct before is still correct, and has the same types and the same emitted code.
- A wider value does not go into a narrower member: an `Option<number | string>` does not fit
  `Option<number> | bool`.
- A name `b` of type `Box<number>` still does not fit `Box<number | string>`, alone or in a union. A declared type can
  have a function with its type parameter as a part, and then it is not safe. Write the type
  on `b`, or write `Box(1)` in the place.
- On wasm, a record that leaves out an optional field converts when it goes into a union. A `Set` or a
  `Map` whose parts only fit is a diagnostic, as outside a union (ADR 0323).

## Not covered

- When two members have the shape of a literal, its parts get no type from the place. `Some(1)` for
  `Option<number | string> | Option<bool>` is correct, because the whole value fits, but `[1, "a"]` for
  `[number | string] | [bool]` is an error.
- With `(x: Option<a> | Option<number | string>, d: a)`, the call `f(Some(1), true)` is an error, as before. The value
  fits the second member, but TypeScript takes `number` for `a`, so `tsc` would refuse the output.
- A type variable that is known before the value is read does not count. With `(d: a, x: a | [number | string])`, the calls
  `[1, "a"] |> f(true)` and `f(true)([1, "a"])` are correct, because `a` is `bool` there, but `f(true, [1, "a"])` is an
  error. The same is true in a record field and in the result of a lambda.
- `tsc` can refuse the output of such a pipe, because the output is one call: `[1] |> f([{ k: true }])` with
  `(d: [a], y: [a] | [number | string])`. The JavaScript is correct. Before, Mochi refused this program.

## Alternatives rejected

- **Compare by the direction only.** A type variable can then get a wider type than the equal member gives, and a
  correct program would change.
- **Keep a known variable visible in a pipe.** Inference must fill in a known variable to join `a | bool` to `bool`.
  Without that, it refused pipes that are correct now.
- **Find by declaration which types are safe.** It would let `Box<number>` fit `Box<number | string>`, but it needs a rule for each
  part of each declared type, and for a type that holds itself.
