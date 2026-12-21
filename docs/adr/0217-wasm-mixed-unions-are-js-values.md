# 0217 — Wasm: a mixed union is a JS value

- **Status:** Accepted; decision 4 superseded in part by [0218](0218-wasm-union-ops-run-the-runtime.md)
- **Date:** 2026-12-21
- **Refs:** [ADR 0081](0081-string-literal-unions.md),
  [ADR 0133](0133-preserve-singleton-literal-unions.md),
  [ADR 0173](0173-wasm-strings-and-host-imports.md),
  [ADR 0216](0216-wasm-user-ffi-externs.md), issue #214

## Context

A union type is TypeScript-shaped (ADR 0081): `"a" | "b"`, or a union of
other types, such as `number | (number -> number)`. The checker has no
narrowing. A union unifies with each of its members, so a union value can
stand for a member, as on JS. On JS a union value is the member's value.

The wasm backend had no rep for a union. Each function whose type held one
was a diagnostic. The last capability case in the oracle,
`conformance/runtime-tuple-let-union`, is such a program.

## Decision

1. **A union of one base is that base.** The members widen as literals
   widen: `"a" | "b"` is a string and `1 | 2` is a number.
2. **A mixed union is a JS value.** A union of more than one base is an
   `externref`, the rep that a string has. A value crosses to and from JS
   unchanged, as on JS.
3. **The fit points box and unbox.** Where a member's value meets a union
   (an argument, an annotated `let`, a result, a switch arm), the host
   boxes a number or a bool. A record, a variant or an array converts to
   its JS value, as an export's value does (ADR 0180), and
   `extern.convert_any` makes a closure an `externref`. Where a union meets
   a number or a bool, such as a condition, the host unboxes it. A module
   that holds a mixed union imports the host's box functions. A call whose
   result must box is a plain call, not a tail call.
4. **An operator, `compare`, `show` and an interpolation hole on a mixed
   union are a diagnostic.** They would reach a string builtin, which traps
   on a value that is not a string.

## Consequences

- The oracle has no capability cases: each case agrees with the JS backend.
- A closure in a union is an opaque `externref` on the JS side. JS cannot
  call it, and a union value that holds a closure cannot become a struct
  again.
- `==`, `compare`, `show` and interpolation on a mixed union were missing;
  [ADR 0218](0218-wasm-union-ops-run-the-runtime.md) adds them with host
  imports.
