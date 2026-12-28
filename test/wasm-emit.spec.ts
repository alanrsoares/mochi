// Minimum wasm slice (ADR 0163): the module the wasm backend emits computes what
// the JS backend computes, on Bun's own WebAssembly, with no binaryen.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { compileWasmSyncWith } from "@mochi-lang/compiler/compile/sync";
import { buildWasmCached, buildWasmWith, emptyWasmCache } from "@mochi-lang/compiler/module";
import {
  newImports,
  wasmImports,
  wasmImportsSource,
  wasmModule,
} from "@mochi-lang/compiler/wasm/host";
import { compileAndEval, repoPath } from "@mochi-lang/test-support";
import { match } from "@onrails/pattern";
import fc from "fast-check";

// The CLI cases start a process, which is slow on a loaded machine.
setDefaultTimeout(30_000);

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
export let bare = x => x |> sq
export let orRec = n => n == 0 || orRec(n - 1)
export let andRec = n => n > 0 && andRec(n - 1)`;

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
  "orRec",
  "andRec",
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

  // An eager `&&` / `||` recurses forever on 0: the skipped operand recurses.
  test("&& and || skip the right operand", () => {
    for (const n of [0, 1, 3]) {
      same("orRec", n);
      same("andRec", n);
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

  test("each operation stays where the program has it (ADR 0306)", () => {
    const mod = wasmModule(
      bytesOf(`export let sums = (a: number, b: number, c: number) =>
  [a + b + c, a + (b + c), a * (b * c), a / b * c, a * b + a * c, a * (b + c), 0.1 + 0.2 + a, a + 0, 0 * a, a - a]`),
    );
    const { sums } = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<
      string,
      (a: number, b: number, c: number) => unknown
    >;
    fc.assert(
      fc.property(fc.double(), fc.double(), fc.double(), (a, b, c) => {
        // biome-ignore format: one line for each operation order
        const want = [a + b + c, a + (b + c), a * (b * c), (a / b) * c, a * b + a * c, a * (b + c), 0.1 + 0.2 + a, a + 0, 0 * a, a - a];
        expect(sums?.(a, b, c)).toEqual(want);
      }),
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
    // The integer fast path (ADR 0172): signed zeros and its 2^52 bound.
    [4, -2],
    [-4, 2],
    [-0, -5],
    [-7, -3],
    [2 ** 52, 3],
    [-(2 ** 52), 2 ** 52 - 1],
    [2 ** 52 + 2, 3],
    [2 ** 53 - 1, -(2 ** 52)],
    [7, 2 ** 52 + 2],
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
    const safe = fc.integer({ min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER });
    fc.assert(
      fc.property(safe, safe, (a, b) => same("rem", a, b)),
      { numRuns: 1000 },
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

// Variants and `switch` (ADR 0166): values never cross the host boundary, so
// each export builds its variants, matches them, and returns a number.
const variantSrc = `type Shape =
  | Circle(number)
  | Rect(number, number)
  | Tri(number, number, number)
  | Dot
type Tree =
  | Leaf
  | Node(Tree, number, Tree)
type Ints =
  | Nil
  | Cons(number, Ints)
type Flag =
  | On(bool)
  | Off
let shapeOf = (k, a, b) => k == 0 ? Circle(a) : k == 1 ? Rect(a, b) : k == 2 ? Tri(a, b, a + b) : Dot
let area = s => switch s {
  | Circle(r) => r * r * 3
  | Rect(w, h) when w > h => w * h
  | Tri(a, b, c) => a * b / 2 + c
  | Dot | Rect(_, _) => -1
}
export let areaOf = (k, a, b) => area(shapeOf(k, a, b))
export let nested = (k, a) => switch shapeOf(k, a, a) {
  | Circle(r) => switch shapeOf(k + 1, r, r) { | Rect(w, _) => w | _ => 0 }
  | _ => -2
}
let insert = (t, x) => switch t {
  | Leaf => Node(Leaf, x, Leaf)
  | Node(l, v, r) => x < v ? Node(insert(l, x), v, r) : Node(l, v, insert(r, x))
}
let size = t => switch t { | Leaf => 0 | Node(l, _, r) => size(l) + 1 + size(r) }
let leaves = t => switch t {
  | Node(Leaf, _, Leaf) => 1
  | Node(l, _, r) as whole => leaves(l) + leaves(r) + size(whole) * 0
  | Leaf => 0
}
let build = n => loop (i = 0, t = Leaf) { i == n ? t : recur(i + 1, insert(t, i * 7919 % 101)) }
export let treeSize = n => size(build(n))
export let treeLeaves = n => leaves(build(n))
let upTo = n => loop (i = n, acc = Nil) { i == 0 ? acc : recur(i - 1, Cons(i, acc)) }
let sumList = (l, acc) => switch l { | Nil => acc | Cons(x, rest) => sumList(rest, acc + x) }
export let sumUpTo = n => sumList(upTo(n), 0)
export let countUpTo = n => loop (xs = upTo(n), k = 0) {
  switch xs { | Nil => k | Cons(_, rest) => recur(rest, k + 1) }
}
export let secondOf = n => switch upTo(n) { | Cons(_, Cons(y, _)) => y | Cons(x, Nil) => -x | Nil => 0 }
let flip = f => switch f { | On(true) => On(false) | On(false) => Off | Off => On(true) }
export let flips = n => switch loop (i = n, f = On(true)) { i == 0 ? f : recur(i - 1, flip(f)) } {
  | On(b) => b ? 1 : 2
  | Off => 0
}
export let classify = n => switch n { | 0 => 10 | 1 | 2 => 20 | _ => 40 }
export let boolSw = (b: bool) => switch b { | true => 1 | false => 0 }
type Num =
  | Whole(int)
  | Real(float)
let numOf = (m: Num) => switch m { | Whole(n) => n | Real(x) => x / 2 }
export let aliases = n => numOf(Whole(n)) + numOf(Real(n))
export let neverLeft = (n: number) => n > 0 ? n : (loop (x = n) { recur(x) }) + 1
export let neverScrut = (b: bool) => b ? 1 : switch loop (x = 0) { recur(x) } { | 0 => 2 | _ => 3 }
export let neverCtor = (b: bool) => b ? 1 : switch loop (x = Off) { recur(x) } { | On(v) => v ? 2 : 3 | Off => 4 }
export let neverField = (b: bool) => b ? 1 : (loop (x = 0) { recur(x) }).k`;

const VARIANT_NAMES = [
  "areaOf",
  "nested",
  "treeSize",
  "treeLeaves",
  "sumUpTo",
  "countUpTo",
  "secondOf",
  "flips",
  "classify",
  "boolSw",
  "aliases",
  "neverLeft",
  "neverScrut",
  "neverCtor",
  "neverField",
];

const wv = instantiate(bytesOf(variantSrc));

describe("variants and switch agree with the JS backend", () => {
  const jv = compileAndEval(
    variantSrc.replaceAll("export let", "let"),
    `{ ${VARIANT_NAMES.join(", ")} }`,
  ) as Record<string, NumFn>;
  const agree = (name: string, ...args: number[]): void => {
    const a = wv[name]?.(...args);
    const b = jv[name]?.(...args);
    expect(Object.is(a, typeof b === "boolean" ? Number(b) : b), `${name}(${args})`).toBe(true);
  };

  test("exports exactly the exported functions", () => {
    expect(Object.keys(wv).sort()).toEqual([...VARIANT_NAMES].sort());
  });

  test("constructors, guards, or-patterns and nested switches over any doubles", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1, max: 4 }), fc.double(), fc.double(), (k, a, b) => {
        agree("areaOf", k, a, b);
        agree("nested", k, a);
      }),
      { numRuns: 500 },
    );
  });

  test.each([0, 1, 2, 3, 10, 50, 200])("recursive variants, nested patterns, as: n = %p", (n) => {
    for (const name of ["treeSize", "treeLeaves", "sumUpTo", "countUpTo", "secondOf", "flips"]) {
      agree(name, n);
    }
  });

  test("literal and bool scrutinees", () => {
    for (const n of [0, -0, 1, 2, 3, -1, 0.5, Number.NaN, Infinity]) agree("classify", n);
    // A bool crosses into wasm as 0/1 and into JS as itself.
    for (const b of [true, false]) {
      expect(wv.boolSw?.(Number(b))).toBe((jv.boolSw as unknown as (b: boolean) => number)(b));
    }
  });

  test("int and float payloads, never-returning operands and scrutinees", () => {
    for (const n of [1, 2.5, 1e9]) {
      agree("aliases", n);
      agree("neverLeft", n);
    }
    // Only the returning branch runs: the other one loops forever. Its
    // constructor patterns and field access are dead code.
    for (const name of ["neverScrut", "neverCtor", "neverField"]) {
      expect(wv[name]?.(1), name).toBe((jv[name] as unknown as (b: boolean) => number)(true));
    }
  });

  // The JS backend overflows here; return_call from a switch arm does not.
  test("a million tail calls through a switch arm", () => {
    expect(wv.sumUpTo?.(1e6)).toBe(500000500000);
    expect(wv.countUpTo?.(1e6)).toBe(1e6);
  });
});

// `bun run bench wasm` times these kernels; keep them inside the slice and agreeing.
test.each([
  ["ast", ["buildN", "foldN", "evalN"]],
  ["records", ["buildN", "infoN", "shiftN"]],
] as const)("the bench/wasm/%s.mochi kernels agree with the JS backend", (file, names) => {
  const kernel = readFileSync(repoPath(import.meta.url, `bench/wasm/${file}.mochi`), "utf8");
  const kw = instantiate(bytesOf(kernel));
  const kj = compileAndEval(
    kernel.replaceAll("export let", "let"),
    `{ ${names.join(", ")} }`,
  ) as Record<string, NumFn>;
  for (const name of names) {
    for (const d of [0, 1, 5, 9])
      expect(kw[name]?.(5, d), `${name}(5, ${d})`).toBe(kj[name]?.(5, d));
  }
});

// A top-level function cannot share a constructor's name: check rejects it
// for every backend (#228), so the wasm emitter never sees the clash.
test("a function named like a constructor is a check error", () => {
  const result = compileWasmSyncWith(
    "type T = | C(number)\nlet C = (n: number) => n + 1\nexport let f = (n: number) => C(n)",
    opts,
  );
  expect(JSON.stringify(result)).toContain("duplicate top-level name 'C'");
});

// Closed records (ADR 0167): one struct type per record type, fields in sorted
// label order, evaluated in source order.
const recordSrc = `type Span = { start: number, end: number }
type Expr =
  | Num(Span, number)
  | Add(Span, Expr, Expr)
let spanOf = e => switch e { | Num(s, _) => s | Add(s, _, _) => s }
let width = (s: Span) => s.end - s.start
let join = (a: Span, b: Span) => { start: a.start, end: b.end }
let mk = (n: number, at: number) =>
  n == 0
    ? Num({ end: at + 1, start: at }, at)
    : let l = mk(n - 1, at) in
      let r = mk(n - 1, spanOf(l).end) in
        Add(join(spanOf(l), spanOf(r)), l, r)
let total = e => switch e { | Num(_, v) => v | Add(_, a, b) => total(a) + total(b) }
export let widthOf = n => width(spanOf(mk(n, 0)))
export let totalOf = n => total(mk(n, 0))
let moved = (s: Span, d: number) => { ...s, end: s.end + d }
export let spread = (a, d) => width(moved({ start: a, end: a * 2 }, d))
let pt = (x: number, y: number) => { y, x, ok: x < y }
export let pat = (x, y) => switch pt(x, y) { | { ok: true, x, y } => y - x | { x } => x }
export let local = (a: number) => let p = { b: a, a: a + 1 } in p.a * 10 + p.b
let nest = (a: number) => { inner: { v: a, w: a > 0 }, n: a }
export let nested = a => let r = nest(a) in r.inner.v + r.n + (r.inner.w ? 1 : 0)
export let counter = n => loop (c = { i: 0, sum: 0 }) {
  c.i == n ? c.sum : recur({ ...c, i: c.i + 1, sum: c.sum + c.i })
}`;

const RECORD_NAMES = ["widthOf", "totalOf", "spread", "pat", "local", "nested", "counter"];

describe("records agree with the JS backend", () => {
  const wr = instantiate(bytesOf(recordSrc));
  const jr = compileAndEval(
    recordSrc.replaceAll("export let", "let"),
    `{ ${RECORD_NAMES.join(", ")} }`,
  ) as Record<string, NumFn>;
  const agree = (name: string, ...args: number[]): void => {
    expect(Object.is(wr[name]?.(...args), jr[name]?.(...args)), `${name}(${args})`).toBe(true);
  };

  test.each([0, 1, 4, 8])("records in variant payloads: n = %p", (n) => {
    agree("widthOf", n);
    agree("totalOf", n);
    agree("counter", n * 10);
  });

  test("literals, spreads, field access and record patterns over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        agree("spread", a, b);
        agree("pat", a, b);
        agree("local", a);
        agree("nested", a);
      }),
      { numRuns: 300 },
    );
  });
});

// Closures (ADR 0168): lifted lambdas, functions as values, partial and
// over-application, closures in records and variant payloads, all typed.
const closureSrc = `let add = (a: number, b: number) => a + b
let twice = (f: number -> number, x: number) => f(f(x))
let compose = (f: number -> number, g: number -> number) => x => f(g(x))
let adder = (n: number) => (m: number) => n + m
let curried = (a: number, b: number, c: number) => a * 100 + b * 10 + c
type Op = | Unary(number -> number) | Binary(number -> number -> number)
let run = (op, x: number) => switch op { | Unary(f) => f(x) | Binary(f) => f(x, x) }
let fold = (f: number -> number -> number, acc: number, n: number) =>
  n == 0 ? acc : fold(f, f(acc, n), n - 1)
export let capture = (k, x) => twice(y => y * k + 1, x)
export let partial = (a, b) => twice(add(a), b)
export let viaRef = x => twice(adder(1), x) + compose(adder(2), adder(3))(x)
export let over = (a, b) => adder(a, b) + curried(a)(b, 1) + curried(a, b)(2)
export let piped = (k, x) => x |> (y => y - k) |> adder(k)
export let nested = (a, b) =>
  let f = x => y => z => a * x + b * y + z in f(1)(2, 3) + f(4, 5)(6)
export let inRecord = x => let r = { f: (n: number) => n * 2, k: x } in r.f(r.k)
export let ops = x => run(Unary(n => n + 1), x) + run(Binary(add), x) + run(Binary((p, q) => p * q), x)
export let summed = n => fold(add, 0, n) + fold((acc, i) => acc + i * i, 0, n)
export let local = (a, b) => let g = (x: number, y: number) => x - y + a in g(b, 1) + g(1)(b)
export let composed = (a, b) =>
  let inc = (y: number) => y + a in let dbl = (y: number) => y * b in (inc >> dbl)(a)
export let shadowed = (a, b) =>
  let shadowed$lam1 = (y: number) => y + 100 in let g = (y: number) => y + b in g(a)
export let stuck = (a, b) => a < a ? (loop (k = a) { recur(k) })(b) + 1 : a - b
let odd = (k: number) => 7
let selfRec = (k: number) => 99
export let recLocal = n => let selfRec = (k: number) => k < 1 ? 0 : 1 + selfRec(k - 1) in selfRec(n)
export let mutual = n =>
  let even = (k: number) => k == 0 ? 1 : odd(k - 1) in
  let odd = (k: number) => k == 0 ? 0 : even(k - 1) in even(n)
export let capRec = n =>
  let step = 2 in let go = (k: number, acc: number) => k <= 0 ? acc : go(k - step, acc + k) in go(n, 0)`;

const RECURSIVE_NAMES = ["summed", "recLocal", "mutual", "capRec"];

const CLOSURE_NAMES = [
  "capture",
  "partial",
  "viaRef",
  "over",
  "piped",
  "nested",
  "inRecord",
  "ops",
  "local",
  "composed",
  "shadowed",
  "stuck",
];

describe("closures agree with the JS backend", () => {
  const wc = instantiate(bytesOf(closureSrc));
  const jc = compileAndEval(
    closureSrc.replaceAll("export let", "let"),
    `{ ${[...CLOSURE_NAMES, ...RECURSIVE_NAMES].join(", ")} }`,
  ) as Record<string, NumFn>;

  test("over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        for (const name of CLOSURE_NAMES)
          expect(Object.is(wc[name]?.(a, b), jc[name]?.(a, b)), `${name}(${a}, ${b})`).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  test.each([0, 1, 2, 10, 50])("recursion through closures: n = %p", (n) => {
    for (const name of RECURSIVE_NAMES) expect(wc[name]?.(n), name).toBe(jc[name]?.(n));
  });

  test("a deep tail call through a closure", () => {
    const deep = instantiate(
      bytesOf(`let go = (k: number -> number, n: number) => n == 0 ? k(0) : go(x => k(x + 1), n - 1)
export let depth = n => go(x => x, n)`),
    );
    expect(deep.depth?.(100000)).toBe(100000);
  });
});

// Monomorphization (ADR 0168): each generic function compiles once per type
// instance, including generic records, closures and recursion.
const genericSrc = `type Shape = | Circle(number) | Sq(number)
let id = x => x
let twice = (f, x) => f(f(x))
let getX = r => r.x
let withX = (r, v) => { ...r, x: v }
let iter = (f, n, x) => n <= 0 ? x : iter(f, n - 1, f(x))
let compose = (f, g) => x => f(g(x))
let konst = (a, b) => a
let apply = (f, x) => f(x)
let both = (f, a, b) => apply(f, a) + apply(f, b)
let mapPair = (f, a, b) => f(a) + f(b)
let area = s => switch s { | Circle(r) => r * r * 3 | Sq(w) => w * w }
export let ids = (a, b) => twice(id, a) + (id(a < b) ? 1 : 0)
export let fields = (a, b) => getX({ x: a, y: b > 0 }) + getX(withX({ x: 1, y: a }, b))
export let iterated = (a, b) => iter(x => x * 2, 3, a) + (iter(t => !t, 3, a < b) ? b : 0)
export let composed = (a, b) => compose(x => x + b, y => y * 3)(a) + konst(a, true) + konst(b)(a)
export let nested = (a, b) => both(x => x * b, a, 2) + (apply(t => !t, a > b) ? 10 : 0)
export let shapes = (a, b) => mapPair(area, Circle(a), Sq(b))`;

const GENERIC_NAMES = ["ids", "fields", "iterated", "composed", "nested", "shapes"];

describe("generic functions agree with the JS backend", () => {
  const wg = instantiate(bytesOf(genericSrc));
  const jg = compileAndEval(
    genericSrc.replaceAll("export let", "let"),
    `{ ${GENERIC_NAMES.join(", ")} }`,
  ) as Record<string, NumFn>;

  test("over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        for (const name of GENERIC_NAMES)
          expect(Object.is(wg[name]?.(a, b), jg[name]?.(a, b)), `${name}(${a}, ${b})`).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});

// ADR 0191: each level calls the one below at two record types, so `deep`
// needs 2,047 instances, more than the old cap of 1024.
const chainSrc = [
  "let f0 = (n, x) => n",
  ...Array.from(
    { length: 10 },
    (_, i) => `let f${i + 1} = (n, x) => f${i}(n + 1, { a: x }) + 0.5 * f${i}(n * 2, { b: x })`,
  ),
  "export let deep = (n: number) => f10(n, n)",
].join("\n");

describe("a program past 1024 generic instances agrees with the JS backend (ADR 0191)", () => {
  const wc = instantiate(bytesOf(chainSrc));
  const jc = compileAndEval(chainSrc.replaceAll("export let", "let"), "{ deep }") as Record<
    string,
    NumFn
  >;

  test("over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), (n) => {
        expect(Object.is(wc.deep?.(n), jc.deep?.(n)), `deep(${n})`).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});

// Arrays (ADR 0169): literals, spreads, `++`, array patterns and the
// prelude's array helpers, compiled from `arrays.mochi` once per element type.
const arraySrc = `type Shape = | Circle(number) | Sq(number)
let area = s => switch s { | Circle(r) => r * r * 3 | Sq(w) => w * w }
let sum = xs => reduce((acc, x) => acc + x, 0, xs)
let count = xs => switch xs { | [] => 0 | [_, ...rest] => 1 + count(rest) }
let firstOr = (d, xs) => switch xs { | [x] => x * 10 | [x, y, ..._] => x + y | _ => d }
export let lits = (a, b) => sum([a, b, a * b]) + length([a] ++ []) + length([[a], [b, b]])
export let spreads = (a, b) => let xs = [a, b] in sum([...xs, 1, ...xs, ...[b]]) + count(xs ++ [a] ++ xs)
export let mapped = (a, b) => sum(map(x => x * b, [a, 1, 2])) + sum(Array.map(x => x > a ? 1 : 0, [b, a]) |> map(t => t))
export let filtered = (a, b) => sum(filter(x => x > a, [b, a, 1, 2, 3])) + length(Array.filter(t => t, [a > b, true]))
export let flat = (a, b) => sum(Array.flatMap(x => [x, x * a], [a, b, 3]))
export let edits = (a, b) => let xs = [a, b, 1, 2] in
  sum(Array.reverse(xs)) * 2 + sum(Array.append(a, xs)) - sum(Array.prepend(b, xs)) + sum(Array.concat(xs, [b]))
export let cuts = (a, b) => let xs = [1, 2, 3, 4, 5] in
  sum(Array.take(a, xs)) * 100 + sum(Array.drop(b, xs)) + sum(Array.tail(xs)) * 1000 + length(Array.tail([a]))
export let pats = (a, b) => firstOr(b, [a]) + firstOr(b, [a, b, 1]) + firstOr(b, []) + count([a, b])
export let records = (a, b) => sum(map(p => p.x * p.y, [{ x: a, y: b }, { y: 2, x: a }]))
export let shapes = (a, b) => sum(map(area, [Circle(a), Sq(b)])) + sum(map(x => floor(x), [a, b])) + abs(ceil(a))
export let nested = (a, b) => sum(map(sum, [[a, b], [], [1]])) + length(Array.flatMap(x => x, [[a], [b, a]]))`;

const ARRAY_NAMES = [
  "lits",
  "spreads",
  "mapped",
  "filtered",
  "flat",
  "edits",
  "cuts",
  "pats",
  "records",
  "shapes",
  "nested",
];

describe("arrays agree with the JS backend", () => {
  const wa = instantiate(bytesOf(arraySrc));
  const ja = compileAndEval(
    arraySrc.replaceAll("export let", "let"),
    `{ ${ARRAY_NAMES.join(", ")} }`,
  ) as Record<string, NumFn>;

  test("over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        for (const name of ARRAY_NAMES)
          expect(Object.is(wa[name]?.(a, b), ja[name]?.(a, b)), `${name}(${a}, ${b})`).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  test("over small integer counts", () => {
    for (let a = -7; a <= 7; a++)
      for (let b = -7; b <= 7; b++)
        expect(Object.is(wa.cuts?.(a, b), ja.cuts?.(a, b)), `cuts(${a}, ${b})`).toBe(true);
  });

  test("a local recursive function shadows the prelude helper of its name", () => {
    const code = `export let run = (n: number) =>
  let length = (xs: [number]) => switch xs { | [] => 0 | [_, ...rest] => 10 + length(rest) } in
    length([n, n])`;
    expect(instantiate(bytesOf(code)).run?.(5)).toBe(20);
  });
});

// Generic variants (ADR 0170): the module's own and the builtin Option and
// Result compile once per instance, including nested and recursive ones.
const genericVariantSrc = `type Box<a> = | Box(a) | Empty
type Tree<a> = | Leaf | Node(Tree<a>, a, Tree<a>)
type Pair<a, b> = | Pair(a, Option<b>)
let safeDiv = (a, b) => b == 0 ? None : Some(a / b)
let orZero = o => switch o { | Some(x) => x | None => 0 }
let unbox = (b, d) => switch b { | Box(x) => x | Empty => d }
let sumT = t => switch t { | Leaf => 0 | Node(l, x, r) => sumT(l) + x + sumT(r) }
let check = (a, b) => b < 0 ? Err(b > -10) : Ok(a)
let wrap = x => Some(x)
let get = (o, d) => switch o { | Some(x) => x | None => d }
export let options = (a, b) => orZero(safeDiv(a, b)) + get(wrap(a), 0) + (get(wrap(a > b), false) ? 1 : 0)
export let boxes = (a, b) => unbox(Box(a), 0) + unbox(Empty, b) + (unbox(Box(a > b), false) ? 1 : 0)
export let trees = (a, b) => sumT(Node(Node(Leaf, a, Leaf), b, Node(Leaf, a * b, Leaf)))
export let results = (a, b) => switch check(a, b) { | Ok(x) => x | Err(e) => e ? 1 : 2 }
export let nested = (a, b) => switch Some(Some(a)) { | Some(Some(x)) => x + b | Some(None) => 1 | None => 0 }
export let pairs = (a, b) => switch Pair({ x: a }, b > 0 ? Some(b) : None) { | Pair(r, Some(y)) => r.x + y | Pair(r, None) => r.x }
export let arrays = (a, b) => length([wrap({ x: a }), None]) + orZero(Array.head([a, b])) + orZero(Array.head([])) + get(Array.find(x => x > a, [b, a, 1]), -1)`;

const GENERIC_VARIANT_NAMES = ["options", "boxes", "trees", "results", "nested", "pairs", "arrays"];

describe("generic variants agree with the JS backend", () => {
  const wv = instantiate(bytesOf(genericVariantSrc));
  const jv = compileAndEval(
    genericVariantSrc.replaceAll("export let", "let"),
    `{ ${GENERIC_VARIANT_NAMES.join(", ")} }`,
  ) as Record<string, NumFn>;

  test("over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        for (const name of GENERIC_VARIANT_NAMES)
          expect(Object.is(wv[name]?.(a, b), jv[name]?.(a, b)), `${name}(${a}, ${b})`).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  test.each(["type Mine = Some(number)", "type Mine = None"])(
    "a user constructor shadows a builtin one: %p",
    (decl) => {
      const f = instantiate(
        bytesOf(`${decl}\nexport let f = (n: number) => let x = Array.head([n]) in n`),
      ).f;
      expect(f?.(3)).toBe(3);
    },
  );

  test.each([
    ["type T<a> = | L(a) | N(T<[a]>)", "generic variant 'T' that holds itself"],
    ["type T<a> = | L(a) | N(T<a -> a>)", "generic variant 'T' that holds itself"],
  ])("past a limit, %p is one diagnostic", (decl, message) => {
    const result = compileWasmSyncWith(
      `${decl}\nexport let f = (n: number) => switch L(n) { | L(x) => x | N(_) => 0 }`,
      opts,
    );
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error).toHaveLength(1);
      expect(result.error[0]?.message).toContain(message);
    }
  });
});

// Strings (ADR 0173): JS strings as externref through the JS String Builtins,
// literals as imported constants, and `Str` helpers from `strings.mochi`.
const stringSrc = `type Tok = | Word(string) | Num(number)
let sum = xs => reduce((acc, x) => acc + x, 0, xs)
let kw = s => switch s { | "let" => 1 | "in" => 2 | "" => 3 | _ => 0 }
let tokLen = t => switch t { | Word(w) => Str.length(w) | Num(_) => -1 }
let code = (i, s) => switch Str.codeAt(i, s) { | Some(c) => c | None => -1 }
export let lens = (a: string, b: string) => Str.length(a) * 1000 + Str.length(a ++ b)
export let eqs = (a: string, b: string) => (a == b ? 1 : 0) + (a != b ? 10 : 0) + (a ++ b == "\${a}\${b}" ? 100 : 0)
export let interp = (a: string, b: string) => "<\${a}|\${b}>\${""}héllo 🍡"
export let empty = (a: string) => "\${""}" ++ a ++ ""
export let codes = (i: number, s: string) => code(i, s)
export let cuts = (i: number, j: number, s: string) => Str.slice(i, j, s)
export let fromCode = (n: number) => Str.fromCode(n)
export let kws = (s: string) => kw(s)
export let values = (a: string, b: string) =>
  sum(map(Str.length, [a, b, a ++ b])) + tokLen(Word(a)) + tokLen(Num(1)) + { s: a, n: 1 }.n + Str.length({ s: b, n: 1 }.s)
