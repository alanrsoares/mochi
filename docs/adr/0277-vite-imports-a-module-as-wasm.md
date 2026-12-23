# 0277 Vite imports a Mochi module as WebAssembly

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0048](0048-core-dx-package-boundary.md), [ADR 0233](0233-wasm-separate-compilation-route.md)
- **Refs:** #324

## Context

`@mochi/vite-plugin` compiled a `.mochi` import to JavaScript only. The Flappy Mochi
example ran `mochi build --emit=wasm` before Vite, and `main.ts` loaded the file and made
its imports. A change to the game did not reach the browser until that command ran again.

## Decision

A `.mochi` import with `?wasm` gives the module and its graph as WebAssembly:

```ts
import init from "./game.mochi?wasm";

const { exports } = await init({ "./stage.ts": stage });
```

- **The default export is the one of Vite's `.wasm?init`:** a function that takes the
  import object and gives a promise of the `WebAssembly.Instance`. It adds the imports of
  `@mochi/compiler/wasm/host` itself. The caller gives only the functions of each `extern`
  from a file or a package.
- **In dev, the bytes are in the JavaScript module.** The plugin tells Vite which files the
  graph has, so a change to one of them builds the module again and reloads the page. The
  plugin keeps the inference of the last build (`buildWasmCached`).
- **In a build, the bytes are an asset** with a hash in its name. Vite writes its address,
  so `base` works as for each other asset.
- **`@mochi/vite-plugin/client` has the types**, as `vite/client` has them for Vite.

## Consequences

- `import "./game.mochi"` gives JavaScript, as before. One page can use both.
- The exports have no types: `init` gives a `WebAssembly.Instance`, as in Vite.
- The page calls `fetch` for the asset. So a build for a server (SSR) cannot start the
  module.
- When the first load fails because of an error in a dependency, the correction does not
  reload the page. Vite has the same limit for a TypeScript module.
- In a build with Vite 6 or 7, a worker that has a `?wasm` import needs
  `worker.format: "es"`. The address of an asset in the default format, `iife`, reads
  `document`, which a worker does not have. Vite 8 has no such limit.

## Rejected

- **An option of the plugin that lists the modules for WebAssembly.** The import would not
  say what it gives, and one module could not be both.
- **Import the file of each `extern` in the generated module.** It needs no argument when
  the file exports the functions. But `stage.ts` makes them from a canvas, and then a
  second way is necessary.
