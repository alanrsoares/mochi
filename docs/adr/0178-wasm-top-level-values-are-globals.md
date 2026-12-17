# 0178 — Wasm: top-level values are globals set by a start function

- **Status:** Accepted; item 5 on generic values superseded by [ADR 0187](0187-wasm-generic-values-per-instance.md)
- **Date:** 2026-12-17
- **Refs:** [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [ADR 0177](0177-wasm-modules-link-into-one-module.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0177 left the lexer graph blocked first on top-level values: `cr`,
`digitChars` and `idStartChars` in the lexer, and a record value in
`str-scan.mochi`. Until now, a top-level `let` whose value is not a lambda
was a diagnostic.

The JS backend emits a top-level value as a `const`. JS evaluates it once,
when the module loads, in source order, and dependencies load first. A read
before the `const` runs throws.

A wasm global's initializer must be a constant expression. It cannot call a
function, so most values cannot be initializers.

## Decision

1. **One mutable global per value.** Its type is the value's type. A
   reference global is nullable (`ref null`), because it starts as
   `ref.null`. A number starts at `0`, a bool at `0`, a string at
   `ref.null extern`. A read of a reference global adds
   `ref.as_non_null`.
2. **A start function sets them.** The function evaluates each value in
   source order and stores it with `global.set`. The `start` section runs it
   at instantiation. The linked graph (ADR 0177) has dependencies first, so
   a dependency's values are set before those of the modules that import it.
3. **Values go through the same passes as functions.** `lift.mochi` lifts
   the lambdas inside a value, `mono.mochi` renames its references to generic
   functions, and its literals, externs and function values are collected as a
   function's are.
4. **A read before the value is set is a diagnostic.** The emitter follows
   the names that a value's expression uses, through function bodies, to the
   top-level values it can reach. If it reaches itself or a later value, that
   is a diagnostic at the value. JS would throw there. A number global would
   give `0`, which is a wrong answer and not an error.
5. **Exported values and generic values stay diagnostics.** An exported
   wasm global is a `WebAssembly.Global`, not the value, so it does not agree
   with the JS export. A generic value, such as `let none = None`, has no
   single wasm type.

## Consequences

- `test/wasm-emit.spec.ts` ("top-level values agree with the JS backend")
  checks numbers, records, variants, strings, a `Set`, a mapped array, and a
  closure from a generic function against the JS backend. It also checks that
  values are set once, in source order, at instantiation, through an extern
  that records its calls. The modules block checks that a dependency's values
  are set first.
- The read-before-set check is conservative. It follows every name that a
  function body uses, also on a branch that does not run during
  initialization. Such a program runs on JS but gets a diagnostic on wasm.
- The lexer graph now stops at the non-scalar signature of `lex`, `Ok` and
  `Err` patterns, and an `==` that the slice does not cover.

## Alternatives rejected

- **A value as a nullary function, called at each read.** It is simple, but
  it runs the value again at each read. `isDigit` would build its `Set` on
  each character, and an extern with an effect would run more than once.
- **Lazy globals with an "is set" flag.** Each read would need a branch, and
  the order of effects would depend on the first read, not on source order.
- **Box every global so each read can trap.** A null check on a boxed number
  catches an early read at run time, but each read pays a load and a check.
  The static check costs nothing at run time.
