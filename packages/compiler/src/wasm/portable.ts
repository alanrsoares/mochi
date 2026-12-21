// Portable strings (ADR 0224): wasm modules that give a compiled module its
// string imports without a JS host, so it runs in wasmtime.
//
// The emitter keeps a string as an `externref` and imports the JS String
// Builtins (`wasm:js-string`) and one global per literal (module `'`). Here a
// string is a GC array of i16 code units, turned into an `externref` with
// `extern.convert_any` and back with `any.convert_extern` and `ref.cast`.
// `portableStrings` is the builtins; `portableLiterals` exports the literals a
// modules import. `portableHost` is the `mochi:host` string and number helpers,
// compiled from `portable-host.mochi` (ADR 0225). The other imports (`show` of
// a compound value, export conversions, externs) have no portable version:
// `portableGaps` names them.

import { readFileSync } from "node:fs";
import { err, ok, type Result } from "@onrails/result";
import { compileWasmSyncWith } from "../compile/sync.ts";
import { defaultOptions } from "../extensions/options.ts";
import type { CompilerDiagnostic } from "../module/graph.ts";

type Bytes = readonly number[];

const uleb = (n: number): number[] => {
  const out: number[] = [];
  let rest = n;
  do {
    const b = rest & 127;
    rest = Math.floor(rest / 128);
    out.push(rest === 0 ? b : b | 128);
  } while (rest !== 0);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let rest = n;
  for (;;) {
    const b = rest & 127;
    rest >>= 7;
    const done = (rest === 0 && (b & 64) === 0) || (rest === -1 && (b & 64) !== 0);
    out.push(done ? b : b | 128);
    if (done) return out;
  }
};
const vec = (items: readonly Bytes[]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: Bytes): number[] => [id, ...uleb(body.length), ...body];
const name = (s: string): number[] => vec([...new TextEncoder().encode(s)].map((b) => [b]));
const header = [0, 97, 115, 109, 1, 0, 0, 0];

// Value types: 0x7F i32, 0x6F externref, 0x64 0x6F (ref extern),
// 0x63 0 (ref null $str), 0x64 0 (ref $str).
const I32 = 0x7f;
const EXT = 0x6f;
const REF_EXT = [0x64, 0x6f];
const STR = [0x64, 0];

// Type 0 is $str: (array (mut i16)).
const strType = [0x5e, 0x77, 1];

const get = (i: number): number[] => [0x20, ...uleb(i)];
const set = (i: number): number[] => [0x21, ...uleb(i)];
const tee = (i: number): number[] => [0x22, ...uleb(i)];
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
// any.convert_extern, then ref.cast (ref $str).
const unbox = [0xfb, 0x1a, 0xfb, 0x16, 0];
const box = [0xfb, 0x1b];
const arrLen = [0xfb, 0x0f];
const arrGetU = [0xfb, 0x0d, 0];
const arrNew = [0xfb, 0x07, 0];
const arrCopy = [0xfb, 0x11, 0, 0];

type Fn = {
  readonly name: string;
  readonly params: Bytes;
  readonly results: Bytes;
  readonly locals: readonly Bytes[];
  readonly code: Bytes;
};

// `block` (0x02 0x40) around a `loop` (0x03 0x40): `br_if 1` (0x0D 1) leaves,
// `br 0` (0x0C 0) repeats.
const loopUntil = (exit: Bytes, body: Bytes): number[] => [
  0x02,
  0x40,
  0x03,
  0x40,
  ...exit,
  0x0d,
  1,
  ...body,
  0x0c,
  0,
  0x0b,
  0x0b,
];

// `x` clamped to [0, n]: `v = x < 0 ? 0 : x`, then `v > n ? n : v`
// (0x48 i32.lt_s, 0x4A i32.gt_s, 0x1B select).
const clamp = (x: Bytes, n: Bytes): number[] => {
  const v = [...i32(0), ...x, ...x, ...i32(0), 0x48, 0x1b];
  return [...n, ...v, ...v, ...n, 0x4a, 0x1b];
};

