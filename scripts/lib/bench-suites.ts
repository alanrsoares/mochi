// The benchmark cases, shared by `bun run bench` (scripts/bench.ts, wall time)
// and the CodSpeed job (bench/codspeed.ts, instruction counts under Node).
// Runtime-neutral on purpose: no `Bun.*`, no `import.meta.dir`. The caller
// passes the repo root.
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  checkSync,
  compileSync,
  compileTsSync,
  emitDtsSyncWith,
  inferTypesSync,
} from "@mochi-lang/compiler/compile/sync";
import { defaultOptions } from "@mochi-lang/compiler/extensions";
import { loadGraph } from "@mochi-lang/compiler/graph";
import { buildModulesTsWith, compileGraph } from "@mochi-lang/compiler/module";
import { format } from "@mochi-lang/dx/format";
import { jsCases } from "./bench-js";
import { wasmAstCases } from "./bench-wasm";
import { vendorPluginsFor } from "./plugins";

/** One measured operation. `name` must stay stable across commits: history keys on it. */
export type BenchCase = {
  readonly name: string;
  /** Size context (lines, files, modules), kept out of `name`. */
  readonly note?: string;
  readonly run: () => unknown;
};

export type BenchSuite = {
  readonly describe: string;
  /** Read inputs and do any untimed setup, then hand back the cases. */
  readonly cases: (root: string) => Promise<readonly BenchCase[]>;
};

const FORMAT_FILES = [
  "packages/compiler/src/parser/parser.mochi",
  "packages/compiler/src/infer/infer-expr.mochi",
  "test/fixtures/snake/src/App.mochi",
];

const SKIP_DIRS = new Set(["node_modules", "dist"]);

/** Every `.mochi` file under `root`, relative, pruning dependency and build dirs. */
const repoMochiFiles = (root: string): string[] => {
  const out: string[] = [];
  const walk = (rel: string): void => {
    for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
      const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith(".")) walk(path);
      } else if (entry.name.endsWith(".mochi")) out.push(path);
    }
  };
  walk("");
  return out.toSorted();
};

/** A seed `Result`, read loosely: the host types it per call site. */
type SeedResult<A> = { _tag: string; value?: A; error?: unknown };

const expectOk = <A>(r: SeedResult<A>, what: string): A => {
  if (r._tag !== "Ok") throw new Error(`${what} failed: ${JSON.stringify(r.error).slice(0, 300)}`);
  return r.value as A;
};

const fmtCase = (root: string, rel: string): BenchCase => {
  const src = readFileSync(join(root, rel), "utf8");
  const plugins = vendorPluginsFor(rel);
  return {
    name: `fmt ${rel}`,
    note: `${src.split("\n").length} lines`,
    run: () => format(src, { plugins }),
  };
};

/** Load (lex+parse) and check+infer+codegen of one entry's module graph, as two cases. */
const compileCases = async (root: string, rel: string, label: string): Promise<BenchCase[]> => {
  const entry = join(root, rel);
  const src = readFileSync(entry, "utf8");
  const load = () => loadGraph(entry, src, (p) => readFile(p, "utf8"));
  const graph = expectOk(await load(), "load");
  return [
    { name: `${label}: load (lex+parse)`, run: () => load().resolve() },
    {
      name: `${label}: check+infer+codegen`,
      note: `${graph.length} modules`,
      run: () => expectOk(compileGraph(graph), "compile"),
    },
  ];
};

const SINGLE_FILES = ["examples/example.mochi", "packages/compiler/src/infer/scc.mochi"];

/** One file through each single-file pass, so a regression names the pass that caused it. */
const singleCases = (root: string, rel: string): BenchCase[] => {
  const src = readFileSync(join(root, rel), "utf8");
  const lines = `${src.split("\n").length} lines`;
  const runtime = "@mochi-lang/compiler/runtime";
  const passes: Record<string, () => unknown> = {
    "compile-js": () => expectOk(compileSync(src), "compile-js"),
    "compile-ts": () => expectOk(compileTsSync(src, runtime), "compile-ts"),
    dts: () => expectOk(emitDtsSyncWith(src, runtime, defaultOptions), "dts"),
    infer: () => expectOk(inferTypesSync(src), "infer"),
    check: () => checkSync(src),
  };
  return Object.entries(passes).map(([pass, run]) => ({
    name: `${pass} ${rel}`,
    note: lines,
    run,
  }));
};

const DRIVER = "packages/cli/src/driver.mochi";

/** Wall-time suites for `bun run bench`: real-sized inputs. */
export const SUITES: Record<string, BenchSuite> = {
  js: {
    describe: "emitted JavaScript on the workloads of the README chart",
    cases: async () => jsCases(),
  },
  fmt: {
    describe: "format three files of different sizes through @mochi-lang/dx/format",
    cases: async (root) => FORMAT_FILES.map((rel) => fmtCase(root, rel)),
  },
  "fmt:repo": {
    describe: "format every .mochi file in the repo, as fmt:check does",
    cases: async (root) => {
      const files = repoMochiFiles(root).map((rel) => ({
        src: readFileSync(join(root, rel), "utf8"),
        plugins: vendorPluginsFor(rel),
      }));
      return [
        {
          name: "fmt:repo",
          note: `${files.length} files`,
          run: () => {
            for (const f of files) format(f.src, { plugins: f.plugins });
          },
        },
      ];
    },
  },
  single: {
    describe: "single-file js / ts / dts / infer / check on a small and a compiler-module input",
    cases: async (root) => SINGLE_FILES.flatMap((rel) => singleCases(root, rel)),
  },
  compile: {
    describe: "load, compile and build as TypeScript the packages/cli/src/driver.mochi graph",
    cases: async (root) => [
      ...(await compileCases(root, DRIVER, "compile")),
      {
        name: "compile: build ts",
        run: () =>
          expectOk(
            buildModulesTsWith(join(root, DRIVER), "@mochi-lang/compiler/runtime", defaultOptions),
            "build ts",
          ),
      },
    ],
  },
  wasm: {
    describe: "wasm vs the JS and TS backends on AST kernels: variants, then span records",
    cases: (root) => wasmAstCases(root),
  },
};

/**
 * Suites for CodSpeed's simulation mode (bench/codspeed.ts). Valgrind runs V8
 * unoptimized and about 60x slower, so the full cases take over 25 minutes.
 * Instruction counts are deterministic, so small inputs still show a relative
 * change: a formatter file, a plugin-heavy component, and a two-module graph
 * (`ctors.mochi` importing `ast.mochi`) for cross-module inference. That graph is
 * a fixed copy in `bench/graph`: with the live files, a new function in them read
 * as a slower compiler. Change the copy only when the language no longer accepts it.
 * The `js` suite is the only one that runs emitted JavaScript, not the compiler.
 */
export const CODSPEED_SUITES: Record<string, BenchSuite> = {
  fmt: {
    describe: "format a compiler module and a JSX component",
    cases: async (root) => [
      fmtCase(root, "packages/compiler/src/infer/scc.mochi"),
      fmtCase(root, "test/fixtures/snake/src/App.mochi"),
    ],
  },
  compile: {
    describe: "load and compile the bench/graph/ctors.mochi module graph",
    cases: (root) => compileCases(root, "bench/graph/ctors.mochi", "compile ctors"),
  },
  js: {
    describe: "emitted JavaScript, one operation of each README chart workload",
    cases: async () => jsCases(() => 1),
  },
};
