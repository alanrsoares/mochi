// Emitted JavaScript against handwritten JavaScript: one list of workloads for
// `scripts/bench-runtime-comparison.ts` (recorded runs), `bun run bench js` and
// the CodSpeed Node job. Runtime-neutral, like `bench-suites.ts`.
// Order: the README chart and tables list the workloads as they stand here.
import { compileJs } from "@mochi-lang/test-support";
import type { BenchCase } from "./bench-suites";

export type JsWorkload = {
  readonly name: string;
  readonly title: string;
  readonly size: string;
  readonly source: string;
  /** The same work as an idiomatic JavaScript author writes it. */
  readonly javascript: string;
  /** Host loop shared by both variants, for a workload that times one small function. */
  readonly driver?: string;
  readonly input: string;
  /** Computes the expected result from `input`, without the timed code. */
  readonly expected: string;
  /** Operations per `bun run bench js` run. */
  readonly batch: number;
};

const dedupeJs = `const run = rows => {
  const seen = new Set();
  return rows.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id); return true;
  });
};`;

export const JS_WORKLOADS: readonly JsWorkload[] = [
  {
    name: "variant-tree",
    title: "Fold a variant tree",
    size: "expression tree, depth 12",
    source: `type Expr = Num(number) | Var | Add(Expr, Expr) | Mul(Expr, Expr)
let build = (d: number, k: number) =>
  d == 0 ? (k == 0 ? Var : Num(k)) : k == 1 ? Add(build(d - 1, 0), build(d - 1, 2)) : Mul(build(d - 1, 1), build(d - 1, k))
let fold = (e: Expr) => switch e {
  | Add(a, b) => switch fold(a) {
      | Num(p) => switch fold(b) { | Num(q) => Num(p + q) | y => Add(Num(p), y) }
      | x => Add(x, fold(b))
    }
  | Mul(a, b) => switch fold(a) {
      | Num(p) => switch fold(b) { | Num(q) => Num(p * q) | y => Mul(Num(p), y) }
      | x => Mul(x, fold(b))
    }
  | leaf => leaf
}
let size = (e: Expr) => switch e {
  | Num(_) => 1
  | Var => 1
  | Add(a, b) => 1 + size(a) + size(b)
  | Mul(a, b) => 1 + size(a) + size(b)
}
let run = (d: number) => size(fold(build(d, 2)))`,
    javascript: `const Var = { tag: "Var" };
const num = n => ({ tag: "Num", n });
const node = (tag, a, b) => ({ tag, a, b });
const build = (d, k) => {
  if (d === 0) return k === 0 ? Var : num(k);
  return k === 1 ? node("Add", build(d - 1, 0), build(d - 1, 2)) : node("Mul", build(d - 1, 1), build(d - 1, k));
};
const fold = e => {
  if (e.tag !== "Add" && e.tag !== "Mul") return e;
  const a = fold(e.a), b = fold(e.b);
  if (a.tag === "Num" && b.tag === "Num") return num(e.tag === "Add" ? a.n + b.n : a.n * b.n);
  return node(e.tag, a, b);
};
const size = e => e.tag === "Add" || e.tag === "Mul" ? 1 + size(e.a) + size(e.b) : 1;
const run = d => size(fold(build(d, 2)));`,
    input: "12",
    // A tree whose leaves are all numbers folds to one node; \`k\` 0 at depth 0 is a variable.
    expected: `(() => {
  const go = (d, k) => {
    if (d === 0) return { constant: k !== 0, size: 1 };
    const [a, b] = k === 1 ? [go(d - 1, 0), go(d - 1, 2)] : [go(d - 1, 1), go(d - 1, k)];
    return a.constant && b.constant ? { constant: true, size: 1 } : { constant: false, size: 1 + a.size + b.size };
  };
  return go(input, 2).size;
})()`,
    batch: 64,
  },
  {
    name: "dedupe",
    title: "Dedupe records by ID",
    size: "4,000 records",
    source: "let run = rows => Array.dedupeBy(row => row.id, rows)",
    javascript: dedupeJs,
    input: "Array.from({ length: 4000 }, (_, i) => ({ id: i % 3000 }))",
    expected: "input.slice(0, 3000)",
    batch: 64,
  },
  {
    name: "tail-sum",
    title: "Sum in a tail loop",
    size: "200,000 iterations",
    source:
      "let run = n => loop (i = 0, acc = 0) { switch i >= n { | true => acc | false => recur(i + 1, acc + i) } }",
    javascript:
      "const run = n => { let acc = 0; for (let i = 0; i < n; i++) acc += i; return acc; };",
    input: "200000",
    expected: "input * (input - 1) / 2",
    batch: 64,
  },
  {
    name: "optional-match",
    title: "Match an optional field",
    size: "100,000 matches",
    source: `type Row = { value?: number }
let read = (row: Row) => switch row.value { | Some(v) => v | None => 0 }`,
    javascript: "const read = row => { const v = row.value; return v != null ? v : 0; };",
    driver:
      "const run = rows => { let acc = 0; for (let i = 0; i < 100000; i++) acc += read(rows[i % 250]); return acc; };",
    input: "Array.from({ length: 250 }, (_, i) => i % 2 ? {} : { value: i })",
    expected: "input.reduce((acc, row) => acc + (row.value ?? 0), 0) * 400",
    batch: 32,
  },
  {
    name: "guard-match",
    title: "Match with a guard",
    size: "30,000 matches",
    source: `let kind = (o: Option<number>, k: number) => switch o {
  | Some(x) when x > k => x
  | Some(x) => x * 2
  | None => 1
}`,
    javascript:
      'const kind = (o, k) => o._tag === "Some" ? (o.value > k ? o.value : o.value * 2) : 1;',
    driver:
      "const run = xs => { let acc = 0; for (let i = 0; i < 30000; i++) acc += kind(xs[i % 300], 100); return acc; };",
    input:
      'Array.from({ length: 300 }, (_, i) => i % 3 ? { _tag: "Some", value: i } : { _tag: "None" })',
    expected:
      "input.reduce((acc, o) => acc + (o.value === undefined ? 1 : o.value > 100 ? o.value : o.value * 2), 0) * 100",
    batch: 32,
  },
  {
    name: "nested-pattern",
    title: "Match nested patterns",
    size: "expression tree, depth 13",
    source: `type E = Num(number) | Neg(E) | Add(E, E)
let simp = (e: E) => switch e {
  | Add(Num(0), x) => simp(x)
  | Add(x, Num(0)) => simp(x)
  | Neg(Neg(x)) => simp(x)
  | Add(a, b) => simp(a) + simp(b)
  | Neg(a) => 0 - simp(a)
  | Num(n) => n
}
let build = (d: number) =>
  d == 0 ? Num(1) : d % 3 == 0 ? Neg(build(d - 1)) : Add(build(d - 1), build(d - 1))
let run = (d: number) => simp(build(d))`,
    javascript: `const num = n => ({ tag: "Num", n }), neg = a => ({ tag: "Neg", a }), add = (a, b) => ({ tag: "Add", a, b });
const simp = e => {
  switch (e.tag) {
    case "Num": return e.n;
    case "Neg": return e.a.tag === "Neg" ? simp(e.a.a) : -simp(e.a);
    default:
      if (e.a.tag === "Num" && e.a.n === 0) return simp(e.b);
      if (e.b.tag === "Num" && e.b.n === 0) return simp(e.a);
      return simp(e.a) + simp(e.b);
  }
};
const build = d => d === 0 ? num(1) : d % 3 === 0 ? neg(build(d - 1)) : add(build(d - 1), build(d - 1));
const run = d => simp(build(d));`,
    input: "13",
    // Each level doubles the sum, and every third level negates it instead.
    expected:
      "Array.from({ length: input }, (_, i) => i + 1).reduce((v, d) => d % 3 === 0 ? -v : v * 2, 1)",
    batch: 256,
  },
  {
    name: "record-pipeline",
    title: "Record pipeline",
    size: "20,000 records",
    source: `type Row = { id: number, active: bool, amount?: number }
let run = (rows: Array<Row>) => rows
  |> Array.filter((row: Row) => row.active)
  |> Array.dedupeBy((row: Row) => row.id)
  |> Array.map((row: Row) => switch row.amount { | Some(v) => v | None => 0 })
  |> Array.reduce((acc, amount) => acc + amount, 0)`,
    javascript: `const run = rows => {
  const seen = new Set();
  return rows.filter(row => row.active)
    .filter(row => { if (seen.has(row.id)) return false; seen.add(row.id); return true; })
    .map(row => row.amount ?? 0)
    .reduce((acc, amount) => acc + amount, 0);
};`,
    input:
      "Array.from({ length: 20000 }, (_, i) => ({ id: i % 5000, active: i % 3 !== 0, ...(i % 4 ? { amount: i % 100 } : {}) }))",
    expected: `(() => {
  const kept = new Map();
  for (const row of input) if (row.active && !kept.has(row.id)) kept.set(row.id, row.amount ?? 0);
  let total = 0;
  for (const amount of kept.values()) total += amount;
  return total;
})()`,
    batch: 16,
  },
  {
    name: "result-chain",
    title: "Chain Result steps",
    size: "100,000 chains",
    source: `let half = (n: number) => n % 2 == 0 ? Ok(n / 2) : Err(n)
let read = (n: number) => switch half(n) |> Result.flatMap(half) |> Result.map(x => x + 1) {
  | Ok(x) => x
  | Err(_) => 1
}`,
    javascript: `const half = n => n % 2 === 0 ? { ok: true, value: n / 2 } : { ok: false, error: n };
const read = n => {
  const first = half(n);
  if (!first.ok) return 1;
  const second = half(first.value);
  return second.ok ? second.value + 1 : 1;
};`,
    driver:
      "const run = n => { let acc = 0; for (let i = 0; i < n; i++) acc += read(i); return acc; };",
    input: "100000",
    // Only every 4th number halves twice, to 0, 1, 2, and so on.
    expected: "input + (input / 4) * (input / 4 - 1) / 2",
    batch: 4,
  },
  {
    name: "string-scan",
    title: "Scan a string",
    size: "20,000 characters",
    source: `let run = (s: string) => loop (i = 0, spaces = 0) {
  switch Str.codeAt(i, s) {
    | None => spaces
    | Some(32) => recur(i + 1, spaces + 1)
    | Some(_) => recur(i + 1, spaces)
  }
}`,
    javascript: `const run = s => {
  let spaces = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 32) spaces++;
  return spaces;
};`,
    input: '"word ".repeat(4000)',
    expected: "4000",
    batch: 16,
  },
  {
    name: "array-scan",
    title: "Scan an array",
    size: "20,000 numbers",
    source: `let run = (xs: Array<number>) => loop (i = 0, sum = 0) {
  switch Array.get(i, xs) {
    | None => sum
    | Some(x) => recur(i + 1, sum + x)
  }
}`,
    javascript: `const run = xs => {
  let sum = 0;
  for (let i = 0; i < xs.length; i++) sum += xs[i];
  return sum;
};`,
    input: "Array.from({ length: 20000 }, (_, i) => i % 7)",
    expected: "input.reduce((a, b) => a + b, 0)",
    batch: 16,
  },
  {
    name: "map-count",
    title: "Count words in a Map",
    size: "4,000 words, 1,000 keys",
    source: `let run = (words: Array<string>) =>
  words |> Array.reduce((m, w) => Map.set(w, Map.getOr(0, w, m) + 1, m), Map.empty)`,
    javascript: `const run = words => {
  const m = new Map();
  for (const w of words) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
};`,
    input: "Array.from({ length: 4000 }, (_, i) => `w${i % 1000}`)",
    expected: "new Map(input.slice(0, 1000).map((w) => [w, 4]))",
    batch: 4,
  },
  {
    name: "set-loop",
    title: "Collect a Set in a loop",
    size: "1,000 numbers, 300 values",
    source: `let run = (xs: Array<number>) => loop (i = 0, seen = Set.empty) {
  switch Array.get(i, xs) {
    | None => Set.size(seen)
    | Some(x) => recur(i + 1, Set.add(x, seen))
  }
}`,
    javascript: `const run = xs => {
  const seen = new Set();
  for (let i = 0; i < xs.length; i++) seen.add(xs[i]);
  return seen.size;
};`,
    input: "Array.from({ length: 1000 }, (_, i) => (i * 7) % 300)",
    expected: "300",
    batch: 8,
  },
  {
    name: "map-tail-call",
    title: "Count words in a self tail call",
    size: "1,000 words, 300 keys",
    source: `let count = (words: Array<string>, i: number, m: Map<string, number>) => switch Array.get(i, words) {
  | None => m
  | Some(w) => count(words, i + 1, Map.set(w, Map.getOr(0, w, m) + 1, m))
}
let run = (words: Array<string>) => count(words, 0, Map.empty)`,
    javascript: `const run = words => {
  const m = new Map();
  for (const w of words) m.set(w, (m.get(w) ?? 0) + 1);
  return m;
};`,
    input: "Array.from({ length: 1000 }, (_, i) => `w${(i * 7) % 300}`)",
    expected: "new Map(input.slice(0, 300).map((w) => [w, input.filter((x) => x === w).length]))",
    batch: 4,
  },
  {
    name: "reduce-lambda",
    title: "Sum a field with reduce",
    size: "2,000 records",
    source: `type Point = { x: number, y: number }
let run = (points: Array<Point>) => points |> Array.reduce((sum, p) => sum + p.x, 0)`,
    javascript: "const run = points => points.reduce((sum, p) => sum + p.x, 0);",
    input: "Array.from({ length: 2000 }, (_, i) => ({ x: i % 97, y: i }))",
    expected: "input.map((p) => p.x).reduce((a, b) => a + b, 0)",
    batch: 16,
  },
  {
    name: "map-indexed",
    title: "Map with the index",
    size: "2,000 records",
    source: `type Point = { x: number, y: number }
let run = (points: Array<Point>) => points |> Array.mapIndexed((p, i) => p.x * i)`,
    javascript: "const run = points => points.map((p, i) => p.x * i);",
    input: "Array.from({ length: 2000 }, (_, i) => ({ x: i % 97, y: i }))",
    expected: "Array.from({ length: 2000 }, (_, i) => (i % 97) * i)",
    batch: 16,
  },
  {
    name: "array-contains",
    title: "Find words in a list",
    size: "2,000 words, a list of 8",
    source: `let keywords = ["let", "type", "switch", "loop", "recur", "import", "export", "extern"]
let run = (words: Array<string>) =>
  words |> Array.filter(w => Array.contains(w, keywords)) |> Array.length`,
    javascript: `const keywords = ["let", "type", "switch", "loop", "recur", "import", "export", "extern"];
const run = words => words.filter(w => keywords.includes(w)).length;`,
    input: `(() => {
  const words = ["let", "type", "switch", "loop", "recur", "import", "export", "extern"];
  return Array.from({ length: 2000 }, (_, i) => (i % 2 ? words[(i >> 1) % 8] : \`w\${i % 97}\`));
})()`,
    expected: "1000",
    batch: 16,
  },
  {
    name: "record-equality",
    title: "Compare records with ==",
    size: "20,000 comparisons",
    source: `type Point = { x: number, y: number }
let same = (a: Point, b: Point) => a == b`,
    javascript: "const same = (a, b) => a.x === b.x && a.y === b.y;",
    driver:
      "const run = ps => { let acc = 0; for (let i = 0; i < 20000; i++) if (same(ps[i % 200], ps[(i + 1) % 200])) acc++; return acc; };",
    input: "Array.from({ length: 200 }, (_, i) => ({ x: i >> 1, y: 1 }))",
    expected: "10000",
    batch: 8,
  },
  {
    name: "array-append",
    title: "Build an array by append",
    size: "2,000 elements",
    source:
      "let run = (n: number) => loop (i = 0, acc = []) { i >= n ? acc : recur(i + 1, Array.append(i, acc)) }",
    javascript:
      "const run = n => { const acc = []; for (let i = 0; i < n; i++) acc.push(i); return acc; };",
    input: "2000",
    expected: "Array.from({ length: input }, (_, i) => i)",
    batch: 4,
  },
];

