/// <reference lib="webworker" />
/**
 * Playground compile worker — keeps lex/parse/infer/codegen off the UI thread.
 * Message protocol is structured-clone only (plain diagnostics + strings).
 */
import { compileTargets, type Diagnostic } from "@mochi/compiler";
import { preactDtsTypeNames } from "@mochi/plugin-preact";
import { isErr } from "@onrails/result";
import { pretty } from "../pretty";
import { wasmSummary } from "./wasm-summary";

export type CompileWorkerRequest = { id: number; source: string };

export type CompileWorkerResponse =
  | {
      id: number;
      ok: true;
      js: string;
      ts: string;
      dts: string;
      wasm: string;
      ms: number;
    }
  | {
      id: number;
      ok: false;
      diagnostics: Diagnostic[];
      ms: number;
    }
  | {
      id: number;
      ok: false;
      message: string;
      ms: number;
    };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<CompileWorkerRequest>) => {
  const { id, source } = event.data;
  const start = performance.now();
  try {
    const result = compileTargets(source, {
      runtimeImport: "@mochi/compiler/runtime",
      dtsTypeNames: preactDtsTypeNames,
    });
    // Measured before formatting: `ms` is the compiler's number, not the
    // pretty-printer's.
    const ms = performance.now() - start;
    if (isErr(result)) {
      const response: CompileWorkerResponse = {
        id,
        ok: false,
        diagnostics: result.error,
        ms,
      };
      ctx.postMessage(response);
      return;
    }
    const [js, ts, dts] = await Promise.all([
      pretty(result.value.js),
      pretty(result.value.ts),
      pretty(result.value.dts),
    ]);
    // After `ms`: the wasm view compiles and runs a second time.
    const wasm = wasmSummary(source);
    const response: CompileWorkerResponse = { id, ok: true, js, ts, dts, wasm, ms };
    ctx.postMessage(response);
  } catch (e: unknown) {
    const response: CompileWorkerResponse = {
      id,
      ok: false,
      message: e instanceof Error ? e.message : String(e),
      ms: performance.now() - start,
    };
    ctx.postMessage(response);
  }
};
