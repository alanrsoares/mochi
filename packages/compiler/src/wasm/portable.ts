// Portable strings (ADR 0224): wasm modules that give a compiled module its
// string imports without a JS host, so it runs in wasmtime.
//
// `portableStrings` is the JS String Builtins (`wasm:js-string`) and
// `portableLiterals` the literals that modules import; `portable-strings.mochi`
// writes the bytes of both. `portableHost` is the `mochi:host` string and number helpers,
// compiled from `portable-host.mochi` (ADR 0225). The other imports (`show` of
// a compound value, export conversions, externs) have no portable version:
// `portableGaps` names them.

import { err, ok, type Result } from "@onrails/result";
import * as seed from "../../../../bootstrap/seed/compile.bundle.mjs";
import { compileWasmSyncWith } from "../compile/sync.ts";
import { defaultOptions } from "../extensions/options.ts";
import type { CompilerDiagnostic } from "../module/graph.ts";
import { portableHostSource } from "./portable-source.ts";

/** The `wasm:js-string` builtins a module uses, as a wasm module. */
export const portableStrings = (): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(seed.portableStrings());

/** The literal globals (module `'`) that `modules` import, as a wasm module. */
export const portableLiterals = (
  ...modules: readonly WebAssembly.Module[]
): Uint8Array<ArrayBuffer> => {
  const names = modules.flatMap((m) =>
    WebAssembly.Module.imports(m)
      .filter((i) => i.module === "'")
      .map((i) => i.name),
  );
  return Uint8Array.from(seed.portableLiterals([...new Set(names)]));
};

/** The `mochi:host` imports that `portableHost` gives. */
export const portableHostNames: readonly string[] = [
  "showNumber",
  "showString",
  "toUpper",
  "toLower",
  "trim",
  "indexOf",
  "replaceAll",
  "toNumber",
];

/** `portable-host.mochi` compiled to wasm: the portable `mochi:host`. */
export const portableHost = (): Result<Uint8Array<ArrayBuffer>, CompilerDiagnostic[]> => {
  const built = compileWasmSyncWith(portableHostSource(), defaultOptions);
  if (built._tag === "Err") return built;
  const gaps = portableGaps(new WebAssembly.Module(built.value));
  return gaps.length === 0
    ? ok(built.value)
    : err([
        { kind: "check", message: `portable host imports ${gaps.join(", ")}`, start: 0, end: 0 },
      ]);
};

/** The imports of `module` that no portable module gives, as `module.name`. */
export const portableGaps = (module: WebAssembly.Module): readonly string[] =>
  WebAssembly.Module.imports(module)
    .filter(
      (i) =>
        i.module !== "'" &&
        i.module !== "wasm:js-string" &&
        !(i.module === "mochi:host" && portableHostNames.includes(i.name)),
    )
    .map((i) => `${i.module}.${i.name}`);

/** The import object for `module` from the portable modules alone. */
export const portableImports = (
  module: WebAssembly.Module,
): Result<WebAssembly.Imports, CompilerDiagnostic[]> => {
  const host = portableHost();
  if (host._tag === "Err") return host;
  const hostModule = new WebAssembly.Module(host.value);
  const strings = new WebAssembly.Instance(new WebAssembly.Module(portableStrings())).exports;
  const lits = new WebAssembly.Instance(
    new WebAssembly.Module(portableLiterals(module, hostModule)),
  ).exports;
  const base = { "wasm:js-string": strings, "'": lits };
  const hostExports = new WebAssembly.Instance(hostModule, base).exports;
  return ok({ ...base, "mochi:host": hostExports });
};
