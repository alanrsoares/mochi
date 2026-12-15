// Wasm against the JS and TS backends on compiler-shaped work
// (bench/wasm/*.mochi). The TS backend is the baseline that matters for the
// compiler, which runs as the seed's TS output. The same source compiles to
// all three; a kernel's results must agree before it is timed, so a miscompile
// cannot pass as a speedup.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { compileTsSync, compileWasmSyncWith } from "@mochi/compiler/compile/sync";
import { compileAndEval } from "@mochi/test-support";
import type { BenchCase } from "./bench-suites";

type Kernel = (n: number, d: number) => number;
type KernelSpec = { readonly name: string; readonly n: number; readonly d: number };

const OPTS = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };

const AST_KERNELS: readonly KernelSpec[] = [
  { name: "buildN", n: 20, d: 16 },
  { name: "foldN", n: 20, d: 16 },
  { name: "evalN", n: 200, d: 16 },
];

const wasmBytes = (src: string): Uint8Array<ArrayBuffer> => {
  const r = compileWasmSyncWith(src, OPTS);
  if (r._tag === "Err") throw new Error(`wasm compile failed: ${JSON.stringify(r.error)}`);
  return r.value;
};

const instantiate = (bytes: Uint8Array<ArrayBuffer>): Record<string, Kernel> =>
  new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as Record<string, Kernel>;

// The TS backend's module, written under .cache so its runtime import resolves.
const importTs = async (root: string, src: string): Promise<Record<string, Kernel>> => {
  const r = compileTsSync(src, "@mochi/compiler/runtime");
  if (r._tag === "Err") throw new Error(`ts compile failed: ${JSON.stringify(r.error)}`);
  const dir = join(root, ".cache/bench-wasm");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "ast.ts");
  writeFileSync(file, r.value);
  return (await import(pathToFileURL(file).href)) as Record<string, Kernel>;
};

/** js, ts and wasm cases per kernel of `bench/wasm/ast.mochi`, plus module instantiation. */
export const wasmAstCases = async (root: string): Promise<BenchCase[]> => {
  const src = readFileSync(join(root, "bench/wasm/ast.mochi"), "utf8");
  const ts = await importTs(root, src);
  const bytes = wasmBytes(src);
  const w = instantiate(bytes);
  const names = AST_KERNELS.map((k) => k.name);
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
      name: "wasm-ast instantiate",
      note: `${bytes.length} bytes`,
      run: () => instantiate(bytes),
    },
    ...AST_KERNELS.flatMap(({ name, n, d }): BenchCase[] => {
      const [fw, fj, ft] = [kernel(w, name), kernel(js, name), kernel(ts, name)];
      const [a, b, c] = [fw(n, d), fj(n, d), ft(n, d)];
      if (!Object.is(a, b) || !Object.is(a, c)) {
        throw new Error(`${name}(${n}, ${d}): wasm ${a}, js ${b}, ts ${c}`);
      }
      const note = `n=${n} d=${d}`;
      return [
        { name: `wasm-ast ${name} js`, note, run: () => fj(n, d) },
        { name: `wasm-ast ${name} ts`, note, run: () => ft(n, d) },
        { name: `wasm-ast ${name} wasm`, note, run: () => fw(n, d) },
      ];
    }),
  ];
};
