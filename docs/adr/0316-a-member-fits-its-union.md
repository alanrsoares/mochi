# 0316 A member fits its union, and not the reverse

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0081](0081-string-literal-unions.md),
  [ADR 0304](0304-a-string-literal-takes-its-union-from-its-use.md)
- **Refs:** #412

## Context

A union with a member that is not a string, such as `string | number`, unified with each of its
members in both directions. The checker then accepted programs that are wrong:

```mochi
let g = (x: string | number) => x + 1        // g("a") gave "a1", with the type number
let half = (s: string) => s
let f = (x: "auto" | number) => half(x)      // half got a number
let h = (s: string, k: ("auto" | number) -> ()) => k(s)   // k got any string
```

## Decision

- A value of a member type can be used where the union is expected. A value of the union type cannot
  be used where a member is expected.
- A union with fewer members can be used where a larger one is expected.
- A `string` is not a member of `"auto" | number`. Only `"auto"` is.
- The rule goes into the parts of a type whose values do not change: the fields of a record, and
  `Array`, `List`, `Set`, `Map`, `Dict`, `Option`, `Result`, `Task` and tuples. For the parameter of a
  function it is reversed: a function that takes `string | number` can be used where one that takes
  `string` is expected.
- These places use the rule: an argument, also of a JSX attribute and of a hook; a value with a written
  type; an element of a literal; a field in `{ ...r, field }`; an argument of `recur`; and a pattern.
- The branches of a `switch` or a ternary have the type of the union if one of them has it and the
  others give a member.
- If the arguments of a call do not fit in their order, the ones with a union come first. So `5 == x`
  is the same as `x == 5`.
- A hole of a template string takes a union that has a string in it (ADR 0218), because it reads any
  value.

## Consequences

- No program in the repository needed a change. A few tests did: they
  used a union as one of its members, or were about the old rule itself.
- The checker does not narrow, so a program cannot get a `number` out of `"auto" | number`. A variant,
  or an extern that tests the value, can do that.
- An untyped parameter gets the union from its first use. A later use as a member is then an error, and
  a written type for the parameter is the fix.

## Not covered

- A host can write to an array that it got as `[string | number]`, and the owner may have it as
  `[number]`. The old rule had this too. For a union of strings `[N]` still does not fit `[M]`
  (ADR 0304).
- `[1, x]`, where `x` is a union, is an error, but `[x, 1]` is not. An element does not change the type
  of the ones before it.
- On wasm, `let xs : [string | number] = [1, 2]` and `Some(3)` for an `Option<string | number>` make a
  module that does not validate. That was so before this rule.

## Alternatives rejected

- **Narrow in a `switch`.** It lets a program get the member back, but it needs tests of types, which
  have no pattern now.
- **Refuse a union in each inner type**, as ADR 0304 does for strings. Then
  `map(item => <li key={item.id}>, items)` is an error, because `key` takes `string | number`.
