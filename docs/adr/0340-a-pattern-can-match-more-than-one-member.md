# 0340 A pattern can match more than one member of a union

- **Status:** Accepted
- **Date:** 2027-01-02
- **Extends:** [ADR 0332](0332-a-name-beside-a-literal-takes-the-type-of-the-value.md),
  [ADR 0333](0333-a-pattern-tests-the-member-of-a-union.md),
  [ADR 0334](0334-a-switch-covers-each-member-of-a-union.md)

## Context

A pattern on a union took its type from the first member with its shape. Another member can have
the same shape with parts of another type, and the value can be that one:

```mochi
let f = (x: Option<number> | Option<string>) => switch x { | Some(n) => n + 1 | None => 0 }
f(Some("a"))   // "a1", and the type is number
```

The same occurred for arrays, tuples, records, `List` and `Result`, and for these patterns inside
another pattern. The program had no type error.

A `List` pattern also had no test of the member. A `switch` with `@{h, ..._}` and then `_` on
`List<number> | number` failed when the value was a number.

## Decision

- A pattern that can match two or more members of a union has the type of all those members. Each
  name in it has the union of the types of its part in those members. In the example, `n` is
  `number | string`, and `n + 1` is an error.
- A literal in the pattern selects members. On `{ t: "a", v: number } | { t: "b", v: string }`, the
  pattern `{ t: "a", v }` can match only the first, so `v` is `number`.
- Earlier arms do not select members. After an arm `{ t: "a", v }`, the `v` of an arm `{ v }` is
  still `number | string`.
- A pattern cannot read a field that is optional in one of its members and required in another. It
  is an error, because the two reads have different types (`Option<T>` and `T`).
- A `List` pattern on a union tests that the value is an object with an iterator, and is not an
  array if the union also has an array or a tuple.
- An arm for a constructor is unreachable after an arm, without a guard, that takes every value of
  this constructor: `Some(_)` and then `Some(2)`.
- Two record members of a union keep their literals in the printed TypeScript if a literal tells
  them apart and another field has two types: `{ t: "a"; v: number } | { t: "b"; v: string }`, and
  not `{ t: string; … }`. Each other literal in a record still prints as `string`.
- A named record still prints by its name, and its declaration has `t: string`. A `switch` on a union
  of such records casts the value to the type with the literals, so `tsc` can find the member.

## Consequences

- A program that used a part of such a value as the type of the first member does not compile now.
  Add a literal to the pattern, or use the value as its union.
- Most of these programs were wrong for the other members, but not all. On
  `{ a: number } | { a: number, b: string }`, the pattern `{ a } as y` gives `y` the union, and a
  union has no field access, so `y.a` is an error. Use the name `a`.
- The JavaScript of a program without these unions does not change.
- The buffer of a `List` switch has a type in the TypeScript output. Before, `tsc --strict` refused
  it.

## Limits

- A `List` pattern matches a `Set` or a `Map` that is beside the `List` in a union, because these
  have an iterator too.
- An array pattern and a tuple pattern still cannot tell an array from a tuple of the same length
  or more (ADR 0333), so `[a, ..._]` on `[number] | (string, string)` can give `a` a string.
- `let y = { t: "a", v: 1 }` has the type `{ t: string, v: number }`. Mochi lets `y` stand for the
  member with the tag `"a"`, and `tsc` refuses it if that union prints its literals.
- A constructor whose field has a union of named records gets no cast for that field. After a
  pattern reads a tag in it, the other names of that pattern have the type `never` in TypeScript.
- `switch` with `@{…}` patterns still has no arm with a pattern for another type (ADR 0334).
- On wasm these patterns are still an error at compile time.

## Rejected

- **Refuse a pattern that matches two members.** Then `Some(_)` and `None` on
  `Option<number> | Option<string>` are errors, although they are safe.
- **Let earlier arms select members.** It needs a type for the rest of a union after each arm. It
  can come later, because it only accepts more programs.
