# 0263 A parameter list has each name once

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md) (how a label's value is read), [ADR 0200](0200-js-backend-agrees-with-wasm.md) (a call with no argument, at every arity)

## Context

Codegen joins a chain of curried lambdas into one JavaScript parameter list. JavaScript
allows a name once in such a list, so these programs compiled to code that does not parse:

```
let f = a => a => a            // hides the outer parameter
let g = (_, k, _) => k         // ignores two arguments
let h = (a, a) => a            // a mistake
```

The wasm backend was correct for the first two. The checker accepted the third, and also a
pattern such as `(a, Some(a))`, unless the pattern was an or-pattern.

## Decision

- **Hiding is legal.** The join stops before a lambda that binds a name again. That lambda
  is an arrow of its own, and `_curry` applies it to the arguments that are left.
- **`_` is legal more than once.** It binds nothing. Each `_` but the last prints as
  `_$0`, `_$1` and so on. In a type, a `_` parameter gets a positional name, `_0`.
- **A name twice in one written list is an error:** `duplicate parameter 'a'`. For a
  pattern it is the message that or-patterns had: `pattern binds 'a' more than once`.

The tests for this found two more faults, which this change also corrects:

- **A call with no argument is never a partial call.** `_curry` followed that rule only at
  arity 1. `f()(1)`, for `let f = (~a = 5) => c => a + c`, gave a function in JavaScript
  and `6` in wasm. Now each arity passes the unit argument.
- **A label's value is read once.** The output was `$lab.b != null ? $lab.b : d`, which
  `tsc --strict` does not narrow. It is now `$lab.b ?? (d)`, and `_opt($lab.b)` for a label
  that is an `Option`.

## Consequences

- A lambda that hides a parameter is slower to call than a joined one, because its
  arguments arrive in two calls.
- JavaScript code that calls a curried Mochi function with no argument now applies
  `undefined`. Before, it got a function back.
