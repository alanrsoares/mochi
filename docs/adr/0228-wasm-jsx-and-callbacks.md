# 0228 — Wasm: JSX elements, records and closures cross to JS

- **Status:** Accepted
- **Date:** 2026-12-21
- **Extended by:** [ADR 0296](0296-a-function-crosses-between-wasm-and-js.md) (a function crosses at any position, with any number of parameters)
- **Refs:** [ADR 0216](0216-wasm-user-ffi-externs.md), [ADR 0215](0215-wasm-task-through-jspi.md), issue #214

## Context

The JSX plugin parses `<t a={x}>c</t>` to `h(t, { a: x }, [c])`, with the
call tagged `jsx`. `h` is a user extern such as
`extern h : a -> b -> c -> VNode = "preact" "h"`. The wasm backend had
three gaps:

- The `jsx` call was an unsupported expression.
- Inference types each child, but not the children array, which holds
  values of different types. The props record has no type at its span.
- ADR 0216 makes a struct at a type-variable extern parameter a
  diagnostic. A component tag is a closure, and the props are a record.

## Decision

- `lift` drops the `jsx` tag. When no child is a spread, the children
  become a call to the synthetic `$jsx`. The emitter makes a JS array
  (`arrNew`) and pushes each child, converted by its own rep.
- The props record gets a synthetic span. The emitter adds the type of
  that span: the closed record of its fields' types.
- At a type-variable extern parameter, a record, tuple or variant
  converts to JS through its `__toJs` converter.
- A closure of one parameter crosses as a JS function, if its parameter
  and result convert. Each such closure type gets a wrapper
  `(externref clo, externref x) -> externref`. The wrapper casts the
  closure, converts `x` from JS, calls the code and converts the result.
  The emitter passes the closure (`extern.convert_any`) and `ref.func` of
  the wrapper to the host import `mochi:host` `callback`. The host returns
  `x => wrapper(clo, x)`. The element section declares the wrappers.
- `VNode` is a host type (`externref`) unless the program declares a type
  of that name.

## Consequences

- A JSX tree with components, text, number and element children gives
  the same value on wasm and JS.
- A record that crosses at a type variable is a copy. A JS write to it is
  not seen by wasm. On JS it is the same object.
- A closure of more than one parameter, a spread child and a spread prop
  are still diagnostics.
