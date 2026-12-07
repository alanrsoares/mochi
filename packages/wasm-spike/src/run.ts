/** Run a program's cases on the JS backend (oracle) and on wasm. */
import { compileAndEval } from "@mochi/test-support";
import { type SpikeInstance, type SpikeValue, showValue } from "./host.ts";
import type { Case, Program } from "./programs.ts";

/** Either the value, or the error message the call threw (e.g. JS stack overflow). */
export type Outcome = { ok: true; value: SpikeValue } | { ok: false; error: string };

const attempt = (f: () => SpikeValue): Outcome => {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
};

const nameOf = (c: Case): string => ("call" in c ? c.call : c.read);

export const caseLabel = (c: Case): string =>
  "call" in c ? `${c.call}(${c.args.map(showValue).join(", ")})` : c.read;

type JsBindings = Record<string, unknown>;

/** The JS backend's bindings for every name the cases touch. */
export const jsBindings = (p: Program): JsBindings => {
  const names = [...new Set(p.cases.map(nameOf))];
  return compileAndEval(p.src, `({ ${names.join(", ")} })`) as JsBindings;
};

export const runJs = (js: JsBindings, c: Case): Outcome =>
  attempt(() =>
    "call" in c
      ? (js[c.call] as (...xs: SpikeValue[]) => SpikeValue)(...c.args)
      : (js[c.read] as SpikeValue),
  );

export const runWasm = (wasm: SpikeInstance, c: Case): Outcome =>
  attempt(() => ("call" in c ? wasm.call(c.call, c.args) : wasm.read(c.read)));

export const sameOutcome = (a: Outcome, b: Outcome): boolean =>
  a.ok && b.ok ? showValue(a.value) === showValue(b.value) : false;

export const showOutcome = (o: Outcome): string =>
  o.ok ? showValue(o.value) : `throws ${o.error.slice(0, 60)}`;
