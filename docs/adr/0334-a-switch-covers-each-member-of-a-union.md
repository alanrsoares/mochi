# 0334 A switch covers each member of a union

- **Status:** Accepted
- **Date:** 2026-12-29
- **Extends:** [ADR 0269](0269-a-switch-over-a-string-union-is-exhaustive.md),
  [ADR 0333](0333-a-pattern-tests-the-member-of-a-union.md)

## Context

The rules of a `switch` ran without types. They took a record, a tuple, `()` or `[...all]` for a
pattern that matches every value, and they knew only the constructors of one type:

```mochi
let f = (x: { k: number } | number) => switch x { | { k } => k }
f(5)      // undefined, and the type is number

let g = (x: Option<number> | number) => switch x { | None => 0 | Some(n) => n }
g(5)      // non-exhaustive match

let h = (x: { k: number } | number) => switch x { | { k } => k | _ => 9 }
          // was an error: "unreachable arm"
```

## Decision

- A record, a tuple, `()`, an array or a constructor pattern matches only its own member of a
  union. The `switch` must cover the other members, or have `_`.
- Inference tests this after the whole module has typed, in `infer/literal-switches.mochi`, as for
  the strings of ADR 0269. It reads each pattern with the type of its place and gives
  `usefulness.mochi` a row. In the column of a union, each member is one case (`MUnion`). All the
  string literals of a union are one case.
- An arm is unreachable when a record, a tuple, `()` or `[...all]` above it, without a guard,
  matches all the values that the arm matches. Inference reports this, because `{ k }` hides `_`
  on a record and not on a union. The checker still reports an arm after `_` or after a name.
- A `switch` on a union can name the constructors of two types. On another type, inference reports
  the mix as `cannot unify V with W`, and the checker has no rule for it.
- The code generators omit a test only for a pattern that needs none at its place.

## Consequences

- A program that has such an incomplete `switch` does not compile until it has an arm for the rest.
- These errors are `type` errors and show when the module has no other type error.
- WebAssembly has no code for these patterns on a union. It gives a diagnostic, as before.
- A destructuring parameter or `let` on a union is a type error, as before.
- Two types of a union can have one runtime tag, from `@as`. A pattern for such a constructor is an
  error, because its test matches the values of both types.
- A `switch` with `@{…}` patterns has no arm for another type, because it reads its value as a sequence
  before it tests an arm.

## Limits

- `List` patterns on a union with a string have no test of the member, and `{ size: 1 }` matches a
  `Set` (ADR 0333).
- `C(_)` and then `C(0)` is accepted, although the second arm cannot match. `tsc` refuses its
  output.
- The check for equal tags does not see a constructor that comes from `import * as`.
- `@{h, ..._}` and then `_` on a union with a type that is not a sequence fails when it runs.

## Rejected

- **Require `_` on each union.** Then a `switch` that names every member needs a dead arm, and a
  new member of the union gives no error.
