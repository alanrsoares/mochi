// Minimum wasm slice (ADR 0163): the module the wasm backend emits computes what
// the JS backend computes, on Bun's own WebAssembly, with no binaryen.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileWasmSyncWith } from "@mochi/compiler/compile/sync";
import { compileAndEval, repoPath } from "@mochi/test-support";
import fc from "fast-check";

type NumFn = (...args: number[]) => number;

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };
const CLI = repoPath(import.meta.url, "packages/cli/src/cli.ts");

const src = `export let fact = n => n <= 1 ? 1 : n * fact(n - 1)
export let fib = n => n < 2 ? n : fib(n - 1) + fib(n - 2)
let sq = x => x * x
export let hyp = (a, b) => let s = sq(a) + sq(b) in let s = s / 2 in s * 2
export let poly = (x, y) => -x * 3.25 + y / 7 - 0.1
export let cmp = (a, b) => a < b || a == b && !(a > b)
export let between = (lo, x, hi) => lo <= x && x <= hi
export let pick = (c: bool, a: number, b) => c ? a : b
export let isEven = n => n == 0 ? true : isOdd(n - 1)
export let isOdd = n => n == 0 ? false : isEven(n - 1)
export let neq = (a: number, b) => a != b
export let rem = (a, b) => a % b
export let sumTo = (n, acc) => n == 0 ? acc : sumTo(n - 1, acc + n)
export let gcd = (a, b) => b == 0 ? a : gcd(b, a % b)
export let tri = n => loop (i = n, acc = 0) { i <= 0 ? acc : recur(i - 1, acc + i) }
export let collatz = n =>
  loop (x = n, steps = 0) {
    x == 1 ? steps : x % 2 == 0 ? recur(x / 2, steps + 1) : recur(3 * x + 1, steps + 1)
  }
export let swapSum = (a, b) => loop (x = a, y = b, k = 3) { k == 0 ? x - y : recur(y, x, k - 1) }
let sub2 = (a, b) => a - b
export let piped = x => x |> sub2(1)
export let arrowed = x => x->sub2(1)
export let bare = x => x |> sq`;

const NAMES = [
  "fact",
  "fib",
  "hyp",
  "poly",
  "cmp",
  "between",
  "pick",
  "isEven",
  "isOdd",
  "neq",
  "rem",
  "sumTo",
  "gcd",
  "tri",
  "collatz",
  "swapSum",
  "piped",
  "arrowed",
  "bare",
];

const bytesOf = (code: string): Uint8Array<ArrayBuffer> => {
  const result = compileWasmSyncWith(code, opts);
  if (result._tag === "Err") throw new Error(JSON.stringify(result.error));
  return result.value;
};

const instantiate = (bytes: Uint8Array<ArrayBuffer>): Record<string, NumFn> =>
  new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as Record<string, NumFn>;

const w = instantiate(bytesOf(src));
const js = compileAndEval(src.replaceAll("export let", "let"), `{ ${NAMES.join(", ")} }`) as Record<
  string,
  NumFn
>;

// Exported bools cross as 0/1 (ADR 0162 item 7); Object.is keeps -0 and NaN distinct.
const same = (name: string, ...args: number[]): void => {
  const a = w[name]?.(...args);
  const b = js[name]?.(...args);
  expect(Object.is(a, typeof b === "boolean" ? Number(b) : b), `${name}(${args})`).toBe(true);
};

describe("wasm emit agrees with the JS backend", () => {
  test("exports exactly the exported functions", () => {
    expect(Object.keys(w).sort()).toEqual([...NAMES].sort());
  });

  test.each([0, 1, 5, 10, 20])("fact(%p), fib(%p)", (n) => {
    same("fact", n);
    same("fib", n);
  });

  test("recursion through mutual calls", () => {
    for (const n of [0, 1, 7, 100]) {
      same("isEven", n);
      same("isOdd", n);
    }
  });

  test("loop / recur, including parallel rebinding", () => {
    for (const n of [0, 1, 6, 27, 97]) {
      same("tri", n);
      if (n > 0) same("collatz", n);
      same("swapSum", n, n * 2 + 1);
    }
  });

  test("pipes put the left operand where the JS backend does", () => {
    for (const n of [0, 2.5, -7]) {
      same("piped", n);
      same("arrowed", n);
      same("bare", n);
    }
  });

  test("number and bool operators over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), fc.double(), (a, b, c) => {
        same("hyp", a, b);
        same("poly", a, b);
        same("cmp", a, b);
        same("between", a, b, c);
        same("neq", a, b);
        same("pick", 1, a, b);
        same("pick", 0, a, b);
      }),
      { numRuns: 500 },
    );
  });

  // The spike's `a - trunc(a/b)*b` failed these; the runtime's fmod is exact.
  test.each([
    [5.5, 0.1],
    [1e17, 3],
    [-7, 3],
    [7, -3],
    [-0, 5],
    [5, 0],
    [5, Infinity],
    [Infinity, 2],
    [1.7976931348623157e308, 5e-324],
  ])("%p %% %p", (a, b) => {
    same("rem", a, b);
  });

  test("% over any doubles and integers, gcd over integers", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => same("rem", a, b)),
      { numRuns: 1000 },
    );
    const int = fc.integer({ min: -1e9, max: 1e9 });
    fc.assert(
      fc.property(int, int, (a, b) => {
        same("rem", a, b);
        same("gcd", a, b);
      }),
      { numRuns: 500 },
    );
  });
});

