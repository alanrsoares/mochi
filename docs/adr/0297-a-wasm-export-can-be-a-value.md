# 0297 A wasm export can be a value

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0180](0180-wasm-exports-convert-js-values.md), [ADR 0178](0178-wasm-top-level-values-are-globals.md)
- **Refs:** [ADR 0296](0296-a-function-crosses-between-wasm-and-js.md), [ADR 0234](0234-wasm-cli-watch-and-portable.md)

## Context

On wasm, `export let limit = 10` was a diagnostic, because an export had to be a function. So was
`export let inc = add(1)`, and even `export let sum = add`. A program had to write
`export let limit = () => 10`, which then is another program on the JS backend.

A top-level value is already a wasm global (ADR 0178). A wasm export can be a global, and JS reads
it as a `WebAssembly.Global` with `value`.

## Decision

1. **An exported value is an exported global of its own.** The start function fills it after the last
   top-level value, in the form of an export's result: a number or a string as it is, a bool as `0` or
   `1`, and a record, a variant or an array as a JS value, with a bool inside it as `true` or `false`.
   A unit is `undefined`.
2. **The global is a copy.** A program's global can hold a wasm struct, which JS cannot read. A
   write from JS to the copy does not change the program.
3. **A value with a function type is an exported function.** The host calls `exports.inc(2)`, and does
   not see how the source makes the function. One call takes the arguments up to the result or up to a
   unit, as in ADR 0296.
4. **The limits are those of an export's signature.** A `Set`, a `Map`, a `Task` or an optional field in
   the type is a diagnostic, and so is a generic value such as `[]`.

## Consequences

- A host reads `exports.limit.value`, where the JS backend gives `limit`. An engine that imports a
  wasm module as an ES module gives the value itself (Node 26 does).
- A module whose values are numbers and bools needs no import for them.
- A value converts once, when the program loads, also when no host reads it.
- A function value has one more call than a function that the source writes as a lambda.

## Rejected

- **Export a function that gives the value.** `exports.limit()` has the form of a different program,
  and an import of the module as an ES module could not give the value.
- **Export the program's own global when its value needs no conversion.** The global must be
  mutable, since the start function sets it, so JS could change the program.
- **Export a function value as a global with a JS function.** `exports.inc.value(2)` shows the host
  whether the source has a lambda or a call.
