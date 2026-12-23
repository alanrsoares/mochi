# 0271 The branches of a JSX child may differ

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0055](0055-component-prop-contracts.md),
  [ADR 0217](0217-wasm-mixed-unions-are-js-values.md)
- **Refs:** #324

## Context

A JSX child is text, a number or markup, and `<p>{a}{b}</p>` may mix them. The two branches
of a conditional had to have one type, so `{empty ? "" : <b>new</b>}` was an error. The only
markup with nothing in it is `<></>`.

## Decision

When a conditional or a `switch` is itself the expression in a child hole, each of its
branches may be text, a number or markup. The same holds for a conditional or a `switch`
that is directly a branch of it.

- The branches unify first, as everywhere. Only when that fails, and both types are types of
  a child, the value gets the union of the two: `string | VNode`.
- A plugin gets the rule as `InferApi.inferMixed`, with a function that accepts a type. The
  core does not know what a child is.
- In WebAssembly the union is a mixed union (ADR 0217), so a number in such a branch is
  boxed. A conditional or a `switch` takes the type of its node when one branch is a JS
  value and another is not.

## Consequences

- Nothing else changes: an attribute, a `let` in the hole, a component that returns a
  conditional and a spread child `{...items}` need one type in every branch.
- A `bool` is still not a child. Write `{on ? <b>on</b> : ""}`.

## Rejected

- **Let `string` unify with `VNode`.** Then a string goes where a program needs markup, in
  every expression.
- **Give an empty string literal the type of markup.** It solves only `""`, and a text or a
  number beside markup needs the same.
