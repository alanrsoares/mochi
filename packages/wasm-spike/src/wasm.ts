/** WAT -> binaryen validate (+ optimize) -> `.wasm` -> instance with JS-shaped exports. */
import { err, ok, type Result } from "@onrails/result";
import binaryen from "binaryen";
import type { EmitOutput } from "./emit.ts";
import { instantiate, type SpikeInstance } from "./host.ts";

const FEATURES =
  binaryen.Features.TailCall |
  binaryen.Features.GC |
  binaryen.Features.ReferenceTypes |
  binaryen.Features.MutableGlobals |
  binaryen.Features.Multivalue |
  binaryen.Features.SignExt |
  binaryen.Features.NontrappingFPToInt;

/** `level` is binaryen's optimize level when `optimize` is set (default 2). */
export type AssembleOpts = { optimize: boolean; level?: number };

/** Parse, validate, optionally optimize (-O2 unless `level`), re-validate, emit the binary. */
export const assemble = (
  wat: string,
  opts: AssembleOpts,
): Result<Uint8Array<ArrayBuffer>, string> => {
  let mod: binaryen.Module;
  try {
    mod = binaryen.parseText(wat);
  } catch (e) {
    return err(`binaryen parse: ${String(e)}`);
  }
  try {
    mod.setFeatures(FEATURES);
    if (!mod.validate()) return err("binaryen validation failed (details on stderr)");
    if (opts.optimize) {
      binaryen.setOptimizeLevel(opts.level ?? 2);
      binaryen.setShrinkLevel(0);
      mod.optimize();
      if (!mod.validate()) return err("binaryen validation failed after optimize");
    }
    return ok(new Uint8Array(mod.emitBinary()));
  } finally {
    mod.dispose();
  }
};

export { HOST_IMPORTS, instantiate, type SpikeInstance, type SpikeValue } from "./host.ts";

/** Source-to-instance in one step, for the spec and CLI. */
export const build = (emitted: EmitOutput, opts: AssembleOpts): Result<SpikeInstance, string> => {
  const bytes = assemble(emitted.wat, opts);
  return bytes._tag === "Err" ? bytes : ok(instantiate(bytes.value, emitted));
};