export let closures = (a: string, b: string) => let f = x => x ++ a in Str.length(f(b)) + kw(f(""))`;

const STRING_NAMES = [
  "lens",
  "eqs",
  "interp",
  "empty",
  "codes",
  "cuts",
  "fromCode",
  "kws",
  "values",
  "closures",
];

type AnyFn = (...args: unknown[]) => unknown;

describe("strings agree with the JS backend", () => {
  const bytes = bytesOf(stringSrc);
  const withBuiltins = wasmModule(bytes);
  const plain = new WebAssembly.Module(bytes);
  const exportsOf = (mod: WebAssembly.Module, imports: WebAssembly.Imports) =>
    new WebAssembly.Instance(mod, imports).exports as Record<string, AnyFn>;
  // `{}` for the builtin instance: it must not fall back to the polyfill.
  const hosts = {
    builtins: exportsOf(withBuiltins, {}),
    polyfill: exportsOf(plain, wasmImports(plain)),
  };
  const js = compileAndEval(
    stringSrc.replaceAll("export let", "let"),
    `{ ${STRING_NAMES.join(", ")} }`,
  ) as Record<string, AnyFn>;
  const agree = (name: string, ...args: unknown[]): void => {
    const want = js[name]?.(...args);
    for (const [host, ex] of Object.entries(hosts))
      expect(Object.is(ex[name]?.(...args), want), `${host} ${name}(${JSON.stringify(args)})`).toBe(
        true,
      );
  };
  // Any code units, lone surrogates included; indices of any kind.
  const str = fc.string({ unit: "binary", maxLength: 12 });
  const index = fc.oneof(fc.integer({ min: -15, max: 15 }), fc.double());

  test("over any strings", () => {
    fc.assert(
      fc.property(str, str, (a, b) => {
        for (const name of ["lens", "eqs", "interp", "empty", "values", "closures"])
          agree(name, a, b);
        agree("eqs", a, a);
        agree("kws", a);
      }),
      { numRuns: 300 },
    );
  });

  test("Str.codeAt, Str.slice and Str.fromCode over any indices", () => {
    fc.assert(
      fc.property(index, index, str, (i, j, s) => {
        agree("codes", i, s);
        agree("cuts", i, j, s);
        agree("fromCode", i);
      }),
      { numRuns: 500 },
    );
  });

  test.each(["let", "in", "", "lets", "i"])("string patterns: %p", (s) => {
    agree("kws", s);
  });

  test.each([65601, -1, 2 ** 53, -(2 ** 32) + 65, Infinity, -Infinity, Number.NaN, -0, 0.9])(
    "Str.fromCode(%p)",
    (n) => {
      agree("fromCode", n);
    },
  );

  test("a module without strings imports nothing", () => {
    expect(WebAssembly.Module.imports(new WebAssembly.Module(bytesOf(src)))).toEqual([]);
  });

  test("a literal named __proto__ does not break the import dictionary", () => {
    const mod = new WebAssembly.Module(
      bytesOf('export let f = (n: number) => Str.length("__proto__") + Str.length("value") + n'),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
    expect(ex.f?.(1)).toBe(15);
  });

  test.each([
    ["\uD83D\uDE00", 2],
    ["\uDE00\uD83D\uDE00", -1],
  ] as const)("a literal with surrogates %#", (lit, want) => {
    const result = compileWasmSyncWith(
      `export let f = (n: number) => Str.length("${lit}") + n`,
      opts,
    );
    expect(result._tag).toBe(want < 0 ? "Err" : "Ok");
  });

  test("a literal with a lone surrogate is a diagnostic", () => {
    const result = compileWasmSyncWith(
      'export let f = (n: number) => Str.length("a\uD800") + n',
      opts,
    );
    expect(result._tag).toBe("Err");
    if (result._tag === "Err")
      expect(result.error[0]?.message).toBe(
        "wasm: unsupported string literal with a lone surrogate",
      );
  });
});

const strOpsSrc = `let n = o => switch o { | Some(x) => x | None => -1 }
let s = o => switch o { | Some(x) => x | None => "none" }
export let shows = (x: number, a: string) => show(x) ++ show(a) ++ show(x > 0) ++ show(Str.length(a) == 0)
export let cases = (a: string) => Str.toUpper(a) ++ "|" ++ Str.toLower(a) ++ "|" ++ Str.trim(a)
export let tests = (a: string, b: string) =>
  (Str.contains(a, b) ? 1 : 0) + (Str.startsWith(a, b) ? 10 : 0) + (Str.endsWith(a, b) ? 100 : 0)
export let splits = (sep: string, a: string) => let xs = Str.split(sep, a) in show(length(xs)) ++ ":" ++ Str.join("/", xs)
export let joins = (sep: string, a: string, b: string) => Str.join(sep, [a, b, a]) ++ Str.join(sep, []) ++ Str.concat(a, b)
export let replaces = (f: string, r: string, a: string) => Str.replace(f, r, a)
export let chars = (a: string) => let cs = Str.chars(a) in show(length(cs)) ++ ":" ++ Str.join("/", cs)
export let toNum = (a: string) => n(Str.toNumber(a))
export let gets = (i: number, a: string) => s(Str.get(i, a))`;

const STR_OPS_NAMES = [
  "shows",
  "cases",
  "tests",
  "splits",
  "joins",
  "replaces",
  "chars",
  "toNum",
  "gets",
];

describe("show and Str agree with the JS backend (ADR 0175)", () => {
  const bytes = bytesOf(strOpsSrc);
  const withBuiltins = wasmModule(bytes);
  const plain = new WebAssembly.Module(bytes);
  const exportsOf = (mod: WebAssembly.Module) =>
    new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const hosts = { builtins: exportsOf(withBuiltins), polyfill: exportsOf(plain) };
  const js = compileAndEval(
    strOpsSrc.replaceAll("export let", "let"),
    `{ ${STR_OPS_NAMES.join(", ")} }`,
  ) as Record<string, AnyFn>;
  const agree = (name: string, ...args: unknown[]): void => {
    const want = js[name]?.(...args);
    for (const [host, ex] of Object.entries(hosts))
      expect(Object.is(ex[name]?.(...args), want), `${host} ${name}(${JSON.stringify(args)})`).toBe(
        true,
      );
  };
  // Short strings over a small alphabet, so separators and prefixes match.
  const unit = fc.constantFrom("a", "b", " ", "É", "\uD83D", "\uDE00", "\u00DF", "1", ".");
  const str = fc.array(unit, { maxLength: 8 }).map((xs) => xs.join(""));
  const num = fc.oneof(fc.double(), fc.integer());

  test("over any strings", () => {
    fc.assert(
      fc.property(num, str, str, str, (x, a, b, c) => {
        agree("shows", x, a);
        agree("cases", a);
        agree("tests", a, b);
        agree("tests", a, a + b);
        agree("tests", b, a + b);
        agree("splits", a, b);
        agree("splits", a, b + a + c);
        agree("joins", a, b, c);
        agree("replaces", a, b, c);
        agree("replaces", a, b, c + a);
        agree("replaces", a, b, `${c}$&$$`);
        agree("chars", a);
        agree("toNum", a);
      }),
      { numRuns: 300 },
    );
  });

  // The JS backend's `Str.get` gives `Some(undefined)` at a non-integer index.
  test("Str.get over integer indices", () => {
    fc.assert(
      fc.property(fc.integer({ min: -10, max: 10 }), str, (i, a) => {
        agree("gets", i, a);
      }),
    );
  });

  test.each(["", " 12 ", "0x1f", "1e3", "-0", "Infinity", "abc", "1_0"])(
    "Str.toNumber(%p)",
    (a) => {
      agree("toNum", a);
    },
  );

  test.each([-0, Number.NaN, Infinity, 1e21, 1 / 3, -5])("show(%p)", (x) => {
    agree("shows", x, 'q"\\\n');
  });
});

// `Set` as an array of distinct elements, all of `Option` and `Array.get`
// (ADR 0176), from `arrays.mochi`.
const collSrc = `let n = o => Option.unwrapOr(-1, o)
let digits = xs => reduce((acc, x) => acc * 7 + x, 0, xs)
export let sets = (a: number, b: number) => let s = Set.fromArray([a, b, a, 0 / 0, b, -0]) in
  Set.size(s) * 1000 + (Set.has(a, s) ? 100 : 0) + (Set.has(0 / 0, s) ? 10 : 0) + (Set.has(0, s) ? 1 : 0)
export let setOps = (a: number, b: number) => let s = Set.fromArray([a, 1, 2]) in let t = Set.fromArray([b, 2, 3]) in
  digits(Set.toArray(Set.union(s, t))) + digits(Set.toArray(Set.intersect(s, t))) * 3
    + digits(Set.toArray(Set.diff(s, t))) * 5 + digits(Set.toArray(Set.add(b, Set.delete(a, s)))) * 11
export let strSets = (a: string, b: string) => let s = Set.fromArray(Str.chars(a)) in
  Str.join(",", Set.toArray(Set.add(b, Set.delete(b, s)))) ++ "|" ++ Str.join(",", Set.toArray(Set.add(b, s)))
    ++ (Set.has(b, s) ? "+" : "-")
export let zeros = (a: number, b: number) => let first = s => Option.unwrapOr(1, Array.head(Set.toArray(s))) in
  1 / first(Set.fromArray([a, b])) + 10 / first(Set.add(a, Set.delete(a, Set.fromArray([b]))))
export let flags = (a: number, b: number) => Set.size(Set.fromArray([a > b, b > a, a == b]))
export let options = (i: number, b: number) => let o = Array.get(i, [b, 2, 3]) in
  n(Option.map(x => x * 2, o)) + n(Option.flatMap(x => x > 2 ? Some(x) : None, o)) * 10
    + Option.mapOr(7, x => x + 1, o) * 100 + (Option.exists(x => x > i, o) ? 1000 : 0)
    + (Option.contains(b, o) ? 2000 : 0) + n(Option.orElse(Some(b), o)) * 3
    + (Option.isSome(o) ? 5 : 0) + (Option.isNone(o) ? 50 : 0) + n(Option.map(r => r.x, Some({ x: i })))
