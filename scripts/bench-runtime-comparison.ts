// Compare actual Mochi output with equivalent handwritten JS, not historical output.
// The workloads are in lib/bench-js.ts. Takes about a minute; run it on an idle machine.
// bun scripts/bench-runtime-comparison.ts
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { join } from "node:path";
import { emitWorkload, JS_WORKLOADS, workloadSetup } from "./lib/bench-js";
import { repoPath } from "./lib/repo";

type Measurement = {
  readonly version: string;
  readonly batch: number;
  readonly median: number;
  readonly samples: readonly number[];
};
type Run = Measurement & {
  readonly round: number;
  readonly workload: string;
  readonly engine: string;
  readonly variant: string;
};

// Warm up for 120 ms, then size the batch so that one sample lasts about 10 ms.
// The two variants can differ by 200x, so one fixed batch cannot suit both.
const TIMING = `
let warmed = 0;
const from = performance.now();
while (performance.now() - from < 120 || warmed < 20) { verify(run(input)); warmed++; }
let probe = 0;
const probed = performance.now();
while (performance.now() - probed < 10) { run(input); probe++; }
const batch = probe;
const samples = Array.from({ length: 9 }, () => {
  let value;
  const start = performance.now();
  for (let i = 0; i < batch; i++) value = run(input);
  const elapsed = (performance.now() - start) / batch;
  verify(value);
  return elapsed;
});
console.log(JSON.stringify({
  version: typeof Bun === "undefined" ? process.version : Bun.version,
  batch,
  median: samples.toSorted((a, b) => a - b)[4],
  samples,
}));
`;

const out = repoPath(".cache", "bench", "runtime-comparison");
mkdirSync(out, { recursive: true });
const compiled = JS_WORKLOADS.map((workload) => ({ ...workload, emitted: emitWorkload(workload) }));
const variantsOf = (workload: (typeof compiled)[number]) => [
  { name: "mochi", code: workload.emitted },
  { name: "javascript", code: workload.javascript },
];
const fileOf = (workload: string, variant: string): string =>
  join(out, `${workload}-${variant}.mjs`);
for (const workload of compiled) {
  for (const { name, code } of variantsOf(workload)) {
    writeFileSync(fileOf(workload.name, name), `${workloadSetup(workload, code)}${TIMING}`);
  }
}

const runs: Run[] = [];
for (const round of [0, 1, 2, 3]) {
  for (const workload of compiled) {
    const variants = variantsOf(workload);
    for (const variant of round % 2 ? variants.toReversed() : variants) {
      for (const engine of round % 2 ? ["node", "bun"] : ["bun", "node"]) {
        const result = spawnSync(engine, [fileOf(workload.name, variant.name)], {
          encoding: "utf8",
        });
        if (result.status !== 0) throw new Error(result.stderr || "benchmark failed");
        const measurement: Measurement = JSON.parse(result.stdout);
        runs.push({
          round,
          workload: workload.name,
          engine,
          variant: variant.name,
          ...measurement,
        });
      }
    }
  }
  console.log(`round ${round + 1} of 4 done`);
}

// The table and ranges of docs/benchmarks/runtime-comparison-benchmark.md, ready to paste.
const micros = (ms: number): string => (ms * 1000).toFixed(1);
const medians = (workload: string, engine: string, variant: string): readonly number[] =>
  runs
    .filter((r) => r.workload === workload && r.engine === engine && r.variant === variant)
    .map((r) => r.median)
    .toSorted((a, b) => a - b);
const columns = ["bun", "node"].flatMap((engine) =>
  ["mochi", "javascript"].map((variant) => ({ engine, variant })),
);
const row =
  (cell: (sorted: readonly number[]) => string) => (workload: (typeof compiled)[number]) =>
    `| ${workload.title} | ${columns.map((c) => cell(medians(workload.name, c.engine, c.variant))).join(" | ")} |`;
console.log(
  [
    ...compiled.map(row((sorted) => micros((sorted[1]! + sorted[2]!) / 2))),
    "",
    ...compiled.map(row((sorted) => `${micros(sorted[0]!)}–${micros(sorted[3]!)}`)),
  ].join("\n"),
);

writeFileSync(
  join(out, "results.json"),
  `${JSON.stringify(
    {
      measured: new Date().toISOString(),
      compilerRevision: spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim(),
      environment: `${platform()} ${arch()}`,
      workloads: compiled.map(({ name, title, size, source, javascript, driver, emitted }) => ({
        name,
        title,
        size,
        source,
        javascript,
        driver,
        emitted,
      })),
      runs,
    },
    null,
    2,
  )}\n`,
);
