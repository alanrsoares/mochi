// ADR 0207's north-star: the self-hosted compiler, built by the wasm backend,
// compiles every corpus source to the same JavaScript and the same
// diagnostics as the JS build. The default suite excludes it; `test:full`
// and `check:north-star` run it, next to `seed:check`, which keeps the JS
// build (the frozen seed) current with the sources.
import { beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compileSync } from "@mochi-lang/compiler/compile/sync";
import { buildWasmWith } from "@mochi-lang/compiler/module";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";
import { repoPath } from "@mochi-lang/test-support";

const inRepo = (rel: string): string => repoPath(import.meta.url, rel);

import { BOOTSTRAP_BUILD_HOOK_MS } from "@mochi-lang/test-support/bootstrap";

type Compile = (src: string) => string;

const CORPUS = ["examples", "test/conformance", "packages/compiler/src"];
const sources = CORPUS.flatMap((dir) =>
  [...new Bun.Glob("**/*.mochi").scanSync(inRepo(dir))].map((f) => `${dir}/${f}`),
).toSorted();

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };
let mod: WebAssembly.Module;
let wasmCompile: Compile;

beforeAll(() => {
  const built = buildWasmWith(inRepo("test/wasm-self/entry.mochi"), opts);
  if (built._tag === "Err") throw new Error(built.error.map((e) => e.message).join("\n"));
  mod = wasmModule(built.value);
  const exports = new WebAssembly.Instance(mod, wasmImports(mod)).exports;
  wasmCompile = exports.compileJs as Compile;
}, BOOTSTRAP_BUILD_HOOK_MS);

const jsCompile: Compile = (src) => {
  const r = compileSync(src);
  return r._tag === "Ok"
    ? r.value
    : `error: ${r.error.map((e) => `${e.message}@${e.start}-${e.end}`).join("; ")}`;
};

test("the wasm compiler needs no host imports", () => {
  const hosted = new Set(["'", "wasm:js-string", "mochi:host"]);
  expect(WebAssembly.Module.imports(mod).filter((i) => !hosted.has(i.module))).toEqual([]);
});

test("the corpus is not empty", () => {
  expect(sources.length).toBeGreaterThan(100);
});

// One file compiles in milliseconds, but a loaded runner can stall past
// bun's 5 s default, so each case gets a wider budget.
test.each(sources)(
  "%s compiles the same on wasm as on JS",
  (file) => {
    const src = readFileSync(inRepo(file), "utf8");
    expect(wasmCompile(src)).toBe(jsCompile(src));
  },
  30_000,
);