describe("tail calls", () => {
  // The JS backend overflows the stack here; return_call does not grow it.
  test("a million self and mutual tail calls", () => {
    expect(w.sumTo?.(1e6, 0)).toBe(500000500000);
    expect(w.isEven?.(1e6)).toBe(1);
    expect(w.tri?.(1e6)).toBe(500000500000);
  });
});

describe("constructs outside the slice are diagnostics, not miscompiles", () => {
  test.each([
    ['export let f = (x: number) => Str.length("hi") + x', "expression", 30],
    ["export let k = 1", "top-level value", 0],
    ["export let id = x => x", "type of 'id'", 0],
    ["export let f = () => 1", "nullary function 'f'", 0],
    ["export let f = ((a, b)) => a + b", "parameter pattern in 'f'", 0],
    ["export let f = (n: number) => do { n }", "do block", 30],
    ["let k = 1\nexport let f = (n: number) => n", "top-level value", 0],
  ] as const)("%p", (code, message, start) => {
    const result = compileWasmSyncWith(code, opts);
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error[0]?.message).toContain(`wasm: unsupported ${message}`);
      expect(result.error[0]?.start).toBe(start);
      expect(result.error[0]?.kind).toBe("check");
    }
  });

  test("every unsupported construct is reported, a failed function's callers are not", () => {
    const code = `let k = 1
export let id = x => x
export let f = (n: number) => Str.length("a") + Str.length("b") + n
export let g = (n: number) => id(n) + 1`;
    const result = compileWasmSyncWith(code, opts);
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error.map((e) => e.message.replace(/ \(.*/, ""))).toEqual([
        "wasm: unsupported top-level value",
        "wasm: unsupported type of 'id'",
        "wasm: unsupported expression",
        "wasm: unsupported expression",
      ]);
    }
  });
});

describe("hosts", () => {
  test("mochi build --emit=wasm writes a module and fails on unsupported input", () => {
    const dir = mkdtempSync(join(tmpdir(), "mochi-wasm-"));
    try {
      writeFileSync(
        join(dir, "fact.mochi"),
        "export let fact = n => n <= 1 ? 1 : n * fact(n - 1)\n",
      );
      writeFileSync(join(dir, "bad.mochi"), 'export let f = (x: number) => "a"\n');
      const ok = Bun.spawnSync([
        process.execPath,
        CLI,
        "build",
        "--emit=wasm",
        join(dir, "fact.mochi"),
      ]);
      expect(ok.exitCode, ok.stderr.toString()).toBe(0);
      const bytes = new Uint8Array(readFileSync(join(dir, "fact.wasm")));
      expect(instantiate(bytes).fact?.(12)).toBe(479001600);
      const bad = Bun.spawnSync([
        process.execPath,
        CLI,
        "build",
        "--emit=wasm",
        join(dir, "bad.mochi"),
      ]);
      expect(bad.exitCode).toBe(1);
      expect(bad.stderr.toString()).toContain("bad.mochi:1:1: wasm: unsupported type of 'f'");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test.skipIf(!Bun.which("node"))("Node runs the same module", () => {
    const dir = mkdtempSync(join(tmpdir(), "mochi-wasm-node-"));
    try {
      writeFileSync(join(dir, "m.wasm"), bytesOf(src));
      const script = `const m = new WebAssembly.Module(require("fs").readFileSync(${JSON.stringify(join(dir, "m.wasm"))}));
const e = new WebAssembly.Instance(m).exports;
console.log(JSON.stringify([e.fact(10), e.rem(5.5, 0.1), e.collatz(27), e.sumTo(1e6, 0), e.isEven(7)]));`;
      const run = Bun.spawnSync(["node", "-e", script]);
      expect(run.exitCode, run.stderr.toString()).toBe(0);
      expect(JSON.parse(run.stdout.toString())).toEqual([
        w.fact?.(10),
        w.rem?.(5.5, 0.1),
        w.collatz?.(27),
        w.sumTo?.(1e6, 0),
        w.isEven?.(7),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