const fns: readonly Fn[] = [
  {
    name: "length",
    params: [EXT],
    results: [I32],
    locals: [],
    code: [...get(0), ...unbox, ...arrLen],
  },
  {
    name: "charCodeAt",
    params: [EXT, I32],
    results: [I32],
    locals: [],
    code: [...get(0), ...unbox, ...get(1), ...arrGetU],
  },
  {
    // JS `substring`: both ends clamp to [0, length], and a start past the
    // end swaps them. Locals: 3 the array, 4 its length, 5 and 6 the ends,
    // 7 the result.
    name: "substring",
    params: [EXT, I32, I32],
    results: REF_EXT,
    locals: [STR, [I32], [I32], [I32], STR],
    code: [
      ...get(0),
      ...unbox,
      ...tee(3),
      ...arrLen,
      ...set(4),
      ...clamp(get(1), get(4)),
      ...set(5),
      ...clamp(get(2), get(4)),
      ...set(6),
      // lo = min, hi = max (0x4C i32.le_s).
      ...get(5),
      ...get(6),
      ...get(5),
      ...get(6),
      0x4c,
      0x1b,
      ...get(6),
      ...get(5),
      ...get(5),
      ...get(6),
      0x4c,
      0x1b,
      ...set(6),
      ...set(5),
      ...get(6),
      ...get(5),
      0x6b,
      ...arrNew,
      ...tee(7),
      ...i32(0),
      ...get(3),
      ...get(5),
      ...get(6),
      ...get(5),
      0x6b,
      ...arrCopy,
      ...get(7),
      ...box,
    ],
  },
  {
    // Locals: 2 and 3 the arrays, 4 the first length, 5 the result.
    name: "concat",
    params: [EXT, EXT],
    results: REF_EXT,
    locals: [STR, STR, [I32], STR],
    code: [
      ...get(0),
      ...unbox,
      ...tee(2),
      ...arrLen,
      ...tee(4),
      ...get(1),
      ...unbox,
      ...tee(3),
      ...arrLen,
      0x6a,
      ...arrNew,
      ...tee(5),
      ...i32(0),
      ...get(2),
      ...i32(0),
      ...get(4),
      ...arrCopy,
      ...get(5),
      ...get(4),
      ...get(3),
      ...i32(0),
      ...get(3),
      ...arrLen,
      ...arrCopy,
      ...get(5),
      ...box,
    ],
  },
  {
    // -1, 0 or 1 by code units, then by length. Locals: 2 and 3 the arrays,
    // 4 the shorter length, 5 the index, 6 and 7 two code units.
    name: "compare",
    params: [EXT, EXT],
    results: [I32],
    locals: [STR, STR, [I32], [I32], [I32], [I32]],
    code: [
      ...get(0),
      ...unbox,
      ...set(2),
      ...get(1),
      ...unbox,
      ...set(3),
      ...get(2),
      ...arrLen,
      ...get(3),
      ...arrLen,
      ...get(2),
      ...arrLen,
      ...get(3),
      ...arrLen,
      0x48,
      0x1b,
      ...set(4),
      ...loopUntil(
        [...get(5), ...get(4), 0x4e],
        [
          ...get(2),
          ...get(5),
          ...arrGetU,
          ...tee(6),
          ...get(3),
          ...get(5),
          ...arrGetU,
          ...tee(7),
          0x47,
          // 0x04 0x40 if: return the sign of a - b (0x0F return).
          0x04,
          0x40,
          ...get(6),
          ...get(7),
          0x4a,
          ...get(6),
          ...get(7),
          0x48,
          0x6b,
          0x0f,
          0x0b,
          ...get(5),
          ...i32(1),
          0x6a,
          ...set(5),
        ],
      ),
      ...get(2),
      ...arrLen,
      ...get(3),
      ...arrLen,
      0x4a,
      ...get(2),
      ...arrLen,
      ...get(3),
      ...arrLen,
      0x48,
      0x6b,
    ],
  },
  {
    name: "equals",
    params: [EXT, EXT],
    results: [I32],
    locals: [],
    // compare is function 4 (after the 4 above): equal when it gives 0.
    code: [...get(0), ...get(1), 0x10, 4, 0x45],
  },
  {
    name: "fromCharCode",
    params: [I32],
    results: REF_EXT,
    locals: [],
    code: [...get(0), 0xfb, 0x08, 0, 1, ...box],
  },
  {
    // 1 when the value is a $str: any.convert_extern, then ref.test (ref $str).
    // Null and host values give 0, as JS `typeof x === "string"` does.
    name: "test",
    params: [EXT],
    results: [I32],
    locals: [],
    code: [...get(0), 0xfb, 0x1a, 0xfb, 0x14, 0],
  },
];

/** The `wasm:js-string` builtins a module uses, as a wasm module. */
export const portableStrings = (): Uint8Array<ArrayBuffer> => {
  const types = vec([
    strType,
    ...fns.map((f) => [0x60, ...vec(chunks(f.params)), ...vec(chunks(f.results))]),
  ]);
  const funcs = vec(fns.map((_, i) => uleb(i + 1)));
  const exports = vec(fns.map((f, i) => [...name(f.name), 0, ...uleb(i)]));
  const code = vec(
    fns.map((f) => {
      const body = [...vec(f.locals.map((l) => [1, ...l])), ...f.code, 0x0b];
      return [...uleb(body.length), ...body];
    }),
  );
  return Uint8Array.from([
    ...header,
    ...section(1, types),
    ...section(3, funcs),
    ...section(7, exports),
    ...section(10, code),
  ]);
};

// Value types as single entries: a two-byte `(ref …)` stays whole.
const chunks = (ts: Bytes): number[][] => {
  const out: number[][] = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i] ?? 0;
    if (t === 0x64 || t === 0x63) {
      out.push([t, ts[i + 1] ?? 0]);
      i++;
    } else out.push([t]);
  }
  return out;
};

/** The literal globals (module `'`) that `modules` import, as a wasm module. */
export const portableLiterals = (
  ...modules: readonly WebAssembly.Module[]
): Uint8Array<ArrayBuffer> => {
  const lits = [
    ...new Set(
      modules.flatMap((m) =>
        WebAssembly.Module.imports(m)
          .filter((i) => i.module === "'")
          .map((i) => i.name),
      ),
    ),
  ];
  // Each global: (ref extern), immutable, made by array.new_fixed of its code
  // units then extern.convert_any, a constant expression.
  const globals = vec(
    lits.map((s) => {
      const units = [...s].flatMap((ch) => {
        const c = ch.codePointAt(0) ?? 0;
        return c > 0xffff ? [0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 1023)] : [c];
      });
      return [
        ...REF_EXT,
        0,
        ...units.flatMap((u) => i32(u)),
        0xfb,
        0x08,
        0,
        ...uleb(units.length),
        ...box,
        0x0b,
      ];
    }),
  );
  const exports = vec(lits.map((s, i) => [...name(s), 3, ...uleb(i)]));
  return Uint8Array.from([
    ...header,
    ...section(1, vec([strType])),
    ...section(6, globals),
    ...section(7, exports),
  ]);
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
  const built = compileWasmSyncWith(
    readFileSync(new URL("./portable-host.mochi", import.meta.url), "utf8"),
    defaultOptions,
  );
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
