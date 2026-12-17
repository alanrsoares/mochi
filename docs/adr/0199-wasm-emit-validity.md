# 0199 — Wasm: emit validity

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0169](0169-wasm-arrays.md),
  [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0178](0178-wasm-top-level-values-are-globals.md),
  [ADR 0193](0193-wasm-structural-compare-and-sort.md),
  [ADR 0194](0194-wasm-optional-record-fields.md),
  [ADR 0196](0196-wasm-map-set-keys-and-literals.md),
  [semantics](../semantics.md)

## Context

A review of the wasm backend (#214, Stage 2) found valid programs that made
a module the engine rejects. The host reported "emitted module failed
validation (compiler bug)" at span 0..0, with no function name.

- A constructor call passed a record to `struct.new` without a fit. A
  record without an optional field went into a payload whose record type
  has it.
- `==` called the eq function of the first operand's type with a struct of
  the second type. `compare` on two record types gave a wrong capability
  diagnostic.
- The start function set every top-level value, and each value's
  temporaries are its locals. An engine accepts at most 50,000 locals in a
  function. 255 values of 100 `compare` calls went over the limit.
- `array.new_fixed` takes at most 10,000 elements in an engine. An array
  literal of 10,001 elements failed.

A set literal `#{a, b}` was "unsupported expression". A map literal whose
values are unit was "unsupported record".

## Decision

1. **Constructor arguments fit the payload.** A constructor call fits each
   argument to its field's type, as a function call does (ADR 0194).
2. **`==` and `compare` fit one operand to the other.** When the two
   operands are records of different types, the target is the operand
   whose labels hold the other's labels, so the fit keeps every field.
3. **Init functions hold the top-level values.** The values compile in
   order into init functions. A value starts a new function when the
   current one has 10,000 locals. The start function runs the first part
   and then calls the others in order. Each value still has its own
   locals. One value with more than 50,000 locals still fails.
4. **A long array literal is split.** A run of more than 10,000 elements
   is split into runs of 10,000. The parts join as a spread joins them.
5. **A set literal is `Set.fromArray` of its array.** `unpattern` rewrites
   `#{a, ...s}` to `Set.fromArray([a, ...s])`. A `Set` is its array of
   distinct elements (ADR 0176), so a spread of a `Set` is a spread of its
   array. The array keeps the literal's span, where the type is `Set<T>`.
   Emit adds the type `[T] -> Set<T>` at an empty span at the literal's
   end, so mono resolves the reference as it resolves a written
   `Set.fromArray`.
6. **A map literal's entries have the entry type.** The entry tuples have
   an empty span. Emit types it as the tuple `(K, V)` from the literal's
   type, because unit and bool share the i32 rep.
7. **An invalid module names its function.** The host compiles the module
   again to get the engine's message. It reads the function index from the
   message (V8: among all functions; JavaScriptCore: among the module's own
   functions), and the name from the name section. The diagnostic keeps
   span 0..0: the host has no span for a function.

8. **`compare` reads an absent field as `None` on JS too.** The JS runtime
   compared key names first when two records had different key sets, so it
   ordered a record without an optional field after one with it. The
   semantics say that an absent field is `None`, before any `Some`. The JS
   runtime now walks the sorted union of the keys, with an absent key
   before a present one. A `Dict` orders the same way: a `Dict` and a
   record with the same keys compare equal, so one rule keeps the order
   transitive. ADR 0194 records this amendment.

## Consequences

- Oracle cases cover each fit, the absent-field order of `compare`, a
  10,001-element literal, set literals with a spread and in a generic
  function, and a map literal with unit values. A `wasm-emit` case builds
  260 values of 100 `compare` calls (52,000 locals) and checks the order.
- The JS backend compiles a set literal to `new Set([...])`. So a set
  literal of records or arrays keeps equal members apart on JS, but not in
  `Set.fromArray`. Wasm follows `docs/semantics.md` (members compare by
  `==`). The oracle has no such case until the JS backend agrees.
- A set literal of functions, or of a `Set`, is still a diagnostic: mono
  does not resolve `Set.fromArray` for a member type that `==` cannot
  compare.
- The emitter still joins code with `++`, so the cost of one function grows
  with the square of its size. The review measured this; it is not fixed
  here.