export let strOptions = (a: string, b: string) =>
  (Option.contains(a, Str.get(0, b)) ? "y" : "n") ++ Option.unwrapOr("none", Array.get(1, [a, b]))`;

const COLL_NAMES = ["sets", "setOps", "zeros", "strSets", "flags", "options", "strOptions"];

describe("Set, Option and Array.get agree with the JS backend (ADR 0176)", () => {
  const bytes = bytesOf(collSrc);
  const exportsOf = (mod: WebAssembly.Module) =>
    new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const hosts = {
    builtins: exportsOf(wasmModule(bytes)),
    polyfill: exportsOf(new WebAssembly.Module(bytes)),
  };
  const js = compileAndEval(
    collSrc.replaceAll("export let", "let"),
    `{ ${COLL_NAMES.join(", ")} }`,
  ) as Record<string, AnyFn>;
  const agree = (name: string, ...args: unknown[]): void => {
    const want = js[name]?.(...args);
    for (const [host, ex] of Object.entries(hosts))
      expect(Object.is(ex[name]?.(...args), want), `${host} ${name}(${JSON.stringify(args)})`).toBe(
        true,
      );
  };
  const small = fc.oneof(fc.double(), fc.integer({ min: -3, max: 4 }), fc.constantFrom(0, -0));
  const str = fc
    .array(fc.constantFrom("a", "b", "É", "\uD83D", "\uDE00"), { maxLength: 5 })
    .map((xs) => xs.join(""));

  test("over any numbers and strings", () => {
    fc.assert(
      fc.property(small, small, str, str, (a, b, s, t) => {
        agree("sets", a, b);
        agree("setOps", a, b);
        agree("zeros", a, b);
        agree("flags", a, b);
        agree("strSets", s, t);
        agree("strSets", s + t, t.slice(0, 1));
        agree("strOptions", s, t);
      }),
      { numRuns: 300 },
    );
  });

  test.each([
    [-0, -0],
    [-0, 0],
    [0, -0],
    [-0, 5],
  ])("a set stores -0 as 0: zeros(%p, %p)", (a, b) => {
    agree("zeros", a, b);
  });

  // The JS backend's `Array.get` gives `Some(undefined)` at a non-integer index.
  test("Option and Array.get over integer indices", () => {
    fc.assert(
      fc.property(fc.integer({ min: -2, max: 4 }), small, (i, b) => {
        agree("options", i, b);
      }),
    );
  });
});

// `Map` as the array of its entries in insertion order (ADR 0185), from
// `arrays.mochi`.
const mapSrc = `let digits = xs => reduce((acc, x) => acc * 7 + x, 0, xs)
let n = o => Option.unwrapOr(-1, o)
export let maps = (a: number, b: number) =>
  let m = Map.set(a, 30, Map.set(0 / 0, 5, Map.set(b, 20, Map.set(a, 10, #{})))) in
  Map.size(m) * 1000 + Map.getOr(-1, a, m) + n(Map.get(b, m)) * 3 + n(Map.get(0 / 0, m)) * 11
    + (Map.has(0, m) ? 100000 : 0) + digits(Map.values(m)) * 7 + Map.size(Map.delete(a, m)) * 13
export let order = (a: number, b: number) =>
  let m = Map.set(a, 1, Map.set(b, 2, Map.set(a, 3, #{}))) in
  digits(Map.values(m)) + digits(Map.values(Map.delete(b, m))) * 5
export let zero = (a: number, b: number) =>
  1 / Option.unwrapOr(1, Array.head(Map.keys(Map.set(b, 0, Map.set(a, 0, #{})))))
export let strMaps = (a: string, b: string) =>
  let m = Map.fromEntries([(a, 1), (b, 2), (a, 3)]) in
  Str.join(",", Map.keys(m)) ++ "|" ++ show(digits(Map.values(m))) ++ (Map.has(b, Map.delete(b, m)) ? "+" : "-")
    ++ show(Map.size(Map.delete("absent", m)))
export let nested = (a: string, b: string) =>
  let m = Map.set(a, Map.set(1, b, #{}), #{}) in
  Option.unwrapOr("none", Map.get(1, Map.getOr(#{}, b, m)))
export let flags = (a: number, b: number) => Map.size(Map.fromEntries([(a > b, 1), (b > a, 2), (a == b, 3)]))
export let fnVals = (a: string, b: string) =>
  let m = Map.set(b, (t: Map<(number, number), number>) => 7, #{}) in
  Map.getOr(t => 1, a, m)(#{})`;

const MAP_NAMES = ["maps", "order", "zero", "strMaps", "nested", "flags", "fnVals"];

describe("Map agrees with the JS backend (ADR 0185)", () => {
  const mod = wasmModule(bytesOf(mapSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    mapSrc.replaceAll("export let", "let"),
    `{ ${MAP_NAMES.join(", ")} }`,
  ) as Record<string, AnyFn>;
  const agree = (name: string, ...args: unknown[]): void => {
    expect(
      Object.is(ex[name]?.(...args), js[name]?.(...args)),
      `${name}(${JSON.stringify(args)})`,
    ).toBe(true);
  };
  const small = fc.oneof(fc.double(), fc.integer({ min: -3, max: 4 }), fc.constantFrom(0, -0));
  const str = fc.string({ maxLength: 2 });

  test("over any numbers and strings", () => {
    fc.assert(
      fc.property(small, small, str, str, (a, b, s, t) => {
        for (const name of ["maps", "order", "zero", "flags"]) agree(name, a, b);
        agree("strMaps", s, t);
        agree("nested", s, t);
        agree("nested", s, s);
        agree("fnVals", s, t);
        agree("fnVals", s, s);
      }),
      { numRuns: 300 },
    );
  });

  test.each([
    [-0, -0],
    [-0, 0],
    [0, -0],
    [Number.NaN, Number.NaN],
    [1, 1],
  ])("keys compare by SameValueZero: (%p, %p)", (a, b) => {
    for (const name of ["maps", "order", "zero"]) agree(name, a, b);
  });
});

// Top-level values are globals the start function sets in source order (ADR 0178).
const valueSrc = `type Shape = | Circle(number) | Sq(number)
let base = 40
let half = base / 2
let origin = { x: half, y: -0 }
let unit = Circle(1)
let cr = Str.fromCode(13)
let digits = Set.fromArray(Str.split("", "0123456789"))
let scaled = Array.map(n => n * half, [1, 2, 3])
let twice = f => x => f(f(x))
let addTwo = twice(n => n + 1)
let area = s => switch s { | Circle(r) => 3 * r * r | Sq(w) => w * w }
let areaOf = area(unit)
export let nums = (n: number) => base + n + origin.x + (1 / origin.y < 0 ? 1000 : 0) + addTwo(n)
  + reduce((a, x) => a + x, 0, scaled) + areaOf
export let strs = (s: string) => Set.has(s, digits) ? cr : s ++ cr`;

describe("top-level values agree with the JS backend (ADR 0178)", () => {
  const mod = wasmModule(bytesOf(valueSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(valueSrc.replaceAll("export let", "let"), "{ nums, strs }") as Record<
    string,
    AnyFn
  >;

  test("over any number and string", () => {
    fc.assert(
      fc.property(fc.double(), fc.string({ maxLength: 3 }), (n, s) => {
        expect(Object.is(ex.nums?.(n), js.nums?.(n)), `nums(${n})`).toBe(true);
        expect(ex.strs?.(s)).toBe(js.strs?.(s));
        expect(ex.strs?.("7")).toBe(js.strs?.("7"));
      }),
    );
  });

  test("values past one function's locals run in order from more init functions (ADR 0199)", () => {
    // 260 values of 100 `compare` calls take 52,000 locals; an engine
    // accepts 50,000 in one function. Each value reads the one before it.
    const row = Array.from({ length: 100 }, (_, i) => `compare(${i}, 1)`).join(", ");
    const vals = Array.from(
      { length: 260 },
      (_, i) => `let g${i} = [${i === 0 ? "0" : `Array.length(g${i - 1})`}, ${row}]`,
    ).join("\n");
    const src = `${vals}\nexport let main = (x: number) => Array.length(g259) + x`;
    const ex = new WebAssembly.Instance(new WebAssembly.Module(bytesOf(src))).exports as Record<
      string,
      AnyFn
    >;
    const jx = compileAndEval(src.replace("export let", "let"), "{ main }") as Record<
      string,
      AnyFn
    >;
    expect(ex.main?.(1)).toBe(jx.main?.(1));
  }, 60_000);

  test("a value that would push its init function past the locals limit starts a new one", () => {
    // g0 takes 200 locals, g1 49,806: each fits one function, both do not.
    const row = (n: number) => Array.from({ length: n }, (_, i) => `compare(${i}, 1)`).join(", ");
    const src = `let g0 = [0, ${row(100)}]
let g1 = [Array.length(g0), ${row(24_900)}]
export let main = (x: number) => Array.length(g1) + x`;
    const ex = new WebAssembly.Instance(new WebAssembly.Module(bytesOf(src))).exports as Record<
      string,
      AnyFn
    >;
    expect(ex.main?.(1)).toBe(24_902);
  }, 60_000);

  test("a loop that ends with () is an effect", () => {
    const src = `extern note : number -> () = "app:log" "note"
let times = (count, draw) => loop (i = 0) { i == count ? () : do { draw(i); recur(i + 1) } }
export let f = (n: number) => {
  times(n, i => note(i));
  loop (i = 0) { i < 2 ? do { note(10 + i); recur(i + 1) } : () };
  n
}`;
    const m = new WebAssembly.Module(bytesOf(src));
    const calls: number[] = [];
    const note = (n: number) => {
      calls.push(n);
    };
    const fx = new WebAssembly.Instance(m, { ...wasmImports(m), "app:log": { note } })
      .exports as Record<string, AnyFn>;
    expect(fx.f?.(2)).toBe(2);
    expect(calls).toEqual([0, 1, 10, 11]);
  });

  test("a generic value compiles once per type instance, in its place (ADR 0187)", () => {
    const src = `extern note : number -> number = "app:log" "note"
let a = note(1)
let none = None
let pair = { first: a, rest: [] }
let b = note(2) + Array.length(Array.append(1, pair.rest))
export let f = (n: number) => switch (n > 0 ? Some(n) : none) { | Some(x) => x + b | None => -1 }
export let g = (s: string) => switch (s == "" ? none : Some(s)) { | Some(x) => Str.length(x) | None => 0 }
export let h = (n: number) => Array.length(Array.append(n, pair.rest)) + Str.length(Str.join("", Array.append("ab", pair.rest)))`;
    const m = new WebAssembly.Module(bytesOf(src));
    const calls: number[] = [];
    const note = (n: number) => {
      calls.push(n);
      return n * 10;
    };
    const fx = new WebAssembly.Instance(m, { ...wasmImports(m), "app:log": { note } })
      .exports as Record<string, AnyFn>;
    const jx = compileAndEval(
      src
        .replace(/^extern.*\n/, "let note = (n: number) => n * 10\n")
        .replaceAll("export let", "let"),
      "{ f, g, h }",
    ) as Record<string, AnyFn>;
    expect(calls).toEqual([1, 2]);
    for (const n of [-1, 0, 3]) expect(fx.f?.(n)).toBe(jx.f?.(n));
    for (const t of ["", "abc"]) expect(fx.g?.(t)).toBe(jx.g?.(t));
    expect(fx.h?.(1)).toBe(jx.h?.(1));
  });

  test("a generic value that reaches an extern has one instance (ADR 0187)", () => {
    const src = `extern note : number -> number = "app:log" "note"
let mk = (n: number) => note(n)
let p = (mk(1), [])
export let f = (n: number) => let (_, xs) = p in Array.length(Array.append(n, xs))
export let g = (s: string) => let (_, xs) = p in Array.length(Array.append(s, xs))`;
    expect(JSON.stringify(compileWasmSyncWith(src, opts))).toContain(
      "generic value 'p' at a second type (it reaches an extern)",
    );
    expect(compileWasmSyncWith(src.replace(/\nexport let g.*/, ""), opts)._tag).toBe("Ok");
    // A value that holds a function calls what its initializer names.
    const viaAlias = src.replace("let p = (mk(1)", "let alias = mk\nlet p = (alias(1)");
    expect(JSON.stringify(compileWasmSyncWith(viaAlias, opts))).toContain(
      "generic value 'p' at a second type (it reaches an extern)",
    );
  });

  test("an unused generic value still runs its externs once (ADR 0187)", () => {
    const m = new WebAssembly.Module(
      bytesOf(`extern note : number -> number = "app:log" "note"
let p = { a: note(1), xs: [] }
export let f = (n: number) => n`),
    );
    const calls: number[] = [];
    const note = (n: number) => {
      calls.push(n);
      return n;
    };
    const fx = new WebAssembly.Instance(m, { ...wasmImports(m), "app:log": { note } })
      .exports as Record<string, AnyFn>;
    expect(calls).toEqual([1]);
    expect(fx.f?.(2)).toBe(2);
  });

  test("a value named like a nullary constructor shadows it", () => {
    const m = instantiate(
      bytesOf(`let None: Option<number> = Some(1)
export let f = (n: number) => switch None { | Some(x) => x | _ => n }`),
    );
    expect(m.f?.(9)).toBe(1);
  });

  test("values are set once, in source order, at instantiation", () => {
    const m = new WebAssembly.Module(
      bytesOf(`extern note : number -> number = "app:log" "note"
let a = note(1)
let b = note(2) + a
export let f = (n: number) => a + b + n`),
    );
    const calls: number[] = [];
    const note = (n: number) => {
      calls.push(n);
      return n * 10;
    };
    const fx = new WebAssembly.Instance(m, { ...wasmImports(m), "app:log": { note } })
      .exports as Record<string, AnyFn>;
    expect(calls).toEqual([1, 2]);
    expect(fx.f?.(1)).toBe(41);
    expect(fx.f?.(2)).toBe(42);
    expect(calls).toEqual([1, 2]);
  });
});

const eqSrc = `type Shape = | Circle(number) | Rect(number, number) | Dot
type Tree = | Leaf | Node(Tree, number, Tree)
let tree = (n: number) => n >= 1 && n <= 20 ? Node(tree(n - 1), n, Leaf) : Leaf
let pick = (n: number) => n < 0 ? Dot : n < 10 ? Circle(n) : Rect(n, n % 7)
export let shapes = (a: number, b: number) => pick(a) == pick(b)
export let trees = (a: number, b: number) => tree(a) == tree(b)
export let recs = (a: number, b: number, s: string) =>
  { x: a, s, o: Some(b) } == { x: b, s: "k", o: Some(a) }
export let arrs = (a: number, b: number) => [a, b, a] == [a, b, b]
export let nested = (a: number, b: number) => [[pick(a)], []] != [[pick(b)], []]
export let self = (a: number) => let r = { v: a } in r == r && { v: a } == { v: a }
export let member = (a: number, b: number) =>
  Array.find(p => p == { x: a }, [{ x: 0 }, { x: b }]) |> Option.isSome`;

describe("structural == agrees with the JS backend (ADR 0179)", () => {
  const mod = wasmModule(bytesOf(eqSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    eqSrc.replaceAll("export let", "let"),
    "{ shapes, trees, recs, arrs, nested, self, member }",
  ) as Record<string, AnyFn>;
  const agree = (name: string, ...args: unknown[]): void => {
    expect(ex[name]?.(...args), `${name}(${args})`).toBe(Number(js[name]?.(...args)));
  };
  const num = fc.oneof(fc.integer({ min: -3, max: 30 }), fc.double());

  test("over any numbers and strings", () => {
    fc.assert(
      fc.property(num, num, fc.constantFrom("k", "j", ""), (a, b, s) => {
        for (const name of ["shapes", "trees", "arrs", "nested", "member"]) {
          agree(name, a, b);
          agree(name, a, a);
        }
        agree("recs", a, b, s);
        agree("recs", a, a, s);
        agree("self", a);
      }),
    );
  });

  test("a value holding NaN equals itself only", () => {
    expect(ex.self?.(Number.NaN)).toBe(0);
    expect(ex.self?.(1)).toBe(1);
  });
});

const boundarySrc = `type Shape = | Circle(number) | Rect(w: number, h: number) | Dot
type P = { x: number, ok: bool, name: string, tags: [string] }
export let mk = (n: number) => n < 0 ? Dot : n < 10 ? Circle(n) : Rect(n, n / 2)
export let area = (s: Shape) => switch s { | Circle(r) => r * r | Rect(w, h) => w * h | Dot => 0 }
export let move = (p: P, d: number) => { ...p, x: p.x + d, ok: !p.ok, tags: p.tags ++ [p.name] }
export let head = (xs: [number]) => Array.head(xs)
export let res = (n: number) => n > 0 ? Ok([mk(n)]) : Err("neg")
export let plain = (n: number) => n + 1`;

describe("exports convert to and from the JS backend's values (ADR 0180)", () => {
  const mod = wasmModule(bytesOf(boundarySrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    boundarySrc.replaceAll("export let", "let"),
    "{ mk, area, move, head, res, plain }",
  ) as Record<string, AnyFn>;

  test("over any number, record and array", () => {
    fc.assert(
      fc.property(
        fc.double(),
        fc.boolean(),
        fc.string({ maxLength: 3 }),
        fc.array(fc.double(), { maxLength: 4 }),
        (n, ok, name, xs) => {
          expect(ex.mk?.(n)).toEqual(js.mk?.(n));
          expect(Object.is(ex.area?.(js.mk?.(n)), js.area?.(js.mk?.(n)))).toBe(true);
          const p = { x: n, ok, name, tags: [name] };
          expect(ex.move?.(p, 1)).toEqual(js.move?.(p, 1));
          expect(ex.head?.(xs)).toEqual(js.head?.(xs));
          expect(ex.res?.(n)).toEqual(js.res?.(n));
        },
      ),
    );
  });

  test("a required labeled group crosses as one record (ADR 0195)", () => {
    const m = wasmModule(bytesOf("export let f = (n: number, ~k: number) => n + k"));
    const f = (new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, AnyFn>).f;
    expect(f?.(1, { k: 2 })).toBe(3);
  });

  test("an optional field is absent on both sides (ADR 0323)", () => {
    const src = `type O = { a?: number, b: string, in?: { t?: bool } }
export let id = (o: O) => o
export let read = (o: O) => (o.a, o.b, o.in)
export let less = { b: "x" }
export let all = (n: number) => let xs : [O] = [less] in xs`;
    const m = wasmModule(bytesOf(src));
    const out = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, AnyFn>;
    for (const o of [
      { b: "x" },
      { a: 0, b: "" },
      { b: "y", in: {} },
      { a: Number.NaN, b: "z", in: { t: false } },
    ]) {
      const got = out.id?.(o) as object;
      expect(got).toStrictEqual(o);
      expect(Object.keys(got).sort()).toEqual(Object.keys(o).sort());
    }
    expect(out.id?.({ a: undefined, b: "x", in: null })).toStrictEqual({ b: "x" });
    expect(out.read?.({ b: "x" })).toEqual([{ _tag: "None" }, "x", { _tag: "None" }]);
    expect(out.all?.(1)).toStrictEqual([{ b: "x" }]);
    let reads = 0;
    const once = {
      b: "x",
      get a() {
        reads += 1;
        return reads;
      },
    };
    expect(out.id?.(once)).toStrictEqual({ a: 1, b: "x" });
  });

  test("a field named __proto__ is a key of the exported record", () => {
    const m = wasmModule(
      bytesOf(`type O = { __proto__?: number, b: number }
export let f : number -> O = b => { __proto__: 1, b }`),
    );
    const out = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, AnyFn>;
    expect(Object.entries(out.f?.(2) ?? {})).toEqual([
      ["__proto__", 1],
      ["b", 2],
    ]);
  });

  test("a module gets the converters only for a value that needs one (ADR 0323)", () => {
    const src = `type O = { a?: number, b: number }
let total = (xs: [O]) => Array.reduce((n: number, o: O) => n + o.b, 0, xs)
let some : O = { b: 1 }
let less = [{ b: 1 }]
export let f = (n: number) => total([some]) + Array.length(less) + n`;
    const names = (s: string) =>
      WebAssembly.Module.imports(wasmModule(bytesOf(s))).map((i) => i.name);
    expect(names(src)).not.toContain("objNew");
    expect(names(src.replace("[some]", "less"))).toContain("objNew");
  });

  test("a scalar export keeps its wasm signature", () => {
    expect(ex.plain?.(1)).toBe(2);
  });

  test("a value with an unknown tag traps", () => {
    expect(() => ex.area?.({ _tag: "Hex" })).toThrow();
  });

  test("the lexer graph lexes the compiler's sources as the JS lexer does", async () => {
    const built = buildWasmWith(
      repoPath(import.meta.url, "packages/compiler/src/lexer/lexer.mochi"),
      opts,
    );
    if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
    const lmod = wasmModule(built.value);
    const lx = new WebAssembly.Instance(lmod, wasmImports(lmod)).exports as Record<string, AnyFn>;
    const { lex } = (await import(
      repoPath(import.meta.url, "bootstrap/seed/packages/compiler/src/lexer/lexer.ts")
    )) as { lex: AnyFn };
    for (const f of [
      "packages/compiler/src/lexer/lexer.mochi",
      "packages/compiler/src/wasm/emit.mochi",
    ]) {
      const code = readFileSync(repoPath(import.meta.url, f), "utf8");
      expect(lx.lex?.(code)).toEqual(lex(code));
    }
    for (const code of ['"a${1 +', "@@", "'x", ""]) expect(lx.lex?.(code)).toEqual(lex(code));
  });
});

const tupleSrc = `let swap = (p: (number, number)) => switch p { | (a, b) => (b, a) }
export let sumPair = (a: number, b: number) => switch swap((a, b)) { | (x, y) => x * 2 + y }
export let nested = (a: number, b: number) => switch ((a, b > 0), "s") { | ((x, t), s) => t ? x + Str.length(s) : 0 - x }
export let tupEq = (a: number, b: number) => (a, b) == (b, a)
export let inVariant = (a: number, b: number) => switch Some((a, b)) { | Some((x, y)) => x - y | None => 0 }
export let big = (a: number, b: number) => switch (a, 1, 2, 3, 4, 5, 6, 7, 8, 9, b, 11) { | (x, _, _, _, _, _, _, _, _, _, k, l) => x * k + l }
export let mkPair = (n: number) => (n, "k")
export let unPair = (p: (number, string)) => switch p { | (n, s) => n + Str.length(s) }
export let pairs = (n: number) => [(n, true), (n + 1, false)]
export let lamIn = (a: number, b: number) => switch ([a] |> map(f => f * b), (x => x + a)(b)) { | (xs, y) => Array.length(xs) + y }`;

describe("tuples agree with the JS backend (ADR 0182)", () => {
  const mod = wasmModule(bytesOf(tupleSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    tupleSrc.replaceAll("export let", "let"),
    "{ sumPair, nested, tupEq, inVariant, big, mkPair, unPair, pairs, lamIn }",
  ) as Record<string, AnyFn>;

  test("literals, patterns and == over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        for (const name of ["sumPair", "nested", "inVariant", "big", "lamIn"]) {
          expect(Object.is(ex[name]?.(a, b), js[name]?.(a, b)), `${name}(${a}, ${b})`).toBe(true);
        }
        expect(ex.tupEq?.(a, b)).toBe(Number(js.tupEq?.(a, b)));
      }),
    );
  });

  test("an export converts a tuple to and from a JS array", () => {
    fc.assert(
      fc.property(fc.double(), fc.string({ maxLength: 3 }), (n, s) => {
        expect(ex.mkPair?.(n)).toEqual(js.mkPair?.(n));
        expect(Object.is(ex.unPair?.([n, s]), js.unPair?.([n, s]))).toBe(true);
        expect(ex.pairs?.(n)).toEqual(js.pairs?.(n));
      }),
    );
  });
});

const paramPatSrc = `let swap = ((a, b)) => (b, a)
let addP = ({ x, y }) => x + y
export let letTuple = (a: number, b: number) => let (x, y) = (a, b) in x * 2 + y
export let viaRecord = (a: number, b: number) => addP({ x: a, y: b })
export let viaTuple = (a: number, b: number) => switch swap((a, b)) { | (x, y) => x - y }
export let mixed = (a: number, b: number) => (((p, q), { x }) => p * q + x)((a, b), { x: 1 })
export let mapped = (a: number, b: number) => [(a, 1), (2, b)] |> map(((x, y)) => x * y) |> Array.reduce((s, v) => s + v, 0)
export let captures = (a: number, b: number) => let f = ((x, y)) => x * a + y in f((b, 3))
type P = { x: number, y: number }
export let letRecord = (a: number, b: number) => let at = { x: a, y: b } in let { x, y } = at in x * 2 - y
export let typed = (a: number, b: number) => let f = ({ y }: P, (s, _): (number, number)) => y - s in f({ x: a, y: b }, (a, 1))
export let bound = (a: number, b: number) => (let? { x, y } : P = Some({ x: a, y: b }) in Some(x / y)) |> Option.unwrapOr(0)`;

describe("parameter patterns agree with the JS backend (ADR 0183)", () => {
  const ex = instantiate(bytesOf(paramPatSrc));
  const js = compileAndEval(
    paramPatSrc.replaceAll("export let", "let"),
    "{ letTuple, viaRecord, viaTuple, mixed, mapped, captures, letRecord, typed, bound }",
  ) as Record<string, NumFn>;

  test("tuple and record parameters over any doubles", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        for (const name of Object.keys(js)) {
          expect(Object.is(ex[name]?.(a, b), js[name]?.(a, b)), `${name}(${a}, ${b})`).toBe(true);
        }
      }),
    );
  });

  test("a parameter pattern's names shadow a module's top-level names", () => {
    const g = graphExports(
      {
        "dep.mochi": "let x = 100\nexport let pick = (n: number) => (({ x }) => x)({ x: n }) + x",
        "main.mochi": `import { pick } from "./dep.mochi"\nexport let f = (n: number) => pick(n)`,
      },
      "main.mochi",
    );
    expect(g.f?.(5)).toBe(105);
  });

  test("a labeled default reads the enclosing scope, not an earlier label", () => {
    const ex = instantiate(
      bytesOf(`let a = 10
let pick = (~a: number, ~b: number = a) => a * 100 + b
export let f = (n: number) => pick(~a=n)`),
    );
    expect(ex.f?.(1)).toBe(110);
  });

  test("a set literal in a labeled default builds its set", () => {
    const ex = instantiate(
      bytesOf(`let pick = (~xs: Set<number> = #{1}) => Set.size(xs)
export let f = (n: number) => pick() + n`),
    );
    expect(ex.f?.(2)).toBe(3);
  });
});

const letBindSrc = `let len = (s: string) => s == "" ? Err("empty") : Ok(Str.length(s))
let half = (n: number) => n > 2 ? Ok(n / 2) : Err(n)
export let both = (a: string, b: string) => let? x = len(a) in let? y = len(b) in Ok(x * 10 + y)
export let pair = (a: string) => let? (n, k) = Result.map(n => (n, n * 2), len(a)) in Result.mapErr(e => e > 1 ? "big" : "small", half(n + k))
export let rec = (a: string) => let? { v } = Result.map(v => { v }, len(a)) in Ok(v + 1)
export let opt = (a: number) => let? x = (a > 0 ? Some(a) : None) in let? y = (x > 5 ? Some(x) : None) in Some(x + y)
export let chain = (a: string) => Result.flatMap(n => n > 1 ? Ok(n * 3) : Err("one"), len(a))
export let flags = (a: string) => (Result.isOk(len(a)) ? 1 : 0) + (Result.isErr(len(a)) ? 10 : 0) + Result.unwrapOr(100, len(a))
export let piped = (a: string) => let? x = len(a) in len(Str.toUpper(a)) |> Result.map(y => x + y)`;

describe("let? and Result agree with the JS backend (ADR 0184)", () => {
  const mod = wasmModule(bytesOf(letBindSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    letBindSrc.replaceAll("export let", "let"),
    "{ both, pair, rec, opt, chain, flags, piped }",
  ) as Record<string, AnyFn>;

  test("over any strings and numbers", () => {
    const str = fc.string({ maxLength: 4 });
    fc.assert(
      fc.property(str, str, fc.double(), (a, b, n) => {
        expect(ex.both?.(a, b)).toEqual(js.both?.(a, b));
        for (const name of ["pair", "rec", "chain", "flags", "piped"]) {
          expect(ex[name]?.(a), `${name}(${JSON.stringify(a)})`).toEqual(js[name]?.(a));
        }
        expect(ex.opt?.(n)).toEqual(js.opt?.(n));
      }),
    );
  });
  test("a let? links its references to another module", () => {
    const built = buildGraph(
      {
        "dep.mochi": `export let len = (s: string) => s == "" ? Err(0) : Ok(Str.length(s))
let k = 7
export let addK = (s: string) => let? n = len(s) in Ok(n + k)`,
        "main.mochi": `import { len, addK } from "./dep.mochi"
let k = 1000
export let f = (s: string) => Result.unwrapOr(-1, (let? a = addK(s) in let? b = len(s) in Ok(a * b + k)))`,
      },
      "main.mochi",
    );
    if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
    const gm = wasmModule(built.value);
    const g = new WebAssembly.Instance(gm, wasmImports(gm)).exports as Record<string, AnyFn>;
    expect(g.f?.("abc")).toBe((3 + 7) * 3 + 1000);
    expect(g.f?.("")).toBe(-1);
  });
});

const unitSrc = `let orElse = (o: Option<number>, f: () -> number) => switch o { | Some(v) => v | None => f() }
let lazyAdd = (a: number) => () => a + 1
let unitOk = (n: number) => n > 0 ? Ok(()) : Err(n)
let inc = (n: number) => n + 1
type Box = Wrap(value: unit)
export let piped = (n: number) => n -> inc() + switch Wrap(()) { | Wrap(u) => u == () ? 1 : 0 }
export let recs = (n: number) => let r = { s: (), b: n > 0, n } in r.s == () && r.b ? r.n : 0
export let thunks = (n: number) => orElse(n > 0 ? Some(n) : None, () => n * 2) + lazyAdd(n)()
export let units = (n: number) => switch unitOk(n) { | Ok(u) => u == () ? 1 : 2 | Err(e) => e }
export let main = () => 42`;

describe("unit and nullary functions agree with the JS backend (ADR 0186)", () => {
  const mod = wasmModule(bytesOf(unitSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    unitSrc.replaceAll("export let", "let"),
    "{ recs, thunks, units, piped, main }",
  ) as Record<string, AnyFn>;

  test("over any numbers", () => {
    fc.assert(
      fc.property(fc.double(), (n) => {
        expect(ex.thunks?.(n)).toEqual(js.thunks?.(n));
        expect(ex.units?.(n)).toEqual(js.units?.(n));
        expect(ex.recs?.(n)).toEqual(js.recs?.(n));
        expect(ex.piped?.(n)).toEqual(js.piped?.(n));
      }),
    );
    expect(ex.main?.()).toBe(42);
  });
  test.each([
    ["()", ""],
    ["(None, ())", ""],
    ["Wrap(())", "type Box = Wrap(value: unit)\n"],
    ["Top(Cons(Nil, ()))", "type L = | Nil | Cons(L, unit)\ntype Top = Top(L)\n"],
    ["Pair(n, ())", "type Pair<a> = Pair(a, unit)\n"],
    ["Box(())", "type Box<a> = | Box(value: unit) | Full(value: a)\n"],
  ])("%s crosses to JS as undefined (ADR 0238)", (value, types) => {
    const m = wasmModule(bytesOf(`${types}export let f = (n: number) => ${value}`));
    const wasm = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, AnyFn>;
    const js = compileAndEval(`${types}let f = (n: number) => ${value}`, "f") as AnyFn;
    expect(wasm.f?.(1)).toStrictEqual(js(1));
  });
});

const openSrc = `let id = x => x
let konst = (a, b) => a
let eofTok = { kind: 0, doc: None }
let kindOf = (n: number) => n > 0 ? n : eofTok.kind
let lenOr = (xs, d: number) => Array.length(xs) == 0 ? d : Array.length(xs)
let firstOr = (d: number, r) => switch r { | Ok(v) => v | Err(_) => d }
export let opens = (n: number) => kindOf(n) + lenOr([], 7) + ([] == [] ? 1 : 0) + firstOr(5, Ok(n))
export let rows = (n: number) => let r = { a: n } in r.a + Array.length(Array.filter(x => x.a > n, []))
export let unfixed = (n: number) => konst(n, id) + switch None { | Some(_) => 1 | None => n }`;

describe("type variables no use fixes default to unit (ADR 0188)", () => {
  const mod = wasmModule(bytesOf(openSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    openSrc.replaceAll("export let", "let"),
    "{ opens, rows, unfixed }",
  ) as Record<string, AnyFn>;

  test("over any numbers", () => {
    fc.assert(
      fc.property(fc.double(), (n) => {
        expect(Object.is(ex.opens?.(n), js.opens?.(n)), `opens(${n})`).toBe(true);
        expect(Object.is(ex.rows?.(n), js.rows?.(n)), `rows(${n})`).toBe(true);
        expect(Object.is(ex.unfixed?.(n), js.unfixed?.(n)), `unfixed(${n})`).toBe(true);
      }),
    );
  });
  test("a generic local lambda that captures nothing compiles per type (ADR 0210)", () => {
    const src = `export let g = (n: number) =>
  let id = x => x in
  let len = xs => switch xs { | [] => 0 | [_, ...r] => 1 + len(r) } in
  id(n) + Str.length(id("ab")) + len([n]) + len(["a", "b"]) + Array.length(Array.map(id, [true]))`;
    const mod = wasmModule(bytesOf(src));
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
    const js = compileAndEval(src.replace("export let", "let"), "{ g }") as Record<string, AnyFn>;
    for (const n of [1, -0, 2.5]) expect(ex.g?.(n)).toBe(js.g?.(n));
  });
});

// An export generic only in its result compiles with those variables at unit
// (ADR 0188 item 6). No value of them reaches JS.
const resultOnlySrc = `let r = Ok(20)
export let wrap = (n: number) => n > 0 ? Ok(n) : Ok(-n)
export let empty = (n: number) => n > 0 ? [] : []
export let pick = (n: number) => n > 0 ? (n, None) : (0, None)
export let failed = () => Err("x")
export let read = () => r`;

describe("an export generic only in its result defaults to unit (ADR 0188)", () => {
  const mod = wasmModule(bytesOf(resultOnlySrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    resultOnlySrc.replaceAll("export let", "let"),
    "{ wrap, empty, pick, failed, read }",
  ) as Record<string, AnyFn>;

  test("over any number", () => {
    fc.assert(
      fc.property(fc.double(), (n) => {
        expect(ex.wrap?.(n)).toEqual(js.wrap?.(n));
        expect(ex.empty?.(n)).toEqual(js.empty?.(n));
        expect(ex.pick?.(n)).toEqual(js.pick?.(n));
      }),
    );
    expect(ex.failed?.()).toEqual(js.failed?.());
    expect(ex.read?.()).toEqual(js.read?.());
  });
  test.each([["export let wrap = x => [x]", "unsupported type of 'wrap'"]])(
    "other generic exports stay diagnostics: %s",
    (src, text) => {
      expect(JSON.stringify(compileWasmSyncWith(src, opts))).toContain(text);
    },
  );
});

const collOrderSrc = `@tag("kind") type K = | Num(value: number, z: string) | Word(value: number) | Nil
let k = (n: number) => n % 3 == 0 ? Nil : n % 3 == 1 ? Num(floor(n / 6), show(n % 2)) : Word(floor(n / 6))
let pairs = (xs: [number]) => xs |> map(x => (show(x % 7), x))
let less = (xs: [number], s) => xs |> Array.reduce((acc, x) => x % 2 == 0 ? Set.delete(x, acc) : acc, s)
export let sets = (a: [number], b: [number]) => compare(Set.fromArray(a), Set.fromArray(b))
export let removed = (a: [number], b: [number]) => compare(less(a, Set.fromArray(a)), less(b, Set.fromArray(b)))
export let maps = (a: [number], b: [number]) => compare(Map.fromEntries(pairs(a)), Map.fromEntries(pairs(b)))
export let nested = (a: [number], b: [number]) => compare([Set.fromArray([a]), Set.empty], [Set.fromArray([b])])
export let tags = (a: number, b: number) => compare(k(a), k(b))
export let shown = (a: [number], b: [number]) => show((less(a, Set.fromArray(a)), Map.fromEntries(pairs(b)), Set.fromArray(b |> map(k))))`;

const recShowSrc = `type P = { b: number, a: string, c: bool }
let p = (n: number, s: string) => n % 2 == 0 ? { b: n, a: s, c: true } : { c: false, a: s, b: n }
let q = (n: number, s: string) => { ...p(n, s), a: show(n) }
let of = (x, y) => show({ y, x })
export let shown = (n: number, s: string) => show([p(n, s), q(n + 1, s)])
export let generic = (n: number, s: string) => of(n, s) ++ of(p(n, s), Some({ z: s, k: n }))
export let member = (n: number, s: string) => show(#{p(n, s), { a: s, b: n, c: n % 2 == 0 }})
export let boundary = (r: P) => show({ ...r, b: 0 })`;

describe("show of a record prints its build order as the JS backend does (ADR 0239)", () => {
  const mod = wasmModule(bytesOf(recShowSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    recShowSrc.replaceAll("export let", "let"),
    "{ shown, generic, member, boundary }",
  ) as Record<string, AnyFn>;

  test("over any fields", () => {
    fc.assert(
      fc.property(fc.integer(), fc.string({ maxLength: 3 }), (n, s) => {
        for (const f of ["shown", "generic", "member"])
          expect([f, ex[f]?.(n, s)]).toEqual([f, js[f]?.(n, s)]);
        for (const r of [
          { a: s, b: n, c: true },
          { c: false, b: n, a: s },
        ])
          expect(ex.boundary?.(r)).toBe(js.boundary?.(r));
      }),
    );
  });
});

describe("compare and show of Set, Map and own tags agree with the JS backend (ADR 0238)", () => {
  const mod = wasmModule(bytesOf(collOrderSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    collOrderSrc.replaceAll("export let", "let"),
    "{ sets, removed, maps, nested, tags, shown }",
  ) as Record<string, AnyFn>;
  const small = fc.array(fc.integer({ min: 0, max: 9 }), { maxLength: 6 });

  test("over any members", () => {
    fc.assert(
      fc.property(small, small, (a, b) => {
        for (const f of ["sets", "removed", "maps", "nested", "shown"])
          expect([f, ex[f]?.(a, b)]).toEqual([f, js[f]?.(a, b)]);
      }),
      { numRuns: 300 },
    );
    for (let a = 0; a < 18; a++)
      for (let b = 0; b < 18; b++) expect(ex.tags?.(a, b)).toBe(js.tags?.(a, b));
  });
});

const orderSrc = `let nums = (a: number, b: number, c: number) => [a, b, c, a, -b, 0, -0]
let strs = (s: string, t: string) => [s, t, "", s ++ t, "b", "a", t]
export let lt = (s: string, t: string) => compare(s, t)
export let cmp = (a: number, b: number) => compare(a, b) * 10 + compare(b, a)
export let sorted = (a: number, b: number, c: number) => Array.reduce((acc, x) => acc * 3 + x, 0, Array.sort(nums(a, b, c)))
export let sortedStr = (s: string, t: string) => Str.join(",", Array.sort(strs(s, t)))
export let byLen = (s: string, t: string) => Str.join(",", Array.sortBy(x => Str.length(x), strs(s, t)))
export let byStr = (s: string, t: string) => Array.reduce((acc, p) => acc * 10 + p.i, 0, Array.sortBy(p => p.k, [{ k: s, i: 1 }, { k: t, i: 2 }, { k: s, i: 3 }, { k: "", i: 4 }]))
export let byKey = (a: number, b: number) => Array.reduce((acc, p) => acc * 10 + p.i, 0, Array.sortBy(p => p.k, [{ k: a, i: 1 }, { k: b, i: 2 }, { k: a, i: 3 }, { k: 0, i: 4 }]))
export let has = (a: number, s: string) => (Array.contains(a, nums(1, 2, 3)) ? 1 : 0) + (Array.contains(s, ["x", "", "yz"]) ? 10 : 0)`;

describe("compare, Array.sort, sortBy and contains agree with the JS backend (ADR 0189)", () => {
  const mod = wasmModule(bytesOf(orderSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    orderSrc.replaceAll("export let", "let"),
    "{ lt, cmp, sorted, sortedStr, byLen, byStr, byKey, has }",
  ) as Record<string, AnyFn>;
  // An order between NaN and another number is not specified, as in JS.
  const num = fc.oneof(
    fc.double({ noNaN: true }),
    fc.integer({ min: -3, max: 3 }),
    fc.constantFrom(0, -0),
  );
  const str = fc.string({ maxLength: 3 });

  test("over any numbers and strings", () => {
    fc.assert(
      fc.property(num, num, num, str, str, (a, b, c, s, t) => {
        expect(ex.lt?.(s, t)).toBe(js.lt?.(s, t));
        expect(ex.cmp?.(a, b)).toBe(js.cmp?.(a, b));
        expect(
          Object.is(ex.sorted?.(a, b, c), js.sorted?.(a, b, c)),
          `sorted(${a}, ${b}, ${c})`,
        ).toBe(true);
        expect(ex.sortedStr?.(s, t)).toBe(js.sortedStr?.(s, t));
        expect(ex.byLen?.(s, t)).toBe(js.byLen?.(s, t));
        expect(ex.byKey?.(a, b)).toBe(js.byKey?.(a, b));
        expect(ex.byStr?.(s, t)).toBe(js.byStr?.(s, t));
        expect(ex.has?.(a, s)).toBe(js.has?.(a, s));
      }),
      { numRuns: 300 },
    );
  });
  test("surrogate pairs order by code units", () => {
    expect(ex.lt?.("\u{1F600}", "\uFFFF")).toBe(js.lt?.("\u{1F600}", "\uFFFF"));
  });
});

// `Array.dedupe` and `dedupeBy` keep the first representative by `==`, as the
// JS runtime does (ADR 0189 item 4).
const dedupeSrc = `type Tag = | Num(number) | Word(string) | Pair(number, number)
let nums = (a: number, b: number, c: number) => [a, b, c, a, -b, 0, -0, c]
export let plain = (a: number, b: number, c: number) => Array.dedupe(nums(a, b, c))
export let strs = (s: string, t: string) => Array.dedupe([s, t, "", s ++ t, t, s])
export let byRec = (a: number, b: number, c: number) => Array.dedupeBy(x => { k: x, odd: x % 2 == 1 }, nums(a, b, c))
export let byTuple = (a: number, b: number) => Array.dedupeBy(p => (p.x, p.y), [{ x: a, y: b, i: 1 }, { x: b, y: a, i: 2 }, { x: a, y: b, i: 3 }, { x: a, y: a, i: 4 }])
export let tags = (a: number, b: number, s: string) => Array.dedupe([Num(a), Word(s), Pair(a, b), Num(b), Word(s), Pair(a, b), Num(a)])
export let byArr = (a: number, b: number) => Array.dedupeBy(x => [x, a], [b, a, b, 0])
export let byStr = (s: string, t: string) => Array.dedupeBy(x => Str.length(x), [s, t, s ++ t, "", t])`;

describe("Array.dedupe and dedupeBy agree with the JS backend (ADR 0189)", () => {
  const mod = wasmModule(bytesOf(dedupeSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    dedupeSrc.replaceAll("export let", "let"),
    "{ plain, strs, byRec, byTuple, tags, byArr, byStr }",
  ) as Record<string, AnyFn>;
  const num = fc.oneof(fc.double(), fc.integer({ min: -2, max: 2 }), fc.constantFrom(0, -0, NaN));
  const str = fc.string({ maxLength: 2 });
  const same = (a: unknown, b: unknown) => Bun.deepEquals(a, b, true);

  test("over any numbers, NaN and -0 included, and strings", () => {
    fc.assert(
      fc.property(num, num, num, str, str, (a, b, c, s, t) => {
        expect(same(ex.plain?.(a, b, c), js.plain?.(a, b, c)), `plain(${a}, ${b}, ${c})`).toBe(
          true,
        );
        expect(ex.strs?.(s, t)).toEqual(js.strs?.(s, t));
        expect(same(ex.byRec?.(a, b, c), js.byRec?.(a, b, c)), `byRec(${a}, ${b}, ${c})`).toBe(
          true,
        );
        expect(same(ex.byTuple?.(a, b), js.byTuple?.(a, b)), `byTuple(${a}, ${b})`).toBe(true);
        expect(same(ex.tags?.(a, b, s), js.tags?.(a, b, s)), `tags(${a}, ${b})`).toBe(true);
        expect(same(ex.byArr?.(a, b), js.byArr?.(a, b)), `byArr(${a}, ${b})`).toBe(true);
        expect(ex.byStr?.(s, t)).toEqual(js.byStr?.(s, t));
      }),
      { numRuns: 300 },
    );
  });
  test("a key that holds a function stays a diagnostic", () => {
    expect(
      JSON.stringify(
        compileWasmSyncWith(
          "export let f = (n: number) => Array.length(Array.dedupeBy(x => (y: number) => x, [n]))",
          opts,
        ),
      ),
    ).toContain("unsupported call to 'Array.dedupeBy'");
  });
});

// Structural `compare`, `Array.sort` and `sortBy` order as the JS `_compare`
// does (ADR 0193): records by label, tuples by position, variants by JS tag
// and then payload, arrays element by element and then by length.
const structOrderSrc = `type T = | Zed(number) | Alpha(string, number) | Mid(b: number, a: string) | Nil
type R = { z: number, b: string, a: bool }
let ts = (x: number, y: number, s: string) => [Zed(x), Alpha(s, y), Mid(y, s), Nil, Zed(y), Alpha(s, x), Mid(x, ""), Alpha("", x)]
let rs = (x: number, y: number, s: string) => [{ z: x, b: s, a: true }, { z: y, b: "", a: false }, { z: x, b: s, a: false }, { z: y, b: s, a: true }]
let code = (xs, f) => Array.reduce((acc, x) => acc * 9 + f(x), 0, xs)
export let cmpT = (x: number, y: number, s: string) => Array.flatMap(a => Array.map(b => compare(a, b), ts(x, y, s)), ts(x, y, s))
export let cmpR = (x: number, y: number, s: string) => Array.flatMap(a => Array.map(b => compare(a, b), rs(x, y, s)), rs(x, y, s))
export let sortT = (x: number, y: number, s: string) => Array.sort(ts(x, y, s))
export let sortR = (x: number, y: number, s: string) => Array.sort(rs(x, y, s))
export let tuples = (x: number, y: number) => Array.sort([(x, y), (y, x), (x, x), (y, 0), (0, y)])
export let wide = (x: number, y: number) => compare((0, 0, 0, 0, 0, 0, 0, 0, 0, 0, x, 0), (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, y, 0)) * 10 + compare((0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, x), (0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, y))
export let arrays = (x: number, y: number) => Array.sort([[x, y], [y], [], [x], [y, x, x], [x, y]])
export let options = (x: number, y: number) => Array.sort([Some(x), None, Some(y), Ok(x) == Ok(y) ? None : Some(0)])
export let results = (x: number, s: string) => Array.sort([Ok(x), Err(s), Ok(0), Err("")])
export let byKey = (x: number, y: number, s: string) => Array.sortBy(r => (r.b, r.z), rs(x, y, s))
export let bools = (x: number, y: number) => [compare(x > y, y > x), compare(true, false), compare(false, false)]
export let nested = (x: number, y: number) => Array.sort([{ item: { v: [x] } }, { item: { v: [y, x] } }, { item: { v: [] } }])`;

describe("structural compare, Array.sort and sortBy agree with the JS backend (ADR 0193)", () => {
  const mod = wasmModule(bytesOf(structOrderSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const names = [
    "cmpT",
    "cmpR",
    "sortT",
    "sortR",
    "tuples",
    "wide",
    "arrays",
    "options",
    "results",
    "byKey",
    "bools",
    "nested",
  ] as const;
  const js = compileAndEval(
    structOrderSrc.replaceAll("export let", "let"),
    `{ ${names.join(", ")} }`,
  ) as Record<string, AnyFn>;
  // An order between NaN and another number is not specified, as in JS.
  const num = fc.oneof(
    fc.double({ noNaN: true }),
    fc.integer({ min: -2, max: 2 }),
    fc.constantFrom(0, -0),
  );
  const str = fc.string({ maxLength: 2 });
  const same = (a: unknown, b: unknown) => Bun.deepEquals(a, b, true);

  test("over any numbers and strings", () => {
    fc.assert(
      fc.property(num, num, str, (x, y, s) => {
        for (const n of names) {
          const args = n === "results" ? [x, s] : [x, y, s];
          expect(same(ex[n]?.(...args), js[n]?.(...args)), `${n}(${x}, ${y}, ${s})`).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });
  test("NaN compares as 0 inside a record", () => {
    const src = "export let f = (x: number) => compare({ a: x, b: 1 }, { a: 0 / 0, b: 2 })";
    const m = wasmModule(bytesOf(src));
    const e = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, AnyFn>;
    const j = compileAndEval(src.replace("export let", "let"), "f") as AnyFn;
    for (const x of [0, Number.NaN, 5]) expect(e.f?.(x)).toBe(j(x));
  });
  test.each([
    // A string `_tag` orders first, as `_compareRecords` reads it.
    'export let f = (x: number, y: number, s: string) => compare({ _0: x, _tag: s }, { _0: y, _tag: "a" })',
    // `B`'s string payload needs the string imports though no node is a string.
    "type Choice = | A | B(string) | C\nexport let f = (x: number, y: number) => compare(x > y ? A : C, C)",
    // The piped record keeps its type on the placeholder.
    "export let f = (x: number, y: number, s: string) => { x } |> compare(_, { x: y })",
  ])("agrees: %s", (src) => {
    const m = wasmModule(bytesOf(src));
    const e = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, AnyFn>;
    const j = compileAndEval(src.replace("export let", "let"), "f") as AnyFn;
    fc.assert(
      fc.property(num, num, str, (x, y, s) => {
        expect(e.f?.(x, y, s)).toBe(j(x, y, s));
      }),
    );
  });
  test("a failed scrutinee adds no compare diagnostic", () => {
    const src =
      "export let f = (n: number) => switch Option.unwrapOr(n, Map.get(() => n, Map.empty)) { | x => compare(x, 0) }";
    const out = JSON.stringify(compileWasmSyncWith(src, opts));
    expect(out).toContain("call to 'Map.get'");
    expect(out).not.toContain("call to 'compare'");
  });
  test.each([
    [
      "export let f = (n: number) => Array.length(Array.sort([(y: number) => n]))",
      "unsupported call to 'Array.sort'",
    ],
    [
      'export let f = (n: number) => compare(Map.set("a", Dict.empty, Map.empty), Map.set("a", Dict.set("k", n, Dict.empty), Map.empty))',
      "unsupported call to 'compare'",
    ],
  ])("other types stay diagnostics: %s", (src, text) => {
    expect(JSON.stringify(compileWasmSyncWith(src, opts))).toContain(text);
  });
});

const pinSrc = `export let dedup = (a: number, b: number, c: number) =>
  let distinct = xs => Array.reduce((acc, x) => Array.contains(x, acc) ? acc : acc ++ [x], [], xs) in
    Array.reduce((s, x) => s * 7 + x, 0, distinct([a, b, c, a])) + Array.length(distinct([c, c]))
export let rows = (a: number, b: number) =>
  let sum = cs => switch cs { | [] => 0 | [c, ...rest] => c.tag * 3 + sum(rest) } in
    sum([{ tag: a, idx: 1 }, { tag: b, idx: 2 }])
export let nested = (n: number) =>
  let f = x => x in
  let g = y => f(y) + 1 in
    g(n) * 2
export let value = (n: number) =>
  let none = None in
    switch none { | Some(v) => v + n | None => n - 1 }
export let unused = (n: number) => let k = x => x in n + 3
export let strs = (s: string, t: string) =>
  let twice = x => x ++ x in twice(s) ++ twice("ab") ++ twice(t)
export let forward = (n: number) =>
  let f = x => g(x) * 2 in
  let g = y => y + 1 in
    f(n)`;

describe("a local let its uses fix at one type is pinned to it (ADR 0190)", () => {
  const mod = wasmModule(bytesOf(pinSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    pinSrc.replaceAll("export let", "let"),
    "{ dedup, rows, nested, value, unused, strs, forward }",
  ) as Record<string, AnyFn>;
  const num = fc.oneof(fc.double(), fc.integer({ min: -3, max: 3 }));

  test("over any numbers and strings", () => {
    fc.assert(
      fc.property(
        num,
        num,
        num,
        fc.string({ maxLength: 4 }),
        fc.string({ maxLength: 4 }),
        (a, b, c, s, t) => {
          expect(
            Object.is(ex.dedup?.(a, b, c), js.dedup?.(a, b, c)),
            `dedup(${a}, ${b}, ${c})`,
          ).toBe(true);
          expect(Object.is(ex.rows?.(a, b), js.rows?.(a, b)), `rows(${a}, ${b})`).toBe(true);
          expect(Object.is(ex.nested?.(a), js.nested?.(a)), `nested(${a})`).toBe(true);
          expect(Object.is(ex.value?.(a), js.value?.(a)), `value(${a})`).toBe(true);
          expect(Object.is(ex.unused?.(a), js.unused?.(a)), `unused(${a})`).toBe(true);
          expect(Object.is(ex.forward?.(a), js.forward?.(a)), `forward(${a})`).toBe(true);
          expect(ex.strs?.(s, t)).toBe(js.strs?.(s, t));
        },
      ),
    );
  });
  test.each([
    [
      'export let g = (n: number) => let k = x => (x, n) in let (a, _) = k(n) in let (s, _) = k("ab") in a + Str.length(s)',
      3,
    ],
    [
      "export let g = (n: number) => let pair = x => (x, n) in let (a, _) = pair(n) in let (b, _) = pair(true) in b ? a : 0",
      1,
    ],
  ])("a lambda that captures compiles per type (ADR 0238): %s", (src, want) => {
    const m = wasmModule(bytesOf(src));
    const x = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect(x.g?.(1)).toBe(want);
  });
});

// Gaps that the differential oracle found (ADR 0192).
const oracleGapSrc = `let f3 = (a, b, c) => a * 100 + b * 10 + c
let r = { n: 1, next: () => 7 }
export let math = (a: number, b: number) => [square(a), sqrt(a), add(a, b), sub(a, b), mul(a, b), min(a, b), max(a, b), negate(a), [a, b] |> reduce(max, 0 - 1 / 0), add(a)(b)]
export let holes = (a: number, b: number) => [a |> f3(1, _, 3), a -> f3(_, b, 3), (a + b) |> f3(_, _, 0), f3(a, b, 0) |> f3(_, _, _)]
export let fieldCall = (n: number) => r.next() + n`;

describe("prelude number functions, pipe placeholders and field calls (ADR 0192)", () => {
  const mod = wasmModule(bytesOf(oracleGapSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    oracleGapSrc.replaceAll("export let", "let"),
    "{ math, holes, fieldCall }",
  ) as Record<string, AnyFn>;

  test("agree with the JS backend over any doubles, -0 and NaN included", () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), (a, b) => {
        expect(ex.math?.(a, b)).toEqual(js.math?.(a, b));
        expect(ex.holes?.(a, b)).toEqual(js.holes?.(a, b));
        expect(Object.is(ex.fieldCall?.(a), js.fieldCall?.(a))).toBe(true);
      }),
    );
  });
});

// The prelude's `pi` and `capitalize` (ADR 0192).
const preludeValSrc = `export let area = (r: number) => pi * square(r)
export let cap = (s: string) => capitalize(s)
export let shadowed = (n: number) => let pi = n in pi + 1`;

describe("prelude pi and capitalize agree with the JS backend (ADR 0192)", () => {
  const mod = wasmModule(bytesOf(preludeValSrc));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(
    preludeValSrc.replaceAll("export let", "let"),
    "{ area, cap, shadowed }",
  ) as Record<string, AnyFn>;

  test("over any number and string", () => {
    fc.assert(
      fc.property(fc.double(), fc.string({ unit: "binary", maxLength: 4 }), (n, s) => {
        expect(Object.is(ex.area?.(n), js.area?.(n)), `area(${n})`).toBe(true);
        expect(ex.cap?.(s)).toBe(js.cap?.(s));
        expect(Object.is(ex.shadowed?.(n), js.shadowed?.(n))).toBe(true);
      }),
    );
    for (const s of ["", "ßa", "\u{1F600}x", "éa", "\uD800"]) expect(ex.cap?.(s)).toBe(js.cap?.(s));
  });
});

describe("externs are imported functions (ADR 0175)", () => {
  const externSrc = `extern hypot : number -> number -> number = global "Math" "hypot"
extern shout : string -> string = "app:util" "shout"
extern isBig : number -> bool = "app:util" "isBig"
extern unused : number -> number = "app:none" "unused"
export let f = (a: number, b: number, s: string) => shout(s) ++ show(hypot(a, b)) ++ (isBig(a) ? "!" : "?")`;
  const mod = new WebAssembly.Module(bytesOf(externSrc));
  const util = { shout: (s: string) => s.toUpperCase(), isBig: (n: number) => n > 10 };

  test("a global extern resolves in wasmImports, any other the host adds", () => {
    const ex = new WebAssembly.Instance(mod, { ...wasmImports(mod), "app:util": util })
      .exports as Record<string, AnyFn>;
    expect(ex.f?.(3, 4, "hi")).toBe("HI5?");
    expect(ex.f?.(30, 40, "")).toBe("50!");
  });

  test("an extern named show shadows the prelude's", () => {
    const m = new WebAssembly.Module(
      bytesOf(
        'extern show : number -> string = "app:util" "fmt"\nexport let f = (n: number) => show(n)',
      ),
    );
    const ex = new WebAssembly.Instance(m, {
      ...wasmImports(m),
      "app:util": { fmt: (n: number) => `<${n}>` },
    }).exports as Record<string, AnyFn>;
    expect(ex.f?.(2)).toBe("<2>");
  });

  test("an extern no function calls is not imported", () => {
    const modules = WebAssembly.Module.imports(mod).map((i) => i.module);
    expect(modules).toContain("app:util");
    expect(modules).not.toContain("app:none");
  });

  test.each([
    [
      'extern g : Set<number> -> number = "m" "g"\nexport let f = (n: number) => g(Set.fromArray([n]))',
      "type of extern 'g'",
      0,
    ],
    ["export let f = (n: number) => show((x: number) => x + n)", "show of this type", 30],
    // A failed scrutinee or value takes any type: its arms and uses add none.
    [
      "export let f = (n: number) => switch Map.get(() => n, Map.empty) { | Some(x) => x | None => 0 }",
      "call to 'Map.get'",
      37,
    ],
    [
      "export let f = (n: number) => let r = Option.unwrapOr({ a: n }, Map.get(() => n, Map.empty)) in r.a",
      "call to 'Map.get'",
      64,
    ],
    // An array rest in a dead arm binds too, and a math call on a failed
    // value is dead code.
    [
      "type Box = | Box([number]) | Empty\nexport let f = (n: number) => switch Option.unwrapOr(Empty, Map.get(() => n, Map.empty)) { | Box([x, ...xs]) => x + Array.length(xs) | _ => n }",
      "call to 'Map.get'",
      95,
    ],
    [
      "export let f = (n: number) => switch Map.get(() => n, Map.empty) { | Some(x) => abs(x) + floor(x) | None => 0 }",
      "call to 'Map.get'",
      37,
    ],
    [
      'extern put : { a: number } -> number -> Result<number, HostError> = try set "a"\nexport let f = (n: number) => Result.isOk(put({ a: n }, 1))',
      "extern 'put' that sets a field of a record",
      0,
    ],
    [
      'extern put : { a: number } -> string -> number -> number = set_index\nexport let f = (n: number) => put({ a: n }, "a", 1)',
      "extern 'put' that sets a field of a record",
      0,
    ],
    [
      "extern put : [number] -> number -> number -> Result<number, HostError> = try set_index\nexport let f = (n: number) => Result.isOk(put([n], 0, 1))",
      "extern 'put' that sets a field of a record",
      0,
    ],
    [
      'extern on : number -> () -> number = "m" "on"\nexport let f = (n: number) => on(n)()',
      "extern 'on' whose host returns a function",
      0,
    ],
    [
      'extern g : number -> number = "m" "\uD800"\nexport let f = (n: number) => g(n)',
      "extern 'g' with a lone surrogate",
      0,
    ],
  ] as const)("%p is one diagnostic", (code, what, start) => {
    const result = compileWasmSyncWith(code, opts);
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error).toHaveLength(1);
      expect(result.error[0]?.message).toStartWith(`wasm: unsupported ${what}`);
      expect(result.error[0]?.start).toBe(start);
    }
  });
});

describe("the words before a host (ADR 0293)", () => {
  const instance = (src: string, hosts?: WebAssembly.Imports) => {
    const mod = new WebAssembly.Module(bytesOf(src));
    return new WebAssembly.Instance(mod, wasmImports(mod, hosts)).exports as Record<string, AnyFn>;
  };

  test("a module or a name that the host does not give is a link error", () => {
    const src =
      'extern g : number -> Result<number, HostError> = try "app" "g"\nexport let f = (n: number) => Result.unwrapOr(-1, g(n))';
    expect(instance(src, { app: { g: (n: number) => n + 1 } }).f?.(1)).toBe(2);
    expect(() => instance(src)).toThrow();
    expect(() => instance(src, { app: {} })).toThrow();
  });

  test("a function of a module has no receiver", () => {
    const g = function (this: unknown, n: number) {
      return this === undefined ? n : -1;
    };
    const src =
      'extern g : number -> Result<number, HostError> = try "app" "g"\nexport let f = (n: number) => Result.unwrapOr(-2, g(n))';
    expect(instance(src, { app: { g } }).f?.(1)).toBe(1);
  });

  test("try new takes its class from newImports", () => {
    class C {
      n = 7;
    }
    const src = `extern type Host
extern make : () -> Result<Host, HostError> = try new "app" "C"
extern n : Host -> number = get "n"
export let f = (_: number) => switch make() { | Ok(c) => n(c) | Err(_) => -1 }`;
    expect(instance(src, { "mochi:new:app": newImports({ C }) }).f?.(0)).toBe(7);
  });

  test("a field that is a getter stays when its record enters a shown union", () => {
    const src = `extern probe : () -> { b: number, a: string } = global "mochiProbe" "make"
let show2 = (x: { b: number, a: string } | string) => show(x)
let keep = (x: { b: number, a: string } | string) => x
let r = probe()
let s = show2(r)
export let out = () => keep(r)`;
    class Probe {
      get b() {
        return 1;
      }
      get a() {
        return "x";
      }
    }
    Object.defineProperty(globalThis, "mochiProbe", {
      configurable: true,
      value: { make: () => new Probe() },
    });
    try {
      const { out } = instance(src) as unknown as { readonly out: () => unknown };
      expect(out()).toEqual({ b: 1, a: "x" });
    } finally {
      Reflect.deleteProperty(globalThis, "mochiProbe");
    }
  });

  test("try holds the read of a global that throws", () => {
    const src = `extern text : string -> Result<Option<string>, HostError> = try nullable global "mochiGuarded" "getItem"
export let f = (k: string) => switch text(k) { | Ok(Some(v)) => v | Ok(None) => "none" | Err(e) => e.message }`;
    const guard = (get: () => unknown) =>
      Object.defineProperty(globalThis, "mochiGuarded", { configurable: true, get });
    guard(() => {
      throw new Error("denied");
    });
    try {
      const { f } = instance(src);
      expect(f?.("a")).toBe("denied");
      guard(() => ({ getItem: (k: string) => (k === "a" ? "1" : null) }));
      expect([f?.("a"), f?.("b")]).toEqual(["1", "none"]);
    } finally {
      Reflect.deleteProperty(globalThis, "mochiGuarded");
    }
  });
});

describe("externs convert records, variants, arrays and bools (ADR 0206)", () => {
  const src = `type Pt = { x: number, y: number }
extern readIt : string -> Result<string, string> = "app" "readIt"
extern norm : Pt -> Pt = "app" "norm"
extern total : [number] -> Option<number> = "app" "total"
extern flag : bool -> number = "app" "flag"
export let read = (s: string) => switch readIt(s) { | Ok(v) => "ok:\${v}" | Err(e) => "err:\${e}" }
export let half = (x: number) => norm({ x, y: 2 }).x
export let sum = (n: number) => Option.unwrapOr(-1, total(Array.range(0, n)))
export let bit = (n: number) => flag(n > 1)`;
  type Pt = { readonly x: number; readonly y: number };
  const app = {
    readIt: (s: string) =>
      s === "" ? { _tag: "Err", error: "empty" } : { _tag: "Ok", value: s.toUpperCase() },
    norm: (p: Pt): Pt => ({ x: p.x / p.y, y: 1 }),
    total: (xs: number[]) =>
      xs.length === 0 ? { _tag: "None" } : { _tag: "Some", value: xs.reduce((a, b) => a + b) },
    flag: (b: unknown) => (b === true ? 1 : b === false ? 0 : -1),
  };
  const mod = new WebAssembly.Module(bytesOf(src));
  const ex = new WebAssembly.Instance(mod, { ...wasmImports(mod), app }).exports as Record<
    string,
    AnyFn
  >;
  const js = compileAndEval(src.replaceAll("export let", "let"), "{ read, half, sum, bit }", {
    match,
    ...app,
  }) as Record<string, AnyFn>;

  test.each([
    ["read", "hi"],
    ["read", ""],
    ["half", 9],
    ["sum", 4],
    ["sum", 0],
    ["bit", 2],
    ["bit", 0],
  ] as const)("%s(%p) agrees with the JS backend", (name, arg) => {
    expect(ex[name]?.(arg)).toEqual(js[name]?.(arg));
  });
});

describe("prelude functions agree as calls and as values (ADR 0208)", () => {
  const cases: readonly (readonly [string, readonly number[]])[] = [
    ["round(n)", [2.5, -2.5, -0.5, 0.49999999999999994, 4503599627370497, Number.NaN, -0, 1e300]],
    ["sign(n)", [3, -3, 0, -0, Number.NaN]],
    ["pow(n, 0.5) + pow(2, n)", [4, 2.5, -1]],
    ["Array.reduce(add, 0, Array.map(pow(n), [1, 2, 3]))", [2, 3]],
    ["hypot(n, 4)", [3, 1e200]],
    ["sin(n) + cos(n) + exp(n)", [0, 1.5, -2, Number.NaN]],
    ["atan(n, 2) + Array.reduce(add, 0, Array.map(atan(n), [1, -2]))", [0, 3, -1]],
    ["Array.reduce(add, 0, Array.flatMap(f => Array.map(f, [n, 1]), [sin, cos, exp]))", [0.5]],
    ["(((a, (b, c))) => a + b * c)((n, (2, 3)))", [1]],
    [
      "let ((a, { b, c }), (d, (e, _))) = ((n, { b: 2, c: 3 }), (4, (5, 6))) in a + b * c + d * e",
      [1],
    ],
    [
      "Array.reduce(add, 0, Array.map(((((a, b), c), d)) => a + b * c + d, [(((n, 2), 3), 4)]))",
      [1],
    ],
    ["mod(n, 3) + div(n, 4)", [-7, 7.5]],
    ["Array.reduce(add, 0, Array.map(abs, [n, -n, floor(n), ceil(n)]))", [-2.5, 3.2]],
    ["Array.length(Array.filter(eq(n), [n, 1, n]))", [1, 2]],
    ["eq({ a: n }, { a: 1 }) ? 1 : 0", [1, 2]],
    ['compare({ a: n, b: "x" }, { a: 1, b: "y" })', [0, 1, 2]],
    ["Array.length(Array.filter(lt(n), [0, 1, 2, 3]))", [1, 2]],
    ["Array.reduce(add, 0, Array.map(compare(n), [0, 1, 2]))", [1, Number.NaN]],
    ["not(and(n > 1, or(n > 5, n < 3))) ? 1 : 0", [0, 2, 4, 6]],
    ['compose(x => x + 1, identity)(always(n, "x"))', [1]],
    ["let _ = ignore(n) in n", [7]],
    ['Str.length(concat("ab", show(n))) + Array.length(concat([n], [n]))', [12]],
    ["Option.unwrapOr(-1, Array.max([n, 2, 9])) + Option.unwrapOr(-1, Array.min([n, 2]))", [1, 10]],
    [
      "Option.unwrapOr(-1, Array.maxBy(x => 0 - x, [n, 2, 9])) + Option.unwrapOr(-1, Array.minBy(x => x * x, [n, -2]))",
      [1, 10],
    ],
    ["let _ = Array.forEach(x => ignore(x), [n]) in n", [3]],
    ['Str.length(Option.unwrapOr("", Array.max(["b", show(n), "a"])))', [5, 100]],
  ];
  test.each(cases)("%s", (body, args) => {
    const src = `export let f = (n: number) => ${body}`;
    const mod = new WebAssembly.Module(bytesOf(src));
    const f = (new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>)
      .f as AnyFn;
    const js = compileAndEval(src.replace("export let", "let"), "f") as AnyFn;
    for (const n of args) expect(Object.is(f(n), js(n))).toBe(true);
  });

  test("a saturated call to add or abs is an instruction, not a call", () => {
    const fBody = (body: string) => {
      const b = bytesOf(`export let f = (n: number) => ${body}`);
      let i = 8;
      const u = () => {
        let r = 0;
        let sh = 0;
        let x = 0;
        do {
          x = b[i++] as number;
          r |= (x & 127) << sh;
          sh += 7;
        } while (x & 128);
        return r;
      };
      const imports = WebAssembly.Module.imports(new WebAssembly.Module(b)).filter(
        (m) => m.kind === "function",
      ).length;
      let fIdx = -1;
      let out: Uint8Array = new Uint8Array();
      while (i < b.length) {
        const id = b[i++];
        const end = u() + i;
        if (id === 7) {
          const n = u();
          for (let k = 0; k < n; k++) {
            const len = u();
            const name = new TextDecoder().decode(b.slice(i, i + len));
            i += len;
            const kind = b[i++];
            const idx = u();
            if (name === "f" && kind === 0) fIdx = idx - imports;
          }
        }
        if (id === 10) {
          const n = u();
          for (let k = 0; k < n; k++) {
            const sz = u();
            if (k === fIdx) out = b.slice(i, i + sz);
            i += sz;
          }
        }
        i = end;
      }
      return [...out];
    };
    // No locals; local.get 0; f64.abs or f64.const 1, f64.add; end.
    expect(fBody("abs(n)")).toEqual([0x00, 0x20, 0x00, 0x99, 0x0b]);
    expect(fBody("add(n, 1)")).toEqual([
      0x00, 0x20, 0x00, 0x44, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f, 0xa0, 0x0b,
    ]);
  });
});

describe("the __wasm_ prefix is reserved (ADR 0169)", () => {
  test.each([
    [
      "let __wasm_length = xs => length(xs) + 10\nexport let f = (n: number) => __wasm_length([n])",
      false,
      "__wasm_length",
      0,
    ],
    [
      "export let f = (n: number) => let xs = [n] in let _ = __wasm_set(xs, 0, n + 1) in switch xs { | [x] => x | _ => 0 }",
      true,
      "__wasm_set",
      54,
    ],
  ] as const)("%p", (code, open, name, start) => {
    const result = compileWasmSyncWith(code, { ...opts, open });
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error[0]?.message).toBe(
        `wasm: the name '${name}' is reserved (prefix '__wasm_')`,
      );
      expect(result.error[0]?.start).toBe(start);
      expect(result.error[0]?.kind).toBe("check");
    }
  });
});

describe("constructs outside the slice are diagnostics, not miscompiles", () => {
  test.each([
    ["export let f = (x: number) => Map.has(() => x, #{}) ? x : 0", "call to 'Map.has'", 30],
    [
      "export let f = (m: Map<string, number>) => Map.size(m)",
      "Set, Map or Task in the signature of exported 'f'",
      0,
    ],
    [
      "export let f = (x: number) => Set.has(() => x, Set.fromArray([() => 1])) ? x : 0",
      "call to 'Set.has'",
      30,
    ],
    [
      "export let f = (x: number) => Option.contains(() => x, None) ? x : 0",
      "call to 'Option.contains'",
      30,
    ],
    [
      'extern type VNode\nextern h : a -> b -> c -> VNode = "preact" "h"\ntype P = { label: string, tags: Set<string> }\nlet B = (p: P) => <b>{p.label}</b>\nexport let f = (s: string) => <B label={s} tags={Set.fromArray([s])} />',
      "extern 'h' with a type variable at a struct type",
      176,
    ],
    ["export let k = Set.fromArray([1])", "Set, Map or Task in the type of exported 'k'", 0],
    ["export let k = []", "type of 'k'", 0],
    [
      "let f = (n: number) => n + b\nlet a = f(1)\nlet b = 2\nexport let g = (n: number) => a + n",
      "top-level value 'a' that reads 'b' before it is set",
      29,
    ],
    [
      "let a = f(1)\nlet f = (n: number) => n + 1\nexport let g = (n: number) => a + n",
      "top-level value 'a' that reaches 'f' before it is defined",
      0,
    ],
    [
      "let h = (n: number) => f(n)\nlet a = h(1)\nlet f = (n: number) => n + 1\nexport let g = (n: number) => a + n",
      "top-level value 'a' that reaches 'f' before it is defined",
      28,
    ],
    [
      "let a = id(1)\nlet id = x => x\nexport let g = (n: number) => a + n",
      "top-level value 'a' that reaches 'id' before it is defined",
      0,
    ],
    ["export let id = x => x", "type of 'id'", 0],
    [
      "export let f = (n: number) => (x: number) => Set.fromArray([x + n])",
      "Set, Map or Task in the signature of exported 'f'",
      0,
    ],
    // A `Task` is a closure on wasm, but a JS `Task` is not its function (ADR 0215).
    [
      "export let f = (n: number) => Task.of(n)",
      "Set, Map or Task in the signature of exported 'f'",
      0,
    ],
    [
      "export let g = (n: number) => let h = (x: number) => x in h == h ? 1 : n",
      "operator 'eq'",
      58,
    ],
    [
      "type T<a> = | L(a) | N(T<[a]>)\nexport let f = (n: number) => switch L(n) { | L(x) => x | N(_) => 0 }",
      "generic variant 'T' that holds itself",
      0,
    ],
    [
      "export let f = (s: Set<number>) => Set.size(s)",
      "Set, Map or Task in the signature of exported 'f'",
      0,
    ],
    // These have no JS form that a union can hold (ADR 0218).
    [
      'export let f = (n: number) => let t : Task<number, string> | string = Task.of(n) in t == "x"',
      "a member of a union with no JS form",
      34,
    ],
    [
      'let d : Dict<number> = Dict.set("a", 1, Dict.empty)\nlet m : Map<string, number> | string = #{ "k": 1 }',
      "a member of a union with no JS form",
      91,
    ],
    // A function in a union that takes the map does not give the map a JS form.
    [
      'let d : Dict<number> = Dict.set("a", 1, Dict.empty)\nlet accept = (f: (Map<string, number> -> number) | string) => 0\nlet used = accept((m: Map<string, number>) => Map.size(m))\nlet m : Map<string, number> | string = #{ "k": 1 }',
      "a member of a union with no JS form",
      214,
    ],
    [
      'let f = (x: { a: string, b?: number } | string) => show(x)\nlet v : { a: string, b?: number } = { b: 1, a: "x" }\nexport let g = () => f(v)',
      "show of a union with a record that has an optional field",
      51,
    ],
    // The write would go to a copy, and the program would not see it.
    [
      'type R = { v: number, w?: number }\nextern put : R -> number -> () = set "v"\nexport let f = () => { let r = { v: 4 }; put(r, 5); r.v }',
      "extern 'put' that gets or sets a record field through a copy, because the types differ",
      117,
    ],
    [
      'type I = { n: number, w?: number }\ntype R = { i: I }\nextern inner : R -> I = get "i"\nextern put : I -> number -> () = set "n"\nexport let f = () => { let r = { i: { n: 1 } }; put(inner(r), 5); r.i.n }',
      "extern 'inner' that gets or sets a record field through a copy, because the types differ",
      178,
    ],
    [
      'type I = { n: number, w?: number }\ntype R = { i: I }\nextern put : R -> I -> () = set "i"\nexport let f = () => { let i = { n: 1 }; let r: R = { i: { n: 0 } }; put(r, i); i.n }',
      "extern 'put' that gets or sets a record field through a copy, because the types differ",
      158,
    ],
    [
      'type I = { n: number }\ntype R = { i: I | string }\nextern put : R -> (I | string) -> () = set "i"\nexport let f = () => { let i : I = { n: 1 }; let r: R = { i: "a" }; put(r, i); i.n }',
      "extern 'put' that gets or sets a record field through a copy, because the types differ",
      165,
    ],
    [
      'type Cell<A> = { v: A }\ntype I = { n: number, w?: number }\nextern put<A> : Cell<A> -> A -> () = set "v"\nexport let f = () => { let i = { n: 1 }; let r: Cell<I> = { v: { n: 0 } }; put(r, i); i.n }',
      "extern 'put' that gets or sets a record field through a copy, because the types differ",
      179,
    ],
    // On the JS backend this prints as the variant `Q`.
    ['export let f = () => show({ _tag: "Q" })', "show of this type", 21],
    // The name has a narrower type than the value, so its struct is another one (ADR 0332).
    [
      "let f = (o: { k: bool | string }) => switch o { | { k: true } as r => !r.k | _ => true }",
      "name for a pattern with a number or bool of a union in it",
      50,
    ],
    [
      'let f = (x: (bool | string, number)) => switch x { | (true as a, 1) | (a, 2) => show(a) | _ => "z" }',
      "name with a type of its own in each alternative",
      53,
    ],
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
    const code = `export let k = Set.fromArray([1])
export let id = x => x
export let f = (n: number) => (Map.has(() => n, #{}) ? 1 : 0) + (Map.has(() => n, #{}) ? 1 : 0) + n
export let g = (n: number) => id(n) + 1`;
    const result = compileWasmSyncWith(code, opts);
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error.map((e) => e.message.replace(/ \(.*/, ""))).toEqual([
        "wasm: unsupported Set, Map or Task in the type of exported 'k'",
        "wasm: unsupported type of 'id'",
        "wasm: unsupported call to 'Map.has'",
        "wasm: unsupported call to 'Map.has'",
      ]);
    }
  });
});

// A graph written to a temp dir, built from `entry` (ADR 0177).
const buildGraph = (files: Record<string, string>, entry: string) => {
  const dir = mkdtempSync(join(tmpdir(), "mochi-wasm-graph-"));
  try {
    for (const [p, code] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), code);
    }
    return buildWasmWith(join(dir, entry), opts);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const graphExports = (files: Record<string, string>, entry: string): Record<string, NumFn> => {
  const r = buildGraph(files, entry);
  if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
  return instantiate(r.value);
};

const geo = `export type Shape = | Circle(number) | Rect(number, number)
let sq = x => x * x
export let area = s => switch s { | Circle(r) => 3 * sq(r) | Rect(w, h) => w * h }
export let twice = (f, x) => f(f(x))
export let down = n => n <= 0 ? 0 : down(n - 1)`;

// ADR 0273: a wasm module has no host file to load.
test("an import for effects links a Mochi module and rejects a host file", () => {
  const files = {
    "a.mochi": "export let a = 1\n",
    "main.mochi": 'import "./a"\nexport let f = (n: number) => n + 1\n',
    "css.mochi": 'import "./a"\nimport "./index.css"\nexport let f = (n: number) => n\n',
  };
  expect(graphExports(files, "main.mochi").f!(1)).toBe(2);
  const r = buildGraph(files, "css.mochi");
  expect(r._tag === "Err" && r.error.map((e) => e.message)).toEqual([
    expect.stringContaining("wasm: cannot import './index.css', which is not a Mochi module"),
  ]);
});

const importsOf = (files: Record<string, string>): readonly string[] => {
  const r = buildGraph(files, "main.mochi");
  if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
  const module = new WebAssembly.Module(r.value as BufferSource);
  return WebAssembly.Module.imports(module)
    .filter((i) => i.kind === "function")
    .map((i) => `${i.module}.${i.name}`);
};

test("a function of a dependency that nothing calls is not in the module", () => {
  // `mochi:gpu` has `texture`, which gives JS values to the host.
  const gpu = 'import { dot, v2 } from "mochi:gpu"\n';
  const total = "export let total = (n: number) => dot(v2(n, 1), v2(n, 1))\n";
  const imports = importsOf({ "main.mochi": gpu + total });
  expect(imports.filter((i) => !i.startsWith("mochi:global:Math."))).toEqual([]);

  const dep = `extern sin : number -> number = global "Math" "sin"
extern cos : number -> number = global "Math" "cos"
extern tan : number -> number = global "Math" "tan"
let inner = (n: number) => sin(n)
export let outer = (n: number) => inner(n)
export let unused = (n: number) => n > 0 ? unused(n - 1) : cos(n)
export let started = tan(1)
`;
  const main = 'import { outer } from "./dep.mochi"\nexport let f = (n: number) => outer(n)\n';
  // `started` is not a function, so it stays: to make it can have an effect.
  expect([...importsOf({ "dep.mochi": dep, "main.mochi": main })].sort()).toEqual([
    "mochi:global:Math.sin",
    "mochi:global:Math.tan",
  ]);
});

// A rebuild reuses each module whose source and imports stay the same (ADR 0233).
test("a cached graph build infers only the edited modules again", () => {
  const dir = mkdtempSync(join(tmpdir(), "mochi-wasm-cache-"));
  try {
    const dep = join(dir, "dep.mochi");
    const main = join(dir, "main.mochi");
    writeFileSync(dep, "export let sq = (x: number) => x * x\n");
    writeFileSync(
      main,
      `import { sq } from "./dep.mochi"\nexport let f = (x: number) => sq(x) + 1\n`,
    );
    const cold = buildWasmCached(emptyWasmCache, main, opts);
    if (cold._tag === "Err") throw new Error(JSON.stringify(cold.error));
    expect(cold.value.fresh).toEqual([dep, main]);

    writeFileSync(
      main,
      `import { sq } from "./dep.mochi"\nexport let f = (x: number) => sq(x) + 2\n`,
    );
    const warm = buildWasmCached(cold.value.cache, main, opts);
    if (warm._tag === "Err") throw new Error(JSON.stringify(warm.error));
    expect(warm.value.fresh).toEqual([main]);
    const fresh = buildWasmWith(main, opts);
    expect(fresh._tag === "Ok" ? fresh.value : undefined).toEqual(warm.value.bytes);
    expect(instantiate(warm.value.bytes).f?.(3)).toBe(11);

    writeFileSync(dep, "export let sq = (x: number) => x * x * x\n");
    const dirty = buildWasmCached(warm.value.cache, main, opts);
    if (dirty._tag === "Err") throw new Error(JSON.stringify(dirty.error));
    expect(dirty.value.fresh).toEqual([dep, main]);
    expect(instantiate(dirty.value.bytes).f?.(3)).toBe(29);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("modules and imports link into one module (ADR 0177)", () => {
  const g = graphExports(
    {
      "geo.mochi": geo,
      "lib/util.mochi": `import { area, twice, Circle } from "../geo.mochi"
let sq = x => x + 1000
export let bump = x => twice(sq, x)
export let circle = r => area(Circle(r))`,
      "main.mochi": `import { bump, circle } from "./lib/util.mochi"
import * as G from "./geo.mochi"
let sq = x => x - 1
export let viaNamed = x => bump(x) + circle(2)
export let viaNs = (w, h) => G.area(G.Rect(w, h)) + G.twice(sq, 10)
export let isCircle = (r: number) => switch G.Circle(r) { | G.Circle(_) => 1 | G.Rect(_, _) => 0 }
export let deep = n => G.down(n)
export let mine = x => sq(x)`,
    },
    "main.mochi",
  );

  test("named and namespace imports call the right functions", () => {
    // Each module's private `sq` stays its own.
    expect(g.viaNamed?.(1)).toBe(2001 + 12);
    expect(g.viaNs?.(3, 4)).toBe(12 + 8);
    expect(g.mine?.(5)).toBe(4);
  });

  test("qualified constructors build and match", () => {
    expect(g.isCircle?.(7)).toBe(1);
  });

  test("an imported tail call stays a tail call", () => {
    expect(g.deep?.(1e6)).toBe(0);
  });

  test("a type imported by name has no runtime value (ADR 0274)", () => {
    const t = graphExports(
      {
        "geo.mochi": `${geo}\nexport type Point = { x: number, y: number }`,
        "main.mochi": `import { Shape, Point, area, Rect } from "./geo.mochi"
let sum = (p: Point) => p.x + p.y
let size : Shape -> number = s => area(s)
export let f = (n: number) => sum({ x: n, y: 1 }) + size(Rect(n, 2))`,
      },
      "main.mochi",
    );
    expect(t.f?.(3)).toBe(4 + 6);
  });

  test("only the entry's exports are the module's", () => {
    expect(Object.keys(g).sort()).toEqual(["deep", "isCircle", "mine", "viaNamed", "viaNs"].sort());
  });

  test("a module's top-level values are set before the modules that import it", () => {
    const v = graphExports(
      {
        "consts.mochi":
          "export let base = 7\nlet hidden = base * 2\nexport let get = n => n + hidden",
        "main.mochi": `import { base, get } from "./consts.mochi"\nlet hidden = base + 1\nexport let f = (n: number) => get(n) + hidden`,
      },
      "main.mochi",
    );
    expect(v.f?.(1)).toBe(1 + 14 + 8);
  });

  test("a diamond links its shared module once", () => {
    const d = graphExports(
      {
        "geo.mochi": geo,
        "a.mochi": `import { down } from "./geo.mochi"\nexport let a = n => down(n) + 1`,
        "b.mochi": `import { down } from "./geo.mochi"\nexport let b = n => down(n) + 2`,
        "main.mochi": `import { a } from "./a.mochi"\nimport { b } from "./b.mochi"\nexport let both = n => a(n) + b(n)`,
      },
      "main.mochi",
    );
    expect(d.both?.(5)).toBe(3);
  });

  test("a diagnostic points into the module that has it", () => {
    const dep =
      "let k = (n: number) => show((x: number) => x + n)\nexport let ok = (x: number) => k(x)\n";
    const r = buildGraph(
      {
        "dep.mochi": dep,
        "main.mochi": `import { ok } from "./dep.mochi"\nexport let f = (x: number) => ok(x) == "" ? 0 : 1`,
      },
      "main.mochi",
    );
    expect(r._tag).toBe("Err");
    const e = r._tag === "Err" ? r.error.find((x) => x.message.includes("dep.mochi'")) : undefined;
    expect(e?.message).toContain("dep.mochi': wasm: unsupported show of this type");
    expect(dep.slice(e?.start, e?.end)).toBe("show((x: number) => x + n)");
  });

  // The entry sits past its dependency, so its spans are shifted (ADR 0233).
  test("a diagnostic in a later module points into it", () => {
    const main = `import { ok } from "./dep.mochi"\nexport let f = (x: number) => ok(x)\nlet k = (n: number) => show((x: number) => x + n)\n`;
    const r = buildGraph(
      { "dep.mochi": "export let ok = x => x\n", "main.mochi": main },
      "main.mochi",
    );
    const e = r._tag === "Err" ? r.error.find((x) => x.message.includes("main.mochi'")) : undefined;
    expect(e?.message).toContain("wasm: unsupported show of this type");
    expect(main.slice(e?.start, e?.end)).toBe("show((x: number) => x + n)");
  });

  // Each module infers at its own offsets (ADR 0233).
  test("a type error in a later module points into it", () => {
    const main = `import { ok } from "./dep.mochi"\nexport let f = (x: number) => ok(x) + "a"\n`;
    const r = buildGraph(
      { "dep.mochi": "export let ok = x => x\n", "main.mochi": main },
      "main.mochi",
    );
    const e = r._tag === "Err" ? r.error[0] : undefined;
    expect(e?.message).toContain("main.mochi'");
    expect(main.slice(e?.start, e?.end)).toBe(`"a"`);
  });

  test("two modules may declare one constructor name (ADR 0181)", () => {
    const c = graphExports(
      {
        "a.mochi": `export type T = | Lit(number) | Neg(T)
export let ev = t => switch t { | Lit(n) => n | Neg(u) => 0 - ev(u) }
export let lit = (n: number) => Lit(n)`,
        "b.mochi": `import * as A from "./a.mochi"
import { Neg } from "./a.mochi"
export type U = | Lit(number, number)
export let sum = u => switch u { | Lit(x, y) => x + y }
export let wrap = (n: number) => A.ev(Neg(A.Lit(n)))
export let isLit = (n: number) => switch A.lit(n) { | A.Lit(_) => 1 | A.Neg(_) => 0 }`,
        "main.mochi": `import * as B from "./b.mochi"
type V = | Lit(bool)
let truth = v => switch v { | Lit(b) => b ? 1 : 0 }
export let f = (n: number) => B.sum(B.Lit(n, 1)) + B.wrap(n) + B.isLit(n) + truth(Lit(true))`,
      },
      "main.mochi",
    );
    expect(c.f?.(5)).toBe(6 - 5 + 1 + 1);
  });

  test("two modules may declare one record type name (ADR 0181)", () => {
    const c = graphExports(
      {
        "a.mochi": `export type P = { x: number }
export let px = (p: P) => p.x`,
        "main.mochi": `import { px } from "./a.mochi"
type P = { y: number }
let py = (p: P) => p.y
export let f = (n: number) => px({ x: n }) + py({ y: 1 })`,
      },
      "main.mochi",
    );
    expect(c.f?.(5)).toBe(6);
  });

  test("a labeled call and a map literal link their references (ADR 0197)", () => {
    const r = buildGraph(
      {
        "dep.mochi": `let k = 2
let scale = (x: number, ~by: number) => x * by
export let viaLabel = (n: number) => scale(n, ~by=k)
export let viaMap = (n: number) => Map.getOr(0, "a", #{ "a": k + n })`,
        "main.mochi": `import { viaLabel, viaMap } from "./dep.mochi"
let k = 1000
let scale = (x: number, ~by: number) => x + by
export let f = (n: number) => viaLabel(n) + viaMap(n) + scale(n, ~by=1)`,
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const c = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect(c.f?.(5)).toBe(10 + 7 + 6);
  });

  test("a value named like a dependency stem keeps one instance (ADR 0197)", () => {
    const r = buildGraph(
      {
        "geometry.mochi": "export let id = x => x",
        "main.mochi": `import { id } from "./geometry.mochi"
extern note : number -> number = "app:log" "note"
let mk = (n: number) => note(n)
let geometry = { a: mk(1), xs: [] }
export let f = (n: number) => id(n) + Array.length(Array.append(n, geometry.xs))`,
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const fx = new WebAssembly.Instance(m, {
      ...wasmImports(m),
      "app:log": { note: (n: number) => n },
    }).exports as Record<string, NumFn>;
    expect(fx.f?.(4)).toBe(5);
  });

  test("an entry name does not bind a dependency's prelude names (ADR 0198)", () => {
    const r = buildGraph(
      {
        "dep.mochi": `export let twice = (xs: [number]) => map(x => x * 2, xs)
export let count = (xs: [number]) => length(xs) + Array.length(filter(x => x > 1, xs))
export let shown = (n: number) => Str.length(show(n))`,
        "main.mochi": `import { twice, count, shown } from "./dep.mochi"
let map = (f: number -> number, xs: [number]) => [0]
let length = (xs: [number]) => 99
let filter = (p: number -> bool, xs: [number]) => xs
let show = (n: number) => "user"
export let a = (n: number) => Array.get(1, twice([1, n])) |> Option.unwrapOr(-1)
export let b = (n: number) => count([1, n])
export let c = (n: number) => shown(n)
export let d = (n: number) => length([n]) + Str.length(show(n))`,
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const x = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect([x.a?.(5), x.b?.(5), x.c?.(5), x.d?.(5)]).toEqual([10, 3, 1, 103]);
  });

  test("the hole of a pipe works in a dependency", () => {
    const r = buildGraph(
      {
        "dep.mochi":
          "let sub = (a: number, b: number) => a - b\nexport let g = n => n |> sub(10, _)",
        "main.mochi": 'import { g } from "./dep.mochi"\nexport let f = (n: number) => g(n)',
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const x = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect(x.f?.(3)).toBe(7);
  });

  test("a dependency's identity is the prelude's, and prelude.mochi is a module", () => {
    const r = buildGraph(
      {
        "dep.mochi": "export let viaDep = (n: number) => identity(n)",
        "prelude.mochi": "export let inc = (n: number) => n + 1",
        "main.mochi": `import { viaDep } from "./dep.mochi"
import { inc } from "./prelude.mochi"
let identity = (n: number) => n + 100
export let f = (n: number) => viaDep(n) + inc(n) + Array.reduce((a, g) => a + g(n), 0, [inc]) + identity(0)`,
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const x = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect(x.f?.(1)).toBe(1 + 2 + 2 + 100);
  });

  test("a unit inside another type crosses to an extern as undefined (ADR 0238)", () => {
    const m = wasmModule(
      bytesOf(
        'extern inspect : Option<unit> -> number = "host" "inspect"\nexport let f = () => inspect(Some(()))',
      ),
    );
    const seen: unknown[] = [];
    const host = { inspect: (o: unknown) => seen.push(o) };
    const x = new WebAssembly.Instance(m, { ...wasmImports(m), host }).exports as Record<
      string,
      AnyFn
    >;
    expect(x.f?.()).toBe(1);
    expect(seen).toStrictEqual([{ _tag: "Some", value: undefined }]);
  });

  test("an entry name does not bind a dependency's compare, pi or math (ADR 0198)", () => {
    const r = buildGraph(
      {
        "dep.mochi": `export let cmp = (n: number) => compare({ a: n, b: "x" }, { a: 2, b: "y" })
export let area = (r: number) => pi * r * r
export let fl = (x: number) => floor(x) + ceil(x) + abs(x)`,
        "main.mochi": `import { cmp, area, fl } from "./dep.mochi"
let compare = (a: number, b: number) => 42
let pi = 3
let floor = (x: number) => 100
let ceil = (x: number) => 100
let abs = (x: number) => 100
export let f = (n: number) => cmp(n) * 1000 + fl(n) + compare(n, n) + pi
export let g = (n: number) => area(n)`,
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const x = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect(x.f?.(-1.5)).toBe(-1000 + (-2 - 1 + 1.5) + 42 + 3);
    expect(x.g?.(1)).toBe(Math.PI);
  });

  test("a dependency's labeled default keeps its prelude names (ADR 0198)", () => {
    const r = buildGraph(
      {
        "dep.mochi": `let n = 100
let pick = (n: number, ~x: number = floor(n)) => x
export let viaDefault = (n: number) => pick(n)()`,
        "main.mochi": `import { viaDefault } from "./dep.mochi"
let floor = (n: number) => n + 10
export let f = (n: number) => viaDefault(n) + floor(0)`,
      },
      "main.mochi",
    );
    if (r._tag === "Err") throw new Error(JSON.stringify(r.error));
    const m = new WebAssembly.Module(r.value);
    const x = new WebAssembly.Instance(m, wasmImports(m)).exports as Record<string, NumFn>;
    expect(x.f?.(1.9)).toBe(1 + 10);
  });

  test("two modules may not declare one variant type name", () => {
    const r = buildGraph(
      {
        "a.mochi":
          "export type T = | A(number)\nexport let a = (x: number) => switch A(x) { | A(y) => y }",
        "main.mochi": `import { a } from "./a.mochi"\ntype T = | B(number)\nexport let f = x => a(x)`,
      },
      "main.mochi",
    );
    expect(r._tag === "Err" ? r.error.map((e) => e.message).join("\n") : "").toContain(
      "wasm: 'T' is declared in both",
    );
  });

  test("a variant may not have the name of an 'extern type', but two of those may be the same", () => {
    const main = (decl: string) => ({
      "a.mochi": "export extern type T\nexport let a = (x: number) => x",
      "main.mochi": `import { a } from "./a.mochi"\n${decl}\nexport let f = x => a(x)`,
    });
    const variant = buildGraph(main("type T = | B(number)"), "main.mochi");
    expect(variant._tag === "Err" ? variant.error[0]?.message : "").toContain(
      "wasm: 'T' is declared in both",
    );
    expect(buildGraph(main("extern type T"), "main.mochi")._tag).toBe("Ok");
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
      writeFileSync(
        join(dir, "bad.mochi"),
        "export let f = (x: number) => Map.has(() => x, #{})\n",
      );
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
      expect(bad.stderr.toString()).toContain(
        "bad.mochi:1:31: wasm: unsupported call to 'Map.has'",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test.skipIf(!Bun.which("node"))("Node runs the same module", () => {
    const dir = mkdtempSync(join(tmpdir(), "mochi-wasm-node-"));
    try {
      writeFileSync(join(dir, "m.wasm"), bytesOf(src));
      writeFileSync(join(dir, "v.wasm"), bytesOf(variantSrc));
      const script = `const m = new WebAssembly.Module(require("fs").readFileSync(${JSON.stringify(join(dir, "m.wasm"))}));
const e = new WebAssembly.Instance(m).exports;
const v = new WebAssembly.Instance(new WebAssembly.Module(require("fs").readFileSync(${JSON.stringify(join(dir, "v.wasm"))}))).exports;
console.log(JSON.stringify([e.fact(10), e.rem(5.5, 0.1), e.collatz(27), e.sumTo(1e6, 0), e.isEven(7), v.areaOf(1, 3, 2), v.treeLeaves(50), v.sumUpTo(1e6), v.flips(7)]));`;
      const run = Bun.spawnSync(["node", "-e", script]);
      expect(run.exitCode, run.stderr.toString()).toBe(0);
      expect(JSON.parse(run.stdout.toString())).toEqual([
        w.fact?.(10),
        w.rem?.(5.5, 0.1),
        w.collatz?.(27),
        w.sumTo?.(1e6, 0),
        w.isEven?.(7),
        wv.areaOf?.(1, 3, 2),
        wv.treeLeaves?.(50),
        wv.sumUpTo?.(1e6),
        wv.flips?.(7),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("do blocks, constructors as values and show agree with the JS backend (ADR 0209)", () => {
  const cases: readonly (readonly [string, string])[] = [
    [
      "do drops each statement",
      "export let f = (n: number) => do { ignore(n); Array.map(x => x + n, [1]) }",
    ],
    [
      "do keeps the tail call",
      "let go = (n, acc) => do { ignore(acc); n == 0 ? acc : go(n - 1, acc + n) }\nexport let f = (n: number) => go(n * 100000, 0)",
    ],
    [
      "a constructor is a function",
      "type Box = | Box(number)\nlet unbox = b => switch b { | Box(n) => n }\nexport let f = (n: number) => Array.map(unbox, Array.map(Box, [n, 2]))",
    ],
    [
      "a generic constructor is a function",
      "let get = o => switch o { | Some(x) => x | None => 0 }\nlet wrap = xs => Array.map(Some, xs)\nexport let f = (n: number) => Array.map(get, wrap([n]))",
    ],
    [
      "a two-field constructor is a function",
      "type P = | P(number, number)\nlet mk = P\nexport let f = (n: number) => switch mk(n, 2) { | P(a, b) => a + b }",
    ],
    [
      "show prints arrays, tuples and variants",
      'type T = | A(number, string) | B | C(bool)\nexport let f = (n: number) => show([A(n, "x"), B, C(true)]) ++ show((n, "a")) ++ show([[n], []]) ++ show(Some(n))',
    ],
    [
      "show prints unit and a one-field record",
      "export let f = (n: number) => show(()) ++ show({ a: [n] })",
    ],
    // The only compound `show` is piped: discovery sees the call it lowers to.
    ["show of a piped array", "export let f = (n: number) => [n] |> show"],
  ];
  test.each(cases)("%s", (_, src) => {
    const mod = wasmModule(bytesOf(src));
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
    const js = compileAndEval(src.replaceAll("export let", "let"), "{ f }") as Record<
      string,
      AnyFn
    >;
    for (const n of [1, -0, 2.5]) expect(ex.f?.(n)).toEqual(js.f?.(n));
  });
});

describe("Dict is a Map with string keys in JS own-key order (ADR 0211)", () => {
  const src = `export let f = (a: string, b: string) =>
  let d = Dict.empty |> Dict.set(a, 1) |> Dict.set(b, 2) |> Dict.set("7", 3) |> Dict.set("x", 4) in
  Str.join(",", Dict.keys(d)) ++ show(Dict.values(Dict.map(n => n * 10, Dict.remove(b, d))))`;
  const mod = wasmModule(bytesOf(src));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(src.replace("export let", "let"), "{ f }") as Record<string, AnyFn>;
  test("keys, values and map agree for any two keys", () => {
    const key = fc.oneof(
      fc.string({ maxLength: 3 }),
      fc.nat({ max: 20 }).map(String),
      fc.constantFrom("0", "00", "01", "4294967294", "4294967295", "-1", "1.5", "__proto__"),
    );
    fc.assert(
      fc.property(key, key, (a, b) => {
        expect(ex.f?.(a, b)).toBe(js.f?.(a, b));
      }),
    );
  });
});

describe("lazy List agrees with the JS backend (ADR 0212)", () => {
  const src = `export let f = (n: number, k: number) =>
  let xs = @{n, ...range(0, k), n * 2} in
  let shape = l => switch l {
    | @{} => 0
    | @{0, ...rest} => 1 + Array.length(toArray(rest))
    | @{only} => only
    | @{a, b, ...t} => a + b + Array.length(toArray(take(2, t)))
  } in
  let ys = iterate(x => x + 3, n) |> List.filter(x => x % 2 == 0) |> List.map(x => x * k) in
    show(toArray(take(k, ys))) ++ show(shape(xs)) ++ show(shape(drop(k, xs) ++ xs))
      ++ show(toArray(List.flatMap(x => @{x, x}, take(k, xs))))`;
  const mod = wasmModule(bytesOf(src));
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
  const js = compileAndEval(src.replace("export let", "let"), "{ f }") as Record<string, AnyFn>;
  test("literals, switches, transformers and ++ agree for any start and count", () => {
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 5 }), fc.integer({ min: 0, max: 6 }), (n, k) => {
        expect(ex.f?.(n, k)).toBe(js.f?.(n, k));
      }),
    );
  });
});

describe("scopes and evaluation order agree with the JS backend (PR #257 review)", () => {
  // `note` logs on the wasm side; on the JS side it is the identity. Each case
  // checks the value against JS and the calls against the JS order.
  const run = (src: string, n: number) => {
    const mod = wasmModule(bytesOf(`extern note : number -> number = "app:log" "note"\n${src}`));
    const calls: number[] = [];
    const note = (x: number) => {
      calls.push(x);
      return x;
    };
    const ex = new WebAssembly.Instance(mod, { ...wasmImports(mod), "app:log": { note } })
      .exports as Record<string, AnyFn>;
    const js = compileAndEval(
      `let note = (x: number) => x\n${src.replaceAll("export let", "let")}`,
      "{ f }",
    ) as Record<string, AnyFn>;
    return { wasm: ex.f?.(n), js: js.f?.(n), calls };
  };
  const cases: readonly (readonly [string, string, number, readonly number[]])[] = [
    [
      "an upper-case function value is no constructor: it runs at its call",
      `let Make = (x: number) => let saved = note(x) in (y: number) => saved + y
export let f = (n: number) => let alias = Make in let p = alias(n) in let i = note(0) in p(1) + i`,
      5,
      [5, 0],
    ],
    [
      "a constructor value joins no earlier local group",
      `type Box = | Box(number)
let mk = (x: number) => Box(x + 1)
export let f = (n: number) => let g = (x: number) => mk(x) in let mk = Box in switch g(n) { | Box(v) => v }`,
      5,
      [],
    ],
    [
      "a moved generic lambda keeps two local groups apart",
      `export let f = (n: number) =>
  let step = (x: number) => x + 1 in
  let v = n in
  let id = (x: number) => x in
  let g = (x: number) => step(id(x)) in
  let id = x => x in
  let step = (x: number) => x + 100 in
  g(v) + id(v)`,
      1,
      [],
    ],
    [
      "a generic lambda that starts a second group still moves to top level",
      `export let f = (n: number) =>
  let id = (x: number) => x + 1 in
  let g = (x: number) => id(x) in
  let id = x => x in
  g(n) + Str.length(id("ab")) + id(n)`,
      3,
      [],
    ],
    [
      "a parameter, a pattern and a loop name hide a local of that name",
      `export let f = (n: number) =>
  let x = n * 10 in
  let g = (x: number) => x + 1 in
  let y = switch Some(2) { | Some(x) => x | None => x } in
  let z = loop (x = 0) { x >= 3 ? x : recur(x + 1) } in
  let x = x + 1 in
  g(n) + y + z + x`,
      4,
      [],
    ],
    [
      "a lazy switch pulls only the cells an arm needs",
      "export let f = (n: number) => switch @{note(1), note(2)} { | @{a, ..._} => a + n | _ => 0 }",
      0,
      [1],
    ],
    [
      "a spread computes when a pull reaches it",
      "export let f = (n: number) => let xs = @{1, ...fromArray([note(n)])} in n",
      7,
      [],
    ],
    [
      "the arms and the rest of one lazy switch share its cells",
      `export let f = (n: number) => switch @{note(n), note(n + 1), note(n + 2)} {
  | @{0, ..._} => 0
  | @{x, ...r} => x + Array.length(toArray(r))
  | _ => -1
}`,
      7,
      [7, 8, 9],
    ],
  ];
  test.each(cases)("%s", (_, src, n, calls) => {
    const got = run(src, n);
    expect(got.wasm).toEqual(got.js);
    expect(got.calls).toEqual([...calls]);
  });
});

describe("Task externs and conversions (PR #259 review)", () => {
  const fetchExt = `extern fetch : number -> Task<number, string> = "app:net" "fetch"\n`;
  const run = async (src: string, name: string) => {
    const mod = wasmModule(bytesOf(`${fetchExt}${src}`));
    const fetch = (n: number) => async () => ({ _tag: "Ok", value: n * 10 });
    const ex = new WebAssembly.Instance(mod, { ...wasmImports(mod), "app:net": { fetch } })
      .exports as Record<string, AnyFn>;
    return await ex[name]?.();
  };

  test("a pipe into a Task extern calls it", async () => {
    expect(await run("export let t = () => 2 |> fetch |> Task.run", "t")).toEqual({
      _tag: "Ok",
      value: 20,
    });
  });

  test("a parameter that shadows a Task extern is a plain local", async () => {
    const src =
      "export let f = (fetch: number) => fetch + 1\nexport let t = () => Task.run(fetch(3))";
    expect(await run(src, "t")).toEqual({ _tag: "Ok", value: 30 });
  });

  test("a show the helpers reject stays a diagnostic next to a Task of its type", () => {
    const result = compileWasmSyncWith(
      "type R = { a: number, b?: number }\nlet r : R = { a: 1, b: 2 }\nexport let a = () => Task.run(Task.of([1]))\nexport let s = () => show(r)",
      opts,
    );
    const messages = result._tag === "Err" ? result.error.map((d) => d.message) : [];
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("wasm: unsupported show of this type");
  });
});

describe("functions cross to JS and back (ADR 0296)", () => {
  // One source on both backends. `drive` calls the exports as a JS program does.
  type Exports = Record<string, AnyFn>;
  type Fns = Record<string, AnyFn>;
  const fnsOf = (v: unknown) => v as Fns;
  const both = (code: string, names: string, drive: (x: Exports) => unknown): void => {
    const mod = new WebAssembly.Module(bytesOf(code));
    const wasm = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Exports;
    const onJs = compileAndEval(code.replaceAll("export let", "let"), `{ ${names} }`) as Exports;
    const want = drive(onJs);
    expect(want).toBeDefined();
    expect(drive(wasm)).toEqual(want);
  };

  test("an export takes a function, called as on JS", () => {
    both(
      `export let two = (f: number -> string -> string) => f(1, "a") ++ f(2, "b")
export let none = (f: () -> number) => f() + 1
export let steps = (f: number -> () -> bool) => f(1)() ? 1 : 0
export let late = (f: () -> number -> number) => f()(2)
export let each = (xs: [number], f: number -> ()) => xs |> map(f) |> Array.length`,
      "two, none, steps, late, each",
      (x) => {
        const seen: unknown[] = [];
        const note = (...args: unknown[]) => seen.push(args);
        const out = [
          x.two?.((n: number, s: string) => `${n}${s};`),
          x.none?.((...args: unknown[]) => args.length + 40),
          x.steps?.((n: number) => () => n === 1),
          x.late?.(() => (n: number) => n * 10),
          x.each?.([1, 2, 3], note),
        ];
        return [out, seen];
      },
    );
  });

  // The JS backend calls `f(7)` and needs a curried `f`; wasm waits for the rest.
  test("a function that gets its arguments one at a time gets them together", () => {
    const mod = new WebAssembly.Module(
      bytesOf(
        'export let part = (f: number -> string -> string) => let g = f(7) in g("x") ++ g("y")',
      ),
    );
    const { part } = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Exports;
    expect(part?.((n: number, s: string) => `${n}${s};`)).toBe("7x;7y;");
  });

  test("an export gives a function, called with its arguments together or apart", () => {
    both(
      `type Pt = { x: number, y: number }
let sum3 = (a: number, b: number, c: number) => a * 100 + b * 10 + c
export let adder = (n: number) => { run: (a: number, b: number) => sum3(n, a, b), tag: "t" }
export let steps = (n: number) => [x => x + n, x => x * n]
export let moved = (dx: number) => { move: (p: Pt) => { ...p, x: p.x + dx } }
export let hit = (o: Option<number -> number>) => switch o { | Some(f) => f(4) | None => 0 }`,
      "adder, steps, moved, hit",
      (x) => {
        const made = fnsOf(x.adder?.(1));
        const fs = x.steps?.(3) as AnyFn[];
        const moved = fnsOf(x.moved?.(5));
        return [
          made.run?.(2, 3),
          fnsOf({ rest: made.run?.(2) }).rest?.(3),
          made.tag,
          fs.map((f) => f(7)),
          [10, 20].map(fs[0] as (n: number) => unknown),
          moved.move?.({ x: 1, y: 2 }),
          x.hit?.({ _tag: "Some", value: (n: number) => n + 1 }),
          x.hit?.({ _tag: "None" }),
        ];
      },
    );
  });

  test("a listener that is added is the one that is removed", () => {
    const code = `extern type Target
extern add : Target -> string -> (number -> ()) -> () = send "add"
extern drop : Target -> string -> (number -> ()) -> () = send "drop"
extern log : Target -> number -> () = send "log"
export let listen = (t: Target, k: number) =>
  let run = (n: number) => log(t, n * k) in
  let _ = add(t, "tick", run) in { stop: () => drop(t, "tick", run) }
export let on = (t: Target, run: number -> ()) => add(t, "tick", run)
export let off = (t: Target, run: number -> ()) => drop(t, "tick", run)`;
    both(code, "listen, on, off", (x) => {
      const runs = new Set<AnyFn>();
      const seen: unknown[] = [];
      const target = {
        add: (_: string, f: AnyFn) => runs.add(f),
        drop: (_: string, f: AnyFn) => runs.delete(f),
        log: (n: number) => seen.push(n),
      };
      const own: AnyFn = (n) => seen.push(["own", n]);
      const fire = (n: number) => {
        for (const f of [...runs]) f(n, "more", "arguments");
      };
      const made = fnsOf(x.listen?.(target, 2));
      x.on?.(target, own);
      const same = runs.has(own);
      fire(1);
      made.stop?.();
      fire(2);
      x.off?.(target, own);
      fire(3);
      return [seen, same, runs.size];
    });
  });

  test("a function goes through the module as itself", () => {
    const code = `export let keep = (f: number -> number) => { f }
export let same = (n: number) => { f: (x: number) => x + n }`;
    both(code, "keep, same", (x) => {
      const mine = (n: number) => n + 1;
      const kept = (g: unknown) => fnsOf(x.keep?.(g)).f;
      const own = fnsOf(x.same?.(1)).f;
      return [kept(mine) === mine, kept(own) === own, own?.(4)];
    });
  });

  test("an exception of the host goes through, and try holds it", () => {
    const code = `extern call : (number -> number) -> number -> Result<number, HostError> = try global "Reflect" "zzCall"
export let run = (f: number -> number) => f(1)
export let safe = (f: number -> number) => switch call(f, 2) { | Ok(n) => n | Err(e) => Str.length(e.message) }`;
    Reflect.set(Reflect, "zzCall", (f: AnyFn, n: number) => f(n));
    try {
      both(code, "run, safe", (x) => {
        const boom = () => {
          throw new Error("boom");
        };
        let thrown = "";
        try {
          x.run?.(boom);
        } catch (e) {
          thrown = (e as Error).message;
        }
        return [thrown, x.safe?.(boom), x.safe?.((n: number) => n * 3)];
      });
    } finally {
      Reflect.deleteProperty(Reflect, "zzCall");
    }
  });

  test.each(["location", "storage"])("packages/web/%s.mochi compiles", async (name) => {
    const url = `packages/web/${name}.mochi`;
    const built = await buildWasmWith(repoPath(import.meta.url, url), opts);
    expect(built._tag).toBe("Ok");
  });

  test("a function of string to Result crosses when the program has no Task", () => {
    both(
      `export let read = (f: string -> Result<number, string>) => switch f("k") { | Ok(n) => n | Err(e) => Str.length(e) }`,
      "read",
      (x) => [
        x.read?.(() => ({ _tag: "Ok", value: 3 })),
        x.read?.((k: string) => ({ _tag: "Err", error: `${k}!!` })),
      ],
    );
  });
});

describe("JSX and callbacks cross to JS (ADR 0228)", () => {
  // `h` renders a component by calling it, so a component tag crosses as a
  // JS function and its props come back as a record.
  const h = (t: unknown, p: unknown, c: unknown): unknown =>
    typeof t === "function" ? (t as AnyFn)(p) : { t, p, c };
  const run = (src: string, name: string, ...args: unknown[]): [unknown, unknown] => {
    const mod = wasmModule(bytesOf(src));
    const imports = {
      ...wasmImports(mod),
      preact: { h } as unknown as WebAssembly.ModuleImports,
      "app:host": {
        twice: (f: AnyFn, x: unknown) => `${String(f(x))}/${String(f(x))}`,
      } as unknown as WebAssembly.ModuleImports,
    };
    const ex = new WebAssembly.Instance(mod, imports).exports as Record<string, AnyFn>;
    const js = compileAndEval(src.replaceAll("export let", "let"), name, {
      $h: h,
      twice: imports["app:host"].twice,
    }) as AnyFn;
    return [ex[name]?.(...args), js(...args)];
  };
  test("an element tree with a component, text and number children", () => {
    const src = `extern type VNode
extern h : a -> b -> c -> VNode = "preact" "h"
type ButtonProps = { kind: string, label: string }
let Button = (props: ButtonProps) =>
  <button className={props.kind} disabled={props.kind == "off"}>{props.label}</button>
let ui = { Button }
export let app = (n: number) =>
  <div className="card" tabIndex={n}>
    <h1 className="title">{"Count \${show(n)}"}</h1>
    <Button kind="primary" label="Click me" />
    <ui.Button kind="off" label="No" />
    It's {n} &amp; counting
    {n}
  </div>`;
    for (const n of [0, 3, -1.5]) {
      const [wasm, js] = run(src, "app", n);
      expect(wasm).toEqual(js);
    }
  });
  test("a child whose branches are text, a number or markup (ADR 0271)", () => {
    const src = `extern type VNode
extern h : a -> b -> c -> VNode = "preact" "h"
type Row = | Empty | Count(number) | Named(string)
let cell = (row: Row, on: bool) => <td>{switch row {
  | Empty => ""
  | Count(n) => on ? n : <i>{n}</i>
  | Named(s) => <b>{s}</b>
}}</td>
export let app = (n: number, s: string) =>
  <tr>
    {n > 1 ? "" : <b>x</b>}
    {n > 1 ? n : <b>x</b>}
    {n > 1 ? s : n}
    {n > 5 ? <i /> : n > 1 ? s : 7}
    {n > 5 ? 1 : n > 1 ? 2 : <b>x</b>}
    {n > 5 ? 1 : switch n { | 3 => <b>x</b> | m => m }}
    {cell(Empty, true)}
    {cell(Count(n), n > 1)}
    {cell(Count(2), false)}
    {cell(Named(s), true)}
  </tr>`;
    for (const n of [0, 3, 9]) {
      const [wasm, js] = run(src, "app", n, "text");
      expect(wasm).toEqual(js);
    }
  });
  test("a child with a number or a variant of the module in its branches", () => {
    const src = `type VNode = | N(number)
extern h : a -> b -> c -> VNode = "preact" "h"
export let cond = (n: number) => <p>{n > 0 ? n : N(n)}</p>
export let sw = (n: number) => <p>{switch n { | 0 => N(n) | _ => n }}</p>`;
    expect(compileWasmSyncWith(src, opts)._tag).toBe("Ok");
  });
  // The other branch gives a member, so the node has the type of the union (ADR 0316).
  test("a union in a conditional with a number is its value, not NaN", () => {
    const src = `let f = (c: bool, x: string | number) => c ? 1 : x
export let out = (n: number) => show(f(false, "a")) ++ show(f(true, n))`;
    const [wasm, js] = run(src, "out", 4);
    expect(wasm).toBe('"a"1');
    expect(js).toBe(wasm);
  });
  test("a closure and a record at type-variable extern parameters", () => {
    const src = `extern twice : a -> b -> string = "app:host" "twice"
type P = { x: number, tag: string }
export let out = (n: number) => twice((p: P) => p.x * 2, { x: n, tag: "t" }) ++ twice((s: string) => s ++ "!", "a")`;
    const [wasm, js] = run(src, "out", 4);
    expect(wasm).toBe("8/8a!/a!");
    expect(js).toBe(wasm);
  });
});

describe("user FFI externs (ADR 0216)", () => {
  // Each program runs on wasm with `host` as module "app:host", and its `out`
  // export must equal `want`.
  const calls: unknown[] = [];
  const host = {
    tick: (...a: unknown[]) => {
      calls.push(a.length);
    },
    id: (x: unknown) => x,
    rate: 2.5,
    on: true,
    label: "abc",
    origin: { x: 3, y: 4 },
  };
  const out = (src: string): unknown => {
    const mod = wasmModule(bytesOf(src));
    // An externref global takes any JS value; TypeScript's `ImportValue` does not say so.
    const imports = {
      ...wasmImports(mod),
      "app:host": host as unknown as WebAssembly.ModuleImports,
    };
    const ex = new WebAssembly.Instance(mod, imports).exports as Record<string, AnyFn>;
    return ex.out?.();
  };
  const cases: readonly (readonly [string, string, unknown])[] = [
    [
      "get on a host value",
      'extern len : string -> number = get "length"\nexport let out = () => len("abcd")',
      4,
    ],
    [
      "set on a record writes it in place, as JS does",
      `type P = { name: string, n: number }
extern setName : P -> string -> () = set "name"
extern getName : P -> string = get "name"
let p = { name: "a", n: 1 }
let done = setName(p, "b")
export let out = () => getName(p) ++ show(p.n)`,
      "b1",
    ],
    [
      "send with arguments and new on a global class",
      `extern type Date
extern date : number -> Date = new "Date"
extern addMs : Date -> number -> number = send "setTime"
extern time : Date -> number = send "getTime"
let d = date(5)
let moved = addMs(d, 9)
export let out = () => time(d)`,
      9,
    ],
    [
      "==, compare and show on an extern type run the runtime's (ADR 0219)",
      `extern type Date
extern date : number -> Date = new "Date"
let a = date(5)
let b = date(5)
let flag = x => x ? "t" : "f"
export let out = () => flag(a == b) ++ flag(a == a) ++ show(compare(a, b)) ++ flag(show(a) == show(b))`,
      "tt0t",
    ],
    [
      "== and compare on a record that holds an extern type (ADR 0219)",
      `extern type Date
extern date : number -> Date = new "Date"
type W = { d: Date, n: number }
let a: W = { d: date(5), n: 1 }
let b: W = { d: date(5), n: 2 }
export let out = () => (a == a ? 10 : 0) + (a == b ? 100 : 0) + compare(a, b)`,
      9,
    ],
    [
      "a union of extern types alone is a host value (ADR 0219)",
      `extern type A
extern type B
extern mkA : number -> A = new "Date"
let f = (x: A | B) => x == x ? 1 : 0
export let out = () => f(mkA(1))`,
      1,
    ],
    [
      "show as a value on an extern type (ADR 0219)",
      `extern type Label
extern label : number -> Label = new "Number"
let render = (f: Label -> string, l: Label) => f(l)
export let out = () => render(show, label(3))`,
      "3",
    ],
    [
      "variadic and get_index",
      `extern max : [number] -> number = variadic "Math" "max"
extern at : [number] -> string -> number = get_index
export let out = () => max([3, 8, 1]) + at([4, 5], "1")`,
      13,
    ],
    [
      "a unit parameter is no JS argument and a unit result is unit",
      `extern tick : () -> () = "app:host" "tick"
export let out = () => let t = tick() in let u = tick() in t == u ? 1 : 0`,
      1,
    ],
    [
      "a value extern of each rep reads the host's value",
      `extern rate : number = "app:host" "rate"
extern on : bool = "app:host" "on"
extern label : string = "app:host" "label"
type Pt = { x: number, y: number }
extern origin : Pt = "app:host" "origin"
extern max : number = global "Number" "MAX_SAFE_INTEGER"
export let out = () => (on ? rate : 0) + Str.length(label) + origin.x + origin.y + (max > 1 ? 1 : 0)`,
      2.5 + 3 + 7 + 1,
    ],
    [
      "a type variable converts by the rep at each call",
      `extern id<A> : A -> A = "app:host" "id"
export let out = () => id(2) + Str.length(id("abc")) + (id(true) ? 10 : 0)`,
      15,
    ],
  ];
  test.each(cases)("%s", (_, src, want) => {
    expect(out(src)).toEqual(want);
  });

  test("a unit argument does not reach the host", () => {
    calls.length = 0;
    out(`extern tick : () -> () = "app:host" "tick"\nexport let out = () => let t = tick() in 1`);
    expect(calls).toEqual([0]);
  });
});

describe("mixed unions (ADR 0217)", () => {
  // A union of more than one base type is a JS value: each member boxes into
  // it, and it stands for a member as on JS.
  const run = (code: string): unknown => {
    const mod = wasmModule(bytesOf(code));
    return (
      new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>
    ).out?.();
  };
  test.each([
    [
      "a closure and a number",
      `let apply = (arg: number | (number -> number)) => 1\nexport let out = () => apply(x => x + 1) + apply(2)`,
      2,
    ],
    [
      "a bool as a JS value",
      `let k = (x: number | bool) => x\nexport let out = () => k(true)`,
      true,
    ],
    [
      "a string as a JS value",
      `let k = (x: number | string) => x\nexport let out = () => k("s")`,
      "s",
    ],
    [
      "a literal union is its base",
      `type Tone = "a" | "b"\nlet f = (t: Tone) => t == "a" ? 1 : 2\nexport let out = () => f("b")`,
      2,
    ],
    [
      "a branch that gives a member",
      `let f = (o: Option<number | string>) => switch o { | None => 0 | Some(v) => v }\nlet g = (b: bool, v: number | string) => b ? v : 7\nexport let out = () => [f(None), f(Some("s")), g(true, "t"), g(false, "t")]`,
      [0, "s", "t", 7],
    ],
    [
      "a function that takes the union",
      `let f = (x: number | string) => "\${x}!"\nlet each = (g: string -> string) => g("z")\nexport let out = () => each(f)`,
      "z!",
    ],
    [
      "a record from an array",
      `let f = (x: number | string) => "\${x}!"\nlet items = [{ id: "a" }, { id: "b" }]\nexport let out = () => map(item => f(item.id), items)`,
      ["a!", "b!"],
    ],
    [
      "a field of a record",
      `type P = { a: number | string }\nlet get = (p: P) => p.a\nexport let out = () => get({ a: 5 })`,
      5,
    ],
    [
      "a smaller union",
      `let f = (x: number | string | bool) => x\nlet g = (x: "auto" | number) => f(x)\nexport let out = () => [g("auto"), g(3)]`,
      ["auto", 3],
    ],
    [
      "a call in tail position boxes its result",
      `let n = (x: number) => x + 1\nlet k : number -> (number | string) = x => n(x)\nexport let out = () => k(1)`,
      2,
    ],
    [
      "a record as its JS value",
      `type P = { a: number }\nlet keep = (x: number | P) => x\nlet p: P = { a: 1 }\nexport let out = () => keep(p)`,
      { a: 1 },
    ],
    [
      "a top-level function named compare",
      `let id = (x: number | string) => x\nlet compare = (x: number | string) => 7\nexport let out = () => compare(id(1))`,
      7,
    ],
  ])("%s", (_, code, want) => {
    expect(run(code)).toEqual(want);
  });
  test.each([
    [
      "an array",
      `export let out = () => let xs : [string | number] = [1, 2] in Array.length(xs) == 2 ? xs : []`,
      [1, 2],
    ],
    [
      "an option",
      `let f = (o: Option<string | number>) => switch o { | None => "none" | Some(v) => "\${v}!" }\nexport let out = () => let x : Option<string | number> = Some(3) in f(x) ++ f(Some(4)) ++ f(None)`,
      "3!4!none",
    ],
    [
      "a value with a name",
      `let f = (xs: [string | number]) => map((x: string | number) => "\${x}!", xs)\nlet ns = [1, 2]\nexport let out = () => f(ns) ++ f(["a"])`,
      ["1!", "2!", "a!"],
    ],
    [
      "an array in an array",
      `let f = (xs: [[string | number]]) => Array.flatMap(x => x, xs)\nlet ns = [[1], [2, 3]]\nexport let out = () => f(ns)`,
      [1, 2, 3],
    ],
    [
      "a field of a record",
      `type P = { a: [number | string] }\nlet get = (p: P) => p.a\nlet p = { a: [5] }\nexport let out = () => get(p)`,
      [5],
    ],
    [
      "records in an array",
      `type P = { a: number | string }\nlet f = (ps: [P]) => map(p => p.a, ps)\nlet ps = [{ a: 1 }, { a: 2 }]\nexport let out = () => f(ps)`,
      [1, 2],
    ],
    [
      "a tuple",
      `let f = (p: (string | number, bool)) => let (a, b) = p in b ? a : 0\nlet p = (7, true)\nexport let out = () => f(p)`,
      7,
    ],
    [
      "a result",
      `let f = (r: Result<string | number, string>) => switch r { | Ok(v) => v | Err(e) => e }\nlet r : Result<number, string> = Ok(7)\nexport let out = () => f(r)`,
      7,
    ],
    [
      "a branch",
      `let ns = [1]\nlet f = (b: bool, xs: [string | number]) => b ? xs : ns\nexport let out = () => f(true, ["a"]) ++ f(false, [])`,
      ["a", 1],
    ],
    [
      "a result of a function",
      `let ns = [1]\nlet f : bool -> [string | number] = b => b ? ns : []\nexport let out = () => f(true)`,
      [1],
    ],
    [
      "a function for a member",
      `let each = (g: string -> string) => g("z")\nlet f = (x: number | string) => "\${x}!"\nlet g = f\nexport let out = () => each(g)`,
      "z!",
    ],
    [
      "a loop",
      `let ns = [1]\nlet f = (xs: [string | number]) => loop (acc = xs, i = 0) { i == 1 ? acc : recur(ns, i + 1) }\nexport let out = () => f(["a"])`,
      [1],
    ],
    [
      "a payload",
      `type T = Box(items: [string | number])\nlet ns = [1]\nexport let out = () => switch Box(ns) { | Box(xs) => xs }`,
      [1],
    ],
    [
      "a function value",
      `let f = (xs: [string | number]) => Array.length(xs)\nlet call = (g: [string | number] -> number, ns: [number]) => g(ns)\nexport let out = () => call(f, [1, 2])`,
      2,
    ],
    [
      "an empty array",
      `let f = (xs: [string | number]) => xs\nlet ns = Array.filter(n => n > 5, [1])\nexport let out = () => f(ns)`,
      [],
    ],
    [
      "an option in a field",
      `let f = (p: { o: Option<string | number> }) => p.o\nlet p = { o: Some(1) }\nexport let out = () => switch f(p) { | None => "none" | Some(x) => "\${x}!" }`,
      "1!",
    ],
    [
      "an optional field",
      `type P = { a?: string | number }\nlet f = (p: P) => p.a\nlet p = { a: 1 }\nexport let out = () => switch f(p) { | None => "none" | Some(x) => "\${x}!" }`,
      "1!",
    ],
  ])("%s that holds a member (ADR 0318)", (_, code, want) => {
    expect(run(code)).toEqual(want);
  });
  test("a loop takes a member for a union", () => {
    const code = `let f = (u: string | number) => loop (x = u, i = 0) { i == 1 ? x : recur(5, i + 1) }\nexport let out = () => f("a")`;
    expect(run(code)).toBe(5);
  });
  test.each([
    ["Map", `Map<string, string | number>`, `#{ "a": 1 }`],
    ["Set", `Set<string | number>`, `Set.fromArray([1, 2])`],
    ["List", `List<string | number>`, `@{ 1, 2 }`],
    ["Set in an array", `[Set<string | number>]`, `[Set.fromArray([1])]`],
  ])("a %s that holds a member is a diagnostic (ADR 0318)", (_, ty, value) => {
    const code = `let f = (m: ${ty}) => 1\nlet m = ${value}\nexport let out = () => f(m)`;
    const result = compileWasmSyncWith(code, opts);
    expect(result._tag === "Err" ? result.error.map((e) => e.message) : []).toEqual([
      "wasm: unsupported 'Set', 'Map' or 'List' of a type that only fits the expected one",
    ]);
  });
  test.each([
    [
      "== and != as the runtime's eq",
      `let h = (a: number | string, b: number | string) => a == b\nlet n = (a: number | string, b: number | string) => a != b\nexport let out = () => [h(1, 1), h(1, "1"), h("a", "a"), n(1, 2)]`,
      [true, false, true, true],
    ],
    [
      "== on records as structural eq",
      `type P = { a: number }\nlet h = (a: number | P, b: number | P) => a == b\nlet p: P = { a: 1 }\nlet q: P = { a: 1 }\nexport let out = () => h(p, q)`,
      1,
    ],
    [
      "compare as the runtime's compare",
      `let c = (a: number | string, b: number | string) => compare(a, b)\nexport let out = () => [c(1, 2), c("b", "a"), c(3, 3)]`,
      [-1, 1, 0],
    ],
    [
      "show as the runtime's show",
      `type P = { a: number }\nlet k = (x: number | string | bool | P) => show(x)\nlet p: P = { a: 1 }\nexport let out = () => [k(1), k("s"), k(true), k(p)]`,
      ["1", '"s"', "true", "{ a: 1 }"],
    ],
    [
      "== and compare on a record that holds a mixed union",
      `type R = { v: number | string }\nlet a: R = { v: 1 }\nlet b: R = { v: "x" }\nexport let out = () => (a == a ? 10 : 0) + (a == b ? 100 : 0) + compare(a, b)`,
      // `1` is before `"x"` (ADR 0328).
      9,
    ],
    [
      "show as a value on a mixed union",
      `let render = (f: (number | string) -> string, x: number | string) => f(x)\nexport let out = () => render(show, 1) ++ render(show, "s")`,
      '1"s"',
    ],
    [
      "an interpolation hole as a JS template's",
      `let t = (x: number | string) => "v=\${x}!"\nexport let out = () => [t(1), t("s")]`,
      ["v=1!", "v=s!"],
    ],
  ])("%s (ADR 0218)", (_, code, want) => {
    expect(run(code)).toEqual(want);
  });
  // A generic helper sees only a value, not whether it is a string or a union's.
  test.each<[string, string, unknown]>([
    [
      "Set",
      `let s = Set.fromArray([one, text, x, one, zero, nan, nan])\nlet out = (Set.toArray(s), Set.has(one, s), Set.has(nan, s), Set.has(two, s))`,
      [[1, "1", "x", 0, Number.NaN], true, true, false],
    ],
    [
      "Map",
      `let m = Map.set(zero, 4, Map.fromEntries([(one, 1), (text, 2), (one, 3)]))\nlet out = (Map.keys(m), Map.get(one, m), Map.get(text, m), Map.has(x, m))`,
      [[1, "1", 0], { _tag: "Some", value: 3 }, { _tag: "Some", value: 2 }, false],
    ],
    [
      "the order of the members does not change a Set",
      `let out = [Set.fromArray([one, nan]) == Set.fromArray([nan, one]), Set.fromArray([one]) == Set.fromArray([text])]`,
      [true, false],
    ],
    [
      "contains and dedupe",
      `let xs = [one, text, one, x]\nlet out = (Array.contains(text, xs), Array.contains(two, xs), Option.contains(one, Some(text)), Array.dedupe(xs), Array.dedupeBy(k => k, xs))`,
      [true, false, false, [1, "1", "x"], [1, "1", "x"]],
    ],
    [
      "sort",
      `let out = (Array.sort([two, one, zero]), Array.sortBy(k => k, [x, text]))`,
      [
        [-0, 1, 2],
        ["1", "x"],
      ],
    ],
    [
      "a sort in each order of the elements (ADR 0328)",
      `let a: number | string = 3\nlet b: number | string = "2"\nlet c: number | string = "10"\nlet out = [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]] |> map(xs => Array.sort(xs))`,
      Array.from({ length: 6 }, () => [3, "10", "2"]),
    ],
    [
      "a string pattern",
      `let f = (k: number | string) => switch k { | "x" => 1 | "1" => 2 | _ => 3 }\nlet out = [f(one), f(text), f(x)]`,
      [3, 2, 1],
    ],
  ])("%s takes a mixed union, as on JS (ADR 0218)", (_, code, want) => {
    const names = { one: "1", two: "2", zero: "-0", nan: "0 / 0", text: '"1"', x: '"x"' };
    const src = `${Object.entries(names)
      .map(([name, value]) => `let ${name}: number | string = ${value}`)
      .join("\n")}\n${code}`;
    expect(compileAndEval(src, "out")).toEqual(want);
    expect(run(src.replace("let out = ", "export let out = () => "))).toEqual(want);
  });
  test("an ordering operator refuses a mixed union, with one diagnostic", () => {
    const result = compileWasmSyncWith(
      `let h = (a: number | string) => a < a\nexport let out = () => h(1)`,
      opts,
    );
    expect(result._tag).toBe("Err");
    if (result._tag === "Err") {
      expect(result.error).toHaveLength(1);
      expect(result.error[0]?.message).toContain("cannot unify number | string with number");
    }
  });
});

describe("Map and Set look up through a hash index (ADR 0221)", () => {
  test("large folds, computed and repeated literal keys, NaN and -0 agree", () => {
    const mod = wasmModule(
      bytesOf(`let big = (n: number) => Array.range(0, n) |> Array.reduce((m, i) => Map.set("k\${show(i)}", i, m), Map.empty)
export let hit = (n: number) => Map.get("k\${show(n - 1)}", big(n)) |> Option.unwrapOr(-1)
export let deleted = (n: number) => let m = Map.delete("k0", big(n)) in Map.size(m) * 10 + (Map.has("k0", m) ? 1 : 0) + (Map.has("k1", m) ? 2 : 0)
export let lit = (n: number) => let m = #{n: 1, 2: 2, n: 3} in Map.size(m) * 10 + (Map.get(n, m) |> Option.unwrapOr(0))
export let zero = (n: number) => Map.get(0, #{-0: n}) |> Option.unwrapOr(0)
export let nan = (n: number) => Set.size(Set.fromArray([0 / 0, 0 / 0, n, n, (1, 2) == (1, 2) ? 1 : 0]))
export let tuples = (n: number) => Map.size(Map.set((1, n), 1, Map.set((1, n), 2, Map.set((2, n), 3, Map.empty))))`),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    expect(ex.hit?.(3000)).toBe(2999);
    expect(ex.deleted?.(600)).toBe(5992);
    expect(ex.lit?.(7)).toBe(23);
    expect(ex.zero?.(5)).toBe(5);
    expect(ex.nan?.(4)).toBe(3);
    expect(ex.tuples?.(9)).toBe(2);
  });

  // Tuple keys share one collision list, so a delete that rebuilt the index
  // copied it once per key: draining N keys took O(N³) copies (over 30 s
  // here for 6,000 keys, against well under 1 s).
  test("deleting every key of a large tuple-keyed map or set stays linear", () => {
    const mod = wasmModule(
      bytesOf(`let keys = (n: number) => Array.range(0, n) |> map(i => (i, i))
let big = (n: number) => keys(n) |> Array.reduce((m, k) => Map.set(k, Map.size(m), m), Map.empty)
export let drain = (n: number) =>
  let m = keys(n) |> Array.reduce((m, k) => Map.delete(k, m), big(n)) in
  let s = keys(n) |> Array.reduce((s, k) => Set.delete(k, s), Set.fromArray(keys(n))) in
    Map.size(m) * 10 + Set.size(s)
export let shifted = (n: number) =>
  let m = Map.delete((3, 3), Map.delete((0, 0), big(n))) in
    Map.size(m) * 1000 + (Map.get((n - 1, n - 1), m) |> Option.unwrapOr(-1)) + (Map.has((3, 3), m) ? 0.5 : 0)
export let strShifted = (n: number) =>
  let m = Map.delete("k0", Array.range(0, n) |> Array.reduce((m, i) => Map.set("k\${show(i)}", i, m), Map.empty)) in
  let m2 = Map.set("new", -5, m) in
    (Map.get("k\${show(n - 1)}", m2) |> Option.unwrapOr(-1)) + (Map.get("new", m2) |> Option.unwrapOr(0)) * 10000
export let kept = (n: number) =>
  let a = Set.fromArray(keys(n)) in
  let b = Set.fromArray(keys(n) |> Array.filter(k => switch k { | (i, _) => i % 2 == 0 })) in
  let i = Set.intersect(a, b) in
  let d = Set.diff(a, b) in
    Set.size(i) * 10000 + Set.size(d) + (Set.has((2, 2), i) ? 0.25 : 0) + (Set.has((1, 1), d) ? 0.5 : 0)`),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    expect(ex.drain?.(6000)).toBe(0);
    expect(ex.shifted?.(50)).toBe(48 * 1000 + 49);
    expect(ex.strShifted?.(600)).toBe(599 - 50000);
    expect(ex.kept?.(1000)).toBe(500 * 10000 + 500 + 0.75);
  }, 10000);

  // "a" and "\u8061" differ by 0x8000, so the two keys share 15 hash bits
  // and split three trie levels deep. A delete that empties a branch drops
  // it, so churn does not leave dead branches for each delete to copy.
  test("set-then-delete churn keeps a map's index small", () => {
    const mod = wasmModule(
      bytesOf(`let step = (m, j: number) =>
  let a = "k\${show(j)}a" in
  let b = "k\${show(j)}\u8061" in
    Map.delete(b, Map.delete(a, Map.set(b, j, Map.set(a, j, m))))
export let churn = (n: number) =>
  let m = Array.range(0, n) |> Array.reduce(step, Map.empty) in
    Map.size(m) * 100 + (Map.get("z", Map.set("z", 7, m)) |> Option.unwrapOr(0))`),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    // Over 10 s here with dead branches kept, against well under 1 s.
    expect(ex.churn?.(8000)).toBe(7);
  }, 10000);

  // With the JS String Builtins, `length` traps on a value that is not a
  // string, and a host value or a mixed union's value has the string rep.
  test("a host value or a mixed union key does not trap the string hash", () => {
    const mod = wasmModule(
      bytesOf(`extern type Date
extern date : number -> Date = new "Date"
let one = (x: number | string) => Set.size(Set.fromArray([x]))
export let out = (n: number) => Set.size(Set.fromArray([date(n)])) * 100 + one(n) * 10 + one("a")`),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    expect(ex.out?.(5)).toBe(111);
  });

  // A map literal's entries are synthetic tuples of the literal's entry type,
  // so a union value field must take each value boxed.
  test("a map literal with a union value type fits each entry value", () => {
    const code = `let computed = (v: number | string, n: number) => #{n: v, n + 1: n}
let literal = (v: number | string, n: number) => #{1: v, 2: n}
let has = (v: number | string, n: number) => Map.has(n + 1, computed(v, n)) && Map.has(2, literal(v, n))
export let out = (n: number) => Map.size(computed(n, n)) * 100 + Map.size(literal("a", n)) * 10 + (has(n, n) ? 1 : 0)`;
    const mod = wasmModule(bytesOf(code));
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    const js = compileAndEval(code.replaceAll("export let", "let"), "{ out }") as Record<
      string,
      NumFn
    >;
    expect(ex.out?.(4)).toBe(221);
    expect(js.out?.(4)).toBe(221);
  });

  // A map literal with a key that is not a primitive literal goes through
  // `_Map_fromEntries` on JS, so equal tuple keys merge on both backends
  // (docs/semantics.md, ADR 0221).
  test("a repeated tuple key in a map literal merges on wasm and JS", () => {
    const code = `export let out = (n: number) => Map.size(#{(1, n): 1, (1, n): 2})`;
    const mod = wasmModule(bytesOf(code));
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    const js = compileAndEval(code.replaceAll("export let", "let"), "{ out }") as Record<
      string,
      NumFn
    >;
    expect(ex.out?.(3)).toBe(1);
    expect(js.out?.(3)).toBe(1);
  });

  test("tuple, record, variant and array keys hash by structure (ADR 0222)", () => {
    const mod = wasmModule(
      bytesOf(`type Pt = | P(number, number) | Q
export let tup = (n: number) => let m = Array.range(0, n) |> Array.reduce((m, i) => Map.set((i % 10, floor(i / 10), "s"), i, m), Map.empty) in Map.get((3, 4, "s"), m) |> Option.unwrapOr(-1)
export let rec = (n: number) => let m = Array.range(0, n) |> Array.reduce((m, i) => Map.set({ x: i, y: -0, b: i > 5 }, i, m), Map.empty) in Map.get({ x: 7, y: 0, b: true }, m) |> Option.unwrapOr(-1)
export let vs = (n: number) => Set.size(Set.fromArray([P(1, n), P(1, n), Q, Q, P(2, n)]))
export let arrs = (n: number) => Set.size(Set.fromArray([[n], [n], [n, 1]]))
export let bulk = (n: number) => (Set.has((1, n), Set.diff(Set.fromArray([(0, n), (1, n)]), Set.fromArray([(0, n)]))) ? 1 : 0) + (Set.has({ x: n }, Set.intersect(Set.fromArray([{ x: 0 }, { x: n }]), Set.fromArray([{ x: n }]))) ? 10 : 0) + (Set.has(P(2, n), Set.diff(Set.fromArray([Q, P(2, n)]), Set.fromArray([Q]))) ? 100 : 0)`),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    expect(ex.tup?.(200)).toBe(43);
    expect(ex.rec?.(300)).toBe(7);
    expect(ex.vs?.(3)).toBe(3);
    expect(ex.arrs?.(3)).toBe(2);
    // `Set.diff` and `Set.intersect` bulk-build the index; a lookup must find
    // each struct key by the same hash.
    expect(ex.bulk?.(3)).toBe(111);
  });
  test("an append in place never shows in another version (ADR 0223)", () => {
    const mod = wasmModule(
      bytesOf(`let base = (n: number) => Map.empty |> Map.set(1, n) |> Map.set(2, n)
export let forks = (n: number) => let b = base(n) in let fa = Map.set(3, 10, b) in let fb = Map.set(3, 20, b) in let fc = Map.set(4, 30, fa) in Array.length(Map.keys(b)) * 1000 + (Map.get(3, fb) |> Option.unwrapOr(0)) * 10 + Map.size(fc) + (Map.has(4, fa) ? 100 : 0)
export let sets = (n: number) => let b = Set.add(n, Set.empty) in let s1 = Set.add(1, b) in let s2 = Set.add(2, b) in Set.size(b) * 100 + (Set.has(1, s2) ? 50 : 0) + Array.length(Set.toArray(#{0, ...s1, ...s2}))
export let eqs = (n: number) => let b = base(n) in (Map.set(3, 1, b) == Map.set(3, 1, b) ? 1 : 0) + (Map.set(3, 1, b) == Map.set(3, 2, b) ? 10 : 0)`),
    );
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    expect(ex.forks?.(5)).toBe(2204);
    expect(ex.sets?.(9)).toBe(104);
    expect(ex.eqs?.(5)).toBe(1);
  });
  test("writes on old versions agree with the JS backend (ADR 0227, 0229)", () => {
    // Each step writes to a random earlier version, then reads it and the
    // result, so in-place writes, undo chains and reroots all run. A step
    // deletes when `s3 % 4 < d`, so a high `d` leaves holes and compacts.
    const code = `let next = (s: number) => (s * 75 + 74) % 65537
let mdig = m => Array.reduce((a, k) => (a * 31 + k * 7 + Map.getOr(0, k, m)) % 1000003, Map.size(m), Map.keys(m))
let sdig = s => Array.reduce((a, k) => (a * 31 + k) % 1000003, Set.size(s), Set.toArray(s))
export let maps = (seed: number, n: number, d: number) =>
  loop (i = 0, s = seed, vs = [Map.empty], acc = 0) {
    i == n
      ? acc
      : let s1 = next(s) in
        let old = Array.get(s1 % Array.length(vs), vs) |> Option.unwrapOr(Map.empty) in
        let s2 = next(s1) in
        let s3 = next(s2) in
        let m = s3 % 4 < d ? Map.delete(s2 % 7, old) : Map.set(s2 % 7, i, old) in
          recur(i + 1, s3, vs ++ [m], (acc * 3 + mdig(old) + mdig(m) + (m == old ? 1 : 0)) % 1000003)
  }
export let sets = (seed: number, n: number, d: number) =>
  loop (i = 0, s = seed, vs = [Set.empty], acc = 0) {
    i == n
      ? acc
      : let s1 = next(s) in
        let old = Array.get(s1 % Array.length(vs), vs) |> Option.unwrapOr(Set.empty) in
        let s2 = next(s1) in
        let s3 = next(s2) in
        let t = s3 % 4 < d ? Set.delete(s2 % 9, old) : Set.add(s2 % 9, old) in
          recur(i + 1, s3, vs ++ [t], (acc * 3 + sdig(old) + sdig(t) + (t == old ? 1 : 0)) % 1000003)
  }`;
    const mod = wasmModule(bytesOf(code));
    const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, NumFn>;
    const js = compileAndEval(code.replaceAll("export let", "let"), "{ maps, sets }") as Record<
      string,
      NumFn
    >;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 65536 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 1, max: 3 }),
        (seed, n, d) => {
          expect(ex.maps?.(seed, n, d)).toBe(js.maps?.(seed, n, d));
          expect(ex.sets?.(seed, n, d)).toBe(js.sets?.(seed, n, d));
        },
      ),
      { numRuns: 200 },
    );
  });
});

// JS compares a listener by identity, so each use of a name must give the same function.
test("a host gets a function of JavaScript as it is (ADR 0305)", () => {
  const mod = wasmModule(
    bytesOf(`type Node = { n: number }
extern build : (number -> Node) -> Node = "app:host" "build"
export let out = (f: number -> Node) => build(f).n`),
  );
  const seen: unknown[] = [];
  const build = (F: AnyFn): unknown => {
    seen.push(F);
    return Reflect.construct(F, [4]);
  };
  const imports = wasmImports(mod, { "app:host": { build } as WebAssembly.ModuleImports });
  const out = new WebAssembly.Instance(mod, imports).exports.out as AnyFn;
  class Four {
    constructor(readonly n: number) {}
  }
  expect(out(Four as unknown as AnyFn)).toBe(4);
  expect(seen).toEqual([Four]);
});

test("a callback that the host gives back is the function that it got (ADR 0305)", () => {
  const src = `type Adder = (number -> number)
extern keep : (number -> Adder) -> [number -> Adder] = "app:host" "keep"
export let out = (k: number) => { let f = (a: number) => { let t = a * k; (b: number) => t + b }; keep(f) }`;
  const got: AnyFn[] = [];
  const keep = (f: AnyFn): AnyFn[] => {
    got.push(f);
    return [f];
  };
  const imports = wasmImports(wasmModule(bytesOf(src)), { "app:host": { keep } });
  const wasm = new WebAssembly.Instance(wasmModule(bytesOf(src)), imports).exports.out as AnyFn;
  const onJs = compileAndEval(src.replace("export let", "let"), "out", { $keep: keep }) as AnyFn;
  const back = [...(wasm(2) as AnyFn[]), ...(onJs(2) as AnyFn[])];
  expect(back.map((f, i) => f === got[i])).toEqual([true, true]);
  expect(back.map((f) => ([5].map(f as never)[0] as unknown as AnyFn)(1))).toEqual([11, 11]);
});

test("a host of a second module gives a wasm function one argument (ADR 0305)", () => {
  const load = (src: string, host: WebAssembly.ModuleImports = {}): AnyFn => {
    const mod = wasmModule(bytesOf(src));
    const imports = wasmImports(mod, { "app:host": host });
    return new WebAssembly.Instance(mod, imports).exports.out as AnyFn;
  };
  const adder = load(
    "export let out = (k: number) => { let j = k; (a: number) => { let t = a * 2; (b: number) => t + b + j } }",
  )(0);
  const each = (f: AnyFn): unknown => ([5].map(f as never)[0] as unknown as AnyFn)(1);
  const user = `type Adder = (number -> number)
extern each : (number -> Adder) -> number = "app:host" "each"
export let out = (f: number -> Adder) => each(f)`;
  expect(load(user, { each } as unknown as WebAssembly.ModuleImports)(adder)).toBe(11);
  const onJs = compileAndEval(user.replace("export let", "let"), "out", { $each: each }) as AnyFn;
  expect(onJs(adder)).toBe(11);
});

test("a host calls a callback with all its arguments (ADR 0305)", () => {
  const src = `extern reg : (string -> number -> ()) -> () = "app:host" "reg"
extern cur : (string -> number -> ()) -> () = curried "app:host" "cur"
extern sum : (number -> number -> number -> number) -> number = "app:host" "sum"
extern later : (number -> () -> number) -> number = "app:host" "later"
extern note : string -> () = "app:host" "note"
let named = (s: string, n: number) => note(s)
export let out = (k: number) => {
  reg((s, n) => note(s)); reg(named); reg(named);
  cur((s, n) => note("\${s} \${show(n)}")); sum((a, b, c) => a * 100 + b * 10 + c + k) + later(a => let n = a * 2 in () => n)
}`;
  const run = (start: (host: Record<string, AnyFn>) => AnyFn): unknown => {
    const log: unknown[] = [];
    const seen = new Set<unknown>();
    const out = start({
      reg: (f: AnyFn) => {
        seen.add(f);
        log.push(f.length);
        f("one");
        f("two", 2);
        f("three", 3, 4);
      },
      cur: (f: AnyFn) => (f("c") as AnyFn)(9),
      sum: (f: AnyFn) => f(1, 2, 3, 4),
      // The result gets no argument, so the second one must not go there.
      later: (f: AnyFn) => (f(5, 6) as AnyFn)(),
      note: (s: unknown) => log.push(s),
    } as unknown as Record<string, AnyFn>);
    return [out(1000), log, seen.size];
  };
  const heard = [2, "one", "two", "three"];
  // The two calls with `named` give the host one function.
  const want = [1133, [...heard, ...heard, ...heard, "c 9"], 2];
  const mod = wasmModule(bytesOf(src));
  const onWasm = run((host) => {
    const imports = wasmImports(mod, { "app:host": host as WebAssembly.ModuleImports });
    return new WebAssembly.Instance(mod, imports).exports.out as AnyFn;
  });
  const onJs = run(
    ({ reg, cur, sum, later, note }) =>
      compileAndEval(src.replace("export let", "let"), "out", {
        $reg: reg,
        $later: later,
        cur,
        $sum: sum,
        note,
      }) as AnyFn,
  );
  expect(onWasm).toEqual(want);
  expect(onJs).toEqual(want);
});

describe("a name is one function for JS (ADR 0296)", () => {
  const HOST = `extern type Target
extern add : Target -> (number -> ()) -> () = send "add"
extern drop : Target -> (number -> ()) -> () = send "drop"
extern later : Target -> (() -> ()) -> () = send "later"
`;
  // The listeners that stay on a target, after `f` ran and each listener ran up to three times.
  const left = (f: AnyFn): number => {
    const on = new Set<AnyFn>();
    f({
      add: (g: AnyFn) => on.add(g),
      drop: (g: AnyFn) => on.delete(g),
      later: (g: AnyFn) => g(),
    });
    for (let i = 0; i < 3; i++) for (const g of [...on]) g(1);
    return on.size;
  };

  test.each([
    ["a top-level function", 0, "let on = (n: number) => ()", "add(t, on); drop(t, on)"],
    ["a generic one", 0, "let on = _ => ()", 'on("a"); add(t, on); drop(t, on)'],
    [
      "one in a record",
      0,
      "let on = (n: number) => ()\nlet r = { on }",
      "add(t, r.on); drop(t, on)",
    ],
    ["a local one", 0, "", "let on = n => (); on(1); add(t, on); drop(t, on)"],
    ["one that removes itself", 0, "", "let on = _ => drop(t, on); add(t, on)"],
    ["one that does so later", 0, "", "let on = _ => later(t, () => drop(t, on)); add(t, on)"],
    ["one that does so in a pipe", 0, "", "let on = _ => on |> drop(t); on |> add(t)"],
    [
      "two that use each other",
      0,
      "",
      "let a = _ => { drop(t, a); add(t, b) }; let b = _ => drop(t, b); add(t, a)",
    ],
    ["one that adds itself", 1, "", "let on = _ => add(t, on); add(t, on)"],
    ["two lambdas", 2, "", "add(t, n => ()); add(t, n => ())"],
    ["one lambda that runs twice", 2, "let go = t => add(t, n => ())", "go(t); go(t)"],
  ] as const)("%s", (_, count, top, body) => {
    const code = `${HOST}${top}\nexport let f = (t: Target) => { ${body} }`;
    const mod = new WebAssembly.Module(bytesOf(code));
    const wasm = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
    const onJs = compileAndEval(code.replace("export let", "let"), "{ f }") as Record<
      string,
      AnyFn
    >;
    expect(onJs.f && left(onJs.f)).toBe(count);
    expect(wasm.f && left(wasm.f)).toBe(count);
  });
});

describe("exported values (ADR 0297)", () => {
  type Shown = Record<string, unknown>;
  const instance = (bytes: BufferSource): Shown => {
    const mod = new WebAssembly.Module(bytes);
    return new WebAssembly.Instance(mod, wasmImports(mod)).exports;
  };
  // Each export as a JS host reads it: a value is in a global, a function is itself.
  const read = (x: Shown): Shown =>
    Object.fromEntries(
      Object.entries(x).map(([k, v]) => [k, v instanceof WebAssembly.Global ? v.value : v]),
    );
  const same = (code: string, names: string): void => {
    const onJs = compileAndEval(code.replaceAll("export let", "let"), `{ ${names} }`) as Shown;
    expect(read(instance(bytesOf(code)))).toEqual(onJs);
  };

  test("a value is a global in the form of the JS backend's value", () => {
    same(
      `type Shape = | Circle(r: number) | Dot
let base = 4
export let limit = base * 2
export let title = "mo" ++ "chi"
export let size = { w: 1, at: { x: base, on: true } }
export let sizes = [1, 2] |> map(n => n * base)
export let shape = Circle(2)
export let dot = Dot
export let pair = (1, "a")
export let some = Some(limit)
export let nothing = ()`,
      "limit, title, size, sizes, shape, dot, pair, some, nothing",
    );
  });

  test("a bool is 1 or 0, as an export's result", () => {
    expect(read(instance(bytesOf("export let on = 1 < 2\nexport let off = !on")))).toEqual({
      on: 1,
      off: 0,
    });
  });

  test("a value with a function type is a function, however the source makes it", () => {
    const code = `let add = (a: number, b: number) => a + b
let make = (n: number) => { on: (s: string) => () => "\${s}\${show(n)}", get: () => n, drop: () => () }
let size = (xs: [number]) => (p: { x: number }) => { x: p.x + Array.length(xs) }
export let sum = add
export let inc = add(1)
export let on = make(1).on
export let get = make(2).get
export let drop = make(3).drop
export let grow = size
export let again = (n: number) => inc(inc(n))
export let kept = { inc, all: [inc] }`;
    const names = "sum, inc, on, get, drop, grow, again, kept";
    const drive = (x: Shown) => {
      const f = x as Record<string, AnyFn>;
      const kept = x.kept as { inc: AnyFn; all: AnyFn[] };
      const inner = f.on?.("a") as AnyFn;
      return [
        [f.sum?.(1, 2), f.inc?.(4), f.get?.(), f.drop?.(), f.again?.(1)],
        inner(),
        f.grow?.([1, 2], { x: 3 }),
        [kept.inc(1), kept.inc === kept.all[0]],
      ];
    };
    const onJs = compileAndEval(code.replaceAll("export let", "let"), `{ ${names} }`) as Shown;
    expect(drive(read(instance(bytesOf(code))))).toEqual(drive(onJs));
  });

  test("a write from JS does not change the program", () => {
    const x = instance(bytesOf("export let limit = 10\nexport let next = () => limit + 1"));
    (x.limit as WebAssembly.Global).value = 50;
    expect((x.next as AnyFn)()).toBe(11);
  });

  test("a graph exports the values of its entry only, and a number needs no import", () => {
    const built = buildGraph(
      {
        "a.mochi": "export let base = 20\nexport let hidden = [1]\n",
        "main.mochi": 'import { base } from "./a"\nexport let limit = base + 1\n',
      },
      "main.mochi",
    );
    if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
    expect(WebAssembly.Module.imports(new WebAssembly.Module(built.value))).toEqual([]);
    expect(read(instance(built.value))).toEqual({ limit: 21 });
  });
});

describe("an extern is a function like any other (ADR 0298)", () => {
  const onBoth = async (code: string, args: unknown[]): Promise<void> => {
    const mod = new WebAssembly.Module(bytesOf(code));
    const wasm = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
    const js = compileAndEval(code.replaceAll("export let", "let"), "{ f }") as typeof wasm;
    const expected = await js.f?.(...args);
    expect(expected).toBeDefined();
    expect(await wasm.f?.(...args)).toEqual(expected);
  };

  const STR = `extern upper : string -> string = send "toUpperCase"
extern at : string -> number -> string = send "at"
extern slice : string -> number -> number -> string = send "slice"
extern json<A> : A -> string = global "JSON" "stringify"
`;
  test.each([
    ["as an argument", '(s: string) => [s, "x"] |> map(upper)'],
    ["with a name", '(s: string) => let up = upper in up(s) ++ up("b")'],
    ["with some of its arguments", "(s: string) => [0, 1] |> map(at(s))"],
    [
      "with one more in each call",
      "(s: string) => let a = slice(s) in let b = a(1) in b(3) ++ a(0)(1)",
    ],
    ["in a pipe with some of its arguments", "(s: string) => let a = s |> slice(_, 1) in a(2)"],
    ["at two types", "(s: string) => ([1] |> map(json), [s] |> map(json), [{ s }] |> map(json))"],
    [
      "behind a parameter of the same name",
      "(s: string) => let g = upper => upper(s) in g(x => x ++ s)",
    ],
    ["in a record", "(s: string) => let r = { up: upper } in (r.up)(s)"],
  ])("%s", (_, body) => onBoth(`${STR}export let f = ${body}`, ["abcd"]));

  test("a partial call evaluates its arguments once", () =>
    onBoth(
      `${STR}type Log = { n: number }
extern setN : Log -> number -> () = set "n"
export let f = (s: string) => {
  let log = { n: 0 };
  let next = () => { setN(log, log.n + 1); log.n };
  let g = slice(s, next());
  (g(2), g(3), log.n)
}`,
      ["abcd"],
    ));

  test("the host gets one function for one extern", () => {
    const code = `extern type Target
extern add : Target -> (string -> string) -> () = send "add"
extern upper : string -> string = send "toUpperCase"
export let f = (t: Target) => { add(t, upper); add(t, upper) }`;
    const mod = new WebAssembly.Module(bytesOf(code));
    const wasm = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, AnyFn>;
    const got = new Set<AnyFn>();
    wasm.f?.(got);
    expect([...got].map((g) => g("a"))).toEqual(["A"]);
  });

  const CELL = `type Cell<A> = { value: A }
let cell : a -> Cell<a> = value => { value }
extern write<A> : Cell<A> -> A -> () = set "value"
extern read<A> : Cell<A> -> A = get "value"
let change : Cell<a> -> (a -> a) -> () = (at, next) => write(at, next(at.value))
`;
  test.each([
    ["a number", "{ let c = cell(n); change(c, x => x + n); read(c) + c.value }"],
    ["an option", "{ let c : Cell<Option<number>> = cell(None); write(c, Some(n)); read(c) }"],
    ["a record", "{ let c = cell({ a: n, b: 2 }); write(c, { a: 3, b: n }); c.value }"],
    ["a function", "{ let c = cell((x: number) => x); write(c, x => x + n); (c.value)(1) }"],
    [
      "two types",
      '{ let c = cell(n); let d = cell("a"); write(c, 2); write(d, "b"); (read(c), read(d)) }',
    ],
    [
      "a set that waits for its value",
      "{ let c = cell(0); [1, n] |> Array.forEach(write(c)); c.value }",
    ],
    ["a get as a value", "[cell(n), cell(2)] |> map(read)"],
    [
      "one that a closure holds",
      "{ let c = cell(0); let up = () => change(c, x => x + n); up(); up(); c.value }",
    ],
  ])("get and set of a generic record: %s", (_, body) =>
    onBoth(`${CELL}export let f = (n: number) => ${body}`, [5]),
  );

  const LATER = `extern ok : number -> Promise<number> = global "testLater" "ok"
extern no : string -> Promise<number> = global "testLater" "no"
extern bad : string -> Promise<number> = global "testLater" "bad"
extern rec : number -> Promise<{ a: number, b: [string] }> = global "testLater" "rec"
`;
  test.each([
    ["resolves", "Task.fromPromise(() => ok(n)) |> Task.map(x => x + 1)"],
    ["rejects", 'Task.fromPromise(() => no("late"))'],
    ["throws", 'Task.fromPromise(() => bad("now")) |> Task.mapErr(e => e.message)'],
    ["gives a record", "Task.fromPromise(() => rec(n)) |> Task.map(r => { ...r, a: r.a + 1 })"],
    ["waits twice", "let! a = Task.fromPromise(() => ok(n)) in Task.fromPromise(() => ok(a + 1))"],
  ])("a promise that %s", async (_, task) => {
    Object.assign(globalThis, {
      testLater: {
        ok: (n: number) => Promise.resolve(n),
        no: (message: string) => Promise.reject(new TypeError(message)),
        bad: (message: string) => {
          throw new Error(message);
        },
        rec: (a: number) => Promise.resolve({ a, b: ["x"] }),
      },
    });
    await onBoth(`${LATER}export let f = (n: number) => Task.run(${task})`, [1]);
    Reflect.deleteProperty(globalThis, "testLater");
  });
});

describe("a Regex on wasm (ADR 0299)", () => {
  const TOP = `let word = Regex.make("[a-z]+", "")
let pair = Regex.make("(\\\\w)=(\\\\d)?", "g")
extern source : Regex -> string = get "source"
extern move : Regex -> number -> () = set "lastIndex"
`;
  const f = (code: string, imports: (m: WebAssembly.Module) => WebAssembly.Imports): AnyFn => {
    const mod = new WebAssembly.Module(bytesOf(code));
    return new WebAssembly.Instance(mod, imports(mod)).exports.f as AnyFn;
  };
  test.each([
    ["test", "[Regex.test(word, s), Regex.test(pair, s)]"],
    ["test keeps no state", "[s, s, s] |> map(Regex.test(word))"],
    ["find", '[Regex.find(word, s), Regex.find(pair, s), Regex.find(pair, "-- b=")]'],
    ["findAll", "Regex.findAll(word, s)"],
    ["replace", 's |> Regex.replace(word, "$&")'],
    [
      "replaceWith",
      "{ let n = 10; s |> Regex.replaceWith(word, m => Str.toUpper(m.text) ++ show(m.index + n)) }",
    ],
    ["parse", 'Regex.parse("b", "") |> Result.map(r => Regex.test(r, s))'],
    ["parse of a wrong pattern", 'Regex.parse("(", "") |> Result.map(source)'],
    ["==", '[word == Regex.make("[a-z]+", ""), word == pair, Some(word) == Some(word)]'],
    ["show", "show(word)"],
    ["a partial make", '["", "i"] |> map(Regex.make("AB")) |> map(r => Regex.test(r, s))'],
    ["in a record", "[{ r: word }, { r: pair }] |> map(x => source(x.r))"],
    ["to JS", "(pair, source(pair))"],
    [
      "all the matches after a host moved it",
      '{ move(pair, 2); (Regex.findAll(pair, "a=1 b=2"), Regex.replace(pair, "x", "a=1 b=2")) }',
    ],
  ])("%s", (_, body) => {
    const code = `${TOP}export let f = (s: string) => ${body}`;
    const js = compileAndEval(code.replace("export let", "let"), "f") as AnyFn;
    expect(f(code, wasmImports)("ab 1 cd")).toEqual(js("ab 1 cd"));
  });

  test("make throws for a wrong pattern, and the imports as source have Regex", () => {
    const code = 'export let f = (p: string) => Regex.test(Regex.make(p, ""), "abc")';
    const fromSource = new Function(`return ${wasmImportsSource}`)() as typeof wasmImports;
    expect(f(code, fromSource)("b")).toBe(1);
    expect(() => f(code, wasmImports)("(")).toThrow(SyntaxError);
  });
});
