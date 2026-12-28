import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { err, ok, type Result } from "@onrails/result";
import type { SeedModule } from "../../../../bootstrap/seed/module-host-types";
import {
  type CompilerOptions,
  type CompilerPlugin,
  defaultOptions,
  editorOptions,
  toSeedOptions,
} from "../extensions/options.ts";
import type { Stmt } from "../infer/host-types.ts";
import { loadSeed, seedPath } from "../seed/loader.ts";
import { invalidModuleMessage, wasmValid } from "../wasm/validate.ts";
import type {
  CompilerDiagnostic,
  CompilerExportOrigins,
  CompilerGraphInferOutput,
  CompilerGraphInferState,
  CompilerModuleOutput,
  CompilerOccurrence,
  CompilerPrelude,
  CompilerRecoveryGraphState,
  CompilerSymbolIndex,
} from "./graph.ts";
import { readFile, relSpec } from "./host.mjs";

export { reportErrors } from "./report.ts";

export type { CompilerOptions };
export { defaultOptions, editorOptions, relSpec };

/** The paths of the Mochi modules that a module's statements import, in source order. */
export const importedModules = (path: string, stmts: Stmt[]): string[] =>
  seed.importPaths(path, stmts).map(([, dep]) => dep);

/** A parsed graph module. `src` travels so each file's `"use open"` is visible. */
export type CompilerGraphModule = { path: string; src: string; stmts: Stmt[] };

const seed = loadSeed<SeedModule>("module.bundle.cjs");

/** The absolute path of the module that `spec` names in the module at `importer`. */
export const resolveImport = (importer: string, spec: string): string =>
  seed.resolveImport(importer, spec);

/**
 * Identifies the frozen seed: a hash of its manifest, which already hashes every
 * seed file. Output caches key on it so a refreeze invalidates them.
 */
export const compilerSeedId = (): string =>
  createHash("sha256")
    .update(readFileSync(seedPath("manifest.json")))
    .digest("hex");

export const buildModulesWith = (
  entry: string,
  opts: CompilerOptions,
): Result<CompilerModuleOutput[], CompilerDiagnostic[]> =>
  seed.buildModulesWith(entry, toSeedOptions(opts));

export const buildModules = (entry: string): Result<CompilerModuleOutput[], CompilerDiagnostic[]> =>
  buildModulesWith(entry, defaultOptions);

export const buildModulesTsWith = (
  entry: string,
  runtimeImport: string,
  opts: CompilerOptions,
): Result<CompilerModuleOutput[], CompilerDiagnostic[]> =>
  seed.buildModulesTsWith(entry, runtimeImport, toSeedOptions(opts));

export const buildModulesTs = (
  entry: string,
  runtimeImport: string,
): Result<CompilerModuleOutput[], CompilerDiagnostic[]> =>
  buildModulesTsWith(entry, runtimeImport, defaultOptions);

/** The module graph from `entry` as one WebAssembly module (ADR 0177). */
export const buildWasmWith = (
  entry: string,
  opts: CompilerOptions,
): Result<Uint8Array<ArrayBuffer>, CompilerDiagnostic[]> => {
  const result = seed.buildWasmWith(entry, toSeedOptions(opts));
  if (result._tag === "Err") return result;
  const bytes = Uint8Array.from(result.value);
  // An invalid module is an emitter bug; report it here, not when the host loads the file.
  return wasmValid(bytes)
    ? ok(bytes)
    : err([{ kind: "check", message: invalidModuleMessage(bytes), start: 0, end: 0 }]);
};

/**
 * The function `name` of the module at `entry` as a GLSL ES 3.00 fragment shader
 * (ADR 0282). Its type is `(uniforms, varyings) => Option<Vec4>`.
 */
export const buildGlslWith = (
  entry: string,
  name: string,
  opts: CompilerOptions,
): Result<string, CompilerDiagnostic[]> => seed.buildGlslWith(entry, name, toSeedOptions(opts));

/** What a wasm graph build keeps for the next one; one cache per options (ADR 0233). */
export type WasmBuildCache = Parameters<SeedModule["compileGraphWasmCached"]>[0];
export const emptyWasmCache: WasmBuildCache = seed.freshWasmCache();
export type WasmBuilt = {
  bytes: Uint8Array<ArrayBuffer>;
  cache: WasmBuildCache;
  /** The modules inferred again; the others came from the cache. */
  fresh: string[];
};

/** `buildWasmWith`, reusing the inference that `cache` kept (ADR 0233). */
export const buildWasmCached = (
  cache: WasmBuildCache,
  entry: string,
  opts: CompilerOptions,
): Result<WasmBuilt, CompilerDiagnostic[]> => {
  const o = toSeedOptions(opts);
  const graph = seed.loadGraphWith(entry, o.plugins);
  if (graph._tag === "Err") return err([graph.error]);
  const result = seed.compileGraphWasmCached(cache, graph.value, o);
  if (result._tag === "Err") return result;
  const bytes = Uint8Array.from(result.value.bytes);
  return wasmValid(bytes)
    ? ok({ bytes, cache: result.value.cache, fresh: result.value.fresh })
    : err([{ kind: "check", message: invalidModuleMessage(bytes), start: 0, end: 0 }]);
};

