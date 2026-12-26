// Wasm against the JS and TS backends on compiler-shaped work and on the
// collections and strings of the prelude (bench/wasm/*.mochi). The TS backend is the baseline that matters for the
// compiler, which runs as the seed's TS output. The same source compiles to
// all three; a kernel's results must agree before it is timed, so a miscompile
// cannot pass as a speedup.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { compileTsSync, compileWasmSyncWith } from "@mochi-lang/compiler/compile/sync";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";
import { compileAndEval } from "@mochi-lang/test-support";
import type { BenchCase } from "./bench-suites";

type Kernel = (n: number, d: number) => number;
type KernelSpec = { readonly name: string; readonly n: number; readonly d: number };
type KernelFile = { readonly file: string; readonly kernels: readonly KernelSpec[] };

const OPTS = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };

const FILES: readonly KernelFile[] = [
  {
    file: "ast",
    kernels: [
      { name: "buildN", n: 20, d: 16 },
      { name: "foldN", n: 20, d: 16 },
      { name: "evalN", n: 200, d: 16 },
    ],
  },
  {
    file: "records",
    kernels: [
      { name: "buildN", n: 100, d: 16 },
      { name: "infoN", n: 100, d: 16 },
      { name: "shiftN", n: 100, d: 16 },
    ],
  },
  {
    file: "data",
    kernels: [
      { name: "pipeN", n: 200, d: 5000 },
      { name: "appendN", n: 4, d: 3000 },
      { name: "sortN", n: 20, d: 5000 },
      { name: "countN", n: 10, d: 5000 },
      { name: "pointsN", n: 1, d: 5000 },
      { name: "scanN", n: 40, d: 5000 },
      { name: "textN", n: 20, d: 5000 },
    ],
  },
];

const wasmBytes = (src: string): Uint8Array<ArrayBuffer> => {
  const r = compileWasmSyncWith(src, OPTS);
  if (r._tag === "Err") throw new Error(`wasm compile failed: ${JSON.stringify(r.error)}`);
  return r.value;
};

const instantiate = (bytes: Uint8Array<ArrayBuffer>): Record<string, Kernel> => {
  const mod = wasmModule(bytes);
  return new WebAssembly.Instance(mod, wasmImports(mod)).exports as Record<string, Kernel>;
};

// The TS backend's module, written under .cache so its runtime import resolves.
const importTs = async (
  root: string,
  file: string,
  src: string,
): Promise<Record<string, Kernel>> => {
  const r = compileTsSync(src, "@mochi-lang/compiler/runtime");
  if (r._tag === "Err") throw new Error(`ts compile failed: ${JSON.stringify(r.error)}`);
  const dir = join(root, ".cache/bench-wasm");
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${file}.ts`);
  writeFileSync(out, r.value);
  return (await import(pathToFileURL(out).href)) as Record<string, Kernel>;
};

// js, ts and wasm cases per kernel of one `bench/wasm/<file>.mochi`, plus module instantiation.
const fileCases = async (root: string, { file, kernels }: KernelFile): Promise<BenchCase[]> => {
  const src = readFileSync(join(root, `bench/wasm/${file}.mochi`), "utf8");
  const ts = await importTs(root, file, src);
  const bytes = wasmBytes(src);
  const w = instantiate(bytes);
  const names = kernels.map((k) => k.name);
  const js = compileAndEval(
    src.replaceAll("export let", "let"),
    `{ ${names.join(", ")} }`,
  ) as Record<string, Kernel>;
  const kernel = (from: Record<string, Kernel>, name: string): Kernel => {
    const f = from[name];
    if (!f) throw new Error(`kernel '${name}' is not exported`);
    return f;
  };
  return [
    {
      name: `wasm-${file} instantiate`,
      note: `${bytes.length} bytes`,
      run: () => instantiate(bytes),
    },
    ...kernels.flatMap(({ name, n, d }): BenchCase[] => {
      const [fw, fj, ft] = [kernel(w, name), kernel(js, name), kernel(ts, name)];
      const [a, b, c] = [fw(n, d), fj(n, d), ft(n, d)];
      if (!Object.is(a, b) || !Object.is(a, c)) {
        throw new Error(`${file} ${name}(${n}, ${d}): wasm ${a}, js ${b}, ts ${c}`);
      }
      const note = `n=${n} d=${d}`;
      return [
        { name: `wasm-${file} ${name} js`, note, run: () => fj(n, d) },
        { name: `wasm-${file} ${name} ts`, note, run: () => ft(n, d) },
        { name: `wasm-${file} ${name} wasm`, note, run: () => fw(n, d) },
      ];
    }),
  ];
};

/** Compiles `bench/wasm/data.mochi` and runs each of its kernels once on wasm. */
export const runDataKernels = (root: string): void => {
  const w = instantiate(wasmBytes(readFileSync(join(root, "bench/wasm/data.mochi"), "utf8")));
  for (const { name, n, d } of FILES.find((f) => f.file === "data")?.kernels ?? []) {
    if (!Number.isFinite(w[name]?.(n, d))) throw new Error(`kernel '${name}' failed`);
  }
};

/** The cases of every kernel file in `bench/wasm/`. */
export const wasmAstCases = async (root: string): Promise<BenchCase[]> =>
  (await Promise.all(FILES.map((f) => fileCases(root, f)))).flat();
