import { expect, test } from "bun:test";
import { compile } from "@mochi/compiler";
import { _curry, mul, pi, square } from "@mochi/compiler/runtime";
import { readRepo, repoPath } from "@mochi/test-support";
import { isErr } from "@onrails/result";
import comparison from "../docs/benchmarks/runtime-comparison.json";

const read = (path: string): string => readRepo(import.meta.url, path);

const micros = (ms: number): string => (ms * 1000).toFixed(1);

test("published JS comparison medians and ranges match all recorded process runs", () => {
  const report = read("docs/runtime-comparison-benchmark.md");
  const readme = read("README.md");
  expect(comparison.runs).toHaveLength(comparison.workloads.length * 16);
  for (const workload of comparison.workloads) {
    const medians: string[] = [];
    const ranges: string[] = [];
    for (const engine of ["bun", "node"]) {
      for (const variant of ["mochi", "javascript"]) {
        const runs = comparison.runs.filter(
          (run) =>
            run.workload === workload.name && run.engine === engine && run.variant === variant,
        );
        expect(runs.map((run) => run.round).toSorted()).toEqual([0, 1, 2, 3]);
        for (const run of runs) {
          expect(run.samples).toHaveLength(9);
          expect(run.samples.every((sample) => Number.isFinite(sample) && sample > 0)).toBe(true);
          expect(run.median).toBe(run.samples.toSorted((a, b) => a - b)[4]!);
        }
        const sorted = runs.map((run) => run.median).toSorted((a, b) => a - b);
        medians.push(micros((sorted[1]! + sorted[2]!) / 2));
        ranges.push(`${micros(sorted[0]!)}–${micros(sorted[3]!)}`);
      }
    }
    const cells = `| ${workload.title} | ${medians.join(" | ")} |`;
    expect(report).toContain(cells);
    expect(readme).toContain(cells);
    expect(report).toContain(`| ${workload.title} | ${ranges.join(" | ")} |`);
  }
});

type Frozen = (input: unknown) => unknown;
const optionalMatch = (run: Frozen): void => {
  let reads = 0;
  const rows = Array.from({ length: 250 }, () => ({
    get value() {
      reads++;
      return -7;
    },
  }));
  expect(run(rows)).toBe(-700_000);
  expect(reads).toBe(100_000);
  for (const value of [undefined, null, 0, 7]) {
    expect(run(Array.from({ length: 250 }, () => ({ value })))).toBe((value ?? 0) * 100_000);
  }
};
// Small and edge inputs, away from the one input that the benchmark times.
const frozenChecks: Readonly<Record<string, (run: Frozen) => void>> = {
  "variant-tree": (run) => {
    expect([0, 1, 2].map(run)).toEqual([1, 1, 5]);
  },
  dedupe: (run) => {
    const [first, later, other] = [{ id: 1 }, { id: 1 }, { id: 2 }];
    expect(run([])).toEqual([]);
    const kept = run([first, later, other]) as readonly unknown[];
    expect(kept).toHaveLength(2);
    expect(kept[0]).toBe(first);
    expect(kept[1]).toBe(other);
  },
  "tail-sum": (run) => {
    expect([0, 1, 2, 17].map(run)).toEqual([0, 0, 1, 136]);
  },
  "optional-match": optionalMatch,
  "record-pipeline": (run) => {
    expect(run([])).toBe(0);
    expect(
      run([
        { id: 1, active: false, amount: 99 },
        { id: 1, active: true, amount: 0 },
        { id: 1, active: true, amount: 99 },
        { id: 2, active: true },
        { id: 3, active: true, amount: -7 },
      ]),
    ).toBe(-7);
  },
  "result-chain": (run) => {
    expect([0, 1, 4, 5].map(run)).toEqual([0, 1, 4, 6]);
  },
  "string-scan": (run) => {
    expect(["", " ", "a b  c", "é 😀 "].map(run)).toEqual([0, 1, 3, 2]);
  },
  "array-scan": (run) => {
    expect([[], [3], [1, -2, 4]].map(run)).toEqual([0, 3, 3]);
  },
  "map-count": (run) => {
    expect(run([])).toEqual(new Map());
    expect(run(["b", "a", "b"])).toEqual(
      new Map([
        ["b", 2],
        ["a", 1],
      ]),
    );
  },
  "record-equality": (run) => {
    const rows = (y: (i: number) => number) =>
      Array.from({ length: 200 }, (_, i) => ({ x: 1, y: y(i) }));
    expect(run(rows(() => 2))).toBe(20_000);
    expect(run(rows((i) => i))).toBe(0);
  },
  "array-append": (run) => {
    expect([0, 3].map(run)).toEqual([[], [0, 1, 2]]);
  },
};

test("frozen Mochi and JS benchmark fixtures preserve representative workload behavior", () => {
  expect(Object.keys(frozenChecks)).toEqual(comparison.workloads.map((w) => w.name));
  for (const { name, driver, emitted, javascript } of comparison.workloads) {
    for (const code of [emitted, javascript]) {
      frozenChecks[name]!(new Function(`${code}\n${driver ?? ""}\nreturn run;`)() as Frozen);
    }
  }
});

test("benchmark widget matches the recorded comparison", () => {
  const result = Bun.spawnSync([
    "bun",
    repoPath(import.meta.url, "scripts/gen-benchmark-widget.ts"),
    "--check",
  ]);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
});

test("saved docs output panels match the current generator", () => {
  const result = Bun.spawnSync([
    "bun",
    repoPath(import.meta.url, "scripts/gen-docs-emit.ts"),
    "--check",
  ]);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
});

test("displayed JS and TS panels execute matching shape and record behavior", () => {
  for (const target of ["js", "ts"] as const) {
    const source = read(`apps/docs/src/examples/emit-shape.${target}.txt`);
    const js = new Bun.Transpiler({ loader: target })
      .transformSync(source)
      .replace(/^import .*$/gm, "");
    const run = new Function(
      "_curry",
      "mul",
      "pi",
      "square",
      `${js}\nreturn [area({ _tag: "Circle", _0: 2 }), area({ _tag: "Rect", _0: 3, _1: 4 }), (typeof widen$ === "undefined" ? widen : widen$)(3, { w: 2, label: "box" })];`,
    );
    expect(run(_curry, mul, pi, square)).toEqual([4 * Math.PI, 12, { w: 6, label: "box" }]);
  }
});

test("README sources compile and displayed outputs preserve record fields", () => {
  const readme = read("README.md");
  for (const match of readme.matchAll(/```reason\n([\s\S]*?)```/g)) {
    expect(isErr(compile(match[1]!))).toBe(false);
  }
  for (const target of ["js", "ts"] as const) {
    const source = readme.match(new RegExp(`\`\`\`${target}\\n([\\s\\S]*?)\`\`\``))![1]!;
    const js = new Bun.Transpiler({ loader: target }).transformSync(source);
    const run = new Function(
      `${js}\nreturn [greet({ age: 18, name: "Ada" }), greet({ age: 17, name: "Ada" }), birthday({ age: 17, name: "Ada" })];`,
    );
    expect(run()).toEqual(["Welcome, Ada", "Sorry, Ada", { age: 18, name: "Ada" }]);
  }
});