/**
 * The `.mochi` files that a build of `entry` reads, for a watcher (ADR 0234).
 * It scans import text, so it also works while a module does not parse, and it
 * lists an imported file that does not exist yet.
 */
export const graphFiles = (entry: string): readonly string[] => {
  const files = new Set([resolve(entry)]);
  // A Set's iterator also visits the items added during the loop.
  for (const file of files) {
    const src = readFile(file);
    if (src._tag === "Err") continue;
    // Space and line comments may stand between `from` and its string.
    for (const [, word, from = ""] of src.value.matchAll(
      /\b(from|import)(?:\s|\/\/[^\n]*)*"([^"]+)"/g,
    )) {
      const dep = seed.importPath(file, from, word === "import");
      if (dep._tag === "Some" && dep.value.endsWith(".mochi")) files.add(dep.value);
    }
  }
  return [...files];
};

export const compileGraph = (
  modules: CompilerGraphModule[],
  plugins?: readonly CompilerPlugin[],
): Result<CompilerModuleOutput[], CompilerDiagnostic[]> =>
  seed.compileGraphWith(modules, toSeedOptions({ ...editorOptions, plugins }));

export const inferGraphTypes = (
  modules: CompilerGraphModule[],
  plugins?: readonly CompilerPlugin[],
): Result<CompilerGraphInferOutput[], CompilerDiagnostic> =>
  seed.inferGraphTypesWith(modules, toSeedOptions({ ...defaultOptions, plugins }));

export const freshInferGraphState = (): CompilerGraphInferState => seed.freshInferGraphState();

export const inferGraphTypesFrom = (
  state: CompilerGraphInferState,
  modules: CompilerGraphModule[],
  plugins?: readonly CompilerPlugin[],
): Result<CompilerGraphInferState, CompilerDiagnostic> =>
  seed.inferGraphTypesFromWith(state, modules, toSeedOptions({ ...defaultOptions, plugins }));

export const freshRecoveryGraphState = (): CompilerRecoveryGraphState =>
  seed.freshRecoveryGraphState();

/**
 * Recover one module over a state holding its dependencies. `isEntry` says
 * whether it is the graph entry, which `strictEntry` judges strictly.
 */
export const recoverModule = (
  state: CompilerRecoveryGraphState,
  module: CompilerGraphModule,
  isEntry: boolean,
  plugins?: readonly CompilerPlugin[],
): CompilerRecoveryGraphState =>
  seed.recoverModuleWith(state, module, isEntry, toSeedOptions({ ...editorOptions, plugins }));

/** The entries `path` published into `state`, with no errors (ADR 0111). */
export const recoverySliceOf = (
  state: CompilerRecoveryGraphState,
  path: string,
): CompilerRecoveryGraphState => seed.recoverySliceOf(state, path);

/** `b`'s modules after `a`'s. */
export const mergeRecoveryStates = (
  a: CompilerRecoveryGraphState,
  b: CompilerRecoveryGraphState,
): CompilerRecoveryGraphState => seed.mergeRecoveryStates(a, b);

/** The entries and typed output `path` added to `state` (ADR 0111). */
export const inferSliceOf = (
  state: CompilerGraphInferState,
  path: string,
): CompilerGraphInferState => seed.inferSliceOf(state, path);

/** `b`'s modules after `a`'s. */
export const mergeInferStates = (
  a: CompilerGraphInferState,
  b: CompilerGraphInferState,
): CompilerGraphInferState => seed.mergeInferStates(a, b);

export const exportedOrigins = (path: string, stmts: Stmt[]): CompilerExportOrigins =>
  seed.exportedOrigins(path, stmts);

export const symbolOccurrences = (stmts: readonly Stmt[]): CompilerOccurrence[] =>
  seed.symbolOccurrences(stmts as Stmt[]);

/** The full symbol index of `stmts` at `path` (`packages/compiler/src/check/symbols.mochi`). */
export const symbolIndex = (
  path: string,
  origins: CompilerExportOrigins,
  prelude: CompilerPrelude,
  stmts: Stmt[],
): CompilerSymbolIndex => seed.symbolIndex(path, origins, prelude, stmts) as CompilerSymbolIndex;

/** `.d.ts` text for one source file, emitted by the frozen bootstrap graph. */
export const emitDts = (src: string, runtimeImport: string): Result<string, CompilerDiagnostic[]> =>
  seed.emitDts(src, runtimeImport);

/**
 * `.d.ts` for one file, typed through its own import graph so a namespace-
 * imported type prints as `Alias.T` (ADR 0046). Reads dependencies from disk
 * through the seed's own host shim, like the other graph entry points.
 */
export const emitDtsForFileWith = (
  entry: string,
  runtimeImport: string,
  opts: CompilerOptions,
): Result<string, CompilerDiagnostic> =>
  seed.emitDtsForFileWith(entry, runtimeImport, toSeedOptions(opts));

export const emitDtsForFile = (
  entry: string,
  runtimeImport: string,
): Result<string, CompilerDiagnostic> => emitDtsForFileWith(entry, runtimeImport, defaultOptions);
