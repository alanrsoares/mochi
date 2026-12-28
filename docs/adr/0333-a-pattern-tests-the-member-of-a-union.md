# 0333 A pattern tests the member of a union

- **Status:** Accepted
- **Date:** 2026-12-28
- **Extends:** [ADR 0332](0332-a-name-beside-a-literal-takes-the-type-of-the-value.md)

## Context

A pattern with parts was compiled as if the value could have one shape only. On a union, the
JavaScript and the TypeScript read a part of a value that can be something else:

```mochi
let f = (x: string | [string]) => switch x { | [a, b] => a | _ => "other" }
f("bc")   // "b", and must be "other"

let g = (x: V | ()) => switch x { | C(n) => n | _ => 9 }
g(())     // TypeError: undefined is not an object
```

`tsc` refused most of these programs, because it saw a read of `_tag` or `length` on a member
that does not have it.

## Decision

- For a pattern on a union, inference keeps the type of the place that the pattern reads. It uses a
  span that no source node has (`placeSpan`), so the table of types is the only carrier.
- Codegen tests the member first, and only what the other members make necessary:
  - an array or a tuple: `Array.isArray(x)`, and the length of a tuple beside another list;
  - a constructor: `typeof x === "object"`, and `"_tag" in x` beside another object;
  - a record: `typeof x === "object"`, no array, no tag of a variant (`_tag`, or the key of a
    `@tag` in scope), and each label that another record does not have;
  - `()`: `x === undefined`.
- An `extern type` can be a string or a number at run time, and codegen cannot see which names are
  one. Beside another named type, the test has `typeof`.
- If two members have the part that a pattern reads, as in `{ v: [string] } | { v: string }`, the
  place of the part is the union of the two types.
- `tsc` narrows with the same tests, so the two backends print the same text.
- A `switch` on a union does not print as a JavaScript `switch` on the tag (ADR 0259), because the
  value can have no tag.
- The declared type of a constructor's part is also a place. `N([true, b])` gives `b` the type
  `bool | string` when `N` holds a `[bool | string]`.

## Consequences

- The JavaScript of a pattern on a value that is not a union prints as before. In TypeScript, the names
  below a nested alias, as in `Some(C(n) as v)`, now have the type of the constructor.
- An array of two numbers and a tuple of two numbers are the same value on JavaScript. A pattern
  cannot tell them apart.
- A host object with a label of a record beside it matches the pattern of that record.
- A host object with an extra key does not match a record pattern, if the key is the tag key of a type
  in scope.
- A host function with properties does not match a record pattern, and a typed array such as
  `Float32Array` does not match an array pattern.
- On wasm these patterns are still an error at compile time.
- A list pattern (`@{a, ..._}`) has no test, so it still matches a string beside a `List`.
