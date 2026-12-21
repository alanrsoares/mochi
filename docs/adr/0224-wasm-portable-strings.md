# 0224 — Wasm: portable strings come from companion modules

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0173](0173-wasm-strings-and-host-imports.md), issue #214, `docs/wasm/stage0-report.md` (probes, 2026-12-21)

## Context

The probes found that import-free modules run in wasmtime, and that strings
are what keeps the rest out. A string is an `externref`. A module imports the
JS String Builtins (`wasm:js-string`) and one global per literal from the
module `'`. The same `externref` rep also carries mixed unions, `extern type`
values and `Task` handles, so changing the rep of a string would touch all of
those.

## Decision

1. **The main module does not change.** Portable strings are two companion
   modules that give the same imports.
2. **`portableStrings()`** (`packages/compiler/src/wasm/portable.ts`) gives
   `length`, `charCodeAt`, `substring`, `concat`, `equals`, `compare`,
   `fromCharCode` and `test`, with the builtins' signatures. A string is a GC
   `(array (mut i16))` of UTF-16 code units. It crosses as an `externref`
   through `extern.convert_any`, and back through `any.convert_extern` and
   `ref.cast`.
3. **`portableLiterals(module)`** exports one global per literal that the
   module imports. Each is a constant expression: `array.new_fixed` of the
   code units, then `extern.convert_any`.
4. **`portableGaps(module)`** names the other imports (`mochi:host`, externs).
   They have no portable version yet, so `scripts/wasm-portable.ts` refuses
   such a module.
5. The companions are host glue, as `host.ts` is, so they are TypeScript.

## Consequences

- `bun scripts/wasm-portable.ts <file> <dir>` writes `main.wasm`,
  `strings.wasm` and `literals.wasm`, then prints the wasmtime command
  (`--preload "wasm:js-string=…" --preload "'=…"`). The same modules link in
  a JS host with no builtins (`test/wasm-portable.spec.ts`).
- `show` of a number, interpolation of a number, and the `Str` helpers in
  `mochi:host` (`toUpper`, `trim`, `indexOf`, `replaceAll`, `toNumber`) are
  gaps. A number's `show` needs a shortest round-trip formatter in wasm.
- A JS engine with the builtins still uses its own, faster strings.
