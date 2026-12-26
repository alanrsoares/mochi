# WasmGC backend — Stage 0 report (go / no-go)

Refs #214. Stage 0 only. Stage 1 has not started.

- Spike code is not merged. It is kept at the git tag `wasm-stage0-spike` (`packages/wasm-spike/`). Paths below refer to that tag. To run it: `git checkout wasm-stage0-spike && bun install && bun run --filter @mochi-lang/wasm-spike test:spike`.
- Runtimes: Bun 1.4.5 (JSC), Node v24.22.3 (V8 13.6.233.17-node.63). Assembler: binaryen 132.0.0 (npm).

## Summary

**Verdict: go-with-changes.** The spike compiles the typed AST to WasmGC for all six Stage 0 programs in the issue. On every case it gives the same results as the JS backend on Bun and on Node. The only exceptions are two known gaps: float `%`, and one case where the JS backend is wrong. No runtime flags are necessary for WasmGC, typed function references, tail calls or JS String Builtins on either host. Wasm is faster than today's JS output on 14 of 16 bench workloads on Node and on 12 of 16 on Bun. It is 2.2x to 5.6x slower on record allocation. Several parts of the plan in #214 must change before Stage 1:
- record shapes are static, not interned at runtime;
- host-boundary signatures must use only externref, i32 or f64;
- the binaryen feature list must be pinned;
- all GC types go in one rec group;
- `%` is floored mod, not sign-of-dividend;
- exact fmod is necessary.

All three open probes are now done: JSPI in #259 (ADR 0215), and exnref and wasmtime GC on 2026-12-21 (see [Probes, 2026-12-21](#probes-2026-12-21)). Safari was probed on 2026-12-21 too (see [Safari](#safari-2026-12-21)).

## Gate results

The issue gives the Stage 0 checklist and the "Verified state" table, but no numeric pass/fail thresholds. This table compares each item with the results.

