// Host glue for wasm modules that use strings (ADR 0173), externs (ADR 0175)
// or exports that convert their values (ADR 0180).
//
// A module that uses strings imports the JS String Builtins (`wasm:js-string`)
// and one global per string literal from the module named `'`. Its `show` and
// the rest of `Str` import helpers from `mochi:host`, and an extern
// `global "X" "y"` imports `y` from `mochi:global:X`.
// Bun and Node compile it with `wasmCompileOptions`, so the engine supplies the
// builtins and the literals. A host that cannot pass compile options, such as
// a Cloudflare Worker that imports a precompiled module, gets the same values
// from `wasmImports`. An engine with the builtins ignores those entries.

import { show } from "../prelude/runtime.ts";

/** `WebAssembly.Module` options that turn on the builtins and the literals. */
export const wasmCompileOptions = {
  builtins: ["js-string"],
  importedStringConstants: "'",
} as const;

type WasmCompileOptions = typeof wasmCompileOptions;
// TypeScript's lib does not declare the compile options argument yet.
type ModuleWithOptions = new (
  bytes: BufferSource,
  options: WasmCompileOptions,
) => WebAssembly.Module;

/** `bytes` compiled with `wasmCompileOptions`. */
export const wasmModule = (bytes: BufferSource): WebAssembly.Module =>
  new (WebAssembly.Module as unknown as ModuleWithOptions)(bytes, wasmCompileOptions);

/**
 * The import object for `mod`. Its one free reference is the runtime's
 * `show`, so a host that runs elsewhere (a Worker) embeds `wasmImportsSource`.
 * A program's externs from other modules are the host's to add.
 */
export const wasmImports = (mod: WebAssembly.Module): WebAssembly.Imports => {
  const literals: WebAssembly.ModuleImports = Object.create(null);
  const globals: WebAssembly.Imports = Object.create(null);
  for (const imp of WebAssembly.Module.imports(mod)) {
    if (imp.module === "'")
      literals[imp.name] = new WebAssembly.Global({ value: "externref" }, imp.name);
    if (imp.module.startsWith("mochi:global:")) {
      const target: unknown = Reflect.get(globalThis, imp.module.slice(13));
      const value: unknown = imp.name === "" ? target : Reflect.get(Object(target), imp.name);
      globals[imp.module] ??= Object.create(null);
      (globals[imp.module] as WebAssembly.ModuleImports)[imp.name] =
        typeof value === "function" ? value.bind(target) : value;
    }
  }
  return {
    ...globals,
    "wasm:js-string": {
      length: (s: string) => s.length,
      charCodeAt: (s: string, i: number) => s.charCodeAt(i),
      substring: (s: string, a: number, b: number) => s.substring(a, b),
      concat: (a: string, b: string) => a + b,
      equals: (a: string, b: string) => (a === b ? 1 : 0),
      compare: (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0),
      fromCharCode: (n: number) => String.fromCharCode(n),
    },
    "'": literals,
    "mochi:host": {
      showNumber: (n: number) => String(n),
      showString: (s: string) => JSON.stringify(s),
      // `show` on a compound value, converted as an export's (ADR 0209).
      show,
      toUpper: (s: string) => s.toUpperCase(),
      toLower: (s: string) => s.toLowerCase(),
      trim: (s: string) => s.trim(),
      indexOf: (s: string, p: string, from: number) => s.indexOf(p, from),
      replaceAll: (s: string, find: string, repl: string) => s.replaceAll(find, repl),
      toNumber: (s: string) => Number(s),
      // An export's values cross as the JS backend's values (ADR 0180).
      objNew: () => ({}),
      objSet: (o: Record<string, unknown>, k: string, v: unknown) => {
        o[k] = v;
      },
      objGet: (o: Record<string, unknown>, k: string) => o[k],
      arrNew: () => [],
      arrPush: (a: unknown[], v: unknown) => {
        a.push(v);
      },
      arrLen: (a: unknown[]) => a.length,
      arrAt: (a: unknown[], i: number) => a[i],
      boxNum: (n: number) => n,
      unboxNum: (n: number) => n,
      boxBool: (b: number) => b !== 0,
      unboxBool: (b: unknown) => (b ? 1 : 0),
    },
  };
};

/**
 * `wasmImports` as one self-contained JS expression, with the runtime's `show`
 * bound inside it, for a host that runs elsewhere (a Worker) to embed.
 */
export const wasmImportsSource = `(() => {
  const show = ${show.toString()};
  return ${wasmImports.toString()};
})()`;
