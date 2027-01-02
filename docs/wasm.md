# The WasmGC backend

`mochi build --emit=wasm` compiles a program and its modules to one
WebAssembly module. It is a supported target beside JavaScript and TypeScript:
a program that compiles gives the JS backend's results, except for the three
differences in [Known limits](#known-limits). This page tells how to build and
run a module, what a host needs, and what does not compile.

[`semantics.md`](semantics.md) has the exact rules, each with its test.
[`compiler.md`](compiler.md#the-wasmgc-backend) has the emitter's design.

## Build and run

```mochi
type Shape = | Circle(r: number) | Rect(w: number, h: number)
let area = (s: Shape) => switch s { | Circle(r) => pi * r * r | Rect(w, h) => w * h }
export let label = (s: Shape) => "area ${show(area(s))}"
```

```sh
bun run mochi build --emit=wasm app.mochi             # writes app.wasm
bun run mochi build --emit=wasm --watch app.mochi     # builds again after each change
bun run mochi build --emit=wasm --portable lib.mochi  # also for a host with no JS
```

A JS host makes the imports with `@mochi-lang/compiler/wasm/host`:

```ts
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

const mod = wasmModule(await Bun.file("app.wasm").arrayBuffer());
const { label } = new WebAssembly.Instance(mod, wasmImports(mod)).exports as {
  label: (shape: { _tag: "Rect"; w: number; h: number }) => string;
};
label({ _tag: "Rect", w: 2, h: 3 }); // "area 6"
```

With `@mochi-lang/vite-plugin`, `import init from "./app.mochi?wasm"` does both steps:
`await init(imports)` is the `WebAssembly.Instance`
([ADR 0277](adr/0277-vite-imports-a-module-as-wasm.md)).

- An `extern` that names a package or a file needs that module from the host:
  `wasmImports(mod, { "./stage.ts": stage })`. For `new "./stage.ts" "C"`, give
  `{ "mochi:new:./stage.ts": newImports(stage) }`. The other externs need nothing
  ([ADR 0293](adr/0293-wasm-imports-carry-the-host-words.md)).
- A host that cannot pass compile options, such as a Cloudflare Worker,
  embeds `wasmImportsSource`. `test/wasm-workerd.spec.ts` is an example.
- `--portable` writes `lib.strings.wasm`, `lib.literals.wasm` and
  `lib.host.wasm` beside `lib.wasm`, and prints the wasmtime command
  ([ADR 0234](adr/0234-wasm-cli-watch-and-portable.md)). It fails when the
  program needs a JS object. An export that takes or returns a record, a
  variant or an array needs one, so it fails for `label` above.

## Host requirements

The engine must have WasmGC, typed function references and tail calls. No
flags are necessary on the versions that the project tested:

| Host | Tested version | Notes |
|---|---|---|
| Bun | 1.5 | Runs `Task` |
| Node | 24 and 26 | `Task` needs 26 |
| Safari | 27.2 | |
| Cloudflare `workerd` | the version in `bun.lock` | Uses the imports in place of the string builtins |
| wasmtime | 51 | `--portable` modules only |

- Strings are JS strings. An engine with JS String Builtins runs the string
  operations itself. Another engine calls the same functions in `wasmImports`.
- `Task` needs JSPI (`WebAssembly.Suspending` and `WebAssembly.promising`).

## Values at the boundary

| Mochi | JS |
|---|---|
| `number`, `string` | the same |
| `bool` | `0` or `1` as an argument or a result, `true` or `false` inside a value |
| `unit` | `undefined` |
| record | plain object, with its keys in label order |
| variant | `{ _tag: "Rect", w: 2, h: 3 }`, as on the JS backend |
| array, tuple | array |
| function | function, with its arguments together: `f(1, 2)`. The same function each time it crosses ([ADR 0296](adr/0296-a-function-crosses-between-wasm-and-js.md)) |

An exported value is a `WebAssembly.Global`, which JS reads with `value`. A value with
a function type is a function ([ADR 0297](adr/0297-a-wasm-export-can-be-a-value.md)):

```mochi
export let limit = 10          // exports.limit.value
export let inc = add(1)        // exports.inc(2)
```

Each call converts, so a large value costs time at each crossing. Keep the hot
loop inside the module.

## Known limits

Each of these is a diagnostic with a source position. None is a silent
difference:

- An export cannot take or return a `Set`, a `Map`, a `Dict`, a `List` or a
  `Task`, and cannot be generic in a parameter. An
  exported value has the same limits, and cannot be generic at all: write
  `let none: Option<number> = None`.
- In a program that uses `Task`, a function from `string` to a `Result` does not
  cross to JS.
- `==`, `compare` and `show` do not work on a function, or on a type that may
  hold one. `compare` and `show` do not work on a `Dict`,
  nor on a `Map` with string keys in a program that also uses `Dict`.
- `show` does not work on a record with an optional field, with more than 13
  fields, or with two or more fields of which one is named `_tag` or a number.
- A `List`, a `Task`, and a `Dict` or a `Map` that can be a `Dict`, cannot be a member of a
  union with other types.
- On a union of different types, such as `Option<number> | string` or
  `Option<number> | Option<string>`, a pattern can be a literal, a name or `_`. A
  constructor, record, tuple, array or `()` pattern is a diagnostic
  ([ADR 0340](adr/0340-a-pattern-can-match-more-than-one-member.md)). Types that differ only
  in string literals count as one type.
- A name for a larger pattern is a diagnostic if the pattern has a number or bool literal of
  a union in it, such as `{ k: 1 } as r`
  ([ADR 0218](adr/0218-wasm-union-ops-run-the-runtime.md)).
- A program can make at most 4,096 instances of generic functions, and a type
  cannot hold itself at other type arguments.

These programs run and differ from the JS backend:

- The rest of a lazy `List` switch can be read again. On JS the second read
  is empty.
- The steps of a `Task` between two host promises run at once, so the host
  effects of two concurrent tasks can come in another order.
- A function inside a mixed union shows as the text of a function of the host.

## Speed and size

`bun run bench wasm` compares the three backends on the kernels in
`bench/wasm/`. [`wasm-ast-benchmark.md`](benchmarks/wasm-ast-benchmark.md) has the
results. In short, wasm is 1.4 to 5 times as fast as JS on trees, arrays, maps
and sorts, and slower on text that is mostly split and joined. A compressed
module is about as large as the compressed JS output for a small program, and
up to 1.8 times as large for one that uses many library types.

## How it is tested

- `test/wasm-oracle.spec.ts` runs the examples and the conformance corpus on
  both backends and compares the results
  ([ADR 0192](adr/0192-wasm-differential-oracle.md)). Its snapshot pins the
  size, a hash and the imports of each module, so a change in the emitted
  bytes shows in review.
- `test/wasm-emit.spec.ts` has the property tests and the diagnostics.
- `test/bootstrap-wasm.spec.ts` builds the compiler itself to wasm.
- CodSpeed measures `compile-wasm:example`, `compile-wasm:wide-array` and
  `run-wasm:data` on each pull request.
