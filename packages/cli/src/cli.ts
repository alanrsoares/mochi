#!/usr/bin/env bun
/**
 * Host CLI — composes the self-hosted core (compile / build / dts / ts),
 * `@mochi-lang/dx` (`fmt`), and `@mochi-lang/codemod` (`codemod`). Not part of the
 * bootstrap mirror (ADR 0048). Every compile path is the frozen bootstrap
 * graph: `--open` and `--no-docs` are options it takes, not a TypeScript
 * fallback.
 */

import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  expandMochiGlobs,
  loadTransform,
  printProjectErrors,
  transformProject,
} from "@mochi-lang/codemod";
import { compileSyncWith, compileTsSyncWith } from "@mochi-lang/compiler/compile/sync";
import { type Diagnostic, formatError } from "@mochi-lang/compiler/errors";
import { findPluginsFile, loadManifest } from "@mochi-lang/compiler/extensions/manifest";
import {
  type CompilerDiagnostic,
  type CompilerModuleOutput,
  decodeModulePath,
} from "@mochi-lang/compiler/graph";
import {
  buildModulesTsWith,
  buildModulesWith,
  buildWasmCached,
  type CompilerOptions,
  emitDtsForFileWith,
  emptyWasmCache,
  graphFiles,
  relSpec,
  reportErrors,
  resolveImport,
  type WasmBuildCache,
} from "@mochi-lang/compiler/module";
import {
  portableGaps,
  portableHost,
  portableLiterals,
  portableStrings,
} from "@mochi-lang/compiler/wasm/portable";
import { format } from "@mochi-lang/dx/format";
import { match } from "@onrails/pattern";
import { isErr, type Result } from "@onrails/result";
import pkg from "../package.json";
import { formatOutput, type OutputLanguage } from "./format-output";
import { init } from "./init";

const USAGE = `usage: mochi [--open] [--no-docs] <file.mochi>
       mochi init <folder>
       mochi check [--open] [file.mochi|dir …]
       mochi build [--emit=ts|wasm] [--open] [--no-docs] <entry.mochi>
       mochi build --emit=wasm [--watch] [--portable] <entry.mochi>
       mochi ts [--open] [--no-docs] <file.mochi>
       mochi dts [--write] [--open] [--no-docs] <file.mochi|dir>
       mochi fmt [--write] <file.mochi>
       mochi codemod <transform.ts> [--write|--check] [--strict] <globs…>
       mochi --version | --help`;

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === "--version" || cmd === "-V") {
  // Exit only after the flush: process.exit can drop output queued on a full pipe.
  await new Promise<void>((done) => process.stdout.write(`mochi ${pkg.version}\n`, () => done()));
  process.exit(0);
}

if (cmd === "--help" || cmd === "-h") {
  await new Promise<void>((done) => process.stdout.write(`${USAGE}\n`, () => done()));
  process.exit(0);
}

function formatted(source: string, language: OutputLanguage): string {
  const result = formatOutput(source, { language });
  if (isErr(result)) {
    console.error(result.error.message);
    process.exit(1);
  }
  return result.value;
}

function printDiags(es: Diagnostic | Diagnostic[], src?: string): void {
  const list = Array.isArray(es) ? es : [es];
  for (let i = 0; i < list.length; i++) {
    if (i > 0) console.error("");
    console.error(formatError(list[i]!, src));
  }
}

function requireArg(path: string | undefined, usage: string): string {
  if (!path) {
    console.error(usage);
    process.exit(1);
  }
  return path;
}

/** The text of a source file. A missing file or a directory is an error, not a crash. */
async function readSource(path: string): Promise<string> {
  try {
    return await Bun.file(path).text();
  } catch (e) {
    console.error(`${path}: cannot read file (${(e as NodeJS.ErrnoException).code ?? e})`);
    process.exit(1);
  }
}

function die(es: Diagnostic | Diagnostic[], src?: string): never {
  printDiags(es, src);
  process.exit(1);
}

/** Print each error at its place in the file that has it. */
function printCompiler(
  entry: string,
  errors: readonly CompilerDiagnostic[],
  entrySrc?: string,
): void {
  console.error(reportErrors(entry, errors, entrySrc));
}

/** The nearest plugin manifest above `file`. */
const manifestOf = (file: string): string | null => findPluginsFile(dirname(resolve(file)));

