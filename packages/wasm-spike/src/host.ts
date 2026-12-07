/**
 * Host side of a spike module: instantiate, marshal JS <-> wasm, and decode
 * `anyref` results into the JS backend's shapes so the two can be compared.
 * No runtime imports, so Node can load this file directly (type stripping).
 */
import type { CtorInfo, Rep, SpikeExport } from "./emit.ts";

/** A JS-backend value as the spike compares it. */
export type SpikeValue =
  | number
  | boolean
  | string
  | undefined
  | symbol
  | { [key: string]: SpikeValue };
export type HostMeta = {
  exports: readonly SpikeExport[];
  ctors: readonly CtorInfo[];
  labels: readonly string[];
};
export type SpikeInstance = {
  call: (name: string, args: readonly SpikeValue[]) => SpikeValue;
  read: (name: string) => SpikeValue;
};

type Reflect = {
  __kind: (v: unknown) => number;
  __f64: (v: unknown) => number;
  __bool: (v: unknown) => number;
  __tag: (v: unknown) => number;
  __field: (v: unknown, i: number) => unknown;
  __box: (x: number) => unknown;
  __boxBool: (x: number) => unknown;
  __recLen: (v: unknown) => number;
  __recLabel: (v: unknown, k: number) => number;
  __recField: (v: unknown, k: number) => unknown;
};

/** Number::toString and JSON.stringify: the two string formatters the spike imports. */
export const HOST_IMPORTS = { env: { pow: Math.pow, numStr: String, quote: JSON.stringify } };

/**
 * JS String Builtins: `wasm:js-string` imports are provided by the engine, and
 * `(import "'" "text")` globals are string constants (no host glue for either).
 */
const COMPILE_OPTIONS = { builtins: ["js-string"], importedStringConstants: "'" };

/** Closures are opaque to the host on both backends. */
export const FN = "<fn>";
/** A decoded wasm closure (distinct from the string "<fn>"). */
const CLOSURE: unique symbol = Symbol("closure");

const decode = (x: Reflect, meta: HostMeta, v: unknown): SpikeValue => {
  // An internalized JS string comes back out as the same JS string.
  if (typeof v === "string") return v;
  switch (x.__kind(v)) {
    case 0:
      return undefined;
    case 1:
      return x.__bool(v) !== 0;
    case 2:
      return x.__f64(v);
    case 3: {
      const c = meta.ctors[x.__tag(v)] as CtorInfo;
      const out: { [key: string]: SpikeValue } = { [c.tagKey]: c.tagLit };
      c.fields.forEach((f, i) => {
        out[f] = decode(x, meta, x.__field(v, i));
      });
      return out;
    }
    case 4:
      return CLOSURE;
    case 5: {
      const out: { [key: string]: SpikeValue } = {};
      for (let k = 0; k < x.__recLen(v); k++)
        out[meta.labels[x.__recLabel(v, k)] as string] = decode(x, meta, x.__recField(v, k));
      return out;
    }
    default:
      throw new Error("unknown wasm value kind");
  }
};

const encode = (x: Reflect, rep: Rep, v: SpikeValue): unknown => {
  if (rep !== "any") return typeof v === "boolean" ? (v ? 1 : 0) : v;
  if (typeof v === "number") return x.__box(v);
  if (typeof v === "boolean") return x.__boxBool(v ? 1 : 0);
  if (typeof v === "string") return v;
  throw new Error(`cannot pass ${String(v)} to wasm`);
};

const fromRaw = (x: Reflect, meta: HostMeta, rep: Rep, v: unknown): SpikeValue =>
  rep === "i32"
    ? v !== 0
    : rep === "f64"
      ? (v as number)
      : rep === "str"
        ? (v as string)
        : decode(x, meta, v);

/** `WebAssembly.Module`'s second argument is not in TypeScript's lib yet. */
type ModuleCtor = new (
  bytes: Uint8Array<ArrayBuffer>,
  opts: typeof COMPILE_OPTIONS,
) => WebAssembly.Module;

export const instantiate = (bytes: Uint8Array<ArrayBuffer>, meta: HostMeta): SpikeInstance => {
  const mod = new (WebAssembly.Module as unknown as ModuleCtor)(bytes, COMPILE_OPTIONS);
  const inst = new WebAssembly.Instance(mod, HOST_IMPORTS);
  const byName = new Map(meta.exports.map((e) => [e.name, e]));
  const raw = inst.exports as Record<string, unknown>;
  const x = raw as unknown as Reflect;
  return {
    call: (name, args) => {
      const sig = byName.get(name);
      if (sig?.kind !== "func") throw new Error(`no exported function ${name}`);
      const fn = raw[name] as (...vs: unknown[]) => unknown;
      return fromRaw(
        x,
        meta,
        sig.result,
        fn(...args.map((a, i) => encode(x, sig.params[i] ?? "any", a))),
      );
    },
    read: (name) => {
      const sig = byName.get(name);
      if (sig?.kind !== "global") throw new Error(`no exported global ${name}`);
      return fromRaw(x, meta, sig.rep, (raw[name] as WebAssembly.Global).value);
    },
  };
};

/** A stable rendering for comparison: keeps `-0`/`NaN`, variant key order, and `()`. */
export const showValue = (v: unknown): string => {
  if (typeof v === "number") return Object.is(v, -0) ? "-0" : String(v);
  // Quoted (and lone surrogates escaped), so "()" the string differs from unit.
  if (typeof v === "string") return JSON.stringify(v);
  if (v === undefined) return "()";
  if (typeof v === "function" || v === CLOSURE) return FN;
  if (typeof v === "object" && v !== null)
    return `{${Object.entries(v)
      .map(([k, x]) => `${k}: ${showValue(x)}`)
      .join(", ")}}`;
  return String(v);
};
