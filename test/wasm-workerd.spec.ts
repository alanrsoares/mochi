// ADR 0165 item 6: the numeric and variants wasm slices run on Cloudflare's
// `workerd`, the way a Worker loads them — a precompiled module from a module
// import, no run-time compile — and compute what the JS backend computes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { compileWasmSyncWith } from "@mochi-lang/compiler/compile/sync";
import { wasmImportsSource } from "@mochi-lang/compiler/wasm/host";
import { compileAndEval } from "@mochi-lang/test-support";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

type NumFn = (...args: number[]) => number;
type Call = readonly [name: string, args: readonly number[]];

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };

const src = `export let fact = n => n <= 1 ? 1 : n * fact(n - 1)
export let gcd = (a, b) => b == 0 ? a : gcd(b, a % b)
export let rem = (a, b) => a % b
export let isEven = n => n == 0 ? true : isOdd(n - 1)
export let isOdd = n => n == 0 ? false : isEven(n - 1)
export let sumTo = (n, acc) => n == 0 ? acc : sumTo(n - 1, acc + n)
export let tri = n => loop (i = n, acc = 0) { i <= 0 ? acc : recur(i - 1, acc + i) }
type Shape =
  | Circle(number)
  | Rect(number, number)
  | Dot
type Ints =
  | Nil
  | Cons(number, Ints)
let area = s => switch s { | Circle(r) => r * r * 3 | Rect(w, h) when w > h => w * h | _ => -1 }
export let areaOf = (k, a, b) => area(k == 0 ? Circle(a) : k == 1 ? Rect(a, b) : Dot)
let upTo = n => loop (i = n, acc = Nil) { i == 0 ? acc : recur(i - 1, Cons(i, acc)) }
let sumList = (l, acc) => switch l { | Nil => acc | Cons(x, rest) => sumList(rest, acc + x) }
export let sumUpTo = n => sumList(upTo(n), 0)`;

const CALLS: readonly Call[] = [
  ["fact", [10]],
  ["gcd", [1071, 462]],
  ["rem", [5.5, 0.1]],
  ["rem", [1e17, 3]],
  ["rem", [-7, 3]],
  ["rem", [-0, 5]],
  ["rem", [5, 0]],
  ["isEven", [101]],
  ["isOdd", [101]],
  // A million tail calls: return_call must hold in workerd's V8 as well.
  ["sumTo", [1_000_000, 0]],
  ["tri", [97]],
  // Variants and switch (ADR 0166): WasmGC structs, br_table, ref.cast.
  ["areaOf", [0, 2, 0]],
  ["areaOf", [1, 3, 2]],
  ["areaOf", [1, 2, 3]],
  ["areaOf", [2, 1, 1]],
  ["sumUpTo", [1000]],
];

// Values cross as strings so -0 and NaN survive (ADR 0162 item 11).
const show = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));

// Strings (ADR 0173): a Worker cannot pass compile options, so it supplies the
// string builtins and literals through `wasmImports`, and with them the
// `mochi:host` helpers and `global` externs (ADR 0175).
const strSrc = `extern hypot : number -> number -> number = global "Math" "hypot"
export let ops = (s: string) => Str.join("|", Str.split(",", Str.toUpper(s))) ++ show(Str.contains("B", s)) ++ show(hypot(3, 4)) ++ show(s)
export let greet = (a: string, b: string) => "héllo \${a}" ++ Str.slice(1, -1, b)
export let kw = (s: string) => switch s { | "let" => 1 | _ => Str.length(s) }
export let pair = (s: string) => show([s, s])`;

const STR_CALLS = [
  ["greet", ["🍡", "abcd"]],
  ["kw", ["let"]],
  ["pair", ["a"]],
  ["kw", ["lets"]],
  ["ops", ['a,b,"c"']],
  ["ops", ["x😀"]],
] as const;

const worker = `import mod from "./slice.wasm";
import strMod from "./str.wasm";
const show = ${show.toString()};
const wasmImports = ${wasmImportsSource};
export default {
  async fetch(request) {
    const calls = await request.json();
    if (new URL(request.url).pathname === "/str") {
      const ex = new WebAssembly.Instance(strMod, wasmImports(strMod)).exports;
      return Response.json(calls.map(([name, args]) => ex[name](...args)));
    }
    const ex = new WebAssembly.Instance(mod).exports;
    return Response.json(calls.map(([name, args]) => show(ex[name](...args))));
  },
};`;

const wasmOf = (code: string): Uint8Array<ArrayBuffer> => {
  const result = compileWasmSyncWith(code, opts);
  if (result._tag === "Err") throw new Error(JSON.stringify(result.error));
  return result.value;
};

const bytes = wasmOf(src);

const names = [...new Set(CALLS.map(([name]) => name))];
const js = compileAndEval(src.replaceAll("export let", "let"), `{ ${names.join(", ")} }`) as Record<
  string,
  NumFn
>;

let mf: Miniflare;

beforeAll(() => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      compatibilityDate: "2026-12-01",
      modules: [
        { type: "ESModule", path: "worker.mjs", contents: worker },
        { type: "CompiledWasm", path: "slice.wasm", contents: bytes },
        { type: "CompiledWasm", path: "str.wasm", contents: wasmOf(strSrc) },
      ],
    }),
  );
});

afterAll(async () => {
  await mf?.dispose();
});

describe("wasm slice on workerd (ADR 0165)", () => {
  test("a precompiled module import agrees with the JS backend", async () => {
    // Bun's own fetch: Miniflare's undici dispatcher does not run under Bun.
    const res = await fetch(await mf.ready, {
      method: "POST",
      body: JSON.stringify(CALLS),
    });
    const got = (await res.json()) as string[];
    // Exported bools cross as 0/1 (ADR 0162 item 7).
    // The JS backend overflows on a million frames; use the closed form there.
    const want = CALLS.map(([name, args]) => {
      const [n = 0] = args;
      const v = name === "sumTo" ? (n * (n + 1)) / 2 : js[name]?.(...args);
      return show(typeof v === "boolean" ? Number(v) : (v as number));
    });
    expect(got).toEqual(want);
  }, 30_000);

  test("a string module agrees with the JS backend through wasmImports", async () => {
    const res = await fetch(new URL("/str", await mf.ready), {
      method: "POST",
      body: JSON.stringify(STR_CALLS),
    });
    const strJs = compileAndEval(
      strSrc.replaceAll("export let", "let"),
      "{ greet, kw, ops, pair }",
    ) as Record<string, (...args: string[]) => unknown>;
    expect(await res.json()).toEqual(STR_CALLS.map(([name, args]) => strJs[name]?.(...args)));
  }, 30_000);
});
