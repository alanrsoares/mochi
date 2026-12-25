# 0295 A tail `let` prints as statements in each branch

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0285](0285-a-tail-match-prints-as-statements.md)
- **Refs:** [ADR 0035](0035-empty-collection-seed-typing.md), [ADR 0242](0242-codegen-asks-for-a-form-once.md)

## Context

A `let` at the start of a function was a `const`. Two other forms of `let` at the end of a function
still made an arrow function and called it at once:

- a `let` in a branch of a ternary: `c ? ((m) => m * m)(n) : n`. ADR 0285 made an `if` of a ternary
  only if a branch ended in a match.
- a `let` with a pattern, `let (a, b) = v in …`: `(([a, b]) => a + b)(v)`. The parser writes it as a
  call of a lambda.

Code with calculations has many of these. In a port of the steering code of a game, functions had
up to ten arrow functions, one in the other.

## Decision

At the end of a function, both are statements:

```js
const f = (n) => {
  if (n > 0) {
    const [a, b] = split(n);
    const m = a * b;
    return m + m;
  } else {
    return n;
  }
};
```

- `needsStatements` in `forms.mochi` decides if a ternary is an `if`. A branch with a `let` or a
  `loop` now counts, as a match did before.
- `patternLet` in `ast/names.mochi` finds a `let` with a pattern. The formatter uses it too.
- The names of a pattern follow the rules of a plain `let` in a block. If a value before the
  pattern, or the value of the pattern itself, reads an outer name that the pattern hides, the
  arrow function stays. `let (a, b) = (b, a) in …` is such a case.
- A `let` inside an expression, such as `1 + (let m = n in m * m)`, keeps the arrow function.
- TypeScript output has the same form.

## Consequences

- One steering call of the port takes about 24% less time on Bun with 6 ships, and about 15% less
  with 100. With 400 ships the best run takes 12% less, but the median is the same. The port had
  the direct calls of [ADR 0294](0294-a-complete-call-of-an-extern-goes-to-the-host.md) before and
  after.
- The output reads like the source, and a stack trace has no frame for a `let`.
- The compiler gets the same change. The TypeScript build of the CLI graph takes about 6% less time,
  the median of three runs. The time for inference and JavaScript output is the same within noise.

## Rejected

- **Statements for a `let` inside an expression.** The `const` must then go before the whole
  expression, and this changes the order of evaluation.
