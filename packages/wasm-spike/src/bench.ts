/**
 * Stage 0 bench (#214): wasm (binaryen -O3) vs the JS backend, on Bun and Node.
 *
 *   bun packages/wasm-spike/src/bench.ts [workload…] [--out <dir>] [--runs 10] [--warmup 3] [--target 100]
 *
 * Each workload appends a `bench*` driver to a spike program, so both backends compile
 * the same source. The driver loops `n` times inside the program, so one call is one
 * timed run and the host boundary is crossed once per run.
 *
 * Phases: build (Bun: emit WAT → .wasm, JS backend → .mjs), calibrate (each runtime
 * doubles `n` until both backends take >= target ms; the larger `n` wins), time (each
 * runtime: warmup, then interleaved JS/wasm runs, median; `n` doubles again if a warm
 * median is still under target).
 *
 * The runner half (`--runner`) imports only `node:*` and `./host.ts`, so Node runs this
 * file directly with type stripping.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { type HostMeta, instantiate } from "./host.ts";

type Workload = { program: string; fn: string; driver?: string; what: string };

/** One linear-in-`n` driver per passing program (records gets three). */
const WORKLOADS: readonly Workload[] = [
  {
    program: "arith",
    fn: "benchArith",
    what: "poly+mix+roots+rnd+between per step",
    driver: `let benchArith = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + poly(i, i + 1) + mix(i) + roots(i) + rnd(i / 7) + (between(0, i, 1000) ? 1 : 0)) }`,
  },
  {
    program: "integer-mod",
    fn: "benchGcd",
    what: "gcd + lcm per step",
    driver: `let benchGcd = (n: number) => loop (i = 1, acc = 0) { i > n ? acc : recur(i + 1, acc + gcd(i * 7919, i % 1000 + 1) + lcm(i % 97 + 1, 12)) }`,
  },
  {
    program: "factorial",
    fn: "benchFact",
    what: "fact/factAcc/factM/factLoop(20) per step",
    driver: `let benchFact = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + fact(20) + factAcc(20, 1) + factM(20) + factLoop(20)) }`,
  },
  {
    program: "fib",
    fn: "benchFib",
    what: "fib(15) + fibIter/fibLoop(50) + fibM(12) per step",
    driver: `let benchFib = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + fib(15) + fibIter(50, 0, 1) + fibLoop(50) + fibM(12)) }`,
  },
  { program: "collatz", fn: "longest", what: "longest Collatz chain below n" },
  {
    program: "mutual",
    fn: "benchMutual",
    what: "isEven(i%500) + sumTo(i%500) + ack(2,3) per step",
    driver: `let benchMutual = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + (isEven(i % 500) ? 1 : 0) + sumTo(i % 500, 0) + ack(2, 3)) }`,
  },
  {
    program: "closures",
    fn: "benchClosures",
    what: "7 closure-heavy helpers per step",
    driver: `let benchClosures = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + viaTwice(i) + viaCompose(2, 1, i) + captures(i) + nested(i) + deeper(i) + powerOfTwo(10) + minus(i, 3)) }`,
  },
  {
    program: "partial-application",
    fn: "benchPap",
    what: "9 partial-application helpers per step",
    driver: `let benchPap = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + viaGlobal(i) + viaLocal(i) + sections(i) + opAsValue(i) + overApply(i) + fromUnknown(i) + ctorPartial(i) + wideCurried(i) + chunked(i)) }`,
  },
  {
    program: "curry-shapes",
    fn: "benchCurry",
    what: "s1..s5 per step",
    driver: `let benchCurry = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + s1(i, 2, 3) + s2(i, 2, 3) + s3(i, 2, 3) + s4(i, 2, 3) + s5(i, 2, 3)) }`,
  },
  {
    program: "variants",
    fn: "benchVariants",
    what: "Option/Result/custom-tag build + match per step",
    driver: `let benchVariants = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + calc(i, 3, 2) + classify(i - 50, 3) + areaOf(i % 3, i) + resultCode(i, i % 4) + evCode(i % 5 - 2) + firstOr(i - 5) + withDefault(0, mapOpt(x => x * 2, safeDiv(i, 2)))) }`,
  },
  {
    program: "list-fold",
    fn: "benchFold",
    what: "sumSquaresOfOdds(200) + lenOf(200) + adders(50) per step",
    driver: `let benchFold = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + sumSquaresOfOdds(200) + lenOf(200) + adders(50)) }`,
  },
  { program: "records", fn: "sumOpen", what: "build 8-field record, open-row read x2" },
  { program: "records", fn: "sumClosed", what: "build 8-field record, closed-row read x2" },
  { program: "records", fn: "total", what: "record accumulator, update spread per step" },
  {
    program: "strings",
    fn: "benchNames",
    what: "Str.length(names(n)): show + interpolation into a growing string",
    driver: "let benchNames = (n: number) => Str.length(names(n))",
  },
  {
    program: "strings",
    fn: "benchShow",
    what: "show on variants/records/numbers + slice/codeAt per step",
    driver: `let benchShow = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + Str.length(showShape(i % 3)) + Str.length(fmt(i * 0.1)) + Str.length(showRec(i)) + Str.length(pad(i)) + Str.length(slice(1, -1, greet("x"))) + Str.length(piece("Abc"))) }`,
  },
];

