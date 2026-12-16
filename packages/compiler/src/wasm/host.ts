// Host glue for wasm modules that use strings (ADR 0173).
//
// A module that uses strings imports the JS String Builtins (`wasm:js-string`)
// and one global per string literal from the module named `'`.
// Bun and Node compile it with `wasmCompileOptions`, so the engine supplies the
// builtins and the literals. A host that cannot pass compile options, such as
// a Cloudflare Worker that imports a precompiled module, gets the same values
// from `wasmImports`. An engine with the builtins ignores those entries.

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
 * The import object for `mod`. It has no free references, so a host that
 * runs elsewhere (a Worker) can embed its source with `wasmImports.toString()`.
 */
export const wasmImports = (mod: WebAssembly.Module): WebAssembly.Imports => {
  const literals: WebAssembly.ModuleImports = Object.create(null);
  for (const imp of WebAssembly.Module.imports(mod)) {
    if (imp.module === "'")
      literals[imp.name] = new WebAssembly.Global({ value: "externref" }, imp.name);
  }
  return {
    "wasm:js-string": {
      length: (s: string) => s.length,
      charCodeAt: (s: string, i: number) => s.charCodeAt(i),
      substring: (s: string, a: number, b: number) => s.substring(a, b),
      concat: (a: string, b: string) => a + b,
      equals: (a: string, b: string) => (a === b ? 1 : 0),
      fromCharCode: (n: number) => String.fromCharCode(n),
    },
    "'": literals,
  };
};
