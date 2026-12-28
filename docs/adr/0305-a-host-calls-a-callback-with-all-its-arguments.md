# 0305 A host calls a callback with all its arguments

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0064](0064-curried-extern-hosts.md), [ADR 0296](0296-a-function-crosses-between-wasm-and-js.md)
- **Refs:** #324

## Context

A Mochi function of two parameters went to a JS host in its curried form. A curried function
that gets one argument gives a function for the rest. So a host that left out the last argument
got a function, the body did not run, and there was no error:

```mochi
extern onEvent : (string -> number -> ()) -> () = "./h.js" "onEvent"
let a = onEvent((name, at) => log(name))   // the host calls f("open"), and nothing logs
```

A JS host leaves out arguments often, and TypeScript permits it.

## Decision

- A parameter of an extern whose type is a function of two or more parameters gets to the host
  as a plain function of that many parameters. An argument that the host leaves out is
  `undefined`, and one too many is dropped.
- A lambda in the call prints as `(a, b) => …`, with no `_curry`, in JS output. Any other value
  goes through the runtime helper `_host(n, f)`. The same function gives the same result, so
  `removeEventListener` finds it.
- WebAssembly does the same through the import `mochi:host.hostFn`.
- A callback of one parameter goes to the host as it is. If it is a partial call, such as `add(1)`,
  `_curry` drops each argument after the last parameter, when the result is not a function
  (2026-12-26). Before that, `items->map(add(1))` through an extern stopped with a `TypeError`.
- A callback of one parameter whose result can be a function goes through `_host(1, f)`
  (2026-12-28). The result is an arrow, a type variable, a `Task`, or a type name that is not a
  built-in data type; a union counts if one member does. A function that returns a function
  passes the arguments that are left to its result (ADR 0200), so the index of `items->map(f)`
  went there.
- `_host(1, f)` gives a class, a `function`, an object or a function with properties to
  the host as it is (2026-12-28). It can be a component: React tests for a class or a `memo`
  component, and reads its properties. Only an arrow that `_curry` made reads the number of
  its arguments.
- `_host` keeps the function that it made on `f`, or in a table if `f` is frozen. A property that
  `f` gets after the first call does not change which function the host gets, but the host can
  read it there (2026-12-28).
- On WebAssembly, `_host` decides too. A function that a module makes for JavaScript has its
  function of one argument as `_host1`, so a second module or the JavaScript backend finds it. A
  function that JavaScript gave to the module goes to a host as it is.
- A `()` in the callback's type ends its first call, as in ADR 0267.
- A `curried` extern keeps the curried form of its callbacks too.

## Consequences

- A host that calls `f(a)(b)` now fails with a `TypeError`, unless its extern says `curried`. No
  program in the repository has one.
- An argument that the host leaves out does not have the type that the signature gives. On
  WebAssembly a missing `number` is `NaN`, a missing `bool` is `false`, and a missing `string` stops
  the program when code joins it to another.

## Not covered

- **A function inside a record or an array** stays curried, and so does a parameter whose type
  is a type variable or a type name. The arity of an extern comes from the written arrows, and
  so does this.
- **A callback that the host gives back** is the plain function that the host got, so it needs the
  arguments that its extern writes in one call: `f(1, 2)` for `number -> number -> number`. With
  `type Adder = (number -> number)`, the callback `number -> Adder` takes one argument, so it is
  `f(1)(2)`. On wasm it is the closure again, so each grouping works.
- **A frozen callback that two modules give to a host** gets a wrapper in each module, because the
  function cannot keep one.

## Alternatives rejected

- **An error in the curried function for a call with too few arguments.** A partial call in
  Mochi looks the same at run time, so it would fail too.
- **A word on the extern for a plain callback.** The plain form is what JS hosts expect. The
  usual case would need the word, and without it the failure stays silent.
