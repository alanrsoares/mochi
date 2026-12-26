// Probe Safari (docs/wasm/stage0-report.md, issue #214): run emitted modules
// in the local Safari and compare each value with Bun's. Each module runs
// twice: compiled with `wasmCompileOptions` (the engine's JS String Builtins),
// and without them (the `wasmImports` polyfill). The page reports whether
// JSPI is present. It needs no `safaridriver`: the page posts its results
// back to this script's server. Only the builtins mode sets the exit code:
// Safari 27.2 cannot describe an import whose type mentions a non-null
// `(ref extern)`, so `WebAssembly.Module.imports` throws for a module that
// imports `wasm:js-string` `concat`, `substring` or `fromCharCode` and is
// compiled without the options (docs/wasm/stage0-report.md).
//
//   bun scripts/wasm-probe-safari.ts [--browser Safari] [--timeout 90]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { compileWasmSyncWith } from "@mochi-lang/compiler/compile/sync";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

const { values: args } = parseArgs({
  options: {
    browser: { type: "string", default: "Safari" },
    timeout: { type: "string", default: "90" },
  },
});

type Probe = { id: string; source: string; names: readonly string[] };

const probes: readonly Probe[] = [
  {
    id: "numbers and tail calls",
    source: `let sum = (n: number) => loop (i = 0, a = 0) { i > n ? a : recur(i + 1, a + i) }
let isEven = (n: number) => n == 0 ? true : isOdd(n - 1)
let isOdd = (n: number) => n == 0 ? false : isEven(n - 1)
let deep = sum(1000000)
let parity = isEven(100001)`,
    names: ["deep", "parity"],
  },
  {
    id: "strings, interpolation and show",
    source: `type Shape = | Circle(number) | Rect(number, number)
let area = s => switch s { | Circle(r) => 3 * r * r | Rect(w, h) => w * h }
let shapes = [Circle(2), Rect(3, 4)]
let label = "areas: \${show(Array.map(area, shapes))}"
let shown = show(Rect(1.5, -0))
let joined = Str.join("-", ["a", "b", "c"])`,
    names: ["label", "shown", "joined"],
  },
  {
    id: "closures, records and partial application",
    source: `let add = (a: number, b: number) => a + b
let inc = add(1)
let pt = { x: 1, y: 2 }
let moved = { ...pt, x: pt.x + inc(9) }
let total = Array.reduce((a, f) => f(a), 0, [inc, add(5), x => x * 2])`,
    names: ["moved", "total"],
  },
  {
    id: "Map and Set",
    source: `let words = ["a", "b", "a", "c", "b", "a"]
let counts = Array.reduce((m, w) => Map.set(w, Map.getOr(0, w, m) + 1, m), Map.empty, words)
let pairs = Array.map(k => (k, Map.getOr(0, k, counts)), Map.keys(counts))
let left = Set.toArray(Set.delete("b", Set.fromArray(words)))`,
    names: ["pairs", "left"],
  },
  {
    id: "Task through JSPI",
    source: `let lookup = (id: number) => id == 7 ? Task.fail("missing") : Task.delay(5, "u\${show(id)}")
let everyone = Task.run(Task.traverse(lookup, [1, 2, 3]))
let fastest = Task.run(Task.race([Task.delay(50, "slow"), Task.delay(1, "quick")]))
let recovered = Task.run(lookup(7) |> Task.recover(e => Task.of(e)))`,
    names: ["everyone", "fastest", "recovered"],
  },
];

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };
const oracleExports = (names: readonly string[]): string =>
  names.map((n) => `export let __oracle_${n} = () => ${n}`).join("\n");
const enc = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (x === undefined ? "<undefined>" : x)) ?? String(v);

type Built = {
  id: string;
  b64: string;
  names: readonly string[];
  expected: Record<string, string>;
};

const build = async (p: Probe): Promise<Built> => {
  const r = compileWasmSyncWith(`${p.source}\n${oracleExports(p.names)}`, opts);
  if (r._tag === "Err") throw new Error(`${p.id}: ${JSON.stringify(r.error)}`);
  const mod = wasmModule(r.value);
  const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<
    string,
    () => unknown
  >;
  const expected: Record<string, string> = {};
  for (const n of p.names) expected[n] = enc(await ex[`__oracle_${n}`]?.());
  return { id: p.id, b64: Buffer.from(r.value).toString("base64"), names: p.names, expected };
};

