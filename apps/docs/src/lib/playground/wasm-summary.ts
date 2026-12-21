/**
 * The playground's WebAssembly view (issue #214): the module's size, imports
 * and exports, and the value of each export that takes no argument, run on
 * the wasm backend. A module has no text form here, so this summary is it.
 */
import { compileWasmSyncWith } from "@mochi/compiler/compile/sync";
import { show } from "@mochi/compiler/runtime";
import { parseProgram } from "@mochi/compiler/syntax";
import { wasmImports, wasmModule } from "@mochi/compiler/wasm/host";

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };

// The seed's tagged statements, which `parseProgram` returns at runtime.
type SeedLet = { _tag: string; name?: string; value?: { _tag: string; params?: unknown[] } };

// The arity of each top-level lambda: wasm passes unit as a parameter
// (ADR 0186), so a module function's `length` counts `()` as one.
const arities = (source: string): Map<string, number> => {
  const parsed = parseProgram(source);
  if (parsed._tag === "Err") return new Map();
  return new Map(
    (parsed.value.stmts as unknown as SeedLet[]).flatMap((s) =>
      s._tag === "SLet" && s.name && s.value?._tag === "ELambda"
        ? [[s.name, s.value.params?.length ?? 0] as const]
        : [],
    ),
  );
};

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const counts = (names: readonly string[]): string =>
  [...Map.groupBy(names, (n) => n)].map(([n, xs]) => `${n} ×${xs.length}`).join(", ");

// shortcut: a zero-argument export runs on the compile worker, so a program
// that never returns stalls later compiles until the page reloads, as the
// JS preview stalls the page.
const exportLine = (name: string, value: unknown, arity: number | undefined): string => {
  if (typeof value !== "function") return `${name} // = ${show(value)}`;
  const n = arity ?? value.length;
  const params = Array.from({ length: n }, (_, i) => `a${i}`).join(", ");
  if (n > 0) return `${name}(${params})`;
  try {
    return `${name}() // => ${show(value())}`;
  } catch (e) {
    return `${name}() // throws: ${message(e)}`;
  }
};

/** The WebAssembly view of `source`, as JS-commented text. */
export const wasmSummary = (source: string): string => {
  const result = compileWasmSyncWith(source, opts);
  if (result._tag === "Err")
    return [
      "// Not yet in the WebAssembly subset:",
      ...result.error.map((d) => `// - ${d.message}`),
    ].join("\n");
  try {
    const mod = wasmModule(result.value);
    const imports = WebAssembly.Module.imports(mod).map((i) => i.module);
    const exports = new WebAssembly.Instance(mod, wasmImports(mod)).exports;
    const arity = arities(source);
    return [
      `// app.wasm: ${result.value.byteLength.toLocaleString("en")} bytes (WasmGC)`,
      imports.length > 0 ? `// imports: ${counts(imports)}` : "// imports: none",
      "",
      ...Object.entries(exports).map(([name, value]) => exportLine(name, value, arity.get(name))),
    ].join("\n");
  } catch (e) {
    return `// This browser cannot run the module: ${message(e)}`;
  }
};
