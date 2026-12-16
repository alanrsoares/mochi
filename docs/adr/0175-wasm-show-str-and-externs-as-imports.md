# 0175 — Wasm `show`, the rest of `Str`, and externs as imported functions

- **Status:** Accepted
- **Date:** 2026-12-17
- **Amends:** [ADR 0173](0173-wasm-strings-and-host-imports.md) (its next slice)
- **Refs:** [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md),
  [semantics](../semantics.md), issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0173 put strings in wasm with the JS String Builtins. It left out `show`,
the rest of `Str` and user `extern`s. Each one needs a host function that the
builtins do not have: `String(n)`, `JSON.stringify`, case mapping, `trim`,
`indexOf`, `replaceAll` and `Number(s)`.

## Decision

1. **An extern is an imported function.** A wasm module imports each extern
   that one of its functions calls, from the extern's module and name. An
   extern that no function calls is not imported. `global "X" "y"` imports `y`
   from `mochi:global:X`, and `wasmImports` resolves it on `globalThis`. A
   host adds the import objects for any other module.
2. **An extern's signature.** The parameters are numbers or strings, and the
   result is a number, bool or string. A bool parameter is a diagnostic,
   because JS would get `0` or `1`. `get`, `set` and `new` externs, partial
   application and a generic extern are also diagnostics.
3. **One mechanism for the host helpers.** The helpers in
   `wasm/strings.mochi` declare their host functions as externs from
   `mochi:host`, and `wasmImports` supplies them. A Worker gets them the same
   way as the ADR 0173 polyfill. The builtins host must also pass
   `wasmImports` when a module imports from `mochi:host`.
4. **All of `Str`.** `get`, `concat`, `contains`, `startsWith`, `endsWith`,
   `join`, `split`, `chars`, `toNumber`, `toUpper`, `toLower`, `trim` and
   `replace` are Mochi helpers in `wasm/strings.mochi`. Only case mapping,
   `trim`, `indexOf`, `replaceAll` and `Number(s)` cross to the host.
5. **`show` on a number, bool or string.** `mono.mochi` resolves `show` by its
   argument's type to `__wasm_show_<type>`. Structural `show` of records,
   variants and arrays is a diagnostic until a program needs it.

## Consequences

- `test/wasm-emit.spec.ts` checks `show` and every `Str` member against the JS
  backend, on both the builtins host and the polyfill host.
- `Str.get` at a non-integer index truncates toward zero in wasm. The JS
  backend gives `Some(undefined)` there, so only integer indices agree.
- Every host call crosses the wasm boundary. `split` and `contains` call
  `indexOf` once per match.
