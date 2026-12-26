// Host IO shims for the self-hosted mochi CLI (ticket 0001). Bound into mochi
// source via `extern`; the shipped `mochic` runs as emitted JS under Bun, so
// these are plain Node/Bun calls. Synchronous by design — the compiler is a
// batch tool, and sync results keep the mochi surface a plain `Result` (no
// `Promise<Result>`, per the railway conventions).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// mochi Result runtime shape: { _tag: "Ok", value } | { _tag: "Err", error }.
const Ok = (value) => ({ _tag: "Ok", value });
const Err = (error) => ({ _tag: "Err", error });

const msg = (e) => String((e && e.message) || e);

// readFile : string -> Result string string
export const readFile = (path) => {
  try {
    return Ok(readFileSync(path, "utf8"));
  } catch (e) {
    return Err(msg(e));
  }
};

// writeFile : string -> string -> Result string string  (Ok carries the path)
// Uncurried: mochi lowers multi-arg application to a flat call.
export const writeFile = (path, contents) => {
  try {
    writeFileSync(path, contents);
    return Ok(path);
  } catch (e) {
    return Err(msg(e));
  }
};

// The source of `mochi:gpu` (ADR 0283). This file runs from the compiler's package, from
// the seed and from a seed bundle, and each one is below the root of the repository. A
// compiled binary has the source in `root`, the directory of its embedded files.
const gpuPath = () => {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (true) {
    for (const rel of ["packages/compiler/src/gpu/gpu.mochi", "root/gpu.mochi"]) {
      const path = join(dir, rel);
      if (existsSync(path)) return path;
    }
    const parent = dirname(dir);
    if (parent === dir) return "mochi:gpu";
    dir = parent;
  }
};

// resolveImport : string -> string -> string  — an importer's path and an
// import spec to the dep's absolute `.mochi` path (a trailing `.mochi` is optional).
// Relative/absolute specs append `.mochi`; bare package specs use Node `exports`
// (mirrors src/module.ts — LSP/module graph must resolve kit seams).
export const resolveImport = (importer, spec) => {
  if (spec === "mochi:gpu") return gpuPath();
  const isPath =
    spec.startsWith("./") ||
    spec.startsWith("../") ||
    spec.startsWith("/") ||
    /^[A-Za-z]:[\\/]/.test(spec);
  if (isPath) return resolve(dirname(importer), `${spec.replace(/\.mochi$/, "")}.mochi`);
  try {
    return createRequire(importer).resolve(spec);
  } catch {
    return resolve(dirname(importer), `${spec}.mochi`);
  }
};
// relSpec : string -> string -> string  — the module specifier for `to` as
// imported from `from`, extension stripped and `./`-prefixed. The emitted TS
// graph's cross-module `import type` lines are written with it (ADR 0090).
export const relSpec = (from, to) => {
  if (to === gpuPath()) return "@mochi-lang/compiler/gpu";
  // Windows gives backslashes, which an import specifier reads as escapes.
  const rel = relative(dirname(from), to)
    .replaceAll(sep, "/")
    .replace(/\.mochi$/, "");
  return rel.startsWith(".") ? rel : `./${rel}`;
};

// externDtsPath : string -> string -> string  — the sidecar declaration path for
// an `extern … = "<module>" "<name>"` written in the module at `importer`.
// `.mjs` hosts resolve to `.d.mts`, `.js`/`.ts` hosts to `.d.ts`; anything else
// (a bare specifier) keeps its own directory-relative shape.
export const externDtsPath = (importer, module) => {
  const base = module.replace(/\.m?[jt]s$/, "");
  const ext = /\.mjs$/.test(module) ? ".d.mts" : ".d.ts";
  return `${resolve(dirname(importer), base)}${ext}`;
};

// absPath : string -> string  — absolutize an entry path against the cwd, so
// the graph loader keys every module on one canonical path.
export const absPath = (p) => resolve(p);

// argv : [string]  — the process argument vector past the script name.
export const argv = process.argv.slice(2);

// isCliEntry : () -> bool — a bootstrap CLI module is also imported by its
// colocated unit spec. Only invoke its top-level driver when Bun executed the
// sibling cli.js / cli.ts itself, not when another module imported it.
export const isCliEntry = () => {
  if (process.argv[1] === undefined) return false;
  const self = resolve(process.argv[1]);
  const here = new URL(".", import.meta.url);
  return (
    self === resolve(new URL("../../../cli/src/driver.js", here).pathname) ||
    self === resolve(new URL("../../../cli/src/driver.ts", here).pathname)
  );
};

// print : string -> string  — write a line to stderr; returns its argument so
// it threads inside a pipeline. (stderr keeps stdout clean for emitted JS.)
export const print = (s) => {
  process.stderr.write(`${s}\n`);
  return s;
};

// emit : string -> string  — write to stdout verbatim, no trailing newline
// added: `fmt` prints a formatted source, which already ends in one. Returns
// its argument so it threads inside a pipeline, like `print`.
export const emit = (s) => {
  process.stdout.write(s);
  return s;
};
// formatError : string -> string -> { message, start, end } -> string
// Renders a compile diagnostic as `path:line:col: message` (1-based line/col
// from the byte offset), matching the TS CLI's human-facing form.
export const formatError = (path, src, err) => {
  const before = src.slice(0, err.start);
  const line = before.split("\n").length;
  const col = err.start - before.lastIndexOf("\n");
  return `${path}:${line}:${col}: ${err.message}`;
};

// die : string -> a  — print to stderr and exit nonzero. Return type is
// uninhabited on the mochi side (never returns), so it unifies anywhere.
export const die = (msg) => {
  process.stderr.write(`${msg}\n`);
  process.exit(1);
};
