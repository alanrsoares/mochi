// The rules of examples/dango-swarm in V8, as a browser runs them: time and garbage of each
// step in JavaScript and in WebAssembly (issue #344, phase 3).
//
//   bun scripts/bench-swarm.ts                 # the game and the three layouts, in some seconds
//   bun scripts/bench-swarm.ts play            # one module
//   bun scripts/bench-swarm.ts --steps 7200    # more steps in each run
//   CHROMIUM=/path/to/chrome bun scripts/bench-swarm.ts
//
// Each run has its own browser. The steps follow each other with no pause, so a collection
// that a real page would do between two frames is in the numbers. The pauses and the size of
// the heap come from the trace of V8. The JS and the wasm run must end in the same state.
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, loadavg, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { defaultOptions } from "@mochi/compiler/extensions";
import { buildModules, buildWasmWith } from "@mochi/compiler/module";
import { REPO_ROOT } from "./lib/repo";

type Target = "js" | "wasm";
/** `start` is the argument of `<name>Start`: a number of objects, or a wave. */
type Case = { readonly module: string; readonly name: string; readonly start: number };
type TraceEvent = {
  readonly name: string;
  readonly ph: string;
  readonly pid: number;
  readonly tid: number;
  readonly ts: number;
  readonly dur?: number;
  readonly args?: { readonly usedHeapSizeBefore?: number; readonly usedHeapSizeAfter?: number };
};
type Measured = {
  readonly times: readonly number[];
  readonly counts: readonly number[];
  readonly sum: number;
};
type Row = Record<string, string | number>;

const CASES: readonly Case[] = [
  { module: "play", name: "play", start: 8 },
  { module: "play", name: "play", start: 11 },
  { module: "layouts", name: "flat", start: 1000 },
  { module: "layouts", name: "vectors", start: 1000 },
  { module: "layouts", name: "fields", start: 1000 },
];
const EXAMPLE = join(REPO_ROOT, "examples/dango-swarm");
const WARM_UP = 1800;

const chromium = (): string => {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const caches = process.platform === "darwin" ? "Library/Caches" : ".cache";
  const cache = join(homedir(), caches, "ms-playwright");
  const found = (existsSync(cache) ? readdirSync(cache) : [])
    .filter((d) => d.startsWith("chromium_headless_shell-"))
    .toSorted()
    .toReversed()
    .flatMap((d) =>
      readdirSync(join(cache, d))
        .map((os) => join(cache, d, os, "chrome-headless-shell"))
        .filter((path) => existsSync(path)),
    )[0];
  if (!found) throw new Error("no headless Chromium: set CHROMIUM to its path");
  return found;
};

/** The page: `load` picks a module, `run` takes steps, and `last` gives what `run` measured. */
const PAGE = `<!doctype html>
<script type="importmap">{ "imports": {
  "@mochi/compiler/gpu": "/packages/compiler/src/gpu/gpu.js",
  "@mochi/web/cell": "/packages/web/cell.js"
} }</script>
<script type="module">
import { wasmCompileOptions, wasmImports } from "/host.js";
let step, count, sum, result;
window.load = async (module, name, target, start) => {
  let all;
  if (target === "js") all = await import("/examples/dango-swarm/bench/" + module + ".js");
  else {
    const bytes = await (await fetch("/wasm/" + module)).arrayBuffer();
    const compiled = await WebAssembly.compile(bytes, wasmCompileOptions);
    all = (await WebAssembly.instantiate(compiled, wasmImports(compiled))).exports;
  }
  step = all[name + "Step"];
  count = all[name + "Count"] ?? (() => 0);
  sum = all[name + "Sum"];
  all[name + "Start"](start);
};
window.run = (steps) => {
  const times = new Float64Array(steps), counts = new Float64Array(steps);
  for (let i = 0; i < steps; i++) {
    const from = performance.now();
    step();
    times[i] = performance.now() - from;
    counts[i] = count();
  }
  result = { times, counts, sum: sum() };
};
window.last = () => ({ ...result, times: [...result.times], counts: [...result.counts] });
</script>`;

