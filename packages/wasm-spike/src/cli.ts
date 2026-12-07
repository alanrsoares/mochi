/**
 * Stage 0 spike driver (#214).
 *
 *   bun packages/wasm-spike/src/cli.ts                 # every program, JS vs wasm (-O2)
 *   bun packages/wasm-spike/src/cli.ts fib --wat       # also print the WAT
 *   bun packages/wasm-spike/src/cli.ts --out <dir>     # write <name>.wat / <name>.wasm
 *   bun packages/wasm-spike/src/cli.ts --node          # also run the .wasm under Node (V8)
 *   bun packages/wasm-spike/src/cli.ts --file x.mochi  # emit WAT for an ad-hoc file
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { emitWat } from "./emit.ts";
import { type HostMeta, type SpikeValue, showValue } from "./host.ts";
import { DEEP, PROGRAMS } from "./programs.ts";
import { caseLabel, jsBindings, runJs, runWasm, sameOutcome, showOutcome } from "./run.ts";
import { assemble, instantiate } from "./wasm.ts";

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    wat: { type: "boolean", default: false },
    out: { type: "string" },
    node: { type: "boolean", default: false },
    O0: { type: "boolean", default: false },
    file: { type: "string" },
  },
});

const log = (s: string): void => {
  process.stdout.write(`${s}\n`);
};

if (values.file !== undefined) {
  const r = emitWat(readFileSync(values.file, "utf8"));
  if (r._tag === "Err") {
    log(JSON.stringify(r.error, null, 2));
    process.exit(1);
  }
  log(r.value.wat);
  process.exit(0);
}

const selected = PROGRAMS.filter((p) => positionals.length === 0 || positionals.includes(p.name));
let failures = 0;

/** Numbers travel as strings, so `-0`/`NaN`/`Infinity` survive the process hop (JSON drops them). */
type EncodedArg = { n: string } | { s: string } | boolean;
const enc = (v: SpikeValue): EncodedArg =>
  typeof v === "number"
    ? { n: Object.is(v, -0) ? "-0" : String(v) }
    : typeof v === "string"
      ? { s: v }
      : v === true;
type EncodedCall = { call: string; args: EncodedArg[] };

const HOST = new URL("./host.ts", import.meta.url).href;
/** Re-run the emitted `.wasm` under Node so V8 is exercised too, not just JSC. Same host glue. */
const nodeCheck = (wasmPath: string, meta: HostMeta, calls: EncodedCall[]): string[] => {
  const script = `import { readFileSync } from "node:fs";
import { instantiate, showValue } from ${JSON.stringify(HOST)};
const i = instantiate(readFileSync(${JSON.stringify(wasmPath)}), ${JSON.stringify(meta)});
const dec = (a) => (typeof a === "boolean" ? a : "s" in a ? a.s : Number(a.n));
const show = (f) => { try { return showValue(f()); } catch (e) { return String(e); } };
process.stdout.write(JSON.stringify(${JSON.stringify(calls)}.map((c) => show(() => i.call(c.call, c.args.map(dec))))));`;
  const proc = Bun.spawnSync(["node", "--input-type=module", "-e", script]);
  if (proc.exitCode !== 0) throw new Error(proc.stderr.toString());
  return JSON.parse(proc.stdout.toString()) as string[];
};

for (const p of selected) {
  const emitted = emitWat(p.src);
  if (emitted._tag === "Err") {
    failures++;
    log(`✗ ${p.name}: ${JSON.stringify(emitted.error)}`);
    continue;
  }
  if (values.wat) log(emitted.value.wat);
  const bytes = assemble(emitted.value.wat, { optimize: !values.O0 });
  if (bytes._tag === "Err") {
    failures++;
    log(`✗ ${p.name}: ${bytes.error}`);
    continue;
  }
  if (values.out !== undefined) {
    mkdirSync(values.out, { recursive: true });
    writeFileSync(join(values.out, `${p.name}.wat`), emitted.value.wat);
    writeFileSync(join(values.out, `${p.name}.wasm`), bytes.value);
  }
  const wasm = instantiate(bytes.value, emitted.value);
  const js = jsBindings(p);
  const rows = p.cases.map((c) => {
    const a = runJs(js, c);
    const b = runWasm(wasm, c);
    return { label: caseLabel(c), js: a, wasm: b, same: sameOutcome(a, b) };
  });
  const bad = rows.filter((r) => !r.same);
  if (bad.length > 0 && p.knownGap === undefined) failures++;
  const mark = bad.length === 0 ? "✓" : p.knownGap === undefined ? "✗" : "~";
  log(
    `${mark} ${p.name}: ${rows.length - bad.length}/${rows.length} cases match (${bytes.value.length} B wasm)`,
  );
  for (const r of bad) log(`    ${r.label}: js=${showOutcome(r.js)} wasm=${showOutcome(r.wasm)}`);
  if (p.knownGap !== undefined && bad.length > 0) log(`    known gap: ${p.knownGap}`);

  const deep = DEEP.filter((d) => d.program === p.name);
  for (const d of deep) {
    const t0 = performance.now();
    const got = runWasm(wasm, { call: d.call, args: d.args });
    const ms = (performance.now() - t0).toFixed(1);
    const jsDeep = runJs(js, { call: d.call, args: d.args });
    const okDeep = got.ok && Object.is(got.value, d.expect);
    if (!okDeep) failures++;
    log(
      `  ${okDeep ? "✓" : "✗"} deep ${d.call}(${d.args.join(", ")}) wasm=${showOutcome(got)} in ${ms} ms; js=${showOutcome(jsDeep)}`,
    );
  }

  if (values.node && values.out !== undefined) {
    const fnCases = p.cases.flatMap((c) => ("call" in c ? [c] : []));
    const nodeOut = nodeCheck(
      join(values.out, `${p.name}.wasm`),
      {
        exports: emitted.value.exports,
        ctors: emitted.value.ctors,
        labels: emitted.value.labels,
      },
      fnCases.map((c) => ({ call: c.call, args: c.args.map(enc) })),
    );
    const bunOut = fnCases.map((c) => {
      const got = runWasm(wasm, c);
      return got.ok ? showValue(got.value) : got.error;
    });
    const agree = JSON.stringify(nodeOut) === JSON.stringify(bunOut);
    if (!agree) failures++;
    if (!agree) log(`    node=${JSON.stringify(nodeOut)}\n    bun =${JSON.stringify(bunOut)}`);
    log(`  ${agree ? "✓" : "✗"} node (V8) agrees with bun (JSC) on ${fnCases.length} calls`);
  }
}

if (values.node && values.out === undefined) log("(--node needs --out <dir>)");
process.exit(failures === 0 ? 0 : 1);
