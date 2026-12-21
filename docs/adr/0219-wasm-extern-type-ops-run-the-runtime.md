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
2. **`$host` is a JS value, as a mixed union is.** `==`, `compare` and
   `show` on one call the ADR 0218 imports, and a module that holds one
   imports them. An interpolation hole takes only a string (ADR 0023), so
   a host value needs an explicit `show` there. A union whose one base is
   `$host`, such as `A | B` of two `extern type`s, is a host value too.
   `show` as a value at a host value or a mixed union is the helper
   `__wasm_show_host`, which calls the same `show` import.
3. **A struct's string fields compare through the runtime too,** when the
   module imports `eqAny` and `compareAny`: a string field may hold a host
   value or a mixed union's value, and its rep does not say which. On a
   string the runtime's `eq` and `compare` agree with the string builtins.

## Consequences

- `==`, `compare` and `show` on a host value agree with the JS backend.
- A record or variant that holds a host value or a mixed union compares
  as on JS. A module with either pays a host call per string field.
- A record literal fits a union field by boxing its member (ADR 0217).
