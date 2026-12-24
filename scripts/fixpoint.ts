// Ticket 0007 / 0013 — self-hosting fixpoint driven through the SHIPPED binary
// (packages/cli/src/driver.mochi), not the TS test harness. Real disk IO, real CLI.
//
// Ceremony (PATH_TO_BOOTSTRAP §4, lifted to disk; ADR 0090):
//   seed  : the reviewed bootstrap/seed TypeScript graph -> a runnable mochic
//           (stage 1, executed by Bun).
//   stage2: the seed binary rebuilds the whole graph (`mochic build driver.mochi`).
//   stage3: a binary assembled from the stage-2 outputs rebuilds it again.
// Self-hosting is proved when stage2 ≡ stage3 byte-for-byte for every module.
// Behavioural regression evidence is the reviewed bootstrap conformance corpus
// (ADR 0105); this script measures reproducibility only.
//
// The build is CLOSED-WORLD (`mochic build`, the module graph), not per-file
// open-world: modules now share `ast.mochi`/`types.mochi` and pattern-match imported
// ctors, which only resolves with the whole graph in scope.
//
// Each stage runs in its own directory under a repo-local workspace (so Node
// module resolution finds @onrails/{pattern,result} in the repo node_modules).
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  BOOTSTRAP_SEED,
  fileSha256,
  HOST_SHIMS,
  REPO_ROOT,
  readSeedManifest,
  repoPath,
} from "./lib";

const root = REPO_ROOT;
const work = repoPath(".fixpoint-work");
const bootstrap = REPO_ROOT;
const seedRoot = BOOTSTRAP_SEED;

