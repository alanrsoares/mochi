# 0225 — Wasm: the portable `mochi:host` is Mochi compiled to wasm

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0224](0224-wasm-portable-strings.md), issue #214

## Context

After ADR 0224, a module that shows a number or calls `Str.toUpper`, `trim`,
`contains`, `split`, `replace` or `toNumber` still imports from `mochi:host`,
and `host.ts` gives those in JS. `show` of a number must match ECMAScript
`Number::toString`: the shortest digits that read back as the same number,
with its rules for `-0`, the exponent form at 1e21 and 1e-7. `Str.toNumber` is
`Number(s)`, which must round correctly.

## Decision

1. `packages/compiler/src/wasm/portable-host.mochi` gives `showNumber`,
   `showString`, `toUpper`, `toLower`, `trim`, `indexOf`, `replaceAll` and
   `toNumber` with `host.ts` semantics. `portableHost()` compiles it with the
   wasm backend. It is not in the compiler graph.
2. It uses only the wasm slice and the `wasm:js-string` imports, so it links
   with the ADR 0224 modules and needs no JS.
3. `showNumber` uses Burger and Dybvig's free-format algorithm over big
   naturals (base 1e7 limbs), with ties to the even digit as ECMAScript
   requires. Integers below 2^53 take a direct path.
4. `toNumber` uses a float estimate for most inputs. With more than 15 digits
   or an exponent outside ±22, it steps the estimate one unit at a time until
   exact midpoint comparisons on big naturals agree, with ties to even.
5. `portableImports(module)` builds a whole import object from the portable
   modules. `portableGaps` leaves out what the portable host gives.

## Consequences

- A program that shows numbers and uses the `Str` helpers runs in wasmtime
  with four `--preload`s (`scripts/wasm-portable.ts`).
- `test/wasm-portable.spec.ts` checks each helper against the JS one, with
  fast-check: random doubles, `toPrecision` strings, and strings with
  surrogates, `$` patterns and non-ASCII letters.
- Shortcuts: case mapping covers ASCII, Latin-1, basic Greek and Cyrillic,
  with Final_Sigma over the common case-ignorable marks. Radix literals past
  2^53 round at each digit. Both are named in the source.
- `show` of a compound value, export conversions (`objNew`, `boxNum`, …) and
  externs stay JS-only.