const HEADERS = {
  // A page of its own origin only gets a clock of 5 microseconds instead of 100.
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

const serve = async (modules: readonly string[]) => {
  const files = new Map<string, { readonly body: string | Uint8Array<ArrayBuffer>; type: string }>([
    ["/", { body: PAGE, type: "text/html" }],
  ]);
  const host = await Bun.build({
    entrypoints: [join(REPO_ROOT, "packages/compiler/src/wasm/host.ts")],
    target: "browser",
  });
  const hostJs = await host.outputs[0]?.text();
  files.set("/host.js", { body: hostJs ?? "", type: "text/javascript" });
  for (const module of modules) {
    const entry = join(EXAMPLE, `bench/${module}.mochi`);
    const js = buildModules(entry);
    const wasm = buildWasmWith(entry, defaultOptions);
    if (js._tag === "Err") throw new Error(JSON.stringify(js.error));
    if (wasm._tag === "Err") throw new Error(JSON.stringify(wasm.error));
    for (const { path, js: body } of js.value)
      files.set(`/${relative(REPO_ROOT, path).replace(/mochi$/, "js")}`, {
        body,
        type: "text/javascript",
      });
    files.set(`/wasm/${module}`, { body: wasm.value, type: "application/wasm" });
  }
  return Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (request) => {
      const file = files.get(new URL(request.url).pathname);
      return file
        ? new Response(file.body, { headers: { ...HEADERS, "Content-Type": file.type } })
        : new Response("not found", { status: 404 });
    },
  });
};

type Session = {
  readonly send: (method: string, params?: object) => Promise<Record<string, unknown>>;
  readonly trace: TraceEvent[];
  /** Sends `method` and waits until the browser tells that `event` happened. */
  readonly sendUntil: (event: string, method: string, params?: object) => Promise<void>;
  readonly close: () => Promise<void>;
};

/** Starts a browser with an empty profile and connects to its page through DevTools. */
const openPage = async (): Promise<Session> => {
  const program = chromium();
  const profile = mkdtempSync(join(tmpdir(), "bench-swarm-"));
  const browser = Bun.spawn(
    [
      program,
      "--headless",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  const end = async (): Promise<void> => {
    browser.kill();
    await browser.exited;
    rmSync(profile, { recursive: true, force: true });
  };
  try {
    return await connect(profile, browser, end);
  } catch (error) {
    await end();
    throw error;
  }
};

const connect = async (
  profile: string,
  browser: Bun.Subprocess,
  end: () => Promise<void>,
): Promise<Session> => {
  const portFile = join(profile, "DevToolsActivePort");
  while (!existsSync(portFile)) {
    if (browser.exitCode !== null) throw new Error(`the browser ended with ${browser.exitCode}`);
    await Bun.sleep(20);
  }
  const [port] = (await Bun.file(portFile).text()).split("\n");
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as {
    readonly type: string;
    readonly webSocketDebuggerUrl: string;
  }[];
  const page = targets.find((t) => t.type === "page");
  if (!page) throw new Error("the browser has no page");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((opened) => socket.addEventListener("open", opened, { once: true }));

  type Reply = {
    readonly id?: number;
    readonly method?: string;
    readonly params?: { readonly value?: readonly TraceEvent[] };
    readonly result?: Record<string, unknown>;
    readonly error?: { readonly message: string };
  };
  const waiting = new Map<number, (reply: Reply) => void>();
  const trace: TraceEvent[] = [];
  const events = new Map<string, () => void>();
  socket.addEventListener("message", (event) => {
    const reply = JSON.parse(String(event.data)) as Reply;
    if (reply.id !== undefined) waiting.get(reply.id)?.(reply);
    if (reply.method === "Tracing.dataCollected") trace.push(...(reply.params?.value ?? []));
    events.get(reply.method ?? "")?.();
  });
  let id = 0;
  const send: Session["send"] = async (method, params = {}) => {
    id += 1;
    const mine = id;
    const reply = await new Promise<Reply>((resolve) => {
      waiting.set(mine, resolve);
      socket.send(JSON.stringify({ id: mine, method, params }));
    });
    waiting.delete(mine);
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
    return reply.result ?? {};
  };
  return {
    send,
    trace,
    sendUntil: async (event, method, params) => {
      const happened = new Promise<void>((resolve) => {
        events.set(event, resolve);
      });
      await send(method, params);
      await happened;
    },
    close: async () => {
      socket.close();
      await end();
    },
  };
};

const evaluate = async <T>(page: Session, expression: string): Promise<T> => {
  const { result, exceptionDetails } = (await page.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })) as {
    readonly result: { readonly value: T };
    readonly exceptionDetails?: { readonly exception?: { readonly description?: string } };
  };
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? expression);
  return result.value;
};

