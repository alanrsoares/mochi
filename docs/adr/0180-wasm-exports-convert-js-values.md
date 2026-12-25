# 0180 — Wasm: exports convert to and from the JS backend's values

- **Status:** Accepted
- **Extended by:** [ADR 0296](0296-a-function-crosses-between-wasm-and-js.md) (functions), [ADR 0297](0297-a-wasm-export-can-be-a-value.md) (values)
- **Date:** 2026-12-17
- **Refs:** [ADR 0162](0162-wasmgc-stage-1-design.md) item 7,
  [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [ADR 0179](0179-wasm-structural-equality.md),
  [semantics](../semantics.md),
  issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0179 left the lexer graph blocked on the signature of its export
`lex : string -> Result<[Located], LexError>`. A wasm export took only
numbers, bools and strings. A record, a variant or an array is a WasmGC
struct or array, and JS cannot read its fields.

ADR 0165 makes wasm a general-purpose backend on the hosts the JS backend
runs on. A caller that moves from the JS module to the wasm module should
get the same values back.

## Decision

1. **An export converts at the boundary.** An exported function whose
   signature holds a record, a variant or an array is exported through a
   wrapper, `<name>@export` in the name section. The wrapper takes and
   returns `externref` for each such value. It converts each argument from
   the JS backend's value, calls the function, and converts the result to
   the JS backend's value. A scalar export keeps its signature, and a top-level
   `bool` stays the `i32` 0 or 1 (ADR 0162 item 7).
2. **The JS backend's layout.** A record is an object of its labels. A
   variant value is an object of its tag key and tag (ADR 0156) and its field
   keys, from the same `keysOf` that the JS backend uses. An array is a JS
   array. A number is a JS number, a bool inside a value is a JS boolean,
   and a string is already a JS string.
3. **Two converter functions per struct type.** Each struct type that an
   export's signature reaches gets `__toJs@<key>` and `__fromJs@<key>`, after
   the eq functions (ADR 0179). A recursive type calls its own converter.
4. **Host imports do the JS side.** The converters call eleven functions from
   `mochi:host`: make, read and write an object or an array, and box or unbox
   a number or a bool. `wasmImports` supplies them, and the field keys and
   tags are string literals, as in ADR 0173. No compile option is needed, so
   a Worker can load the module (ADR 0165 item 6).
5. **An unknown tag traps.** `__fromJs` of a variant compares the tag with
   each constructor's. If none matches, it runs `unreachable`.
6. **Functions and sets stay diagnostics.** A closure has no JS value that
   calls back into wasm in this slice. A `Set` shares its struct type with an
   array (ADR 0176), so its converter would return an array.

## Consequences

- `test/wasm-emit.spec.ts` ("exports convert to and from the JS backend's
  values") checks variants with positional and named fields, a record with a
  bool, a string and an array, `Option`, `Result` of an array of variants, and
  a trap on an unknown tag, against the JS backend.
- The lexer graph compiles to wasm. The same block checks that the wasm
  `lex` returns the same tokens as the JS `lex` on two compiler sources and
  on lex errors. On all 65 compiler sources it agreed. It took 156 ms against
  110 ms for JS, conversion included.
- Each call copies its values. A caller that passes a large value back and
  forth pays for each copy.
- A record built in wasm has its keys in label order, not in source order.
  `eq` and `toEqual` ignore the order; `JSON.stringify` does not.
- A malformed argument, such as a missing field, is not checked: a missing
  number becomes `NaN`, and a missing string traps when it is used.

## Alternatives rejected

- **Opaque references.** Exports pass WasmGC references through. Calls are
  cheap, but JS cannot read the result, so the wasm module is not a drop-in
  replacement for the JS one.
- **A JS wrapper around the instance.** The host could convert with a type
  table that the module carries. Each host would need the wrapper, and the
  exports of the instance alone would still be opaque.
