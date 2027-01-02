# 0325 A literal takes the type of its place

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0270](0270-a-lambda-returns-its-annotated-type.md),
  [ADR 0323](0323-an-optional-field-can-be-absent-inside-a-type.md),
  [ADR 0324](0324-a-lambda-learns-its-parameter-from-its-place.md)

## Context

The parts of a literal, and the branches of a conditional, got one type before the written type
was known. So two parts could not leave out different optional fields, though each part was correct:

```mochi
type Opts = { size?: number, name: string }
let many : [Opts] = [{ name: "a" }, { size: 1, name: "b" }]      // record missing field 'size'
let one : Opts = big ? { size: 9, name: "c" } : { name: "c" }    // record has extra field 'size'
```

The program had to give each part a name and a type. The message was about the other part, and not
about the type.

## Decision

- Inference first reads each program as before, as in ADR 0324. Only after an error, and only when the
  type of the place has an optional field or a union that is more than strings, it reads the value a
  second time. Each part of the value is then checked against its own part of that type.
- The places are the annotation of a binding, the parameter of a call, and the result of a lambda that
  has an expected type.
- The parts are the elements of an array, `List`, `Set`, `Map` or tuple, the fields of a record, the
  payload of a constructor, the body of a lambda, the branches of a conditional or a `switch`, and the
  last expression of `let … in` or a block. A part can have parts itself.
- In the second reading of a call, the arguments that have no such parts go first, then the literals
  and branches, and then the lambdas.
- An error inside a part that is a call or an operator starts no second reading, because the type of
  the place cannot correct it.
- A literal without an expected type follows the old rule: its first part decides. ([ADR 0331](0331-a-literal-takes-its-widest-part.md)
  changed this: the widest part decides.)

## Consequences

- Each program that was correct before is still correct, and has the same types and the same emitted
  code. In `(show(big ? n : 1), n + 1)`, where `show` takes a `number | string`, `n` still is a
  `number`.
- An error is about the part that is wrong and what the type says of it: `record has extra field 'c'`,
  where it said `record missing field 'c'`.
- A lambda that calls itself can have one branch that is a literal and one that is the call. ADR 0270
  refused that.
- A lambda that a lambda returns takes the rest of the written type:
  `let read : number -> Opts -> Option<number> = n => o => o.size` is correct.
- On wasm a literal that needs the second reading has the layout of the written type.
- A chain of calls such as `x->add([…])->add([…])` reads each call once. A call inside a literal is read
  again with that literal, so ten such levels that all need the second reading take about 20 ms.
- Callbacks in callbacks that each return a literal and each need the second reading take three times as
  long for each level: eight levels take about 0.1 s and ten about 1 s.
- In a program with an error, the message of the second reading can be about a correct part, when that part
  uses a name without a type. The first part that reads such a name gives it the wide type.

## Not covered

- `Array.concat([{ name: "a" }], [])` where an `[Opts]` is expected: only a constructor learns its
  payload from its result. Another function gets its arguments first.
- The update `{ ...base, items: [...] }` does not pass the type on to its fields.
- A `let` with a pattern, a `let?`, a `let!` and a `loop` do not pass the type on to their last
  expression.
- A collection that is a member of a union, `[Opts] | number`, does not pass the type on to its parts. A
  written type `[Opts]` on the array does. ([ADR 0341](0341-a-part-fits-inside-a-member-of-a-union.md)
  changed this: the only member with the shape of the literal gives the type.)
- The two sides of an operator have no expected type: `[either, 1] == [1, either]`, where `either` is a
  `number | string`, is still an error.

## Alternatives rejected

- **Join the parts of each literal to a record with optional fields.** `[{ a: 1 }, { b: 2 }]` would
  then have a type that no one wrote, and a wrong field name would not be an error.
- **Do so for each expected type.** Without an optional field or a union, the order of the checks
  only changes which error is shown.
