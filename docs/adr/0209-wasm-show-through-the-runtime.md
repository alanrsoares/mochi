# 0209 — Wasm: `show` on a compound value runs the runtime's `show`

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0175](0175-wasm-show-str-and-externs-as-imports.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [semantics](../semantics.md), issue #214 (Stage 2)

## Context

On wasm, `show` took only a number, a bool or a string. A program that
shows an array, a tuple, an `Option` or its own variant was a diagnostic.

The JS `show` walks the value at run time. A wasm copy of it would need one
printer per struct type, as `==` and `compare` have, and it would have to
repeat each rule of the JS `show` byte for byte.

## Decision

1. `show` on a struct type converts the value to its JS value with the
   export converter of ADR 0180, then calls the runtime's `show` through
   the import `mochi:host` `show`. The JS value is the JS backend's value,
   so the text is the same by construction.
2. `show(())` is `"undefined"`, as JS `String(undefined)`.
3. These stay diagnostics, because the JS text depends on facts the
   struct does not keep:
   - a record with two or more fields: JS prints the fields in the order
     the object was built, and a struct keeps them in label order;
   - a type that holds unit, which converts as a bool (`false`, not
     `undefined`). This includes a type variable that defaults to unit, as
     in `show(Ok(2))`, where the error type is free;
   - a type that holds a function, a `Set`, a `Map` or an optional field,
     which do not convert.

## Consequences

- The cost is one converter per struct type that `show` reaches, and one
  import. A program with no `show` on a compound value gets neither.
- `show` allocates the JS value. `show` is for output, not a hot path.
- A wasm module that shows a compound value needs the host's `mochi:host`
  imports, as an export that converts already does.
