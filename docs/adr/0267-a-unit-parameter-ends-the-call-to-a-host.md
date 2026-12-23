# 0267 A unit parameter ends the call to a host

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0059](0059-js-extern-conventions.md), [ADR 0064](0064-curried-extern-hosts.md), [ADR 0200](0200-js-backend-agrees-with-wasm.md)
- **Refs:** #324

## Context

These externs compiled with no error, and the program then did the wrong thing.

| Extern | Emitted | Result |
|---|---|---|
| `tick : (() -> ()) -> number -> (() -> ()) = "./fx" "tick"` | `_curry(3, $tick)` | `tick(f, 100)` waits for a third argument and never calls the host |
| `url : string -> Url = new "URL"` | `_curry(1, …)`, without the helper | `_curry` is not defined when the module loads |
| `today : () -> Date = new "Date"` | `new Date($a0)` | `new Date(undefined)`, an invalid date |
| `query : string -> Element = global "document" "querySelector"` | the bare method | the method has no `this` |
| `parseInt : string -> number -> number = global "parseInt"` | the bare function | `parseInt("10")` calls the host at once |

The first is a question of arity. `a -> (() -> b)` and `a -> () -> b` are one type, and
ADR 0064 keeps parentheses out of the call shape.

## Decision

**A `()` in an extern's signature is a call of its own.** No JS host takes a `()` argument,
so the parameters before it are the whole call to the host, and the host returns a function.
`a -> b -> () -> c` is `(a, b) => () => c`. A `()` in first place is a call with no arguments.
In a `send`, the receiver comes before the arguments and does not count.

This reads the type and not its parentheses, so ADR 0064 holds: both spellings have one emit.

`hostArity` in `ast/externs.mochi` is the one place with this rule. The JS and TypeScript
backends, the `.d.ts` sidecar of a host and the wasm backend use it. A host that returns a
function gets a `_curry` at arity 1 too, so `on("x", ())` passes the `()` to the result.

**A `global` with a member binds the object:** `globalThis["Math"]["pow"]?.bind(globalThis["Math"])`.
The wasm host does the same. The `?.` keeps a module loadable on a host that lacks the method.

**A `global` with two parameters or more gets a `_curry`**, as a module extern does.

`declCurries` asks the emitted text of an extern for `_curry`, so the helper cannot be
missing again.

## Consequences

- An effect that returns its cleanup has an honest signature.
- An extern that relied on `a -> () -> b` to delay a one-argument host now runs the host at
  the first call. No extern in this repository did.
- A host that returns a function with a real argument is not covered. `curried` reaches
  `(a) => (b) => c`, but only when all the arguments are there. `(a, b) => (c) => d` has no
  spelling. ADR 0064 names `curried(2)` for it.
- The wasm backend reports a host that returns a function as unsupported. Before, it made
  the same wrong call.

## Alternatives rejected

- **Parentheses as intent**, as #324 suggests. ADR 0064 rejected it, because `fmt` removes them.
- **`curried(2)` for this case.** The call without it stays wrong with no error.
- **An arrow around a method of a global.** Its parameter has no type in strict `tsc`.
