# 0219 — Wasm: an `extern type` keeps a host marker

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0216](0216-wasm-user-ffi-externs.md),
  [ADR 0218](0218-wasm-union-ops-run-the-runtime.md)

## Context

The wasm emitter rewrote each `extern type` to `string` (ADR 0216), so a
host value travels as an `externref`. `==`, `compare` and `show` on one then
called the string builtins, which trap on a value that is not a string. The
host imports of ADR 0218 already run the runtime's `eq`, `compare` and
`show` on any JS value.

## Decision

1. **An `extern type` becomes `$host`, not `string`.** No identifier can
   spell the name. The root widen maps `$host` to `string`, so its rep and
   every type switch stay as before.
2. **`$host` is a JS value, as a mixed union is.** `==`, `compare`, `show`
   and an interpolation hole on one call the ADR 0218 imports, and a module
   that holds one imports them.

## Consequences

- `==`, `compare` and `show` on a host value agree with the JS backend.
- `$host` inside a record or a variant still compares through the struct's
  own `eq`, which calls the string builtin on that field.