/** The compile options for `file`: the flags, and the plugins of its project. */
async function optionsFor(file: string, flags: readonly string[]): Promise<CompilerOptions> {
  const manifest = manifestOf(file);
  const load = manifest === null ? Promise.resolve(undefined) : loadManifest(manifest);
  const plugins = await load.catch((e: unknown) => {
    const message = e instanceof Error ? e.message : String(e);
    console.error(message.includes(`${manifest}`) ? message : `${manifest}: ${message}`);
    process.exit(1);
  });
  return {
    open: flags.includes("--open"),
    runtime: true,
    docs: !flags.includes("--no-docs"),
    moduleExt: ".js",
    strictEntry: false,
    ...(plugins && { plugins }),
  };
}

/** Is this TypeScript output TSX? Type imports can stand above its pragma. */
const hasJsx = (ts: string): boolean => /^\/\*\* @jsx h \*\/$/m.test(ts);

/** Can `file` be read only once? A shell gives `/dev/stdin` the type of the file behind it. */
const isPipe = (file: string): boolean => file.startsWith("/dev/") || statSync(file).isFIFO();

/** The output of `file` alone, typed with the modules it imports. */
function outputOf(
  file: string,
  src: string,
  build: () => Result<CompilerModuleOutput[], CompilerDiagnostic[]>,
  single: () => Result<string, CompilerDiagnostic[]>,
): string {
  // A pipe has no folder, so it cannot have imports.
  if (isPipe(file)) {
    const result = single();
    return isErr(result) ? dieCompiler(file, result.error, src) : result.value;
  }
  const result = build();
  if (isErr(result)) return dieCompiler(file, result.error, src);
  return result.value.find((module) => resolve(module.path) === resolve(file))?.js ?? "";
}

function dieCompiler(
  entry: string,
  errors: readonly CompilerDiagnostic[],
  entrySrc?: string,
): never {
  printCompiler(entry, errors, entrySrc);
  process.exit(1);
}

/** The modules that give a `--portable` build its imports (ADR 0224, 0225), by file suffix. */
type Companions = Readonly<Record<string, Uint8Array>>;

/** The companions of `bytes`, or undefined after printing why there are none. */
function companionsOf(entry: string, bytes: Uint8Array<ArrayBuffer>): Companions | undefined {
  const module = new WebAssembly.Module(bytes);
  const gaps = portableGaps(module);
  if (gaps.length > 0) {
    console.error(`${entry}: no portable version of: ${gaps.join(", ")}`);
    return undefined;
  }
  const host = portableHost();
  if (host._tag === "Err") {
    for (const { message } of host.error) console.error(`${entry}: ${message}`);
    return undefined;
  }
  return {
    strings: portableStrings(),
    literals: portableLiterals(module, new WebAssembly.Module(host.value)),
    host: host.value,
  };
}

/** `arg` as one POSIX shell word. */
const shellWord = (arg: string): string => `'${arg.replaceAll("'", `'\\''`)}'`;

/** Write `entry`'s wasm files; the cache for the next build, or undefined after a printed error. */
async function writeWasm(
  entry: string,
  portable: boolean,
  cache: WasmBuildCache,
  opts: CompilerOptions,
): Promise<WasmBuildCache | undefined> {
  const start = performance.now();
  const built = buildWasmCached(cache, entry, opts);
  if (built._tag === "Err") {
    printCompiler(entry, built.error);
    return undefined;
  }
  const { bytes, fresh } = built.value;
  const companions = portable ? companionsOf(entry, bytes) : {};
  if (companions === undefined) return undefined;
  const stem = entry.replace(/\.mochi$/, "");
  try {
    for (const [name, code] of Object.entries(companions)) {
      await Bun.write(`${stem}.${name}.wasm`, code);
      console.error(`  ${stem}.${name}.wasm`);
    }
    await Bun.write(`${stem}.wasm`, bytes);
  } catch (e) {
    // The next good build writes every file again.
    console.error(`${entry}: cannot write the output: ${e instanceof Error ? e.message : e}`);
    return undefined;
  }
  const ms = Math.round(performance.now() - start);
  console.error(`  ${stem}.wasm (modules inferred: ${fresh.length}, ${ms} ms)`);
  if (portable) {
    const preloads = [
      `wasm:js-string=${stem}.strings.wasm`,
      `'=${stem}.literals.wasm`,
      `mochi:host=${stem}.host.wasm`,
    ].map((p) => `--preload ${shellWord(p)}`);
    console.error(
      `  wasmtime run ${preloads.join(" ")} --invoke <export> ${shellWord(`${stem}.wasm`)} <args>`,
    );
  }
  return built.value.cache;
}

/** Each file's change stamp; a missing file has one too, so creating it is a change. */
const stamps = (files: readonly string[]): string =>
  files
    .map((f) => statSync(f, { throwIfNoEntry: false }))
    .map((s) => (s ? `${s.mtimeMs}:${s.size}` : "missing"))
    .join();

