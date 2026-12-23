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

- A branch unifies with the branches before it, as everywhere. Only when that fails, and each
  type is a type of a child, the value gets the union of them: `string | VNode`.
- A string union, such as `"a" | "b"`, is text.
- A variable without a type takes the type of the first branch that has one, and never the
  union. In `{switch n { | 0 => "" | 1 => <b /> | _ => x }}`, `x` is a `string`. Another use
  of `x` reads its type, and a union there would accept markup as text.
- A plugin gets the rule as `InferApi.inferMixed`, with a function that accepts a type. The
  core does not know what a child is.
- In WebAssembly the union is a mixed union (ADR 0217), so a number in such a branch is
  boxed. A conditional or a `switch` with a JS value in a branch is a JS value too when
  the type of its node is one.

## Consequences

- Nothing else changes: an attribute, a `let` in the hole, a component that returns a
  conditional and a spread child `{...items}` need one type in every branch.
- A `bool` is still not a child. Write `{on ? <b>on</b> : ""}`.
- The result of a function has no type yet in its own body. So `{n == 0 ? "" : f(n - 1)}` in
  `f` is an error, also when `f` has an annotation. Write an element, `<Tree n={n - 1} />`.

## Rejected

- **Let `string` unify with `VNode`.** Then a string goes where a program needs markup, in
  every expression.
- **Give an empty string literal the type of markup.** It solves only `""`, and a text or a
  number beside markup needs the same.
