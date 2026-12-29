/**
 * Bun loader for `.mochi` files. Compiles through the module graph so imported
 * names keep their inferred schemes (single-file `compile` would treat them as
 * unbound in strict mode). Relative imports stay `.mochi` so Bun re-enters here.
 *
 * Any Bun process that imports `.mochi` registers it via `@mochi-lang/bun/preload`
 * (ADR 0108). Pair with bunfig `[loader] ".mochi" = "js"` so `bun test` treats `*.spec.mochi`
 * as test files (scanner requires a JS-like extension). This plugin is what
 * actually compiles — the loader mapping is discovery-only.
 *
 * The compiler plugins come from the nearest `mochi.plugins.ts` above the file, as in the
 * editor (ADR 0317).
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { findPluginsFile, loadManifest } from "@mochi-lang/compiler/extensions/manifest";
import type { CompilerDiagnostic } from "@mochi-lang/compiler/graph";
import { buildModulesWith, compilerSeedId, reportErrors } from "@mochi-lang/compiler/module";
import { isErr } from "@onrails/result";
import type { BunPlugin } from "bun";

type MochiJsByPath = Map<string, string>;

/**
 * One entry's compiled graph on disk: the source hash of every module it read,
 * and every module's output. Any changed source or a refrozen seed misses.
 */
type GraphCacheEntry = {
  readonly sources: Record<string, string>;
  readonly outputs: Record<string, string>;
};

/** Bump when the entry shape or the compile options below change. */
const CACHE_VERSION = 3;

const sha256 = (text: string | Buffer): string => createHash("sha256").update(text).digest("hex");

/**
 * `bun test --parallel` isolates every file, so an in-memory cache never
 * outlives one spec and each would recompile the compiler graph it imports.
 * `MOCHI_BUN_CACHE=0` turns the disk cache off.
 */
const cacheDir = (): string | null =>
  process.env.MOCHI_BUN_CACHE === "0"
    ? null
    : (process.env.MOCHI_BUN_CACHE_DIR ??
      join(process.cwd(), "node_modules", ".cache", "mochi-bun"));

let seedId: string | undefined;
const cacheFile = (dir: string, abs: string, manifest: string | null): string => {
  seedId ??= compilerSeedId();
  const plugins = manifest === null ? "" : `${manifest}\0${readSource(manifest) ?? ""}`;
  return join(dir, `${sha256(`${CACHE_VERSION}\0${seedId}\0${abs}\0${plugins}`)}.json`);
};

const readSource = (path: string): string | null => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

const isStringRecord = (value: unknown): value is Record<string, string> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((item) => typeof item === "string");

/** A corrupt or foreign entry is a miss, not an error: the compile rewrites it. */
const parseEntry = (raw: string): GraphCacheEntry | null => {
  try {
    const entry = JSON.parse(raw) as Partial<GraphCacheEntry> | null;
    return isStringRecord(entry?.sources) && isStringRecord(entry?.outputs)
      ? { sources: entry.sources, outputs: entry.outputs }
      : null;
  } catch {
    return null;
  }
};

const readCached = (file: string): MochiJsByPath | null => {
  const raw = readSource(file);
  const entry = raw === null ? null : parseEntry(raw);
  if (entry === null) return null;
  for (const [path, hash] of Object.entries(entry.sources)) {
    const src = readSource(path);
    if (src === null || sha256(src) !== hash) return null;
  }
  return new Map(Object.entries(entry.outputs));
};

/**
 * Write then rename, so a parallel reader never sees a half-written entry.
 * Best effort: an unwritable cache dir costs the next run a recompile, never
 * this one its output.
 */
const writeCached = (dir: string, file: string, graph: MochiJsByPath): void => {
  const sources: Record<string, string> = {};
  for (const path of graph.keys()) {
    const src = readSource(path);
    if (src === null) return;
    sources[path] = sha256(src);
  }
  const entry: GraphCacheEntry = { sources, outputs: Object.fromEntries(graph) };
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(tmp, JSON.stringify(entry));
    renameSync(tmp, file);
  } catch {
    // Cleanup can fail the same way the write did (a file where a dir should be).
    try {
      rmSync(tmp, { force: true });
    } catch {}
  }
};

/** Compile `entry` and every reachable `.mochi` module, reusing a disk entry when current. */
export const compileMochiGraph = async (entry: string): Promise<MochiJsByPath> => {
  const abs = resolve(entry);
  const dir = cacheDir();
  const manifest = findPluginsFile(dirname(abs));
  const file = dir === null ? null : cacheFile(dir, abs, manifest);
  const cached = file === null ? null : readCached(file);
  if (cached !== null) return cached;
  const graph = compileGraph(abs, manifest === null ? undefined : await loadManifest(manifest));
  if (dir !== null && file !== null) writeCached(dir, file, graph);
  return graph;
};

/** The error of a failed compile. It has no stack, or Bun prints the source of this file above it. */
const compileFailure = (abs: string, errors: readonly CompilerDiagnostic[]): SyntaxError => {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 0;
  const failure = new SyntaxError(
    `Mochi compilation failed for ${abs}:\n${reportErrors(relative(process.cwd(), abs), errors)}`,
  );
  Error.stackTraceLimit = limit;
  return failure;
};

/** A failed assertion shows its place in the `.mochi` file (ADR 0338). */
const PLACED = 'import { placed as $placed } from "@mochi-lang/test/runtime";\n';

const compileGraph = (abs: string, plugins?: readonly CompilerPlugin[]): MochiJsByPath => {
  const result = buildModulesWith(abs, {
    open: false,
    runtime: true,
    docs: true,
    // Relative imports stay `.mochi` so Bun re-enters this loader for siblings.
    moduleExt: ".mochi",
    strictEntry: false,
    sites: { from: "@mochi-lang/test", names: ["assertEq", "ok", "throws"] },
    ...(plugins && { plugins }),
  });
  if (isErr(result)) throw compileFailure(abs, result.error);
  const graph: MochiJsByPath = new Map();
  for (const { path, js } of result.value)
    graph.set(path, js.includes("$placed(") ? `${js}\n${PLACED}` : js);
  return graph;
};

export const compileMochiFile = async (entry: string): Promise<string> => {
  const abs = resolve(entry);
  const graph = await compileMochiGraph(abs);
  const js = graph.get(abs);
  if (js === undefined) throw new SyntaxError(`Mochi graph omitted '${abs}'`);
  return js;
};

export const mochiPlugin: BunPlugin = {
  name: "mochi",
  setup(build) {
    // Per-build: one graph compile serves every sibling load in this build, and a
    // later `Bun.build` recompiles instead of reusing stale output.
    const outputCache: MochiJsByPath = new Map();
    build.onLoad({ filter: /\.mochi$/ }, async (args) => {
      const path = resolve(args.path);
      const cached = outputCache.get(path);
      if (cached !== undefined) return { contents: cached, loader: "js" as const };
      const graph = await compileMochiGraph(path);
      for (const [p, js] of graph) outputCache.set(p, js);
      const contents = outputCache.get(path);
      if (contents === undefined) throw new SyntaxError(`Mochi graph omitted '${path}'`);
      return { contents, loader: "js" as const };
    });
  },
};
