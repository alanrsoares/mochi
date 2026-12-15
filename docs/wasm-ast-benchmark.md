# Wasm AST kernel benchmark

Step 1 of measuring whether a WasmGC-compiled Mochi compiler would be faster
than the current one ([ADR 0165](adr/0165-wasm-general-purpose-on-bun-sliced-growth.md)
item 2). Measured on 2026-12-16, Apple M5, macOS, Bun 1.4.5 and Node 24.22.3,
on the variants slice ([ADR 0166](adr/0166-wasm-variants-and-switch-slice.md)).

On variant-only AST work, wasm is **1.4x to 2.1x faster than the TS backend**,
the backend the compiler itself runs as (the seed is TS output). This covers
allocation, matching and rebuilding of variants only. Records, strings, Maps,
arrays and closures make up most of a real compiler pass, and are not measured
yet. ADR 0162's Stage 0 measured records 2.2x to 5.6x slower in wasm, so this
result is an upper bound for a whole pass.

Reproduce from the repository root:

```sh
bun run bench wasm
```

## Kernels

`bench/wasm/ast.mochi`: an expression AST (`Num`, `Var`, `Add`, `Sub`, `Mul`,
`Neg`), trees of depth 16 (about 50,000 nodes). One source compiles to the JS
backend, the TS backend and wasm. The suite checks that all three return the
same result before it times them.

- `buildN`: build 20 trees and count their nodes (allocation and traversal).
- `foldN`: build 20 trees and constant-fold them (rebuilding, nested matches).
- `evalN`: build one tree and evaluate it 200 times (matching only).

## Results

Best of 8 runs, in ms.

| Kernel | Host | JS backend | TS backend | wasm | wasm vs TS |
|---|---|---:|---:|---:|---:|
| `buildN` | Bun | 5.6 | 2.6 | 1.8 | 1.4x |
| `foldN` | Bun | 6.7 | 4.1 | 2.5 | 1.6x |
| `evalN` | Bun | 14.9 | 13.3 | 7.5 | 1.8x |
| `buildN` | Node | 7.7 | 2.5 | 1.5 | 1.7x |
| `foldN` | Node | 9.5 | 4.5 | 2.1 | 2.1x |
| `evalN` | Node | 15.9 | 13.0 | 6.9 | 1.9x |

Instantiating the 2956-byte module takes under 0.1 ms.

A hand-written JS version of the same kernels, with a numeric tag, ran close
to the TS backend: 2.5 / 3.9 / 12.1 ms on Bun. Wasm's lead is therefore not
an artifact of the TS emit.

## Pitfalls found while measuring

- **`%` in wasm is slow.** The exact floored `%` (ADR 0163) is a runtime loop
  of subtractions. An earlier version of the kernel used `%` about four times
  per node, and wasm came out 1.3x slower than JS. The kernel now avoids `%`.
  A fast path for integer operands could close the gap. It is not built or
  measured yet.
- **The JS backend calls operators through the prelude.** `a + b` emits the
  curried `add(a, b)`, and `==` on numbers emits the structural `eq`. This is
  why the JS backend is 1.1x to 3.1x slower than the TS backend, which emits `+`.
- **A binding named `eval`.** Mochi emits `const eval = …`, which strict-mode
  JS rejects. Under the sloppy `new Function` of `compileAndEval`, it runs as a
  direct eval and deoptimises: `evalN` took about 50 ms instead of 15 ms. The
  kernel uses `evaluate`.
- **Node needs a larger stack** (`--stack-size`) to run the seed compiler on
  this file. The timed kernels do not.

## Next

ADR 0165's slice order adds records, then closures and arrays, then strings.
Each slice adds a kernel here that uses it: records on the AST nodes (spans,
types), then HM-style unification with environments, then the real
`lexer.mochi` on the repository's sources.