const built = await Promise.all(probes.map(build));

// The page: the repo's real host glue, bundled for a browser.
const dir = join(import.meta.dir, "../node_modules/.cache/wasm-probe-safari");
mkdirSync(dir, { recursive: true });
const entry = join(dir, "page.ts");
writeFileSync(
  entry,
  `import { wasmImports, wasmModule } from ${JSON.stringify(join(import.meta.dir, "../packages/compiler/src/wasm/host.ts"))};
const enc = ${enc.toString()};
const post = (body) => fetch("/result", { method: "POST", body: JSON.stringify(body) });
const run = async () => {
  const cases = await (await fetch("/cases")).json();
  const w = WebAssembly;
  const features = { ua: navigator.userAgent, suspending: typeof w.Suspending, promising: typeof w.promising };
  const out = [];
  for (const c of cases) {
    const bytes = Uint8Array.from(atob(c.b64), (ch) => ch.charCodeAt(0));
    for (const mode of ["builtins", "polyfill"]) {
      try {
        const mod = mode === "builtins" ? wasmModule(bytes) : new WebAssembly.Module(bytes);
        const listed = WebAssembly.Module.imports(mod).filter((i) => i.module === "wasm:js-string").length;
        const ex = new WebAssembly.Instance(mod, wasmImports(mod)).exports;
        const vals = {};
        for (const n of c.names) {
          try { vals[n] = enc(await ex["__oracle_" + n]?.()); } catch (e) { vals[n] = "threw: " + String(e); }
        }
        out.push({ id: c.id, mode, listed, vals });
      } catch (e) {
        out.push({ id: c.id, mode, error: String(e) });
      }
    }
  }
  await post({ features, out });
  document.body.textContent = "done";
};
run().catch((e) => post({ fatal: String(e) }));
`,
);
const bundle = await Bun.build({ entrypoints: [entry], target: "browser" });
if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
const js = await bundle.outputs[0]?.text();

type Row = {
  id: string;
  mode: string;
  listed?: number;
  vals?: Record<string, string>;
  error?: string;
};
type Report = { features?: Record<string, string>; out?: Row[]; fatal?: string };

const { promise: reported, resolve } = Promise.withResolvers<Report>();
const server = Bun.serve({
  port: 0,
  fetch: async (req) => {
    const path = new URL(req.url).pathname;
    if (path === "/")
      return new Response(
        `<!doctype html><title>wasm probe</title><body>running<script src="/page.js"></script>`,
        { headers: { "content-type": "text/html" } },
      );
    if (path === "/page.js")
      return new Response(js, { headers: { "content-type": "text/javascript" } });
    if (path === "/cases") return Response.json(built.map(({ expected: _, ...c }) => c));
    if (path === "/result") {
      resolve((await req.json()) as Report);
      return new Response("ok");
    }
    return new Response("not found", { status: 404 });
  },
});

Bun.spawn(["open", "-a", args.browser, `http://localhost:${server.port}/`]);
const timeout = new Promise<Report>((res) =>
  setTimeout(() => res({ fatal: "no report before the timeout" }), Number(args.timeout) * 1000),
);
const report = await Promise.race([reported, timeout]);
server.stop(true);

if (report.fatal !== undefined) {
  console.error(`fatal: ${report.fatal}`);
  process.exit(1);
}
console.log(JSON.stringify(report.features));
let bad = 0;
for (const row of report.out ?? []) {
  const want = built.find((b) => b.id === row.id);
  const diffs =
    row.error !== undefined
      ? [`error: ${row.error}`]
      : (want?.names ?? [])
          .filter((n) => row.vals?.[n] !== want?.expected[n])
          .map((n) => `${n}: got ${row.vals?.[n]}, want ${want?.expected[n]}`);
  bad += diffs.length > 0 && row.mode === "builtins" ? 1 : 0;
  console.log(
    `${diffs.length === 0 ? "agree" : "DIFF "} ${row.mode.padEnd(8)} js-string imports listed: ${row.listed ?? "-"}  ${row.id}${diffs.map((d) => `\n        ${d}`).join("")}`,
  );
}
process.exit(bad === 0 ? 0 : 1);
