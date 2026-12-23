# 0270 A lambda returns its annotated type

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md)
- **Refs:** #324

## Context

For `type Item = { label: string, detail?: string }`, a record without `detail`, or with a
`detail` that is always there, may be used where an `Item` is expected. That rule, `fits`,
read only the outermost type of an annotation. So `let item : Item = { label: "a" }` typed,
and `let item : string -> Item = label => { label }` did not.

## Decision

When the value of an annotated binding is a lambda, `fits` applies to what the lambda
returns. The parameters must have the same type on both sides, as before. A lambda that
returns a lambda is read the same way.

The lambda then has the annotated type and not the type of its body. Each backend makes the
annotated type where the lambda returns. WebAssembly needs this: a record with an optional
field has another layout there than a record that always has the field.

## Consequences

- The TypeScript output of an annotated lambda names the annotated type of a parameter,
  `(props: Props) =>`, where it wrote out the record before.
- The rule is only for a lambda that is the value of the binding. These stay errors:
  - A function value: `let item : string -> Item = make`. WebAssembly has no conversion for a
    closure that exists already.
  - A lambda after a `let`: `label => let n = 1 in k => { ... }`.
  - A lambda argument without a name: `Array.map(label => { label }, labels)` is an array of
    `{ label: string }`. Give the lambda a name and an annotation.
- The branches of a conditional or a `switch` must still have one type, so one branch cannot
  have the field while another branch leaves it out.
- A recursive lambda is read at its annotated type, so a result of its own does not stand
  for a record that always has the field.

## Rejected

- **Put the rule for functions into `fits`.** It then also takes a function value. JavaScript
  runs that, but WebAssembly made an invalid module for it.