const label = (w: Workload): string => `${w.program}/${w.fn}`;

// ---------------------------------------------------------------- runner (Bun or Node)

type Artifact = { id: string; fn: string; wasm: string; meta: string; js: string };
type Plan = {
  artifacts: Artifact[];
  ns: Record<string, number>;
  runs: number;
  warmup: number;
  target: number;
};
type Timing = {
  id: string;
  n: number;
  js: number;
  wasm: number;
  jsRuns: number[];
  wasmRuns: number[];
};
type RunnerOut = { runtime: string; calibrated?: Record<string, number>; timings?: Timing[] };

type Fn = (n: number) => unknown;

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

const timeOnce = (f: Fn, n: number): [number, unknown] => {
  const t0 = performance.now();
  const v = f(n);
  return [performance.now() - t0, v];
};

const load = async (a: Artifact): Promise<[Fn, Fn]> => {
  const mod = (await import(pathToFileURL(a.js).href)) as Record<string, Fn>;
  const js = mod[a.fn] as Fn;
  const meta = JSON.parse(readFileSync(a.meta, "utf8")) as HostMeta;
  const inst = instantiate(new Uint8Array(readFileSync(a.wasm)), meta);
  const wasm: Fn = (n) => inst.call(a.fn, [n]);
  return [js, wasm];
};

const same = (a: unknown, b: unknown): boolean => Object.is(a, b);

