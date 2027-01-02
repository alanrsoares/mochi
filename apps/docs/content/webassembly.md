Mochi can compile a program to one WebAssembly module. It computes the same results as the JavaScript output, and it is faster on some programs. One thing is different [for the caller](#run-it): a `bool`.

```mochi:area.mochi
type Shape =
  | Circle(r: number)
  | Rect(w: number, h: number)

let area = (shape: Shape) => switch shape {
  | Circle(r) => pi * r * r
  | Rect(w, h) => w * h
}

export let label = (shape: Shape) => "area ${show(area(shape))}"
```

```bash
bunx mochi build --emit=wasm area.mochi
```

This writes `area.wasm`. Add `--watch` to build again after each change.

## Run it

```ts
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

const module = wasmModule(await Bun.file("area.wasm").arrayBuffer());
const { label } = new WebAssembly.Instance(module, wasmImports(module)).exports as {
  label: (shape: { _tag: "Rect"; w: number; h: number }) => string;
};

label({ _tag: "Rect", w: 2, h: 3 }); // "area 6"
```

An export that gives a `bool` gives `1` or `0`, so do not compare it with `=== true`. A `bool` in a record, a variant or an array is `true` or `false`, as in JavaScript.

An exported value is in a `WebAssembly.Global`: for `export let limit = 10`, read `exports.limit.value`. An exported function is a function, also when the source is `let inc = add(1)`.

The [playground](https://alanrsoares.github.io/mochi/playground.html) also builds and runs the module: choose WebAssembly under Generated code.

## With Vite

With the [Vite plugin](typescript#with-vite), add `?wasm` to an import. Vite then builds the module, and builds it again after each change:

```ts
import init from "./area.mochi?wasm";

const { exports } = await init();
```

`init` loads the module and starts it. If the program has an `extern` from a file or a package, give the functions to `init`:

```ts
import * as stage from "./stage.ts";

const { exports } = await init({ "./stage.ts": stage });
```

For the types of the import, add `"@mochi-lang/vite-plugin/client"` to `types` in `tsconfig.json`.

## When to use it

- Work on trees, arrays, maps and sorting was 1.4 to 5 times as fast as the JavaScript output in [the benchmark](https://github.com/alanrsoares/mochi/blob/main/docs/benchmarks/wasm-ast-benchmark.md).
- Work that mostly splits and joins text is slower.
- Each call from JavaScript converts its arguments and its result. Keep the loop inside the module.

## What it needs

The engine must have WebAssembly garbage collection. The project tests Bun 1.5, Node 24 and 26, Safari 27.2 and Cloudflare Workers.

## Limits

An export can take and return functions. It cannot take or return a `Set`, a `Map`, a `Dict`, a `List` or a `Task`. The compiler tells you where. The [full list](https://github.com/alanrsoares/mochi/blob/main/docs/wasm.md#known-limits) is in the repository.