/** Build, then build again after each change to a file of the graph, until the process stops. */
async function watchWasm(entry: string, portable: boolean, opts: CompilerOptions): Promise<never> {
  let cache = emptyWasmCache;
  for (;;) {
    // Stamped before the build, so an edit during the build starts another.
    const files = graphFiles(entry);
    const before = stamps(files);
    cache = (await writeWasm(entry, portable, cache, opts)) ?? cache;
    // An import added after `files` was read is not in it, so read the graph again.
    if (stamps(graphFiles(entry)) !== before) continue;
    while (stamps(files) === before) await Bun.sleep(150);
  }
}

/**
 * `X.mochi` → `X.d.mochi.ts`, the TS 5 `allowArbitraryExtensions` sidecar name, so
 * a host `.ts` file's `import … from "./X.mochi"` type-checks (ADR 0108).
 */
const sidecarPath = (file: string): string => `${file.slice(0, -".mochi".length)}.d.mochi.ts`;

/** The file itself, or every `.mochi` under a directory. */
const modulesUnder = (path: string): readonly string[] =>
  statSync(path).isDirectory()
    ? [...new Bun.Glob("**/*.mochi").scanSync({ cwd: path })]
        .filter((f) => !f.includes("node_modules/"))
        .map((f) => join(path, f))
        .toSorted()
    : [path];