// Every bootstrap module reachable from driver.mochi, in dependency order. `build`
// discovers the graph itself; this list is what we read back and diff.
const MODULES = [
  "packages/compiler/src/ast/ast",
  "packages/compiler/src/ast/spans",
  "packages/compiler/src/ast/walk",
  "packages/compiler/src/ast/shift",
  "packages/compiler/src/ast/names",
  "packages/compiler/src/ast/pipe",
  "packages/compiler/src/ast/operators",
  "packages/compiler/src/ast/externs",
  "packages/compiler/src/doc/doc",
  "packages/compiler/src/format/format-api",
  "packages/compiler/src/check/usefulness",
  "packages/compiler/src/infer/types",
  "packages/compiler/src/prelude/prelude.gen",
  "packages/compiler/src/ast/ctors",
  "packages/compiler/src/infer/schemes",
  "packages/compiler/src/infer/vectors",
  "packages/compiler/src/infer/scc",
  "packages/compiler/src/infer/infer-err",
  "packages/compiler/src/extensions/plugin",
  "packages/compiler/src/extensions/plugins/jsx-schema.gen",
  "packages/compiler/src/extensions/plugins/jsx",
  "packages/compiler/src/extensions/plugins/preact",
  "packages/compiler/src/extensions/plugins/re-reduced",
  "packages/compiler/src/extensions/plugins/styled-cva",
  "packages/compiler/src/extensions/extensions",
  "packages/compiler/src/lexer/str-scan",
  "packages/compiler/src/lexer/lexer",
  "packages/compiler/src/parser/cursor",
  "packages/compiler/src/parser/parse-type",
  "packages/compiler/src/parser/parse-pat",
  "packages/compiler/src/parser/parse-expr",
  "packages/compiler/src/parser/parse-stmt",
  "packages/compiler/src/parser/parser",
  "packages/compiler/src/check/loop-rules",
  "packages/compiler/src/check/match-rules",
  "packages/compiler/src/check/name-rules",
  "packages/compiler/src/check/type-rules",
  "packages/compiler/src/check/check",
  "packages/compiler/src/errors/suggest",
  "packages/compiler/src/infer/infer-ctx",
  "packages/compiler/src/infer/infer-params",
  "packages/compiler/src/infer/infer-pat",
  "packages/compiler/src/infer/marks",
  "packages/compiler/src/infer/type-scope",
  "packages/compiler/src/infer/initial-env",
  "packages/compiler/src/infer/let-groups",
  "packages/compiler/src/infer/infer-expr",
  "packages/compiler/src/infer/literal-switches",
  "packages/compiler/src/infer/sized-arrays",
  "packages/compiler/src/infer/infer",
  "packages/compiler/src/codegen/literals",
  "packages/compiler/src/codegen/pattern",
  "packages/compiler/src/codegen/gen-opts",
  "packages/compiler/src/codegen/gen-ctx",
  "packages/compiler/src/codegen/lam-params",
  "packages/compiler/src/codegen/loops",
  "packages/compiler/src/codegen/forms",
  "packages/compiler/src/codegen/decls",
  "packages/compiler/src/codegen/refs",
  "packages/compiler/src/codegen/helpers",
  "packages/compiler/src/codegen/expr",
  "packages/compiler/src/codegen/codegen",
  "packages/compiler/src/dts/ts-types",
  "packages/compiler/src/codegen/ts-aliases",
  "packages/compiler/src/codegen/ts-names",
  "packages/compiler/src/codegen/ts-decls",
  "packages/compiler/src/codegen/ts-bindings",
  "packages/compiler/src/codegen/ts-externs",
  "packages/compiler/src/codegen/ts-hooks",
  "packages/compiler/src/codegen/typescript",
  "packages/compiler/src/check/symbols",
  "packages/compiler/src/ast/show-type-expr",
  "packages/compiler/src/format/text",
  "packages/compiler/src/format/comments",
  "packages/compiler/src/format/arity",
  "packages/compiler/src/format/surface",
  "packages/compiler/src/format/print-expr",
  "packages/compiler/src/format/print-stmt",
  "packages/compiler/src/format/format",
  "packages/compiler/src/dts/dts",
  "packages/compiler/src/query/hover-type",
  "packages/compiler/src/query/scope",
  "packages/compiler/src/query/hover",
  "packages/compiler/src/query/outline",
  "packages/compiler/src/query/specifier",
  "packages/compiler/src/query/trigger",
  "packages/compiler/src/query/completion",
  "packages/compiler/src/query/unused",
  "packages/compiler/src/module/load",
  "packages/compiler/src/module/shaders",
  "packages/compiler/src/module/type-module",
  "packages/compiler/src/module/check-graph",
  "packages/compiler/src/module/infer-graph",
  "packages/compiler/src/module/ts-graph",
  "packages/compiler/src/module/wasm-graph",
  "packages/compiler/src/module/glsl-graph",
  "packages/compiler/src/module/module",
  "packages/compiler/src/wasm/arrays",
  "packages/compiler/src/wasm/strings",
  "packages/compiler/src/wasm/code",
  "packages/compiler/src/wasm/keys",
  "packages/compiler/src/wasm/unpattern",
  "packages/compiler/src/wasm/collections",
  "packages/compiler/src/wasm/lift",
  "packages/compiler/src/wasm/mono",
  "packages/compiler/src/wasm/eta",
  "packages/compiler/src/wasm/link",
  "packages/compiler/src/wasm/layout",
  "packages/compiler/src/wasm/context",
  "packages/compiler/src/wasm/match",
  "packages/compiler/src/wasm/compare",
  "packages/compiler/src/wasm/imports",
  "packages/compiler/src/wasm/boundary",
  "packages/compiler/src/wasm/show",
  "packages/compiler/src/wasm/extern",
  "packages/compiler/src/wasm/lower",
  "packages/compiler/src/wasm/closures",
  "packages/compiler/src/wasm/gen",
  "packages/compiler/src/wasm/binary",
  "packages/compiler/src/wasm/portable-strings",
  "packages/compiler/src/wasm/emit",
  "packages/compiler/src/wasm/runtime",
  "packages/compiler/src/glsl/glsl-names",
  "packages/compiler/src/glsl/glsl-state",
  "packages/compiler/src/glsl/glsl-code",
  "packages/compiler/src/glsl/glsl-expr",
  "packages/compiler/src/glsl/glsl",
  "packages/compiler/src/compile/compile",
  "packages/cli/src/driver",
];
// Runtime deps the emitted compiler imports (hand-written + generated shim).
const RUNTIME_DEPS = HOST_SHIMS;
/**
 * The frozen seed is an OLDER graph than `MODULES` by construction: it is the
 * binary that compiles today's sources, so it predates any module those sources
 * added. Derive its file list from the manifest rather than from `MODULES`, or
 * every new compiler module would demand re-freezing the trust anchor just to
 * run the fixpoint (ADR 0090).
 */
