/** One compile for the playground. It runs in the worker, or on the page without one. */
import { type CompileTargets, compileTargets, type Diagnostic } from "@mochi/compiler";
import { preactDtsTypeNames } from "@mochi/plugin-preact";
import { isErr, unwrapOr } from "@onrails/result";
import { pretty } from "../pretty.mochi";
import { err, ok, type Task } from "../task";
import { wasmSummary } from "./wasm-summary";

export type PlaygroundCompileOk = CompileTargets & { wasm: string; ms: number };
export type PlaygroundCompileErr = {
  diagnostics?: Diagnostic[];
  message?: string;
  ms: number;
};

const laidOut = async (code: string): Promise<string> => unwrapOr(await pretty(code)(), code);

/**
 * `ms` is the time of the compiler, without the formatter and the WebAssembly view.
 * That view runs the program, so `beforeRun` comes just before it.
 */
export const compileSyncTask =
  (
    source: string,
    beforeRun: () => void = () => undefined,
  ): Task<PlaygroundCompileOk, PlaygroundCompileErr> =>
  async () => {
    const start = performance.now();
    try {
      const result = compileTargets(source, {
        runtimeImport: "@mochi/compiler/runtime",
        dtsTypeNames: preactDtsTypeNames,
      });
      const ms = performance.now() - start;
      if (isErr(result)) return err({ diagnostics: result.error, ms });
      const [js, ts, dts] = await Promise.all([
        laidOut(result.value.js),
        laidOut(result.value.ts),
        laidOut(result.value.dts),
      ]);
      beforeRun();
      return ok({ js, ts, dts, wasm: wasmSummary(source), ms });
    } catch (e: unknown) {
      return err({
        message: e instanceof Error ? e.message : String(e),
        ms: performance.now() - start,
      });
    }
  };
