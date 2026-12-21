// Build a Mochi file to wasm for a host with no JS (ADR 0224, 0225): writes
// <out>/main.wasm, strings.wasm, literals.wasm and host.wasm, then prints the
// wasmtime command. Fails when the module needs an import with no portable
// version.
//
//   bun scripts/wasm-portable.ts <file.mochi> <out-dir>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileWasmSyncWith } from "@mochi/compiler/compile/sync";
import {
  portableGaps,
  portableHost,
  portableLiterals,
  portableStrings,
} from "@mochi/compiler/wasm/portable";

const [file, out] = process.argv.slice(2);
if (file === undefined || out === undefined) {
  console.error("usage: bun scripts/wasm-portable.ts <file.mochi> <out-dir>");
  process.exit(2);
}
const built = compileWasmSyncWith(readFileSync(file, "utf8"), {
  open: false,
  runtime: true,
  docs: true,
  moduleExt: ".js",
  strictEntry: false,
});
if (built._tag === "Err") {
  for (const e of built.error) console.error(e.message);
  process.exit(1);
}
const mod = new WebAssembly.Module(built.value);
const gaps = portableGaps(mod);
if (gaps.length > 0) {
  console.error(`no portable version of: ${gaps.join(", ")}`);
  process.exit(1);
}
const host = portableHost();
if (host._tag === "Err") {
  for (const e of host.error) console.error(e.message);
  process.exit(1);
}
const path = (name: string) => join(out, name);
mkdirSync(out, { recursive: true });
writeFileSync(path("main.wasm"), built.value);
writeFileSync(path("strings.wasm"), portableStrings());
writeFileSync(path("literals.wasm"), portableLiterals(mod, new WebAssembly.Module(host.value)));
writeFileSync(path("host.wasm"), host.value);
console.log(
  `wasmtime run --preload "wasm:js-string=${path("strings.wasm")}" --preload "'=${path("literals.wasm")}" --preload "mochi:host=${path("host.wasm")}" --invoke <export> ${path("main.wasm")} <args>`,
);