export const emitWorkload = (workload: JsWorkload): string =>
  compileJs(workload.source, { runtime: true, open: false, stripImports: true });

/** Statements that define `run`, `input` and `verify` for one variant's code. */
export const workloadSetup = (workload: JsWorkload, code: string): string => `${code}
${workload.driver ?? ""}
const input = ${workload.input};
const expected = ${workload.expected};
const plain = value => value instanceof Map ? [...value].flat() : [value].flat();
const verify = value => {
  const [got, want] = [plain(value), plain(expected)];
  if (got.length !== want.length || got.some((x, i) => x !== want[i])) throw new Error("${workload.name}: wrong result");
};`;

/** Mochi's output only, checked once before it is timed. */
export const jsCases = (
  operations: (workload: JsWorkload) => number = (w) => w.batch,
): readonly BenchCase[] =>
  JS_WORKLOADS.map((workload) => {
    const setup = `${workloadSetup(workload, emitWorkload(workload))}
verify(run(input));
return () => run(input);`;
    const once = new Function(setup)() as () => unknown;
    const n = operations(workload);
    return {
      name: `js ${workload.name}`,
      note: `${workload.size}, ${n} operations`,
      run: () => {
        let last: unknown;
        for (let i = 0; i < n; i++) last = once();
        return last;
      },
    };
  });