await match(cmd)
  .with("codemod", async () => {
    const write = rest.includes("--write") || rest.includes("-w");
    const check = rest.includes("--check");
    const strict = rest.includes("--strict");
    const positional = rest.filter((a) => !a.startsWith("-"));
    const transformFile = positional[0];
    const globs = positional.slice(1);
    if (!transformFile || globs.length === 0) {
      console.error(
        `usage: mochi codemod <transform.ts> [--write|--check] [--strict] <globs…>\n${USAGE}`,
      );
      process.exit(1);
    }
    const transform = await loadTransform(transformFile);
    const paths = expandMochiGlobs(globs);
    const report = transformProject(paths, transform, { write, check, strict });
    printProjectErrors(report);
    if (report.errors.length) process.exit(1);
    if (check && report.changed.length) {
      console.error(`codemod would change:\n${report.changed.map((p) => `  ${p}`).join("\n")}`);
      process.exit(1);
    }
    for (const p of report.changed) {
      console.error(`  ${p}`);
    }
  })
  .with("fmt", async () => {
    const write = rest[0] === "--write" || rest[0] === "-w";
    const path = requireArg(
      write ? rest[1] : rest[0],
      `usage: mochi fmt [--write] <file.mochi>\n${USAGE}`,
    );
    const src = await readSource(path);
    const r = format(src);
    if (isErr(r)) die(r.error, src);
    if (write) await Bun.write(path, r.value);
    else process.stdout.write(r.value);
  })
  .with("dts", async () => {
    const write = rest.includes("--write") || rest.includes("-w");
    const path = requireArg(
      rest.find((a) => !a.startsWith("-")),
      `usage: mochi dts [--write] [--open] [--no-docs] <file.mochi|dir>\n${USAGE}`,
    );
    // Type imports name `.mochi` siblings, so stdout and sidecars share one emit.
    const emit = async (file: string): Promise<string> => {
      const opts = await optionsFor(file, rest);
      const result = emitDtsForFileWith(file, "@mochi-lang/runtime", opts);
      if (result._tag === "Err") dieCompiler(file, [result.error]);
      return formatted(result.value, "ts");
    };
    if (!write) {
      process.stdout.write(await emit(path));
      return;
    }
    const outputs = await Promise.all(
      modulesUnder(path)
        .filter((file) => file === path || !file.endsWith(".spec.mochi"))
        .map(async (file) => ({ file, code: await emit(file) })),
    );
    for (const { file, code } of outputs) {
      await Bun.write(sidecarPath(file), code);
      console.error(`  ${sidecarPath(file)}`);
    }
  })
  .with("ts", async () => {
    const path = requireArg(
      rest.find((a) => !a.startsWith("-")),
      `usage: mochi ts [--open] [--no-docs] <file.mochi>\n${USAGE}`,
    );
    const src = await readSource(path);
    const opts = await optionsFor(path, rest);
    const ts = outputOf(
      path,
      src,
      () => buildModulesTsWith(path, "@mochi-lang/runtime", opts),
      () => compileTsSyncWith(src, "@mochi-lang/runtime", opts),
    );
    process.stdout.write(formatted(ts, hasJsx(ts) ? "tsx" : "ts"));
  })
  .with("check", async () => {
    const paths = rest.filter((a) => a !== "--open");
    const flag = paths.find((path) => path.startsWith("-"));
    if (flag !== undefined) {
      console.error(`mochi check has no option '${flag}'\n${USAGE}`);
      process.exit(1);
    }
    const missing = paths.find((path) => !existsSync(path));
    if (missing !== undefined) await readSource(missing);
    const pipe = paths.find(isPipe);
    if (pipe !== undefined) {
      console.error(`${pipe}: mochi check reads files and folders, not a pipe`);
      process.exit(1);
    }
    const graphs = (paths.length === 0 ? ["."] : paths)
      .flatMap((path) => modulesUnder(path))
      .map((file) => ({ file, size: graphFiles(file).length }))
      .toSorted((a, b) => b.size - a.size);
    // The widest graphs come first, so a module that one of them has needs no check of its own.
    const checked = new Set<string>();
    const reports = new Map<string, string>();
    for (const { file } of graphs) {
      if (checked.has(resolve(file))) continue;
      const result = buildModulesWith(file, await optionsFor(file, rest));
      if (isErr(result))
        for (const e of result.error) {
          const { path = file, start, message } = decodeModulePath(e);
          reports.set(`${resolve(path)}:${start}:${message}`, reportErrors(file, [e]));
        }
      // Under another manifest, the module can have other errors.
      else
        for (const { path } of result.value)
          if (manifestOf(path) === manifestOf(file)) checked.add(resolve(path));
    }
    if (reports.size === 0) return;
    console.error([...reports.values()].join("\n"));
    process.exit(1);
  })
  .with("init", async () => {
    const folder = requireArg(rest[0], `usage: mochi init <folder>\n${USAGE}`);
    const made = init(folder, pkg.version);
    if (isErr(made)) {
      console.error(made.error);
      process.exit(1);
    }
    process.stdout.write(
      `made ${made.value.join(", ")}\n\n  cd ${folder}\n  bun install\n  bun start\n`,
    );
  })
  .with("build", async () => {
    const emitTs = rest.includes("--emit=ts");
    const entry = requireArg(
      rest.find((a) => !a.startsWith("-")),
      `usage: mochi build [--emit=ts|wasm] [--open] [--no-docs] <entry.mochi>\n${USAGE}`,
    );
    const opts = await optionsFor(entry, rest);
    const watch = rest.includes("--watch");
    const portable = rest.includes("--portable");
    if (rest.includes("--emit=wasm")) {
      if (watch) return watchWasm(entry, portable, opts);
      if (!(await writeWasm(entry, portable, emptyWasmCache, opts))) process.exit(1);
      return;
    }
    if (watch || portable) {
      console.error("--watch and --portable need --emit=wasm");
      process.exit(1);
    }
    const result = emitTs
      ? buildModulesTsWith(entry, "@mochi-lang/runtime", opts)
      : buildModulesWith(entry, opts);
    if (result._tag === "Err") dieCompiler(entry, result.error);
    // The compiler's own `mochi:gpu` goes beside the entry, so the output does not need the
    // compiler's package (ADR 0283).
    const gpuSource = resolveImport(entry, "mochi:gpu");
    const gpuCopy = join(dirname(resolve(entry)), "mochi-gpu.mochi");
    const outputs = result.value.map(({ path, js }) => ({
      path: path === gpuSource ? gpuCopy : path,
      js: js.replace(
        /^(import .*)"@mochi-lang\/compiler\/gpu";$/gm,
        (_, head: string) => `${head}"${relSpec(path, gpuCopy)}${emitTs ? "" : ".js"}";`,
      ),
    }));
    const ext = emitTs ? ".ts" : ".js";
    const formattedOutputs = outputs.map(({ path, js }) => {
      const typedExt = hasJsx(js) ? ".tsx" : ext;
      const out = path.endsWith(".ts") ? path : path.replace(/\.mochi$/, typedExt);
      return { out, code: formatted(js, typedExt === ".tsx" ? "tsx" : emitTs ? "ts" : "js") };
    });
    for (const { out, code } of formattedOutputs) {
      await Bun.write(out, code);
      console.error(`  ${out}`);
    }
  })
  .otherwise(async (path) => {
    const file = requireArg(
      path?.startsWith("-") ? rest.find((a) => !a.startsWith("-")) : path,
      USAGE,
    );
    // A bare word that is no file is a wrong command, not a missing source.
    if (/^[\w-]+$/.test(file) && !existsSync(file)) {
      console.error(`unknown command '${file}'\n${USAGE}`);
      process.exit(1);
    }
    const src = await readSource(file);
    const opts = await optionsFor(file, process.argv.slice(2));
    const js = outputOf(
      file,
      src,
      () => buildModulesWith(file, opts),
      () => compileSyncWith(src, opts),
    );
    process.stdout.write(formatted(js, "js"));
  });
