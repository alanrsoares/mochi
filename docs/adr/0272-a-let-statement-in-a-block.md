# 0272 A `let` statement in a block

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0071](0071-do-notation.md)
- **Refs:** #324

## Context

`do { let a = n + 1; log(a) }` was a parse error. A value in the middle of a block
needed `let a = … in do { … }`, which adds a level of braces for each step.

## Decision

In a block, a `let` can end with `;`. Its name is in scope for the statements after it.
This is true for all forms: `let x`, `let x : T`, `let (a, b)`, `let?` and `let!`.

**The parser writes it as the `let … in` that exists.** The body is a block with the
statements after the `;`. No pass after the parser has a new node. When the next
statement is also a `let` statement, it is the body itself, so local functions side by
side still see each other (ADR 0067).

**The span tells the two forms apart.** A block from the source ends with `}`, after its
last expression. The block that the parser makes has no `}`, so it ends where its last
expression ends. `restOfBlock` in `ast/spans.mochi` reads this, and the formatter
prints `;` or `in` as the source has it.

A block of one expression emits as that expression. So `n => { let a = n + 1; f(a) }`
emits the same JS as the form with `in`.

The braces still group it: a function or a record in a block emits in parentheses, so
`do { x => x + 1 }(3)` is a call. The formatter keeps the `do` of a function body that has
no `;`, because `n => { n }` is a record.

## Consequences

- A block cannot end with a `let` statement. The error is that a `do` block needs a
  final expression.
- `{ let a = 1; a }` is a block only as the body of a lambda or after `do`, as before.
  The braces of a `loop` hold one expression, so a block there needs `do`.
- A `let` between two effects emits a function call around the rest of the block, as the
  form with `in` does. The output is correct, but it is not flat.

## Rejected

- **A flag on `ELetIn`.** Every pass that matches the node changes for a fact that only
  the formatter reads.
- **One canonical form.** The formatter would change each `let … in` at the end of a
  block that exists today.
