# 0173 — Wasm strings through the JS String Builtins, with a polyfill for Workers

- **Status:** Accepted
- **Date:** 2026-12-17
- **Amends:** [ADR 0162](0162-wasmgc-stage-1-design.md) item 8 (strings),
  [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md) item 6 (answers its open question)
- **Refs:** [semantics](../semantics.md), issue [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0165 orders the wasm slices: variants, records, closures and arrays are
done, and strings come next. ADR 0162 item 8 chose the JS String Builtins
(`wasm:js-string`) and `importedStringConstants`. Both need options at compile
time. ADR 0165 item 6 left one question open: a Cloudflare Worker imports a
precompiled module and cannot compile at run time, so can it use the builtins?

A probe on 2026-12-17 answered it:

| Host | Builtins | Same bytes, JS functions as imports |
|---|---|---|
| Bun 1.4.5 | work with the compile options | work |
| Node 24.22 | work with the compile options | work |
| workerd (module import) | not applied; compiling at run time is disallowed | work |

The builtins check each import's signature exactly. `substring`, `concat` and
`fromCharCode` return `(ref extern)`, not `externref`.

## Decision

1. **Representation.** A `string` is a JS string as `externref`. A record
   field, a variant payload, an array element, a closure's environment and an
   exported function's parameter or result may hold one.
2. **Imports.** A module that uses strings imports `length`, `charCodeAt`,
   `substring`, `concat`, `equals` and `fromCharCode` from `wasm:js-string`,
   with the builtins' exact signatures, and one immutable `externref` global
   per distinct literal from the module named `'`. A module that does not use
   strings imports nothing, so its bytes do not change.
3. **One set of bytes for every host.** Bun and Node compile with
   `wasmCompileOptions` (`builtins: ["js-string"]`,
   `importedStringConstants: "'"`). A host without them passes
   `wasmImports(mod)`: JS functions with the builtins' behaviour, and each
   literal read from `WebAssembly.Module.imports`. Both are in
   `@mochi/compiler/wasm/host`. An engine with the builtins ignores those
   entries, so a host may always pass `wasmImports`.
4. **Surface of this slice.** Literals, `==` and `!=`, `++`, interpolation,
   string patterns in `switch`, and `Str.length`, `Str.codeAt`, `Str.slice`
   and `Str.fromCode`. The `Str` helpers are Mochi in `wasm/strings.mochi`,
   typed with `arrays.mochi` and monomorphized like it (ADR 0169). Every hole
   of an interpolation is a string (ADR 0023), so the slice needs no
   number-to-string conversion.
5. **Lone surrogates.** A literal's import field name is UTF-8, which cannot
   hold a lone surrogate. Such a literal is a diagnostic, not a miscompile. A
   string value may still hold one at run time.

## Consequences

- `test/wasm-emit.spec.ts` checks every rule of the strings section of
  `docs/semantics.md` against the JS backend on both paths, over arbitrary
  code units and indices. `test/wasm-workerd.spec.ts` runs a string module on
  workerd through `wasmImports`.
- `show`, the rest of `Str`, and user `extern`s as imports come in the next
  slice. Each needs a host import beyond the builtins (`String(n)`,
  `JSON.stringify`).
- A literal with a lone surrogate needs `fromCharCodeArray` over a data
  segment (ADR 0162 item 8). Not built until a program needs it.
