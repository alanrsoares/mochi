# 0285 A tail match prints as statements

- **Status:** Accepted
- **Date:** 2026-12-24
- **Amends:** [ADR 0113](0113-switch-lowers-to-ternaries.md) (the ternary chain is for expression position), [ADR 0147](0147-function-tail-match-statements.md) and [ADR 0259](0259-a-tail-match-on-result-or-option-is-a-switch.md) (more patterns are statements)
- **Extended by:** [ADR 0295](0295-a-tail-let-prints-as-statements.md) (a `let` in a branch, and a `let` with a pattern)
- **Refs:** [ADR 0242](0242-codegen-asks-for-a-form-once.md), [ADR 0261](0261-a-guarded-loop-arm-falls-through.md)

## Context

A match at the end of a function printed as a `switch` only when each arm had a different
constructor with plain fields. All other matches were an expression that makes and calls
closures: one for the matched value, one for each arm that binds a name, and one for each
guard. An optional field made one closure.

## Decision

**A match at the end of a function is statements with direct returns.** `tailForm` in
`forms.mochi` picks one of three forms, and both the printer and the reference counter ask it:

- the constructor `switch` of ADR 0147, for the same matches as before
- a test of an optional field
- one `if` for each arm, for guards, nested patterns, tuples, arrays, records and literals

```js
const $match = o;
if ($match._tag === "Some") { const { value: x } = $match; if (x > k) { return x; } }
if ($match._tag === "Some") { const { value: x } = $match; return x * 2; }
if ($match._tag === "None") { return 1; }
throw new Error("non-exhaustive match");
```

A guard that fails falls through to the next arm, as in a loop (ADR 0261). `genArms` prints
the arms of both.

**These are tails too:** each branch of a ternary that ends in a match, the end of a `do`
block, the body of a `let?` or `let!`, and a branch that leaves a loop.

**Scopes.** The matched value goes into a temporary that no source name can hide. Each arm has
its own block, because `const` hides an outer name from its whole block: a pattern or a `let`
may bind the name of the matched value. A match inside an arm takes another temporary.

A match inside an expression keeps its form. A lazy `List` keeps its function, and so does an
arm that TypeScript can type only through `match()`.

**Types.** TypeScript gives a `const` the narrow type that it knows for the value: `false`
for `let debug = false`. A test for `true` is then an error. So the temporary of a match on
literals has a cast to the full type when the matched value is a literal, a ternary, or a name
or field of a union type.

## Consequences

Microseconds, median of 6 fresh processes, Bun 1.5.0 and Node 26.15.0, on an Apple M5:

| Match | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Optional field | 218 | 90.5 | 93.4 | 84.0 | 81.6 | 84.9 |
| Guard | 176 | 36.3 | 34.3 | 90.7 | 50.2 | 40.5 |
| Nested patterns | 13.0 | 7.91 | 7.50 | 7.94 | 6.01 | 6.08 |

- The compiler gets the same change. On Bun, the format of all files takes 9% less time and
  the TypeScript build of the CLI graph 13% less.
- A recursive sum over an optional field is slower on Node: 0.87 became 1.49, the time of the
  handwritten JavaScript. V8 put the recursive call into itself through the closure, but does
  not do that for the direct call. On Bun it went from 1.31 to 0.76.
- An optional read from records with two fields is about 4% slower on Node, and is then equal
  to the handwritten JavaScript.
- The emitted text is longer: the seed bundles grow by 5% to 8%.

## Rejected

- `$optional != null` as the test: on Node, about half of the runs were 10% slower than the
  closure. Two tests, `!== undefined` and `!== null`, were not. Handwritten code with `!= null`
  showed the same two speeds on some inputs.