const runner = async (planPath: string, mode: string): Promise<RunnerOut> => {
  const plan = JSON.parse(readFileSync(planPath, "utf8")) as Plan;
  const runtime = typeof Bun === "undefined" ? `node ${process.version}` : `bun ${Bun.version}`;
  if (mode === "calibrate") {
    const calibrated: Record<string, number> = {};
    for (const a of plan.artifacts) {
      const [js, wasm] = await load(a);
      let n = 1;
      // Two calls per size so the second is at least baseline-JIT'd.
      for (;;) {
        timeOnce(js, n);
        timeOnce(wasm, n);
        const tj = timeOnce(js, n)[0];
        const tw = timeOnce(wasm, n)[0];
        if (Math.min(tj, tw) >= plan.target * 1.2) break;
        n *= 2;
      }
      calibrated[a.id] = n;
    }
    return { runtime, calibrated };
  }
  const timings: Timing[] = [];
  for (const a of plan.artifacts) {
    const [js, wasm] = await load(a);
    let n = plan.ns[a.id] as number;
    for (;;) {
      for (let k = 0; k < plan.warmup; k++) {
        timeOnce(js, n);
        timeOnce(wasm, n);
      }
      const jsRuns: number[] = [];
      const wasmRuns: number[] = [];
      for (let k = 0; k < plan.runs; k++) {
        // Interleave, and alternate who goes first, so drift and GC debt hit both.
        const order: [Fn, number[]][] =
          k % 2 === 0
            ? [
                [js, jsRuns],
                [wasm, wasmRuns],
              ]
            : [
                [wasm, wasmRuns],
                [js, jsRuns],
              ];
        const vals: unknown[] = [];
        for (const [f, out] of order) {
          const [t, v] = timeOnce(f, n);
          out.push(t);
          vals.push(v);
        }
        if (!same(vals[0], vals[1]))
          throw new Error(
            `${a.id}: js and wasm disagree at n=${n}: ${String(vals[0])} vs ${String(vals[1])}`,
          );
      }
      const t = { id: a.id, n, js: median(jsRuns), wasm: median(wasmRuns), jsRuns, wasmRuns };
      if (Math.min(t.js, t.wasm) >= plan.target) {
        timings.push(t);
        break;
      }
      n *= 2;
    }
  }
  return { runtime, timings };
};

// ---------------------------------------------------------------- driver (Bun)

const SELF = fileURLToPath(import.meta.url);

/** A private, saturated-only function may emit only its raw twin `f$` (see test-support eval). */
const publicBindings = (js: string): string =>
  [...js.matchAll(/^const (\w+)\$ = /gm)]
    .map((m) => m[1] as string)
    .filter((n) => !new RegExp(`^(?:export )?const ${n}(?:[:\\s=])`, "m").test(js))
    .map((n) => `const ${n} = _curry(${n}$.length, ${n}$);`)
    .join("\n");

type Opts = { out: string; runs: number; warmup: number; target: number; only: string[] };

