# 0293 A wasm import carries the words of its host

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0216](0216-wasm-user-ffi-externs.md), [ADR 0278](0278-an-extern-says-how-its-host-fails.md)

## Context

An extern can say `try`, `nullable` or `curried` before its host. The JS backend
writes `_try`, `_opt` or a chain of calls around the host. The wasm backend gave a
diagnostic, so a module such as `packages/web/location.mochi` did not compile to
wasm.

An `Option` and a `Result` already convert at the boundary (ADR 0206). Only the
code that makes them from the answer of the host was missing.

## Decision

1. **The module name of the import carries the words.** The extern
   `try nullable "./dom.js" "find"` imports `find` from
   `mochi:try nullable:./dom.js`, and `nullable send "get"` imports from
   `mochi:nullable:mochi:send:get`. The type of the import is the type of the
   signature, with the usual conversions.
2. **`wasmImports` applies the words** with the `_try` and `_opt` of the runtime.
   A `try` holds the read of a global too, because a read of `localStorage` can
   throw.
3. **`wasmImports(mod, hosts)` takes the modules of the program's other externs.**
   It puts them in its result, and it finds there the host of an extern with words.
   The Vite plugin passes the object that `init` gets.

## Consequences

- An extern without words has the same import as before. A host that adds its
  modules to the result of `wasmImports` still works for those externs only.
- A module or a name that is not in `hosts` is an error when the instance starts.
  It is not an `Err` of the program.
- A `set` with a word on a Mochi record is a diagnostic. The host would write to a
  copy of the record. A `set_index` on a record or an array is a diagnostic too, with
  or without a word. Before, it compiled and the program did not see the write.
- An extern that is a value, not a function, is read when `wasmImports` runs. This is
  before the first line of the program, also without a word. The JS backend reads a
  global at the line of the extern, so a program that changes the global before that
  line gets another value.
- `meta` and `lazy` externs stay diagnostics: they belong to the JS module that
  holds them.

## Rejected

- **Catch the exception in wasm.** `WebAssembly.JSTag` is not in every engine that
  the project supports, and the program would still need the host to make a
  `HostError`.
- **Import the host as a value and call it through a helper.** The host would need
  no second argument, but each call would put its arguments in an array.
