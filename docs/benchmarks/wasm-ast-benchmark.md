# Wasm AST kernel benchmark

Step 1 of measuring whether a WasmGC-compiled Mochi compiler would be faster
than the current one ([ADR 0165](../adr/0165-wasm-general-purpose-on-bun-sliced-growth.md)
item 2). Measured on 2026-12-16, Apple M5, macOS, Bun 1.4.5 and Node 24.22.3,
on the variants slice ([ADR 0166](../adr/0166-wasm-variants-and-switch-slice.md)).

On variant-only AST work, wasm is **1.4x to 2.1x faster than the TS backend**,
the backend the compiler itself runs as (the seed is TS output). With span
records on every node (step 2, the records slice,
[ADR 0167](../adr/0167-wasm-records-slice.md)), wasm is **1.7x to 2.7x faster** on
Bun. ADR 0162's Stage 0 measured records 2.2x to 5.6x slower in wasm, with
boxed fields. The records slice stores fields unboxed, and that result no
longer holds. Strings, Maps, arrays and closures make up most of the rest of
a compiler pass; [a later section](#collections-closures-and-strings) measures them.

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

`bench/wasm/records.mochi`: the same kind of tree (`Num`, `Var`, `Add`, `Mul`,
`Neg`), where every node carries a `Span` record that covers its children, as
a parser builds it. Depth 16, 100 runs each.

- `buildN`: build 100 trees, computing each node's span from its children's.
- `infoN`: analyse one tree 100 times, allocating an `Info` record (a span, two
  numbers and a bool) per node, with spreads.
- `shiftN`: relocate one tree 100 times, rebuilding each node with a spread
  span (`{ ...s, start: s.start + by, end: s.end + by }`).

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

Records, measured on 2026-12-16 on the same machine, Bun only. Best of 8 runs,
in ms.

| Kernel | JS backend | TS backend | wasm | wasm vs TS |
|---|---:|---:|---:|---:|
| `buildN` | 13.8 | 8.7 | 3.6 | 2.4x |
| `infoN` | 7.0 | 5.7 | 3.4 | 1.7x |
| `shiftN` | 10.8 | 10.4 | 3.9 | 2.7x |

The 2673-byte module instantiates in under 0.1 ms. Node was not re-measured
for this step.

## Collections, closures and strings

`bench/wasm/data.mochi` covers what a program does between its AST passes.
Measured on 2026-12-22, Bun 1.5. Best of 8 runs, in ms.

| Kernel | Work | JS backend | TS backend | wasm | wasm vs TS |
|---|---|---:|---:|---:|---:|
| `pipeN` | `map`, `filter`, `reduce` with closures | 15.0 | 12.8 | 6.9 | 1.9x |
| `appendN` | an array that grows by one | 17.2 | 16.8 | 8.0 | 2.1x |
| `sortN` | `sortBy` a computed key | 62.8 | 69.9 | 14.8 | 4.7x |
| `countN` | word counts in a `Map` | 13.9 | 13.6 | 4.6 | 3.0x |
| `pointsN` | a `Set` of records | 10.3 | 13.1 | 0.2 | about 60x |
| `scanN` | `Str.codeAt` over a string | 14.7 | 14.2 | 6.1 | 2.3x |
| `textN` | split, append, filter and join | 4.4 | 4.5 | 6.1 | 0.7x |

- `pointsN` is far apart because JS finds a record member by `==` against the
  members so far. Wasm has a hash index (ADR 0221).
- `textN` is the one kernel where wasm is slower. Each string operation is a
  call to the host. `Str.split` now scans once and not twice, which took the
  kernel from 7.9 ms to 6.1 ms.

## Size

In bytes, for the module and for the JS output with its runtime helpers.

| Source | wasm | JS | wasm, gzip | JS, gzip |
|---|---:|---:|---:|---:|
| `bench/wasm/ast.mochi` | 3,275 | 5,877 | 1,264 | 1,315 |
| `bench/wasm/records.mochi` | 3,260 | 5,265 | 1,422 | 1,362 |
| `bench/wasm/data.mochi` | 20,250 | 19,824 | 8,377 | 5,653 |
| `examples/pipelines.mochi` | 3,143 | 3,224 | 1,575 | 945 |
| `examples/example.mochi` | 32,690 | 27,231 | 12,950 | 7,376 |

In the two large modules, 25% to 29% is the type section and 12% to 15% is
the function names for stack traces. Most types are closure types: each
arrow in a curried signature gets one, also when no program part uses the
function as a value. To drop the unused ones is the next size step.

## Pitfalls found while measuring

- **`%` in wasm is slow.** The exact floored `%` (ADR 0163) is a runtime loop
  of subtractions. An earlier version of the kernel used `%` about four times
  per node, and wasm came out 1.3x slower than JS. The kernel now avoids `%`.
  ADR 0172 adds a fast path for safe-integer operands: a `%` loop of 1,000,000
  iterations went from 22.6 ms to 5.5 ms (JS backend: 7.5 ms). The kernel was
  not changed back to use `%`.
- **The JS backend called operators through the prelude.** At the time of the AST and
  record results, `a + b` emitted the curried `add(a, b)`, and `==` on numbers emitted
  the structural `eq`. This is why the JS backend is 1.1x to 3.1x slower than the TS
  backend in those tables. Both backends now emit native operators
  ([ADR 0171](../adr/0171-native-operators-in-both-backends.md)).
- **A binding named `eval`.** Mochi emits `const eval = …`, which strict-mode
  JS rejects. Under the sloppy `new Function` of `compileAndEval`, it runs as a
  direct eval and deoptimises: `evalN` took about 50 ms instead of 15 ms. The
  kernel uses `evaluate`.
- **Node needs a larger stack** (`--stack-size`) to run the seed compiler on
  this file. The timed kernels do not.

## Next

Closures, arrays and strings have kernels now. A whole compiler pass on the
repository's sources, such as `lexer.mochi`, is not measured here yet.