const seedManifest = () => readSeedManifest(seedRoot);

const seedFiles = (): string[] => Object.keys(seedManifest().files);

const seedEntry = (): string => {
  const files = seedFiles();
  if (files.includes("packages/cli/src/driver.ts")) return "packages/cli/src/driver.ts";
  if (files.includes("packages/cli/src/driver.js")) return "packages/cli/src/driver.js";
  throw new Error("bootstrap seed missing packages/cli/src/driver.ts");
};

const bun = (args: string[], cwd = root) => execFileSync("bun", args, { cwd, encoding: "utf8" });

// Copy the files that make a directory a runnable mochic: the compiled module
// JS already present there, plus the runtime deps.
const placeRuntimeDeps = (fromDir: string, dir: string) => {
  for (const dep of RUNTIME_DEPS) {
    mkdirSync(join(dir, dep, ".."), { recursive: true });
    cpSync(join(fromDir, dep), join(dir, dep));
  }
};

const copyModule = (fromRoot: string, toRoot: string, m: string, ext: string) => {
  const dest = join(toRoot, `${m}${ext}`);
  mkdirSync(join(dest, ".."), { recursive: true });
  cpSync(join(fromRoot, `${m}${ext}`), dest);
};

const verifySeed = (): void => {
  const manifest = seedManifest();
  for (const file of seedFiles()) {
    const expected = manifest.files[file];
    if (!expected) throw new Error(`bootstrap seed manifest omits '${file}'`);
    const actual = fileSha256(join(seedRoot, file));
    if (actual !== expected) throw new Error(`bootstrap seed hash mismatch for '${file}'`);
  }
};

const copySeed = (toRoot: string): void => {
  mkdirSync(toRoot, { recursive: true });
  for (const file of seedFiles()) {
    const dest = join(toRoot, file);
    mkdirSync(join(dest, ".."), { recursive: true });
    cpSync(join(seedRoot, file), dest);
  }
};

// Rebuild the whole module graph with the mochic in `binDir`: copy every .mochi
// into `outDir`, then `mochic build driver.mochi` there (closed-world — one command
// walks the import graph and emits a .js beside each .mochi). Returns module -> JS.
const copySources = (outDir: string) => {
  mkdirSync(outDir, { recursive: true });
  for (const m of MODULES) copyModule(bootstrap, outDir, m, ".mochi");
};

const readModules = (dir: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of MODULES) out[m] = readFileSync(join(dir, `${m}.js`), "utf8");
  return out;
};

const compileAllWith = (binDir: string, outDir: string, entry: string): Record<string, string> => {
  copySources(outDir);
  bun([join(binDir, entry), "build", join(outDir, "packages/cli/src/driver.mochi")]);
  return readModules(outDir);
};

export type FixpointResult = {
  stage2: Record<string, string>;
  stage3: Record<string, string>;
};

export const runFixpoint = (): FixpointResult => {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  verifySeed();

  // --- frozen stage-1 binary (emitted TypeScript, executed by Bun) ---
  const seed = join(work, "seed");
  copySeed(seed);

  // --- stage 2: seed binary rebuilds the whole graph ---
  const s2dir = join(work, "s2");
  const stage2 = compileAllWith(seed, s2dir, seedEntry());
  placeRuntimeDeps(bootstrap, s2dir); // s2 is now itself a runnable binary

  // --- stage 3: stage-2 binary rebuilds it again ---
  const stage3 = compileAllWith(s2dir, join(work, "s3"), "packages/cli/src/driver.js");

  return { stage2, stage3 };
};

if (import.meta.main) {
  const { stage2, stage3 } = runFixpoint();
  let ok = true;
  for (const m of MODULES) {
    const fix = stage2[m] === stage3[m];
    if (!fix) ok = false;
    console.error(`  ${m.padEnd(8)} stage2≡stage3: ${fix ? "✓" : "✗"}`);
  }
  rmSync(work, { recursive: true, force: true });
  console.error(ok ? "\nfixpoint: PASS (shipped binary reproduces itself)" : "\nfixpoint: FAIL");
  if (!ok) process.exit(1);
}
