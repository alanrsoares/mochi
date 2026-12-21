# 0231 — Release binaries compile ahead of time

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** `scripts/build-release.ts`

## Context

`scripts/build-release.ts` builds the `mochi` and `mochi-lsp` standalone
binaries with `bun build --compile`. Its plugin already embeds the frozen
seed with static imports. Bun 1.5 adds `--aot` (experimental), which
compiles the bundle to machine code at build time.

Measured on Bun 1.5.0, macOS arm64. Each figure is a median of 5 runs (wall
time, peak memory footprint), JIT binary against AOT binary:

| Workload | JIT | AOT |
|---|---|---|
| `mochi examples/example.mochi` | 80 ms, 52 MB | 10 ms, 18 MB |
| `mochi fmt` parser.mochi | 100 ms, 67 MB | 40 ms, 25 MB |
| `build` examples/modules | 70 ms, 52 MB | 10 ms, 16 MB |
| `build` infer.mochi | 870 ms, 569 MB | 690 ms, 421 MB |
| `build` driver.mochi (whole compiler) | 2.7 s, 895 MB | 2.7 s, 494 MB |
| `build --emit=wasm` lexer.mochi | 190 ms, 117 MB | 60 ms, 40 MB |
| `build --emit=wasm` wasm self-host | 7.3 s, 3.4 GB | 6.6 s, 2.5 GB |
| `build --emit=ts` infer.mochi | 2.3 s, 641 MB | 4.5 s, 556 MB |
| same, after decision 3 | 1.4 s, 673 MB | 1.4 s, 520 MB |
| `build --emit=ts` driver.mochi, after decision 3 | 4.3 s, 940 MB | 4.2 s, 905 MB |
| LSP: open example.mochi | 1.6 s, 135 MB | 1.0 s, 52 MB |
| LSP: open infer.mochi | 1.3 s, 2.1 GB | 1.0 s, 1.7 GB |

Each binary is 72 MB instead of 143 MB. The output of every workload is
byte-identical between the two binaries.

The one regression was TS emit. `splitTopAt` in `dts/ts-types.mochi` scans
type strings one character at a time with `Str.slice`, through the curried
runtime wrapper. The JIT inlines the wrapper. AOT does not, so that loop
took 3 s instead of 0.85 s. Almost all calls came from `uniqueSubst`, which
split the use key again for each record alias, and split every alias key.

## Decision

1. **Release binaries build with `aot: true`.** `--jit` builds the old
   JIT binary, for when the experimental compiler fails.
2. **The CLI does not run an embedded Biome.** Under AOT, the
   `@biomejs/biome` path resolves into `$bunfs` and `existsSync` is true.
   The CLI then spawned itself with that path. It now skips `$bunfs` paths
   and uses `biome` on `PATH`, the same as the JIT binary did.
3. **`uniqueSubst` splits the use key once, and checks the first field
   label before it splits an alias key.** `fieldsAgree` needs that label to
   agree, so the result does not change. The TS output of the whole compiler
   is byte-identical.
4. **Development, tests and CI stay on `bun` (JIT).** AOT is for shipped
   binaries only.

## Consequences

- Short runs (one file, `fmt`, small graphs, the LSP) start 2× to 8× faster
  and use 40% to 80% less memory. Large graphs use 15% to 45% less memory
  and take the same time.
- TS emit of large graphs is about 1.6× faster on both binaries than the
  JIT binary was before decision 3. `splitTopAt` still slices per character,
  so a new hot caller of it is slower under AOT.
- `--aot` is experimental in Bun 1.5. A Bun upgrade can change these
  figures, so measure again when Bun changes.
