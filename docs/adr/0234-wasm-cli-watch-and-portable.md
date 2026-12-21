# 0234 — CLI: `mochi build --emit=wasm` gets `--watch` and `--portable`

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0224](0224-wasm-portable-strings.md), [ADR 0225](0225-wasm-portable-host.md), [ADR 0233](0233-wasm-separate-compilation-route.md), issue #214

## Context

ADR 0233 keeps graph inference across builds (`buildWasmCached`), but one CLI
run is one build, so only a test used the cache. Portable mode was reachable
only through `scripts/wasm-portable.ts`, which takes one file, not a graph,
and is not in the release binary.

## Decision

1. **`--watch` builds again after each change** and passes the cache on. A
   failed build prints its errors and keeps the cache of the last good build.
2. **The watcher polls file stamps** (time and size) every 150 ms. `fs.watch`
   loses a file that an editor replaces by a rename.
3. **The watched files come from the import text** (`graphFiles`), not from
   the loaded graph. The loader stops at the first error, so its graph is not
   known while a module does not parse or an import is missing.
4. **`--portable` writes the companions beside the output**:
   `X.strings.wasm`, `X.literals.wasm` and `X.host.wasm`. It prints the
   wasmtime command, and it fails when an import has no portable version. It
   replaces `scripts/wasm-portable.ts`.
5. The release build embeds `portable-host.mochi`, as it does the seed. A text
   import in the source would not do: the `@mochi/bun` plugin compiles every
   `.mochi` import and cannot see the `type` attribute.

## Consequences

- Both flags need `--emit=wasm`. The JS and TS builds have no cache to pass on.
- A rebuild still runs monomorphization and emit over the whole graph.