| Gate (from #214) | Result | Evidence |
|---|---|---|
| Typed AST + `inferProgramTypes` → WAT → binaryen.js | Pass (changed) | `packages/wasm-spike/src/emit.ts` instead of `scripts/wasm-spike.ts`. It calls the seed's `typedProgram` (real lex/parse/check/infer), walks the AST directly to WAT (no Core IR), then binaryen parseText, validate, optional -O2/-O3, emitBinary. |
| Program: factorial | Pass | 17/17 cases. Includes `return_call` and `loop`/`recur`. |
| Program: list fold | Pass | 17/17 cases. Polymorphic `foldl`/`foldr` over a user `Lst<a>`. |
| Program: closure plus partial application | Pass | closures 23/23, partial-application 15/15, curry-shapes 15/15. |
| Program: variant `switch` | Pass | 37/37 cases. Option, Result, user variants, custom `@tag`/`@as`. |
| Program: open-row field access | Pass | records 24/24 cases. |
| Program: interpolation | Pass | strings 69/69 cases. |
| Probe binaryen's GC text parser | Pass, with two workarounds | It parsed everything the emitter produced. Workarounds: one `(rec …)` group, explicit feature list (see Surprises). |
| Probe `exnref` | Pass (2026-12-21) | `scripts/wasm-probe-exnref.mjs`: Node 26 (V8), Bun 1.5 (JSC) and wasmtime 51, no flags. See [Probes, 2026-12-21](#probes-2026-12-21). |
| Probe JSPI end to end | Pass | `Task` runs through JSPI (#259, ADR 0215); `examples/async` agrees in the oracle. |
| Probe wasmtime GC | Pass (2026-12-21) | Emitted modules with no imports run in wasmtime 51 with default flags. Strings block portable mode. See [Probes, 2026-12-21](#probes-2026-12-21). |
| Bench against JS output on Bun and Node | Pass (wasm is faster on 14/16 workloads on Node, 12/16 on Bun) | See [Bench](#bench). |
| Write up representation findings | Pass | This report. |
| Verified state: no flags for GC, tail calls, String Builtins | Confirmed | P1, P2. Spike runs on Node 24 with no V8 flags. |
| Spec in the repo gate | Pass; excluded from the default `bun run test` | 68 tests, 0 fail. The 68 are 30 differential tests (15 programs at -O0 and -O2; 4 of them are `test.failing` for the two known gaps), 5 deep tail-call tests, 20 fast-check properties and 13 capability-error tests. Only the differential tests run at both levels; the deep tail-call tests and the properties run at -O2 only. Biome, `tsc`, `fmt:check` clean. With the final spike, `bun run test` has 2314 tests (2246 without the spike). `bun run check` failed 3 of 7 runs, each time on LSP integration timeouts (see Surprise 16). The spike was not merged, so it is not in the gate. |

Known failing cases (both marked `test.failing`):

| Case | Side that is wrong | Detail |
|---|---|---|
| float-mod | wasm | `5.5 % 0.1` gives `0.0999999999999997` in JS and `0` in wasm. `1e17 % 3` gives `1` in JS and `0` in wasm. `$__rem` uses `a - trunc(a/b)*b`. JS `%` is an exact fmod. |
| or-pattern-guard | JS | 3/5 cases match. For `\| Click(x, _) \| Key(x) when x > 100 => 2`, the JS backend applies the guard only to the last alternative. It also reads every alternative's binder with the first alternative's field name. Wasm gives the correct result. |

## Spike

### What passes

| Program | Cases | Covers |
|---|---:|---|
| arith | 34/34 | `+ - * /`, unary minus, abs, floor, ceil, min, max, sqrt, sign, round, pow, comparisons, top-level constants. `-0` and NaN compared with `Object.is`. |
| integer-mod | 17/17 | Floored `%`, gcd, lcm with negatives. fast-check property up to ±1e9. |
| factorial | 17/17 | Direct recursion, accumulator tail recursion, `switch` on a literal, `loop`/`recur`. |
| fib | 18/18 | Double recursion, 3-argument tail recursion, or-pattern, `when` guard, wildcard. |
| collatz | 6/6 | Nested `loop`/`recur` with `switch` and guard, `let … in` in a loop. |
| mutual | 12/12 | isEven/isOdd via `return_call`, sumTo, ackermann(3,3). |
| closures | 23/23 | Curried makeAdder, twice, compose, captures of f64/bool/closures, nested closures, let-polymorphism, flip. |
| partial-application | 15/15 | Under- and over-application, operator sections, intrinsics and constructors as values, 6-ary in pieces, 7-argument unknown call. |
| curry-shapes | 15/15 | `k3(a)(b)(c)`, `k3(a,b)(c)`, `k3(a)(b,c)`, aliasing, `x => y => z =>`. |
| variants | 37/37 | Option, Result, user `Shape`, custom `@tag`, nested patterns, guards, or-patterns with binders, values marshalled back to JS shapes. |
| list-fold | 17/17 | Polymorphic folds, map/filter/reverse/length/any on folds, fold with an intrinsic, list of closures. |
| records | 24/24 | Key order, open-row access through polymorphic functions, closed-row access, update spread on open and closed rows, nested records, closures in fields, record accumulator in `loop`/`recur`. |
| strings | 69/69 | Interpolation, `++`, `==`, string-literal patterns, `Str.length/fromCode/codeAt/slice` with JS edge cases, `show` on numbers (`-0`, NaN, 1e21, 1e-7), bool, string, records, variants. |

Also:
- All cases pass unoptimized and after binaryen -O2.
- Node 24 gives the same results as Bun on every call of every program (`--node`). The `--node` check covers function-call cases only (306 of 313, known-gap programs included). The 7 top-level-value reads (2 in arith, 2 in variants, 2 in records, 1 in strings) are checked on Bun only.
- fast-check properties (JS vs wasm) cover integer `%`, all curry shapes, list pipelines, the Option pipeline, record order, number-to-string, `slice`/`codeAt`/`fromCode` over random indexes, and random UTF-16 strings with lone surrogates.
- Deep tail calls run only in wasm. `isEven(1e6)`, `sumTo(1e6, 0)` and `factAcc(1e6, 1)` each take about 1 ms. list-fold `sumTo(1e6)` and `lenOf(1e6)` take about 7–50 ms; the time varies from run to run (re-check: 7.2–52.4 ms over five runs). The JS backend throws `RangeError: Maximum call stack size exceeded` on all of them.
- Unsupported features return `Err(unsupported …)` and do not miscompile. Examples: tuples, record patterns and record parameter destructuring, optional fields, `==` on records/variants/eq-constrained polymorphic values, `Str.*` outside the subset, nullary `() =>`, closure arity above 6, string literals with lone surrogates, `show` on a function type.

Run (at tag `wasm-stage0-spike`): `bun run --filter @mochi-lang/wasm-spike test:spike`.

### Representation choices

- **Reps.** Each expression is `f64` (number), `i32` (bool), `str` (externref JS string) or `any` (anyref). Type variables, functions, variants, records and unit are `any`. `coerce` boxes only where reps meet. Monomorphic number code stays unboxed.
- **Boxing.** number → `$BoxF64`. bool → `i31ref`. Numbers never use i31. Unit → `ref.null none`.
- **Variants.** `$Data{tag}` with one subtype per payload size, `$D1..$Dk`, with anyref fields. Tags are global constructor indexes. Nullary constructors are immutable singleton globals.
- **Closures.** `$Closure{(ref func) code, i32 arity}`. A final subtype `$Env_k` holds the captures. Each body has the type `$CodeN = (self, anyref×N) -> anyref`, N ≤ 6. Free variables are over-approximated.
- **Calls (eval/apply).** Known saturated callee: direct `call`, or `return_call` in tail position when the result reps match. Too many arguments: direct call, then `$__applyN` for the rest. Too few arguments or unknown callee: `$__applyN`, with `return_call_ref` on exact arity, otherwise `$__applyArr` builds a `$Pap`. Nested lambdas `x => y => e` merge into one arity, which agrees with the JS backend.
- **Records.** `$Record{(ref $Shape), (ref $Args)}`, all fields boxed, stored in ascending global label-id order. `$Shape` holds sorted label ids and construction order as static immutable globals, one for each literal layout. Closed row: one `array.get` at a constant index. Open row: `$__getField` scans the shape linearly.
- **Strings.** JS String Builtins with `importedStringConstants`. At polymorphic boundaries `any.convert_extern`. Number formatting and quoting are host imports (`env.numStr = String`, `env.quote = JSON.stringify`).
- **Descriptors.** `$__ctorDescs[tag]` (head text, custom-tag flag, arity, field prefixes) and `$__labelNames[label id]`. `$__show` reads them. `eq`/`compare`/hash can read the same tables.
- **Control.** Tail calls → `return_call`. `loop`/`recur` → wasm `loop` + `br`, with all `recur` arguments evaluated into temporaries first. `switch` → linear arm blocks with `br_if` skips (no arm duplication). Patterns → straight-line steps; or-patterns get one block per alternative.
- **Host side.** WasmGC structs are opaque to JS. The module exports reflection helpers (`__kind`, `__f64`, `__tag`, `__field`, `__recLen`, `__recLabel`, `__recField`, …). `host.ts` rebuilds JS-backend shapes from them.
- **Size.** After -O2: 0.6–1.0 KB for number-only modules, 2.3–3.8 KB with closures or variants, 3.9 KB for records, 5.0 KB for strings with `show`. Reflection exports and string imports are always emitted, so dead runtime is not removed.

### Surprises

Semantics and the JS backend:
1. **`&&` and `||` do not short-circuit** in the JS backend. They lower to eager `and(a, b)` / `or(a, b)`. `let g = n => n == 0 || g(n - 1)` overflows the stack for `g(0)`. The spike copies the eager behaviour.
2. **`%` is floored mod** (`((a % b) + b) % b` in `runtime.ts`). The trap "`%` takes sign of dividend" in #214 is wrong. Wasm has no f64 remainder instruction.
3. **A user binding named `add` (also `mul`, `sub`) captures the operator.** `let add = (x: number) => (y: number) => x + y` emits `const add$ = (a, b) => add$(a, b)`, which recurses forever. This is an existing compiler bug (P4 found it too).
4. **JS backend or-pattern bug** (see the or-pattern-guard case above).
5. **The JS backend has no TCO.** Self and mutual tail recursion overflow at about 10k–100k frames.
6. **`show` on a closure** prints the function source in JS and `<fn>` in wasm. A statically known function type is rejected. A polymorphic `show` that gets a closure at runtime still differs.

Representation:

7. **Spread never creates a shape.** `{ ...r, z: v }` with a new `z` is a type error ("record missing field 'z'"). Spread keeps the type and the key order. So every shape comes from a literal and is static. The line "Shapes are interned at runtime, because spread creates new ones" in #214 is wrong for today's language.
8. **Iso-recursive canonicalization.** If you write two same-shaped types in different rec groups, they become one type, and `ref.test $D1` succeeds on the other type. Inside one `(rec …)` group they stay distinct (`ref.test $A` on a `$B` value is 0 at -O0 and -O2). With whole-program builds, one subtype per constructor and `br_on_cast` dispatch are possible.
9. **Constrained polymorphism is rejected.** `(a, b) => a != b` gets an eq-constrained polymorphic type. Stage 1 needs boxing plus descriptor-based eq, or a dictionary.
10. **Math gaps.** `pow` has no instruction and is a host import (`env.pow`). `f64.nearest` rounds half to even, so `round` and `sign` need helpers to match JS on ties and `-0`.

Tooling:

11. **binaryen `Features.All` / `--all-features` breaks loading.** JSC: "can't get Global's value type". P2/P3 found that it enables compact-imports, which both runtimes reject ("unknown import kind"). P4 found that `-O3` with all features emits exact reference types ("invalid heap type 'exact'"). Pin an explicit feature list.
12. **`binaryen.parseText` runs with GC off** and rejects distinct same-shaped rec groups. binaryen.js has no option to set features at parse time. The workaround is one `(rec …)` group for all types.
13. **Imported string constant names are UTF-8.** A literal that contains a lone surrogate cannot be expressed this way. Build such literals with `fromCharCodeArray`.
14. **The builtins trap where JS does not** (`charCodeAt` out of range, `substring` with u32 indexes). Small wasm helpers (`$__relIdx`, `$__toU16`, `$__codeAt`) implement the JS edge semantics.
15. **The seed's `.d.mts` does not declare `typedProgram`.** `emit.ts` casts it once.
16. **Gate cost.** binaryen adds about 108 MB to `bun install` in CI. To remove the spike from the test gate, add `--path-ignore-patterns 'packages/wasm-spike/**'` to the root `test` script. `bun run check` sometimes fails on LSP integration timeouts (`packages/lsp/src/server.integration.spec.ts`). The spike makes this more likely. In a re-check, `bun run test` ran 12 times with lint, `tsc` and `fmt:check` running at the same time, as in `bun run check`. It had 1 LSP timeout failure in 5 of the 12 runs with the spike and in 0 of the 12 runs without it (`--path-ignore-patterns 'packages/wasm-spike/**'`). The likely cause is the spike's binaryen-heavy specs, which use CPU while the LSP specs run. The spike was not merged, so this no longer applies. These runs used the old 1 s LSP wait, which #215 replaced with a 15 s deadline.

## Probes

The probe scripts were not committed. This section keeps their results.

| Probe | Verdict | Main result |
|---|---|---|
| P1 GC + typed funcrefs + tail calls | Pass | No flags on either host. struct/array/i31/subtypes/casts, `call_ref`, `return_call`, `return_call_ref` and `return_call_indirect` all work at 1e7 depth. Plain `sum_notail(1e7)` throws RangeError on both, so tail calls free their frames. |
| P2 Strings | Pass | JS String Builtins and `importedStringConstants` work without flags. `array i16` fallback works. stringref is blocked: Node needs `--experimental-wasm-stringref`, and Bun cannot parse it. |
| P3 Interop boundary cost | Pass | On Node, anyref and `(ref $T)` signatures cost about 9.5–10.8 ns per call in both directions. externref costs 0.24–2.9 ns. On Bun, JS → wasm anyref costs about 21 ns per call and wasm → JS anyref costs 4.4–5.4 ns. |
| P4 Size and cold startup | Pass | A hand-written 1.7 KB module is smaller than mochi's 4.1 KB JS for the same program. Startup is a tie. |

P1 details:
- Timings, Node vs Bun: `sum_tail` 1e7 2.7 vs 7.4 ms; `is_even_ref` 1e7 3.9 vs 9.3 ms; `sum_indirect` 1e7 2.5 vs 7.2 ms; `count_clo` 1e7 9.7 vs 12.0 ms; `list_sum` 1e6 (allocate and fold) 36.0 vs 55.7 ms. Bun is about 1.3x to 3x slower than Node.
- A bad cast on a value that came from JS traps with a `RuntimeError`.
- Plain recursion depth: Node about 15,500–15,900 cold (re-check: 15,507, 15,615, 15,871), 124,109 warm. Bun passes 5000 and fails 8000 while the code is cold. After warm-up Bun reaches 65,535 to 638,477, and the number changes from run to run. **Non-tail recursion over long lists can overflow on wasm in Bun where JS does not.**

P2 details (median ns per operation; Node / Bun, builtins native):
- JS loop into wasm with concat+len+eq: 11.5 / 13.6. In-wasm equality on 64-char strings: 3.2 / 4.5. 1 KiB string JS → wasm → JS: 8.0 / 6.9.
- The plain-import JS polyfill costs at most about 2.5x on Node and nothing on Bun.
- `array i16` with per-character glue: 26–60 µs per 1 KiB at the boundary. `fromCharCodeArray`/`intoCharCodeArray` copy 1 KiB in about 450–500 ns. The `array i16` concat chain is quadratic.

P3 details (Node, N=1e7, default flags, median ns per call):
- JS → wasm: void 0.24, i32 1.46, f64 1.48, externref 0.24, externref + internal cast 0.71, anyref 9.5–9.7, `(ref null $Box)` 10.47.
- wasm → JS import: void 2.35, i32 2.87, f64 5.60, externref 2.67, anyref 10.11, `(ref null $Box)` 10.77.
- V8 does not inline imports. f64 results from JS cost more (inferred cause: HeapNumber allocation).
- Bun (re-check, same script): JS → wasm anyref 21.1–21.3, `(ref null $Box)` 21.7, f64 4.3, externref 0.84; wasm → JS anyref 4.4, `(ref null $Box)` 5.4, externref 1.8. Passing anyref into wasm costs about 2x more on Bun than on Node.

P4 details:
- Size, raw / brotli: wasm -O3 1745 / 894 B; mochi JS 4101 / 1130 B; esbuild-minified JS 2413 / 913 B. -O3 shrinks this hand-written module by 6.0%; -Oz by 10.7%.
- Ready + first call, p50: Node wasm O3 0.274 ms vs JS minified 0.280 ms; Bun 0.334 vs 0.336 ms. Wasm compile costs more on Bun. Wasm wins back that time on the first call.
- `node_modules/binaryen` is 104M on disk. `wasm-opt -O3` takes 0.28 s for this module.

## Bench

`bun packages/wasm-spike/src/bench.ts [workload…] [--out dir] [--runs 10] [--warmup 3] [--target 100]`

The wasm side was built with binaryen -O3. Each figure is the median of 10 runs after 3 warm-up runs, with JS and wasm runs interleaved. Calibration doubled n on each runtime until the faster side took at least 120 ms (1.2 × the 100 ms target), and both runtimes then used the larger n. If a warm median was still under 100 ms, n doubled again. Every run checked that the results were identical (`Object.is`). None differed. A wasm/JS ratio below 1 means wasm is faster.

| program | workload | n | Bun JS ms | Bun wasm ms | Bun wasm/JS | Node JS ms | Node wasm ms | Node wasm/JS |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| arith | `benchArith` | 67108864 | 1599.9 | 226.9 | 0.14x | 2100.6 | 233.9 | 0.11x |
| integer-mod | `benchGcd` | 2097152 | 270.8 | 258.2 | 0.95x | 582.0 | 233.9 | 0.40x |
| factorial | `benchFact` | 8388608 | 3964.8 | 266.7 | 0.07x | 4114.2 | 210.1 | 0.05x |
| fib | `benchFib` | 131072 | 1503.0 | 233.0 | 0.15x | 1280.5 | 243.3 | 0.19x |
| collatz | `longest` | 524288 | 1385.7 | 232.6 | 0.17x | 1863.6 | 236.9 | 0.13x |
| mutual | `benchMutual` | 524288 | 1124.1 | 287.5 | 0.26x | 1594.8 | 178.6 | 0.11x |
| closures | `benchClosures` | 1048576 | 155.7 | 139.5 | 0.90x | 179.0 | 143.5 | 0.80x |
| partial-application | `benchPap` | 524288 | 185.2 | 179.9 | 0.97x | 200.3 | 171.0 | 0.85x |
| curry-shapes | `benchCurry` | 1048576 | 177.6 | 159.6 | 0.90x | 176.5 | 163.6 | 0.93x |
| variants | `benchVariants` | 4194304 | 767.1 | 229.3 | 0.30x | 917.6 | 247.8 | 0.27x |
| list-fold | `benchFold` | 32768 | 279.6 | 217.6 | 0.78x | 361.6 | 175.1 | 0.48x |
| records | `sumOpen` | 67108864 | 240.5 | 1328.9 | 5.52x | 304.8 | 759.9 | 2.49x |
| records | `sumClosed` | 67108864 | 234.9 | 1264.6 | 5.38x | 282.5 | 642.5 | 2.27x |
| records | `total` | 33554432 | 279.2 | 215.5 | 0.77x | 224.5 | 146.7 | 0.65x |
| strings | `benchNames` | 4194304 | 101.6 | 199.6 | 1.97x | 313.4 | 269.8 | 0.86x |
| strings | `benchShow` | 524288 | 207.4 | 217.4 | 1.05x | 310.3 | 163.7 | 0.53x |

How to read it:
- **The numeric wins (0.05x–0.26x) mostly measure the JS backend's operator lowering, not wasm.** The JS backend lowers each operator to a curried prelude helper, for example `lte(n, 1) ? 1 : mul(n, fact(sub(n, 1)))` with `_curry(2, …)` and rest arguments. A JS backend that emitted `a + b` would close much of this gap.
- **The fair comparison is closures, partial-application and curry-shapes,** where both sides pay for closures. Wasm is at 0.80x–0.97x (re-run: 0.85x–1.02x), which is about the same as JS. #214 expects this: "output may not beat JITted JS; value wasm is reach".
- **Records are slow because of allocation, not lookup.** Open and closed reads differ by 5% on Bun and 18% on Node (re-run: 4% and 3%). Each record allocates one struct, one array and 8 `$BoxF64`. `total` updates only two fields and is faster in wasm.
- **Strings on Bun.** `benchNames` is 1.97x slower on Bun but 0.86x on Node. The Bun figure is noise: Bun's JS runs vary from 61 to 366 ms, and a re-run gave 0.93x on Bun (0.90x on Node). Each wasm step crosses into the host twice (`env.numStr` and the builtin concat).
- **Limits.** One machine, no CPU pinning, `performance.now()` around one call. Whole-program -O3 can inline everything. The bench does not measure heap size, GC pauses, startup or size. The `bench*` drivers are micro-loops, not applications. Per-run data: a local scratch directory (not committed) (scratchpad, can be cleared). A re-run (`scratchpad/skeptic/bench/results.json`) gave the same win counts (Node 14/16, Bun 12/16). On Node, every ratio stayed on the same side of 1. On Bun, the losing workloads changed: `benchGcd` 1.47x and `benchPap` 1.02x lost, and `benchNames` 0.93x and `benchShow` 0.91x won. Several Bun JS medians moved up to 2x (closures 155.7 → 301.9 ms). Treat a Bun ratio within about ±0.5 of 1 as noise.

## Decisions to revisit

| ADR (from #214) | Change |
|---|---|
| 1. Amend ADR 0053 (spike before Core, Core wasm-only first) | Keep. The spike worked without a Core IR. Stage 1 still needs Core for ANF evaluation order, closure conversion with exact free variables, and Maranget decision trees. Linear arms do not share subtrees. |
| 2. Value representation and descriptors | Put all GC types in one `(rec …)` group. Then one subtype per constructor and `br_on_cast` dispatch are possible. Keep the `i32 tag` for `br_table` and for the descriptor index. Use bool as `i31ref` and never number as i31. The descriptor tables (`$__ctorDescs`, `$__labelNames`) are the source for `show`/`eq`/`compare`/hash. Eq-constrained polymorphism needs descriptor-based structural eq or a dictionary. |
| 3. Record layout and field access | Remove runtime shape interning. Shapes are static, one per literal layout. Spread reuses the source's shape. Global label ids are assigned at compile time. Plan unboxed per-shape struct layouts or scalar replacement, because allocation is the measured cost (2.3x–5.5x). Make open-row lookup a binary search or a per-site cache later. Runtime interning is necessary only if extending spread or separate compilation is added. |
| 4. Strings, number-to-string contract | Confirmed: JS String Builtins + externref + `importedStringConstants`. Drop stringref. Keep the module compatible with the plain-import polyfill. Build lone-surrogate literals with `fromCharCodeArray`. Number-to-string and quoting are host imports on JS hosts. Portable mode needs Ryu, its own quoting, `fromCharCodeArray`/`intoCharCodeArray` at the boundary, and ropes or a builder. |
| 5. Whole-program vs separate compilation | Whole-program, as planned. The one-rec-group workaround and static label ids both depend on it. |
| 6. Wasm runtime as second source of truth + `docs/semantics.md` | Add to `docs/semantics.md` v0: floored `%` (fix the trap in #214), eager `&&`/`\|\|` (or fix the JS backend first), exact fmod, `round` ties toward +inf, `show` of unit-in-record (`undefined`), `{}` (`[object Object]`) and closures. Port fmod exactly (for example from musl) or import it. |
| 7. Async: JSPI or CPS | Not informed by Stage 0. The JSPI probe is still open. |
| New: host boundary | Exports and imports use only externref, i32 or f64. Convert inside wasm with `any.convert_extern` + `ref.cast` or `extern.convert_any` (P3). Keep hot helpers inside wasm. Make reflection exports opt-in. |
| New: binaryen usage | Pin an explicit feature list. The spike pins gc, reference-types, tail-call, mutable-globals, multivalue, sign-ext and nontrapping-float-to-int (`packages/wasm-spike/src/wasm.ts`). It does not pin bulk-memory. Never use `Features.All`/`--all-features`. After optimization, validate by instantiating in Node and in Bun. Decide whether binaryen is a CLI-only optional dependency because of its 104–108 MB size. |
| New: differential oracle | The JS backend has no TCO, and wasm in Bun can overflow at 5000–8000 non-tail frames on cold code. Oracle programs must keep recursion shallow on both sides. Deep tail-call cases are wasm-only tests. Values cross the oracle as strings so that `-0` and NaN survive. |

JS backend bugs to file separately:
- or-pattern with a guard, and or-pattern binders on differently named fields;
- a user binding named `add`/`mul`/`sub` captures the operator;
- `&&`/`||` do not short-circuit;
- the seed `.d.mts` does not declare `typedProgram`.

## Proposed Stage 1 scope

Start Stage 1 for JS hosts only after ADRs 1–6 record the changes above. Portable mode and ADR 7 stay later.

1. **Core** (`packages/compiler/src/core/{core,lower,closure,match}.mochi`): typed ANF with left-to-right evaluation order, closure conversion with exact free variables, Maranget decision trees.
2. **Layout and emit** (`packages/compiler/src/wasm/{layout,emit}.mochi`): f64/i32/str/any reps with boxing only at boundaries; one rec group; static shapes and label ids; per-constructor subtypes with descriptors; eval/apply with `$__applyN`/`$Pap`, direct and tail calls for known saturated callees.
3. **Runtime** (`packages/compiler/src/prelude/wasm/runtime.wat`): apply/pap, `$__getField`, `show`/`eq`/`compare` over descriptors, exact fmod, `round`/`sign` helpers, string edge helpers. Host imports: `env.print`, `env.numStr`, `env.quote`, `env.pow`.
4. **Subset**: the #214 list (f64, bool, string, unit, tuples, records open/closed/spread, variants, Option/Result, closures, partial application, patterns, `loop`/`recur`, mutual recursion, interpolation, Array, `eq`/`compare`/`show`). The items the spike did not do are tuples, Array, record patterns and parameter destructuring, optional fields, nullary functions, structural `==`, and eq-constrained polymorphism.
5. **Target and checks**: `wasm` in `compileTargets` and `mochi build --emit=wasm`; capability diagnostic in `check.mochi`; `--emit=wat` and a name section for debugging.
6. **Oracle**: `test/examples.spec.ts` and `test/conformance/` runtime cases run on JS and wasm, with stdout compared. Cases marked `js | ts | wasm`. Shallow recursion only.
7. **Tooling**: pinned binaryen features. Instantiate in both runtimes after optimization. Keep binaryen out of the default install if possible. `seed:freeze`, `bootstrap:self-tsc` (0 errors), fixpoint and the coverage floor stay green.

These can go before or alongside Stage 1:
- Probe exnref (to map panics and invariants).
- Probe JSPI end to end (for ADR 7).
- Probe wasmtime GC (for portable mode and ADR 8).
- Fix the three JS backend bugs so that the oracle has a correct reference.

Not in Stage 1: unboxed record layouts and evidence passing (Stage 2), but keep the record bench as a regression measure.

## Probes, 2026-12-21

**wasmtime GC.** wasmtime 51.0.2 enables GC, function references, tail calls
and exceptions by default. Six modules from the current emitter
(`compileWasmSyncWith`) need no imports, and `wasmtime run --invoke` gives
the same values as Node 26:

| Program | Bytes | Result |
|---|--:|---|
| `fib(30)` with `loop`/`recur` | 739 | 832040 |
| a variant `switch` over records | 896 | 21 |
| partial application, `Array.map`/`reduce` | 1,351 | 36 |
| a self tail call 1,000,000 deep (`return_call`) | 726 | 1000000 |
| a 5,000-entry number-keyed `Map` (ADR 0221, 0223) | 6,354 | 9998 |
| a `Set` of tuples | 5,604 | 21 |

A module that touches a string imports `wasm:js-string` builtins, and
`show` or interpolation imports `mochi:host`. wasmtime has neither, so
those modules do not run. Portable mode therefore needs a string
representation that is not `externref` (for example a GC `i16` array), and
`show`/`eq`/`compare` on host values in wasm. Nothing else blocks it.

**exnref.** `scripts/wasm-probe-exnref.mjs` builds a module by hand with a
tag, `try_table` with `catch` and `catch_all_ref`, `throw` and `throw_ref`.
Node 26 (V8), Bun 1.5 (JSC) and wasmtime 51 run it with no flags. A caught
`throw` gives its payload to the `catch` label. An uncaught `throw_ref`
reaches JS as a `WebAssembly.Exception`, and wasmtime exits with an error.
So a panic or an invariant failure can be a wasm exception on every runtime
the backend targets. The emitter does not use exceptions yet: today a
failure traps with `unreachable`.


Follow-up: ADR 0224 gives the string imports as two companion modules
(`portableStrings`, `portableLiterals`). A module whose only imports are
strings and literals now runs in wasmtime 51 with
`--preload "wasm:js-string=X.strings.wasm" --preload "'=X.literals.wasm"`
(`mochi build --emit=wasm --portable X.mochi` writes the files and prints the
command). ADR 0225 adds `X.host.wasm`, compiled from
`portable-host.mochi`, for `show` of a number and the `Str` helpers. ADR 0226
builds `show` of a compound value in wasm. Export conversions and externs are
still gaps.

## Safari, 2026-12-21

`scripts/wasm-probe-safari.ts` compiles five programs with the current
emitter and runs them in the local Safari through the repo's host glue
(`host.ts`, bundled for the browser). It compares each value with Bun's. The
page posts its results back to the script, so no `safaridriver` is needed.

Safari 27.2 (macOS 27.2) runs all five with no flags:

| Program | Covers | Result |
|---|---|---|
| numbers and tail calls | `loop`/`recur` 1,000,000 deep, mutual recursion 100,001 deep | agree |
| strings, interpolation and show | variants, `show`, `Str.join` | agree |
| closures, records and partial application | spread, closures, an exported record | agree |
| `Map` and `Set` | counts, key order, `Set.delete` | agree |
| `Task` through JSPI | `Task.traverse`, `Task.race`, `Task.recover` | agree |

- **WasmGC, typed function references and tail calls:** supported.
- **JS String Builtins:** supported. With `wasmCompileOptions`, the module
  lists no `wasm:js-string` import, so the engine supplies the builtins and
  the string constants.
- **JSPI:** `WebAssembly.Suspending` and `WebAssembly.promising` are
  present, and a `Task` runs end to end (ADR 0215).
- **Gap: a module compiled without the options.** Safari's
  `WebAssembly.Module.imports` throws ("unable to produce import
  descriptors") when the type of any import mentions a non-null
  `(ref extern)`, as a global's type or as a function's parameter or result.
  The `wasm:js-string` functions `substring`, `concat` and `fromCharCode`
  return `(ref extern)`, as the builtins fix. So `wasmImports`, which reads
  `Module.imports`, cannot give the polyfill for a module that imports one
  of them. A nullable `externref` is described, so the string constants (an
  `externref` global each) are not the cause. Bun's JSC and V8 describe
  both. A browser host must compile with `wasmCompileOptions`
  (`wasmModule`). Then the engine supplies the builtins and the problem does
  not occur.