const quantile = (sorted: readonly number[], q: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;

const heapUsed = async (page: Session): Promise<number> =>
  Number((await page.send("Runtime.getHeapUsage")).usedSize);

/** What V8 allocated from `first` to `last` bytes: how much the heap grew before each collection. */
const allocated = (first: number, collections: readonly TraceEvent[], last: number): number => {
  const starts = [first, ...collections.map((gc) => gc.args?.usedHeapSizeAfter ?? 0)];
  const ends = [...collections.map((gc) => gc.args?.usedHeapSizeBefore ?? 0), last];
  return ends.reduce((sum, end, i) => sum + end - (starts[i] ?? 0), 0);
};

const measure = async (url: string, c: Case, target: Target, steps: number) => {
  const page = await openPage();
  try {
    await page.send("Page.enable");
    await page.sendUntil("Page.loadEventFired", "Page.navigate", { url });
    await evaluate(page, `load(...${JSON.stringify([c.module, c.name, target, c.start])})`);
    await evaluate(page, `run(${WARM_UP})`);
    await page.send("HeapProfiler.collectGarbage");
    const first = await heapUsed(page);
    await page.send("Tracing.start", {
      transferMode: "ReportEvents",
      traceConfig: { includedCategories: ["v8", "devtools.timeline"] },
    });
    await evaluate(page, `run(${steps})`);
    const last = await heapUsed(page);
    await page.sendUntil("Tracing.tracingComplete", "Tracing.end");
    const run = await evaluate<Measured>(page, "last()");
    const named = (pattern: RegExp) =>
      page.trace.filter((e) => e.ph === "X" && pattern.test(e.name)).sort((a, b) => a.ts - b.ts);
    const collections = named(/^M(ajor|inor)GC$/);
    return {
      run,
      bytes: allocated(first, collections, last) / steps,
      pauses: [...collections, ...named(/^V8.GCIncrementalMarking$/)].map((e) => e.dur ?? 0),
    };
  } finally {
    await page.close();
  }
};

const row = (
  c: Case,
  target: Target,
  { run, bytes, pauses }: Awaited<ReturnType<typeof measure>>,
): Row => {
  const times = [...run.times].sort((a, b) => a - b);
  const counts = [...run.counts].sort((a, b) => a - b);
  const micros = (q: number): number => Math.round(quantile(times, q) * 1000);
  const total = pauses.reduce((sum, us) => sum + us, 0);
  return {
    run: `${c.name} ${c.start} ${target}`,
    objects: counts[0] === 0 ? c.start : `${counts[0]}-${quantile(counts, 0.5)}-${counts.at(-1)}`,
    "mean µs": Math.round((times.reduce((sum, t) => sum + t, 0) / times.length) * 1e4) / 10,
    "p50 µs": micros(0.5),
    "p95 µs": micros(0.95),
    "p99 µs": micros(0.99),
    "max µs": micros(1),
    "kB/step": Math.round(bytes / 100) / 10,
    pauses: pauses.length,
    "longest ms": Math.round(Math.max(0, ...pauses) / 10) / 100,
    "all ms": Math.round(total / 10) / 100,
  };
};

const args = process.argv.slice(2);
const stepsAt = args.indexOf("--steps");
const steps = stepsAt === -1 ? 3600 : Number(args[stepsAt + 1]);
if (!Number.isInteger(steps) || steps < 1) throw new Error("--steps needs a whole number");
const only = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--steps");
const cases = CASES.filter((c) => only === undefined || c.module === only || c.name === only);
if (cases.length === 0) throw new Error(`no module '${only}'`);

const server = await serve([...new Set(cases.map((c) => c.module))]);
console.log(`${steps} steps after ${WARM_UP}, load average ${loadavg()[0]?.toFixed(1)}`);
const rows: Row[] = [];
try {
  for (const c of cases) {
    const js = await measure(server.url.href, c, "js", steps);
    const wasm = await measure(server.url.href, c, "wasm", steps);
    if (js.run.sum !== wasm.run.sum)
      throw new Error(`${c.name} ${c.start}: js ends at ${js.run.sum}, wasm at ${wasm.run.sum}`);
    rows.push(row(c, "js", js), row(c, "wasm", wasm));
  }
} finally {
  await server.stop(true);
}
console.table(rows);