const build = async (opts: Opts): Promise<Artifact[]> => {
  const { emitWat } = await import("./emit.ts");
  const { assemble } = await import("./wasm.ts");
  const { PROGRAMS } = await import("./programs.ts");
  const { compileJs } = await import("@mochi/test-support");
  mkdirSync(opts.out, { recursive: true });
  const picked = WORKLOADS.filter(
    (w) =>
      opts.only.length === 0 ||
      opts.only.some((o) => o === w.program || o === label(w) || o === w.fn),
  );
  return picked.map((w) => {
    const p = PROGRAMS.find((x) => x.name === w.program);
    if (p === undefined) throw new Error(`no program ${w.program}`);
    const src = w.driver === undefined ? p.src : `${p.src}\n${w.driver}`;
    const emitted = emitWat(src);
    if (emitted._tag === "Err") throw new Error(`${label(w)}: ${JSON.stringify(emitted.error)}`);
    const bytes = assemble(emitted.value.wat, { optimize: true, level: 3 });
    if (bytes._tag === "Err") throw new Error(`${label(w)}: ${bytes.error}`);
    const js = compileJs(src, { stripImports: true, runtime: true });
    if (/\bmatch\(/.test(js)) throw new Error(`${label(w)}: JS output needs the \`match\` global`);
    const id = `${w.program}.${w.fn}`;
    const a: Artifact = {
      id,
      fn: w.fn,
      wasm: join(opts.out, `${id}.wasm`),
      meta: join(opts.out, `${id}.meta.json`),
      js: join(opts.out, `${id}.mjs`),
    };
    writeFileSync(a.wasm, bytes.value);
    writeFileSync(
      a.meta,
      JSON.stringify({
        exports: emitted.value.exports,
        ctors: emitted.value.ctors,
        labels: emitted.value.labels,
      }),
    );
    writeFileSync(a.js, `${js}\n${publicBindings(js)}\nexport { ${w.fn} };\n`);
    return a;
  });
};

const RUNTIMES: Record<string, string[]> = { bun: [process.execPath], node: ["node"] };

const spawnRunner = (rt: string, planPath: string, mode: string): RunnerOut => {
  const [cmd, ...pre] = RUNTIMES[rt] as string[];
  const proc = spawnSync(cmd as string, [...pre, SELF, "--runner", planPath, "--mode", mode], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (proc.status !== 0) throw new Error(`${rt} runner failed:\n${proc.stderr}`);
  return JSON.parse(proc.stdout) as RunnerOut;
};

const fmtMs = (x: number): string => x.toFixed(1);
const ratio = (wasm: number, js: number): string => `${(wasm / js).toFixed(2)}x`;

const main = async (opts: Opts): Promise<void> => {
  const log = (s: string): void => {
    process.stderr.write(`${s}\n`);
  };
  const artifacts = await build(opts);
  log(`built ${artifacts.length} workloads into ${opts.out}`);
  const base: Plan = {
    artifacts,
    ns: {},
    runs: opts.runs,
    warmup: opts.warmup,
    target: opts.target,
  };
  const planPath = join(opts.out, "plan.json");
  writeFileSync(planPath, JSON.stringify(base));
  const ns: Record<string, number> = {};
  for (const rt of Object.keys(RUNTIMES)) {
    const c = spawnRunner(rt, planPath, "calibrate");
    log(`calibrated on ${c.runtime}`);
    for (const [id, n] of Object.entries(c.calibrated ?? {})) ns[id] = Math.max(ns[id] ?? 0, n);
  }
  writeFileSync(planPath, JSON.stringify({ ...base, ns }));
  const results = Object.keys(RUNTIMES).map((rt) => {
    const r = spawnRunner(rt, planPath, "time");
    log(`timed on ${r.runtime}`);
    return r;
  });
  writeFileSync(join(opts.out, "results.json"), JSON.stringify(results, null, 2));
  const [bun, node] = results as [RunnerOut, RunnerOut];
  const byId = (r: RunnerOut, id: string): Timing =>
    (r.timings ?? []).find((t) => t.id === id) as Timing;
  const lines = [
    `| program | workload | n | Bun JS ms | Bun wasm ms | Bun wasm/JS | Node JS ms | Node wasm ms | Node wasm/JS |`,
    `|---|---|---:|---:|---:|---:|---:|---:|---:|`,
    ...artifacts.map((a) => {
      const w = WORKLOADS.find((x) => `${x.program}.${x.fn}` === a.id) as Workload;
      const b = byId(bun, a.id);
      const nd = byId(node, a.id);
      const n = b.n === nd.n ? String(b.n) : `${b.n} / ${nd.n}`;
      return `| ${w.program} | \`${w.fn}\` (${w.what}) | ${n} | ${fmtMs(b.js)} | ${fmtMs(b.wasm)} | ${ratio(b.wasm, b.js)} | ${fmtMs(nd.js)} | ${fmtMs(nd.wasm)} | ${ratio(nd.wasm, nd.js)} |`;
    }),
  ];
  process.stdout.write(
    `${bun.runtime} vs ${node.runtime}; median of ${opts.runs} runs after ${opts.warmup} warmup runs each; binaryen -O3; wasm/JS < 1 means wasm is faster.\n\n${lines.join("\n")}\n`,
  );
};

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    runner: { type: "string" },
    mode: { type: "string", default: "time" },
    out: { type: "string" },
    runs: { type: "string", default: "10" },
    warmup: { type: "string", default: "3" },
    target: { type: "string", default: "100" },
  },
});

if (values.runner !== undefined) {
  process.stdout.write(JSON.stringify(await runner(values.runner, values.mode)));
} else {
  await main({
    out: values.out ?? join(tmpdir(), "mochi-wasm-bench"),
    runs: Math.max(10, Number(values.runs)),
    warmup: Number(values.warmup),
    target: Number(values.target),
    only: positionals,
  });
}
