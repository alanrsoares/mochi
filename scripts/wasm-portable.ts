// Build a Mochi file to wasm with portable strings (ADR 0224): writes
// <out>/main.wasm, <out>/strings.wasm and <out>/literals.wasm, and prints the
// wasmtime command. Fails when the module needs a host import with no portable
// version.
//
//   bun scripts/wasm-portable.ts <file.mochi> <out-dir>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileWasmSyncWith } from "@mochi/compiler/compile/sync";
import { portableGaps, portableLiterals, portableStrings } from "@mochi/compiler/wasm/portable";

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
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "main.wasm"), built.value);
writeFileSync(join(out, "strings.wasm"), portableStrings());
writeFileSync(join(out, "literals.wasm"), portableLiterals(mod));
console.log(
  `wasmtime run --preload "wasm:js-string=${join(out, "strings.wasm")}" --preload "'=${join(out, "literals.wasm")}" --invoke <export> ${join(out, "main.wasm")} <args>`,
);
