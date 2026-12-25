# 0303 A place that a host can write has one type

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0280](0280-a-cell-keeps-state-between-browser-events.md)
- **Refs:** #324

## Context

A `let` got a type for each use, whatever its value was. That is right for a value that does not
change, but a `set` extern changes a field:

```mochi
let at = cell(None)
write(at, Some(1))
let text : Option<string> = at.value   // compiled, and held a number
```

Mochi has no mutable types, so a type does not say which record a host writes to.

## Decision

- If the value of a `let` calls a function, a type variable **in a place** is not quantified. All
  uses give it one type. A place is a field of a record, or an argument of a type that is not in
  the prelude.
- A constructor and an operator do not count as a call. A literal and a lambda call nothing.
- A variable in no place is quantified as before. So `map(f)`, a list and a `Task` stay generic.
- A module ends with no open variable. If an export can read a place that has one, that is an
  error at the place, which asks for its type. An export that only writes to the place, such as
  `v => write(at, Some(v))`, is not an error. Other open variables are quantified at the end.

## Consequences

- No program in the repository needed a change. The TypeScript output of `scc.mochi` got better:
  `new Map<number, number>()` in place of `new Map([])`.
- On wasm, a record made by a call has one instance, so ADR 0187 item 3 now applies to values such
  as a tuple with a list. One test of that ADR had a record, and has a tuple now.

## Not covered

- **A record literal,** such as `{ value: None }`, stays generic, and a `set` extern can write to it.
  A literal is the usual way to write a generic default value.
- **A function that holds a place of its own.** `makeSwap()` can return `a -> Option<a>` over a
  hidden cell. Its type is the same as the type of `map(f)`.
- **An extern that writes to an array,** such as a `send "push"`.
- **An exported place whose only open variable is a parameter,** such as `cell(_ => ())`.

## Alternatives rejected

- **The rule of Standard ML: a call never gives a generic type.** Then `map(f)` needs a lambda
  around it, and Mochi programs use such calls often.
- **A `mutable` mark on a record type.** It is a new form in the language, and a record type is only
  a name for its fields, so the mark would not travel with a value.
