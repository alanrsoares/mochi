import type {
  Ctor,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
} from "../ast/ast";
import type { BinderSym, Row, SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";
import type { LiftItem, Lifted } from "./lift";
import type { MonoLib, Subst } from "./mono";

/**
 * A wasm value type in the slice: f64 for `number`, i32 for `bool`, the i32
 * 0 for `unit` (ADR 0186), which JS reads as `undefined` (ADR 0238),
 * externref for `string` (a JS string, ADR 0173), and `(ref $t)` for a
 * variant (by its base struct's type index) or a record. `RNever` is a
 * `recur`, which branches away and leaves no value.
 */
export type WasmRep =
  | { _tag: "RF64" }
  | { _tag: "RI32" }
  | { _tag: "RUnit" }
  | { _tag: "RStr" }
  | { _tag: "RRef"; base: number }
  | { _tag: "RNever" };
export type WasmSig = { params: WasmRep[]; result: WasmRep };
export type WasmFn = {
  name: string;
  index: number;
  sig: WasmSig;
  params: string[];
  body: Expr;
  exported: boolean;
  tys: Map<string, Ty>;
};
export type WasmLocal = { slot: number; rep: WasmRep };
/**
 * A top-level value: a mutable global, set by the start function in source
 * order (ADR 0178).
 */
export type WasmGlobal = {
  name: string;
  index: number;
  rep: WasmRep;
  body: Expr;
  tys: Map<string, Ty>;
  sp: SpanAt;
};
/**
 * A position in an extern's signature (ADR 0216): a value of one rep, a
 * unit (JS gets no argument, and the result is ignored), or a type
 * variable (any JS value, converted at each call by the rep it has there).
 */
export type WasmXPos = { _tag: "XRep"; rep: WasmRep } | { _tag: "XUnit" } | { _tag: "XAny" };
/**
 * An extern (ADR 0175): `call` is the 0x10 call of its import, or a
 * `struct.get`/`struct.set` on a record receiver (ADR 0216). `args` is the
 * code that converts each `XRep` argument to a JS value and `back` the code
 * that converts an `XRep` result back (ADR 0206).
 */
export type WasmExtern = {
  call: number[];
  params: WasmXPos[];
  result: WasmXPos;
  args: number[][];
  back: number[];
};
/**
 * A constructor's struct subtype: its tag (its index in the variant), its
 * type index, its variant's base type index and constructor count, its
 * payload's value types, and the JS backend's tag key, tag and field keys.
 */
export type WasmCtor = {
  tag: number;
  idx: number;
  base: number;
  siblings: number;
  fields: WasmRep[];
  tagKey: string;
  tagLit: string;
  keys: string[];
};
/**
 * A closed record's struct type: its index, and its fields in sorted label
 * order with their value types.
 * `ord` marks a type with a last field that holds the build order of its
 * labels, which `show` prints (ADR 0239).
 */
export type WasmRec = { idx: number; labels: string[]; fields: WasmRep[]; ord: boolean };
/**
 * An arrow type `A -> B` (ADR 0168): `code` is `(func (param (ref $Clo) A)
 * (result B))` and `clo` the open struct whose only field is a `(ref $Code)`.
 * A function value of the arrow is a `(ref $Clo)`.
 */
export type WasmArrow = { clo: number; code: number; param: WasmRep; result: WasmRep };
/**
 * An array type `[T]` (ADR 0169): `(array (mut T))`, a ref element stored
 * nullable so `array.new_default` makes any array.
 */
export type WasmArr = { idx: number; elem: WasmRep };
/**
 * The closures of one function used as a value: partial application `k`
 * has struct type `envs[k]`, a subtype of `clos[k]`, and stub `first + k`.
 */
export type WasmPap = { first: number; envs: number[]; clos: number[] };
/**
 * A pattern variable: the code that loads its value from the scrutinee.
 */
export type WasmBind = { name: string; path: number[]; rep: WasmRep; slice: Option<WasmSlice> };
/**
 * An array pattern's rest: the elements from the i32 that `from` loads on, a
 * copy into a fresh array of type `arr`.
 */
export type WasmSlice = { from: number[]; arr: number };
/**
 * A pattern's tests, each an i32 to run in order, and its variables.
 */
export type WasmPlan = { checks: number[][]; binds: WasmBind[] };
/**
 * The innermost `loop`: its label depth and its parameters' local slots.
 */
export type WasmLoop = { label: number; slots: number[] };
/**
 * `fns` resolves calls, `rt` the runtime helpers operators call, `ctors`
 * constructors and their patterns, `recs` record struct types by key,
 * `names` each struct type's variant name, record key or arrow key by index,
 * and `bases` the reverse, `arrows` arrow types by closure struct index,
 * `arrs` array types by index, `paps` the closures of each function used as
 * a value, and `tys` the function's span table. `failed`
 * names functions whose own diagnostic is already reported. `strs` maps
 * each string literal to its imported global and `imports` each imported
 * function to its index (ADR 0173), and `externs` each imported extern
 * (ADR 0175), `globals` each top-level value (ADR 0178), and `eqs` the
 * function that compares two values of a struct type (ADR 0179), `cmps` the
 * function that orders them (ADR 0193), `shows` the function that shows a
 * value of a struct type (ADR 0226), and `tojs` and `froms` the converters a `Task` result
 * crosses with (ADR 0215); `tojs` also boxes a struct into a mixed union
 * (ADR 0217). `depth` counts
 * enclosing labels for `br`; `tail` marks a value the function returns, and
 * `ret` is the function's result.
 */
export type WasmCtx = {
  fns: Map<string, WasmFn>;
  rt: Map<string, WasmFn>;
  ctors: Map<string, WasmCtor>;
  byBase: Map<number, WasmCtor[]>;
  recs: Map<string, WasmRec>;
  names: Map<number, string>;
  bases: Map<string, number>;
  arrows: Map<number, WasmArrow>;
  arrs: Map<number, WasmArr>;
  paps: Map<string, WasmPap>;
  tys: Map<string, Ty>;
  failed: Set<string>;
  strs: Map<string, number>;
  imports: Map<string, number>;
  externs: Map<string, WasmExtern>;
  globals: Map<string, WasmGlobal>;
  eqs: Map<number, number>;
  cmps: Map<number, number>;
  shows: Map<number, number>;
  tojs: Map<number, number>;
  froms: Map<number, number>;
  cbs: Map<number, number>;
  scope: Map<string, WasmLocal>;
  base: number;
  depth: number;
  loopAt: Option<WasmLoop>;
  tail: boolean;
  ret: WasmRep;
};
/**
 * One expression's code, its value type, and every `let` local allocated so far.
 */
export type WasmGen = { code: number[]; rep: WasmRep; extra: WasmRep[] };
export type WasmSeq = { codes: number[][]; reps: WasmRep[]; extra: WasmRep[] };
/**
 * A function a module that uses strings imports (ADR 0173): its name, its
 * module and field, and its type. `(ref extern)` is 0x64 0x6F.
 */
export type WasmImport = { name: string; module: string; ty: number[] };
export type WasmFnShape = { key: string; from: Ty; to: Ty; fromKey: string; toKey: string };
export type WasmOwn = {
  stamp: number;
  key: Option<string>;
  recs: [string, [string, Ty][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
  insts: WasmVariant[];
  bareGen: boolean;
};
export type WasmIntern = {
  seen: Map<string, number>;
  ids: Map<string, number>;
  owns: Map<number, WasmOwn>;
  stamp: number;
};
export type WasmInterned = { id: number; st: WasmIntern };
export type WasmInternedAll = { ids: number[]; st: WasmIntern };
/**
 * A variant to lay out: its key (its name, or an instance's key such as
 * `Option<number>`), its constructors, and an instance's type.
 * `env` holds its constructors' schemes: a builtin variant's come from the
 * builtin environment, since a user constructor may shadow its names.
 */
export type WasmVariant = {
  key: string;
  ctors: Ctor[];
  inst: Option<Ty>;
  env: Map<string, Scheme>;
};
/**
 * A generic variant: its constructors, its declaration's span and the
 * environment that holds its constructors' schemes.
 */
export type WasmGeneric = { ctors: Ctor[]; span: SpanAt; env: Map<string, Scheme> };
export type Inline = { _tag: "InlineOp"; op: string } | { _tag: "InlineCall"; to: string };
/**
 * How `==` compares two values of one struct type (ADR 0179): a record by
 * its fields, an array by its elements, a variant by its tag and then its
 * payload. A `Set` and a `Map` ignore order (ADR 0201): `arr` is the array
 * that the struct holds, and a `Map`'s `entry` is its entry tuple. A
 * closure has no structural `==` in the slice.
 */
export type WasmEqShape =
  | { _tag: "EqRecord"; r: WasmRec }
  | { _tag: "EqArray"; a: WasmArr }
  | { _tag: "EqVariant"; base: number; ctors: WasmCtor[] }
  | { _tag: "EqSet"; r: WasmRec; arr: WasmArr }
  | { _tag: "EqMap"; r: WasmRec; arr: WasmArr; entry: WasmRec }
  | { _tag: "EqList" }
  | { _tag: "EqOpaque" };
/**
 * The `wasm:js-string` imports that `strHash` calls, by function index.
 */
export type WasmStrHashImports = { len: number; code: number; isStr: number };
/**
 * What a converter calls: the imports by name, the literals' globals, and
 * the converter functions of each struct type, to JS and from JS.
 */
export type WasmBnd = {
  imports: Map<string, number>;
  strs: Map<string, number>;
  toJs: Map<number, number>;
  fromJs: Map<number, number>;
};
/**
 * One partial application of `f` to its first `k` arguments (ADR 0168): the
 * struct type (a final subtype of the remaining arrow's closure struct that
 * adds those arguments), and the stub that takes argument `k + 1`.
 */
export type WasmStub = {
  name: string;
  index: number;
  f: WasmFn;
  k: number;
  env: number;
  arrow: WasmArrow;
};
export type WasmMapLit = { ns: string; map: Ty; entry: Ty };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_contains,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_range,
  _Array_reverse,
  _Array_sort,
  _Array_sortBy,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Map_values,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_orElse,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_match,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _Str_chars,
  _Str_codeAt,
  _Str_contains,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _Str_toNumber,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pSame,
  _recur,
  _setAdd,
  _tuple,
  abs,
  add,
  compare,
  concat,
  eq,
  filter,
  floor,
  gt,
  length,
  lt,
  map,
  mod,
  negate,
  pi,
  reduce,
  show,
  sub,
} from "@mochi/compiler/runtime";

import { match } from "@onrails/pattern";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import { exprSpan } from "../infer/infer";
import * as Schemes from "../infer/schemes";
import {
  children,
  freeRefs,
  mapChildren,
  interpExprs,
  liftProgram,
  unpattern,
  paramNames,
  setRefSpan,
  jsxPropsSpan,
  ctorCallSpan,
  etaCtors,
  lazySwitch,
  lowerLists,
  lowerMaps,
  synSpan,
  uniqueLocals,
  spanKey,
  uses,
} from "./lift";
import { applyTy, matchTy, monomorphize, noSubst, refKey, unprelude } from "./mono";
import { builtinDeclsFor, keysOf } from "../ast/ctors";
import { listTy } from "./arrays";
export const RF64: WasmRep = { _tag: "RF64" };
export const RI32: WasmRep = { _tag: "RI32" };
export const RUnit: WasmRep = { _tag: "RUnit" };
export const RStr: WasmRep = { _tag: "RStr" };
export const RRef = (base: number): WasmRep => ({ _tag: "RRef", base });
export const RNever: WasmRep = { _tag: "RNever" };

const XRep = (rep: WasmRep): WasmXPos => ({ _tag: "XRep", rep });
const XUnit: WasmXPos = { _tag: "XUnit" };
const XAny: WasmXPos = { _tag: "XAny" };

const unsupportedAt = (what: string, sp: SpanAt): PErr[] => [
  { message: `wasm: unsupported ${what}`, start: sp.start, end: sp.end },
];
const unsupported: <A>(what: string, sp: SpanAt) => Result<A, PErr[]> = _curry(
  2,
  <A>(what: string, sp: SpanAt) => Err(unsupportedAt(what, sp)) as Result<A, PErr[]>,
);
/**
 * Signed LEB128 of a non-negative integer, for `i32.const` and heap types.
 */
export const sleb: (n: number) => number[] = (n: number) => {
  let rest: number = n;
  let acc: number[] = [] as number[];
  while (true) {
    if (rest < 64) {
      return concat(acc, [rest]);
    } else {
      const $recur0: number = floor(rest / 128);
      const $recur1: number[] = concat(acc, [mod(rest, 128) + 128]);
      rest = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
const valType: (r: WasmRep) => number[] = (r: WasmRep) => {
  const $match = r;
  switch ($match._tag) {
    case "RF64": {
      return [124];
    }
    case "RI32": {
      return [127];
    }
    case "RUnit": {
      return [127];
    }
    case "RStr": {
      return [111];
    }
    case "RRef": {
      const { base } = $match;
      return concat([100], sleb(base));
    }
    case "RNever": {
      return [127];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const orF64: (r: WasmRep) => WasmRep = (r: WasmRep) =>
  r._tag === "RNever" ? (RF64 as WasmRep) : r;
const isRef: (r: WasmRep) => boolean = (r: WasmRep) => {
  const $match = r;
  switch ($match._tag) {
    case "RRef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const join$ = (a: WasmRep, b: WasmRep): WasmRep => (a._tag === "RNever" ? b : a);
const join: _Curry<[a: WasmRep, b: WasmRep], WasmRep> = _curry(2, join$);
const block = (op: number, rep: WasmRep, body: number[]): number[] =>
  rep._tag === "RNever"
    ? concat(concat([op, 64], body), [11, 0])
    : concat(concat(concat([op], valType(rep)), body), [11]);
/**
 * Unsigned LEB128, for sizes, counts and indices.
 */
export const uleb: (n: number) => number[] = (n: number) => {
  let rest: number = n;
  let acc: number[] = [] as number[];
  while (true) {
    if (rest < 128) {
      return concat(acc, [rest]);
    } else {
      const $recur0: number = floor(rest / 128);
      const $recur1: number[] = concat(acc, [mod(rest, 128) + 128]);
      rest = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
const byteScales: number[] = [1, 256, 65536, 16777216, 4294967296, 1099511627776];
const two48: number = 281474976710656;
const two52: number = 4503599627370496;
const infinity: number = 1 / 0;
const expFrac: (a: number) => [number, number] = (a: number) =>
  (([m, e]: [number, number]) =>
    m < 1 ? _tuple(0, m * two52) : _tuple(e + 1023, (m - 1) * two52))(
    (() => {
      let m: number = a;
      let e: number = 0;
      while (true) {
        if (m >= 2) {
          const $recur0: number = m / 2;
          const $recur1: number = e + 1;
          m = $recur0;
          e = $recur1;
          continue;
        } else {
          if (m < 1 && e > -1022) {
            const $recur0: number = m * 2;
            const $recur1: number = e - 1;
            m = $recur0;
            e = $recur1;
            continue;
          } else {
            return _tuple(m, e);
          }
        }
      }
    })(),
  );
/**
 * IEEE 754 binary64, little-endian, as `f64.const` stores it. NaN encodes as
 * the canonical quiet NaN; `-0` keeps its sign.
 */
export const f64Bytes: (x: number) => number[] = (x: number) => {
  const neg: boolean = x < 0 || (x === 0 && 1 / x < 0);
  const a: number = abs(x);
  return (([biased, frac]: [number, number]) =>
    concat(
      map((s: number) => mod(floor(frac / s), 256), byteScales),
      [mod(floor(frac / two48), 16) + mod(biased, 16) * 16, floor(biased / 16) + (neg ? 128 : 0)],
    ))(
    x !== x
      ? _tuple(2047, 2251799813685248)
      : a === infinity
        ? _tuple(2047, 0)
        : a === 0
          ? _tuple(0, 0)
          : expFrac(a),
  );
};
const nameBytes: (s: string) => number[] = (s: string) => {
  const units: number[] = map((c: string) => _Option_unwrapOr(0, _Str_codeAt(0, c)), _Str_chars(s));
  return concat(uleb(length(units)), units);
};
const flat: <A>(chunks: A[][]) => A[] = <A>(chunks: A[][]) => _Array_flatMap((c: A[]) => c, chunks);
const vec: (items: number[][]) => number[] = (items: number[][]) =>
  concat(uleb(length(items)), flat(items));
const section = (id: number, content: number[]): number[] =>
  concat(concat([id], uleb(length(content))), content);

const strImports: WasmImport[] = [
  { name: "length", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] },
  { name: "test", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] },
  { name: "charCodeAt", module: "wasm:js-string", ty: [96, 2, 111, 127, 1, 127] },
  { name: "substring", module: "wasm:js-string", ty: [96, 3, 111, 127, 127, 1, 100, 111] },
  { name: "concat", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 100, 111] },
  { name: "equals", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] },
  { name: "compare", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] },
  { name: "fromCharCode", module: "wasm:js-string", ty: [96, 1, 127, 1, 100, 111] },
];
const utf8: (s: string) => Option<number[]> = (s: string) => {
  const unit: (a: number) => number[] = (i: number) => {
    const c: number = _Option_unwrapOr(0, _Str_codeAt(i, s));
    const d: number = _Option_unwrapOr(0, _Str_codeAt(i + 1, s));
    const b: number = _Option_unwrapOr(0, _Str_codeAt(i - 1, s));
    return c < 128
      ? [c]
      : c < 2048
        ? [192 + floor(c / 64), 128 + mod(c, 64)]
        : c >= 55296 && c < 56320 && d >= 56320 && d < 57344
          ? ((p: number) => [
              240 + floor(p / 262144),
              128 + mod(floor(p / 4096), 64),
              128 + mod(floor(p / 64), 64),
              128 + mod(p, 64),
            ])((c - 55296) * 1024 + (d - 56320) + 65536)
          : c >= 56320 && c < 57344 && b >= 55296 && b < 56320
            ? ([] as number[])
            : c >= 55296 && c < 57344
              ? [-1]
              : [224 + floor(c / 4096), 128 + mod(floor(c / 64), 64), 128 + mod(c, 64)];
  };
  const bytes: number[] = _Array_flatMap(unit, _Array_range(0, _Str_length(s)));
  return _Array_contains(-1, bytes)
    ? (None as Option<number[]>)
    : (Some(bytes) as Option<number[]>);
};
const optTy = (t: Ty, o: boolean): Ty => (o ? Types.TyCon("Option", [t]) : t);
const optFields: (row: Row) => Option<[string, Ty, boolean][]> = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return Some([] as [string, Ty, boolean][]) as Option<[string, Ty, boolean][]>;
    }
    case "RowExtend": {
      const { label, fieldType: ty, optional: o, rest } = $match;
      return _Option_map(
        (fs: [string, Ty, boolean][]) => concat([_tuple(label, optTy(ty, o), o)], fs),
        optFields(rest),
      );
    }
    default: {
      return None as Option<[string, Ty, boolean][]>;
    }
  }
};
const allSome: <A>(os: Option<A>[]) => Option<A[]> = <A>(os: Option<A>[]) => {
  const xs = _Array_flatMap((o: Option<A>) => _Option_mapOr([] as A[], (x: A) => [x], o), os);
  return length(xs) === length(os) ? (Some(xs) as Option<A[]>) : None;
};
const setLabel: string = "#set";
const mapLabel: string = "#map";
const collRec = (label: string, elem: Ty, key: Ty): Ty => {
  const ext: (a: string, b: Ty, c: Row) => Row = _curry(3, (l: string, t: Ty, rest: Row) =>
    Types.RowExtend(l, t, false, rest),
  );
  return Types.TyRecord(
    ext(
      label,
      Types.TyCon("Array", [elem]),
      ext(
        `${label}Count`,
        Types.tPrim("number"),
        ext(
          `${label}Fill`,
          Types.tPrim("number"),
          ext(
            `${label}Idx`,
            Types.TyCon(hamtTy, [key]),
            ext(`${label}Log`, Types.TyCon("Array", [Types.TyCon(logTy, [elem])]), Types.RowEmpty),
          ),
        ),
      ),
    ),
  );
};
const collLabels: (label: string) => string[] = (label: string) => [
  label,
  `${label}Count`,
  `${label}Fill`,
  `${label}Idx`,
  `${label}Log`,
];
const unionBases: (ms: Ty[]) => Ty[] = (ms: Ty[]) => _Array_dedupe(map(Schemes.widenLits, ms));
export const tyRepr: (t: Ty) => string = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return `v${show(id)}`;
    }
    case "TyCon": {
      const { name, args } = $match;
      return `c${show(_Str_length(name))}:${name}(${_Str_join(",", map(tyRepr, args))})`;
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return `f(${tyRepr(a)},${tyRepr(b)})`;
    }
    case "TyRecord": {
      const { row } = $match;
      return `r(${rowRepr(row)})`;
    }
    case "TySingleton": {
      const { base, value } = $match;
      return `s${show(_Str_length(base))}:${base}${show(_Str_length(value))}:${value}`;
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return `u(${_Str_join(",", map(tyRepr, ms))})`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowRepr: (row: Row) => string = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return "e";
    }
    case "RowVar": {
      const { id } = $match;
      return `w${show(id)}`;
    }
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return `x${show(_Str_length(l))}:${l}${o ? "?" : "!"}${tyRepr(t)};${rowRepr(rest)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const distinctTys: (ts: Ty[]) => Ty[] = (ts: Ty[]) => _Array_dedupeBy(tyRepr, ts);
const hostTy: Ty = Types.TyCon("$host", [] as Ty[]);
const jsUnion: (ms: Ty[]) => boolean = (ms: Ty[]) =>
  ((_v) =>
    _v.length === 1 && _v[0]._tag === "TyCon" && _v[0].name === "$host" && _v[0].args.length === 0
      ? true
      : ((bs) => length(bs) > 1)(_v))(unionBases(ms));
const mixedMembers: (ty: Ty) => Ty[] = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyOneOf"
      ? (({ members: ms }) =>
          jsUnion(ms) ? concat(ms, _Array_flatMap(mixedMembers, ms)) : ([] as Ty[]))(_v)
      : _v._tag === "TyCon" && _v.name === "$host" && _v.args.length === 0
        ? [hostTy]
        : _v._tag === "TyCon"
          ? (({ args: ts }) => _Array_flatMap(mixedMembers, ts))(_v)
          : _v._tag === "TyFn"
            ? (({ from: a, to: b }) => concat(mixedMembers(a), mixedMembers(b)))(_v)
            : _v._tag === "TyRecord"
              ? (({ row }) =>
                  _Array_flatMap(
                    (f: [string, Ty, boolean]) =>
                      (([, t, ,]: [string, Ty, boolean]) => mixedMembers(t))(f),
                    rowAll(row),
                  ))(_v)
              : ([] as Ty[]))(ty);
const widenLits: (ty: Ty) => Ty = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TySingleton"
      ? Schemes.widenLits(ty)
      : _v._tag === "TyCon" && _v.name === "$host" && _v.args.length === 0
        ? Types.TyCon("string", [] as Ty[])
        : _v._tag === "TyOneOf"
          ? (({ members: ms }) =>
              ((_v) =>
                _v.length === 1 ? (([w]) => widenLits(w))(_v) : Types.TyCon("string", [] as Ty[]))(
                unionBases(ms),
              ))(_v)
          : _v._tag === "TyCon" && _v.name === "Set" && _v.args.length === 1
            ? (({ args: [t] }) => collRec(setLabel, t, t))(_v as Extract<Ty, { _tag: "TyCon" }>)
            : _v._tag === "TyCon" && _v.name === "Map" && _v.args.length === 2
              ? (({ args: [k, v] }) => collRec(mapLabel, Types.TyCon("tuple", [k, v]), k))(
                  _v as Extract<Ty, { _tag: "TyCon" }>,
                )
              : _v._tag === "TyCon" && _v.name === "Dict" && _v.args.length === 1
                ? widenLits(aliasTys(ty))
                : _v._tag === "TyCon" && _v.name === "List" && _v.args.length === 1
                  ? aliasTys(ty)
                  : _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
                    ? aliasTys(ty)
                    : _v._tag === "TyCon" && _v.name === "Promise" && _v.args.length === 1
                      ? aliasTys(ty)
                      : _v._tag === "TyCon" && _v.name === "AbortSignal" && _v.args.length === 0
                        ? aliasTys(ty)
                        : ((t) => t)(_v))(ty);
/**
 * A type with each `Dict<v>` as `Map<string, v>` (ADR 0211): a `Dict` is a
 * `Map` with string keys, so it shares the `Map` struct, `==` and helpers.
 * Each `List<a>` is the helpers' variant `WasmList_<a>` (ADR 0212).
 * A `Task<a, e>` is a closure `string -> Result<a, e>`, and a `Promise` or
 * an `AbortSignal` a `string` (ADR 0215). shortcut: a JS value that is not
 * a string travels as an `externref` typed `string`; a program cannot reach
 * a string operation on it, since its own type stays opaque.
 */
export const aliasTys: (ty: Ty) => Ty = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
      ? (({ args: [a, e] }) =>
          Types.TyFn(Types.tPrim("string"), Types.TyCon("Result", [aliasTys(a), aliasTys(e)])))(
          _v as Extract<Ty, { _tag: "TyCon" }>,
        )
      : _v._tag === "TyCon" && _v.name === "Promise" && _v.args.length === 1
        ? Types.tPrim("string")
        : _v._tag === "TyCon" && _v.name === "AbortSignal" && _v.args.length === 0
          ? Types.tPrim("string")
          : _v._tag === "TyCon" && _v.name === "Dict" && _v.args.length === 1
            ? (({ args: [v] }) => Types.TyCon("Map", [Types.tPrim("string"), aliasTys(v)]))(
                _v as Extract<Ty, { _tag: "TyCon" }>,
              )
            : _v._tag === "TyCon" && _v.name === "List" && _v.args.length === 1
              ? (({ args: [a] }) => Types.TyCon(listTy, [aliasTys(a)]))(
                  _v as Extract<Ty, { _tag: "TyCon" }>,
                )
              : _v._tag === "TyCon"
                ? (({ name: n, args }) => Types.TyCon(n, map(aliasTys, args)))(_v)
                : _v._tag === "TyFn"
                  ? (({ from: a, to: b }) => Types.TyFn(aliasTys(a), aliasTys(b)))(_v)
                  : _v._tag === "TyRecord"
                    ? (({ row }) => Types.TyRecord(aliasRow(row)))(_v)
                    : _v._tag === "TyOneOf"
                      ? (({ members: ms }) => Types.TyOneOf(map(aliasTys, ms)))(_v)
                      : ((t) => t)(_v))(ty);
/**
 * A type with each name in `names`, an `extern type` (ADR 0216), as
 * `hostTy`: a host value travels as an `externref`, as a string does, and
 * its `==`, `compare` and `show` run the runtime's (ADR 0219).
 */
const opaqueTys = (names: Set<string>, ty: Ty): Ty =>
  ((_v) =>
    _v._tag === "TyCon" &&
    _v.args.length === 0 &&
    (({ name: n }) => _Set_has(n, names))(_v as Extract<Ty, { _tag: "TyCon" }>)
      ? (({ name: n }) => hostTy)(_v as Extract<Ty, { _tag: "TyCon" }>)
      : _v._tag === "TyCon"
        ? (({ name: n, args }) =>
            Types.TyCon(
              n,
              map((a: Ty) => opaqueTys(names, a), args),
            ))(_v)
        : _v._tag === "TyFn"
          ? (({ from: a, to: b }) => Types.TyFn(opaqueTys(names, a), opaqueTys(names, b)))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => Types.TyRecord(opaqueRow(names, row)))(_v)
            : _v._tag === "TyOneOf"
              ? (({ members: ms }) => Types.TyOneOf(map((m: Ty) => opaqueTys(names, m), ms)))(_v)
              : ((t) => t)(_v))(ty);
const opaqueRow = (names: Set<string>, row: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return Types.RowExtend(l, opaqueTys(names, t), o, opaqueRow(names, rest));
    }
    default: {
      const r = $match;
      return r;
    }
  }
};
const mentions = (names: Set<string>, ty: Ty): boolean => {
  const $match = ty;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return _Set_has(n, names) || mentionsAny(names, args);
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return mentions(names, a) || mentions(names, b);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowMentions(names, row);
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return mentionsAny(names, ms);
    }
    default: {
      return false;
    }
  }
};
const mentionsAny = (names: Set<string>, ts: Ty[]): boolean =>
  ((_v) =>
    _v.length === 0 ? false : _Option_isSome(_Array_find((t: Ty) => mentions(names, t), ts)))(ts);
const rowMentions = (names: Set<string>, row: Row): boolean => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return mentions(names, t) || rowMentions(names, rest);
    }
    default: {
      return false;
    }
  }
};
const aliasNames: string[] = ["Task", "Promise", "AbortSignal", "Dict", "List"];
const aliasRow: (row: Row) => Row = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return Types.RowExtend(l, aliasTys(t), o, aliasRow(rest));
    }
    default: {
      const r = $match;
      return r;
    }
  }
};
const recKey: (fields: [string, Option<string>][]) => Option<string> = (
  fields: [string, Option<string>][],
) => {
  const parts: string[] = _Array_flatMap(
    (lk: [string, Option<string>]) =>
      (([l, k]: [string, Option<string>]) =>
        _Option_mapOr([] as string[], (k: string) => [`${l}:${k}`], k))(lk),
    _Array_sortBy(
      (lk: [string, Option<string>]) => (([l, ,]: [string, Option<string>]) => l)(lk),
      fields,
    ),
  );
  return length(parts) === length(fields)
    ? (Some(`{${_Str_join(",", parts)}}`) as Option<string>)
    : (None as Option<string>);
};
const tupleFields: <A>(ts: A[]) => [string, A][] = <A>(ts: A[]) =>
  map((it: [number, A]) => (([i, t]: [number, A]) => _tuple(show(i), t))(it), indexed(ts));
const isTupleRec: (r: WasmRec) => boolean = (r: WasmRec) =>
  length(r.labels) > 0 &&
  eq(
    r.labels,
    _Array_sort(
      map((il: [number, string]) => (([i, ,]: [number, string]) => show(i))(il), indexed(r.labels)),
    ),
  );
const tyKey$ = (ty: Ty, bases: Map<string, number>): Option<string> =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? (Some("number") as Option<string>)
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? (Some("bool") as Option<string>)
        : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
          ? (Some("string") as Option<string>)
          : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
            ? (Some("unit") as Option<string>)
            : _v._tag === "TyCon" &&
                _v.args.length === 0 &&
                (({ name }) => _Map_has(name, bases))(_v as Extract<Ty, { _tag: "TyCon" }>)
              ? (({ name }) => Some(name) as Option<string>)(_v as Extract<Ty, { _tag: "TyCon" }>)
              : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1
                ? (({ args: [t] }) => _Option_map((k: string) => `[${k}]`, tyKey$(t, bases)))(
                    _v as Extract<Ty, { _tag: "TyCon" }>,
                  )
                : _v._tag === "TyCon" && _v.name === "tuple"
                  ? (({ args: ts }) =>
                      recKey(
                        map(
                          (lt: [string, Ty]) =>
                            (([l, t]: [string, Ty]) => _tuple(l, tyKey$(t, bases)))(lt),
                          tupleFields(ts),
                        ),
                      ))(_v)
                  : _v._tag === "TyCon" && _v.args.length >= 1
                    ? (({ name }) =>
                        _Option_flatMap(
                          (k: string) =>
                            _Map_has(k, bases) || _Map_has(name, bases)
                              ? (Some(k) as Option<string>)
                              : (None as Option<string>),
                          _Option_map(
                            (ks: string[]) => `${name}<${_Str_join(",", ks)}>`,
                            allSome(map((a: Ty) => tyKey$(a, bases), tyArgs(ty))),
                          ),
                        ))(_v as Extract<Ty, { _tag: "TyCon" }>)
                    : _v._tag === "TyRecord"
                      ? (({ row }) =>
                          _Option_flatMap(
                            (fs: [string, Ty, boolean][]) =>
                              recKey(
                                map(
                                  (lto: [string, Ty, boolean]) =>
                                    (([l, t, o]: [string, Ty, boolean]) =>
                                      _tuple(o ? `${l}?` : l, tyKey$(t, bases)))(lto),
                                  fs,
                                ),
                              ),
                            optFields(row),
                          ))(_v)
                      : _v._tag === "TyFn"
                        ? (({ from: a, to: b }) =>
                            ((_v) =>
                              _v[0]._tag === "Some" && _v[1]._tag === "Some"
                                ? (([{ value: ka }, { value: kb }]) =>
                                    Some(`(${ka}->${kb})`) as Option<string>)(
                                    _v as [
                                      Extract<
                                        [Option<string>, Option<string>][0],
                                        { _tag: "Some" }
                                      >,
                                      Extract<
                                        [Option<string>, Option<string>][1],
                                        { _tag: "Some" }
                                      >,
                                    ],
                                  )
                                : (None as Option<string>))(
                              _tuple(tyKey$(a, bases), tyKey$(b, bases)),
                            ))(_v)
                        : (None as Option<string>))(widenLits(ty));
export const tyKey: _Curry<[ty: Ty, bases: Map<string, number>], Option<string>> = _curry(
  2,
  tyKey$,
);
const repKey = (rep: WasmRep, names: Map<number, string>): Option<string> => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return Some("number") as Option<string>;
    }
    case "RI32": {
      return Some("bool") as Option<string>;
    }
    case "RUnit": {
      return Some("unit") as Option<string>;
    }
    case "RStr": {
      return Some("string") as Option<string>;
    }
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, names);
    }
    case "RNever": {
      return None as Option<string>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const tyArgs: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyCon": {
      const { args: xs } = $match;
      return xs;
    }
    default: {
      return [] as Ty[];
    }
  }
};
const repOf$ = (ty: Ty, bases: Map<string, number>): Option<WasmRep> =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? (Some(RI32 as WasmRep) as Option<WasmRep>)
        : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
          ? (Some(RStr as WasmRep) as Option<WasmRep>)
          : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
            ? (Some(RUnit as WasmRep) as Option<WasmRep>)
            : _v._tag === "TyCon" && _v.args.length === 0
              ? (({ name }) => _Option_map((b: number) => RRef(b), _Map_get(name, bases)))(
                  _v as Extract<Ty, { _tag: "TyCon" }>,
                )
              : _v._tag === "TyCon" && _v.args.length >= 1
                ? _Option_map(
                    (b: number) => RRef(b),
                    _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
                  )
                : _v._tag === "TyRecord"
                  ? _Option_map(
                      (b: number) => RRef(b),
                      _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
                    )
                  : _v._tag === "TyFn"
                    ? _Option_map(
                        (b: number) => RRef(b),
                        _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
                      )
                    : (None as Option<WasmRep>))(widenLits(ty));
export const repOf: _Curry<[ty: Ty, bases: Map<string, number>], Option<WasmRep>> = _curry(
  2,
  repOf$,
);
const repOfKey$ = (key: string, bases: Map<string, number>): Option<WasmRep> =>
  ((_v) =>
    _v === "number"
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v === "bool"
        ? (Some(RI32 as WasmRep) as Option<WasmRep>)
        : _v === "string"
          ? (Some(RStr as WasmRep) as Option<WasmRep>)
          : _v === "unit"
            ? (Some(RUnit as WasmRep) as Option<WasmRep>)
            : ((k) => _Option_map((b: number) => RRef(b), _Map_get(k, bases)))(_v))(key);
export const repOfKey: _Curry<[key: string, bases: Map<string, number>], Option<WasmRep>> = _curry(
  2,
  repOfKey$,
);

const rowAll: (row: Row) => [string, Ty, boolean][] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: ty, optional: o, rest } = $match;
      return _Array_prepend(_tuple(label, optTy(ty, o), o), rowAll(rest));
    }
    default: {
      return [] as [string, Ty, boolean][];
    }
  }
};
const rowClosed: (row: Row) => boolean = (row: Row) => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { rest } = $loopMatch;
        row = rest;
        continue;
      }
      if ($loopMatch._tag === "RowEmpty") {
        return true;
      }
      return false;
    }
  }
};
const keyed: <A, B>(key: Option<A>, f: (a: A) => B) => B[] = _curry(
  2,
  <A, B>(key: Option<A>, f: (a: A) => B) => _Option_mapOr([] as B[], (k: A) => [f(k)], key),
);
const nodeKids: (w: Ty) => Ty[] = (w: Ty) => {
  const $match = w;
  switch ($match._tag) {
    case "TyCon": {
      const { args: ts } = $match;
      return ts;
    }
    case "TyRecord": {
      const { row } = $match;
      return map(
        (f: [string, Ty, boolean]) => (([, t, ,]: [string, Ty, boolean]) => t)(f),
        rowAll(row),
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return [a, b];
    }
    default: {
      return [] as Ty[];
    }
  }
};
const nodeKey = (w: Ty, ids: number[]): string => {
  const cs: string = _Str_join(",", map(show, ids));
  const $match = w;
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return `c${show(_Str_length(name))}:${name}(${cs})`;
    }
    case "TyRecord": {
      const { row } = $match;
      const ls: string[] = map(
        (f: [string, Ty, boolean]) =>
          (([l, , o]: [string, Ty, boolean]) => `${show(_Str_length(l))}:${l}${o ? "?" : "!"}`)(f),
        rowAll(row),
      );
      return `r${rowClosed(row) ? "!" : "?"}${_Str_join(",", ls)}(${cs})`;
    }
    case "TyFn": {
      return `f(${cs})`;
    }
    default: {
      return "_";
    }
  }
};
const ownOf = (
  ty: Ty,
  w: Ty,
  kks: Option<string>[],
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
): WasmOwn => {
  const none = { stamp: 0, key: None, recs: [], arrows: [], arrs: [], insts: [], bareGen: false };
  const kk: (a: number) => Option<string> = (i: number) =>
    _Option_flatMap((k: Option<string>) => k, _Array_get(i, kks));
  return ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? { ...none, key: Some("number") as Option<string> }
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? { ...none, key: Some("bool") as Option<string> }
        : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
          ? { ...none, key: Some("string") as Option<string> }
          : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
            ? { ...none, key: Some("unit") as Option<string> }
            : _v._tag === "TyCon" &&
                _v.args.length === 0 &&
                (({ name }) => _Map_has(name, gens))(_v as Extract<Ty, { _tag: "TyCon" }>)
              ? (({ name }) => ({ ...none, bareGen: true }))(_v as Extract<Ty, { _tag: "TyCon" }>)
              : _v._tag === "TyCon" &&
                  _v.args.length === 0 &&
                  (({ name }) => _Map_has(name, bases))(_v as Extract<Ty, { _tag: "TyCon" }>)
                ? (({ name }) => ({ ...none, key: Some(name) as Option<string> }))(
                    _v as Extract<Ty, { _tag: "TyCon" }>,
                  )
                : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1
                  ? (({ args: [t] }) =>
                      ((key: Option<string>) => ({
                        ...none,
                        key: key,
                        arrs: keyed(key, (k: string) => _tuple(k, t)),
                      }))(_Option_map((k: string) => `[${k}]`, kk(0))))(
                      _v as Extract<Ty, { _tag: "TyCon" }>,
                    )
                  : _v._tag === "TyCon" && _v.name === "tuple"
                    ? (({ args: ts }) =>
                        ((key: Option<string>) => ({
                          ...none,
                          key: key,
                          recs: keyed(key, (k: string) => _tuple(k, tupleFields(ts))),
                        }))(
                          recKey(
                            map(
                              (ik: [number, Option<string>]) =>
                                (([i, k]: [number, Option<string>]) => _tuple(show(i), k))(ik),
                              indexed(kks),
                            ),
                          ),
                        ))(_v)
                    : _v._tag === "TyCon" && _v.args.length >= 1
                      ? (({ name }) =>
                          ((key: Option<string>) => ({
                            ...none,
                            key: key,
                            insts: _Option_mapOr(
                              [] as WasmVariant[],
                              (g: WasmGeneric) =>
                                _Option_mapOr(
                                  [] as WasmVariant[],
                                  (k: string) => [
                                    {
                                      key: k,
                                      ctors: g.ctors,
                                      inst: Some(Schemes.widenLits(ty)) as Option<Ty>,
                                      env: g.env,
                                    },
                                  ],
                                  key,
                                ),
                              _Map_get(name, gens),
                            ),
                          }))(
                            _Option_flatMap(
                              (k: string) =>
                                _Map_has(k, bases) || _Map_has(name, bases)
                                  ? (Some(k) as Option<string>)
                                  : (None as Option<string>),
                              _Option_map(
                                (ks: string[]) => `${name}<${_Str_join(",", ks)}>`,
                                allSome(kks),
                              ),
                            ),
                          ))(_v as Extract<Ty, { _tag: "TyCon" }>)
                      : _v._tag === "TyRecord"
                        ? (({ row }) =>
                            ((fs: [string, Ty, boolean][]) =>
                              ((key: Option<string>) => ({
                                ...none,
                                key: key,
                                recs: keyed(key, (k: string) =>
                                  _tuple(
                                    k,
                                    map(
                                      (f: [string, Ty, boolean]) =>
                                        (([l, t, ,]: [string, Ty, boolean]) => _tuple(l, t))(f),
                                      fs,
                                    ),
                                  ),
                                ),
                              }))(
                                rowClosed(row)
                                  ? recKey(
                                      map(
                                        (ifs: [number, [string, Ty, boolean]]) =>
                                          (([i, f]: [number, [string, Ty, boolean]]) =>
                                            (([l, , o]: [string, Ty, boolean]) =>
                                              _tuple(o ? `${l}?` : l, kk(i)))(f))(ifs),
                                        indexed(fs),
                                      ),
                                    )
                                  : (None as Option<string>),
                              ))(rowAll(row)))(_v)
                        : _v._tag === "TyFn"
                          ? (({ from: a, to: b }) =>
                              ((_v) =>
                                _v[0]._tag === "Some" && _v[1]._tag === "Some"
                                  ? (([{ value: ka }, { value: kb }]) =>
                                      ((k: string) => ({
                                        ...none,
                                        key: Some(k) as Option<string>,
                                        arrows: [
                                          { key: k, from: a, to: b, fromKey: ka, toKey: kb },
                                        ],
                                      }))(`(${ka}->${kb})`))(
                                      _v as [
                                        Extract<
                                          [Option<string>, Option<string>][0],
                                          { _tag: "Some" }
                                        >,
                                        Extract<
                                          [Option<string>, Option<string>][1],
                                          { _tag: "Some" }
                                        >,
                                      ],
                                    )
                                  : none)(_tuple(kk(0), kk(1))))(_v)
                          : none)(w);
};
const internTy = (
  ty: Ty,
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
  st: WasmIntern,
): WasmInterned => {
  const repr: string = tyRepr(ty);
  return _Option_match(
    _Map_get(repr, st.seen),
    () => {
      const r: WasmInterned = internNew(ty, gens, bases, st);
      return { ...r, st: { ...r.st, seen: _Map_set(repr, r.id, r.st.seen) } };
    },
    (id) => ({ id: id, st: st }),
  );
};
const internNew = (
  ty: Ty,
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
  st: WasmIntern,
): WasmInterned => {
  const w: Ty = widenLits(ty);
  const kids: WasmInternedAll = internAll(nodeKids(w), gens, bases, { ...st, stamp: st.stamp + 1 });
  const key: string = nodeKey(w, kids.ids);
  return _Option_match(
    _Map_get(key, kids.st.ids),
    () => {
      const id: number = _Map_size(kids.st.ids);
      const kks: Option<string>[] = map(
        (i: number) => _Option_flatMap((o: WasmOwn) => o.key, _Map_get(i, kids.st.owns)),
        kids.ids,
      );
      const own: WasmOwn = ownOf(ty, w, kks, gens, bases);
      return {
        id: id,
        st: {
          seen: kids.st.seen,
          ids: _Map_set(key, id, kids.st.ids),
          owns: _Map_set(id, { ...own, stamp: st.stamp }, kids.st.owns),
          stamp: kids.st.stamp,
        },
      };
    },
    (id) => ({ id: id, st: kids.st }),
  );
};
const internAll = (
  ts: Ty[],
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
  st0: WasmIntern,
): WasmInternedAll => {
  let i: number = 0;
  let st: WasmIntern = st0;
  let ids: number[] = [] as number[];
  while (true) {
    {
      const $loopMatch = _Array_get(i, ts);
      if ($loopMatch._tag === "None") {
        return { ids: ids, st: st };
      }
      if ($loopMatch._tag === "Some") {
        const { value: t } = $loopMatch;
        {
          const r: WasmInterned = internTy(t, gens, bases, st);
          const $recur0: number = i + 1;
          const $recur1: WasmIntern = r.st;
          const $recur2: number[] = _Array_append(r.id, ids);
          i = $recur0;
          st = $recur1;
          ids = $recur2;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const scanAll$ = (
  types: Ty[],
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
): {
  keyAt: (a: Ty) => Option<string>;
  keys: Option<string>[];
  recs: [string, [string, Ty][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
  insts: WasmVariant[];
  bareGen: boolean;
} => {
  const st0: WasmIntern = {
    seen: _Map_fromEntries([]),
    ids: _Map_fromEntries([]),
    owns: _Map_fromEntries([]),
    stamp: 0,
  };
  return (([roots, st]: [Map<number, number>, WasmIntern]) => {
    const owns: WasmOwn[] = _Array_sortBy((o: WasmOwn) => o.stamp, _Map_values(st.owns));
    return {
      keyAt: (ty: Ty) =>
        _Option_flatMap(
          (o: WasmOwn) => o.key,
          _Option_flatMap((id: number) => _Map_get(id, st.owns), _Map_get(tyRepr(ty), st.seen)),
        ),
      keys: map(
        (id: number) => _Option_flatMap((o: WasmOwn) => o.key, _Map_get(id, st.owns)),
        _Map_values(roots),
      ),
      recs: _Array_flatMap((o: WasmOwn) => o.recs, owns),
      arrows: _Array_flatMap((o: WasmOwn) => o.arrows, owns),
      arrs: _Array_flatMap((o: WasmOwn) => o.arrs, owns),
      insts: _Array_flatMap((o: WasmOwn) => o.insts, owns),
      bareGen: _Option_isSome(_Array_find((o: WasmOwn) => o.bareGen, owns)),
    };
  })(
    (() => {
      let i: number = 0;
      let st: WasmIntern = st0;
      let roots: Map<number, number> = _Map_fromEntries([] as [number, number][]);
      while (true) {
        {
          const $loopMatch = _Array_get(i, types);
          if ($loopMatch._tag === "None") {
            return _tuple(roots, st);
          }
          if ($loopMatch._tag === "Some") {
            const { value: t } = $loopMatch;
            {
              const r: WasmInterned = internTy(t, gens, bases, st);
              const $recur0: number = i + 1;
              const $recur1: WasmIntern = r.st;
              const $recur2: Map<number, number> = _Map_set(i, r.id, roots);
              i = $recur0;
              st = $recur1;
              roots = $recur2;
              continue;
            }
          }
          throw new Error("non-exhaustive match");
        }
      }
    })(),
  );
};
export const scanAll: _Curry<
  [types: Ty[], gens: Map<string, WasmGeneric>, bases: Map<string, number>],
  {
    keyAt: (a: Ty) => Option<string>;
    keys: Option<string>[];
    recs: [string, [string, Ty][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
    insts: WasmVariant[];
    bareGen: boolean;
  }
> = _curry(3, scanAll$);
const scanTy$ = (
  ty: Ty,
  bases: Map<string, number>,
): {
  key: Option<string>;
  recs: [string, [string, Ty][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
} => {
  const s: {
    keyAt: (a: Ty) => Option<string>;
    keys: Option<string>[];
    recs: [string, [string, Ty][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
    insts: WasmVariant[];
    bareGen: boolean;
  } = scanAll$([ty], _Map_fromEntries([] as [string, WasmGeneric][]), bases);
  return {
    key: _Option_flatMap((k: Option<string>) => k, _Array_head(s.keys)),
    recs: s.recs,
    arrows: s.arrows,
    arrs: s.arrs,
  };
};
export const scanTy: _Curry<
  [ty: Ty, bases: Map<string, number>],
  {
    key: Option<string>;
    recs: [string, [string, Ty][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
  }
> = _curry(2, scanTy$);
const sigOf$ = (ty: Ty, arity: number, bases: Map<string, number>): Option<WasmSig> =>
  arity === 0
    ? _Option_map(
        (result: WasmRep) => ({ params: [] as WasmRep[], result: result }),
        repOf$(ty, bases),
      )
    : ((_v) =>
        _v._tag === "TyFn"
          ? (({ from, to }) =>
              _Option_flatMap(
                (r: WasmRep) =>
                  _Option_map(
                    (s: WasmSig) => ({ ...s, params: concat([r], s.params) }),
                    sigOf$(to, arity - 1, bases),
                  ),
                repOf$(from, bases),
              ))(_v)
          : (None as Option<WasmSig>))(ty);
export const sigOf: _Curry<
  [ty: Ty, arity: number, bases: Map<string, number>],
  Option<WasmSig>
> = _curry(3, sigOf$);
const repIn: <A>(
  ty: Ty,
  tys: { repSeen: (a: Ty) => Option<WasmRep>; bases: Map<string, number> } & A,
) => Option<WasmRep> = _curry(
  2,
  <A>(ty: Ty, tys: { repSeen: (a: Ty) => Option<WasmRep>; bases: Map<string, number> } & A) =>
    _Option_match(
      tys.repSeen(ty),
      () => repOf$(ty, tys.bases),
      (rep) => Some(rep) as Option<WasmRep>,
    ),
);
const arrowsOf: <A>(
  ty: Ty,
  n: number,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
) => Option<WasmArrow[]> = _curry(
  3,
  <A>(
    ty: Ty,
    n: number,
    tys: {
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & A,
  ) => {
    let i: number = 0;
    let rep: Option<WasmRep> = repIn(ty, tys);
    let acc: WasmArrow[] = [] as WasmArrow[];
    while (true) {
      if (i === n) {
        return Some(acc) as Option<WasmArrow[]>;
      } else {
        {
          const $loopMatch = _Option_flatMap((r: WasmRep) => recOfArrowIn(tys.arrows, r), rep);
          if ($loopMatch._tag === "Some") {
            const { value: a } = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1: Option<WasmRep> = Some(a.result) as Option<WasmRep>;
            const $recur2: WasmArrow[] = _Array_append(a, acc);
            i = $recur0;
            rep = $recur1;
            acc = $recur2;
            continue;
          }
          if ($loopMatch._tag === "None") {
            return None as Option<WasmArrow[]>;
          }
          throw new Error("non-exhaustive match");
        }
      }
    }
  },
);
export const sigIn: <A>(
  ty: Ty,
  arity: number,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
) => Option<WasmSig> = _curry(
  3,
  <A>(
    ty: Ty,
    arity: number,
    tys: {
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & A,
  ) => {
    const arrows: WasmArrow[] = _Option_unwrapOr(
      [] as WasmArrow[],
      _Option_flatMap((_: Ty[]) => arrowsOf(ty, arity, tys), paramTys(ty, arity)),
    );
    return _Option_match(
      _Array_get(arity - 1, arrows),
      () => sigOf$(ty, arity, tys.bases),
      (last) =>
        Some({
          params: map((a: WasmArrow) => a.param, arrows),
          result: last.result,
        }) as Option<WasmSig>,
    );
  },
);
const indexed: <A>(xs: A[]) => [number, A][] = <A>(xs: A[]) =>
  _Array_flatMap(
    (i: number) => _Option_mapOr([] as [number, A][], (x: A) => [_tuple(i, x)], _Array_get(i, xs)),
    _Array_range(0, length(xs)),
  );
const paramTys = (ty: Ty, n: number): Option<Ty[]> =>
  n === 0
    ? (Some([] as Ty[]) as Option<Ty[]>)
    : ((_v) =>
        _v._tag === "TyFn"
          ? (({ from: a, to: b }) =>
              _Option_map((ps: Ty[]) => concat([a], ps), paramTys(b, n - 1)))(_v)
          : (None as Option<Ty[]>))(ty);
const payloadOf = (c: Ctor, inst: Option<Ty>, env: Map<string, Scheme>): Option<Ty[]> => {
  const n: number = length(c.fields);
  return _Option_flatMap(
    (sc: Scheme) =>
      _Option_flatMap(
        (ps: Ty[]) =>
          _Option_match(
            inst,
            () => Some(ps) as Option<Ty[]>,
            (t) =>
              _Option_map(
                (sub: Subst) => map((p: Ty) => applyTy(sub, p), ps),
                _Option_flatMap((r: Ty) => matchTy(r, t, noSubst), dropParams(sc.ty, n)),
              ),
          ),
        paramTys(sc.ty, n),
      ),
    _Map_get(c.name, env),
  );
};
const ctorOf = (
  c: Ctor,
  tag: number,
  base: number,
  siblings: number,
  payload: Option<Ty[]>,
  bases: Map<string, number>,
): Result<WasmCtor, PErr[]> => {
  const reps: WasmRep[] = _Option_mapOr(
    [] as WasmRep[],
    (ts: Ty[]) =>
      _Array_flatMap(
        (t: Ty) => _Option_mapOr([] as WasmRep[], (r: WasmRep) => [r], repOf$(t, bases)),
        ts,
      ),
    payload,
  );
  return length(reps) === length(c.fields)
    ? (Ok({
        tag: tag,
        idx: base + 1 + tag,
        base: base,
        siblings: siblings,
        fields: reps,
        tagKey: c.tagKey,
        tagLit: c.tagLit,
        keys: keysOf(c.fields),
      }) as Result<WasmCtor, PErr[]>)
    : (unsupported(
        `payload of '${c.name}' (only number, bool, string, closed records and variants of these)`,
        c.span,
      ) as Result<WasmCtor, PErr[]>);
};
const recType = (k: string, r: WasmRec, muts: Set<string>): number[] =>
  concat(
    [95],
    vec(
      map(
        (jf: [number, WasmRep]) =>
          (([j, f]: [number, WasmRep]) => {
            const l: string = _Option_unwrapOr("", _Array_get(j, r.labels));
            return concat(valType(f), [
              _Set_has(`${k}.${l}`, muts) || (isColl(r) && j === 0) ? 1 : 0,
            ]);
          })(jf),
        indexed(r.fields),
      ),
    ),
  );
const codeType: (a: WasmArrow) => number[] = (a: WasmArrow) =>
  concat(
    concat(concat([96], vec([valType(RRef(a.clo)), valType(a.param)])), [1]),
    valType(a.result),
  );
const cloType: (a: WasmArrow) => number[] = (a: WasmArrow) =>
  concat(concat([80, 0, 95, 1], valType(RRef(a.code))), [0]);
const arrType: (a: WasmArr) => number[] = (a: WasmArr) =>
  concat(
    concat(
      [94],
      ((_v) =>
        _v._tag === "RRef"
          ? (({ base: b }) => concat([99], sleb(b)))(_v)
          : ((r) => valType(r))(_v))(a.elem),
    ),
    [1],
  );
const baseType: number[] = [80, 0, 95, 1, 127, 0];
const ctorType: (c: WasmCtor) => number[] = (c: WasmCtor) =>
  concat(
    concat(concat([79, 1], uleb(c.base)), [95]),
    vec(
      concat(
        [[127, 0]],
        map((r: WasmRep) => concat(valType(r), [0]), c.fields),
      ),
    ),
  );

const maxVariantInsts: number = 1024;
const maxTyNodes: number = 4096;
const tyBudget = (ty: Ty, budget: number): number => {
  while (true) {
    if (budget < 1) {
      return budget;
    } else {
      {
        const $loopMatch = ty;
        if ($loopMatch._tag === "TyCon") {
          const { args: xs } = $loopMatch;
          return reduce(
            _curry(2, (b: number, x: Ty) => tyBudget(x, b)),
            budget - 1,
            xs,
          );
        }
        if ($loopMatch._tag === "TyFn") {
          const { from: a, to: b } = $loopMatch;
          const $recur0 = b;
          const $recur1 = tyBudget(a, budget - 1);
          ty = $recur0;
          budget = $recur1;
          continue;
        }
        if ($loopMatch._tag === "TyRecord") {
          const { row } = $loopMatch;
          return rowBudget(row, budget - 1);
        }
        return budget - 1;
      }
    }
  }
};
const rowBudget = (row: Row, budget: number): number => {
  while (true) {
    if (budget < 1) {
      return budget;
    } else {
      {
        const $loopMatch = row;
        if ($loopMatch._tag === "RowExtend") {
          const { fieldType: ft, optional: fo, rest } = $loopMatch;
          {
            const ty: Ty = optTy(ft, fo);
            const $recur0 = rest;
            const $recur1 = tyBudget(ty, budget);
            row = $recur0;
            budget = $recur1;
            continue;
          }
        }
        return budget;
      }
    }
  }
};
const conKey = (name: string, ks: Option<string>[], bases: Map<string, number>): Option<string> =>
  ((_v) =>
    _v.length === 0 &&
    (_Array_contains(name, ["number", "bool", "string", "unit"]) || _Map_has(name, bases))
      ? (Some(name) as Option<string>)
      : name === "tuple"
        ? recKey(
            map(
              (ik: [number, Option<string>]) =>
                (([i, k]: [number, Option<string>]) => _tuple(show(i), k))(ik),
              indexed(ks),
            ),
          )
        : _v.length === 1 && (([k]) => name === "Array")(_v)
          ? (([k]) => _Option_map((k: string) => `[${k}]`, k))(_v)
          : _v.length === 0
            ? (None as Option<string>)
            : _Option_flatMap(
                (k: string) =>
                  _Map_has(k, bases) || _Map_has(name, bases)
                    ? (Some(k) as Option<string>)
                    : (None as Option<string>),
                _Option_map((ks: string[]) => `${name}<${_Str_join(",", ks)}>`, allSome(ks)),
              ))(ks);
const instsWalk$ = (
  ty: Ty,
  need: boolean,
  gens: Map<string, WasmGeneric>,
  keys: Map<string, number>,
): [Option<string>, WasmVariant[]] => {
  const $match = widenLits(ty);
  switch ($match._tag) {
    case "TyCon": {
      const { name, args: xs } = $match;
      const g = _Map_get(name, gens);
      const keep: boolean = need || _Option_isSome(g);
      const ws: [Option<string>, WasmVariant[]][] = map(
        (a: Ty) => instsWalk$(a, keep, gens, keys),
        xs,
      );
      const key: Option<string> = keep
        ? conKey(
            name,
            map(
              (w: [Option<string>, WasmVariant[]]) =>
                (([k, ,]: [Option<string>, WasmVariant[]]) => k)(w),
              ws,
            ),
            keys,
          )
        : (None as Option<string>);
      const own: WasmVariant[] = _Option_mapOr(
        [] as WasmVariant[],
        (g: WasmGeneric) =>
          _Option_mapOr(
            [] as WasmVariant[],
            (k: string) => [
              {
                key: k,
                ctors: g.ctors,
                inst: Some(Schemes.widenLits(ty)) as Option<Ty>,
                env: g.env,
              },
            ],
            key,
          ),
        g,
      );
      return _tuple(
        key,
        concat(
          own,
          _Array_flatMap(
            (w: [Option<string>, WasmVariant[]]) =>
              (([, vs]: [Option<string>, WasmVariant[]]) => vs)(w),
            ws,
          ),
        ),
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return (([ka, va]: [Option<string>, WasmVariant[]]) =>
        (([kb, vb]: [Option<string>, WasmVariant[]]) => {
          const key: Option<string> = ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: x }, { value: y }]) => Some(`(${x}->${y})`) as Option<string>)(
                  _v as [
                    Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
                    Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
                  ],
                )
              : (None as Option<string>))(_tuple(ka, kb));
          return _tuple(key, concat(va, vb));
        })(instsWalk$(b, need, gens, keys)))(instsWalk$(a, need, gens, keys));
    }
    case "TyRecord": {
      const { row } = $match;
      const fs: [string, Ty, boolean][] = rowAll(row);
      const ws: [Option<string>, WasmVariant[]][] = map(
        (f: [string, Ty, boolean]) =>
          (([, t, ,]: [string, Ty, boolean]) => instsWalk$(t, need, gens, keys))(f),
        fs,
      );
      const key: Option<string> =
        need && rowClosed(row)
          ? recKey(
              map(
                (ifs: [number, [string, Ty, boolean]]) =>
                  (([i, f]: [number, [string, Ty, boolean]]) =>
                    (([l, , o]: [string, Ty, boolean]) =>
                      _tuple(
                        o ? `${l}?` : l,
                        _Option_flatMap(
                          (w: [Option<string>, WasmVariant[]]) =>
                            (([k, ,]: [Option<string>, WasmVariant[]]) => k)(w),
                          _Array_get(i, ws),
                        ),
                      ))(f))(ifs),
                indexed(fs),
              ),
            )
          : (None as Option<string>);
      return _tuple(
        key,
        _Array_flatMap(
          (w: [Option<string>, WasmVariant[]]) =>
            (([, vs]: [Option<string>, WasmVariant[]]) => vs)(w),
          ws,
        ),
      );
    }
    default: {
      return _tuple(None as Option<string>, [] as WasmVariant[]);
    }
  }
};
export const instsWalk: _Curry<
  [ty: Ty, need: boolean, gens: Map<string, WasmGeneric>, keys: Map<string, number>],
  [Option<string>, WasmVariant[]]
> = _curry(4, instsWalk$);
const instsIn = (
  ty: Ty,
  gens: Map<string, WasmGeneric>,
  keys: Map<string, number>,
): WasmVariant[] =>
  (([, vs]: [Option<string>, WasmVariant[]]) => vs)(instsWalk$(ty, false, gens, keys));
const ctorKey = (v: WasmVariant, c: Ctor): string =>
  _Option_match(
    v.inst,
    () => c.name,
    () => `${c.name}@${v.key}`,
  );
const payloadsOf: (v: WasmVariant) => Ty[] = (v: WasmVariant) =>
  _Array_flatMap((c: Ctor) => _Option_unwrapOr([] as Ty[], payloadOf(c, v.inst, v.env)), v.ctors);
const nestsItself = (name: string, g: WasmGeneric): boolean =>
  _Option_isSome(
    _Array_find(
      (c: Ctor) =>
        _Option_exists(
          (sc: Scheme) => {
            const n: number = length(c.fields);
            return ((_v) =>
              _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[1].value._tag === "TyCon"
                ? (([
                    { value: ps },
                    {
                      value: { args },
                    },
                  ]) => _Option_isSome(_Array_find((p: Ty) => mentionsAt(name, args, p), ps)))(
                    _v as [
                      Extract<[Option<Ty[]>, Option<Ty>][0], { _tag: "Some" }>,
                      Extract<[Option<Ty[]>, Option<Ty>][1], { _tag: "Some" }> & {
                        value: Extract<
                          Extract<[Option<Ty[]>, Option<Ty>][1], { _tag: "Some" }>["value"],
                          { _tag: "TyCon" }
                        >;
                      },
                    ],
                  )
                : false)(_tuple(paramTys(sc.ty, n), dropParams(sc.ty, n)));
          },
          _Map_get(c.name, g.env),
        ),
      g.ctors,
    ),
  );
const mentionsAt = (name: string, args: Ty[], t: Ty): boolean => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args: xs } = $match;
      return (
        (n === name && !eq(xs, args)) ||
        _Option_isSome(_Array_find((x: Ty) => mentionsAt(name, args, x), xs))
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return mentionsAt(name, args, a) || mentionsAt(name, args, b);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowMentionsAt(name, args, row);
    }
    default: {
      return false;
    }
  }
};
const rowMentionsAt = (name: string, args: Ty[], row: Row): boolean => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, optional: fo, rest } = $match;
      const t: Ty = optTy(ft, fo);
      return mentionsAt(name, args, t) || rowMentionsAt(name, args, rest);
    }
    default: {
      return false;
    }
  }
};
/**
 * The module's variants (ADR 0166), closed records (ADR 0167) and the array
 * types a node's type mentions (ADR 0169), after the arrows'. Each variant
 * has a base struct that holds the tag and one final subtype per
 * constructor that adds the payload. A generic variant, the module's or the
 * builtin `Option` and `Result`, gets one such variant per instance that the
 * types in `types` and the payloads mention (`Option<number>`). Each closed
 * record that a node's inferred type in `types` mentions gets one struct
 * type, after the variants'. All of them form one rec group (ADR 0162 item
 * 3), so they may refer to each other in any order. Aliases emit nothing,
 * since inference expands them. Returns constructors by name (an instance's
 * as `Some@Option<number>`), records by key, struct type indices by variant
 * key or record key and the reverse, the encoded struct types in index
 * order, the diagnostics, and whether the instances passed a cap.
 */
export const collectTypes: <A>(
  stmts: Stmt[],
  libStmts: Stmt[],
  env: Map<string, Scheme>,
  builtinEnv: Map<string, Scheme>,
  types: Ty[],
  dicts: A,
) => {
  ctors: Map<string, WasmCtor>;
  byBase: Map<number, WasmCtor[]>;
  recs: Map<string, WasmRec>;
  arrows: Map<number, WasmArrow>;
  arrs: Map<number, WasmArr>;
  bases: Map<string, number>;
  repSeen: (a: Ty) => Option<WasmRep>;
  names: Map<number, string>;
  types: number[][];
  errs: PErr[];
  capped: boolean;
  payloads: Ty[];
  roots: number[];
  dicts: A;
} = _curry(
  6,
  <A>(
    stmts: Stmt[],
    libStmts: Stmt[],
    env: Map<string, Scheme>,
    builtinEnv: Map<string, Scheme>,
    types: Ty[],
    dicts: A,
  ) => {
    const plain: WasmVariant[] = _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SType" &&
          _v.params.length === 0 &&
          _v.alias._tag === "None" &&
          _v.aliasType._tag === "None"
            ? (({ name, ctors }) => [
                { key: name, ctors: ctors, inst: None as Option<Ty>, env: env },
              ])(
                _v as Extract<Stmt, { _tag: "SType" }> & {
                  alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                  aliasType: Extract<
                    Extract<Stmt, { _tag: "SType" }>["aliasType"],
                    { _tag: "None" }
                  >;
                },
              )
            : ([] as WasmVariant[]))(s),
      stmts,
    );
    const gens: Map<string, WasmGeneric> = _Map_fromEntries(
      concat(
        concat(
          _Array_flatMap(
            (s: Stmt) =>
              ((_v) =>
                _v._tag === "SType" &&
                _v.params.length >= 1 &&
                _v.alias._tag === "None" &&
                _v.aliasType._tag === "None"
                  ? (({ name, ctors, span: sp }) => [
                      _tuple(name, { ctors: ctors, span: sp, env: env }),
                    ])(
                      _v as Extract<Stmt, { _tag: "SType" }> & {
                        alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                        aliasType: Extract<
                          Extract<Stmt, { _tag: "SType" }>["aliasType"],
                          { _tag: "None" }
                        >;
                      },
                    )
                  : ([] as [string, WasmGeneric][]))(s),
            stmts,
          ),
          map(
            (d: { name: string; ctors: Ctor[]; params: string[] }) =>
              _tuple(d.name, { ctors: d.ctors, span: { start: 0, end: 0 }, env: builtinEnv }),
            builtinDeclsFor(stmts),
          ),
        ),
        _Array_flatMap(
          (s: Stmt) =>
            ((_v) =>
              _v._tag === "SType" &&
              _v.params.length >= 1 &&
              _v.alias._tag === "None" &&
              _v.aliasType._tag === "None"
                ? (({ name, ctors, span: sp }) => [
                    _tuple(name, { ctors: ctors, span: sp, env: builtinEnv }),
                  ])(
                    _v as Extract<Stmt, { _tag: "SType" }> & {
                      alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                      aliasType: Extract<
                        Extract<Stmt, { _tag: "SType" }>["aliasType"],
                        { _tag: "None" }
                      >;
                    },
                  )
                : ([] as [string, WasmGeneric][]))(s),
          libStmts,
        ),
      ),
    );
    const nests: Set<string> = _Set_fromArray(
      filter(
        (n: string) => _Option_exists((g: WasmGeneric) => nestsItself(n, g), _Map_get(n, gens)),
        _Map_keys(gens),
      ),
    );
    const isNest: (a: WasmVariant) => boolean = (v: WasmVariant) =>
      ((_v) =>
        _v._tag === "Some" && _v.value._tag === "TyCon"
          ? (({ value: { name: n } }) => _Set_has(n, nests))(
              _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
              },
            )
          : false)(v.inst);
    const keySet: (a: string[]) => Map<string, number> = (ks) =>
      _Map_fromEntries(map((k) => _tuple(k, -1), ks));
    const keys0: Map<string, number> = keySet(
      concat(
        map((v: WasmVariant) => v.key, plain),
        _Map_keys(gens),
      ),
    );
    const first: {
      keyAt: (a: Ty) => Option<string>;
      keys: Option<string>[];
      recs: [string, [string, Ty][]][];
      arrows: WasmFnShape[];
      arrs: [string, Ty][];
      insts: WasmVariant[];
      bareGen: boolean;
    } = scanAll$(types, gens, keys0);
    const bare: boolean = first.bareGen;
    const firstInsts: WasmVariant[] = concat(
      bare ? _Array_flatMap((t: Ty) => instsIn(t, gens, keys0), types) : first.insts,
      _Array_flatMap((t: Ty) => instsIn(t, gens, keys0), _Array_flatMap(payloadsOf, plain)),
    );
    return (([found, grew]: [WasmVariant[], boolean]) => {
      const nested: Option<string> = _Option_flatMap(
        (t: Ty) => {
          const $match = t;
          switch ($match._tag) {
            case "TyCon": {
              const { name: n } = $match;
              return Some(n) as Option<string>;
            }
            default: {
              return None as Option<string>;
            }
          }
        },
        _Option_flatMap((v: WasmVariant) => v.inst, _Array_find(isNest, found)),
      );
      const lastName: Option<string> = _Option_flatMap(
        (t: Ty) => {
          const $match = t;
          switch ($match._tag) {
            case "TyCon": {
              const { name: n } = $match;
              return Some(n) as Option<string>;
            }
            default: {
              return None as Option<string>;
            }
          }
        },
        _Option_flatMap((v: WasmVariant) => v.inst, _Array_get(length(found) - 1, found)),
      );
      const errs: PErr[] =
        grew || _Option_isSome(nested) || length(found) > maxVariantInsts
          ? unsupportedAt(
              _Option_match(
                nested,
                () =>
                  grew
                    ? `instance of a generic variant with more than ${show(maxTyNodes)} type nodes`
                    : `more than ${show(maxVariantInsts)} instances of generic variants`,
                (n) =>
                  `generic variant '${n}' that holds itself at other type arguments (it has no last instance)`,
              ),
              _Option_mapOr(
                { start: 0, end: 0 },
                (g: WasmGeneric) => g.span,
                _Option_flatMap((n: string) => _Map_get(n, gens), _Option_orElse(lastName, nested)),
              ),
            )
          : ([] as PErr[]);
      const variants: WasmVariant[] = concat(
        plain,
        length(errs) > 0 ? ([] as WasmVariant[]) : found,
      );
      return (([ventries, count]: [[string, number][], number]) => {
        const vbases: Map<string, number> = _Map_fromEntries(ventries);
        const ctorTys: Ty[] = _Array_flatMap((v: WasmVariant) => payloadsOf(v), variants);
        const noGens: Map<string, WasmGeneric> = _Map_fromEntries([]);
        const scans: {
          keyAt: (a: Ty) => Option<string>;
          keys: Option<string>[];
          recs: [string, [string, Ty][]][];
          arrows: WasmFnShape[];
          arrs: [string, Ty][];
          insts: WasmVariant[];
          bareGen: boolean;
        }[] = [
          bare || length(errs) > 0 ? scanAll$(types, noGens, vbases) : first,
          scanAll$(ctorTys, noGens, vbases),
        ];
        const shapes: [string, [string, Ty][]][] = _Array_dedupeBy(
          (kf: [string, [string, Ty][]]) => (([k, ,]: [string, [string, Ty][]]) => k)(kf),
          _Array_flatMap(
            (s: {
              recs: [string, [string, Ty][]][];
              keyAt: (a: Ty) => Option<string>;
              keys: Option<string>[];
              arrows: WasmFnShape[];
              arrs: [string, Ty][];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.recs,
            scans,
          ),
        );
        const fnShapes: WasmFnShape[] = _Array_dedupeBy(
          (a: WasmFnShape) => a.key,
          _Array_flatMap(
            (s: {
              arrows: WasmFnShape[];
              keyAt: (a: Ty) => Option<string>;
              keys: Option<string>[];
              recs: [string, [string, Ty][]][];
              arrs: [string, Ty][];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.arrows,
            scans,
          ),
        );
        const arrShapes: [string, Ty][] = _Array_dedupeBy(
          (kt: [string, Ty]) => (([k, ,]: [string, Ty]) => k)(kt),
          _Array_flatMap(
            (s: {
              arrs: [string, Ty][];
              keyAt: (a: Ty) => Option<string>;
              keys: Option<string>[];
              recs: [string, [string, Ty][]][];
              arrows: WasmFnShape[];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.arrs,
            scans,
          ),
        );
        const fnBase: number = count + length(shapes);
        const arrBase: number = fnBase + 2 * length(fnShapes);
        const bases: Map<string, number> = _Map_fromEntries(
          concat(
            concat(
              concat(
                ventries,
                map(
                  (ik: [number, [string, [string, Ty][]]]) =>
                    (([i, kf]: [number, [string, [string, Ty][]]]) =>
                      (([k, ,]: [string, [string, Ty][]]) => _tuple(k, count + i))(kf))(ik),
                  indexed(shapes),
                ),
              ),
              map(
                (ia: [number, WasmFnShape]) =>
                  (([i, a]: [number, WasmFnShape]) => _tuple(a.key, fnBase + 2 * i + 1))(ia),
                indexed(fnShapes),
              ),
            ),
            map(
              (ik: [number, [string, Ty]]) =>
                (([i, kt]: [number, [string, Ty]]) =>
                  (([k, ,]: [string, Ty]) => _tuple(k, arrBase + i))(kt))(ik),
              indexed(arrShapes),
            ),
          ),
        );
        const roots: number[] = _Array_flatMap(
          (key: Option<string>) =>
            ((_v) =>
              _v._tag === "Some" && _v.value._tag === "RRef"
                ? (({ value: { base: i } }) => [i])(
                    _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<WasmRep>, { _tag: "Some" }>["value"],
                        { _tag: "RRef" }
                      >;
                    },
                  )
                : ([] as number[]))(_Option_flatMap((k: string) => repOfKey$(k, bases), key)),
          _Option_mapOr(
            [] as Option<string>[],
            (s: {
              keys: Option<string>[];
              keyAt: (a: Ty) => Option<string>;
              recs: [string, [string, Ty][]][];
              arrows: WasmFnShape[];
              arrs: [string, Ty][];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.keys,
            _Array_head(scans),
          ),
        );
        const arrList: WasmArr[] = map(
          (ik: [number, [string, Ty]]) =>
            (([i, kt]: [number, [string, Ty]]) =>
              (([, t]: [string, Ty]) => ({
                idx: arrBase + i,
                elem: _Option_unwrapOr(RNever as WasmRep, repOf$(t, bases)),
              }))(kt))(ik),
          indexed(arrShapes),
        );
        const arrowList: WasmArrow[] = map(
          (ia: [number, WasmFnShape]) =>
            (([i, a]: [number, WasmFnShape]) => ({
              clo: fnBase + 2 * i + 1,
              code: fnBase + 2 * i,
              param: _Option_unwrapOr(RNever as WasmRep, repOfKey$(a.fromKey, bases)),
              result: _Option_unwrapOr(RNever as WasmRep, repOfKey$(a.toKey, bases)),
            }))(ia),
          indexed(fnShapes),
        );
        const muts: Set<string> = _Set_fromArray(
          _Array_flatMap(
            (st: Stmt) =>
              ((_v) =>
                _v._tag === "SExtern" &&
                (({ name, module: modName }) => _Str_startsWith("mochi:set:", modName))(_v)
                  ? (({ name, module: modName }) =>
                      _Option_mapOr(
                        [] as string[],
                        (k: string) => [`${k}.${_Str_slice(10, _Str_length(modName), modName)}`],
                        _Option_flatMap(
                          (t: Ty) => tyKey$(t, bases),
                          _Option_flatMap(
                            _Array_head,
                            _Option_flatMap(
                              (sc: Scheme) => paramTys(sc.ty, 1),
                              _Map_get(name, env),
                            ),
                          ),
                        ),
                      ))(_v)
                  : ([] as string[]))(st),
            stmts,
          ),
        );
        const recList: [string, WasmRec][] = map(
          (ik: [number, [string, [string, Ty][]]]) =>
            (([i, kf]: [number, [string, [string, Ty][]]]) =>
              (([k, fs]: [string, [string, Ty][]]) => {
                const labels: string[] = _Array_sort(
                  map((lt: [string, Ty]) => (([l, ,]: [string, Ty]) => l)(lt), fs),
                );
                return _tuple(k, {
                  idx: count + i,
                  ord: false,
                  labels: labels,
                  fields: _Array_flatMap(
                    (l: string) =>
                      _Option_mapOr(
                        [] as WasmRep[],
                        (r: WasmRep) => [r],
                        _Option_flatMap(
                          (lt: [string, Ty]) => (([, t]: [string, Ty]) => repOf$(t, bases))(lt),
                          _Array_find(
                            (lt: [string, Ty]) => (([m, ,]: [string, Ty]) => m === l)(lt),
                            fs,
                          ),
                        ),
                      ),
                    labels,
                  ),
                });
              })(kf))(ik),
          indexed(shapes),
        );
        const made: [string, Result<WasmCtor, PErr[]>][] = _Array_flatMap((v: WasmVariant) => {
          const base: number = _Option_unwrapOr(0, _Map_get(v.key, bases));
          return map(
            (tc: [number, Ctor]) =>
              (([tag, c]: [number, Ctor]) =>
                _tuple(
                  ctorKey(v, c),
                  ctorOf(c, tag, base, length(v.ctors), payloadOf(c, v.inst, v.env), bases),
                ))(tc),
            indexed(v.ctors),
          );
        }, variants);
        const ctors: Map<string, WasmCtor> = _Map_fromEntries(
          _Array_flatMap(
            (nc: [string, Result<WasmCtor, PErr[]>]) =>
              (([name, r]: [string, Result<WasmCtor, PErr[]>]) =>
                _Result_match(
                  r,
                  () => [] as [string, WasmCtor][],
                  (c) => [_tuple(name, c)],
                ))(nc),
            made,
          ),
        );
        return {
          ctors: ctors,
          byBase: _Map_fromEntries(
            _Array_flatMap((v: WasmVariant) => {
              const cs: WasmCtor[] = _Array_flatMap(
                (c: Ctor) =>
                  _Option_mapOr(
                    [] as WasmCtor[],
                    (x: WasmCtor) => [x],
                    _Map_get(ctorKey(v, c), ctors),
                  ),
                v.ctors,
              );
              return ((_v) =>
                _v[0]._tag === "Some" && _v[1]._tag === "Some"
                  ? (([{ value: b }]) => [_tuple(b, cs)])(
                      _v as [
                        Extract<[Option<number>, Option<WasmCtor>][0], { _tag: "Some" }>,
                        Extract<[Option<number>, Option<WasmCtor>][1], { _tag: "Some" }>,
                      ],
                    )
                  : ([] as [number, WasmCtor[]][]))(
                _tuple(_Map_get(v.key, bases), _Array_head(cs)),
              );
            }, variants),
          ),
          recs: _Map_fromEntries(recList),
          arrows: _Map_fromEntries(map((a: WasmArrow) => _tuple(a.clo, a), arrowList)),
          arrs: _Map_fromEntries(map((a: WasmArr) => _tuple(a.idx, a), arrList)),
          bases: bases,
          repSeen: (ty: Ty) =>
            _Option_flatMap(
              (k: string) => repOfKey$(k, bases),
              _Option_flatMap(
                (s: {
                  keyAt: (a: Ty) => Option<string>;
                  keys: Option<string>[];
                  recs: [string, [string, Ty][]][];
                  arrows: WasmFnShape[];
                  arrs: [string, Ty][];
                  insts: WasmVariant[];
                  bareGen: boolean;
                }) => s.keyAt(ty),
                _Array_head(scans),
              ),
            ),
          names: _Map_fromEntries(
            _Array_flatMap(
              (k: string) =>
                _Option_mapOr(
                  [] as [number, string][],
                  (i: number) => [_tuple(i, k)],
                  _Map_get(k, bases),
                ),
              _Map_keys(bases),
            ),
          ),
          types: concat(
            concat(
              concat(
                _Array_flatMap(
                  (v: WasmVariant) =>
                    concat(
                      [baseType],
                      _Array_flatMap(
                        (c: Ctor) =>
                          _Option_mapOr(
                            [] as number[][],
                            (x: WasmCtor) => [ctorType(x)],
                            _Map_get(ctorKey(v, c), ctors),
                          ),
                        v.ctors,
                      ),
                    ),
                  variants,
                ),
                map(
                  (kr: [string, WasmRec]) =>
                    (([k, r]: [string, WasmRec]) => recType(k, r, muts))(kr),
                  recList,
                ),
              ),
              _Array_flatMap((a: WasmArrow) => [codeType(a), cloType(a)], arrowList),
            ),
            map(arrType, arrList),
          ),
          errs: concat(
            errs,
            _Array_flatMap(
              (nc: [string, Result<WasmCtor, PErr[]>]) =>
                (([, r]: [string, Result<WasmCtor, PErr[]>]) => errsOf(r))(nc),
              made,
            ),
          ),
          capped: length(errs) > 0,
          payloads: ctorTys,
          roots: roots,
          dicts: dicts,
        };
      })(
        (() => {
          let i: number = 0;
          let next: number = 0;
          let acc: [string, number][] = [] as [string, number][];
          while (true) {
            {
              const $loopMatch = _Array_get(i, variants);
              if ($loopMatch._tag === "Some") {
                const { value: v } = $loopMatch;
                const $recur0: number = i + 1;
                const $recur1: number = next + 1 + length(v.ctors);
                const $recur2: [string, number][] = _Array_prepend(_tuple(v.key, next), acc);
                i = $recur0;
                next = $recur1;
                acc = $recur2;
                continue;
              }
              if ($loopMatch._tag === "None") {
                return _tuple(_Array_reverse(acc), next);
              }
              throw new Error("non-exhaustive match");
            }
          }
        })(),
      );
    })(
      (() => {
        let $insts: WasmVariant[] = firstInsts;
        let $keys: Map<string, number> = keys0;
        let $acc: WasmVariant[] = [] as WasmVariant[];
        while (true) {
          const insts = $insts,
            keys = $keys,
            acc = $acc;
          {
            const fresh: WasmVariant[] = _Array_dedupeBy(
              (v: WasmVariant) => v.key,
              filter((v: WasmVariant) => !_Map_has(v.key, keys), insts),
            );
            if (length(fresh) === 0 || length(acc) > maxVariantInsts) {
              return _tuple(acc, false);
            } else {
              if (_Option_isSome(_Array_find(isNest, fresh))) {
                return _tuple(concat(acc, fresh), false);
              } else {
                {
                  const next: Ty[] = _Array_flatMap(payloadsOf, fresh);
                  if (_Option_isSome(_Array_find((t: Ty) => tyBudget(t, maxTyNodes) < 1, next))) {
                    return _tuple(concat(acc, fresh), true);
                  } else {
                    {
                      const keys2: Map<string, number> = keySet(
                        concat(
                          _Map_keys(keys),
                          map((v: WasmVariant) => v.key, fresh),
                        ),
                      );
                      const $recur0: WasmVariant[] = _Array_flatMap(
                        (t: Ty) => instsIn(t, gens, keys2),
                        next,
                      );
                      const $recur1: Map<string, number> = keys2;
                      const $recur2: WasmVariant[] = concat(acc, fresh);
                      $insts = $recur0;
                      $keys = $recur1;
                      $acc = $recur2;
                      continue;
                    }
                  }
                }
              }
            }
          }
        }
      })(),
    );
  },
);
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return Some(name) as Option<string>;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<string>;
    }
  }
};
const stmtKind: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      return "top-level value";
    }
    case "SType": {
      return "type declaration";
    }
    case "SExtern": {
      return "extern";
    }
    case "SImport": {
      return "import";
    }
    case "SImportNs": {
      return "import";
    }
    case "SExpr": {
      return "top-level expression";
    }
    case "SError": {
      return "syntax error";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const exprKind: (e: Expr) => string = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EUnit": {
      return "unit";
    }
    case "ELambda": {
      return "lambda with a parameter pattern";
    }
    case "ETuple": {
      return "tuple";
    }
    case "EMap": {
      return "map literal (only of a Map or Dict type)";
    }
    case "ESet": {
      return "set literal";
    }
    default: {
      return "expression";
    }
  }
};
const fnOf: <A, B, C>(
  name: string,
  params: LamParam[],
  body: A,
  exported: boolean,
  index: B,
  env: Map<string, Scheme>,
  sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & C>,
  tys: Map<string, Ty>,
  convertible: Set<string>,
  sp: SpanAt,
) => Result<
  {
    name: string;
    index: B;
    sig: { result: WasmRep; params: WasmRep[] } & C;
    params: string[];
    body: A;
    exported: boolean;
    tys: Map<string, Ty>;
  },
  PErr[]
> = _curry(
  10,
  <A, B, C>(
    name: string,
    params: LamParam[],
    body: A,
    exported: boolean,
    index: B,
    env: Map<string, Scheme>,
    sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & C>,
    tys: Map<string, Ty>,
    convertible: Set<string>,
    sp: SpanAt,
  ) => {
    const names: string[] = _Array_flatMap(
      (p: LamParam) => _Option_mapOr([] as string[], (n: string) => [n], paramName(p)),
      params,
    );
    return length(params) === 0
      ? (unsupported(`nullary function '${name}'`, sp) as Result<
          {
            name: string;
            index: B;
            sig: { result: WasmRep; params: WasmRep[] } & C;
            params: string[];
            body: A;
            exported: boolean;
            tys: Map<string, Ty>;
          },
          PErr[]
        >)
      : length(names) !== length(params)
        ? (unsupported(`parameter pattern in '${name}'`, sp) as Result<
            {
              name: string;
              index: B;
              sig: { result: WasmRep; params: WasmRep[] } & C;
              params: string[];
              body: A;
              exported: boolean;
              tys: Map<string, Ty>;
            },
            PErr[]
          >)
        : ((_v) =>
            _v._tag === "Some" &&
            (({ value: sig }) =>
              exported &&
              !_Set_has(name, convertible) &&
              length(filter(isRef, concat([sig.result], sig.params))) > 0)(_v)
              ? (({ value: sig }) =>
                  unsupported(
                    `function, Set, Map or optional record field in the signature of exported '${name}' (exports convert number, bool, string, records, variants and arrays)`,
                    sp,
                  ) as Result<
                    {
                      name: string;
                      index: B;
                      sig: { result: WasmRep; params: WasmRep[] } & C;
                      params: string[];
                      body: A;
                      exported: boolean;
                      tys: Map<string, Ty>;
                    },
                    PErr[]
                  >)(_v)
              : _v._tag === "Some"
                ? (({ value: sig }) =>
                    Ok({
                      name: name,
                      index: index,
                      sig: sig,
                      params: names,
                      body: body,
                      exported: exported,
                      tys: tys,
                    }) as Result<
                      {
                        name: string;
                        index: B;
                        sig: { result: WasmRep; params: WasmRep[] } & C;
                        params: string[];
                        body: A;
                        exported: boolean;
                        tys: Map<string, Ty>;
                      },
                      PErr[]
                    >)(_v)
                : _v._tag === "None"
                  ? (unsupported(
                      `type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`,
                      sp,
                    ) as Result<
                      {
                        name: string;
                        index: B;
                        sig: { result: WasmRep; params: WasmRep[] } & C;
                        params: string[];
                        body: A;
                        exported: boolean;
                        tys: Map<string, Ty>;
                      },
                      PErr[]
                    >)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(
            _Option_flatMap((s: Scheme) => sigFor(s.ty, length(names)), _Map_get(name, env)),
          );
  },
);
const globalOf = (
  name: string,
  body: Expr,
  exported: boolean,
  env: Map<string, Scheme>,
  bases: Map<string, number>,
  tys: Map<string, Ty>,
  sp: SpanAt,
): Result<WasmGlobal, PErr[]> =>
  exported
    ? (unsupported(`exported top-level value '${name}' (exports are functions)`, sp) as Result<
        WasmGlobal,
        PErr[]
      >)
    : _Option_match(
        _Option_flatMap((s: Scheme) => repOf$(s.ty, bases), _Map_get(name, env)),
        () =>
          unsupported(
            `type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`,
            sp,
          ) as Result<WasmGlobal, PErr[]>,
        (rep) =>
          Ok({ name: name, index: 0, rep: rep, body: body, tys: tys, sp: sp }) as Result<
            WasmGlobal,
            PErr[]
          >,
      );
const collectFns: <A, B>(
  items: ({ stmt: Stmt; tys: Map<string, Ty> } & A)[],
  env: Map<string, Scheme>,
  sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & B>,
  bases: Map<string, number>,
  first: number,
  exportable: boolean,
  convertible: Set<string>,
) => {
  fns: {
    name: string;
    index: number;
    sig: { result: WasmRep; params: WasmRep[] } & B;
    params: string[];
    body: Expr;
    exported: boolean;
    tys: Map<string, Ty>;
  }[];
  failed: string[];
  errs: PErr[];
  globals: WasmGlobal[];
} = _curry(
  7,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<string, Ty> } & A)[],
    env: Map<string, Scheme>,
    sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & B>,
    bases: Map<string, number>,
    first: number,
    exportable: boolean,
    convertible: Set<string>,
  ) =>
    reduce(
      _curry(
        2,
        (
          acc: {
            fns: {
              name: string;
              index: number;
              sig: { result: WasmRep; params: WasmRep[] } & B;
              params: string[];
              body: Expr;
              exported: boolean;
              tys: Map<string, Ty>;
            }[];
            failed: string[];
            errs: PErr[];
            globals: WasmGlobal[];
          },
          item: { stmt: Stmt; tys: Map<string, Ty> } & A,
        ) =>
          ((_v) =>
            _v._tag === "SLet" && _v.value._tag === "ELambda"
              ? (({ name, value: { params, body }, exported, span: sp }) =>
                  _Result_match(
                    fnOf(
                      name,
                      params,
                      body,
                      exported && exportable,
                      first + length(acc.fns),
                      env,
                      sigFor,
                      item.tys,
                      convertible,
                      sp,
                    ),
                    (es) => ({
                      ...acc,
                      errs: concat(acc.errs, es),
                      failed: concat(acc.failed, [name]),
                    }),
                    (f) => ({ ...acc, fns: concat(acc.fns, [f]) }),
                  ))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "SLet"
                ? (({ name, value, exported, span: sp }) =>
                    _Result_match(
                      globalOf(name, value, exported && exportable, env, bases, item.tys, sp),
                      (es) => ({
                        ...acc,
                        errs: concat(acc.errs, es),
                        failed: concat(acc.failed, [name]),
                      }),
                      (g) => ({ ...acc, globals: concat(acc.globals, [g]) }),
                    ))(_v)
                : _v._tag === "SType"
                  ? acc
                  : _v._tag === "SExtern"
                    ? acc
                    : ((other) => ({
                        ...acc,
                        errs: concat(acc.errs, unsupportedAt(stmtKind(other), Ast.stmtSpan(other))),
                      }))(_v))(item.stmt),
      ),
      {
        fns: [] as {
          name: string;
          index: number;
          sig: { result: WasmRep; params: WasmRep[] } & B;
          params: string[];
          body: Expr;
          exported: boolean;
          tys: Map<string, Ty>;
        }[],
        globals: [] as WasmGlobal[],
        errs: [] as PErr[],
        failed: [] as string[],
      },
      items,
    ),
);
const errsOf: <A, B>(r: Result<A, B[]>) => B[] = <A, B>(r: Result<A, B[]>) =>
  _Result_match(
    r,
    (es) => es,
    () => [] as B[],
  );
const extraOr: <A, B>(r: Result<{ extra: WasmRep[] } & B, A>, fallback: WasmRep[]) => WasmRep[] =
  _curry(2, <A, B>(r: Result<{ extra: WasmRep[] } & B, A>, fallback: WasmRep[]) =>
    _Result_match(
      r,
      () => fallback,
      (g) => g.extra,
    ),
  );
const both: <A, B, C, D>(
  ra: Result<A, B[]>,
  rb: Result<C, B[]>,
  build: (a: A, b: C) => D,
) => Result<D, B[]> = _curry(
  3,
  <A, B, C, D>(ra: Result<A, B[]>, rb: Result<C, B[]>, build: (a: A, b: C) => D) =>
    ((_v) =>
      _v[0]._tag === "Ok" && _v[1]._tag === "Ok"
        ? (([{ value: a }, { value: b }]) => Ok(build(a, b)) as Result<D, B[]>)(
            _v as [
              Extract<[Result<A, B[]>, Result<C, B[]>][0], { _tag: "Ok" }>,
              Extract<[Result<A, B[]>, Result<C, B[]>][1], { _tag: "Ok" }>,
            ],
          )
        : (Err(concat(errsOf(ra), errsOf(rb))) as Result<D, B[]>))(_tuple(ra, rb)),
);
const setAll: (slots: number[]) => number[] = (slots: number[]) =>
  _Array_flatMap((s: number) => concat([33], uleb(s)), _Array_reverse(slots));
const genSeq = (ctx: WasmCtx, es: Expr[], extra0: WasmRep[]): Result<WasmSeq, PErr[]> => {
  const inner: WasmCtx = { ...ctx, tail: false };
  return (([seq, errs]: [WasmSeq, PErr[]]) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(seq) as Result<WasmSeq, PErr[]>)
        : (Err(errs) as Result<WasmSeq, PErr[]>))(errs))(
    reduce(
      _curry(2, (acc: [WasmSeq, PErr[]], e: Expr) =>
        (([s, errs]: [WasmSeq, PErr[]]) =>
          _Result_match(
            gen(inner, e, s.extra),
            (more) => _tuple(s, concat(errs, more)),
            (g) =>
              _tuple(
                { codes: concat(s.codes, [g.code]), reps: concat(s.reps, [g.rep]), extra: g.extra },
                errs,
              ),
          ))(acc),
      ),
      _tuple({ codes: [] as number[][], reps: [] as WasmRep[], extra: extra0 }, [] as PErr[]),
      es,
    ),
  );
};
const binOp = (name: string, rep: WasmRep): Option<[number, WasmRep]> =>
  ((_v) =>
    _v[0] === "add" && _v[1]._tag === "RF64"
      ? (Some(_tuple(160, RF64 as WasmRep)) as Option<[number, WasmRep]>)
      : _v[0] === "sub" && _v[1]._tag === "RF64"
        ? (Some(_tuple(161, RF64 as WasmRep)) as Option<[number, WasmRep]>)
        : _v[0] === "mul" && _v[1]._tag === "RF64"
          ? (Some(_tuple(162, RF64 as WasmRep)) as Option<[number, WasmRep]>)
          : _v[0] === "div" && _v[1]._tag === "RF64"
            ? (Some(_tuple(163, RF64 as WasmRep)) as Option<[number, WasmRep]>)
            : _v[0] === "lt" && _v[1]._tag === "RF64"
              ? (Some(_tuple(99, RI32 as WasmRep)) as Option<[number, WasmRep]>)
              : _v[0] === "gt" && _v[1]._tag === "RF64"
                ? (Some(_tuple(100, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                : _v[0] === "lte" && _v[1]._tag === "RF64"
                  ? (Some(_tuple(101, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                  : _v[0] === "gte" && _v[1]._tag === "RF64"
                    ? (Some(_tuple(102, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                    : _v[0] === "eq" && _v[1]._tag === "RF64"
                      ? (Some(_tuple(97, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                      : _v[0] === "eq" && _v[1]._tag === "RI32"
                        ? (Some(_tuple(70, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                        : _v[0] === "eq" && _v[1]._tag === "RUnit"
                          ? (Some(_tuple(70, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                          : (None as Option<[number, WasmRep]>))(_tuple(name, rep));
const structNew: (idx: number) => number[] = (idx: number) => concat([251, 0], uleb(idx));
const structGet = (idx: number, field: number): number[] =>
  concat(concat([251, 2], uleb(idx)), uleb(field));
const refCast: (idx: number) => number[] = (idx: number) => concat([251, 22], sleb(idx));
const arrNewFixed = (idx: number, n: number): number[] =>
  concat(concat([251, 8], uleb(idx)), uleb(n));
const arrNewDefault: (idx: number) => number[] = (idx: number) => concat([251, 7], uleb(idx));
const arrGet: (a: WasmArr) => number[] = (a: WasmArr) =>
  concat(concat([251, 11], uleb(a.idx)), isRef(a.elem) ? [212] : ([] as number[]));
const arrSet: (idx: number) => number[] = (idx: number) => concat([251, 14], uleb(idx));
const arrLen: number[] = [251, 15];
const arrCopy: (idx: number) => number[] = (idx: number) =>
  concat(concat([251, 17], uleb(idx)), uleb(idx));
const toI32: number[] = [252, 3];
const toF64: number[] = [184];
const get: (slot: number) => number[] = (slot: number) => concat([32], uleb(slot));
const globalGet: (g: WasmGlobal) => number[] = (g: WasmGlobal) =>
  concat(concat([35], uleb(g.index)), isRef(g.rep) ? [212] : ([] as number[]));
const tee: (slot: number) => number[] = (slot: number) => concat([34], uleb(slot));
const set: (slot: number) => number[] = (slot: number) => concat([33], uleb(slot));
const arrOf = (ctx: WasmCtx, rep: WasmRep): Option<WasmArr> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, ctx.arrs);
    }
    default: {
      return None as Option<WasmArr>;
    }
  }
};
const arrAt = (ctx: WasmCtx, sp: SpanAt): Option<WasmArr> =>
  _Option_flatMap(
    (r: WasmRep) =>
      _Option_orElse(
        _Option_flatMap(
          (f: WasmRep) => arrOf(ctx, f),
          _Option_flatMap((c: WasmRec) => _Array_head(c.fields), collOf(ctx, r)),
        ),
        arrOf(ctx, r),
      ),
    _Option_flatMap((t: Ty) => repOf$(t, ctx.bases), _Map_get(spanKey(sp), ctx.tys)),
  );
const collOf = (ctx: WasmCtx, rep: WasmRep): Option<WasmRec> =>
  _Option_flatMap(
    (r: WasmRec) => (isColl(r) ? (Some(r) as Option<WasmRec>) : (None as Option<WasmRec>)),
    recOf(ctx, rep),
  );
const isColl: (r: WasmRec) => boolean = (r: WasmRec) =>
  eq(r.labels, collLabels(setLabel)) || eq(r.labels, collLabels(mapLabel));
const wrapColl = (
  ctx: WasmCtx,
  label: string,
  a: WasmArr,
  code: number[],
  s: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const nameAt: (a: number) => Option<string> = (j: number) =>
    _Option_flatMap(
      (r: WasmRep) => {
        const $match = r;
        switch ($match._tag) {
          case "RRef": {
            const { base: i } = $match;
            return _Map_get(i, ctx.names);
          }
          default: {
            return None as Option<string>;
          }
        }
      },
      _Array_get(j, s.reps),
    );
  return ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
      ? (([{ value: k }, { value: h }, { value: g }]) =>
          _Option_match(
            _Map_get(
              `{${label}:${k},${label}Count:number,${label}Fill:number,${label}Idx:${h},${label}Log:${g}}`,
              ctx.recs,
            ),
            () => unsupported("type of this Set or Map", sp) as Result<WasmGen, PErr[]>,
            (r) =>
              Ok({
                code: concat(code, structNew(r.idx)),
                rep: RRef(r.idx),
                extra: s.extra,
              }) as Result<WasmGen, PErr[]>,
          ))(
          _v as [
            Extract<[Option<string>, Option<string>, Option<string>][0], { _tag: "Some" }>,
            Extract<[Option<string>, Option<string>, Option<string>][1], { _tag: "Some" }>,
            Extract<[Option<string>, Option<string>, Option<string>][2], { _tag: "Some" }>,
          ],
        )
      : (unsupported("type of this Set or Map", sp) as Result<WasmGen, PErr[]>))(
    _tuple(_Map_get(a.idx, ctx.names), nameAt(3), nameAt(4)),
  );
};
const unwrapColl = (
  ctx: WasmCtx,
  reps: WasmRep[],
  code: number[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Option_match(
    _Option_flatMap((r: WasmRep) => collOf(ctx, r), _Array_head(reps)),
    () => unsupported("type of this Set or Map", sp) as Result<WasmGen, PErr[]>,
    (r) =>
      ((_v) =>
        _v._tag === "Some" && _v.value._tag === "RRef"
          ? (({ value: { base: ai } }) =>
              ((slot: number) =>
                ((count: number[]) =>
                  Ok({
                    code: concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              code,
                                              rootCall(collRoots(_Map_values(ctx.fns)), r.idx),
                                            ),
                                            set(slot),
                                          ),
                                          count,
                                        ),
                                        arrNewDefault(ai),
                                      ),
                                      set(slot + 1),
                                    ),
                                    get(slot + 1),
                                  ),
                                  [65, 0],
                                ),
                                get(slot),
                              ),
                              structGet(r.idx, 0),
                            ),
                            [65, 0],
                          ),
                          count,
                        ),
                        arrCopy(ai),
                      ),
                      get(slot + 1),
                    ),
                    rep: RRef(ai),
                    extra: concat(extra, [RRef(r.idx), RRef(ai)]),
                  }) as Result<WasmGen, PErr[]>)(
                  concat(concat(get(slot), structGet(r.idx, 1)), [171]),
                ))(ctx.base + length(extra)))(
              _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<WasmRep>, { _tag: "Some" }>["value"],
                  { _tag: "RRef" }
                >;
              },
            )
          : (unsupported("type of this Set or Map", sp) as Result<WasmGen, PErr[]>))(
        _Array_head(r.fields),
      ),
  );
const unwrapField = (
  ctx: WasmCtx,
  s: WasmSeq,
  code: number[],
  j: number,
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Option_match(
    _Option_flatMap((r: WasmRep) => collOf(ctx, r), _Array_head(s.reps)),
    () => unsupported("type of this Set or Map", sp) as Result<WasmGen, PErr[]>,
    (r) =>
      Ok({
        code: concat(code, structGet(r.idx, j)),
        rep: _Option_unwrapOr(RNever as WasmRep, _Array_get(j, r.fields)),
        extra: s.extra,
      }) as Result<WasmGen, PErr[]>,
  );
const relink = (
  ctx: WasmCtx,
  s: WasmSeq,
  m: number[],
  xs: number[],
  slot: number,
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Option_match(
    _Option_flatMap((r: WasmRep) => collOf(ctx, r), _Array_head(s.reps)),
    () => unsupported("type of this Set or Map", sp) as Result<WasmGen, PErr[]>,
    (r) =>
      Ok({
        code: concat(
          concat(concat(concat(concat(concat(m, tee(slot)), xs), [251, 5]), uleb(r.idx)), [0]),
          get(slot),
        ),
        rep: RRef(r.idx),
        extra: concat(s.extra, [RRef(r.idx)]),
      }) as Result<WasmGen, PErr[]>,
  );
const concatArrs = (
  ctx: WasmCtx,
  a: WasmArr,
  ca: number[],
  cb: number[],
  extra: WasmRep[],
): WasmGen => {
  const sa: number = ctx.base + length(extra);
  const sb: number = sa + 1;
  const d: number = sa + 2;
  return {
    code: concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              concat(
                                                concat(concat(ca, cb), setAll([sa, sb])),
                                                get(sa),
                                              ),
                                              arrLen,
                                            ),
                                            get(sb),
                                          ),
                                          arrLen,
                                        ),
                                        [106],
                                      ),
                                      arrNewDefault(a.idx),
                                    ),
                                    tee(d),
                                  ),
                                  [65, 0],
                                ),
                                get(sa),
                              ),
                              [65, 0],
                            ),
                            get(sa),
                          ),
                          arrLen,
                        ),
                        arrCopy(a.idx),
                      ),
                      get(d),
                    ),
                    get(sa),
                  ),
                  arrLen,
                ),
                get(sb),
              ),
              [65, 0],
            ),
            get(sb),
          ),
          arrLen,
        ),
        arrCopy(a.idx),
      ),
      get(d),
    ),
    rep: RRef(a.idx),
    extra: concat(extra, [RRef(a.idx), RRef(a.idx), RRef(a.idx)]),
  };
};
const maxFixed: number = 10000;
const genArr = (
  ctx: WasmCtx,
  elems: SeqElem[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Option_match(
    arrAt(ctx, sp),
    () =>
      unsupported(
        "array (only arrays of number, bool, string, closed records, variants, functions and arrays)",
        sp,
      ) as Result<WasmGen, PErr[]>,
    (a) => {
      const parts: Result<Expr[], Expr>[] = reduce(
        _curry(2, (acc: Result<Expr[], Expr>[], el: SeqElem) =>
          ((_v) =>
            _v[0]._tag === "SEExpr" &&
            _v[1]._tag === "Some" &&
            _v[1].value._tag === "Ok" &&
            (([
              { expr: x },
              {
                value: { value: run },
              },
            ]) => length(run) < maxFixed)(
              _v as [
                Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SEExpr" }>,
                Extract<[SeqElem, Option<Result<Expr[], Expr>>][1], { _tag: "Some" }> & {
                  value: Extract<
                    Extract<[SeqElem, Option<Result<Expr[], Expr>>][1], { _tag: "Some" }>["value"],
                    { _tag: "Ok" }
                  >;
                },
              ],
            )
              ? (([
                  { expr: x },
                  {
                    value: { value: run },
                  },
                ]) =>
                  concat(_Array_take(length(acc) - 1, acc), [
                    Ok(concat(run, [x])) as Result<Expr[], Expr>,
                  ]))(
                  _v as [
                    Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SEExpr" }>,
                    Extract<[SeqElem, Option<Result<Expr[], Expr>>][1], { _tag: "Some" }> & {
                      value: Extract<
                        Extract<
                          [SeqElem, Option<Result<Expr[], Expr>>][1],
                          { _tag: "Some" }
                        >["value"],
                        { _tag: "Ok" }
                      >;
                    },
                  ],
                )
              : _v[0]._tag === "SEExpr"
                ? (([{ expr: x }]) => concat(acc, [Ok([x]) as Result<Expr[], Expr>]))(
                    _v as [
                      Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SEExpr" }>,
                      [SeqElem, Option<Result<Expr[], Expr>>][1],
                    ],
                  )
                : _v[0]._tag === "SESpread"
                  ? (([{ expr: x }]) => concat(acc, [Err(x) as Result<Expr[], Expr>]))(
                      _v as [
                        Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SESpread" }>,
                        [SeqElem, Option<Result<Expr[], Expr>>][1],
                      ],
                    )
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(_tuple(el, _Array_get(length(acc) - 1, acc))),
        ),
        [] as Result<Expr[], Expr>[],
        elems,
      );
      const inner: WasmCtx = { ...ctx, tail: false };
      const spread: (a: Expr, b: WasmRep[]) => Result<WasmGen, PErr[]> = _curry(
        2,
        (x: Expr, ex: WasmRep[]) =>
          _Result_flatMap(
            (g) =>
              _Option_match(
                collOf(ctx, g.rep),
                () => Ok(g) as Result<WasmGen, PErr[]>,
                () => unwrapColl(ctx, [g.rep], g.code, g.extra, sp),
              ),
            gen(inner, x, ex),
          ),
      );
      const one: (a: Result<Expr[], Expr>, b: WasmRep[]) => Result<WasmGen, PErr[]> = _curry(
        2,
        (part: Result<Expr[], Expr>, ex: WasmRep[]) =>
          _Result_match(
            part,
            (x) => spread(x, ex),
            (xs) =>
              _Result_map(
                (q: WasmSeq) => ({
                  code: concat(flat(q.codes), arrNewFixed(a.idx, length(xs))),
                  rep: RRef(a.idx),
                  extra: q.extra,
                }),
                genSeq(inner, xs, ex),
              ),
          ),
      );
      return ((_v) =>
        _v.length === 0
          ? (Ok({ code: arrNewFixed(a.idx, 0), rep: RRef(a.idx), extra: extra }) as Result<
              WasmGen,
              PErr[]
            >)
          : _v.length === 1 && _v[0]._tag === "Err"
            ? (([{ error: x }]) =>
                _Result_flatMap(
                  (g) =>
                    Ok(concatArrs(ctx, a, g.code, arrNewFixed(a.idx, 0), g.extra)) as Result<
                      WasmGen,
                      PErr[]
                    >,
                  spread(x, extra),
                ))(_v as [Extract<Result<Expr[], Expr>[][number], { _tag: "Err" }>])
            : _v.length >= 1
              ? (([first, ...rest]) =>
                  _Result_flatMap(
                    (g0) =>
                      reduce(
                        _curry(2, (acc: Result<WasmGen, PErr[]>, part: Result<Expr[], Expr>) =>
                          _Result_flatMap(
                            (g) =>
                              _Result_flatMap(
                                (h) =>
                                  Ok(concatArrs(ctx, a, g.code, h.code, h.extra)) as Result<
                                    WasmGen,
                                    PErr[]
                                  >,
                                one(part, g.extra),
                              ),
                            acc,
                          ),
                        ),
                        Ok(g0) as Result<WasmGen, PErr[]>,
                        rest,
                      ),
                    one(first, extra),
                  ))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(parts);
    },
  );
const genIntrinsic = (
  ctx: WasmCtx,
  name: string,
  s: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const slot: number = ctx.base + length(s.extra);
  const firstArr: Option<WasmArr> = _Option_flatMap(
    (r: WasmRep) => arrOf(ctx, r),
    _Array_head(s.reps),
  );
  return ((_v) =>
    _v[0] === "__wasm_len" && _v[1].length === 1
      ? (([, [xs]]) =>
          Ok({
            code: concat(concat(xs, arrLen), toF64),
            rep: RF64 as WasmRep,
            extra: s.extra,
          }) as Result<WasmGen, PErr[]>)(_v)
      : _v[0] === "__wasm_at" && _v[1].length === 2 && _v[2]._tag === "Some"
        ? (([, [xs, i], { value: a }]) =>
            Ok({
              code: concat(concat(concat(xs, i), toI32), arrGet(a)),
              rep: a.elem,
              extra: s.extra,
            }) as Result<WasmGen, PErr[]>)(
            _v as [
              [string, number[][], Option<WasmArr>][0],
              [string, number[][], Option<WasmArr>][1],
              Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
            ],
          )
        : _v[0] === "__wasm_setOf" && _v[1].length === 5 && _v[2]._tag === "Some"
          ? (([, [xs, n, f, ix, log], { value: a }]) =>
              wrapColl(ctx, setLabel, a, concat(concat(concat(concat(xs, n), f), ix), log), s, sp))(
              _v as [
                [string, number[][], Option<WasmArr>][0],
                [string, number[][], Option<WasmArr>][1],
                Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
              ],
            )
          : _v[0] === "__wasm_mapOf" && _v[1].length === 5 && _v[2]._tag === "Some"
            ? (([, [xs, n, f, ix, log], { value: a }]) =>
                wrapColl(
                  ctx,
                  mapLabel,
                  a,
                  concat(concat(concat(concat(xs, n), f), ix), log),
                  s,
                  sp,
                ))(
                _v as [
                  [string, number[][], Option<WasmArr>][0],
                  [string, number[][], Option<WasmArr>][1],
                  Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
                ],
              )
            : _v[0] === "__wasm_setRaw" && _v[1].length === 1
              ? (([, [m]]) => unwrapField(ctx, s, m, 0, sp))(_v)
              : _v[0] === "__wasm_mapRaw" && _v[1].length === 1
                ? (([, [m]]) => unwrapField(ctx, s, m, 0, sp))(_v)
                : _v[0] === "__wasm_setCount" && _v[1].length === 1
                  ? (([, [m]]) => unwrapField(ctx, s, m, 1, sp))(_v)
                  : _v[0] === "__wasm_mapCount" && _v[1].length === 1
                    ? (([, [m]]) => unwrapField(ctx, s, m, 1, sp))(_v)
                    : _v[0] === "__wasm_setFill" && _v[1].length === 1
                      ? (([, [m]]) => unwrapField(ctx, s, m, 2, sp))(_v)
                      : _v[0] === "__wasm_mapFill" && _v[1].length === 1
                        ? (([, [m]]) => unwrapField(ctx, s, m, 2, sp))(_v)
                        : _v[0] === "__wasm_setIdx" && _v[1].length === 1
                          ? (([, [m]]) => unwrapField(ctx, s, m, 3, sp))(_v)
                          : _v[0] === "__wasm_mapIdx" && _v[1].length === 1
                            ? (([, [m]]) => unwrapField(ctx, s, m, 3, sp))(_v)
                            : _v[0] === "__wasm_setLog" && _v[1].length === 1
                              ? (([, [m]]) => unwrapField(ctx, s, m, 4, sp))(_v)
                              : _v[0] === "__wasm_mapLog" && _v[1].length === 1
                                ? (([, [m]]) => unwrapField(ctx, s, m, 4, sp))(_v)
                                : _v[0] === "__wasm_setRelink" && _v[1].length === 2
                                  ? (([, [m, xs]]) => relink(ctx, s, m, xs, slot, sp))(_v)
                                  : _v[0] === "__wasm_mapRelink" && _v[1].length === 2
                                    ? (([, [m, xs]]) => relink(ctx, s, m, xs, slot, sp))(_v)
                                    : _v[0] === "__wasm_hash" && _v[1].length === 1
                                      ? (([, [x]]) =>
                                          ((_v) =>
                                            _v._tag === "Some" && _v.value._tag === "RStr"
                                              ? ((_v) =>
                                                  _v[0]._tag === "Some" &&
                                                  _v[1]._tag === "Some" &&
                                                  _v[2]._tag === "Some"
                                                    ? (([
                                                        { value: len },
                                                        { value: code },
                                                        { value: isStr },
                                                      ]) =>
                                                        Ok(
                                                          strHash(
                                                            x,
                                                            { len: len, code: code, isStr: isStr },
                                                            slot,
                                                            s.extra,
                                                          ),
                                                        ) as Result<WasmGen, PErr[]>)(
                                                        _v as [
                                                          Extract<
                                                            [
                                                              Option<number>,
                                                              Option<number>,
                                                              Option<number>,
                                                            ][0],
                                                            { _tag: "Some" }
                                                          >,
                                                          Extract<
                                                            [
                                                              Option<number>,
                                                              Option<number>,
                                                              Option<number>,
                                                            ][1],
                                                            { _tag: "Some" }
                                                          >,
                                                          Extract<
                                                            [
                                                              Option<number>,
                                                              Option<number>,
                                                              Option<number>,
                                                            ][2],
                                                            { _tag: "Some" }
                                                          >,
                                                        ],
                                                      )
                                                    : (unsupported(
                                                        "string operation 'hash' (import missing)",
                                                        sp,
                                                      ) as Result<WasmGen, PErr[]>))(
                                                  _tuple(
                                                    _Map_get("length", ctx.imports),
                                                    _Map_get("charCodeAt", ctx.imports),
                                                    _Map_get("test", ctx.imports),
                                                  ),
                                                )
                                              : _v._tag === "Some" && _v.value._tag === "RRef"
                                                ? (({ value: { base: i } }) =>
                                                    Ok(structHash(ctx, i, x, s.extra)) as Result<
                                                      WasmGen,
                                                      PErr[]
                                                    >)(
                                                    _v as Extract<
                                                      Option<WasmRep>,
                                                      { _tag: "Some" }
                                                    > & {
                                                      value: Extract<
                                                        Extract<
                                                          Option<WasmRep>,
                                                          { _tag: "Some" }
                                                        >["value"],
                                                        { _tag: "RRef" }
                                                      >;
                                                    },
                                                  )
                                                : ((r) =>
                                                    Ok(numHash(r, x, slot, s.extra)) as Result<
                                                      WasmGen,
                                                      PErr[]
                                                    >)(_v))(_Array_head(s.reps)))(_v)
                                      : _v[0] === "__wasm_hashes" && _v[1].length === 1
                                        ? (([, [x]]) =>
                                            ((hashes: number) =>
                                              Ok({
                                                code: concat(x, [26, 65, hashes]),
                                                rep: RI32 as WasmRep,
                                                extra: s.extra,
                                              }) as Result<WasmGen, PErr[]>)(
                                              ((_v) =>
                                                _v._tag === "Some" && _v.value._tag === "RF64"
                                                  ? 1
                                                  : _v._tag === "Some" && _v.value._tag === "RI32"
                                                    ? 1
                                                    : _v._tag === "Some" && _v.value._tag === "RStr"
                                                      ? 1
                                                      : _v._tag === "Some" &&
                                                          _v.value._tag === "RRef"
                                                        ? (({ value: { base: i } }) =>
                                                            ((_v) =>
                                                              _v._tag === "EqRecord"
                                                                ? 1
                                                                : _v._tag === "EqVariant"
                                                                  ? 1
                                                                  : _v._tag === "EqArray"
                                                                    ? 1
                                                                    : 0)(eqShape(ctx, i)))(
                                                            _v as Extract<
                                                              Option<WasmRep>,
                                                              { _tag: "Some" }
                                                            > & {
                                                              value: Extract<
                                                                Extract<
                                                                  Option<WasmRep>,
                                                                  { _tag: "Some" }
                                                                >["value"],
                                                                { _tag: "RRef" }
                                                              >;
                                                            },
                                                          )
                                                        : 0)(_Array_head(s.reps)),
                                            ))(_v)
                                        : _v[0] === "__wasm_setElems" && _v[1].length === 1
                                          ? (([, [xs]]) =>
                                              unwrapColl(ctx, s.reps, xs, s.extra, sp))(_v)
                                          : _v[0] === "__wasm_mapEntries" && _v[1].length === 1
                                            ? (([, [xs]]) =>
                                                unwrapColl(ctx, s.reps, xs, s.extra, sp))(_v)
                                            : _v[0] === "__wasm_toJs" && _v[1].length === 1
                                              ? (([, [x]]) =>
                                                  ((_v) =>
                                                    _v.length === 1 &&
                                                    _v[0]._tag === "RRef" &&
                                                    (([{ base: i }]) => _Map_has(i, ctx.tojs))(
                                                      _v as [
                                                        Extract<
                                                          WasmRep[][number],
                                                          { _tag: "RRef" }
                                                        >,
                                                      ],
                                                    )
                                                      ? (([{ base: i }]) =>
                                                          Ok({
                                                            code: concat(
                                                              concat(x, [16]),
                                                              uleb(
                                                                _Option_unwrapOr(
                                                                  0,
                                                                  _Map_get(i, ctx.tojs),
                                                                ),
                                                              ),
                                                            ),
                                                            rep: RStr as WasmRep,
                                                            extra: s.extra,
                                                          }) as Result<WasmGen, PErr[]>)(
                                                          _v as [
                                                            Extract<
                                                              WasmRep[][number],
                                                              { _tag: "RRef" }
                                                            >,
                                                          ],
                                                        )
                                                      : (unsupported(
                                                          "Task result that does not cross to JS",
                                                          sp,
                                                        ) as Result<WasmGen, PErr[]>))(s.reps))(_v)
                                              : _v[0] === "__wasm_fromJs" && _v[1].length === 1
                                                ? (([, [x]]) =>
                                                    ((_v) =>
                                                      _v._tag === "RRef" &&
                                                      (({ base: i }) => _Map_has(i, ctx.froms))(_v)
                                                        ? (({ base: i }) =>
                                                            Ok({
                                                              code: concat(
                                                                concat(x, [16]),
                                                                uleb(
                                                                  _Option_unwrapOr(
                                                                    0,
                                                                    _Map_get(i, ctx.froms),
                                                                  ),
                                                                ),
                                                              ),
                                                              rep: RRef(i),
                                                              extra: s.extra,
                                                            }) as Result<WasmGen, PErr[]>)(_v)
                                                        : (unsupported(
                                                            "Task result that does not cross from JS",
                                                            sp,
                                                          ) as Result<WasmGen, PErr[]>))(
                                                      repAt(ctx, sp),
                                                    ))(_v)
                                                : _v[0] === "__wasm_jsTask" && _v[1].length === 1
                                                  ? (([, [c]]) =>
                                                      ((_v) =>
                                                        _v[0].length === 1 &&
                                                        _v[0][0]._tag === "RRef" &&
                                                        _v[1]._tag === "Some"
                                                          ? (([[{ base: i }], { value: imp }]) =>
                                                              _Option_match(
                                                                _Map_get(i, ctx.arrows),
                                                                () =>
                                                                  unsupported(
                                                                    "Task closure",
                                                                    sp,
                                                                  ) as Result<WasmGen, PErr[]>,
                                                                (a) =>
                                                                  Ok({
                                                                    code: concat(
                                                                      concat(
                                                                        concat(
                                                                          concat(
                                                                            concat(
                                                                              concat(
                                                                                concat(
                                                                                  concat(
                                                                                    concat(c, [33]),
                                                                                    uleb(slot),
                                                                                  ),
                                                                                  [32],
                                                                                ),
                                                                                uleb(slot),
                                                                              ),
                                                                              structGet(a.clo, 0),
                                                                            ),
                                                                            [32],
                                                                          ),
                                                                          uleb(slot),
                                                                        ),
                                                                        [251, 27, 16],
                                                                      ),
                                                                      uleb(imp),
                                                                    ),
                                                                    rep: RStr as WasmRep,
                                                                    extra: concat(s.extra, [
                                                                      RRef(i),
                                                                    ]),
                                                                  }) as Result<WasmGen, PErr[]>,
                                                              ))(
                                                              _v as [
                                                                [
                                                                  Extract<
                                                                    [
                                                                      WasmRep[],
                                                                      Option<number>,
                                                                    ][0][number],
                                                                    { _tag: "RRef" }
                                                                  >,
                                                                ],
                                                                Extract<
                                                                  [WasmRep[], Option<number>][1],
                                                                  { _tag: "Some" }
                                                                >,
                                                              ],
                                                            )
                                                          : (unsupported(
                                                              "Task closure",
                                                              sp,
                                                            ) as Result<WasmGen, PErr[]>))(
                                                        _tuple(
                                                          s.reps,
                                                          _Map_get("task", ctx.imports),
                                                        ),
                                                      ))(_v)
                                                  : _v[0] === "__wasm_fsqrt" && _v[1].length === 1
                                                    ? (([, [x]]) =>
                                                        Ok({
                                                          code: concat(x, [159]),
                                                          rep: RF64 as WasmRep,
                                                          extra: s.extra,
                                                        }) as Result<WasmGen, PErr[]>)(_v)
                                                    : _v[0] === "__wasm_fmin" && _v[1].length === 2
                                                      ? (([, [a, b]]) =>
                                                          Ok({
                                                            code: concat(concat(a, b), [164]),
                                                            rep: RF64 as WasmRep,
                                                            extra: s.extra,
                                                          }) as Result<WasmGen, PErr[]>)(_v)
                                                      : _v[0] === "__wasm_fmax" &&
                                                          _v[1].length === 2
                                                        ? (([, [a, b]]) =>
                                                            Ok({
                                                              code: concat(concat(a, b), [165]),
                                                              rep: RF64 as WasmRep,
                                                              extra: s.extra,
                                                            }) as Result<WasmGen, PErr[]>)(_v)
                                                        : _v[0] === "__wasm_lt" &&
                                                            _v[1].length === 2
                                                          ? (([, [a, b]]) =>
                                                              ((_v) =>
                                                                _v.length === 2 &&
                                                                _v[0]._tag === "RF64" &&
                                                                _v[1]._tag === "RF64"
                                                                  ? (Ok({
                                                                      code: concat(
                                                                        concat(a, b),
                                                                        [99],
                                                                      ),
                                                                      rep: RI32 as WasmRep,
                                                                      extra: s.extra,
                                                                    }) as Result<WasmGen, PErr[]>)
                                                                  : _v.length === 2 &&
                                                                      _v[0]._tag === "RStr" &&
                                                                      _v[1]._tag === "RStr"
                                                                    ? strCall(
                                                                        ctx,
                                                                        "compare",
                                                                        concat(a, b),
                                                                        [65, 0, 72],
                                                                        RI32 as WasmRep,
                                                                        s.extra,
                                                                        sp,
                                                                      )
                                                                    : _v.length === 2 &&
                                                                        _v[0]._tag === "RUnit" &&
                                                                        _v[1]._tag === "RUnit"
                                                                      ? (Ok({
                                                                          code: concat(
                                                                            concat(a, b),
                                                                            [73],
                                                                          ),
                                                                          rep: RI32 as WasmRep,
                                                                          extra: s.extra,
                                                                        }) as Result<
                                                                          WasmGen,
                                                                          PErr[]
                                                                        >)
                                                                      : _v.length === 2 &&
                                                                          _v[0]._tag === "RI32" &&
                                                                          _v[1]._tag === "RI32"
                                                                        ? (Ok({
                                                                            code: concat(
                                                                              concat(a, b),
                                                                              [73],
                                                                            ),
                                                                            rep: RI32 as WasmRep,
                                                                            extra: s.extra,
                                                                          }) as Result<
                                                                            WasmGen,
                                                                            PErr[]
                                                                          >)
                                                                        : _v.length === 2 &&
                                                                            _v[0]._tag === "RRef" &&
                                                                            _v[1]._tag === "RRef" &&
                                                                            (([{ base: i }]) =>
                                                                              _Map_has(
                                                                                i,
                                                                                ctx.cmps,
                                                                              ))(
                                                                              _v as [
                                                                                Extract<
                                                                                  WasmRep[][number],
                                                                                  { _tag: "RRef" }
                                                                                >,
                                                                                Extract<
                                                                                  WasmRep[][number],
                                                                                  { _tag: "RRef" }
                                                                                >,
                                                                              ],
                                                                            )
                                                                          ? (([{ base: i }]) =>
                                                                              Ok({
                                                                                code: concat(
                                                                                  concat(
                                                                                    concat(
                                                                                      concat(a, b),
                                                                                      [16],
                                                                                    ),
                                                                                    uleb(
                                                                                      _Option_unwrapOr(
                                                                                        0,
                                                                                        _Map_get(
                                                                                          i,
                                                                                          ctx.cmps,
                                                                                        ),
                                                                                      ),
                                                                                    ),
                                                                                  ),
                                                                                  [65, 0, 72],
                                                                                ),
                                                                                rep: RI32 as WasmRep,
                                                                                extra: s.extra,
                                                                              }) as Result<
                                                                                WasmGen,
                                                                                PErr[]
                                                                              >)(
                                                                              _v as [
                                                                                Extract<
                                                                                  WasmRep[][number],
                                                                                  { _tag: "RRef" }
                                                                                >,
                                                                                Extract<
                                                                                  WasmRep[][number],
                                                                                  { _tag: "RRef" }
                                                                                >,
                                                                              ],
                                                                            )
                                                                          : (unsupported(
                                                                              "order on this type (not on functions, or a type that may hold one)",
                                                                              sp,
                                                                            ) as Result<
                                                                              WasmGen,
                                                                              PErr[]
                                                                            >))(s.reps))(_v)
                                                          : _v[0] === "__wasm_eq" &&
                                                              _v[1].length === 2
                                                            ? (([, [a, b]]) =>
                                                                ((_v) =>
                                                                  _v._tag === "RF64"
                                                                    ? (Ok({
                                                                        code: concat(
                                                                          concat(a, b),
                                                                          [97],
                                                                        ),
                                                                        rep: RI32 as WasmRep,
                                                                        extra: s.extra,
                                                                      }) as Result<WasmGen, PErr[]>)
                                                                    : _v._tag === "RStr"
                                                                      ? strCall(
                                                                          ctx,
                                                                          "equals",
                                                                          concat(a, b),
                                                                          [] as number[],
                                                                          RI32 as WasmRep,
                                                                          s.extra,
                                                                          sp,
                                                                        )
                                                                      : _v._tag === "RRef" &&
                                                                          (({ base: i }) =>
                                                                            _Map_has(i, ctx.eqs))(
                                                                            _v,
                                                                          )
                                                                        ? (({ base: i }) =>
                                                                            Ok({
                                                                              code: concat(
                                                                                concat(
                                                                                  concat(a, b),
                                                                                  [16],
                                                                                ),
                                                                                uleb(
                                                                                  _Option_unwrapOr(
                                                                                    0,
                                                                                    _Map_get(
                                                                                      i,
                                                                                      ctx.eqs,
                                                                                    ),
                                                                                  ),
                                                                                ),
                                                                              ),
                                                                              rep: RI32 as WasmRep,
                                                                              extra: s.extra,
                                                                            }) as Result<
                                                                              WasmGen,
                                                                              PErr[]
                                                                            >)(_v)
                                                                        : _v._tag === "RRef"
                                                                          ? (unsupported(
                                                                              "equality on this type (not on functions, or a type that may hold one)",
                                                                              sp,
                                                                            ) as Result<
                                                                              WasmGen,
                                                                              PErr[]
                                                                            >)
                                                                          : (Ok({
                                                                              code: concat(
                                                                                concat(a, b),
                                                                                [70],
                                                                              ),
                                                                              rep: RI32 as WasmRep,
                                                                              extra: s.extra,
                                                                            }) as Result<
                                                                              WasmGen,
                                                                              PErr[]
                                                                            >))(
                                                                  reduce(
                                                                    join,
                                                                    RNever as WasmRep,
                                                                    s.reps,
                                                                  ),
                                                                ))(_v)
                                                            : _v[0] === "__wasm_keyEq" &&
                                                                _v[1].length === 2
                                                              ? (([, [a, b]]) =>
                                                                  ((_v) =>
                                                                    _v._tag === "RF64"
                                                                      ? ((both: number[]) =>
                                                                          Ok({
                                                                            code: concat(
                                                                              concat(
                                                                                concat(
                                                                                  concat(
                                                                                    concat(
                                                                                      concat(
                                                                                        concat(
                                                                                          concat(
                                                                                            concat(
                                                                                              concat(
                                                                                                concat(
                                                                                                  a,
                                                                                                  set(
                                                                                                    slot,
                                                                                                  ),
                                                                                                ),
                                                                                                b,
                                                                                              ),
                                                                                              set(
                                                                                                slot +
                                                                                                  1,
                                                                                              ),
                                                                                            ),
                                                                                            both,
                                                                                          ),
                                                                                          [97],
                                                                                        ),
                                                                                        get(slot),
                                                                                      ),
                                                                                      get(slot),
                                                                                    ),
                                                                                    [98],
                                                                                  ),
                                                                                  get(slot + 1),
                                                                                ),
                                                                                get(slot + 1),
                                                                              ),
                                                                              [98, 113, 114],
                                                                            ),
                                                                            rep: RI32 as WasmRep,
                                                                            extra: concat(s.extra, [
                                                                              RF64 as WasmRep,
                                                                              RF64 as WasmRep,
                                                                            ]),
                                                                          }) as Result<
                                                                            WasmGen,
                                                                            PErr[]
                                                                          >)(
                                                                          concat(
                                                                            get(slot),
                                                                            get(slot + 1),
                                                                          ),
                                                                        )
                                                                      : genIntrinsic(
                                                                          ctx,
                                                                          "__wasm_eq",
                                                                          s,
                                                                          sp,
                                                                        ))(
                                                                    reduce(
                                                                      join,
                                                                      RNever as WasmRep,
                                                                      s.reps,
                                                                    ),
                                                                  ))(_v)
                                                              : _v[0] === "__wasm_setKey" &&
                                                                  _v[1].length === 1
                                                                ? (([, [x]]) =>
                                                                    ((rep: WasmRep) =>
                                                                      Ok({
                                                                        code:
                                                                          rep._tag === "RF64"
                                                                            ? concat(
                                                                                concat(
                                                                                  concat(x, [68]),
                                                                                  f64Bytes(0),
                                                                                ),
                                                                                [160],
                                                                              )
                                                                            : x,
                                                                        rep: rep,
                                                                        extra: s.extra,
                                                                      }) as Result<
                                                                        WasmGen,
                                                                        PErr[]
                                                                      >)(
                                                                      _Option_unwrapOr(
                                                                        RNever as WasmRep,
                                                                        _Array_head(s.reps),
                                                                      ),
                                                                    ))(_v)
                                                                : _v[0] === "__wasm_new" &&
                                                                    _v[1].length === 1
                                                                  ? (([, [n]]) =>
                                                                      _Option_match(
                                                                        arrAt(ctx, sp),
                                                                        () =>
                                                                          unsupported(
                                                                            `array type of '${name}'`,
                                                                            sp,
                                                                          ) as Result<
                                                                            WasmGen,
                                                                            PErr[]
                                                                          >,
                                                                        (a) =>
                                                                          Ok({
                                                                            code: concat(
                                                                              concat(n, toI32),
                                                                              arrNewDefault(a.idx),
                                                                            ),
                                                                            rep: RRef(a.idx),
                                                                            extra: s.extra,
                                                                          }) as Result<
                                                                            WasmGen,
                                                                            PErr[]
                                                                          >,
                                                                      ))(_v)
                                                                  : _v[0] === "__wasm_set" &&
                                                                      _v[1].length === 3 &&
                                                                      _v[2]._tag === "Some"
                                                                    ? (([
                                                                        ,
                                                                        [xs, i, v],
                                                                        { value: a },
                                                                      ]) =>
                                                                        Ok({
                                                                          code: concat(
                                                                            concat(
                                                                              concat(
                                                                                concat(
                                                                                  concat(
                                                                                    concat(
                                                                                      xs,
                                                                                      tee(slot),
                                                                                    ),
                                                                                    i,
                                                                                  ),
                                                                                  toI32,
                                                                                ),
                                                                                v,
                                                                              ),
                                                                              arrSet(a.idx),
                                                                            ),
                                                                            get(slot),
                                                                          ),
                                                                          rep: RRef(a.idx),
                                                                          extra: concat(s.extra, [
                                                                            RRef(a.idx),
                                                                          ]),
                                                                        }) as Result<
                                                                          WasmGen,
                                                                          PErr[]
                                                                        >)(
                                                                        _v as [
                                                                          [
                                                                            string,
                                                                            number[][],
                                                                            Option<WasmArr>,
                                                                          ][0],
                                                                          [
                                                                            string,
                                                                            number[][],
                                                                            Option<WasmArr>,
                                                                          ][1],
                                                                          Extract<
                                                                            [
                                                                              string,
                                                                              number[][],
                                                                              Option<WasmArr>,
                                                                            ][2],
                                                                            { _tag: "Some" }
                                                                          >,
                                                                        ],
                                                                      )
                                                                    : _v[0] === "__wasm_copy" &&
                                                                        _v[1].length === 5 &&
                                                                        _v[2]._tag === "Some"
                                                                      ? (([
                                                                          ,
                                                                          [dst, at, src, from, n],
                                                                          { value: a },
                                                                        ]) =>
                                                                          Ok({
                                                                            code: concat(
                                                                              concat(
                                                                                concat(
                                                                                  concat(
                                                                                    concat(
                                                                                      concat(
                                                                                        concat(
                                                                                          concat(
                                                                                            concat(
                                                                                              concat(
                                                                                                dst,
                                                                                                tee(
                                                                                                  slot,
                                                                                                ),
                                                                                              ),
                                                                                              at,
                                                                                            ),
                                                                                            toI32,
                                                                                          ),
                                                                                          src,
                                                                                        ),
                                                                                        from,
                                                                                      ),
                                                                                      toI32,
                                                                                    ),
                                                                                    n,
                                                                                  ),
                                                                                  toI32,
                                                                                ),
                                                                                arrCopy(a.idx),
                                                                              ),
                                                                              get(slot),
                                                                            ),
                                                                            rep: RRef(a.idx),
                                                                            extra: concat(s.extra, [
                                                                              RRef(a.idx),
                                                                            ]),
                                                                          }) as Result<
                                                                            WasmGen,
                                                                            PErr[]
                                                                          >)(
                                                                          _v as [
                                                                            [
                                                                              string,
                                                                              number[][],
                                                                              Option<WasmArr>,
                                                                            ][0],
                                                                            [
                                                                              string,
                                                                              number[][],
                                                                              Option<WasmArr>,
                                                                            ][1],
                                                                            Extract<
                                                                              [
                                                                                string,
                                                                                number[][],
                                                                                Option<WasmArr>,
                                                                              ][2],
                                                                              { _tag: "Some" }
                                                                            >,
                                                                          ],
                                                                        )
                                                                      : _v[0] === "__wasm_strLen" &&
                                                                          _v[1].length === 1
                                                                        ? (([, [x]]) =>
                                                                            strCall(
                                                                              ctx,
                                                                              "length",
                                                                              x,
                                                                              toF64,
                                                                              RF64 as WasmRep,
                                                                              s.extra,
                                                                              sp,
                                                                            ))(_v)
                                                                        : _v[0] ===
                                                                              "__wasm_strCode" &&
                                                                            _v[1].length === 2
                                                                          ? (([, [x, i]]) =>
                                                                              strCall(
                                                                                ctx,
                                                                                "charCodeAt",
                                                                                concat(
                                                                                  concat(x, i),
                                                                                  toI32,
                                                                                ),
                                                                                toF64,
                                                                                RF64 as WasmRep,
                                                                                s.extra,
                                                                                sp,
                                                                              ))(_v)
                                                                          : _v[0] ===
                                                                                "__wasm_strSub" &&
                                                                              _v[1].length === 3
                                                                            ? (([, [x, a, b]]) =>
                                                                                strCall(
                                                                                  ctx,
                                                                                  "substring",
                                                                                  concat(
                                                                                    concat(
                                                                                      concat(
                                                                                        concat(
                                                                                          x,
                                                                                          a,
                                                                                        ),
                                                                                        toI32,
                                                                                      ),
                                                                                      b,
                                                                                    ),
                                                                                    toI32,
                                                                                  ),
                                                                                  [] as number[],
                                                                                  RStr as WasmRep,
                                                                                  s.extra,
                                                                                  sp,
                                                                                ))(_v)
                                                                            : _v[0] ===
                                                                                  "__wasm_strFrom" &&
                                                                                _v[1].length === 1
                                                                              ? (([, [n]]) =>
                                                                                  strCall(
                                                                                    ctx,
                                                                                    "fromCharCode",
                                                                                    concat(
                                                                                      n,
                                                                                      toI32,
                                                                                    ),
                                                                                    [] as number[],
                                                                                    RStr as WasmRep,
                                                                                    s.extra,
                                                                                    sp,
                                                                                  ))(_v)
                                                                              : (unsupported(
                                                                                  `intrinsic '${name}'`,
                                                                                  sp,
                                                                                ) as Result<
                                                                                  WasmGen,
                                                                                  PErr[]
                                                                                >))(
    _tuple(name, s.codes, firstArr),
  );
};
const strCall = (
  ctx: WasmCtx,
  name: string,
  code: number[],
  after: number[],
  rep: WasmRep,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Option_match(
    _Map_get(name, ctx.imports),
    () => unsupported(`string operation '${name}' (import missing)`, sp) as Result<WasmGen, PErr[]>,
    (i) =>
      Ok({
        code: concat(concat(concat(code, [16]), uleb(i)), after),
        rep: rep,
        extra: extra,
      }) as Result<WasmGen, PErr[]>,
  );
const externCall = (ctx: WasmCtx, name: string, s: WasmSeq, sp: SpanAt): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v._tag === "Some" && (({ value: x }) => length(s.codes) === length(x.params))(_v)
      ? (({ value: x }) =>
          (() => {
            const host: (a: string, b: number[]) => Result<number[], PErr[]> = _curry(
              2,
              (n: string, code: number[]) =>
                _Option_match(
                  _Map_get(n, ctx.imports),
                  () =>
                    unsupported(`extern '${name}' (import '${n}' missing)`, sp) as Result<
                      number[],
                      PErr[]
                    >,
                  (i) => Ok(concat(concat(code, [16]), uleb(i))) as Result<number[], PErr[]>,
                ),
            );
            const toJs: (a: WasmRep, b: number[]) => Result<number[], PErr[]> = _curry(
              2,
              (r: WasmRep, c: number[]) =>
                ((_v) =>
                  _v._tag === "RF64"
                    ? host("boxNum", c)
                    : _v._tag === "RI32"
                      ? host("boxBool", c)
                      : _v._tag === "RUnit"
                        ? host("unit", concat(c, [26]))
                        : _v._tag === "RStr"
                          ? (Ok(c) as Result<number[], PErr[]>)
                          : _v._tag === "RRef" && (({ base: i }) => _Map_has(i, ctx.tojs))(_v)
                            ? (({ base: i }) =>
                                Ok(
                                  concat(
                                    concat(c, [16]),
                                    uleb(_Option_unwrapOr(0, _Map_get(i, ctx.tojs))),
                                  ),
                                ) as Result<number[], PErr[]>)(_v)
                            : _v._tag === "RRef" && (({ base: i }) => _Map_has(i, ctx.cbs))(_v)
                              ? (({ base: i }) =>
                                  host(
                                    "callback",
                                    concat(
                                      concat(c, [251, 27, 210]),
                                      uleb(_Option_unwrapOr(0, _Map_get(i, ctx.cbs))),
                                    ),
                                  ))(_v)
                              : (unsupported(
                                  `extern '${name}' with a type variable at a struct type`,
                                  sp,
                                ) as Result<number[], PErr[]>))(r),
            );
            return _Result_flatMap(
              (codes) =>
                ((call: number[]) =>
                  _Result_flatMap(
                    (out) =>
                      Ok({ code: out.code, rep: out.rep, extra: s.extra }) as Result<
                        WasmGen,
                        PErr[]
                      >,
                    ((_v) =>
                      _v._tag === "XRep"
                        ? (({ rep: r }) =>
                            Ok({ code: concat(call, x.back), rep: r }) as Result<
                              { code: number[]; rep: WasmRep },
                              PErr[]
                            >)(_v)
                        : _v._tag === "XUnit"
                          ? (Ok({ code: concat(call, [65, 0]), rep: RUnit as WasmRep }) as Result<
                              { code: number[]; rep: WasmRep },
                              PErr[]
                            >)
                          : _v._tag === "XAny"
                            ? ((_v) =>
                                _v._tag === "RUnit"
                                  ? (Ok({
                                      code: concat(call, [26, 65, 0]),
                                      rep: RUnit as WasmRep,
                                    }) as Result<{ code: number[]; rep: WasmRep }, PErr[]>)
                                  : _v._tag === "RF64"
                                    ? _Result_map(
                                        (c: number[]) => ({ code: c, rep: RF64 as WasmRep }),
                                        host("unboxNum", call),
                                      )
                                    : _v._tag === "RI32"
                                      ? _Result_map(
                                          (c: number[]) => ({ code: c, rep: RI32 as WasmRep }),
                                          host("unboxBool", call),
                                        )
                                      : _v._tag === "RStr"
                                        ? (Ok({ code: call, rep: RStr as WasmRep }) as Result<
                                            { code: number[]; rep: WasmRep },
                                            PErr[]
                                          >)
                                        : (unsupported(
                                            `extern '${name}' with a type variable at a struct type`,
                                            sp,
                                          ) as Result<{ code: number[]; rep: WasmRep }, PErr[]>))(
                                repAt(ctx, sp),
                              )
                            : (() => {
                                throw new Error("non-exhaustive match");
                              })())(x.result),
                  ))(concat(flat(codes), x.call)),
              allOk(
                map(
                  (jc: [number, number[]]) =>
                    (([j, c]: [number, number[]]) =>
                      ((_v) =>
                        _v[0]._tag === "Some" && _v[0].value._tag === "XUnit"
                          ? (Ok(concat(c, [26])) as Result<number[], PErr[]>)
                          : _v[0]._tag === "Some" &&
                              _v[0].value._tag === "XAny" &&
                              _v[1]._tag === "Some"
                            ? (([, { value: r }]) => toJs(r, c))(
                                _v as [
                                  Extract<
                                    [Option<WasmXPos>, Option<WasmRep>][0],
                                    { _tag: "Some" }
                                  > & {
                                    value: Extract<
                                      Extract<
                                        [Option<WasmXPos>, Option<WasmRep>][0],
                                        { _tag: "Some" }
                                      >["value"],
                                      { _tag: "XAny" }
                                    >;
                                  },
                                  Extract<[Option<WasmXPos>, Option<WasmRep>][1], { _tag: "Some" }>,
                                ],
                              )
                            : (Ok(
                                concat(c, _Option_unwrapOr([] as number[], _Array_get(j, x.args))),
                              ) as Result<number[], PErr[]>))(
                        _tuple(_Array_get(j, x.params), _Array_get(j, s.reps)),
                      ))(jc),
                  indexed(s.codes),
                ),
              ),
            );
          })())(_v)
      : (unsupported(`partial application of extern '${name}'`, sp) as Result<WasmGen, PErr[]>))(
    _Map_get(name, ctx.externs),
  );
const genJsArr = (
  ctx: WasmCtx,
  kids: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const host: (a: string) => Option<number[]> = (n: string) =>
    _Option_map((i: number) => concat([16], uleb(i)), _Map_get(n, ctx.imports));
  const conv: (a: WasmRep, b: number[]) => Option<number[]> = _curry(2, (r: WasmRep, c: number[]) =>
    ((_v) =>
      _v._tag === "RF64"
        ? _Option_map((h: number[]) => concat(c, h), host("boxNum"))
        : _v._tag === "RI32"
          ? _Option_map((h: number[]) => concat(c, h), host("boxBool"))
          : _v._tag === "RUnit"
            ? _Option_map((h: number[]) => concat(concat(c, [26]), h), host("unit"))
            : _v._tag === "RStr"
              ? (Some(c) as Option<number[]>)
              : _v._tag === "RRef" && (({ base: i }) => _Map_has(i, ctx.tojs))(_v)
                ? (({ base: i }) =>
                    Some(
                      concat(concat(c, [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.tojs)))),
                    ) as Option<number[]>)(_v)
                : _v._tag === "RRef" && (({ base: i }) => _Map_has(i, ctx.cbs))(_v)
                  ? (({ base: i }) =>
                      _Option_map(
                        (h: number[]) =>
                          concat(
                            concat(
                              concat(c, [251, 27, 210]),
                              uleb(_Option_unwrapOr(0, _Map_get(i, ctx.cbs))),
                            ),
                            h,
                          ),
                        host("callback"),
                      ))(_v)
                  : (None as Option<number[]>))(r),
  );
  return _Result_flatMap(
    (s) =>
      ((slot: number) =>
        ((_v) =>
          _v[0]._tag === "Some" && _v[1]._tag === "Some"
            ? (([{ value: fresh }, { value: push }]) =>
                _Result_flatMap(
                  (pushes) =>
                    Ok({
                      code: concat(concat(concat(fresh, set(slot)), flat(pushes)), get(slot)),
                      rep: RStr as WasmRep,
                      extra: concat(s.extra, [RStr as WasmRep]),
                    }) as Result<WasmGen, PErr[]>,
                  allOk(
                    map(
                      (jc: [number, number[]]) =>
                        (([j, c]: [number, number[]]) =>
                          _Option_match(
                            conv(_Option_unwrapOr(RNever as WasmRep, _Array_get(j, s.reps)), c),
                            () =>
                              unsupported("JSX child of this type", sp) as Result<number[], PErr[]>,
                            (x) =>
                              Ok(concat(concat(get(slot), x), push)) as Result<number[], PErr[]>,
                          ))(jc),
                      indexed(s.codes),
                    ),
                  ),
                ))(
                _v as [
                  Extract<[Option<number[]>, Option<number[]>][0], { _tag: "Some" }>,
                  Extract<[Option<number[]>, Option<number[]>][1], { _tag: "Some" }>,
                ],
              )
            : (unsupported("JSX children (import missing)", sp) as Result<WasmGen, PErr[]>))(
          _tuple(host("arrNew"), host("arrPush")),
        ))(ctx.base + length(s.extra)),
    genSeq(ctx, kids, extra),
  );
};
const arity: (ty: Ty) => number = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { to: b } = $match;
      return 1 + arity(b);
    }
    default: {
      return 0;
    }
  }
};
const jsParam: (r: WasmRep) => WasmRep = (r: WasmRep) =>
  r._tag === "RI32" || isRef(r) ? (RStr as WasmRep) : r;
const xPos: <A>(t: Ty, tys: { bases: Map<string, number> } & A) => Option<WasmXPos> = _curry(
  2,
  <A>(t: Ty, tys: { bases: Map<string, number> } & A) =>
    ((_v) =>
      _v._tag === "TyVar"
        ? (Some(XAny as WasmXPos) as Option<WasmXPos>)
        : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
          ? (Some(XUnit as WasmXPos) as Option<WasmXPos>)
          : _Option_map((r: WasmRep) => XRep(r), repOf$(t, tys.bases)))(t),
);
const xSig = (ps: WasmXPos[], r: WasmXPos): WasmSig => {
  const repOfX: (a: WasmXPos) => WasmRep[] = (p: WasmXPos) => {
    const $match = p;
    switch ($match._tag) {
      case "XRep": {
        const { rep: x } = $match;
        return [x];
      }
      default: {
        return [] as WasmRep[];
      }
    }
  };
  return {
    params: _Array_flatMap(repOfX, ps),
    result: _Option_unwrapOr(RI32 as WasmRep, _Array_head(repOfX(r))),
  };
};
const recField: <A, B, C, D, E>(
  tys: { recs: Map<A, { fields: B[]; labels: C[] } & D>; names: Map<number, A> } & E,
  r: WasmRep,
  label: C,
  field: B,
) => Option<[number, number]> = _curry(
  4,
  <A, B, C, D, E>(
    tys: { recs: Map<A, { fields: B[]; labels: C[] } & D>; names: Map<number, A> } & E,
    r: WasmRep,
    label: C,
    field: B,
  ) => {
    const $match = r;
    switch ($match._tag) {
      case "RRef": {
        const { base: i } = $match;
        return _Option_flatMap(
          (rec: { fields: B[]; labels: C[] } & D) =>
            _Option_map(
              (jl: [number, C]) => (([j, ,]: [number, C]) => _tuple(i, j))(jl),
              _Array_find(
                (jl: [number, C]) =>
                  (([j, l]: [number, C]) =>
                    eq(l, label) && eq(_Array_get(j, rec.fields), Some(field) as Option<B>))(jl),
                indexed(rec.labels),
              ),
            ),
          _Option_flatMap((k: A) => _Map_get(k, tys.recs), _Map_get(i, tys.names)),
        );
      }
      default: {
        return None as Option<[number, number]>;
      }
    }
  },
);
const inlineOp: <A, B, C>(
  modName: string,
  ps: WasmXPos[],
  r: WasmXPos,
  tys: { recs: Map<A, { fields: WasmRep[]; labels: string[] } & B>; names: Map<number, A> } & C,
) => Option<number[]> = _curry(
  4,
  <A, B, C>(
    modName: string,
    ps: WasmXPos[],
    r: WasmXPos,
    tys: { recs: Map<A, { fields: WasmRep[]; labels: string[] } & B>; names: Map<number, A> } & C,
  ) => {
    const label: string = _Str_slice(10, _Str_length(modName), modName);
    return ((_v) =>
      _v[0] === true && _v[2].length === 1 && _v[2][0]._tag === "XRep" && _v[3]._tag === "XRep"
        ? (([, , [{ rep: rcv }], { rep: f }]) =>
            _Option_map(
              (ij: [number, number]) => (([i, j]: [number, number]) => structGet(i, j))(ij),
              recField(tys, rcv, label, f),
            ))(
            _v as [
              [boolean, boolean, WasmXPos[], WasmXPos][0],
              [boolean, boolean, WasmXPos[], WasmXPos][1],
              [Extract<[boolean, boolean, WasmXPos[], WasmXPos][2][number], { _tag: "XRep" }>],
              Extract<[boolean, boolean, WasmXPos[], WasmXPos][3], { _tag: "XRep" }>,
            ],
          )
        : _v[1] === true &&
            _v[2].length === 2 &&
            _v[2][0]._tag === "XRep" &&
            _v[2][1]._tag === "XRep" &&
            _v[3]._tag === "XUnit"
          ? (([, , [{ rep: rcv }, { rep: f }]]) =>
              _Option_map(
                (ij: [number, number]) =>
                  (([i, j]: [number, number]) => concat(concat([251, 5], uleb(i)), uleb(j)))(ij),
                recField(tys, rcv, label, f),
              ))(
              _v as [
                [boolean, boolean, WasmXPos[], WasmXPos][0],
                [boolean, boolean, WasmXPos[], WasmXPos][1],
                [
                  Extract<[boolean, boolean, WasmXPos[], WasmXPos][2][number], { _tag: "XRep" }>,
                  Extract<[boolean, boolean, WasmXPos[], WasmXPos][2][number], { _tag: "XRep" }>,
                ],
                Extract<[boolean, boolean, WasmXPos[], WasmXPos][3], { _tag: "XUnit" }>,
              ],
            )
          : (None as Option<number[]>))(
      _tuple(_Str_startsWith("mochi:get:", modName), _Str_startsWith("mochi:set:", modName), ps, r),
    );
  },
);
const externOf: <A>(
  name: string,
  modName: string,
  imported: string,
  env: Map<string, Scheme>,
  tys: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  sp: SpanAt,
) => Result<
  {
    name: string;
    params: WasmXPos[];
    result: WasmXPos;
    sig: WasmSig;
    imp: Option<WasmImport>;
    op: number[];
    val: Option<WasmImport>;
  },
  PErr[]
> = _curry(
  6,
  <A>(
    name: string,
    modName: string,
    imported: string,
    env: Map<string, Scheme>,
    tys: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    sp: SpanAt,
  ) => {
    const n: number = _Option_mapOr(0, (sc: Scheme) => arity(sc.ty), _Map_get(name, env));
    const pos: Option<[WasmXPos[], WasmXPos]> = _Option_flatMap(
      (sc: Scheme) =>
        _Option_flatMap(
          (ps: WasmXPos[]) =>
            _Option_map((r: WasmXPos) => _tuple(ps, r), xPos(resultOf(sc.ty), tys)),
          _Option_flatMap(
            (ps: Ty[]) => allSome(map((p: Ty) => xPos(p, tys), ps)),
            paramTys(sc.ty, n),
          ),
        ),
      _Map_get(name, env),
    );
    const converts: (a: WasmSig) => boolean = (x: WasmSig) =>
      (!isRef(x.result) && _Option_isNone(_Array_find(isRef, x.params))) ||
      _Option_isSome(bndReach(tys, x));
    return _Option_isNone(utf8(modName)) || _Option_isNone(utf8(imported))
      ? (unsupported(`extern '${name}' with a lone surrogate in its module or name`, sp) as Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >)
      : ((_v) =>
          _v._tag === "Some" &&
          _v.value[0].length === 0 &&
          _v.value[1]._tag === "XRep" &&
          (({ value: [, { rep: r }] }) =>
            r._tag !== "RNever" && converts(xSig([] as WasmXPos[], XRep(r))))(
            _v as Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }> & {
              value: [
                Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>["value"][0],
                Extract<
                  Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>["value"][1],
                  { _tag: "XRep" }
                >,
              ];
            },
          )
            ? (({ value: [, { rep: r }] }) =>
                Ok({
                  name: name,
                  params: [] as WasmXPos[],
                  result: XRep(r),
                  sig: xSig([] as WasmXPos[], XRep(r)),
                  imp: None as Option<WasmImport>,
                  op: [] as number[],
                  val: Some({
                    name: imported,
                    module: modName,
                    ty: valType(jsParam(r)),
                  }) as Option<WasmImport>,
                }) as Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<WasmImport>;
                    op: number[];
                    val: Option<WasmImport>;
                  },
                  PErr[]
                >)(
                _v as Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }> & {
                  value: [
                    Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>["value"][0],
                    Extract<
                      Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>["value"][1],
                      { _tag: "XRep" }
                    >,
                  ];
                },
              )
            : _v._tag === "Some" &&
                (({ value: [ps, r] }) => n > 0 && !eq(r, XRep(RNever as WasmRep)))(
                  _v as Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>,
                )
              ? (({ value: [ps, r] }) =>
                  ((_v) =>
                    _v._tag === "Some"
                      ? (({ value: op }) =>
                          Ok({
                            name: name,
                            params: ps,
                            result: r,
                            sig: xSig(ps, r),
                            imp: None as Option<WasmImport>,
                            op: op,
                            val: None as Option<WasmImport>,
                          }) as Result<
                            {
                              name: string;
                              params: WasmXPos[];
                              result: WasmXPos;
                              sig: WasmSig;
                              imp: Option<WasmImport>;
                              op: number[];
                              val: Option<WasmImport>;
                            },
                            PErr[]
                          >)(_v)
                      : _v._tag === "None" && converts(xSig(ps, r))
                        ? (Ok({
                            name: name,
                            params: ps,
                            result: r,
                            sig: xSig(ps, r),
                            imp: Some({
                              name: imported,
                              module: modName,
                              ty: concat(
                                concat(
                                  [96],
                                  vec(
                                    _Array_flatMap((p: WasmXPos) => {
                                      const $match = p;
                                      switch ($match._tag) {
                                        case "XRep": {
                                          const { rep: x } = $match;
                                          return [valType(jsParam(x))];
                                        }
                                        case "XUnit": {
                                          return [] as number[][];
                                        }
                                        case "XAny": {
                                          return [[111]];
                                        }
                                        default: {
                                          throw new Error("non-exhaustive match");
                                        }
                                      }
                                    }, ps),
                                  ),
                                ),
                                ((_v) =>
                                  _v._tag === "XRep"
                                    ? (({ rep: x }) => concat([1], valType(outerRep(x))))(_v)
                                    : _v._tag === "XUnit"
                                      ? [0]
                                      : _v._tag === "XAny"
                                        ? [1, 111]
                                        : (() => {
                                            throw new Error("non-exhaustive match");
                                          })())(r),
                              ),
                            }) as Option<WasmImport>,
                            op: [] as number[],
                            val: None as Option<WasmImport>,
                          }) as Result<
                            {
                              name: string;
                              params: WasmXPos[];
                              result: WasmXPos;
                              sig: WasmSig;
                              imp: Option<WasmImport>;
                              op: number[];
                              val: Option<WasmImport>;
                            },
                            PErr[]
                          >)
                        : _v._tag === "None"
                          ? (unsupported(
                              `type of extern '${name}' (a function whose records, variants and arrays convert to JS values)`,
                              sp,
                            ) as Result<
                              {
                                name: string;
                                params: WasmXPos[];
                                result: WasmXPos;
                                sig: WasmSig;
                                imp: Option<WasmImport>;
                                op: number[];
                                val: Option<WasmImport>;
                              },
                              PErr[]
                            >)
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(inlineOp(modName, ps, r, tys)))(
                  _v as Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>,
                )
              : (unsupported(
                  `type of extern '${name}' (a function whose records, variants and arrays convert to JS values)`,
                  sp,
                ) as Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<WasmImport>;
                    op: number[];
                    val: Option<WasmImport>;
                  },
                  PErr[]
                >))(pos);
  },
);
const strName: (v: string) => number[] = (v: string) =>
  vec(map((b: number) => [b], _Option_unwrapOr([] as number[], utf8(v))));
const strConst = (ctx: WasmCtx, v: string): Option<number[]> =>
  _Option_map((g: number) => concat([35], uleb(g)), _Map_get(v, ctx.strs));
const mathOp: (name: string) => Option<number> = (name: string) =>
  ((_v) =>
    _v === "floor"
      ? (Some(156) as Option<number>)
      : _v === "ceil"
        ? (Some(155) as Option<number>)
        : _v === "abs"
          ? (Some(153) as Option<number>)
          : (None as Option<number>))(name);
const ctorAt = (ctx: WasmCtx, name: string, rep: WasmRep): Option<WasmCtor> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: b } = $match;
      return _Option_match(
        _Option_flatMap((k: string) => _Map_get(`${name}@${k}`, ctx.ctors), _Map_get(b, ctx.names)),
        () =>
          ((_v) =>
            _v._tag === "Some" && (({ value: c }) => c.base === b)(_v)
              ? (({ value: c }) => Some(c) as Option<WasmCtor>)(_v)
              : (None as Option<WasmCtor>))(_Map_get(name, ctx.ctors)),
        (c) => Some(c) as Option<WasmCtor>,
      );
    }
    default: {
      return None as Option<WasmCtor>;
    }
  }
};
const repAt = (ctx: WasmCtx, sp: SpanAt): WasmRep =>
  _Option_unwrapOr(
    RNever as WasmRep,
    _Option_flatMap((t: Ty) => repOf$(t, ctx.bases), _Map_get(spanKey(sp), ctx.tys)),
  );
const newCtor = (c: WasmCtor, payload: number[], extra: WasmRep[]): WasmGen => ({
  code: concat(concat(concat([65], sleb(c.tag)), payload), structNew(c.idx)),
  rep: RRef(c.base),
  extra: extra,
});
const callOp = (ctx: WasmCtx, f: WasmFn): number[] =>
  concat([tailTo(ctx, f.sig.result) ? 18 : 16], uleb(f.index));
const tailTo = (ctx: WasmCtx, rep: WasmRep): boolean =>
  ctx.tail && (eq(rep, ctx.ret) || rep._tag === "RNever");
const InlineOp = (op: string): Inline => ({ _tag: "InlineOp", op });
const InlineCall = (to: string): Inline => ({ _tag: "InlineCall", to });
const helperStem: (name: string) => string = (name: string) =>
  _Str_startsWith("__wasm_", name)
    ? _Option_unwrapOr(name, _Array_head(_Str_split("#", name)))
    : name;
const collRoots: (fns: WasmFn[]) => Map<number, number> = (fns: WasmFn[]) => {
  const pick: (a: string[]) => [number, number][] = (stems: string[]) =>
    _Array_flatMap(
      (f: WasmFn) =>
        ((_v) =>
          _v.length === 1 &&
          _v[0]._tag === "RRef" &&
          (([{ base: i }]) => _Array_contains(helperStem(f.name), stems))(
            _v as [Extract<WasmRep[][number], { _tag: "RRef" }>],
          )
            ? (([{ base: i }]) => [_tuple(i, f.index)])(
                _v as [Extract<WasmRep[][number], { _tag: "RRef" }>],
              )
            : ([] as [number, number][]))(f.sig.params),
      fns,
    );
  return _Map_fromEntries(
    concat(
      pick(["__wasm_setRoot", "__wasm_mapRoot"]),
      pick(["__wasm_setDense", "__wasm_mapDense"]),
    ),
  );
};
const rootCall = (roots: Map<number, number>, i: number): number[] =>
  _Option_match(
    _Map_get(i, roots),
    () => [] as number[],
    (f) => concat([16], uleb(f)),
  );
const inlineCalls: Map<string, [number, Inline]> = new Map([
  ["__wasm_add", _tuple(2, InlineOp("add"))],
  ["__wasm_sub", _tuple(2, InlineOp("sub"))],
  ["__wasm_mul", _tuple(2, InlineOp("mul"))],
  ["__wasm_div", _tuple(2, InlineOp("div"))],
  ["__wasm_mod", _tuple(2, InlineOp("mod"))],
  ["__wasm_ltv", _tuple(2, InlineOp("lt"))],
  ["__wasm_gt", _tuple(2, InlineOp("gt"))],
  ["__wasm_lte", _tuple(2, InlineOp("lte"))],
  ["__wasm_gte", _tuple(2, InlineOp("gte"))],
  ["__wasm_eqv", _tuple(2, InlineOp("eq"))],
  ["__wasm_concatv", _tuple(2, InlineOp("concat"))],
  ["__wasm_negate", _tuple(1, InlineOp("negate"))],
  ["__wasm_not", _tuple(1, InlineOp("not"))],
  ["__wasm_sqrt", _tuple(1, InlineCall("__wasm_fsqrt"))],
  ["__wasm_min", _tuple(2, InlineCall("__wasm_fmin"))],
  ["__wasm_max", _tuple(2, InlineCall("__wasm_fmax"))],
  ["__wasm_pow", _tuple(2, InlineCall("__wasm_fpow"))],
  ["__wasm_hypot", _tuple(2, InlineCall("__wasm_fhypot"))],
  ["__wasm_abs", _tuple(1, InlineCall("prelude:abs"))],
  ["__wasm_floor", _tuple(1, InlineCall("prelude:floor"))],
  ["__wasm_ceil", _tuple(1, InlineCall("prelude:ceil"))],
  ["__wasm_compare", _tuple(2, InlineCall("prelude:compare"))],
]);
const genCond = (ctx: WasmCtx, c: Expr, extra: WasmRep[]): Result<WasmGen, PErr[]> =>
  _Result_map(
    (g: WasmGen) => fitTo(ctx, g, RI32 as WasmRep),
    gen({ ...ctx, tail: false }, c, extra),
  );
const genOp = (
  ctx: WasmCtx,
  op: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v[0] === "and" && _v[1].length === 2
      ? (([, [a, b]]) =>
          ((ga: Result<WasmGen, PErr[]>) =>
            ((gb: Result<WasmGen, PErr[]>) =>
              both(
                ga,
                gb,
                _curry(2, (x: WasmGen, y: WasmGen) => ({
                  code: concat(concat(concat(x.code, [4, 127]), y.code), [5, 65, 0, 11]),
                  rep: RI32 as WasmRep,
                  extra: y.extra,
                })),
              ))(genCond({ ...ctx, depth: ctx.depth + 1 }, b, extraOr(ga, extra))))(
            genCond(ctx, a, extra),
          ))(_v)
      : _v[0] === "or" && _v[1].length === 2
        ? (([, [a, b]]) =>
            ((ga: Result<WasmGen, PErr[]>) =>
              ((gb: Result<WasmGen, PErr[]>) =>
                both(
                  ga,
                  gb,
                  _curry(2, (x: WasmGen, y: WasmGen) => ({
                    code: concat(concat(concat(x.code, [4, 127, 65, 1, 5]), y.code), [11]),
                    rep: RI32 as WasmRep,
                    extra: y.extra,
                  })),
                ))(genCond({ ...ctx, depth: ctx.depth + 1 }, b, extraOr(ga, extra))))(
              genCond(ctx, a, extra),
            ))(_v)
        : _v[0] === "negate" && _v[1].length === 1
          ? (([, [a]]) =>
              _Result_flatMap(
                (ga) =>
                  Ok({
                    code: concat(ga.code, [154]),
                    rep: RF64 as WasmRep,
                    extra: ga.extra,
                  }) as Result<WasmGen, PErr[]>,
                gen({ ...ctx, tail: false }, a, extra),
              ))(_v)
          : _v[0] === "not" && _v[1].length === 1
            ? (([, [a]]) =>
                _Result_flatMap(
                  (ga) =>
                    Ok({
                      code: concat(ga.code, [69]),
                      rep: RI32 as WasmRep,
                      extra: ga.extra,
                    }) as Result<WasmGen, PErr[]>,
                  gen({ ...ctx, tail: false }, a, extra),
                ))(_v)
            : _v[0] === "mod" && _v[1].length === 2
              ? _Result_flatMap(
                  (s) =>
                    _Option_match(
                      _Map_get("floorMod", ctx.rt),
                      () =>
                        unsupported("operator 'mod' (runtime helper missing)", sp) as Result<
                          WasmGen,
                          PErr[]
                        >,
                      (f) =>
                        Ok({
                          code: concat(flat(s.codes), callOp(ctx, f)),
                          rep: RF64 as WasmRep,
                          extra: s.extra,
                        }) as Result<WasmGen, PErr[]>,
                    ),
                  genSeq(ctx, args, extra),
                )
              : _v[0] === "concat" && _v[1].length === 2
                ? _Result_flatMap(
                    (s) =>
                      ((rep: WasmRep) =>
                        ((_v) =>
                          _v[0].length === 2 && _v[1]._tag === "Some"
                            ? (([[ca, cb], { value: a }]) =>
                                Ok(concatArrs(ctx, a, ca, cb, s.extra)) as Result<WasmGen, PErr[]>)(
                                _v as [
                                  [number[][], Option<WasmArr>][0],
                                  Extract<[number[][], Option<WasmArr>][1], { _tag: "Some" }>,
                                ],
                              )
                            : rep._tag === "RStr"
                              ? strCall(
                                  ctx,
                                  "concat",
                                  flat(s.codes),
                                  [] as number[],
                                  RStr as WasmRep,
                                  s.extra,
                                  sp,
                                )
                              : (unsupported(
                                  "operator 'concat' (only on arrays and strings)",
                                  sp,
                                ) as Result<WasmGen, PErr[]>))(_tuple(s.codes, arrOf(ctx, rep))))(
                        reduce(join, RNever as WasmRep, s.reps),
                      ),
                    genSeq(ctx, args, extra),
                  )
                : _v[0] === "eq" && _v[1].length === 2 && argsRep(ctx, args)._tag === "RStr"
                  ? _Result_flatMap(
                      (s) =>
                        strCall(
                          ctx,
                          "equals",
                          flat(s.codes),
                          [] as number[],
                          RI32 as WasmRep,
                          s.extra,
                          sp,
                        ),
                      genSeq(ctx, args, extra),
                    )
                  : _v[0] === "eq" && _v[1].length === 2 && isRef(argsRep(ctx, args))
                    ? _Result_flatMap(
                        (s0) =>
                          ((s: WasmSeq) =>
                            ((_v) =>
                              _v._tag === "RRef" && (({ base: i }) => _Map_has(i, ctx.eqs))(_v)
                                ? (({ base: i }) =>
                                    Ok({
                                      code: concat(
                                        concat(flat(s.codes), [16]),
                                        uleb(_Option_unwrapOr(0, _Map_get(i, ctx.eqs))),
                                      ),
                                      rep: RI32 as WasmRep,
                                      extra: s.extra,
                                    }) as Result<WasmGen, PErr[]>)(_v)
                                : (unsupported(
                                    "operator 'eq' on this type (not on functions, or a type that may hold one)",
                                    sp,
                                  ) as Result<WasmGen, PErr[]>))(
                              reduce(join, RNever as WasmRep, s.reps),
                            ))(fitPair(ctx, s0)),
                        genSeq(ctx, args, extra),
                      )
                    : _v[1].length === 2
                      ? _Result_flatMap(
                          (s) =>
                            ((_v) =>
                              _v._tag === "Some"
                                ? (({ value: [code, rep] }) =>
                                    Ok({
                                      code: concat(flat(s.codes), [code]),
                                      rep: rep,
                                      extra: s.extra,
                                    }) as Result<WasmGen, PErr[]>)(
                                    _v as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>,
                                  )
                                : _v._tag === "None"
                                  ? (unsupported(`operator '${op}'`, sp) as Result<WasmGen, PErr[]>)
                                  : (() => {
                                      throw new Error("non-exhaustive match");
                                    })())(
                              binOp(op, orF64(reduce(join, RNever as WasmRep, s.reps))),
                            ),
                          genSeq(ctx, args, extra),
                        )
                      : (unsupported(`operator '${op}'`, sp) as Result<WasmGen, PErr[]>))(
    _tuple(op, args),
  );
const mixedUse = (ctx: WasmCtx, f: string, tag: Option<string>, args: Expr[]): boolean => {
  const prelude: Option<string> = unprelude(f);
  const name: string = _Option_unwrapOr(f, prelude);
  const builtin: boolean =
    _Option_isSome(prelude) || !(isBound(ctx, name) || _Map_has(name, ctx.externs));
  const checked: boolean = eq(tag, Some("op") as Option<string>)
    ? name !== "and" && name !== "or"
    : (name === "compare" || name === "show") && builtin;
  return checked && _Option_isSome(_Array_find((a: Expr) => mixedAt(ctx, a), args));
};
const genMixed = (
  ctx: WasmCtx,
  name: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const host: (a: string, b: WasmRep) => Result<WasmGen, PErr[]> = _curry(2, (imp: string, rep) =>
    _Result_flatMap(
      (s) =>
        ((codes: number[][]) =>
          _Option_match(
            _Map_get(imp, ctx.imports),
            () => unsupported(`'${name}' on a union (import missing)`, sp),
            (i) =>
              Ok({ code: concat(concat(flat(codes), [16]), uleb(i)), rep: rep, extra: s.extra }),
          ))(
          map(
            (ic: [number, number[]]) =>
              (([i, c]: [number, number[]]) => {
                const r: WasmRep = _Option_unwrapOr(RStr as WasmRep, _Array_get(i, s.reps));
                return fitUnion(ctx, { code: c, rep: r, extra: s.extra }, RStr as WasmRep).code;
              })(ic),
            indexed(s.codes),
          ),
        ),
      genSeq(ctx, args, extra),
    ),
  );
  return ((_v) =>
    _v[0] === "eq" && _v[1].length === 2
      ? host("eqAny", RI32 as WasmRep)
      : _v[0] === "compare" && _v[1].length === 2
        ? _Result_map(
            (g: WasmGen) => ({ ...g, code: concat(g.code, [183]), rep: RF64 as WasmRep }),
            host("compareAny", RI32 as WasmRep),
          )
        : _v[0] === "show" && _v[1].length === 1
          ? host("show", RStr as WasmRep)
          : (unsupported(`'${name}' on a union of more than one base type`, sp) as Result<
              WasmGen,
              PErr[]
            >))(_tuple(name, args));
};
const mixedAt = (ctx: WasmCtx, e: Expr): boolean =>
  _Option_exists(
    (t: Ty) =>
      ((_v) =>
        _v._tag === "TyOneOf"
          ? (({ members: ms }) => jsUnion(ms))(_v)
          : _v._tag === "TyCon" && _v.name === "$host" && _v.args.length === 0
            ? true
            : false)(t),
    _Map_get(spanKey(exprSpan(e)), ctx.tys),
  );
const isBound = (ctx: WasmCtx, name: string): boolean =>
  _Map_has(name, ctx.scope) ||
  _Map_has(name, ctx.fns) ||
  _Map_has(name, ctx.globals) ||
  _Set_has(name, ctx.failed);
const argsRep = (ctx: WasmCtx, args: Expr[]): WasmRep =>
  reduce(
    join,
    RNever as WasmRep,
    map((a: Expr) => repAt(ctx, exprSpan(a)), args),
  );
const genCall = (
  ctx: WasmCtx,
  spelled: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const s: Result<WasmSeq, PErr[]> = genSeq(ctx, args, extra);
  const prelude: Option<string> = unprelude(spelled);
  const name: string = _Option_unwrapOr(spelled, prelude);
  const bound: boolean = _Option_isNone(prelude) && isBound(ctx, name);
  return ((_v) =>
    _v._tag === "None" && !bound && _Option_isNone(prelude) && _Map_has(name, ctx.externs)
      ? _Result_flatMap((ok: WasmSeq) => externCall(ctx, name, ok, sp), s)
      : _v._tag === "None" && !bound && name === "compare" && length(args) === 2
        ? _Result_flatMap(
            (ok: WasmSeq) =>
              ((_v) =>
                _v.length === 2 && _v[0]._tag === "RF64" && _v[1]._tag === "RF64"
                  ? ((slot: number) =>
                      ((both: number[]) =>
                        Ok({
                          code: concat(
                            concat(
                              concat(
                                concat(
                                  concat(concat(flat(ok.codes), set(slot + 1)), set(slot)),
                                  both,
                                ),
                                [100],
                              ),
                              both,
                            ),
                            [99, 107, 183],
                          ),
                          rep: RF64 as WasmRep,
                          extra: concat(ok.extra, [RF64 as WasmRep, RF64 as WasmRep]),
                        }) as Result<WasmGen, PErr[]>)(concat(get(slot), get(slot + 1))))(
                      ctx.base + length(ok.extra),
                    )
                  : _v.length === 2 && _v[0]._tag === "RStr" && _v[1]._tag === "RStr"
                    ? strCall(ctx, "compare", flat(ok.codes), [183], RF64 as WasmRep, ok.extra, sp)
                    : _v.length === 2 && _v[0]._tag === "RUnit" && _v[1]._tag === "RUnit"
                      ? (Ok({
                          code: concat(concat(flat(ok.codes), [26, 26, 68]), f64Bytes(0)),
                          rep: RF64 as WasmRep,
                          extra: ok.extra,
                        }) as Result<WasmGen, PErr[]>)
                      : _v.length === 2 && _v[0]._tag === "RI32" && _v[1]._tag === "RI32"
                        ? ((slot: number) =>
                            ((both: number[]) =>
                              Ok({
                                code: concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(concat(flat(ok.codes), set(slot + 1)), set(slot)),
                                        both,
                                      ),
                                      [75],
                                    ),
                                    both,
                                  ),
                                  [73, 107, 183],
                                ),
                                rep: RF64 as WasmRep,
                                extra: concat(ok.extra, [RI32 as WasmRep, RI32 as WasmRep]),
                              }) as Result<WasmGen, PErr[]>)(concat(get(slot), get(slot + 1))))(
                            ctx.base + length(ok.extra),
                          )
                        : _v.length === 2 &&
                            _v[0]._tag === "RRef" &&
                            _v[1]._tag === "RRef" &&
                            (([{ base: i }, { base: j }]) => i === j && _Map_has(i, ctx.cmps))(
                              _v as [
                                Extract<WasmRep[][number], { _tag: "RRef" }>,
                                Extract<WasmRep[][number], { _tag: "RRef" }>,
                              ],
                            )
                          ? (([{ base: i }, { base: j }]) =>
                              Ok({
                                code: concat(
                                  concat(
                                    concat(flat(ok.codes), [16]),
                                    uleb(_Option_unwrapOr(0, _Map_get(i, ctx.cmps))),
                                  ),
                                  [183],
                                ),
                                rep: RF64 as WasmRep,
                                extra: ok.extra,
                              }) as Result<WasmGen, PErr[]>)(
                              _v as [
                                Extract<WasmRep[][number], { _tag: "RRef" }>,
                                Extract<WasmRep[][number], { _tag: "RRef" }>,
                              ],
                            )
                          : ((reps) => _Array_contains(RNever as WasmRep, reps))(_v)
                            ? ((reps) =>
                                Ok({
                                  code: concat(flat(ok.codes), [0]),
                                  rep: RNever as WasmRep,
                                  extra: ok.extra,
                                }) as Result<WasmGen, PErr[]>)(_v)
                            : (unsupported(
                                "call to 'compare' (not on functions, or a type that may hold one)",
                                sp,
                              ) as Result<WasmGen, PErr[]>))(ok.reps),
            _Result_map((s0: WasmSeq) => fitPair(ctx, s0), s),
          )
        : _v._tag === "None" && !bound && name === "show"
          ? _Result_flatMap(
              (ok: WasmSeq) =>
                ((_v) =>
                  _v.length === 1 &&
                  _v[0]._tag === "RRef" &&
                  (([{ base: i }]) => _Map_has(i, ctx.shows))(
                    _v as [Extract<WasmRep[][number], { _tag: "RRef" }>],
                  )
                    ? (([{ base: i }]) =>
                        Ok({
                          code: concat(
                            concat(flat(ok.codes), [16]),
                            uleb(_Option_unwrapOr(0, _Map_get(i, ctx.shows))),
                          ),
                          rep: RStr as WasmRep,
                          extra: ok.extra,
                        }) as Result<WasmGen, PErr[]>)(
                        _v as [Extract<WasmRep[][number], { _tag: "RRef" }>],
                      )
                    : _v.length === 1 && _v[0]._tag === "RNever"
                      ? (Ok({
                          code: concat(flat(ok.codes), [0]),
                          rep: RNever as WasmRep,
                          extra: ok.extra,
                        }) as Result<WasmGen, PErr[]>)
                      : (unsupported(
                          `show of this type (not a function, a \`Dict\`, or a record with an optional field or more than ${show(maxOrd)} fields)`,
                          sp,
                        ) as Result<WasmGen, PErr[]>))(ok.reps),
              s,
            )
          : _v._tag === "None" && !bound && _Str_startsWith("__wasm_", name)
            ? _Result_flatMap((ok: WasmSeq) => genIntrinsic(ctx, name, ok, sp), s)
            : _v._tag === "None" && !bound && _Option_isSome(mathOp(name)) && length(args) === 1
              ? _Result_flatMap(
                  (ok: WasmSeq) =>
                    ((_v) =>
                      _v[0]._tag === "Some" && _v[1].length === 1 && _v[1][0]._tag === "RF64"
                        ? (([{ value: op }]) =>
                            Ok({
                              code: concat(flat(ok.codes), [op]),
                              rep: RF64 as WasmRep,
                              extra: ok.extra,
                            }) as Result<WasmGen, PErr[]>)(
                            _v as [
                              Extract<[Option<number>, WasmRep[]][0], { _tag: "Some" }>,
                              [Extract<[Option<number>, WasmRep[]][1][number], { _tag: "RF64" }>],
                            ],
                          )
                        : _v[0]._tag === "Some" && _v[1].length === 1 && _v[1][0]._tag === "RNever"
                          ? (Ok({
                              code: concat(flat(ok.codes), [0]),
                              rep: RNever as WasmRep,
                              extra: ok.extra,
                            }) as Result<WasmGen, PErr[]>)
                          : (unsupported(`call to '${name}' (only on a number)`, sp) as Result<
                              WasmGen,
                              PErr[]
                            >))(_tuple(mathOp(name), ok.reps)),
                  s,
                )
              : _v._tag === "Some" && (({ value: c }) => length(args) === length(c.fields))(_v)
                ? (({ value: c }) =>
                    _Result_map((ok: WasmSeq) => {
                      const fit: WasmSeq = fitSeq(ctx, ok, c.fields);
                      return newCtor(c, flat(fit.codes), fit.extra);
                    }, s))(_v)
                : _v._tag === "Some"
                  ? (Err(
                      concat(
                        unsupportedAt(`partial application of constructor '${name}'`, sp),
                        errsOf(s),
                      ),
                    ) as Result<WasmGen, PErr[]>)
                  : _v._tag === "None" && _Option_isSome(prelude)
                    ? (Err(concat(unsupportedAt(`call to '${name}'`, sp), errsOf(s))) as Result<
                        WasmGen,
                        PErr[]
                      >)
                    : _v._tag === "None"
                      ? genFnCall(ctx, name, args, s, sp)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(
    bound ? (None as Option<WasmCtor>) : ctorAt(ctx, name, repAt(ctx, sp)),
  );
};
const genFnCall: <A, B>(
  ctx: WasmCtx,
  name: string,
  args: A[],
  s: Result<{ reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B, PErr[]>,
  sp: SpanAt,
) => Result<WasmGen, PErr[]> = _curry(
  5,
  <A, B>(
    ctx: WasmCtx,
    name: string,
    args: A[],
    s: Result<{ reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B, PErr[]>,
    sp: SpanAt,
  ) =>
    _Option_match(
      _Map_get(name, ctx.scope),
      () =>
        _Option_match(
          _Map_get(name, ctx.fns),
          () =>
            _Option_match(
              _Map_get(name, ctx.globals),
              () =>
                Err(
                  concat(
                    _Set_has(name, ctx.failed)
                      ? ([] as PErr[])
                      : unsupportedAt(
                          `call to '${name}' (only functions of this module and closures)`,
                          sp,
                        ),
                    errsOf(s),
                  ),
                ) as Result<WasmGen, PErr[]>,
              (g) =>
                _Result_flatMap(
                  (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
                    applyAll(ctx, globalGet(g), g.rep, ok, sp),
                  s,
                ),
            ),
          (f) => {
            const n: number = length(f.sig.params);
            return ((_v) =>
              _v._tag === "Ok" && (({ value: ok }) => length(args) < n)(_v)
                ? (({ value: ok }) => genPap(ctx, f, ok, sp))(_v)
                : _v._tag === "Ok" && (({ value: ok }) => length(args) === n)(_v)
                  ? (({ value: ok }) =>
                      Ok({
                        code: concat(flat(ok.codes), callOp(ctx, f)),
                        rep: f.sig.result,
                        extra: ok.extra,
                      }) as Result<WasmGen, PErr[]>)(_v)
                  : _v._tag === "Ok"
                    ? (({ value: ok }) =>
                        ((rest: { code: number[]; gets: number[][]; extra: WasmRep[] }) =>
                          genApply(
                            ctx,
                            concat(
                              concat(concat(flat(_Array_take(n, ok.codes)), rest.code), [16]),
                              uleb(f.index),
                            ),
                            f.sig.result,
                            rest.gets,
                            rest.extra,
                            sp,
                          ))(
                          stash(ctx, _Array_drop(n, ok.codes), _Array_drop(n, ok.reps), ok.extra),
                        ))(_v)
                    : _v._tag === "Err"
                      ? (({ error: es }) => Err(es) as Result<WasmGen, PErr[]>)(_v)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(
              _Result_map(
                (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
                  fitSeq(ctx, ok, concat(f.sig.params, paramsOf(ctx, f.sig.result))),
                s,
              ),
            );
          },
        ),
      (l) =>
        _Result_flatMap(
          (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
            applyAll(ctx, concat([32], uleb(l.slot)), l.rep, ok, sp),
          s,
        ),
    ),
);
const genPap: <B>(
  ctx: WasmCtx,
  f: WasmFn,
  s: { codes: number[][]; extra: WasmRep[] } & B,
  sp: SpanAt,
) => Result<WasmGen, PErr[]> = _curry(
  4,
  <B>(ctx: WasmCtx, f: WasmFn, s: { codes: number[][]; extra: WasmRep[] } & B, sp: SpanAt) => {
    const k: number = length(s.codes);
    return ((_v) =>
      _v._tag === "Some"
        ? (({ value: [stub, env, clo] }) =>
            Ok({
              code: concat(concat(concat([210], uleb(stub)), flat(s.codes)), structNew(env)),
              rep: RRef(clo),
              extra: s.extra,
            }) as Result<WasmGen, PErr[]>)(
            _v as Extract<Option<[number, number, number]>, { _tag: "Some" }>,
          )
        : _v._tag === "None"
          ? (unsupported(`'${f.name}' as a value`, sp) as Result<WasmGen, PErr[]>)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(
      _Option_flatMap(
        (p: WasmPap) =>
          ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: env }, { value: clo }]) =>
                  Some(_tuple(p.first + k, env, clo)) as Option<[number, number, number]>)(
                  _v as [
                    Extract<[Option<number>, Option<number>][0], { _tag: "Some" }>,
                    Extract<[Option<number>, Option<number>][1], { _tag: "Some" }>,
                  ],
                )
              : (None as Option<[number, number, number]>))(
            _tuple(_Array_get(k, p.envs), _Array_get(k, p.clos)),
          ),
        _Map_get(f.name, ctx.paps),
      ),
    );
  },
);
const stash = (
  ctx: WasmCtx,
  codes: number[][],
  reps: WasmRep[],
  extra: WasmRep[],
): { code: number[]; gets: number[][]; extra: WasmRep[] } => {
  const slots: number[] = map((i: number) => ctx.base + length(extra) + i, upTo(length(codes)));
  return {
    code: concat(flat(codes), setAll(slots)),
    gets: map((sl: number) => concat([32], uleb(sl)), slots),
    extra: concat(extra, reps),
  };
};
const applyAll: <A>(
  ctx: WasmCtx,
  code: number[],
  rep: WasmRep,
  s0: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & A,
  sp: SpanAt,
) => Result<WasmGen, PErr[]> = _curry(
  5,
  <A>(
    ctx: WasmCtx,
    code: number[],
    rep: WasmRep,
    s0: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & A,
    sp: SpanAt,
  ) => {
    const s: WasmSeq = fitSeq(ctx, s0, paramsOf(ctx, rep));
    return length(s.codes) < 2
      ? genApply(ctx, code, rep, s.codes, s.extra, sp)
      : ((st: { code: number[]; gets: number[][]; extra: WasmRep[] }) =>
          genApply(ctx, concat(code, st.code), rep, st.gets, st.extra, sp))(
          stash(ctx, s.codes, s.reps, s.extra),
        );
  },
);
const genApply = (
  ctx: WasmCtx,
  code: number[],
  rep: WasmRep,
  args: number[][],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  let i: number = 0;
  let acc: WasmGen = { code: code, rep: rep, extra: extra };
  while (true) {
    {
      const $loopMatch = _Array_get(i, args);
      if ($loopMatch._tag === "None") {
        return Ok(acc) as Result<WasmGen, PErr[]>;
      }
      if ($loopMatch._tag === "Some") {
        const { value: arg } = $loopMatch;
        const _step = ((_v) =>
          _v._tag === "Some"
            ? (({ value: a }) =>
                ((slot: number) =>
                  ((last: boolean) =>
                    _recur(i + 1, {
                      code: concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(concat(concat(acc.code, [33]), uleb(slot)), [32]),
                                    uleb(slot),
                                  ),
                                  arg,
                                ),
                                [32],
                              ),
                              uleb(slot),
                            ),
                            structGet(a.clo, 0),
                          ),
                          [last && tailTo(ctx, a.result) ? 21 : 20],
                        ),
                        uleb(a.code),
                      ),
                      rep: a.result,
                      extra: concat(acc.extra, [acc.rep]),
                    }))(i === length(args) - 1))(ctx.base + length(acc.extra)))(_v)
            : _v._tag === "None" && acc.rep._tag === "RNever"
              ? _done(
                  Ok({
                    code: concat(acc.code, [0]),
                    rep: RNever as WasmRep,
                    extra: acc.extra,
                  }) as Result<WasmGen, PErr[]>,
                )
              : _v._tag === "None"
                ? _done(
                    unsupported("call of a value that is not a function", sp) as Result<
                      WasmGen,
                      PErr[]
                    >,
                  )
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(recOfArrow(ctx, acc.rep));
        if (_step._tag === "recur") {
          [i, acc] = _step.args;
          continue;
        }
        return _step.value;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const recOfArrow = (ctx: WasmCtx, rep: WasmRep): Option<WasmArrow> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, ctx.arrows);
    }
    default: {
      return None as Option<WasmArrow>;
    }
  }
};
const genLoop = (
  ctx: WasmCtx,
  params: LoopParam[],
  body: Expr,
  extra: WasmRep[],
): Result<WasmGen, PErr[]> => {
  const inits: Result<WasmSeq, PErr[]> = genSeq(
    ctx,
    map((p: LoopParam) => p.init, params),
    extra,
  );
  return (([ie, reps]: [WasmRep[], WasmRep[]]) => {
    const first: number = ctx.base + length(ie);
    return (([scope, slots]: [Map<string, WasmLocal>, number[]]) => {
      const label: number = ctx.depth + 1;
      const gb: Result<WasmGen, PErr[]> = gen(
        {
          ...ctx,
          scope: scope,
          depth: label,
          loopAt: Some({ label: label, slots: slots }) as Option<WasmLoop>,
        },
        body,
        concat(ie, reps),
      );
      return both(
        inits,
        gb,
        _curry(2, (s: WasmSeq, b: WasmGen) => ({
          code: concat(concat(flat(s.codes), setAll(slots)), block(3, b.rep, b.code)),
          rep: b.rep,
          extra: b.extra,
        })),
      );
    })(
      (() => {
        let i: number = 0;
        let scope: Map<string, WasmLocal> = ctx.scope;
        let slots: number[] = [] as number[];
        while (true) {
          const _step = ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: p }, { value: rep }]) =>
                  _recur(
                    i + 1,
                    _Map_set(p.name, { slot: first + i, rep: rep }, scope),
                    concat(slots, [first + i]),
                  ))(
                  _v as [
                    Extract<[Option<LoopParam>, Option<WasmRep>][0], { _tag: "Some" }>,
                    Extract<[Option<LoopParam>, Option<WasmRep>][1], { _tag: "Some" }>,
                  ],
                )
              : _done(_tuple(scope, slots)))(_tuple(_Array_get(i, params), _Array_get(i, reps)));
          if (_step._tag === "recur") {
            [i, scope, slots] = _step.args;
            continue;
          }
          return _step.value;
        }
      })(),
    );
  })(
    _Result_match(
      inits,
      () =>
        _tuple(
          extra,
          map((_: LoopParam) => RF64 as WasmRep, params),
        ),
      (s) => _tuple(s.extra, s.reps),
    ),
  );
};
const recOf = (ctx: WasmCtx, rep: WasmRep): Option<WasmRec> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Option_flatMap((k: string) => _Map_get(k, ctx.recs), _Map_get(i, ctx.names));
    }
    default: {
      return None as Option<WasmRec>;
    }
  }
};
const fitTo = (ctx: WasmCtx, g: WasmGen, target: WasmRep): WasmGen => {
  const slot: number = ctx.base + length(g.extra);
  return ((_v) =>
    _v[0]._tag === "Some" &&
    _v[1]._tag === "Some" &&
    (([{ value: a }, { value: b }]) => !eq(g.rep, target))(
      _v as [
        Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "Some" }>,
        Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
      ],
    )
      ? (([{ value: a }, { value: b }]) =>
          fitRec(ctx, g, a, b, slot, concat([33], uleb(slot)), concat(g.extra, [g.rep])))(
          _v as [
            Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "Some" }>,
            Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
          ],
        )
      : _v[0]._tag === "None" &&
          _v[1]._tag === "Some" &&
          (([, { value: b }]) => g.rep._tag === "RUnit")(
            _v as [
              Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "None" }>,
              Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
            ],
          )
        ? (([, { value: b }]) =>
            fitRec(
              ctx,
              g,
              { idx: 0, labels: [] as string[], fields: [] as WasmRep[], ord: false },
              b,
              slot,
              [26],
              g.extra,
            ))(
            _v as [
              Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "None" }>,
              Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
            ],
          )
        : fitUnion(ctx, g, target))(_tuple(recOf(ctx, g.rep), recOf(ctx, target)));
};
const fitUnion: <A>(
  ctx: WasmCtx,
  g: { code: number[]; rep: WasmRep } & A,
  target: WasmRep,
) => { code: number[]; rep: WasmRep } & A = _curry(
  3,
  <A>(ctx: WasmCtx, g: { code: number[]; rep: WasmRep } & A, target: WasmRep) => {
    const host = (n: string) =>
      _Option_mapOr(
        g,
        (i: number) => ({ ...g, code: concat(concat(g.code, [16]), uleb(i)), rep: target }),
        _Map_get(n, ctx.imports),
      );
    return ((_v) =>
      _v[0]._tag === "RF64" && _v[1]._tag === "RStr"
        ? host("boxNum")
        : _v[0]._tag === "RI32" && _v[1]._tag === "RStr"
          ? host("boxBool")
          : _v[0]._tag === "RUnit" && _v[1]._tag === "RStr"
            ? _Option_mapOr(
                g,
                (i: number) => ({
                  ...g,
                  code: concat(concat(g.code, [26, 16]), uleb(i)),
                  rep: target,
                }),
                _Map_get("unit", ctx.imports),
              )
            : _v[0]._tag === "RRef" && _v[1]._tag === "RStr"
              ? (([{ base: i }]) =>
                  _Option_mapOr(
                    { ...g, code: concat(g.code, [251, 27]), rep: RStr as WasmRep },
                    (c: number) => ({
                      ...g,
                      code: concat(concat(g.code, [16]), uleb(c)),
                      rep: RStr as WasmRep,
                    }),
                    _Map_get(i, ctx.tojs),
                  ))(
                  _v as [
                    Extract<[WasmRep, WasmRep][0], { _tag: "RRef" }>,
                    Extract<[WasmRep, WasmRep][1], { _tag: "RStr" }>,
                  ],
                )
              : _v[0]._tag === "RStr" && _v[1]._tag === "RF64"
                ? host("unboxNum")
                : _v[0]._tag === "RStr" && _v[1]._tag === "RI32"
                  ? host("unboxBool")
                  : _v[0]._tag === "RStr" && _v[1]._tag === "RUnit"
                    ? { ...g, code: concat(g.code, [26, 65, 0]), rep: target }
                    : g)(_tuple(g.rep, target));
  },
);
const fitRec = (
  ctx: WasmCtx,
  g: WasmGen,
  a: WasmRec,
  b: WasmRec,
  slot: number,
  keep: number[],
  extra: WasmRep[],
): WasmGen =>
  _Option_mapOr(
    g,
    (cs: number[][]) => ({
      code: concat(
        concat(
          concat(concat(g.code, keep), flat(cs)),
          b.ord ? ordGet(a, concat([32], uleb(slot))) : ([] as number[]),
        ),
        structNew(b.idx),
      ),
      rep: RRef(b.idx),
      extra: extra,
    }),
    allSome(
      map(
        (jl: [number, string]) =>
          (([j, l]: [number, string]) =>
            fitField(
              ctx,
              a,
              slot,
              l,
              _Option_unwrapOr(RNever as WasmRep, _Array_get(j, b.fields)),
            ))(jl),
        indexed(b.labels),
      ),
    ),
  );
const fitField = (
  ctx: WasmCtx,
  a: WasmRec,
  slot: number,
  l: string,
  want: WasmRep,
): Option<number[]> =>
  ((_v) =>
    _v._tag === "Some" &&
    (({ value: [j, have] }) => eq(have, want))(
      _v as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>,
    )
      ? (({ value: [j, have] }) =>
          Some(concat(concat([32], uleb(slot)), structGet(a.idx, j))) as Option<number[]>)(
          _v as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>,
        )
      : _v._tag === "Some"
        ? (({ value: [j, have] }) =>
            ((get: number[]) =>
              ((_v) =>
                _v._tag === "Some" && have._tag === "RUnit"
                  ? _Option_map(
                      (c: WasmCtor) => newCtor(c, [] as number[], [] as WasmRep[]).code,
                      ctorAt(ctx, "None", want),
                    )
                  : _v._tag === "Some"
                    ? (({ value: c }) =>
                        Some(newCtor(c, get, [] as WasmRep[]).code) as Option<number[]>)(_v)
                    : _v._tag === "None"
                      ? ((g) =>
                          eq(g.rep, want)
                            ? (Some(g.code) as Option<number[]>)
                            : (None as Option<number[]>))(
                          fitUnion(ctx, { code: get, rep: have, extra: [] }, want),
                        )
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(ctorAt(ctx, have._tag === "RUnit" ? "None" : "Some", want)))(
              concat(concat([32], uleb(slot)), structGet(a.idx, j)),
            ))(_v as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>)
        : _v._tag === "None"
          ? _Option_map(
              (c: WasmCtor) => newCtor(c, [] as number[], [] as WasmRep[]).code,
              ctorAt(ctx, "None", want),
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(fieldOf(a, l));
const fitSeq: <A>(
  ctx: WasmCtx,
  s: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & A,
  targets: WasmRep[],
) => WasmSeq = _curry(
  3,
  <A>(
    ctx: WasmCtx,
    s: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & A,
    targets: WasmRep[],
  ) =>
    reduce(
      _curry(2, (acc: WasmSeq, ic: [number, number[]]) =>
        (([i, code]: [number, number[]]) => {
          const rep: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_get(i, s.reps));
          const g: WasmGen = fitTo(
            ctx,
            { code: code, rep: rep, extra: acc.extra },
            _Option_unwrapOr(rep, _Array_get(i, targets)),
          );
          return {
            codes: concat(acc.codes, [g.code]),
            reps: concat(acc.reps, [g.rep]),
            extra: g.extra,
          };
        })(ic),
      ),
      { codes: [] as number[][], reps: [] as WasmRep[], extra: s.extra },
      indexed(s.codes),
    ),
);
const fitUnions: <B>(
  ctx: WasmCtx,
  s: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B,
  targets: WasmRep[],
) => WasmSeq = _curry(
  3,
  <B>(
    ctx: WasmCtx,
    s: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B,
    targets: WasmRep[],
  ) =>
    reduce(
      _curry(2, (acc: WasmSeq, ic: [number, number[]]) =>
        (([i, code]: [number, number[]]) => {
          const rep: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_get(i, s.reps));
          const g = fitUnion(
            ctx,
            { code: code, rep: rep, extra: acc.extra },
            _Option_unwrapOr(rep, _Array_get(i, targets)),
          );
          return {
            codes: concat(acc.codes, [g.code]),
            reps: concat(acc.reps, [g.rep]),
            extra: g.extra,
          };
        })(ic),
      ),
      { codes: [] as number[][], reps: [] as WasmRep[], extra: s.extra },
      indexed(s.codes),
    ),
);
const fieldReps = (r: WasmRec, labels: string[], reps: WasmRep[]): WasmRep[] =>
  map(
    (il: [number, string]) =>
      (([i, l]: [number, string]) =>
        _Option_mapOr(
          _Option_unwrapOr(RNever as WasmRep, _Array_get(i, reps)),
          (jr: [number, WasmRep]) => (([, rep]: [number, WasmRep]) => rep)(jr),
          fieldOf(r, l),
        ))(il),
    indexed(labels),
  );
const fitPair = (ctx: WasmCtx, s: WasmSeq): WasmSeq =>
  ((_v) =>
    _v.length === 2 && (([ra, rb]) => !eq(ra, rb))(_v)
      ? (([ra, rb]) =>
          ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: a }, { value: b }]) =>
                  ((wide: WasmRep) => fitSeq(ctx, s, [wide, wide]))(
                    _Option_isNone(
                      _Array_find((l: string) => !_Array_contains(l, a.labels), b.labels),
                    )
                      ? ra
                      : rb,
                  ))(
                  _v as [
                    Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "Some" }>,
                    Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
                  ],
                )
              : s)(_tuple(recOf(ctx, ra), recOf(ctx, rb))))(_v)
      : s)(s.reps);
const paramsOf = (ctx: WasmCtx, rep: WasmRep): WasmRep[] =>
  _Option_match(
    recOfArrow(ctx, rep),
    () => [] as WasmRep[],
    (a) => concat([a.param], paramsOf(ctx, a.result)),
  );
const fieldOf = (r: WasmRec, label: string): Option<[number, WasmRep]> =>
  _Option_flatMap(
    (il: [number, string]) =>
      (([j, ,]: [number, string]) =>
        _Option_map((rep: WasmRep) => _tuple(j, rep), _Array_get(j, r.fields)))(il),
    _Array_find(
      (il: [number, string]) => (([, l]: [number, string]) => l === label)(il),
      indexed(r.labels),
    ),
  );
const maxOrd: number = 13;
const ordCode = (r: WasmRec, labels: string[]): number[] => {
  const digit: (a: string) => number = (l: string) =>
    _Option_mapOr(
      0,
      (jl: [number, string]) => (([j, ,]: [number, string]) => j + 1)(jl),
      _Array_find(
        (jl: [number, string]) => (([, m]: [number, string]) => m === l)(jl),
        indexed(r.labels),
      ),
    );
  return r.ord
    ? concat(
        [68],
        f64Bytes(
          reduce(
            _curry(2, (n: number, l: string) => n * 16 + digit(l)),
            0,
            _Array_reverse(labels),
          ),
        ),
      )
    : ([] as number[]);
};
const ordGet = (r: WasmRec, code: number[]): number[] =>
  r.ord ? concat(code, structGet(r.idx, length(r.fields))) : ([] as number[]);
const genRecord = (
  ctx: WasmCtx,
  fields: Field[],
  spread: Option<Expr>,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const inner: WasmCtx = { ...ctx, tail: false };
  const gb: Result<Option<WasmGen>, PErr[]> = _Option_match(
    spread,
    () => Ok(None as Option<WasmGen>) as Result<Option<WasmGen>, PErr[]>,
    (b) => _Result_map((g: WasmGen) => Some(g) as Option<WasmGen>, gen(inner, b, extra)),
  );
  const be: WasmRep[] = ((_v) =>
    _v._tag === "Ok" && _v.value._tag === "Some"
      ? (({ value: { value: g } }) => g.extra)(
          _v as Extract<Result<Option<WasmGen>, PErr[]>, { _tag: "Ok" }> & {
            value: Extract<
              Extract<Result<Option<WasmGen>, PErr[]>, { _tag: "Ok" }>["value"],
              { _tag: "Some" }
            >;
          },
        )
      : extra)(gb);
  const labels: string[] = map((f: Field) => f.name, fields);
  const vals: Result<WasmSeq, PErr[]> = genSeq(
    ctx,
    map((f: Field) => f.value, fields),
    be,
  );
  return ((_v) =>
    _v[0]._tag === "Ok" && _v[1]._tag === "Ok"
      ? (([{ value: b }, { value: s0 }]) =>
          ((found: Option<WasmRec>) =>
            ((s: WasmSeq) =>
              ((_v) =>
                _v._tag === "Some" &&
                (({ value: r }) => _Option_isNone(b) && eq(labels, r.labels))(_v)
                  ? (({ value: r }) =>
                      Ok({
                        code: concat(concat(flat(s.codes), ordCode(r, labels)), structNew(r.idx)),
                        rep: RRef(r.idx),
                        extra: s.extra,
                      }) as Result<WasmGen, PErr[]>)(_v)
                  : _v._tag === "Some"
                    ? (({ value: r }) =>
                        ((first: number) =>
                          ((bslot: number) =>
                            ((slots: number[]) =>
                              ((load: number[]) =>
                                Ok({
                                  code: concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              _Option_mapOr(
                                                [] as number[],
                                                (g: WasmGen) => g.code,
                                                b,
                                              ),
                                              flat(s.codes),
                                            ),
                                            setAll(slots),
                                          ),
                                          _Option_mapOr(
                                            [] as number[],
                                            (_: WasmGen) => concat([33], uleb(bslot)),
                                            b,
                                          ),
                                        ),
                                        load,
                                      ),
                                      _Option_isSome(b)
                                        ? ordGet(r, get(bslot))
                                        : ordCode(r, labels),
                                    ),
                                    structNew(r.idx),
                                  ),
                                  rep: RRef(r.idx),
                                  extra: concat(
                                    concat(s.extra, s.reps),
                                    _Option_mapOr([] as WasmRep[], (g: WasmGen) => [g.rep], b),
                                  ),
                                }) as Result<WasmGen, PErr[]>)(
                                _Array_flatMap(
                                  (l: string) =>
                                    ((_v) =>
                                      _v._tag === "Some"
                                        ? (({ value: [i] }) => concat([32], uleb(first + i)))(
                                            _v as Extract<
                                              Option<[number, string]>,
                                              { _tag: "Some" }
                                            >,
                                          )
                                        : _v._tag === "None"
                                          ? concat(
                                              concat([32], uleb(bslot)),
                                              _Option_mapOr(
                                                [] as number[],
                                                (jr: [number, WasmRep]) =>
                                                  (([j, ,]: [number, WasmRep]) =>
                                                    structGet(r.idx, j))(jr),
                                                fieldOf(r, l),
                                              ),
                                            )
                                          : (() => {
                                              throw new Error("non-exhaustive match");
                                            })())(
                                      _Array_find(
                                        (il: [number, string]) =>
                                          (([, m]: [number, string]) => m === l)(il),
                                        indexed(labels),
                                      ),
                                    ),
                                  r.labels,
                                ),
                              ))(
                              map(
                                (il: [number, string]) =>
                                  (([i, ,]: [number, string]) => first + i)(il),
                                indexed(labels),
                              ),
                            ))(first + length(labels)))(ctx.base + length(s.extra)))(_v)
                    : _v._tag === "None"
                      ? (unsupported(
                          "record (only closed records of number, bool, string, records and variants)",
                          sp,
                        ) as Result<WasmGen, PErr[]>)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(found))(
              _Option_mapOr(
                s0,
                (r: WasmRec) => fitUnions(ctx, s0, fieldReps(r, labels, s0.reps)),
                found,
              ),
            ))(
            _Option_match(
              b,
              () =>
                _Option_orElse(
                  _Option_flatMap(
                    (k: string) => _Map_get(k, ctx.recs),
                    recKey(
                      map(
                        (il: [number, string]) =>
                          (([i, l]: [number, string]) =>
                            _tuple(
                              l,
                              _Option_flatMap(
                                (r: WasmRep) => repKey(r, ctx.names),
                                _Array_get(i, s0.reps),
                              ),
                            ))(il),
                        indexed(labels),
                      ),
                    ),
                  ),
                  recOf(ctx, repAt(ctx, sp)),
                ),
              (g) => recOf(ctx, g.rep),
            ),
          ))(
          _v as [
            Extract<[Result<Option<WasmGen>, PErr[]>, Result<WasmSeq, PErr[]>][0], { _tag: "Ok" }>,
            Extract<[Result<Option<WasmGen>, PErr[]>, Result<WasmSeq, PErr[]>][1], { _tag: "Ok" }>,
          ],
        )
      : (Err(
          concat(
            _Result_match(
              gb,
              (es) => es,
              () => [] as PErr[],
            ),
            errsOf(vals),
          ),
        ) as Result<WasmGen, PErr[]>))(_tuple(gb, vals));
};
const patKind: (p: Pattern) => string = (p: Pattern) =>
  ((_v) =>
    _v._tag === "PUnit"
      ? "unit pattern"
      : _v._tag === "PStr"
        ? "string pattern"
        : _v._tag === "PTuple"
          ? "tuple pattern"
          : _v._tag === "PRecord"
            ? "record pattern"
            : _v._tag === "PArr"
              ? "array pattern"
              : _v._tag === "PList"
                ? "list pattern"
                : _v._tag === "PCtor" && _v.ns._tag === "Some"
                  ? "qualified constructor pattern"
                  : _v._tag === "PCtor" && _v.ns._tag === "None"
                    ? (({ ctor: name }) =>
                        `constructor pattern '${name}' (only on a variant of a known type)`)(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    : "pattern")(p);
const patSpan: (p: Pattern) => SpanAt = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const allOk: <A, B>(rs: Result<A, B[]>[]) => Result<A[], B[]> = <A, B>(rs: Result<A, B[]>[]) =>
  ((_v) =>
    _v.length === 0
      ? (Ok(
          _Array_flatMap(
            (r: Result<A, B[]>) =>
              _Result_match(
                r,
                () => [] as A[],
                (x) => [x],
              ),
            rs,
          ),
        ) as Result<A[], B[]>)
      : ((errs) => Err(errs) as Result<A[], B[]>)(_v))(_Array_flatMap(errsOf, rs));
const andAll: (cs: number[][]) => number[] = (cs: number[][]) =>
  ((_v) =>
    _v.length === 0
      ? [65, 1]
      : _v.length === 1
        ? (([c]) => c)(_v)
        : _v.length >= 1
          ? (([c, ...rest]) => concat(concat(concat(c, [4, 127]), andAll(rest)), [5, 65, 0, 11]))(
              _v,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(cs);
const orAll: (cs: number[][]) => number[] = (cs: number[][]) =>
  ((_v) =>
    _v.length === 0
      ? [65, 0]
      : _v.length === 1
        ? (([c]) => c)(_v)
        : _v.length >= 1
          ? (([c, ...rest]) => concat(concat(concat(c, [4, 127, 65, 1, 5]), orAll(rest)), [11]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(cs);
const orPick = (plans: WasmPlan[], rep: WasmRep, code: (a: WasmPlan) => number[]): number[] =>
  ((_v) =>
    _v.length === 0
      ? [0]
      : _v.length === 1
        ? (([pl]) => code(pl))(_v)
        : _v.length >= 1
          ? (([pl, ...rest]) =>
              concat(
                concat(
                  concat(
                    concat(concat(concat(andAll(pl.checks), [4]), valType(rep)), code(pl)),
                    [5],
                  ),
                  orPick(rest, rep, code),
                ),
                [11],
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(plans);
const orBinds: (plans: WasmPlan[]) => WasmBind[] = (plans: WasmPlan[]) => {
  const first: WasmBind[] = _Option_mapOr(
    [] as WasmBind[],
    (pl: WasmPlan) => pl.binds,
    _Array_head(plans),
  );
  return map((b: WasmBind) => {
    const at: (a: WasmPlan) => WasmBind = (pl: WasmPlan) =>
      _Option_unwrapOr(
        b,
        _Array_find((x: WasmBind) => x.name === b.name, pl.binds),
      );
    const rep: WasmRep = reduce(
      _curry(2, (r: WasmRep, pl: WasmPlan) => join$(r, at(pl).rep)),
      RNever as WasmRep,
      plans,
    );
    return {
      name: b.name,
      path: orPick(plans, rep, (pl: WasmPlan) => at(pl).path),
      rep: rep,
      slice: _Option_map(
        (sl: WasmSlice) => ({
          arr: sl.arr,
          from: orPick(plans, RI32 as WasmRep, (pl: WasmPlan) =>
            _Option_mapOr([65, 0], (x: WasmSlice) => x.from, at(pl).slice),
          ),
        }),
        _Option_flatMap(
          (pl: WasmPlan) => at(pl).slice,
          _Array_find((pl: WasmPlan) => _Option_isSome(at(pl).slice), plans),
        ),
      ),
    };
  }, first);
};
const patPlan = (
  ctx: WasmCtx,
  p: Pattern,
  path: number[],
  rep: WasmRep,
): Result<WasmPlan, PErr[]> =>
  ((_v) =>
    _v._tag === "PTuple"
      ? (({ elems: ps, span: sp }) =>
          patPlan(
            ctx,
            Ast.PRecord(
              map(
                (lq: [string, Pattern]) =>
                  (([l, q]: [string, Pattern]) => ({ label: l, labelSpan: sp, pat: q }))(lq),
                tupleFields(ps),
              ),
              sp,
            ),
            path,
            rep,
          ))(_v)
      : _v._tag === "PWild"
        ? (Ok({ checks: [] as number[][], binds: [] as WasmBind[] }) as Result<WasmPlan, PErr[]>)
        : _v._tag === "PBind"
          ? (({ name }) =>
              Ok({
                checks: [] as number[][],
                binds: [{ name: name, path: path, rep: rep, slice: None as Option<WasmSlice> }],
              }) as Result<WasmPlan, PErr[]>)(_v)
          : _v._tag === "PAs"
            ? (({ pat: inner, name }) =>
                _Result_map(
                  (pl: WasmPlan) => ({
                    ...pl,
                    binds: concat(pl.binds, [
                      { name: name, path: path, rep: rep, slice: None as Option<WasmSlice> },
                    ]),
                  }),
                  patPlan(ctx, inner, path, rep),
                ))(_v)
            : _v._tag === "PLit" &&
                (({ value: v }) => rep._tag === "RF64" || rep._tag === "RNever")(_v)
              ? (({ value: v }) =>
                  Ok({
                    checks: [concat(concat(concat(path, [68]), f64Bytes(v)), [97])],
                    binds: [] as WasmBind[],
                  }) as Result<WasmPlan, PErr[]>)(_v)
              : _v._tag === "PBool" &&
                  (({ value: v }) => rep._tag === "RI32" || rep._tag === "RNever")(_v)
                ? (({ value: v }) =>
                    Ok({
                      checks: [v ? path : concat(path, [69])],
                      binds: [] as WasmBind[],
                    }) as Result<WasmPlan, PErr[]>)(_v)
                : _v._tag === "PStr" &&
                    (({ value: v, span: sp }) => rep._tag === "RStr" || rep._tag === "RNever")(_v)
                  ? (({ value: v, span: sp }) =>
                      ((_v) =>
                        _v[0]._tag === "Some" && _v[1]._tag === "Some"
                          ? (([{ value: c }, { value: i }]) =>
                              Ok({
                                checks: [concat(concat(concat(path, c), [16]), uleb(i))],
                                binds: [] as WasmBind[],
                              }) as Result<WasmPlan, PErr[]>)(
                              _v as [
                                Extract<[Option<number[]>, Option<number>][0], { _tag: "Some" }>,
                                Extract<[Option<number[]>, Option<number>][1], { _tag: "Some" }>,
                              ],
                            )
                          : (unsupported("string pattern (import missing)", sp) as Result<
                              WasmPlan,
                              PErr[]
                            >))(_tuple(strConst(ctx, v), _Map_get("equals", ctx.imports))))(_v)
                  : _v._tag === "PCtor" &&
                      _v.ns._tag === "None" &&
                      (({ args }) => rep._tag === "RNever")(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    ? (({ args }) =>
                        _Result_flatMap(
                          (subs) =>
                            Ok({
                              checks: [] as number[][],
                              binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                            }) as Result<WasmPlan, PErr[]>,
                          allOk(
                            map((a: Pattern) => patPlan(ctx, a, path, RNever as WasmRep), args),
                          ),
                        ))(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    : _v._tag === "PCtor" && _v.ns._tag === "None"
                      ? (({ ctor: name, args, span: sp }) =>
                          _Option_match(
                            ctorAt(ctx, name, rep),
                            () => unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>,
                            (c) => {
                              const field: number[] = concat(path, refCast(c.idx));
                              return _Result_flatMap(
                                (subs) =>
                                  Ok({
                                    checks: concat(
                                      [
                                        concat(
                                          concat(
                                            concat(concat(path, structGet(c.base, 0)), [65]),
                                            sleb(c.tag),
                                          ),
                                          [70],
                                        ),
                                      ],
                                      _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
                                    ),
                                    binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                                  }) as Result<WasmPlan, PErr[]>,
                                allOk(
                                  map(
                                    (ja: [number, Pattern]) =>
                                      (([j, a]: [number, Pattern]) =>
                                        patPlan(
                                          ctx,
                                          a,
                                          concat(field, structGet(c.idx, j + 1)),
                                          _Option_unwrapOr(
                                            RF64 as WasmRep,
                                            _Array_get(j, c.fields),
                                          ),
                                        ))(ja),
                                    indexed(args),
                                  ),
                                ),
                              );
                            },
                          ))(
                          _v as Extract<Pattern, { _tag: "PCtor" }> & {
                            ns: Extract<
                              Extract<Pattern, { _tag: "PCtor" }>["ns"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      : _v._tag === "PRecord"
                        ? (({ fields: pfs, span: sp }) =>
                            ((sub: (a: PatField) => Result<WasmPlan, PErr[]>) =>
                              _Result_flatMap(
                                (subs) =>
                                  Ok({
                                    checks: _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
                                    binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                                  }) as Result<WasmPlan, PErr[]>,
                                allOk(map(sub, pfs)),
                              ))((pf) =>
                              ((_v) =>
                                _v[0]._tag === "RNever"
                                  ? patPlan(ctx, pf.pat, path, RNever as WasmRep)
                                  : _v[1]._tag === "Some"
                                    ? (([, { value: r }]) =>
                                        ((_v) =>
                                          _v._tag === "Some"
                                            ? (({ value: [j, frep] }) =>
                                                patPlan(
                                                  ctx,
                                                  pf.pat,
                                                  concat(path, structGet(r.idx, j)),
                                                  frep,
                                                ))(
                                                _v as Extract<
                                                  Option<[number, WasmRep]>,
                                                  { _tag: "Some" }
                                                >,
                                              )
                                            : _v._tag === "None"
                                              ? (unsupported(
                                                  `record pattern field '${pf.label}'`,
                                                  pf.labelSpan,
                                                ) as Result<WasmPlan, PErr[]>)
                                              : (() => {
                                                  throw new Error("non-exhaustive match");
                                                })())(fieldOf(r, pf.label)))(
                                        _v as [
                                          [WasmRep, Option<WasmRec>][0],
                                          Extract<[WasmRep, Option<WasmRec>][1], { _tag: "Some" }>,
                                        ],
                                      )
                                    : (unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>))(
                                _tuple(rep, recOf(ctx, rep)),
                              ),
                            ))(_v)
                        : _v._tag === "PArr"
                          ? (({ elems, rest, span: sp }) =>
                              ((_v) =>
                                _v[0]._tag === "RNever"
                                  ? _Result_flatMap(
                                      (subs) =>
                                        _Result_flatMap(
                                          (restBinds) =>
                                            Ok({
                                              checks: [] as number[][],
                                              binds: concat(
                                                _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                                                restBinds,
                                              ),
                                            }) as Result<WasmPlan, PErr[]>,
                                          ((_v) =>
                                            _v._tag === "Some" && _v.value._tag === "PBind"
                                              ? (({ value: { name } }) =>
                                                  Ok([
                                                    {
                                                      name: name,
                                                      path: path,
                                                      rep: RNever as WasmRep,
                                                      slice: None as Option<WasmSlice>,
                                                    },
                                                  ]) as Result<WasmBind[], PErr[]>)(
                                                  _v as Extract<
                                                    Option<Pattern>,
                                                    { _tag: "Some" }
                                                  > & {
                                                    value: Extract<
                                                      Extract<
                                                        Option<Pattern>,
                                                        { _tag: "Some" }
                                                      >["value"],
                                                      { _tag: "PBind" }
                                                    >;
                                                  },
                                                )
                                              : _v._tag === "Some" && _v.value._tag === "PWild"
                                                ? (Ok([] as WasmBind[]) as Result<
                                                    WasmBind[],
                                                    PErr[]
                                                  >)
                                                : _v._tag === "None"
                                                  ? (Ok([] as WasmBind[]) as Result<
                                                      WasmBind[],
                                                      PErr[]
                                                    >)
                                                  : _v._tag === "Some"
                                                    ? (({ value: other }) =>
                                                        unsupported(
                                                          "array rest pattern",
                                                          patSpan(other),
                                                        ) as Result<WasmBind[], PErr[]>)(_v)
                                                    : (() => {
                                                        throw new Error("non-exhaustive match");
                                                      })())(rest),
                                        ),
                                      allOk(
                                        map(
                                          (e: Pattern) => patPlan(ctx, e, path, RNever as WasmRep),
                                          elems,
                                        ),
                                      ),
                                    )
                                  : _v[1]._tag === "Some"
                                    ? (([, { value: a }]) =>
                                        ((n: number) =>
                                          _Result_flatMap(
                                            (subs) =>
                                              _Result_flatMap(
                                                (restBinds) =>
                                                  Ok({
                                                    checks: concat(
                                                      [
                                                        concat(
                                                          concat(
                                                            concat(concat(path, arrLen), [65]),
                                                            sleb(n),
                                                          ),
                                                          [_Option_isSome(rest) ? 79 : 70],
                                                        ),
                                                      ],
                                                      _Array_flatMap(
                                                        (pl: WasmPlan) => pl.checks,
                                                        subs,
                                                      ),
                                                    ),
                                                    binds: concat(
                                                      _Array_flatMap(
                                                        (pl: WasmPlan) => pl.binds,
                                                        subs,
                                                      ),
                                                      restBinds,
                                                    ),
                                                  }) as Result<WasmPlan, PErr[]>,
                                                ((_v) =>
                                                  _v._tag === "None"
                                                    ? (Ok([] as WasmBind[]) as Result<
                                                        WasmBind[],
                                                        PErr[]
                                                      >)
                                                    : _v._tag === "Some" &&
                                                        _v.value._tag === "PWild"
                                                      ? (Ok([] as WasmBind[]) as Result<
                                                          WasmBind[],
                                                          PErr[]
                                                        >)
                                                      : _v._tag === "Some" &&
                                                          _v.value._tag === "PBind"
                                                        ? (({ value: { name } }) =>
                                                            Ok([
                                                              {
                                                                name: name,
                                                                path: path,
                                                                rep: RRef(a.idx),
                                                                slice: Some({
                                                                  from: concat([65], sleb(n)),
                                                                  arr: a.idx,
                                                                }) as Option<WasmSlice>,
                                                              },
                                                            ]) as Result<WasmBind[], PErr[]>)(
                                                            _v as Extract<
                                                              Option<Pattern>,
                                                              { _tag: "Some" }
                                                            > & {
                                                              value: Extract<
                                                                Extract<
                                                                  Option<Pattern>,
                                                                  { _tag: "Some" }
                                                                >["value"],
                                                                { _tag: "PBind" }
                                                              >;
                                                            },
                                                          )
                                                        : _v._tag === "Some"
                                                          ? (({ value: other }) =>
                                                              unsupported(
                                                                "array rest pattern",
                                                                patSpan(other),
                                                              ) as Result<WasmBind[], PErr[]>)(_v)
                                                          : (() => {
                                                              throw new Error(
                                                                "non-exhaustive match",
                                                              );
                                                            })())(rest),
                                              ),
                                            allOk(
                                              map(
                                                (je: [number, Pattern]) =>
                                                  (([j, e]: [number, Pattern]) =>
                                                    patPlan(
                                                      ctx,
                                                      e,
                                                      concat(
                                                        concat(concat(path, [65]), sleb(j)),
                                                        arrGet(a),
                                                      ),
                                                      a.elem,
                                                    ))(je),
                                                indexed(elems),
                                              ),
                                            ),
                                          ))(length(elems)))(
                                        _v as [
                                          [WasmRep, Option<WasmArr>][0],
                                          Extract<[WasmRep, Option<WasmArr>][1], { _tag: "Some" }>,
                                        ],
                                      )
                                    : (unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>))(
                                _tuple(rep, arrOf(ctx, rep)),
                              ))(_v)
                          : _v._tag === "POr"
                            ? (({ alts }) =>
                                _Result_flatMap(
                                  (plans) =>
                                    ((binds: WasmBind[]) =>
                                      length(
                                        filter((pl: WasmPlan) => length(pl.checks) === 0, plans),
                                      ) > 0
                                        ? (Ok({ checks: [] as number[][], binds: binds }) as Result<
                                            WasmPlan,
                                            PErr[]
                                          >)
                                        : (Ok({
                                            checks: [
                                              orAll(
                                                map((pl: WasmPlan) => andAll(pl.checks), plans),
                                              ),
                                            ],
                                            binds: binds,
                                          }) as Result<WasmPlan, PErr[]>))(orBinds(plans)),
                                  allOk(map((a: Pattern) => patPlan(ctx, a, path, rep), alts)),
                                ))(_v)
                            : ((other) =>
                                unsupported(patKind(other), patSpan(other)) as Result<
                                  WasmPlan,
                                  PErr[]
                                >)(_v))(p);
const canMatch = (ctx: WasmCtx, p: Pattern, rep: WasmRep, t: number): boolean => {
  let $ctx = ctx;
  let $p = p;
  let $rep = rep;
  let $t = t;
  while (true) {
    const ctx = $ctx,
      p = $p,
      rep = $rep,
      t = $t;
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PCtor") {
        const { ctor: name } = $loopMatch;
        return _Option_mapOr(false, (c: WasmCtor) => c.tag === t, ctorAt(ctx, name, rep));
      }
      if ($loopMatch._tag === "PWild") {
        return true;
      }
      if ($loopMatch._tag === "PBind") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        const $recur0 = ctx;
        const $recur1 = inner;
        const $recur2 = rep;
        const $recur3 = t;
        $ctx = $recur0;
        $p = $recur1;
        $rep = $recur2;
        $t = $recur3;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return length(filter((a: Pattern) => canMatch(ctx, a, rep, t), alts)) > 0;
      }
      return false;
    }
  }
};
const headCount = (ctx: WasmCtx, p: Pattern, rep: WasmRep): number[] => {
  let $ctx = ctx;
  let $p = p;
  let $rep = rep;
  while (true) {
    const ctx = $ctx,
      p = $p,
      rep = $rep;
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PCtor") {
        const { ctor: name } = $loopMatch;
        return _Option_mapOr([] as number[], (c: WasmCtor) => [c.siblings], ctorAt(ctx, name, rep));
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        const $recur0 = ctx;
        const $recur1 = inner;
        const $recur2 = rep;
        $ctx = $recur0;
        $p = $recur1;
        $rep = $recur2;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_flatMap((a: Pattern) => headCount(ctx, a, rep), alts);
      }
      return [] as number[];
    }
  }
};
const dispatch: <A>(
  ctx: WasmCtx,
  arms: ({ pattern: Pattern } & A)[],
  slot: number,
  srep: WasmRep,
  n: number,
) => number[] = _curry(
  5,
  <A>(ctx: WasmCtx, arms: ({ pattern: Pattern } & A)[], slot: number, srep: WasmRep, n: number) =>
    ((_v) =>
      _v[0]._tag === "RRef" && _v[1]._tag === "Some"
        ? (([{ base }, { value: count }]) =>
            ((firstArm: (a: number) => number) =>
              ((targets: number[][]) =>
                concat(
                  concat(
                    concat(concat(concat([32], uleb(slot)), structGet(base, 0)), [14]),
                    vec(targets),
                  ),
                  uleb(n),
                ))(
                (() => {
                  let t: number = 0;
                  let acc: number[][] = [] as number[][];
                  while (true) {
                    if (t === count) {
                      return acc;
                    } else {
                      const $recur0: number = t + 1;
                      const $recur1: number[][] = concat(acc, [uleb(firstArm(t))]);
                      t = $recur0;
                      acc = $recur1;
                      continue;
                    }
                  }
                })(),
              ))((t: number) => {
              let k: number = 0;
              while (true) {
                {
                  const $loopMatch = _Array_get(k, arms);
                  if ($loopMatch._tag === "Some") {
                    const { value: a } = $loopMatch;
                    if (canMatch(ctx, a.pattern, srep, t)) {
                      return k;
                    } else {
                      k = k + 1;
                      continue;
                    }
                  }
                  if ($loopMatch._tag === "None") {
                    return n;
                  }
                  throw new Error("non-exhaustive match");
                }
              }
            }))(
            _v as [
              Extract<[WasmRep, Option<number>][0], { _tag: "RRef" }>,
              Extract<[WasmRep, Option<number>][1], { _tag: "Some" }>,
            ],
          )
        : ([] as number[]))(
      _tuple(
        srep,
        _Array_head(
          _Array_flatMap((a: { pattern: Pattern } & A) => headCount(ctx, a.pattern, srep), arms),
        ),
      ),
    ),
);
const bindCode = (b: WasmBind, slot: number): number[] =>
  _Option_match(
    b.slice,
    () => concat(concat(b.path, [33]), uleb(slot)),
    (sl) =>
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(b.path, arrLen), sl.from), [107]),
                      arrNewDefault(sl.arr),
                    ),
                    tee(slot),
                  ),
                  [65, 0],
                ),
                b.path,
              ),
              sl.from,
            ),
            get(slot),
          ),
          arrLen,
        ),
        arrCopy(sl.arr),
      ),
  );
const genArm = (
  ctx: WasmCtx,
  arm: MatchArm,
  slot: number,
  srep: WasmRep,
  out: number,
  extra: WasmRep[],
): Result<WasmGen, PErr[]> =>
  _Result_flatMap(
    (plan) =>
      ((first: number) =>
        ((binds: [number, WasmBind][]) =>
          ((scope: Map<string, WasmLocal>) =>
            ((inner: WasmCtx) =>
              ((ex: WasmRep[]) =>
                ((gg: Result<WasmGen, PErr[]>) =>
                  ((gb: Result<WasmGen, PErr[]>) =>
                    both(
                      gg,
                      gb,
                      _curry(2, (g: WasmGen, b: WasmGen) => ({
                        code: concat(
                          concat(
                            concat(
                              flat(map((c: number[]) => concat(c, [69, 13, 0]), plan.checks)),
                              flat(
                                map(
                                  (jb: [number, WasmBind]) =>
                                    (([j, bd]: [number, WasmBind]) => bindCode(bd, first + j))(jb),
                                  binds,
                                ),
                              ),
                            ),
                            g.code,
                          ),
                          b.code,
                        ),
                        rep: b.rep,
                        extra: b.extra,
                      })),
                    ))(gen(inner, arm.body, extraOr(gg, ex))))(
                  _Option_match(
                    arm.guard,
                    () =>
                      Ok({ code: [] as number[], rep: RI32 as WasmRep, extra: ex }) as Result<
                        WasmGen,
                        PErr[]
                      >,
                    (g) =>
                      _Result_map(
                        (x: WasmGen) => ({ ...x, code: concat(x.code, [69, 13, 0]) }),
                        genCond(inner, g, ex),
                      ),
                  ),
                ))(
                concat(
                  extra,
                  map((b: WasmBind) => b.rep, plan.binds),
                ),
              ))({ ...ctx, scope: scope, depth: ctx.depth + 1 + out }))(
            reduce(
              _curry(2, (m: Map<string, WasmLocal>, jb: [number, WasmBind]) =>
                (([j, b]: [number, WasmBind]) =>
                  _Map_set(b.name, { slot: first + j, rep: b.rep }, m))(jb),
              ),
              ctx.scope,
              binds,
            ),
          ))(indexed(plan.binds)))(ctx.base + length(extra)),
    patPlan(ctx, arm.pattern, concat([32], uleb(slot)), srep),
  );
const genMatch = (
  ctx: WasmCtx,
  scrut: Expr,
  arms: MatchArm[],
  extra: WasmRep[],
): Result<WasmGen, PErr[]> => {
  const gs: Result<WasmGen, PErr[]> = gen({ ...ctx, tail: false }, scrut, extra);
  const se: WasmRep[] = extraOr(gs, extra);
  const srep: WasmRep = _Result_match(
    gs,
    () => RNever as WasmRep,
    (g) => g.rep,
  );
  const slot: number = ctx.base + length(se);
  const n: number = length(arms);
  return (([gens, errs, ex]: [WasmGen[], PErr[], WasmRep[]]) =>
    ((_v) =>
      _v[0]._tag === "Ok" &&
      _v[1].length === 0 &&
      (([{ value: s }]) => srep._tag === "RNever")(
        _v as [
          Extract<[Result<WasmGen, PErr[]>, PErr[]][0], { _tag: "Ok" }>,
          [Result<WasmGen, PErr[]>, PErr[]][1],
        ],
      )
        ? (([{ value: s }]) => Ok(s) as Result<WasmGen, PErr[]>)(
            _v as [
              Extract<[Result<WasmGen, PErr[]>, PErr[]][0], { _tag: "Ok" }>,
              [Result<WasmGen, PErr[]>, PErr[]][1],
            ],
          )
        : _v[0]._tag === "Ok" && _v[1].length === 0
          ? (([{ value: s }]) =>
              ((rep: WasmRep) =>
                (([fitted, ex]: [number[][], WasmRep[]]) =>
                  Ok({
                    code: concat(
                      concat(concat(s.code, [33]), uleb(slot)),
                      block(
                        2,
                        rep,
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(flat(map((_: MatchArm) => [2, 64], arms)), [2, 64]),
                                dispatch(ctx, arms, slot, srep, n),
                              ),
                              [11],
                            ),
                            flat(map((c: number[]) => concat(c, [11]), fitted)),
                          ),
                          [0],
                        ),
                      ),
                    ),
                    rep: rep,
                    extra: ex,
                  }) as Result<WasmGen, PErr[]>)(
                  reduce(
                    _curry(2, (acc: [number[][], WasmRep[]], kg: [number, WasmGen]) =>
                      (([done, x]: [number[][], WasmRep[]]) =>
                        (([k, g]: [number, WasmGen]) => {
                          const f: WasmGen = fitTo(ctx, { ...g, extra: x }, rep);
                          return _tuple(
                            concat(done, [concat(concat(f.code, [12]), uleb(n - k))]),
                            f.extra,
                          );
                        })(kg))(acc),
                    ),
                    _tuple([] as number[][], ex),
                    indexed(gens),
                  ),
                ))(
                reduce(
                  _curry(2, (r: WasmRep, g: WasmGen) => join$(r, g.rep)),
                  RNever as WasmRep,
                  gens,
                ),
              ))(
              _v as [
                Extract<[Result<WasmGen, PErr[]>, PErr[]][0], { _tag: "Ok" }>,
                [Result<WasmGen, PErr[]>, PErr[]][1],
              ],
            )
          : (Err(concat(errsOf(gs), errs)) as Result<WasmGen, PErr[]>))(_tuple(gs, errs)))(
    reduce(
      _curry(2, (acc: [WasmGen[], PErr[], WasmRep[]], ka: [number, MatchArm]) =>
        (([gens, errs, ex]: [WasmGen[], PErr[], WasmRep[]]) =>
          (([k, arm]: [number, MatchArm]) =>
            _Result_match(
              genArm(ctx, arm, slot, srep, n - k, ex),
              (more) => _tuple(gens, concat(errs, more), ex),
              (g) => _tuple(concat(gens, [g]), errs, g.extra),
            ))(ka))(acc),
      ),
      _tuple([] as WasmGen[], [] as PErr[], concat(se, [srep])),
      indexed(arms),
    ),
  );
};
const genInterp = (
  ctx: WasmCtx,
  parts: InterpPart[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Result_flatMap(
    (s) =>
      (([pieces, ,]: [Result<number[], PErr[]>[], number]) =>
        _Result_flatMap(
          (codes) =>
            ((_v) =>
              _v[0].length === 0 && _v[2]._tag === "Some"
                ? (([, , { value: c }]) =>
                    Ok({ code: c, rep: RStr as WasmRep, extra: s.extra }) as Result<
                      WasmGen,
                      PErr[]
                    >)(
                    _v as [
                      [number[][], Option<number>, Option<number[]>][0],
                      [number[][], Option<number>, Option<number[]>][1],
                      Extract<[number[][], Option<number>, Option<number[]>][2], { _tag: "Some" }>,
                    ],
                  )
                : _v[0].length >= 1 && _v[1]._tag === "Some"
                  ? (([[first, ...rest], { value: i }]) =>
                      Ok({
                        code: concat(
                          first,
                          flat(map((c: number[]) => concat(concat(c, [16]), uleb(i)), rest)),
                        ),
                        rep: RStr as WasmRep,
                        extra: s.extra,
                      }) as Result<WasmGen, PErr[]>)(
                      _v as [
                        [number[][], Option<number>, Option<number[]>][0],
                        Extract<
                          [number[][], Option<number>, Option<number[]>][1],
                          { _tag: "Some" }
                        >,
                        [number[][], Option<number>, Option<number[]>][2],
                      ],
                    )
                  : (unsupported("interpolation (import missing)", sp) as Result<WasmGen, PErr[]>))(
              _tuple(codes, _Map_get("concat", ctx.imports), strConst(ctx, "")),
            ),
          allOk(pieces),
        ))(
        reduce(
          _curry(2, (acc: [Result<number[], PErr[]>[], number], p: InterpPart) =>
            (([done, i]: [Result<number[], PErr[]>[], number]) =>
              ((_v) =>
                _v._tag === "IPLit" && _v.value === ""
                  ? acc
                  : _v._tag === "IPLit"
                    ? (({ value: v }) =>
                        _tuple(
                          concat(done, [
                            _Option_mapOr(
                              unsupported("interpolation (import missing)", sp) as Result<
                                number[],
                                PErr[]
                              >,
                              (c: number[]) => Ok(c) as Result<number[], PErr[]>,
                              strConst(ctx, v),
                            ),
                          ]),
                          i,
                        ))(_v)
                    : _v._tag === "IPExpr"
                      ? (({ expr: e }) =>
                          _tuple(
                            concat(done, [
                              Ok(
                                concat(
                                  _Option_unwrapOr([] as number[], _Array_get(i, s.codes)),
                                  mixedAt(ctx, e)
                                    ? _Option_mapOr(
                                        [] as number[],
                                        (j: number) => concat([16], uleb(j)),
                                        _Map_get("jsString", ctx.imports),
                                      )
                                    : ([] as number[]),
                                ),
                              ) as Result<number[], PErr[]>,
                            ]),
                            i + 1,
                          ))(_v)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(p))(acc),
          ),
          _tuple([] as Result<number[], PErr[]>[], 0),
          parts,
        ),
      ),
    genSeq(ctx, interpExprs(parts), extra),
  );
const genRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  _Option_match(
    _Map_get(name, ctx.scope),
    () => genTopRef(ctx, name, extra, sp),
    (l) =>
      Ok({ code: concat([32], uleb(l.slot)), rep: l.rep, extra: extra }) as Result<WasmGen, PErr[]>,
  );
const genTopRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v._tag === "Some" &&
    (({ value: c }) =>
      length(c.fields) === 0 && !_Map_has(name, ctx.globals) && !_Map_has(name, ctx.fns))(_v)
      ? (({ value: c }) => Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, PErr[]>)(_v)
      : ((_v) =>
          _v[0]._tag === "Some"
            ? (([{ value: f }]) =>
                genPap(ctx, f, { codes: [] as number[][], reps: [], extra: extra }, sp))(
                _v as [
                  Extract<[Option<WasmFn>, Option<WasmGlobal>][0], { _tag: "Some" }>,
                  [Option<WasmFn>, Option<WasmGlobal>][1],
                ],
              )
            : _v[0]._tag === "None" && _v[1]._tag === "Some"
              ? (([, { value: g }]) =>
                  Ok({ code: globalGet(g), rep: g.rep, extra: extra }) as Result<WasmGen, PErr[]>)(
                  _v as [
                    Extract<[Option<WasmFn>, Option<WasmGlobal>][0], { _tag: "None" }>,
                    Extract<[Option<WasmFn>, Option<WasmGlobal>][1], { _tag: "Some" }>,
                  ],
                )
              : _Set_has(name, ctx.failed)
                ? (Err([] as PErr[]) as Result<WasmGen, PErr[]>)
                : _Option_exists(
                      (x: WasmExtern) => eq(x.params, [] as WasmXPos[]),
                      _Map_get(name, ctx.externs),
                    )
                  ? externCall(
                      ctx,
                      name,
                      { codes: [] as number[][], reps: [] as WasmRep[], extra: extra },
                      sp,
                    )
                  : name === "pi" && !_Map_has(name, ctx.externs)
                    ? (preludePi(extra) as Result<WasmGen, PErr[]>)
                    : (unrefd(name, sp) as Result<WasmGen, PErr[]>))(
          _tuple(_Map_get(name, ctx.fns), _Map_get(name, ctx.globals)),
        ))(ctorAt(ctx, name, repAt(ctx, sp)));
const genPreludeRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v._tag === "Some" && (({ value: c }) => length(c.fields) === 0)(_v)
      ? (({ value: c }) => Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, PErr[]>)(_v)
      : name === "pi"
        ? (preludePi(extra) as Result<WasmGen, PErr[]>)
        : (unrefd(name, sp) as Result<WasmGen, PErr[]>))(ctorAt(ctx, name, repAt(ctx, sp)));
const preludePi: <A>(extra: WasmRep[]) => Result<WasmGen, A> = <A>(extra: WasmRep[]) =>
  Ok({ code: concat([68], f64Bytes(pi)), rep: RF64 as WasmRep, extra: extra }) as Result<
    WasmGen,
    A
  >;
const unrefd: <A>(name: string, sp: SpanAt) => Result<A, PErr[]> = _curry(
  2,
  <A>(name: string, sp: SpanAt) =>
    unsupported(
      `reference to '${name}' (only locals, top-level names of the program and nullary constructors)`,
      sp,
    ) as Result<A, PErr[]>,
);
const gen = (ctx: WasmCtx, e: Expr, extra: WasmRep[]): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v._tag === "ENum"
      ? (({ value: v }) =>
          Ok({ code: concat([68], f64Bytes(v)), rep: RF64 as WasmRep, extra: extra }) as Result<
            WasmGen,
            PErr[]
          >)(_v)
      : _v._tag === "EBool"
        ? (({ value: v }) =>
            Ok({ code: [65, v ? 1 : 0], rep: RI32 as WasmRep, extra: extra }) as Result<
              WasmGen,
              PErr[]
            >)(_v)
        : _v._tag === "EUnit"
          ? (Ok({ code: [65, 0], rep: RUnit as WasmRep, extra: extra }) as Result<WasmGen, PErr[]>)
          : _v._tag === "EStr"
            ? (({ value: v, span: sp }) =>
                _Option_match(
                  strConst(ctx, v),
                  () =>
                    unsupported("string literal (import missing)", sp) as Result<WasmGen, PErr[]>,
                  (c) =>
                    Ok({ code: c, rep: RStr as WasmRep, extra: extra }) as Result<WasmGen, PErr[]>,
                ))(_v)
            : _v._tag === "EInterp"
              ? (({ parts, span: sp }) => genInterp(ctx, parts, extra, sp))(_v)
              : _v._tag === "ERef"
                ? (({ name: spelled, span: sp }) =>
                    _Option_match(
                      unprelude(spelled),
                      () => genRef(ctx, spelled, extra, sp),
                      (name) => genPreludeRef(ctx, name, extra, sp),
                    ))(_v)
                : _v._tag === "ECall" &&
                    _v.fn._tag === "ERef" &&
                    (({ fn: { name: f }, args, origin: tag, span: sp }) =>
                      mixedUse(ctx, f, tag, args))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                      },
                    )
                  ? (({ fn: { name: f }, args, origin: tag, span: sp }) =>
                      genMixed(ctx, _Option_unwrapOr(f, unprelude(f)), args, extra, sp))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                      },
                    )
                  : _v._tag === "ECall" &&
                      _v.fn._tag === "ERef" &&
                      _v.origin._tag === "Some" &&
                      _v.origin.value === "op"
                    ? (({ fn: { name: op }, args, span: sp }) => genOp(ctx, op, args, extra, sp))(
                        _v as Extract<Expr, { _tag: "ECall" }> & {
                          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                          origin: Extract<
                            Extract<Expr, { _tag: "ECall" }>["origin"],
                            { _tag: "Some" }
                          >;
                        },
                      )
                    : _v._tag === "ECall" &&
                        _v.fn._tag === "ERef" &&
                        _v.origin._tag === "None" &&
                        (({ fn: { name }, args: kids, span: sp }) => name === jsArrName)(
                          _v as Extract<Expr, { _tag: "ECall" }> & {
                            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                            origin: Extract<
                              Extract<Expr, { _tag: "ECall" }>["origin"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      ? (({ fn: { name }, args: kids, span: sp }) =>
                          genJsArr(ctx, kids, extra, sp))(
                          _v as Extract<Expr, { _tag: "ECall" }> & {
                            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                            origin: Extract<
                              Extract<Expr, { _tag: "ECall" }>["origin"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
                        ? (({ fn: { name, span: rsp }, args, span: sp }) =>
                            ((_v) =>
                              _v._tag === "Some" &&
                              _v.value[1]._tag === "InlineOp" &&
                              (({ value: [n, { op }] }) =>
                                n === length(args) && !_Map_has(name, ctx.scope))(
                                _v as Extract<Option<[number, Inline]>, { _tag: "Some" }> & {
                                  value: [
                                    Extract<Option<[number, Inline]>, { _tag: "Some" }>["value"][0],
                                    Extract<
                                      Extract<
                                        Option<[number, Inline]>,
                                        { _tag: "Some" }
                                      >["value"][1],
                                      { _tag: "InlineOp" }
                                    >,
                                  ];
                                },
                              )
                                ? (({ value: [n, { op }] }) => genOp(ctx, op, args, extra, sp))(
                                    _v as Extract<Option<[number, Inline]>, { _tag: "Some" }> & {
                                      value: [
                                        Extract<
                                          Option<[number, Inline]>,
                                          { _tag: "Some" }
                                        >["value"][0],
                                        Extract<
                                          Extract<
                                            Option<[number, Inline]>,
                                            { _tag: "Some" }
                                          >["value"][1],
                                          { _tag: "InlineOp" }
                                        >,
                                      ];
                                    },
                                  )
                                : _v._tag === "Some" &&
                                    _v.value[1]._tag === "InlineCall" &&
                                    (({ value: [n, { to }] }) =>
                                      n === length(args) && !_Map_has(name, ctx.scope))(
                                      _v as Extract<Option<[number, Inline]>, { _tag: "Some" }> & {
                                        value: [
                                          Extract<
                                            Option<[number, Inline]>,
                                            { _tag: "Some" }
                                          >["value"][0],
                                          Extract<
                                            Extract<
                                              Option<[number, Inline]>,
                                              { _tag: "Some" }
                                            >["value"][1],
                                            { _tag: "InlineCall" }
                                          >,
                                        ];
                                      },
                                    )
                                  ? (({ value: [n, { to }] }) =>
                                      gen(
                                        ctx,
                                        Ast.ECall(
                                          Ast.ERef(to, rsp),
                                          args,
                                          None as Option<string>,
                                          sp,
                                        ),
                                        extra,
                                      ))(
                                      _v as Extract<Option<[number, Inline]>, { _tag: "Some" }> & {
                                        value: [
                                          Extract<
                                            Option<[number, Inline]>,
                                            { _tag: "Some" }
                                          >["value"][0],
                                          Extract<
                                            Extract<
                                              Option<[number, Inline]>,
                                              { _tag: "Some" }
                                            >["value"][1],
                                            { _tag: "InlineCall" }
                                          >,
                                        ];
                                      },
                                    )
                                  : genCall(ctx, name, args, extra, sp))(
                              _Map_get(helperStem(name), inlineCalls),
                            ))(
                            _v as Extract<Expr, { _tag: "ECall" }> & {
                              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                              origin: Extract<
                                Extract<Expr, { _tag: "ECall" }>["origin"],
                                { _tag: "None" }
                              >;
                            },
                          )
                        : _v._tag === "ECall" &&
                            _v.fn._tag === "EField" &&
                            _v.fn.target._tag === "ERef" &&
                            _v.origin._tag === "None" &&
                            (({
                              fn: {
                                target: { name: ns },
                                name,
                              },
                              span: sp,
                            }) => !_Map_has(ns, ctx.scope) && !_Map_has(ns, ctx.globals))(
                              _v as Extract<Expr, { _tag: "ECall" }> & {
                                fn: Extract<
                                  Extract<Expr, { _tag: "ECall" }>["fn"],
                                  { _tag: "EField" }
                                > & {
                                  target: Extract<
                                    Extract<
                                      Extract<Expr, { _tag: "ECall" }>["fn"],
                                      { _tag: "EField" }
                                    >["target"],
                                    { _tag: "ERef" }
                                  >;
                                };
                                origin: Extract<
                                  Extract<Expr, { _tag: "ECall" }>["origin"],
                                  { _tag: "None" }
                                >;
                              },
                            )
                          ? (({
                              fn: {
                                target: { name: ns },
                                name,
                              },
                              span: sp,
                            }) =>
                              unsupported(
                                `call to '${ns}.${name}' (prelude namespaces)`,
                                sp,
                              ) as Result<WasmGen, PErr[]>)(
                              _v as Extract<Expr, { _tag: "ECall" }> & {
                                fn: Extract<
                                  Extract<Expr, { _tag: "ECall" }>["fn"],
                                  { _tag: "EField" }
                                > & {
                                  target: Extract<
                                    Extract<
                                      Extract<Expr, { _tag: "ECall" }>["fn"],
                                      { _tag: "EField" }
                                    >["target"],
                                    { _tag: "ERef" }
                                  >;
                                };
                                origin: Extract<
                                  Extract<Expr, { _tag: "ECall" }>["origin"],
                                  { _tag: "None" }
                                >;
                              },
                            )
                          : _v._tag === "ECall" && _v.origin._tag === "None"
                            ? (({ fn, args, span: sp }) =>
                                _Result_flatMap(
                                  (gf) =>
                                    _Result_flatMap(
                                      (s) => applyAll(ctx, gf.code, gf.rep, s, sp),
                                      genSeq(ctx, args, gf.extra),
                                    ),
                                  gen({ ...ctx, tail: false }, fn, extra),
                                ))(
                                _v as Extract<Expr, { _tag: "ECall" }> & {
                                  origin: Extract<
                                    Extract<Expr, { _tag: "ECall" }>["origin"],
                                    { _tag: "None" }
                                  >;
                                },
                              )
                            : _v._tag === "EPipe"
                              ? (({ left, right, fast, span: sp }) =>
                                  gen(ctx, pipeCall(left, right, fast, sp), extra))(_v)
                              : _v._tag === "ETernary"
                                ? (({ cond: c, thenE: t, elseE: f }) =>
                                    ((branch: WasmCtx) =>
                                      ((gc: Result<WasmGen, PErr[]>) =>
                                        ((gt: Result<WasmGen, PErr[]>) =>
                                          ((gf: Result<WasmGen, PErr[]>) =>
                                            ((_v) =>
                                              _v[0]._tag === "Ok" &&
                                              _v[1]._tag === "Ok" &&
                                              _v[2]._tag === "Ok"
                                                ? (([{ value: a }, { value: b }, { value: d }]) =>
                                                    ((rep: WasmRep) =>
                                                      Ok({
                                                        code: concat(
                                                          a.code,
                                                          block(
                                                            4,
                                                            rep,
                                                            concat(concat(b.code, [5]), d.code),
                                                          ),
                                                        ),
                                                        rep: rep,
                                                        extra: d.extra,
                                                      }) as Result<WasmGen, PErr[]>)(
                                                      join$(b.rep, d.rep),
                                                    ))(
                                                    _v as [
                                                      Extract<
                                                        [
                                                          Result<WasmGen, PErr[]>,
                                                          Result<WasmGen, PErr[]>,
                                                          Result<WasmGen, PErr[]>,
                                                        ][0],
                                                        { _tag: "Ok" }
                                                      >,
                                                      Extract<
                                                        [
                                                          Result<WasmGen, PErr[]>,
                                                          Result<WasmGen, PErr[]>,
                                                          Result<WasmGen, PErr[]>,
                                                        ][1],
                                                        { _tag: "Ok" }
                                                      >,
                                                      Extract<
                                                        [
                                                          Result<WasmGen, PErr[]>,
                                                          Result<WasmGen, PErr[]>,
                                                          Result<WasmGen, PErr[]>,
                                                        ][2],
                                                        { _tag: "Ok" }
                                                      >,
                                                    ],
                                                  )
                                                : (Err(
                                                    concat(
                                                      concat(errsOf(gc), errsOf(gt)),
                                                      errsOf(gf),
                                                    ),
                                                  ) as Result<WasmGen, PErr[]>))(
                                              _tuple(gc, gt, gf),
                                            ))(gen(branch, f, extraOr(gt, extraOr(gc, extra)))))(
                                          gen(branch, t, extraOr(gc, extra)),
                                        ))(genCond(ctx, c, extra)))({
                                      ...ctx,
                                      depth: ctx.depth + 1,
                                    }))(_v)
                                : _v._tag === "ELetIn"
                                  ? (({ name, nameSpan, annot, value, body }) =>
                                      ((gv: Result<WasmGen, PErr[]>) =>
                                        ((ve: WasmRep[]) =>
                                          ((rep: WasmRep) =>
                                            ((slot: number) =>
                                              ((gb: Result<WasmGen, PErr[]>) =>
                                                both(
                                                  gv,
                                                  gb,
                                                  _curry(2, (v: WasmGen, b: WasmGen) => ({
                                                    code: concat(
                                                      concat(concat(v.code, [33]), uleb(slot)),
                                                      b.code,
                                                    ),
                                                    rep: b.rep,
                                                    extra: b.extra,
                                                  })),
                                                ))(
                                                gen(
                                                  {
                                                    ...ctx,
                                                    scope: _Map_set(
                                                      name,
                                                      { slot: slot, rep: rep },
                                                      ctx.scope,
                                                    ),
                                                  },
                                                  body,
                                                  concat(ve, [rep]),
                                                ),
                                              ))(ctx.base + length(ve)))(
                                            _Result_match(
                                              gv,
                                              () => RNever as WasmRep,
                                              (g) => g.rep,
                                            ),
                                          ))(extraOr(gv, extra)))(
                                        _Result_map(
                                          (g: WasmGen) =>
                                            _Option_isSome(annot)
                                              ? fitTo(ctx, g, repAt(ctx, nameSpan))
                                              : g,
                                          gen({ ...ctx, tail: false }, value, extra),
                                        ),
                                      ))(_v)
                                  : _v._tag === "EDo"
                                    ? (({ exprs: es, span: sp }) =>
                                        _Option_match(
                                          _Array_get(length(es) - 1, es),
                                          () =>
                                            unsupported("empty do block", sp) as Result<
                                              WasmGen,
                                              PErr[]
                                            >,
                                          (last) => {
                                            const gs: Result<WasmSeq, PErr[]> = genSeq(
                                              ctx,
                                              _Array_take(length(es) - 1, es),
                                              extra,
                                            );
                                            const gl: Result<WasmGen, PErr[]> = gen(
                                              ctx,
                                              last,
                                              extraOr(gs, extra),
                                            );
                                            return both(
                                              gs,
                                              gl,
                                              _curry(2, (s: WasmSeq, l: WasmGen) => ({
                                                code: concat(
                                                  _Array_flatMap(
                                                    (c: number[]) => concat(c, [26]),
                                                    s.codes,
                                                  ),
                                                  l.code,
                                                ),
                                                rep: l.rep,
                                                extra: l.extra,
                                              })),
                                            );
                                          },
                                        ))(_v)
                                    : _v._tag === "ELoop"
                                      ? (({ params, body }) => genLoop(ctx, params, body, extra))(
                                          _v,
                                        )
                                      : _v._tag === "ERecord"
                                        ? (({ fields, spread, span: sp }) =>
                                            genRecord(ctx, fields, spread, extra, sp))(_v)
                                        : _v._tag === "ETuple"
                                          ? (({ elements: es, span: sp }) =>
                                              genRecord(
                                                ctx,
                                                map(
                                                  (le: [string, Expr]) =>
                                                    (([l, e]: [string, Expr]) => ({
                                                      name: l,
                                                      nameSpan: sp,
                                                      value: e,
                                                    }))(le),
                                                  tupleFields(es),
                                                ),
                                                None as Option<Expr>,
                                                extra,
                                                sp,
                                              ))(_v)
                                          : _v._tag === "EField"
                                            ? (({ target, name, span: sp }) =>
                                                _Result_flatMap(
                                                  (g) =>
                                                    ((_v) =>
                                                      _v._tag === "Some"
                                                        ? (({ value: [r, [j, rep]] }) =>
                                                            Ok({
                                                              code: concat(
                                                                g.code,
                                                                structGet(r.idx, j),
                                                              ),
                                                              rep: rep,
                                                              extra: g.extra,
                                                            }) as Result<WasmGen, PErr[]>)(
                                                            _v as Extract<
                                                              Option<[WasmRec, [number, WasmRep]]>,
                                                              { _tag: "Some" }
                                                            >,
                                                          )
                                                        : _v._tag === "None" &&
                                                            g.rep._tag === "RNever"
                                                          ? (Ok({
                                                              code: concat(g.code, [0]),
                                                              rep: RNever as WasmRep,
                                                              extra: g.extra,
                                                            }) as Result<WasmGen, PErr[]>)
                                                          : _v._tag === "None"
                                                            ? (unsupported(
                                                                `field access '.${name}'`,
                                                                sp,
                                                              ) as Result<WasmGen, PErr[]>)
                                                            : (() => {
                                                                throw new Error(
                                                                  "non-exhaustive match",
                                                                );
                                                              })())(
                                                      _Option_flatMap(
                                                        (r: WasmRec) =>
                                                          _Option_map(
                                                            (jr: [number, WasmRep]) =>
                                                              _tuple(r, jr),
                                                            fieldOf(r, name),
                                                          ),
                                                        recOf(ctx, g.rep),
                                                      ),
                                                    ),
                                                  gen({ ...ctx, tail: false }, target, extra),
                                                ))(_v)
                                            : _v._tag === "EMatch"
                                              ? (({ scrutinee: scrut, arms }) =>
                                                  genMatch(ctx, scrut, arms, extra))(_v)
                                              : _v._tag === "EArr"
                                                ? (({ elements: elems, span: sp }) =>
                                                    genArr(ctx, elems, extra, sp))(_v)
                                                : _v._tag === "ERecur"
                                                  ? (({ args, span: sp }) =>
                                                      _Option_match(
                                                        ctx.loopAt,
                                                        () =>
                                                          unsupported(
                                                            "recur outside a loop",
                                                            sp,
                                                          ) as Result<WasmGen, PErr[]>,
                                                        (l) =>
                                                          _Result_map(
                                                            (s: WasmSeq) => ({
                                                              code: concat(
                                                                concat(
                                                                  concat(
                                                                    flat(s.codes),
                                                                    setAll(l.slots),
                                                                  ),
                                                                  [12],
                                                                ),
                                                                uleb(ctx.depth - l.label),
                                                              ),
                                                              rep: RNever as WasmRep,
                                                              extra: s.extra,
                                                            }),
                                                            genSeq(ctx, args, extra),
                                                          ),
                                                      ))(_v)
                                                  : ((other) =>
                                                      unsupported(
                                                        exprKind(other),
                                                        exprSpan(other),
                                                      ) as Result<WasmGen, PErr[]>)(_v))(e);
const entry: _Curry<[locals: WasmRep[], code: number[]], number[]> = _curry(
  2,
  (locals: WasmRep[], code: number[]) => {
    const body: number[] = concat(
      concat(vec(map((r: WasmRep) => concat([1], valType(r)), locals)), code),
      [11],
    );
    return concat(uleb(length(body)), body);
  },
);
const ctxOf: <Y>(
  shared: {
    cbs: Map<number, number>;
    froms: Map<number, number>;
    tojs: Map<number, number>;
    shows: Map<number, number>;
    cmps: Map<number, number>;
    eqs: Map<number, number>;
    globals: Map<
      string,
      {
        body: Expr;
        index: number;
        name: string;
        rep: WasmRep;
        sp: { end: number; start: number };
        tys: Map<string, Ty>;
      }
    >;
    externs: Map<
      string,
      { args: number[][]; back: number[]; call: number[]; params: WasmXPos[]; result: WasmXPos }
    >;
    imports: Map<string, number>;
    strs: Map<string, number>;
    failed: Set<string>;
    paps: Map<string, { clos: number[]; envs: number[]; first: number }>;
    arrs: Map<number, { elem: WasmRep; idx: number }>;
    arrows: Map<number, { clo: number; code: number; param: WasmRep; result: WasmRep }>;
    bases: Map<string, number>;
    names: Map<number, string>;
    recs: Map<string, { fields: WasmRep[]; idx: number; labels: string[]; ord: boolean }>;
    byBase: Map<
      number,
      {
        base: number;
        fields: WasmRep[];
        idx: number;
        keys: string[];
        siblings: number;
        tag: number;
        tagKey: string;
        tagLit: string;
      }[]
    >;
    ctors: Map<
      string,
      {
        base: number;
        fields: WasmRep[];
        idx: number;
        keys: string[];
        siblings: number;
        tag: number;
        tagKey: string;
        tagLit: string;
      }
    >;
    rt: Map<
      string,
      {
        body: Expr;
        exported: boolean;
        index: number;
        name: string;
        params: string[];
        sig: { params: WasmRep[]; result: WasmRep };
        tys: Map<string, Ty>;
      }
    >;
    fns: Map<
      string,
      {
        body: Expr;
        exported: boolean;
        index: number;
        name: string;
        params: string[];
        sig: { params: WasmRep[]; result: WasmRep };
        tys: Map<string, Ty>;
      }
    >;
  } & Y,
  tys: Map<string, Ty>,
  scope: Map<string, WasmLocal>,
  base: number,
  tail: boolean,
) => WasmCtx = _curry(
  5,
  <Y>(
    shared: {
      cbs: Map<number, number>;
      froms: Map<number, number>;
      tojs: Map<number, number>;
      shows: Map<number, number>;
      cmps: Map<number, number>;
      eqs: Map<number, number>;
      globals: Map<
        string,
        {
          body: Expr;
          index: number;
          name: string;
          rep: WasmRep;
          sp: { end: number; start: number };
          tys: Map<string, Ty>;
        }
      >;
      externs: Map<
        string,
        { args: number[][]; back: number[]; call: number[]; params: WasmXPos[]; result: WasmXPos }
      >;
      imports: Map<string, number>;
      strs: Map<string, number>;
      failed: Set<string>;
      paps: Map<string, { clos: number[]; envs: number[]; first: number }>;
      arrs: Map<number, { elem: WasmRep; idx: number }>;
      arrows: Map<number, { clo: number; code: number; param: WasmRep; result: WasmRep }>;
      bases: Map<string, number>;
      names: Map<number, string>;
      recs: Map<string, { fields: WasmRep[]; idx: number; labels: string[]; ord: boolean }>;
      byBase: Map<
        number,
        {
          base: number;
          fields: WasmRep[];
          idx: number;
          keys: string[];
          siblings: number;
          tag: number;
          tagKey: string;
          tagLit: string;
        }[]
      >;
      ctors: Map<
        string,
        {
          base: number;
          fields: WasmRep[];
          idx: number;
          keys: string[];
          siblings: number;
          tag: number;
          tagKey: string;
          tagLit: string;
        }
      >;
      rt: Map<
        string,
        {
          body: Expr;
          exported: boolean;
          index: number;
          name: string;
          params: string[];
          sig: { params: WasmRep[]; result: WasmRep };
          tys: Map<string, Ty>;
        }
      >;
      fns: Map<
        string,
        {
          body: Expr;
          exported: boolean;
          index: number;
          name: string;
          params: string[];
          sig: { params: WasmRep[]; result: WasmRep };
          tys: Map<string, Ty>;
        }
      >;
    } & Y,
    tys: Map<string, Ty>,
    scope: Map<string, WasmLocal>,
    base: number,
    tail: boolean,
  ) => ({
    fns: shared.fns,
    rt: shared.rt,
    ctors: shared.ctors,
    byBase: shared.byBase,
    recs: shared.recs,
    names: shared.names,
    bases: shared.bases,
    arrows: shared.arrows,
    arrs: shared.arrs,
    paps: shared.paps,
    tys: tys,
    failed: shared.failed,
    strs: shared.strs,
    imports: shared.imports,
    externs: shared.externs,
    globals: shared.globals,
    eqs: shared.eqs,
    cmps: shared.cmps,
    shows: shared.shows,
    tojs: shared.tojs,
    froms: shared.froms,
    cbs: shared.cbs,
    scope: scope,
    base: base,
    depth: 0,
    loopAt: None,
    tail: tail,
    ret: RNever as WasmRep,
  }),
);
const fnBody: <A>(
  shared: {
    cbs: Map<number, number>;
    froms: Map<number, number>;
    tojs: Map<number, number>;
    shows: Map<number, number>;
    cmps: Map<number, number>;
    eqs: Map<number, number>;
    globals: Map<string, WasmGlobal>;
    externs: Map<string, WasmExtern>;
    imports: Map<string, number>;
    strs: Map<string, number>;
    failed: Set<string>;
    paps: Map<string, WasmPap>;
    arrs: Map<number, WasmArr>;
    arrows: Map<number, WasmArrow>;
    bases: Map<string, number>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    ctors: Map<string, WasmCtor>;
    rt: Map<string, WasmFn>;
    fns: Map<string, WasmFn>;
  } & A,
  f: WasmFn,
) => Result<number[], PErr[]> = _curry(
  2,
  <A>(
    shared: {
      cbs: Map<number, number>;
      froms: Map<number, number>;
      tojs: Map<number, number>;
      shows: Map<number, number>;
      cmps: Map<number, number>;
      eqs: Map<number, number>;
      globals: Map<string, WasmGlobal>;
      externs: Map<string, WasmExtern>;
      imports: Map<string, number>;
      strs: Map<string, number>;
      failed: Set<string>;
      paps: Map<string, WasmPap>;
      arrs: Map<number, WasmArr>;
      arrows: Map<number, WasmArrow>;
      bases: Map<string, number>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      ctors: Map<string, WasmCtor>;
      rt: Map<string, WasmFn>;
      fns: Map<string, WasmFn>;
    } & A,
    f: WasmFn,
  ) => {
    const scope: Map<string, WasmLocal> = (() => {
      let i: number = 0;
      let acc: Map<string, WasmLocal> = new Map<string, WasmLocal>();
      while (true) {
        const _step = ((_v) =>
          _v[0]._tag === "Some" && _v[1]._tag === "Some"
            ? (([{ value: n }, { value: rep }]) =>
                _recur(i + 1, _Map_set(n, { slot: i, rep: rep }, acc)))(
                _v as [
                  Extract<[Option<string>, Option<WasmRep>][0], { _tag: "Some" }>,
                  Extract<[Option<string>, Option<WasmRep>][1], { _tag: "Some" }>,
                ],
              )
            : _done(acc))(_tuple(_Array_get(i, f.params), _Array_get(i, f.sig.params)));
        if (_step._tag === "recur") {
          [i, acc] = _step.args;
          continue;
        }
        return _step.value;
      }
    })();
    const ctx: WasmCtx = {
      ...ctxOf(shared, f.tys, scope, length(f.params), true),
      ret: f.sig.result,
    };
    return _Result_map(
      (g: WasmGen) => {
        const fit: WasmGen = fitTo(ctx, g, f.sig.result);
        return entry(fit.extra, fit.code);
      },
      gen(ctx, f.body, [] as WasmRep[]),
    );
  },
);
const maxInitLocals: number = 10000;
const maxLocals: number = 50000;
const initParts: <A>(
  shared: {
    cbs: Map<number, number>;
    froms: Map<number, number>;
    tojs: Map<number, number>;
    shows: Map<number, number>;
    cmps: Map<number, number>;
    eqs: Map<number, number>;
    globals: Map<string, WasmGlobal>;
    externs: Map<string, WasmExtern>;
    imports: Map<string, number>;
    strs: Map<string, number>;
    failed: Set<string>;
    paps: Map<string, WasmPap>;
    arrs: Map<number, WasmArr>;
    arrows: Map<number, WasmArrow>;
    bases: Map<string, number>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    ctors: Map<string, WasmCtor>;
    rt: Map<string, WasmFn>;
    fns: Map<string, WasmFn>;
  } & A,
  globals: WasmGlobal[],
) => Result<WasmGen[], PErr[]> = _curry(
  2,
  <A>(
    shared: {
      cbs: Map<number, number>;
      froms: Map<number, number>;
      tojs: Map<number, number>;
      shows: Map<number, number>;
      cmps: Map<number, number>;
      eqs: Map<number, number>;
      globals: Map<string, WasmGlobal>;
      externs: Map<string, WasmExtern>;
      imports: Map<string, number>;
      strs: Map<string, number>;
      failed: Set<string>;
      paps: Map<string, WasmPap>;
      arrs: Map<number, WasmArr>;
      arrows: Map<number, WasmArrow>;
      bases: Map<string, number>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      ctors: Map<string, WasmCtor>;
      rt: Map<string, WasmFn>;
      fns: Map<string, WasmFn>;
    } & A,
    globals: WasmGlobal[],
  ) =>
    reduce(
      _curry(2, (acc: Result<WasmGen[], PErr[]>, g: WasmGlobal) => {
        const ctx: WasmCtx = ctxOf(shared, g.tys, new Map<string, WasmLocal>(), 0, false);
        const fresh: WasmGen = { code: [], rep: RNever as WasmRep, extra: [] };
        const genIn: (a: WasmRep[]) => Result<WasmGen, PErr[]> = (extra: WasmRep[]) =>
          _Result_map((b: WasmGen) => fitTo(ctx, b, g.rep), gen(ctx, g.body, extra));
        const parts: WasmGen[] = _Result_match(
          acc,
          () => [] as WasmGen[],
          (ps) => ps,
        );
        const last: Option<WasmGen> = _Array_get(length(parts) - 1, parts);
        const full: boolean = _Option_exists(
          (p: WasmGen) => length(p.extra) >= maxInitLocals,
          last,
        );
        const prev: WasmGen[] = full ? parts : _Array_take(length(parts) - 1, parts);
        const cur: WasmGen = full ? fresh : _Option_unwrapOr(fresh, last);
        const placed: Result<[WasmGen[], WasmGen, WasmGen], PErr[]> = _Result_flatMap(
          (b: WasmGen) =>
            length(b.extra) > maxLocals && length(cur.code) > 0
              ? _Result_map((b2: WasmGen) => _tuple(parts, fresh, b2), genIn([] as WasmRep[]))
              : (Ok(_tuple(prev, cur, b)) as Result<[WasmGen[], WasmGen, WasmGen], PErr[]>),
          genIn(cur.extra),
        );
        return both(
          acc,
          placed,
          _curry(2, (_: WasmGen[], p: [WasmGen[], WasmGen, WasmGen]) =>
            (([before, into, b]: [WasmGen[], WasmGen, WasmGen]) =>
              concat(before, [
                {
                  code: concat(concat(concat(into.code, b.code), [36]), uleb(g.index)),
                  rep: RNever as WasmRep,
                  extra: b.extra,
                },
              ]))(p),
          ),
        );
      }),
      Ok([] as WasmGen[]) as Result<WasmGen[], PErr[]>,
      globals,
    ),
);
const globalType: (rep: WasmRep) => number[] = (rep: WasmRep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return concat([99], sleb(i));
    }
    default: {
      const r = $match;
      return valType(r);
    }
  }
};
const globalInit: (rep: WasmRep) => number[] = (rep: WasmRep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat([68], f64Bytes(0));
    }
    case "RStr": {
      return [208, 111];
    }
    case "RRef": {
      const { base: i } = $match;
      return concat([208], sleb(i));
    }
    default: {
      return [65, 0];
    }
  }
};
const EqRecord = (r: WasmRec): WasmEqShape => ({ _tag: "EqRecord", r });
const EqArray = (a: WasmArr): WasmEqShape => ({ _tag: "EqArray", a });
const EqVariant = _curry(2, (base, ctors) => ({ _tag: "EqVariant", base, ctors })) as (
  base: number,
  ctors: WasmCtor[],
) => WasmEqShape;
const EqSet = _curry(2, (r, arr) => ({ _tag: "EqSet", r, arr })) as (
  r: WasmRec,
  arr: WasmArr,
) => WasmEqShape;
const EqMap = _curry(3, (r, arr, entry) => ({ _tag: "EqMap", r, arr, entry })) as (
  r: WasmRec,
  arr: WasmArr,
  entry: WasmRec,
) => WasmEqShape;
const EqList: WasmEqShape = { _tag: "EqList" };
const EqOpaque: WasmEqShape = { _tag: "EqOpaque" };
const collShape: <A, B>(
  tys: { arrs: Map<number, WasmArr>; recs: Map<A, WasmRec>; names: Map<number, A> } & B,
  r: WasmRec,
) => WasmEqShape = _curry(
  2,
  <A, B>(
    tys: { arrs: Map<number, WasmArr>; recs: Map<A, WasmRec>; names: Map<number, A> } & B,
    r: WasmRec,
  ) => {
    const arr: Option<WasmArr> = ((_v) =>
      _v._tag === "Some" && _v.value._tag === "RRef"
        ? (({ value: { base: j } }) => _Map_get(j, tys.arrs))(
            _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
            },
          )
        : (None as Option<WasmArr>))(_Array_head(r.fields));
    const entry: Option<WasmRec> = _Option_flatMap((a: WasmArr) => {
      const $match = a.elem;
      switch ($match._tag) {
        case "RRef": {
          const { base: t } = $match;
          return _Option_flatMap((k: A) => _Map_get(k, tys.recs), _Map_get(t, tys.names));
        }
        default: {
          return None as Option<WasmRec>;
        }
      }
    }, arr);
    return ((_v) =>
      _v[0] === true && _v[1]._tag === "Some"
        ? (([, { value: a }]) => EqSet(r, a))(
            _v as [
              [boolean, Option<WasmArr>, Option<WasmRec>][0],
              Extract<[boolean, Option<WasmArr>, Option<WasmRec>][1], { _tag: "Some" }>,
              [boolean, Option<WasmArr>, Option<WasmRec>][2],
            ],
          )
        : _v[0] === false && _v[1]._tag === "Some" && _v[2]._tag === "Some"
          ? (([, { value: a }, { value: e }]) => EqMap(r, a, e))(
              _v as [
                [boolean, Option<WasmArr>, Option<WasmRec>][0],
                Extract<[boolean, Option<WasmArr>, Option<WasmRec>][1], { _tag: "Some" }>,
                Extract<[boolean, Option<WasmArr>, Option<WasmRec>][2], { _tag: "Some" }>,
              ],
            )
          : (EqOpaque as WasmEqShape))(
      _tuple(eq(_Array_head(r.labels), Some(setLabel) as Option<string>), arr, entry),
    );
  },
);
const eqShape: <A>(
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  i: number,
) => WasmEqShape = _curry(
  2,
  <A>(
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    i: number,
  ) =>
    ((_v) =>
      _v[0]._tag === "Some"
        ? (([{ value: a }]) => EqArray(a))(
            _v as [
              Extract<[Option<WasmArr>, Option<string>][0], { _tag: "Some" }>,
              [Option<WasmArr>, Option<string>][1],
            ],
          )
        : _v[0]._tag === "None" && _v[1]._tag === "Some"
          ? (([, { value: k }]) =>
              ((_v) =>
                _v._tag === "Some" && (({ value: r }) => isColl(r))(_v)
                  ? (({ value: r }) => collShape(tys, r))(_v)
                  : _v._tag === "Some"
                    ? (({ value: r }) => EqRecord(r))(_v)
                    : _v._tag === "None" && _Str_startsWith(`${listTy}<`, k)
                      ? (EqList as WasmEqShape)
                      : _v._tag === "None"
                        ? _Option_match(
                            _Map_get(i, tys.byBase),
                            () => EqOpaque as WasmEqShape,
                            (cs) => EqVariant(i, cs),
                          )
                        : (() => {
                            throw new Error("non-exhaustive match");
                          })())(_Map_get(k, tys.recs)))(
              _v as [
                Extract<[Option<WasmArr>, Option<string>][0], { _tag: "None" }>,
                Extract<[Option<WasmArr>, Option<string>][1], { _tag: "Some" }>,
              ],
            )
          : (EqOpaque as WasmEqShape))(_tuple(_Map_get(i, tys.arrs), _Map_get(i, tys.names))),
);
const eqParts: (shape: WasmEqShape) => WasmRep[] = (shape: WasmEqShape) => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return r.fields;
    }
    case "EqArray": {
      const { a } = $match;
      return [a.elem];
    }
    case "EqVariant": {
      const { ctors: cs } = $match;
      return _Array_flatMap((c: WasmCtor) => c.fields, cs);
    }
    case "EqSet": {
      const { arr: a } = $match;
      return [a.elem];
    }
    case "EqMap": {
      const { entry: e } = $match;
      return e.fields;
    }
    case "EqList": {
      return [] as WasmRep[];
    }
    case "EqOpaque": {
      return [] as WasmRep[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const eqLocal = (shape: WasmEqShape, strs: boolean): boolean =>
  shape._tag !== "EqOpaque" &&
  shape._tag !== "EqList" &&
  (strs || !_Array_contains(RStr as WasmRep, eqParts(shape)));
const eqReach: <A>(
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  root: number,
) => number[] = _curry(
  2,
  <A>(
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    root: number,
  ) => {
    let todo: number[] = [root];
    let seen: number[] = [] as number[];
    while (true) {
      const _step = ((_v) =>
        _v.length === 0
          ? _done(seen)
          : _v.length >= 1 && (([i, ...rest]) => _Array_contains(i, seen))(_v)
            ? (([i, ...rest]) => _recur(rest, seen))(_v)
            : _v.length >= 1
              ? (([i, ...rest]) =>
                  _recur(
                    concat(
                      rest,
                      _Array_flatMap(
                        (r: WasmRep) => {
                          const $match = r;
                          switch ($match._tag) {
                            case "RRef": {
                              const { base: j } = $match;
                              return [j];
                            }
                            default: {
                              return [] as number[];
                            }
                          }
                        },
                        eqParts(eqShape(tys, i)),
                      ),
                    ),
                    concat(seen, [i]),
                  ))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(todo);
      if (_step._tag === "recur") {
        [todo, seen] = _step.args;
        continue;
      }
      return _step.value;
    }
  },
);
const calls = (name: string, e: Expr): boolean =>
  _Option_isSome(
    _Array_find(
      (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n === name)(r),
      freeRefs(e, new Set<string>()),
    ),
  );
const tyRoots = (ty: Ty, bases: Map<string, number>): number[] =>
  concat(
    ((_v) =>
      _v._tag === "Some" && _v.value._tag === "RRef"
        ? (({ value: { base: i } }) => [i])(
            _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
            },
          )
        : ([] as number[]))(repOf$(ty, bases)),
    ((_v) =>
      _v._tag === "TyCon"
        ? (({ args }) => _Array_flatMap((a: Ty) => tyRoots(a, bases), args))(_v)
        : _v._tag === "TyFn"
          ? (({ from: a, to: b }) => concat(tyRoots(a, bases), tyRoots(b, bases)))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => rowRoots(row, bases))(_v)
            : ([] as number[]))(Schemes.widenLits(ty)),
  );
const rowRoots = (row: Row, bases: Map<string, number>): number[] => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, optional: fo, rest } = $match;
      const t: Ty = optTy(ft, fo);
      return concat(tyRoots(t, bases), rowRoots(rest, bases));
    }
    default: {
      return [] as number[];
    }
  }
};
const eqRoots = (e: Expr, tys: Map<string, Ty>, bases: Map<string, number>): number[] =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    (({ fn: { name: f }, args, origin }) =>
      (f === "eq" && eq(origin, Some("op") as Option<string>)) ||
      (helperStem(f) === "__wasm_eqv" && length(args) === 2))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name: f }, args, origin }) =>
          ((rep: WasmRep) =>
            concat(
              ((_v) => (_v._tag === "RRef" ? (({ base: i }) => [i])(_v) : ([] as number[])))(rep),
              _Array_flatMap((c: Expr) => eqRoots(c, tys, bases), args),
            ))(
            reduce(
              join,
              RNever as WasmRep,
              map(
                (a: Expr) =>
                  _Option_unwrapOr(
                    RNever as WasmRep,
                    _Option_flatMap(
                      (t: Ty) => repOf$(t, bases),
                      _Map_get(spanKey(exprSpan(a)), tys),
                    ),
                  ),
                args,
              ),
            ),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _Array_flatMap((c: Expr) => eqRoots(c, tys, bases), children(e)))(e);
const cmpRoots = (e: Expr, tys: Map<string, Ty>, bases: Map<string, number>): number[] =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.args.length === 2 &&
    (({ fn: { name: f }, args: [a, b] }) =>
      f === "compare" || f === "prelude:compare" || helperStem(f) === "__wasm_compare")(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name: f }, args: [a, b] }) =>
          concat(
            concat(
              _Option_mapOr(
                [] as number[],
                (r: WasmRep) => {
                  const $match = r;
                  switch ($match._tag) {
                    case "RRef": {
                      const { base: i } = $match;
                      return [i];
                    }
                    default: {
                      return [] as number[];
                    }
                  }
                },
                _Option_flatMap((t: Ty) => repOf$(t, bases), _Map_get(spanKey(exprSpan(a)), tys)),
              ),
              cmpRoots(a, tys, bases),
            ),
            cmpRoots(b, tys, bases),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _Array_flatMap((c: Expr) => cmpRoots(c, tys, bases), children(e)))(e);
const cmpLocal: <A>(
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
  } & A,
  i: number,
  strs: boolean,
) => boolean = _curry(
  3,
  <A>(
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
    } & A,
    i: number,
    strs: boolean,
  ) => {
    const shape: WasmEqShape = eqShape(tys, i);
    return (
      eqLocal(shape, strs) &&
      !maybeDict(tys, shape) &&
      ((_v) =>
        _v._tag === "EqVariant"
          ? (({ ctors: cs }) =>
              _Option_mapOr(false, (c: WasmCtor) => c.siblings === length(cs), _Array_head(cs)) &&
              (!ownTag(cs) ||
                _Option_isNone(
                  _Array_find(
                    (ok: boolean) => !ok,
                    _Array_flatMap(
                      (c: WasmCtor) => map((d: WasmCtor) => tagOrder(c, d).typed, cs),
                      cs,
                    ),
                  ),
                )))(_v)
          : true)(shape)
    );
  },
);
const maybeDict: <A>(tys: { dicts: boolean } & A, shape: WasmEqShape) => boolean = _curry(
  2,
  <A>(tys: { dicts: boolean } & A, shape: WasmEqShape) => {
    const $match = shape;
    switch ($match._tag) {
      case "EqMap": {
        const { entry: e } = $match;
        return tys.dicts && eq(_Array_head(e.fields), Some(RStr as WasmRep) as Option<WasmRep>);
      }
      default: {
        return false;
      }
    }
  },
);
const ownTag: (cs: WasmCtor[]) => boolean = (cs: WasmCtor[]) =>
  _Option_isSome(_Array_find((c: WasmCtor) => c.tagKey !== "_tag", cs));
const tagStep = (
  c: WasmCtor,
  d: WasmCtor,
  xs: [string, number][],
  ys: [string, number][],
  same: [number, number][],
  typed: boolean,
): { same: [number, number][]; last: number; typed: boolean } =>
  ((_v) =>
    _v[0].length >= 1 && _v[1].length >= 1
      ? (([[[a, i], ...xr], [[b, j], ...yr]]) =>
          a !== b
            ? { same: same, last: compare(a, b) < 0 ? 1 : -1, typed: typed }
            : i >= 0 && j >= 0
              ? tagStep(
                  c,
                  d,
                  xr,
                  yr,
                  concat(same, [_tuple(i, j)]),
                  typed && eq(_Array_get(i, c.fields), _Array_get(j, d.fields)),
                )
              : c.tagLit === d.tagLit
                ? tagStep(c, d, xr, yr, same, typed)
                : { same: same, last: compare(c.tagLit, d.tagLit), typed: typed })(_v)
      : _v[0].length === 0 && _v[1].length === 0
        ? { same: same, last: 0, typed: typed }
        : _v[0].length === 0
          ? { same: same, last: -1, typed: typed }
          : _v[1].length === 0
            ? { same: same, last: 1, typed: typed }
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_tuple(xs, ys));
const tagOrder = (
  c: WasmCtor,
  d: WasmCtor,
): { same: [number, number][]; last: number; typed: boolean } => {
  const keyed: (a: WasmCtor) => [string, number][] = (x: WasmCtor) =>
    _Array_sortBy(
      (ki: [string, number]) => (([k, ,]: [string, number]) => k)(ki),
      concat(
        [_tuple(x.tagKey, -1)],
        map(
          (ik: [number, string]) => (([i, k]: [number, string]) => _tuple(k, i))(ik),
          indexed(x.keys),
        ),
      ),
    );
  return tagStep(c, d, keyed(c), keyed(d), [] as [number, number][], true);
};
const cmpVal = (
  rep: WasmRep,
  ca: number[],
  cb: number[],
  cmps: Map<number, number>,
  strCmp: number,
): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(concat(concat(concat(concat(ca, cb), [100]), ca), cb), [99, 107]);
    }
    case "RStr": {
      return concat(concat(concat(ca, cb), [16]), uleb(strCmp));
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(concat(concat(ca, cb), [16]), uleb(_Option_unwrapOr(0, _Map_get(i, cmps))));
    }
    default: {
      return concat(concat(concat(concat(concat(ca, cb), [75]), ca), cb), [73, 107]);
    }
  }
};
const firstNonzero = (cs: number[][], r: number): number[] =>
  ((_v) =>
    _v.length === 0
      ? [65, 0]
      : _v.length >= 1
        ? (([c, ...rest]) =>
            concat(
              concat(
                concat(concat(concat(concat(c, tee(r)), [4, 127]), get(r)), [5]),
                firstNonzero(rest, r),
              ),
              [11],
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(cs);
const positional: (k: string) => boolean = (k: string) => {
  const rest: string = _Str_slice(1, _Str_length(k), k);
  return (
    _Str_startsWith("_", k) &&
    _Str_length(rest) > 0 &&
    !_Option_isSome(
      _Array_find((ch: string) => !_Str_contains(ch, "0123456789"), _Str_chars(rest)),
    ) &&
    (rest === "0" || !_Str_startsWith("0", rest))
  );
};
const fieldKey: (k: string) => [number, number, string] = (k: string) =>
  positional(k) ? _tuple(0, _Str_length(k), k) : _tuple(1, 0, k);
const recOrder: (r: WasmRec) => number[] = (r: WasmRec) => {
  const tuple: boolean = isTupleRec(r);
  const tag: Option<[number, string]> = _Array_find(
    (jl: [number, string]) =>
      (([j, l]: [number, string]) =>
        l === "_tag" && eq(_Array_get(j, r.fields), Some(RStr as WasmRep) as Option<WasmRep>))(jl),
    indexed(r.labels),
  );
  return ((_v) =>
    _v._tag === "Some"
      ? (({ value: [t] }) => [
          t,
          ...map(
            (jl: [number, string]) => (([j, ,]: [number, string]) => j)(jl),
            _Array_sortBy(
              (jl: [number, string]) => (([, l]: [number, string]) => fieldKey(l))(jl),
              filter(
                (jl: [number, string]) => (([j, ,]: [number, string]) => j !== t)(jl),
                indexed(r.labels),
              ),
            ),
          ),
        ])(_v as Extract<Option<[number, string]>, { _tag: "Some" }>)
      : _v._tag === "None"
        ? map(
            (jl: [number, string]) => (([j, ,]: [number, string]) => j)(jl),
            _Array_sortBy(
              (jl: [number, string]) =>
                (([, l]: [number, string]) => _tuple(tuple ? _Str_length(l) : 0, l))(jl),
              indexed(r.labels),
            ),
          )
        : (() => {
            throw new Error("non-exhaustive match");
          })())(tag);
};
const ctorOrder: (c: WasmCtor) => number[] = (c: WasmCtor) =>
  map(
    (jk: [number, string]) => (([j, ,]: [number, string]) => j)(jk),
    _Array_sortBy(
      (jk: [number, string]) => (([, k]: [number, string]) => fieldKey(k))(jk),
      indexed(c.keys),
    ),
  );
const cmpBody = (
  shape: WasmEqShape,
  cmps: Map<number, number>,
  strCmp: number,
  roots: Map<number, number>,
): number[] =>
  ((_v) =>
    _v._tag === "EqRecord"
      ? (({ r }) =>
          entry(
            [RI32 as WasmRep],
            firstNonzero(
              map(
                (j: number) =>
                  cmpVal(
                    _Option_unwrapOr(RF64 as WasmRep, _Array_get(j, r.fields)),
                    concat(get(0), structGet(r.idx, j)),
                    concat(get(1), structGet(r.idx, j)),
                    cmps,
                    strCmp,
                  ),
                recOrder(r),
              ),
              2,
            ),
          ))(_v)
      : _v._tag === "EqVariant" && (({ base, ctors: cs }) => ownTag(cs))(_v)
        ? (({ base, ctors: cs }) =>
            ((isTag: (a: number, b: WasmCtor) => number[]) =>
              entry(
                [RI32 as WasmRep],
                concat(
                  flat(
                    map(
                      (c: WasmCtor) =>
                        concat(
                          concat(
                            isTag(0, c),
                            flat(
                              map((d: WasmCtor) => {
                                const o: {
                                  same: [number, number][];
                                  last: number;
                                  typed: boolean;
                                } = tagOrder(c, d);
                                return concat(
                                  concat(
                                    isTag(1, d),
                                    firstNonzero(
                                      concat(
                                        map(
                                          (ij: [number, number]) =>
                                            (([i, j]: [number, number]) =>
                                              cmpVal(
                                                _Option_unwrapOr(
                                                  RF64 as WasmRep,
                                                  _Array_get(i, c.fields),
                                                ),
                                                concat(
                                                  concat(get(0), refCast(c.idx)),
                                                  structGet(c.idx, i + 1),
                                                ),
                                                concat(
                                                  concat(get(1), refCast(d.idx)),
                                                  structGet(d.idx, j + 1),
                                                ),
                                                cmps,
                                                strCmp,
                                              ))(ij),
                                          o.same,
                                        ),
                                        [[65, o.last < 0 ? 127 : o.last]],
                                      ),
                                      2,
                                    ),
                                  ),
                                  [15, 11],
                                );
                              }, cs),
                            ),
                          ),
                          [11],
                        ),
                      cs,
                    ),
                  ),
                  [0],
                ),
              ))(
              _curry(2, (s: number, c: WasmCtor) =>
                concat(
                  concat(concat(concat(get(s), structGet(base, 0)), [65]), sleb(c.tag)),
                  [70, 4, 64],
                ),
              ),
            ))(_v)
        : _v._tag === "EqVariant"
          ? (({ base, ctors: cs }) =>
              ((tag: (a: number) => number[]) =>
                ((ranked: number[]) =>
                  ((monotone: boolean) =>
                    (() => {
                      const rank: (a: number) => number[] = (s: number) =>
                        monotone
                          ? tag(s)
                          : concat(
                              [65, 0],
                              flat(
                                map(
                                  (rt: [number, number]) =>
                                    (([r, t]: [number, number]) =>
                                      concat(
                                        concat(
                                          concat(concat(concat(tag(s), [65]), sleb(t)), [70, 65]),
                                          sleb(r),
                                        ),
                                        [108, 106],
                                      ))(rt),
                                  indexed(ranked),
                                ),
                              ),
                            );
                      const payload: (a: WasmCtor[]) => number[] = (cs: WasmCtor[]) =>
                        ((_v) =>
                          _v.length === 0
                            ? [65, 0]
                            : _v.length >= 1
                              ? (([c, ...rest]) =>
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(concat(tag(0), [65]), sleb(c.tag)),
                                            [70, 4, 127],
                                          ),
                                          firstNonzero(
                                            map(
                                              (j: number) =>
                                                cmpVal(
                                                  _Option_unwrapOr(
                                                    RF64 as WasmRep,
                                                    _Array_get(j, c.fields),
                                                  ),
                                                  concat(
                                                    concat(get(0), refCast(c.idx)),
                                                    structGet(c.idx, j + 1),
                                                  ),
                                                  concat(
                                                    concat(get(1), refCast(c.idx)),
                                                    structGet(c.idx, j + 1),
                                                  ),
                                                  cmps,
                                                  strCmp,
                                                ),
                                              ctorOrder(c),
                                            ),
                                            2,
                                          ),
                                        ),
                                        [5],
                                      ),
                                      payload(rest),
                                    ),
                                    [11],
                                  ))(_v)
                              : (() => {
                                  throw new Error("non-exhaustive match");
                                })())(cs);
                      return entry(
                        [RI32 as WasmRep],
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(concat(concat(rank(0), rank(1)), [75]), rank(0)),
                                        rank(1),
                                      ),
                                      [73, 107],
                                    ),
                                    tee(2),
                                  ),
                                  [4, 127],
                                ),
                                get(2),
                              ),
                              [5],
                            ),
                            payload(filter((c: WasmCtor) => length(c.fields) > 0, cs)),
                          ),
                          [11],
                        ),
                      );
                    })())(
                    eq(
                      ranked,
                      map((c: WasmCtor) => c.tag, cs),
                    ),
                  ))(
                  map(
                    (c: WasmCtor) => c.tag,
                    _Array_sortBy((c: WasmCtor) => c.tagLit, cs),
                  ),
                ))((s: number) => concat(get(s), structGet(base, 0))))(_v)
          : _v._tag === "EqArray"
            ? (({ a }) =>
                ((at: (a: number) => number[]) =>
                  entry(
                    [RI32 as WasmRep, RI32 as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              concat(
                                                concat(
                                                  concat(
                                                    concat(
                                                      concat(
                                                        concat(
                                                          concat(
                                                            concat(
                                                              concat(
                                                                concat(
                                                                  concat(
                                                                    concat(
                                                                      concat(
                                                                        concat(get(0), arrLen),
                                                                        set(2),
                                                                      ),
                                                                      get(1),
                                                                    ),
                                                                    arrLen,
                                                                  ),
                                                                  set(4),
                                                                ),
                                                                [3, 127],
                                                              ),
                                                              get(3),
                                                            ),
                                                            get(2),
                                                          ),
                                                          [79],
                                                        ),
                                                        get(3),
                                                      ),
                                                      get(4),
                                                    ),
                                                    [79, 114, 4, 127],
                                                  ),
                                                  get(2),
                                                ),
                                                get(4),
                                              ),
                                              [75],
                                            ),
                                            get(2),
                                          ),
                                          get(4),
                                        ),
                                        [73, 107, 5],
                                      ),
                                      cmpVal(a.elem, at(0), at(1), cmps, strCmp),
                                    ),
                                    tee(5),
                                  ),
                                  [4, 127],
                                ),
                                get(5),
                              ),
                              [5],
                            ),
                            get(3),
                          ),
                          [65, 1, 106],
                        ),
                        set(3),
                      ),
                      [12, 2, 11, 11, 11],
                    ),
                  ))((s: number) => concat(concat(get(s), get(3)), arrGet(a))))(_v)
            : _v._tag === "EqSet"
              ? (({ r, arr: a }) => cmpColl(r, a, [] as number[][], [a.elem], cmps, strCmp, roots))(
                  _v,
                )
              : _v._tag === "EqMap"
                ? (({ r, arr: a, entry: e }) =>
                    cmpColl(
                      r,
                      a,
                      map((j: number) => structGet(e.idx, j), upTo(length(e.fields))),
                      e.fields,
                      cmps,
                      strCmp,
                      roots,
                    ))(_v)
                : _v._tag === "EqList"
                  ? entry([] as WasmRep[], [65, 0])
                  : _v._tag === "EqOpaque"
                    ? entry([] as WasmRep[], [65, 0])
                    : (() => {
                        throw new Error("non-exhaustive match");
                      })())(shape);
const cmpColl = (
  r: WasmRec,
  a: WasmArr,
  parts: number[][],
  reps: WasmRep[],
  cmps: Map<number, number>,
  strCmp: number,
  roots: Map<number, number>,
): number[] => {
  const at: (a: number, b: number, c: number) => number[] = _curry(
    3,
    (arr: number, i: number, j: number) =>
      concat(
        concat(concat(get(arr), get(i)), arrGet(a)),
        _Option_unwrapOr([] as number[], _Array_get(j, parts)),
      ),
  );
  const keyRep: WasmRep = _Option_unwrapOr(RF64 as WasmRep, _Array_head(reps));
  const inc: (a: number) => number[] = (i: number) => concat(concat(get(i), [65, 1, 106]), set(i));
  const copy: (a: number, b: number, c: number) => number[] = _curry(
    3,
    (p: number, arr: number, n: number) =>
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(concat(get(p), rootCall(roots, r.idx)), tee(p)),
                            structGet(r.idx, 1),
                          ),
                          [171],
                        ),
                        tee(n),
                      ),
                      arrNewDefault(a.idx),
                    ),
                    tee(arr),
                  ),
                  [65, 0],
                ),
                get(p),
              ),
              structGet(r.idx, 0),
            ),
            [65, 0],
          ),
          get(n),
        ),
        arrCopy(a.idx),
      ),
  );
  const least: (a: number, b: number) => number[] = _curry(2, (arr: number, n: number) =>
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              concat(
                                                concat(
                                                  concat(
                                                    concat(
                                                      concat(
                                                        concat(
                                                          concat(concat(get(6), set(8)), get(6)),
                                                          [65, 1, 106],
                                                        ),
                                                        set(7),
                                                      ),
                                                      [2, 64, 3, 64],
                                                    ),
                                                    get(7),
                                                  ),
                                                  get(n),
                                                ),
                                                [79, 13, 1],
                                              ),
                                              cmpVal(
                                                keyRep,
                                                at(arr, 7, 0),
                                                at(arr, 8, 0),
                                                cmps,
                                                strCmp,
                                              ),
                                            ),
                                            [65, 0, 72, 4, 64],
                                          ),
                                          get(7),
                                        ),
                                        set(8),
                                      ),
                                      [11],
                                    ),
                                    inc(7),
                                  ),
                                  [12, 0, 11, 11],
                                ),
                                get(arr),
                              ),
                              get(6),
                            ),
                            arrGet(a),
                          ),
                          set(10),
                        ),
                        get(arr),
                      ),
                      get(6),
                    ),
                    get(arr),
                  ),
                  get(8),
                ),
                arrGet(a),
              ),
              arrSet(a.idx),
            ),
            get(arr),
          ),
          get(8),
        ),
        get(10),
      ),
      arrSet(a.idx),
    ),
  );
  return entry(
    [
      RRef(a.idx),
      RRef(a.idx),
      RI32 as WasmRep,
      RI32 as WasmRep,
      RI32 as WasmRep,
      RI32 as WasmRep,
      RI32 as WasmRep,
      RI32 as WasmRep,
      a.elem,
    ],
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              concat(
                                                concat(
                                                  concat(
                                                    [32, 0, 32, 1, 211, 4, 64, 65, 0, 15, 11],
                                                    copy(0, 2, 4),
                                                  ),
                                                  copy(1, 3, 5),
                                                ),
                                                [3, 127],
                                              ),
                                              get(6),
                                            ),
                                            get(4),
                                          ),
                                          [79],
                                        ),
                                        get(6),
                                      ),
                                      get(5),
                                    ),
                                    [79, 114, 4, 127],
                                  ),
                                  get(4),
                                ),
                                get(5),
                              ),
                              [75],
                            ),
                            get(4),
                          ),
                          get(5),
                        ),
                        [73, 107, 5],
                      ),
                      least(2, 4),
                    ),
                    least(3, 5),
                  ),
                  firstNonzero(
                    map(
                      (jr: [number, WasmRep]) =>
                        (([j, rep]: [number, WasmRep]) =>
                          cmpVal(rep, at(2, 6, j), at(3, 6, j), cmps, strCmp))(jr),
                      indexed(reps),
                    ),
                    9,
                  ),
                ),
                tee(9),
              ),
              [4, 127],
            ),
            get(9),
          ),
          [5],
        ),
        inc(6),
      ),
      [12, 2, 11, 11, 11],
    ),
  );
};
const eqCmp = (
  rep: WasmRep,
  ca: number[],
  cb: number[],
  eqs: Map<number, number>,
  equals: number,
): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(concat(ca, cb), [97]);
    }
    case "RStr": {
      return concat(concat(concat(ca, cb), [16]), uleb(equals));
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(concat(concat(ca, cb), [16]), uleb(_Option_unwrapOr(0, _Map_get(i, eqs))));
    }
    default: {
      return concat(concat(ca, cb), [70]);
    }
  }
};
const eqFields = (
  idx: number,
  from: number,
  fields: WasmRep[],
  cast: number[],
  eqs: Map<number, number>,
  equals: number,
): number[] =>
  andAll(
    map(
      (jf: [number, WasmRep]) =>
        (([j, f]: [number, WasmRep]) =>
          eqCmp(
            f,
            concat(concat(get(0), cast), structGet(idx, j + from)),
            concat(concat(get(1), cast), structGet(idx, j + from)),
            eqs,
            equals,
          ))(jf),
      indexed(fields),
    ),
  );
const eqBody = (
  shape: WasmEqShape,
  eqs: Map<number, number>,
  equals: number,
  roots: Map<number, number>,
): number[] => {
  const same: number[] = [32, 0, 32, 1, 211, 4, 127, 65, 1, 5];
  const rooted: (a: WasmRec) => number[] = (r: WasmRec) =>
    _Option_match(
      _Map_get(r.idx, roots),
      () => same,
      () =>
        concat(
          concat(
            concat(
              concat(concat(concat(get(0), rootCall(roots, r.idx)), set(0)), get(1)),
              rootCall(roots, r.idx),
            ),
            set(1),
          ),
          same,
        ),
    );
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        [] as WasmRep[],
        concat(concat(same, eqFields(r.idx, 0, r.fields, [] as number[], eqs, equals)), [11]),
      );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      const tag: (a: number) => number[] = (s: number) => concat(get(s), structGet(base, 0));
      const payload: (a: WasmCtor[]) => number[] = (cs) =>
        match(cs)
          .with(
            (_v) => _v.length === 0,
            () => [65, 1],
          )
          .with(
            (_v) => _v.length >= 1,
            ([c, ...rest]) =>
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(tag(0), [65]), sleb(c.tag)), [70, 4, 127]),
                      eqFields(c.idx, 1, c.fields, refCast(c.idx), eqs, equals),
                    ),
                    [5],
                  ),
                  payload(rest),
                ),
                [11],
              ),
          )
          .otherwise(() => {
            throw new Error("non-exhaustive match");
          });
      return entry(
        [] as WasmRep[],
        concat(
          concat(
            concat(concat(concat(same, tag(0)), tag(1)), [71, 4, 127, 65, 0, 5]),
            payload(filter((c: WasmCtor) => length(c.fields) > 0, cs)),
          ),
          [11, 11],
        ),
      );
    }
    case "EqArray": {
      const { a } = $match;
      const at: (a: number) => number[] = (s: number) => concat(concat(get(s), get(3)), arrGet(a));
      return entry(
        [RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(concat(concat(concat(same, get(0)), arrLen), tee(2)), get(1)),
                          arrLen,
                        ),
                        [71, 4, 127, 65, 0, 5, 3, 127],
                      ),
                      get(3),
                    ),
                    get(2),
                  ),
                  [79, 4, 127, 65, 1, 5],
                ),
                eqCmp(a.elem, at(0), at(1), eqs, equals),
              ),
              [4, 127],
            ),
            get(3),
          ),
          [65, 1, 106, 33, 3, 12, 2, 5, 65, 0, 11, 11, 11, 11, 11],
        ),
      );
    }
    case "EqSet": {
      const { r, arr: a } = $match;
      const at: (a: number, b: number) => number[] = _curry(2, (s: number, j: number) =>
        concat(concat(concat(get(s), structGet(r.idx, 0)), get(j)), arrGet(a)),
      );
      return unordered(r, keyCmp(a.elem, at(0, 3), at(1, 4), eqs, equals), [65, 1], rooted(r));
    }
    case "EqMap": {
      const { r, arr: a, entry: e } = $match;
      const at: (a: number, b: number, c: number) => number[] = _curry(
        3,
        (s: number, j: number, f: number) =>
          concat(
            concat(concat(concat(get(s), structGet(r.idx, 0)), get(j)), arrGet(a)),
            structGet(e.idx, f),
          ),
      );
      const rep: (a: number) => WasmRep = (f: number) =>
        _Option_unwrapOr(RF64 as WasmRep, _Array_get(f, e.fields));
      return unordered(
        r,
        keyCmp(rep(0), at(0, 3, 0), at(1, 4, 0), eqs, equals),
        eqCmp(rep(1), at(0, 3, 1), at(1, 4, 1), eqs, equals),
        rooted(r),
      );
    }
    case "EqList": {
      return entry([] as WasmRep[], [65, 0]);
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [65, 0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const hamtTy: string = "WasmHamt_";
const logTy: string = "WasmJ_";
const numHash = (rep: Option<WasmRep>, x: number[], slot: number, extra: WasmRep[]): WasmGen =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "RF64"
      ? ((bits: number[]) =>
          ((h: number[]) => ({
            code: concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(concat(x, [68]), f64Bytes(0)), [160]), set(slot)),
                      [65, 0],
                    ),
                    h,
                  ),
                  get(slot),
                ),
                get(slot),
              ),
              [98, 27, 184],
            ),
            rep: RF64 as WasmRep,
            extra: concat(extra, [RF64 as WasmRep, RI32 as WasmRep]),
          }))(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(concat(concat(bits, [167]), bits), [66, 32, 136, 167, 115, 65]),
                            sleb(73244475),
                          ),
                          [108],
                        ),
                        set(slot + 1),
                      ),
                      get(slot + 1),
                    ),
                    get(slot + 1),
                  ),
                  [65, 15, 118, 115, 65],
                ),
                sleb(1073741823),
              ),
              [113],
            ),
          ))(concat(get(slot), [189]))
      : _v._tag === "Some" && _v.value._tag === "RI32"
        ? { code: concat(x, [184]), rep: RF64 as WasmRep, extra: extra }
        : { code: concat(concat(x, [26, 68]), f64Bytes(0)), rep: RF64 as WasmRep, extra: extra })(
    rep,
  );

const strHash = (
  x: number[],
  imps: WasmStrHashImports,
  slot: number,
  extra: WasmRep[],
): WasmGen => ({
  code: concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              concat(
                                                concat(
                                                  concat(
                                                    concat(
                                                      concat(
                                                        concat(
                                                          concat(
                                                            concat(
                                                              concat(
                                                                concat(
                                                                  concat(
                                                                    concat(
                                                                      concat(x, set(slot)),
                                                                      get(slot),
                                                                    ),
                                                                    [16],
                                                                  ),
                                                                  uleb(imps.isStr),
                                                                ),
                                                                [4, 124],
                                                              ),
                                                              get(slot),
                                                            ),
                                                            [16],
                                                          ),
                                                          uleb(imps.len),
                                                        ),
                                                        set(slot + 2),
                                                      ),
                                                      [65, 0],
                                                    ),
                                                    set(slot + 1),
                                                  ),
                                                  [65, 0],
                                                ),
                                                set(slot + 3),
                                              ),
                                              [2, 64, 3, 64],
                                            ),
                                            get(slot + 1),
                                          ),
                                          get(slot + 2),
                                        ),
                                        [78, 13, 1],
                                      ),
                                      get(slot + 3),
                                    ),
                                    [65, 31, 108],
                                  ),
                                  get(slot),
                                ),
                                get(slot + 1),
                              ),
                              [16],
                            ),
                            uleb(imps.code),
                          ),
                          [106, 65],
                        ),
                        sleb(1073741823),
                      ),
                      [113],
                    ),
                    set(slot + 3),
                  ),
                  get(slot + 1),
                ),
                [65, 1, 106],
              ),
              set(slot + 1),
            ),
            [12, 0, 11, 11],
          ),
          get(slot + 3),
        ),
        [184, 5, 68],
      ),
      f64Bytes(0),
    ),
    [11],
  ),
  rep: RF64 as WasmRep,
  extra: concat(extra, [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep, RI32 as WasmRep]),
});
const structHash = (ctx: WasmCtx, i: number, x: number[], extra: WasmRep[]): WasmGen => {
  const slot: number = ctx.base + length(extra);
  const ex0: WasmRep[] = concat(extra, [RRef(i), RI32 as WasmRep]);
  const start: number[] = concat(concat(concat(x, set(slot)), [65, 0]), set(slot + 1));
  const done: (a: number[], b: WasmRep[]) => WasmGen = _curry(2, (code: number[], ex) => ({
    code: concat(concat(code, get(slot + 1)), [184]),
    rep: RF64 as WasmRep,
    extra: ex,
  }));
  const mix: (a: WasmGen, b: WasmGen) => WasmGen = _curry(2, (acc, h: WasmGen) => ({
    code: concat(
      concat(
        concat(
          concat(
            concat(concat(concat(acc.code, get(slot + 1)), [65, 31, 108]), h.code),
            [171, 106, 65],
          ),
          sleb(1073741823),
        ),
        [113],
      ),
      set(slot + 1),
    ),
    rep: RF64 as WasmRep,
    extra: h.extra,
  }));
  const $match = eqShape(ctx, i);
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      const g: WasmGen = reduce(
        _curry(2, (acc: WasmGen, jf: [number, WasmRep]) =>
          (([j, f]: [number, WasmRep]) => {
            const field: number[] = concat(get(slot), structGet(r.idx, j));
            const at: number = ctx.base + length(acc.extra);
            const $match$ = f;
            switch ($match$._tag) {
              case "RStr": {
                return ((_v) =>
                  _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
                    ? (([{ value: len }, { value: code }, { value: isStr }]) =>
                        mix(
                          acc,
                          strHash(field, { len: len, code: code, isStr: isStr }, at, acc.extra),
                        ))(
                        _v as [
                          Extract<
                            [Option<number>, Option<number>, Option<number>][0],
                            { _tag: "Some" }
                          >,
                          Extract<
                            [Option<number>, Option<number>, Option<number>][1],
                            { _tag: "Some" }
                          >,
                          Extract<
                            [Option<number>, Option<number>, Option<number>][2],
                            { _tag: "Some" }
                          >,
                        ],
                      )
                    : acc)(
                  _tuple(
                    _Map_get("length", ctx.imports),
                    _Map_get("charCodeAt", ctx.imports),
                    _Map_get("test", ctx.imports),
                  ),
                );
              }
              case "RF64": {
                return mix(acc, numHash(Some(f) as Option<WasmRep>, field, at, acc.extra));
              }
              case "RI32": {
                return mix(acc, numHash(Some(f) as Option<WasmRep>, field, at, acc.extra));
              }
              default: {
                return acc;
              }
            }
          })(jf),
        ),
        { code: start, rep: RF64 as WasmRep, extra: ex0 },
        indexed(r.fields),
      );
      return done(g.code, g.extra);
    }
    case "EqVariant": {
      const { base } = $match;
      return done(concat(concat(concat(start, get(slot)), structGet(base, 0)), set(slot + 1)), ex0);
    }
    case "EqArray": {
      return done(concat(concat(concat(start, get(slot)), arrLen), set(slot + 1)), ex0);
    }
    default: {
      return done(start, ex0);
    }
  }
};
const keyCmp = (
  rep: WasmRep,
  ca: number[],
  cb: number[],
  eqs: Map<number, number>,
  equals: number,
): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(
        concat(concat(concat(concat(concat(concat(concat(ca, cb), [97]), ca), ca), [98]), cb), cb),
        [98, 113, 114],
      );
    }
    default: {
      return eqCmp(rep, ca, cb, eqs, equals);
    }
  }
};
const unordered = (r: WasmRec, found: number[], hit: number[], same: number[]): number[] => {
  const size: (a: number) => number[] = (s: number) =>
    concat(concat(get(s), structGet(r.idx, 1)), [171]);
  return entry(
    [RI32 as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(
                                              concat(
                                                concat(concat(same, size(0)), tee(2)),
                                                size(1),
                                              ),
                                              [71, 4, 127, 65, 0, 5, 3, 127],
                                            ),
                                            get(3),
                                          ),
                                          get(2),
                                        ),
                                        [79, 4, 127, 65, 1, 5, 65, 0],
                                      ),
                                      set(4),
                                    ),
                                    [3, 127],
                                  ),
                                  get(4),
                                ),
                                get(2),
                              ),
                              [79, 4, 127, 65, 0, 5],
                            ),
                            found,
                          ),
                          [4, 127],
                        ),
                        hit,
                      ),
                      [5],
                    ),
                    get(4),
                  ),
                  [65, 1, 106],
                ),
                set(4),
              ),
              [12, 2, 11, 11, 11, 4, 127],
            ),
            get(3),
          ),
          [65, 1, 106],
        ),
        set(3),
      ),
      [12, 2, 5, 65, 0, 11, 11, 11, 11, 11],
    ),
  );
};
/**
 * A function that a module imports when an export converts its values
 * (ADR 0180): JS objects and arrays, and numbers and bools as JS values.
 */
const bndImports: WasmImport[] = [
  { name: "objNew", module: "mochi:host", ty: [96, 0, 1, 111] },
  { name: "objSet", module: "mochi:host", ty: [96, 3, 111, 111, 111, 0] },
  { name: "objGet", module: "mochi:host", ty: [96, 2, 111, 111, 1, 111] },
  { name: "arrNew", module: "mochi:host", ty: [96, 0, 1, 111] },
  { name: "arrPush", module: "mochi:host", ty: [96, 2, 111, 111, 0] },
  { name: "arrLen", module: "mochi:host", ty: [96, 1, 111, 1, 127] },
  { name: "arrAt", module: "mochi:host", ty: [96, 2, 111, 127, 1, 111] },
  { name: "boxNum", module: "mochi:host", ty: [96, 1, 124, 1, 111] },
  { name: "unboxNum", module: "mochi:host", ty: [96, 1, 111, 1, 124] },
  { name: "boxBool", module: "mochi:host", ty: [96, 1, 127, 1, 111] },
  { name: "unboxBool", module: "mochi:host", ty: [96, 1, 111, 1, 127] },
];
const taskImport: WasmImport = {
  name: "task",
  module: "mochi:host",
  ty: [96, 2, 112, 111, 1, 111],
};
const callbackImport: WasmImport = {
  name: "callback",
  module: "mochi:host",
  ty: [96, 2, 111, 112, 1, 111],
};
const callbackBody = (a: WasmArrow, b: WasmBnd): number[] =>
  entry(
    [RRef(a.clo)],
    concat(
      concat(
        concat(concat(concat(concat(get(0), [251, 26]), refCast(a.clo)), set(2)), get(2)),
        fromJsVal(b, a.param, get(1)),
      ),
      toJsVal(b, a.result, concat(concat(concat(get(2), structGet(a.clo, 0)), [20]), uleb(a.code))),
    ),
  );
const taskResults: (ty: Ty) => Ty[] = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyFn" &&
    _v.from._tag === "TyCon" &&
    _v.from.name === "string" &&
    _v.from.args.length === 0 &&
    _v.to._tag === "TyCon" &&
    _v.to.name === "Result"
      ? (({ to: { args: rs } }) =>
          concat([Types.TyCon("Result", rs)], _Array_flatMap(taskResults, rs)))(
          _v as Extract<Ty, { _tag: "TyFn" }> & {
            from: Extract<Extract<Ty, { _tag: "TyFn" }>["from"], { _tag: "TyCon" }>;
            to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyCon" }>;
          },
        )
      : _v._tag === "TyFn"
        ? (({ from: a, to: b }) => concat(taskResults(a), taskResults(b)))(_v)
        : _v._tag === "TyCon"
          ? (({ args }) => _Array_flatMap(taskResults, args))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => taskRowResults(row))(_v)
            : ([] as Ty[]))(ty);
const taskRowResults: (row: Row) => Ty[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return concat(taskResults(t), taskRowResults(rest));
    }
    default: {
      return [] as Ty[];
    }
  }
};
const orderImport: WasmImport = {
  name: "keyOrder",
  module: "mochi:host",
  ty: [96, 2, 111, 111, 1, 124],
};
const ordKey: (r: WasmRec) => string = (r: WasmRec) => _Str_join("\n", r.labels);
const unitImport: WasmImport = { name: "unit", module: "mochi:host", ty: [96, 0, 1, 111] };
const showImport: WasmImport = { name: "show", module: "mochi:host", ty: [96, 1, 111, 1, 111] };
const showImports: WasmImport[] = [
  { name: "showNumber", module: "mochi:host", ty: [96, 1, 124, 1, 111] },
  { name: "showString", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
];
/**
 * The runtime's `eq` and `compare` on two JS values, and a JS value as a
 * string, as a template makes it: what a mixed union needs (ADR 0218).
 */
const unionImports: WasmImport[] = [
  { name: "eqAny", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "compareAny", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "jsString", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
];
const pipeCall = (left: Expr, right: Expr, fast: boolean, sp: SpanAt): Expr => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return Ast.ECall(fn, fast ? concat([left], args) : concat(args, [left]), origin, sp);
    }
    default: {
      return Ast.ECall(right, [left], None as Option<string>, sp);
    }
  }
};
const showRoots: <A>(
  e: Expr,
  tys: Map<string, Ty>,
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
    bases: Map<string, number>;
  } & A,
) => number[] = _curry(
  3,
  <A>(
    e: Expr,
    tys: Map<string, Ty>,
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
      bases: Map<string, number>;
    } & A,
  ) =>
    ((_v) =>
      _v._tag === "ECall" &&
      _v.fn._tag === "ERef" &&
      _v.args.length === 1 &&
      (({ fn: { name: f }, args: [a] }) => f === "show" || f === "prelude:show")(
        _v as Extract<Expr, { _tag: "ECall" }> & {
          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        },
      )
        ? (({ fn: { name: f }, args: [a] }) =>
            concat(
              _Option_mapOr(
                [] as number[],
                (r: WasmRep) => {
                  const $match = r;
                  switch ($match._tag) {
                    case "RRef": {
                      const { base: i } = $match;
                      const reach: number[] = eqReach(all, i);
                      return _Option_isSome(_Array_find((j: number) => !showable(all, j), reach))
                        ? ([] as number[])
                        : [i];
                    }
                    default: {
                      return [] as number[];
                    }
                  }
                },
                _Option_flatMap(
                  (t: Ty) => repOf$(t, all.bases),
                  _Map_get(spanKey(exprSpan(a)), tys),
                ),
              ),
              showRoots(a, tys, all),
            ))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            },
          )
        : _v._tag === "EPipe"
          ? (({ left, right, fast, span: sp }) =>
              showRoots(pipeCall(left, right, fast, sp), tys, all))(_v)
          : _Array_flatMap((c: Expr) => showRoots(c, tys, all), children(e)))(e),
);
const anyTys = (e: Expr, tys: Map<string, Ty>, xs: Map<string, boolean[]>): Ty[] =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    (({ fn: { name: f }, args }) => _Map_has(f, xs) || f === jsArrName)(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name: f }, args }) =>
          ((flags: boolean[]) =>
            concat(
              _Array_flatMap(
                (ja: [number, Expr]) =>
                  (([j, a]: [number, Expr]) =>
                    f === jsArrName || eq(_Array_get(j, flags), Some(true) as Option<boolean>)
                      ? ((_v) =>
                          _v._tag === "EUnit"
                            ? [Types.tPrim("unit")]
                            : _Option_mapOr(
                                [] as Ty[],
                                (t: Ty) => [t],
                                _Map_get(spanKey(exprSpan(a)), tys),
                              ))(a)
                      : ([] as Ty[]))(ja),
                indexed(args),
              ),
              _Array_flatMap((a: Expr) => anyTys(a, tys, xs), args),
            ))(_Option_unwrapOr([] as boolean[], _Map_get(f, xs))))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "EPipe"
        ? (({ left, right, fast, span: sp }) => anyTys(pipeCall(left, right, fast, sp), tys, xs))(
            _v,
          )
        : _Array_flatMap((c: Expr) => anyTys(c, tys, xs), children(e)))(e);
const anyReachOf: <A>(
  all: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  t: Ty,
) => number[] = _curry(
  2,
  <A>(
    all: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    t: Ty,
  ) => {
    const $match = t;
    switch ($match._tag) {
      case "TyFn": {
        const { from: a, to: b } = $match;
        return concat(valueReach(all, a), valueReach(all, b));
      }
      default: {
        return valueReach(all, t);
      }
    }
  },
);
const jsArrName: string = "$jsx";
const showable: <A>(
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
  } & A,
  i: number,
) => boolean = _curry(
  2,
  <A>(
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
    } & A,
    i: number,
  ) => {
    const shape: WasmEqShape = eqShape(all, i);
    return (
      shape._tag !== "EqOpaque" &&
      !maybeDict(all, shape) &&
      !_Option_mapOr(false, _Str_contains("?:"), _Map_get(i, all.names)) &&
      ((_v) =>
        _v._tag === "EqRecord"
          ? (({ r }) =>
              isTupleRec(r) ||
              length(r.labels) < 2 ||
              (length(r.labels) <= maxOrd &&
                _Option_isNone(
                  _Array_find(
                    (l: string) => l === "_tag" || _Option_isSome(_Str_toNumber(l)),
                    r.labels,
                  ),
                )))(_v)
          : true)(shape)
    );
  },
);
const withOrd: <A>(
  tys: { recs: Map<string, WasmRec>; types: number[][] } & A,
  shown: number[],
) => { recs: Map<string, WasmRec>; types: number[][] } & A = _curry(
  2,
  <A>(tys: { recs: Map<string, WasmRec>; types: number[][] } & A, shown: number[]) => {
    const recs: [string, WasmRec][] = _Array_flatMap(
      (k: string) =>
        _Option_mapOr(
          [] as [string, WasmRec][],
          (r: WasmRec) => [_tuple(k, r)],
          _Map_get(k, tys.recs),
        ),
      _Map_keys(tys.recs),
    );
    const sameKey: (a: WasmRec) => string = (r: WasmRec) => _Str_join("\n", r.labels);
    const plain: (a: string, b: WasmRec) => boolean = _curry(
      2,
      (k: string, r: WasmRec) =>
        length(r.labels) > 1 && !isTupleRec(r) && !isColl(r) && !_Str_contains("?:", k),
    );
    const wanted: Set<string> = _Set_fromArray(
      _Array_flatMap(
        (kr: [string, WasmRec]) =>
          (([k, r]: [string, WasmRec]) =>
            plain(k, r) && _Array_contains(r.idx, shown) ? [sameKey(r)] : ([] as string[]))(kr),
        recs,
      ),
    );
    return _Set_size(wanted) === 0
      ? tys
      : ((marked: [string, WasmRec][]) =>
          ((idxs: Set<number>) => ({
            ...tys,
            recs: _Map_fromEntries(marked),
            types: map(
              (it: [number, number[]]) =>
                ((_v) =>
                  _v[1].length >= 2 && (([i, [st, n, ...rest]]) => _Set_has(i, idxs))(_v)
                    ? (([i, [st, n, ...rest]]) => concat(concat([st, n + 1], rest), [124, 0]))(_v)
                    : (([, t]) => t)(_v))(it),
              indexed(tys.types),
            ),
          }))(
            _Set_fromArray(
              _Array_flatMap(
                (kr: [string, WasmRec]) =>
                  (([, r]: [string, WasmRec]) => (r.ord ? [r.idx] : ([] as number[])))(kr),
                marked,
              ),
            ),
          ))(
          map(
            (kr: [string, WasmRec]) =>
              (([k, r]: [string, WasmRec]) =>
                _tuple(k, { ...r, ord: plain(k, r) && _Set_has(sameKey(r), wanted) }))(kr),
            recs,
          ),
        );
  },
);
const bndKeys: (shape: WasmEqShape) => string[] = (shape: WasmEqShape) => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return concat(r.labels, r.ord ? [ordKey(r)] : ([] as string[]));
    }
    case "EqVariant": {
      const { ctors: cs } = $match;
      return _Array_flatMap((c: WasmCtor) => concat([c.tagKey, c.tagLit], c.keys), cs);
    }
    default: {
      return [] as string[];
    }
  }
};

const hostCall = (b: WasmBnd, name: string): number[] =>
  concat([16], uleb(_Option_unwrapOr(0, _Map_get(name, b.imports))));
const keyConst = (b: WasmBnd, k: string): number[] =>
  concat([35], uleb(_Option_unwrapOr(0, _Map_get(k, b.strs))));
const fnCall = (m: Map<number, number>, i: number): number[] =>
  concat([16], uleb(_Option_unwrapOr(0, _Map_get(i, m))));
const toJsVal = (b: WasmBnd, rep: WasmRep, code: number[]): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(code, hostCall(b, "boxNum"));
    }
    case "RI32": {
      return concat(code, hostCall(b, "boxBool"));
    }
    case "RUnit": {
      return concat(concat(code, [26]), hostCall(b, "unit"));
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(code, fnCall(b.toJs, i));
    }
    default: {
      return code;
    }
  }
};
const fromJsVal = (b: WasmBnd, rep: WasmRep, code: number[]): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(code, hostCall(b, "unboxNum"));
    }
    case "RI32": {
      return concat(code, hostCall(b, "unboxBool"));
    }
    case "RUnit": {
      return concat(code, [26, 65, 0]);
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(code, fnCall(b.fromJs, i));
    }
    default: {
      return code;
    }
  }
};
const setFields = (
  b: WasmBnd,
  keys: string[],
  fields: WasmRep[],
  load: (a: number) => number[],
): number[] =>
  flat(
    map(
      (jf: [number, WasmRep]) =>
        (([j, f]: [number, WasmRep]) =>
          concat(
            concat(
              concat(get(1), keyConst(b, _Option_unwrapOr("", _Array_get(j, keys)))),
              toJsVal(b, f, load(j)),
            ),
            hostCall(b, "objSet"),
          ))(jf),
      indexed(fields),
    ),
  );
const eachIndex: (step: number[]) => number[] = (step: number[]) =>
  concat(
    concat(
      concat(concat(concat(concat([2, 64, 3, 64], get(3)), get(2)), [79, 13, 1]), step),
      get(3),
    ),
    [65, 1, 106, 33, 3, 12, 0, 11, 11],
  );
const toJsBody = (shape: WasmEqShape, b: WasmBnd): number[] => {
  const fresh: number[] = concat(hostCall(b, "objNew"), [33, 1]);
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        [RStr as WasmRep],
        concat(
          concat(
            isTupleRec(r) ? concat(hostCall(b, "arrNew"), [33, 1]) : fresh,
            setFields(b, r.labels, r.fields, (j: number) => concat(get(0), structGet(r.idx, j))),
          ),
          get(1),
        ),
      );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      return entry(
        [RStr as WasmRep],
        concat(
          flat(
            map(
              (c: WasmCtor) =>
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(concat(get(0), structGet(base, 0)), [65]),
                                  sleb(c.tag),
                                ),
                                [70, 4, 64],
                              ),
                              fresh,
                            ),
                            get(1),
                          ),
                          keyConst(b, c.tagKey),
                        ),
                        keyConst(b, c.tagLit),
                      ),
                      hostCall(b, "objSet"),
                    ),
                    setFields(b, c.keys, c.fields, (j: number) =>
                      concat(concat(get(0), refCast(c.idx)), structGet(c.idx, j + 1)),
                    ),
                  ),
                  [11],
                ),
              cs,
            ),
          ),
          get(1),
        ),
      );
    }
    case "EqArray": {
      const { a } = $match;
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(
            concat(concat(concat(concat(hostCall(b, "arrNew"), [33, 1]), get(0)), arrLen), [33, 2]),
            eachIndex(
              concat(
                concat(get(1), toJsVal(b, a.elem, concat(concat(get(0), get(3)), arrGet(a)))),
                hostCall(b, "arrPush"),
              ),
            ),
          ),
          get(1),
        ),
      );
    }
    case "EqSet": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqMap": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqList": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const showText: (shape: WasmEqShape) => string[] = (shape: WasmEqShape) =>
  concat(
    concat(
      ((_v) =>
        _v._tag === "EqRecord"
          ? (({ r }) =>
              isTupleRec(r)
                ? ["[", ", ", "]"]
                : length(r.labels) === 0
                  ? ["[object Object]"]
                  : concat(
                      concat(
                        r.ord
                          ? map((l: string) => `${l}: `, r.labels)
                          : map((l: string) => `{ ${l}: `, r.labels),
                        r.ord ? ["{ ", ", "] : ([] as string[]),
                      ),
                      [" }"],
                    ))(_v)
          : _v._tag === "EqVariant"
            ? (({ ctors: cs }) =>
                concat(
                  [", ", ")", " }"],
                  _Array_flatMap(
                    (c: WasmCtor) =>
                      concat(
                        [ctorHead(c)],
                        map((k: string) => `, ${k}: `, c.keys),
                      ),
                    cs,
                  ),
                ))(_v)
            : _v._tag === "EqArray"
              ? ["[", ", ", "]"]
              : _v._tag === "EqSet"
                ? ["#{", ", ", "}"]
                : _v._tag === "EqMap"
                  ? ["#{", ", ", ": ", "}"]
                  : _v._tag === "EqList"
                    ? ["<List>"]
                    : _v._tag === "EqOpaque"
                      ? ([] as string[])
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(shape),
      _Array_contains(RI32 as WasmRep, eqParts(shape)) ? ["true", "false"] : ([] as string[]),
    ),
    _Array_contains(RUnit as WasmRep, eqParts(shape)) ? ["undefined"] : ([] as string[]),
  );
const ctorHead: (c: WasmCtor) => string = (c: WasmCtor) =>
  c.tagKey !== "_tag"
    ? `{ ${c.tagKey}: ${show(c.tagLit)}`
    : length(c.fields) === 0
      ? c.tagLit
      : `${c.tagLit}(`;
const showVal = (
  b: WasmBnd,
  shows: Map<number, number>,
  rep: WasmRep,
  code: number[],
): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(code, hostCall(b, "showNumber"));
    }
    case "RI32": {
      return concat(concat(concat(keyConst(b, "true"), keyConst(b, "false")), code), [28, 1, 111]);
    }
    case "RUnit": {
      return concat(concat(code, [26]), keyConst(b, "undefined"));
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(code, fnCall(shows, i));
    }
    default: {
      return concat(code, hostCall(b, "showString"));
    }
  }
};
const cat = (b: WasmBnd, code: number[]): number[] => concat(code, hostCall(b, "concat"));
const showEach = (
  b: WasmBnd,
  shows: Map<number, number>,
  head: string,
  sep: (a: number) => string,
  fields: WasmRep[],
  load: (a: number) => number[],
): number[] =>
  concat(
    keyConst(b, head),
    flat(
      map(
        (jf: [number, WasmRep]) =>
          (([j, f]: [number, WasmRep]) =>
            concat(
              j === 0 ? ([] as number[]) : cat(b, keyConst(b, sep(j))),
              cat(b, showVal(b, shows, f, load(j))),
            ))(jf),
        indexed(fields),
      ),
    ),
  );
const showBody = (
  shape: WasmEqShape,
  b: WasmBnd,
  shows: Map<number, number>,
  roots: Map<number, number>,
): number[] => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      const load: (a: number) => number[] = (j: number) => concat(get(0), structGet(r.idx, j));
      return isTupleRec(r)
        ? entry(
            [] as WasmRep[],
            concat(
              showEach(b, shows, "[", (_: number) => ", ", r.fields, load),
              cat(b, keyConst(b, "]")),
            ),
          )
        : length(r.labels) === 0
          ? entry([] as WasmRep[], keyConst(b, "[object Object]"))
          : r.ord
            ? entry([RStr as WasmRep, RF64 as WasmRep, RI32 as WasmRep], showOrd(r, b, shows))
            : entry(
                [] as WasmRep[],
                concat(
                  showEach(
                    b,
                    shows,
                    `{ ${_Option_unwrapOr("", _Array_head(r.labels))}: `,
                    (_: number) => "",
                    r.fields,
                    load,
                  ),
                  cat(b, keyConst(b, " }")),
                ),
              );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      return entry(
        [] as WasmRep[],
        concat(
          flat(
            map((c: WasmCtor) => {
              const load: (a: number) => number[] = (j: number) =>
                concat(concat(get(0), refCast(c.idx)), structGet(c.idx, j + 1));
              const text: number[] =
                c.tagKey !== "_tag"
                  ? concat(
                      concat(
                        keyConst(b, ctorHead(c)),
                        flat(
                          map(
                            (jf: [number, WasmRep]) =>
                              (([j, f]: [number, WasmRep]) =>
                                concat(
                                  cat(
                                    b,
                                    keyConst(
                                      b,
                                      `, ${_Option_unwrapOr("", _Array_get(j, c.keys))}: `,
                                    ),
                                  ),
                                  cat(b, showVal(b, shows, f, load(j))),
                                ))(jf),
                            indexed(c.fields),
                          ),
                        ),
                      ),
                      cat(b, keyConst(b, " }")),
                    )
                  : length(c.fields) === 0
                    ? keyConst(b, c.tagLit)
                    : concat(
                        showEach(b, shows, ctorHead(c), (_: number) => ", ", c.fields, load),
                        cat(b, keyConst(b, ")")),
                      );
              return concat(
                concat(
                  concat(
                    concat(concat(concat(get(0), structGet(base, 0)), [65]), sleb(c.tag)),
                    [70, 4, 64],
                  ),
                  text,
                ),
                [15, 11],
              );
            }, cs),
          ),
          [0],
        ),
      );
    }
    case "EqArray": {
      const { a } = $match;
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(concat(get(0), arrLen), [33, 2]),
          showItems(
            b,
            "[",
            showVal(b, shows, a.elem, concat(concat(get(0), get(3)), arrGet(a))),
            "]",
          ),
        ),
      );
    }
    case "EqSet": {
      const { r, arr: a } = $match;
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          collStart(r, roots),
          showItems(
            b,
            "#{",
            showVal(
              b,
              shows,
              a.elem,
              concat(concat(concat(get(0), structGet(r.idx, 0)), get(3)), arrGet(a)),
            ),
            "}",
          ),
        ),
      );
    }
    case "EqMap": {
      const { r, arr: a, entry: e } = $match;
      const part: (a: number) => number[] = (j: number) =>
        showVal(
          b,
          shows,
          _Option_unwrapOr(RF64 as WasmRep, _Array_get(j, e.fields)),
          concat(
            concat(concat(concat(get(0), structGet(r.idx, 0)), get(3)), arrGet(a)),
            structGet(e.idx, j),
          ),
        );
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          collStart(r, roots),
          showItems(
            b,
            "#{",
            concat(concat(part(0), cat(b, keyConst(b, ": "))), cat(b, part(1))),
            "}",
          ),
        ),
      );
    }
    case "EqList": {
      return entry([] as WasmRep[], keyConst(b, "<List>"));
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const showOrd = (r: WasmRec, b: WasmBnd, shows: Map<number, number>): number[] => {
  const num: (a: number) => number[] = (n: number) => concat([68], f64Bytes(n));
  const shifted: number[] = concat(concat(get(2), num(16)), [163, 156]);
  return concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(concat(keyConst(b, "{ "), set(1)), ordGet(r, get(0))),
                                      set(2),
                                    ),
                                    [3, 64],
                                  ),
                                  get(2),
                                ),
                                shifted,
                              ),
                              num(16),
                            ),
                            [162, 161, 171],
                          ),
                          set(3),
                        ),
                        flat(
                          map(
                            (jf: [number, WasmRep]) =>
                              (([j, f]: [number, WasmRep]) =>
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(
                                            concat(concat(get(3), [65]), sleb(j + 1)),
                                            [70, 4, 64],
                                          ),
                                          get(1),
                                        ),
                                        cat(
                                          b,
                                          keyConst(
                                            b,
                                            `${_Option_unwrapOr("", _Array_get(j, r.labels))}: `,
                                          ),
                                        ),
                                      ),
                                      cat(
                                        b,
                                        showVal(b, shows, f, concat(get(0), structGet(r.idx, j))),
                                      ),
                                    ),
                                    set(1),
                                  ),
                                  [11],
                                ))(jf),
                            indexed(r.fields),
                          ),
                        ),
                      ),
                      shifted,
                    ),
                    tee(2),
                  ),
                  num(0),
                ),
                [100, 4, 64],
              ),
              get(1),
            ),
            cat(b, keyConst(b, ", ")),
          ),
          set(1),
        ),
        [12, 1, 11, 11],
      ),
      get(1),
    ),
    cat(b, keyConst(b, " }")),
  );
};
const collStart = (r: WasmRec, roots: Map<number, number>): number[] =>
  concat(
    concat(
      concat(concat(concat(get(0), rootCall(roots, r.idx)), tee(0)), structGet(r.idx, 1)),
      [171],
    ),
    set(2),
  );
const showItems = (b: WasmBnd, open: string, item: number[], close: string): number[] =>
  concat(
    concat(
      concat(
        concat(keyConst(b, open), [33, 1]),
        eachIndex(
          concat(
            concat(
              concat(
                concat(
                  concat(concat(concat(get(3), [4, 64]), get(1)), cat(b, keyConst(b, ", "))),
                  [33, 1, 11],
                ),
                get(1),
              ),
              cat(b, item),
            ),
            [33, 1],
          ),
        ),
      ),
      get(1),
    ),
    cat(b, keyConst(b, close)),
  );
const fromJsBody = (shape: WasmEqShape, b: WasmBnd): number[] => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        [] as WasmRep[],
        concat(
          concat(
            flat(
              map(
                (jf: [number, WasmRep]) =>
                  (([j, f]: [number, WasmRep]) =>
                    fromJsVal(
                      b,
                      f,
                      concat(
                        concat(get(0), keyConst(b, _Option_unwrapOr("", _Array_get(j, r.labels)))),
                        hostCall(b, "objGet"),
                      ),
                    ))(jf),
                indexed(r.fields),
              ),
            ),
            r.ord
              ? concat(concat(get(0), keyConst(b, ordKey(r))), hostCall(b, "keyOrder"))
              : ([] as number[]),
          ),
          structNew(r.idx),
        ),
      );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      const ctorFrom: (a: WasmCtor[]) => number[] = (cs) =>
        match(cs)
          .with(
            (_v) => _v.length === 0,
            () => [0],
          )
          .with(
            (_v) => _v.length >= 1,
            ([c, ...rest]) =>
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(get(0), keyConst(b, c.tagKey)),
                                      hostCall(b, "objGet"),
                                    ),
                                    keyConst(b, c.tagLit),
                                  ),
                                  hostCall(b, "equals"),
                                ),
                                [4],
                              ),
                              valType(RRef(base)),
                            ),
                            [65],
                          ),
                          sleb(c.tag),
                        ),
                        flat(
                          map(
                            (jf: [number, WasmRep]) =>
                              (([j, f]: [number, WasmRep]) =>
                                fromJsVal(
                                  b,
                                  f,
                                  concat(
                                    concat(
                                      get(0),
                                      keyConst(b, _Option_unwrapOr("", _Array_get(j, c.keys))),
                                    ),
                                    hostCall(b, "objGet"),
                                  ),
                                ))(jf),
                            indexed(c.fields),
                          ),
                        ),
                      ),
                      structNew(c.idx),
                    ),
                    [5],
                  ),
                  ctorFrom(rest),
                ),
                [11],
              ),
          )
          .otherwise(() => {
            throw new Error("non-exhaustive match");
          });
      return entry([] as WasmRep[], ctorFrom(cs));
    }
    case "EqArray": {
      const { a } = $match;
      return entry(
        [RRef(a.idx), RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(
            concat(
              concat(
                concat(concat(concat(get(0), hostCall(b, "arrLen")), [33, 2]), get(2)),
                arrNewDefault(a.idx),
              ),
              [33, 1],
            ),
            eachIndex(
              concat(
                concat(
                  concat(get(1), get(3)),
                  fromJsVal(b, a.elem, concat(concat(get(0), get(3)), hostCall(b, "arrAt"))),
                ),
                arrSet(a.idx),
              ),
            ),
          ),
          get(1),
        ),
      );
    }
    case "EqSet": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqMap": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqList": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const valueReach: <A>(
  tys: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  t: Ty,
) => number[] = _curry(
  2,
  <A>(
    tys: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    t: Ty,
  ) =>
    ((_v) =>
      _v._tag === "Some" && _v.value._tag === "RRef"
        ? (({ value: { base: i } }) =>
            _Option_unwrapOr(
              [] as number[],
              bndReach(tys, { params: [] as WasmRep[], result: RRef(i) }),
            ))(
            _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
            },
          )
        : ([] as number[]))(repOf$(t, tys.bases)),
);
const bndReach: <A>(
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  sig: WasmSig,
) => Option<number[]> = _curry(
  2,
  <A>(
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    sig: WasmSig,
  ) => {
    const reach: number[] = _Array_flatMap(
      (r: WasmRep) => {
        const $match = r;
        switch ($match._tag) {
          case "RRef": {
            const { base: i } = $match;
            return eqReach(tys, i);
          }
          default: {
            return [] as number[];
          }
        }
      },
      concat([sig.result], sig.params),
    );
    const opaque: Option<number> = _Array_find(
      (i: number) =>
        !converts(eqShape(tys, i)) ||
        _Option_mapOr(false, _Str_contains("?:"), _Map_get(i, tys.names)),
      reach,
    );
    return length(reach) === 0 || _Option_isSome(opaque)
      ? (None as Option<number[]>)
      : (Some(reach) as Option<number[]>);
  },
);
const converts: (shape: WasmEqShape) => boolean = (shape: WasmEqShape) => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      return true;
    }
    case "EqArray": {
      return true;
    }
    case "EqVariant": {
      return true;
    }
    case "EqSet": {
      return false;
    }
    case "EqMap": {
      return false;
    }
    case "EqList": {
      return false;
    }
    case "EqOpaque": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const outerRep: (r: WasmRep) => WasmRep = (r: WasmRep) => (isRef(r) ? (RStr as WasmRep) : r);
const wrapBody = (f: WasmFn, b: WasmBnd): number[] => {
  const conv: (a: Map<number, number>, b: WasmRep, c: number[]) => number[] = _curry(
    3,
    (m: Map<number, number>, r: WasmRep, code: number[]) => {
      const $match = r;
      switch ($match._tag) {
        case "RRef": {
          const { base: i } = $match;
          return concat(code, fnCall(m, i));
        }
        default: {
          return code;
        }
      }
    },
  );
  return entry(
    [] as WasmRep[],
    concat(
      concat(
        flat(
          map(
            (jr: [number, WasmRep]) =>
              (([j, r]: [number, WasmRep]) => conv(b.fromJs, r, get(j)))(jr),
            indexed(f.sig.params),
          ),
        ),
        conv(b.toJs, f.sig.result, concat([16], uleb(f.index))),
      ),
      f.sig.result._tag === "RUnit" ? [26] : ([] as number[]),
    ),
  );
};
const earlyReads = (fns: WasmFn[], globals: WasmGlobal[], order: Map<string, number>): PErr[] => {
  const placeOf: (a: string) => Option<number> = (n: string) =>
    _Map_get(_Option_unwrapOr(n, _Array_head(_Str_split("#", n))), order);
  const isFn: Set<string> = _Set_fromArray(map((f: WasmFn) => f.name, fns));
  const refsOf: Map<string, string[]> = _Map_fromEntries(
    map(
      (f: WasmFn) =>
        _tuple(
          f.name,
          map(
            (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
            freeRefs(f.body, _Set_fromArray(f.params)),
          ),
        ),
      fns,
    ),
  );
  const isGlobal: Set<string> = _Set_fromArray(map((g: WasmGlobal) => g.name, globals));
  return _Array_flatMap(
    (ig: [number, WasmGlobal]) =>
      (([i, g]: [number, WasmGlobal]) => {
        const later: Set<string> = _Set_fromArray(
          map((x: WasmGlobal) => x.name, _Array_drop(i, globals)),
        );
        const reached: Set<string> = (() => {
          let todo: string[] = map(
            (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
            freeRefs(g.body, new Set<string>()),
          );
          let seen: Set<string> = new Set<string>();
          while (true) {
            const _step = ((_v) =>
              _v.length === 0
                ? _done(seen)
                : _v.length >= 1
                  ? (([n, ...rest]) =>
                      _Set_has(n, seen)
                        ? _recur(rest, seen)
                        : _recur(
                            concat(rest, _Option_unwrapOr([] as string[], _Map_get(n, refsOf))),
                            _Set_add(n, seen),
                          ))(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(todo);
            if (_step._tag === "recur") {
              [todo, seen] = _step.args;
              continue;
            }
            return _step.value;
          }
        })();
        const here: number = _Option_unwrapOr(-1, placeOf(g.name));
        const laterFn: (a: string) => boolean = (n: string) =>
          _Set_has(n, isFn) && _Option_exists((p: number) => p > here, placeOf(n));
        return _Option_match(
          _Array_head(
            filter(
              (n: string) => _Set_has(n, isGlobal) && _Set_has(n, later),
              _Set_toArray(reached),
            ),
          ),
          () =>
            _Option_match(
              _Array_head(filter(laterFn, _Set_toArray(reached))),
              () => [] as PErr[],
              (n) =>
                unsupportedAt(
                  `top-level value '${g.name}' that reaches '${_Option_unwrapOr(n, _Array_head(_Str_split("#", n)))}' before it is defined`,
                  g.sp,
                ),
            ),
          (n) =>
            unsupportedAt(`top-level value '${g.name}' that reads '${n}' before it is set`, g.sp),
        );
      })(ig),
    indexed(globals),
  );
};
const tableOf: <A, B>(fns: ({ name: A } & B)[]) => Map<A, { name: A } & B> = <A, B>(
  fns: ({ name: A } & B)[],
) => _Map_fromEntries(map((f: { name: A } & B) => _tuple(f.name, f), fns));
const topOrder: (stmts: Stmt[]) => Map<string, number> = (stmts: Stmt[]) =>
  _Map_fromEntries(
    _Array_flatMap(
      (is: [number, Stmt]) =>
        ((_v) =>
          _v[1]._tag === "SLet"
            ? (([i, { name }]) => [_tuple(name, i)])(
                _v as [[number, Stmt][0], Extract<[number, Stmt][1], { _tag: "SLet" }>],
              )
            : ([] as [string, number][]))(is),
      indexed(stmts),
    ),
  );
const nameSection: (entries: [number, string][]) => number[] = (entries: [number, string][]) => {
  const names: number[] = vec(
    map(
      (e: [number, string]) =>
        (([index, name]: [number, string]) =>
          concat(
            uleb(index),
            nameBytes(
              ((_v) => (_v.length >= 2 ? (([stem]) => `${stem}#${show(index)}`)(_v) : name))(
                _Str_split("#", name),
              ),
            ),
          ))(e),
      entries,
    ),
  );
  return section(0, concat(concat(concat(nameBytes("name"), [1]), uleb(length(names))), names));
};
const upTo: (a: number) => number[] = _Array_range(0);
const dropParams = (ty: Ty, k: number): Option<Ty> => {
  while (true) {
    if (k === 0) {
      return Some(ty) as Option<Ty>;
    } else {
      {
        const $loopMatch = ty;
        if ($loopMatch._tag === "TyFn") {
          const { to: b } = $loopMatch;
          const $recur0 = b;
          const $recur1 = k - 1;
          ty = $recur0;
          k = $recur1;
          continue;
        }
        return None as Option<Ty>;
      }
    }
  }
};

const envType: (s: WasmStub) => number[] = (s: WasmStub) =>
  concat(
    concat(concat([79, 1], uleb(s.arrow.clo)), [95]),
    vec(
      concat(
        [concat(valType(RRef(s.arrow.code)), [0])],
        map((r: WasmRep) => concat(valType(r), [0]), _Array_take(s.k, s.f.sig.params)),
      ),
    ),
  );
const stubBody = (s: WasmStub, next: Option<WasmStub>): number[] => {
  const cast: number[] =
    s.k === 0 ? ([] as number[]) : concat(concat([32, 0], refCast(s.env)), [33, 2]);
  const loads: number[] = _Array_flatMap(
    (i: number) => concat([32, 2], structGet(s.env, i + 1)),
    upTo(s.k),
  );
  return entry(
    s.k === 0 ? ([] as WasmRep[]) : [RRef(s.env)],
    _Option_match(
      next,
      () => concat(concat(concat(cast, loads), [32, 1, 18]), uleb(s.f.index)),
      (n) =>
        concat(
          concat(concat(concat(concat(cast, [210]), uleb(n.index)), loads), [32, 1]),
          structNew(n.env),
        ),
    ),
  );
};
const stubsOf: <A>(
  fns: WasmFn[],
  used: [string, number][],
  env: Map<string, Scheme>,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
  envBase: number,
  stubBase: number,
) => { stubs: WasmStub[]; errs: PErr[] } = _curry(
  6,
  <A>(
    fns: WasmFn[],
    used: [string, number][],
    env: Map<string, Scheme>,
    tys: {
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & A,
    envBase: number,
    stubBase: number,
  ) => {
    const fewest: Map<string, number> = _Map_fromEntries(
      _Array_sortBy((u: [string, number]) => (([, k]: [string, number]) => negate(k))(u), used),
    );
    return reduce(
      _curry(2, (acc: { stubs: WasmStub[]; errs: PErr[] }, f: WasmFn) => {
        const n: number = length(f.sig.params);
        const found: Option<WasmArrow[]> = _Option_flatMap(
          (sc: Scheme) => arrowsOf(sc.ty, n, tys),
          _Map_get(f.name, env),
        );
        return _Option_match(
          found,
          () => ({
            ...acc,
            errs: concat(acc.errs, unsupportedAt(`'${f.name}' as a value`, exprSpan(f.body))),
          }),
          (arrows) => {
            const at: number = length(acc.stubs);
            return {
              ...acc,
              stubs: concat(
                acc.stubs,
                map(
                  (ka: [number, WasmArrow]) =>
                    (([k, arrow]: [number, WasmArrow]) => ({
                      name: `${f.name}#pap${show(k)}`,
                      index: stubBase + at + k,
                      f: f,
                      k: k,
                      env: envBase + at + k,
                      arrow: arrow,
                    }))(ka),
                  indexed(arrows),
                ),
              ),
            };
          },
        );
      }),
      { stubs: [] as WasmStub[], errs: [] as PErr[] },
      filter(
        (f: WasmFn) =>
          _Option_exists((k: number) => k < length(f.sig.params), _Map_get(f.name, fewest)),
        fns,
      ),
    );
  },
);
const zipItems: <D>(stmts: Stmt[], items: ({ tys: Map<string, Ty> } & D)[]) => LiftItem[] = _curry(
  2,
  <D>(stmts: Stmt[], items: ({ tys: Map<string, Ty> } & D)[]) =>
    map(
      (is: [number, Stmt]) =>
        (([i, st]: [number, Stmt]) => ({
          stmt: st,
          tys: _Option_mapOr(
            new Map<string, Ty>(),
            (it: { tys: Map<string, Ty> } & D) => it.tys,
            _Array_get(i, items),
          ),
        }))(is),
      indexed(stmts),
    ),
);
const recOfArrowIn = (arrows: Map<number, WasmArrow>, rep: WasmRep): Option<WasmArrow> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, arrows);
    }
    default: {
      return None as Option<WasmArrow>;
    }
  }
};
const patStrs: (p: Pattern) => [string, SpanAt][] = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PStr") {
        const { value: v, span: sp } = $loopMatch;
        return [_tuple(v, sp)];
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields: fs } = $loopMatch;
        return _Array_flatMap((f: PatField) => patStrs(f.pat), fs);
      }
      if ($loopMatch._tag === "PCtor") {
        const { args: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if ($loopMatch._tag === "PList") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_flatMap(patStrs, alts);
      }
      return [] as [string, SpanAt][];
    }
  }
};
const strLits: (e: Expr) => [string, SpanAt][] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      const { value: v, span: sp } = $match;
      return [_tuple(v, sp)];
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return concat(
        concat(
          [_tuple("", sp)],
          _Array_flatMap((p: InterpPart) => {
            const $match$ = p;
            switch ($match$._tag) {
              case "IPLit": {
                const { value: v } = $match$;
                return [_tuple(v, sp)];
              }
              case "IPExpr": {
                return [] as [string, SpanAt][];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }, parts),
        ),
        _Array_flatMap(strLits, interpExprs(parts)),
      );
    }
    case "EMatch": {
      const { arms } = $match;
      return concat(
        _Array_flatMap((a: MatchArm) => patStrs(a.pattern), arms),
        _Array_flatMap(strLits, children(e)),
      );
    }
    default: {
      return _Array_flatMap(strLits, children(e));
    }
  }
};
const hasStr: (ty: Ty) => boolean = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
      ? true
      : _v._tag === "TyCon"
        ? (({ args: xs }) => _Option_isSome(_Array_find(hasStr, xs)))(_v)
        : _v._tag === "TyFn"
          ? (({ from: a, to: b }) => hasStr(a) || hasStr(b))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => rowHasStr(row))(_v)
            : false)(widenLits(ty));
const rowHasStr: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, optional: fo, rest } = $match;
      const ty: Ty = optTy(ft, fo);
      return hasStr(ty) || rowHasStr(rest);
    }
    default: {
      return false;
    }
  }
};
const setLits: (e: Expr) => SpanAt[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ESet": {
      const { span: sp } = $match;
      return concat([sp], _Array_flatMap(setLits, children(e)));
    }
    default: {
      return _Array_flatMap(setLits, children(e));
    }
  }
};
const withSetRefs = (stmts: Stmt[], typed: TypeAt[]): TypeAt[] => {
  const spans: Set<string> = _Set_fromArray(
    map(
      spanKey,
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SLet": {
            const { value } = $match;
            return setLits(value);
          }
          default: {
            return [] as SpanAt[];
          }
        }
      }, stmts),
    ),
  );
  return _Set_size(spans) === 0
    ? typed
    : concat(
        typed,
        _Array_flatMap(
          (t: TypeAt) =>
            ((_v) =>
              _v._tag === "TyCon" &&
              _v.name === "Set" &&
              _v.args.length === 1 &&
              (({ args: [el] }) => _Set_has(spanKey(t.span), spans))(
                _v as Extract<Ty, { _tag: "TyCon" }>,
              )
                ? (({ args: [el] }) => [
                    {
                      span: setRefSpan(t.span),
                      ty: Types.TyFn(Types.TyCon("Array", [el]), t.ty),
                      sym: None as Option<BinderSym>,
                    },
                  ])(_v as Extract<Ty, { _tag: "TyCon" }>)
                : ([] as TypeAt[]))(t.ty),
          typed,
        ),
      );
};
const jsxPropLits: (e: Expr) => [Field[], SpanAt][] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 3 &&
    _v.args[1]._tag === "ERecord" &&
    _v.args[1].spread._tag === "None" &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "jsx"
      ? (({ args: [, { fields }], span: sp }) =>
          concat([_tuple(fields, sp)], _Array_flatMap(jsxPropLits, children(e))))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            args: [
              Extract<Expr, { _tag: "ECall" }>["args"][number],
              Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERecord" }> & {
                spread: Extract<
                  Extract<
                    Extract<Expr, { _tag: "ECall" }>["args"][number],
                    { _tag: "ERecord" }
                  >["spread"],
                  { _tag: "None" }
                >;
              },
              Extract<Expr, { _tag: "ECall" }>["args"][number],
            ];
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _Array_flatMap(jsxPropLits, children(e)))(e);
const withJsxProps = (stmts: Stmt[], typed: TypeAt[]): TypeAt[] => {
  const lits: [Field[], SpanAt][] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return jsxPropLits(value);
      }
      default: {
        return [] as [Field[], SpanAt][];
      }
    }
  }, stmts);
  return length(lits) === 0
    ? typed
    : ((at: Map<string, Ty>) =>
        concat(
          typed,
          _Array_flatMap(
            (fs: [Field[], SpanAt]) =>
              (([fields, sp]: [Field[], SpanAt]) => {
                const row: Option<Row> = reduce(
                  _curry(2, (acc: Option<Row>, f: Field) =>
                    _Option_flatMap(
                      (r: Row) =>
                        _Option_map(
                          (t: Ty) => Types.RowExtend(f.name, t, false, r),
                          _Map_get(spanKey(exprSpan(f.value)), at),
                        ),
                      acc,
                    ),
                  ),
                  Some(Types.RowEmpty) as Option<Row>,
                  _Array_reverse(fields),
                );
                return _Option_match(
                  row,
                  () => [] as TypeAt[],
                  (r) => [
                    {
                      span: jsxPropsSpan(sp),
                      ty: Types.TyRecord(r),
                      sym: None as Option<BinderSym>,
                    },
                  ],
                );
              })(fs),
            lits,
          ),
        ))(
        reduce(
          _curry(2, (m: Map<string, Ty>, t: TypeAt) => _Map_set(spanKey(t.span), t.ty, m)),
          new Map<string, Ty>(),
          typed,
        ),
      );
};
const ctorFields: (ty: Ty) => number = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { to } = $match;
      return 1 + ctorFields(to);
    }
    default: {
      return 0;
    }
  }
};
const ctorArity$ = (
  tyAt: Map<string, Ty>,
  lets: Set<string>,
  free: Set<string>,
  c: string,
  sp: SpanAt,
): Option<number> => {
  const parts: string[] = _Str_split(".", _Option_unwrapOr(c, unprelude(c)));
  const name: string = _Option_unwrapOr(c, _Array_get(length(parts) - 1, parts));
  return _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(0, name)) &&
    _Set_has(refKey(c, sp), free) &&
    !_Set_has(c, lets)
    ? _Option_flatMap(
        (ty: Ty) =>
          ctorFields(ty) > 0 ? (Some(ctorFields(ty)) as Option<number>) : (None as Option<number>),
        _Map_get(spanKey(sp), tyAt),
      )
    : (None as Option<number>);
};
const ctorArity: _Curry<
  [tyAt: Map<string, Ty>, lets: Set<string>, free: Set<string>, c: string, sp: SpanAt],
  Option<number>
> = _curry(5, ctorArity$);
const ctorCalls = (stmts: Stmt[], tyAt: Map<string, Ty>): TypeAt[] =>
  _Array_flatMap(
    (sp: SpanAt) =>
      _Option_match(
        _Map_get(spanKey(sp), tyAt),
        () => [] as TypeAt[],
        (ty) => [{ span: ctorCallSpan(sp), ty: resultOf(ty), sym: None }],
      ),
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return etaSpans(value);
        }
        default: {
          return [] as SpanAt[];
        }
      }
    }, stmts),
  );
const isListAt = (tyAt: Map<string, Ty>, sp: SpanAt): boolean =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "TyCon"
      ? (({ value: { name: n } }) => n === listTy)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
          },
        )
      : false)(_Map_get(spanKey(sp), tyAt));

const mapAt = (tyAt: Map<string, Ty>, sp: SpanAt): Option<WasmMapLit> =>
  ((_v) =>
    _v._tag === "Some" &&
    _v.value._tag === "TyCon" &&
    _v.value.name === "Map" &&
    _v.value.args.length === 2
      ? (({
          value: {
            args: [k, v],
          },
        }) =>
          Some({
            ns: "Map",
            map: Types.TyCon("Map", [k, v]),
            entry: Types.TyCon("tuple", [k, v]),
          }) as Option<WasmMapLit>)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
          },
        )
      : _v._tag === "Some" &&
          _v.value._tag === "TyCon" &&
          _v.value.name === "Dict" &&
          _v.value.args.length === 1
        ? (({
            value: {
              args: [v],
            },
          }) =>
            Some({
              ns: "Dict",
              map: Types.TyCon("Dict", [v]),
              entry: Types.TyCon("tuple", [Types.tPrim("string"), v]),
            }) as Option<WasmMapLit>)(
            _v as Extract<Option<Ty>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
            },
          )
        : (None as Option<WasmMapLit>))(
    _Option_map(Schemes.widenLits, _Map_get(spanKey(sp), tyAt)),
  );
const mapTys = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "EMap"
      ? (({ entries, span: sp }) =>
          _Option_match(
            mapAt(tyAt, sp),
            () => [],
            (mk) => {
              const arr: Ty = Types.TyCon("Array", [mk.entry]);
              return concat(
                [
                  { span: synSpan(sp, 1), ty: Types.TyFn(arr, mk.map), sym: None },
                  { span: synSpan(sp, 2), ty: arr, sym: None },
                ],
                map(
                  (i: number) => ({ span: synSpan(sp, 3 + i), ty: mk.entry, sym: None }),
                  _Array_range(0, length(entries)),
                ),
              );
            },
          ))(_v)
      : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => mapTys(c, tyAt) as TypeAt[], children(e)),
  );
};
const listTys = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const at = _curry(2, (sp, ty) => ({ span: sp, ty: ty, sym: None }));
  const fn2: (a: Ty, b: Ty, c: Ty) => Ty = _curry(3, (a: Ty, b: Ty, c: Ty) =>
    Types.TyFn(a, Types.TyFn(b, c)),
  );
  const num: Ty = Types.tPrim("number");
  const mine = ((_v) =>
    _v._tag === "EList"
      ? (({ elements: elems, span: sp }) =>
          ((_v) =>
            _v._tag === "Some" &&
            _v.value._tag === "TyCon" &&
            _v.value.args.length === 1 &&
            (({
              value: {
                name: n,
                args: [a],
              },
            }) => n === listTy)(
              _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
              },
            )
              ? (({
                  value: {
                    name: n,
                    args: [a],
                  },
                }) =>
                  ((l: Ty) =>
                    ((thunk: Ty) =>
                      concat(
                        [at(synSpan(sp, 0), l)],
                        _Array_flatMap(
                          (i: number) =>
                            ((_v) =>
                              _v._tag === "Some" && _v.value._tag === "SEExpr"
                                ? [
                                    at(synSpan(sp, 3 * i + 1), fn2(thunk, l, l)),
                                    at(synSpan(sp, 3 * i + 2), thunk),
                                    at(synSpan(sp, 3 * i + 3), l),
                                  ]
                                : ((lthunk: Ty) => [
                                    at(synSpan(sp, 3 * i + 1), fn2(lthunk, l, l)),
                                    at(synSpan(sp, 3 * i + 2), lthunk),
                                    at(synSpan(sp, 3 * i + 3), l),
                                  ])(Types.TyFn(Types.tPrim("unit"), l)))(_Array_get(i, elems)),
                          _Array_range(0, length(elems)),
                        ),
                      ))(Types.TyFn(Types.tPrim("unit"), a)))(Types.TyCon(n, [a])))(
                  _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<Ty>, { _tag: "Some" }>["value"],
                      { _tag: "TyCon" }
                    >;
                  },
                )
              : [])(_Map_get(spanKey(sp), tyAt)))(_v)
      : _v._tag === "EMatch" && (({ scrutinee: scrut, arms, span: sp }) => lazySwitch(arms))(_v)
        ? (({ scrutinee: scrut, arms, span: sp }) =>
            ((_v) =>
              _v._tag === "Some" &&
              _v.value._tag === "TyCon" &&
              _v.value.args.length === 1 &&
              (({
                value: {
                  name: n,
                  args: [a],
                },
              }) => n === listTy)(
                _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                  value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
                },
              )
                ? (({
                    value: {
                      name: n,
                      args: [a],
                    },
                  }) =>
                    ((l: Ty) =>
                      ((arr: Ty) =>
                        _Array_flatMap(
                          (i: number) => {
                            const b: number = 12 * i;
                            return [
                              at(synSpan(sp, b + 1), fn2(num, l, arr)),
                              at(synSpan(sp, b + 2), num),
                              at(synSpan(sp, b + 3), arr),
                              at(synSpan(sp, b + 4), fn2(num, l, l)),
                              at(synSpan(sp, b + 5), num),
                              at(synSpan(sp, b + 6), arr),
                              at(synSpan(sp, b + 7), l),
                              at(synSpan(sp, b + 8), fn2(num, l, l)),
                              at(synSpan(sp, b + 9), num),
                              at(synSpan(sp, b + 10), l),
                            ];
                          },
                          _Array_range(0, length(arms)),
                        ))(Types.TyCon("Array", [a])))(Types.TyCon(n, [a])))(
                    _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<Ty>, { _tag: "Some" }>["value"],
                        { _tag: "TyCon" }
                      >;
                    },
                  )
                : [])(_Map_get(spanKey(exprSpan(scrut)), tyAt)))(_v)
        : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => listTys(c, tyAt) as TypeAt[], children(e)),
  );
};
const taskTys = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "ELetBind" && (({ monad, value, span: sp }) => monad === "Task")(_v)
      ? (({ monad, value, span: sp }) =>
          ((_v) =>
            _v[0]._tag === "Some" &&
            _v[0].value._tag === "TyFn" &&
            _v[0].value.to._tag === "TyCon" &&
            _v[0].value.to.args.length === 2 &&
            _v[1]._tag === "Some"
              ? (([
                  {
                    value: {
                      from: sg,
                      to: {
                        name: res,
                        args: [a, e],
                      },
                    },
                  },
                  { value: r },
                ]) =>
                  ((vt: Ty) =>
                    ((lam: Ty) => [
                      { span: synSpan(sp, 1), ty: Types.TyFn(lam, Types.TyFn(vt, r)), sym: None },
                      { span: synSpan(sp, 2), ty: lam, sym: None },
                    ])(Types.TyFn(a, r)))(Types.TyFn(sg, Types.TyCon(res, [a, e]))))(
                  _v as [
                    Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }> & {
                      value: Extract<
                        Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>["value"],
                        { _tag: "TyFn" }
                      > & {
                        to: Extract<
                          Extract<
                            Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>["value"],
                            { _tag: "TyFn" }
                          >["to"],
                          { _tag: "TyCon" }
                        >;
                      };
                    },
                    Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
                  ],
                )
              : [])(_tuple(_Map_get(spanKey(exprSpan(value)), tyAt), _Map_get(spanKey(sp), tyAt))))(
          _v,
        )
      : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => taskTys(c, tyAt) as TypeAt[], children(e)),
  );
};
const taskArity: (ty: Ty) => Option<number> = (ty: Ty) => {
  let t: Ty = ty;
  let n: number = 0;
  while (true) {
    const _step = ((_v) =>
      _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
        ? _done(Some(n) as Option<number>)
        : _v._tag === "TyFn"
          ? (({ to: b }) => _recur(b, n + 1))(_v)
          : _done(None as Option<number>))(t);
    if (_step._tag === "recur") {
      [t, n] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const taskRaw: (ty: Ty) => Ty = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return Types.TyFn(a, taskRaw(b));
    }
    default: {
      return Types.tPrim("string");
    }
  }
};
const asTaskCall = (e: Expr, exts: Map<string, number>, free: Set<string>): Option<Expr> => {
  const c: Expr = ((_v) =>
    _v._tag === "EPipe"
      ? (({ left, right, fast, span: sp }) => pipeCall(left, right, fast, sp))(_v)
      : e)(e);
  return ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    (({ fn: { name: n, span: rsp }, args }) =>
      _Set_has(spanKey(rsp), free) && eq(_Map_get(n, exts), Some(length(args)) as Option<number>))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name: n, span: rsp }, args }) => Some(c) as Option<Expr>)(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : (None as Option<Expr>))(c);
};
const taskRefSpans = (e: Expr, exts: Map<string, number>): Set<string> =>
  _Set_fromArray(
    _Array_flatMap(
      (r: [string, SpanAt]) =>
        (([n, sp]: [string, SpanAt]) => (_Map_has(n, exts) ? [spanKey(sp)] : ([] as string[])))(r),
      freeRefs(e, new Set<string>()),
    ),
  );
const lowerTaskCalls = (e: Expr, exts: Map<string, number>, free: Set<string>): Expr =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "ECall" && _v.value.fn._tag === "ERef"
      ? (({
          value: {
            fn: { name: n },
            args,
            origin,
            span: csp,
          },
        }) =>
          Ast.ECall(
            Ast.ERef("prelude:Task.fromJs", synSpan(csp, 1)),
            [
              Ast.ECall(
                Ast.ERef(n, synSpan(csp, 3)),
                map((a: Expr) => lowerTaskCalls(a, exts, free), args),
                origin,
                synSpan(csp, 2),
              ),
            ],
            None as Option<string>,
            csp,
          ))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
            };
          },
        )
      : mapChildren(e, (c: Expr) => lowerTaskCalls(c, exts, free)))(asTaskCall(e, exts, free));
const taskCallTys = (
  e: Expr,
  exts: Map<string, number>,
  free: Set<string>,
  env0: Map<string, Scheme>,
  tyAt: Map<string, Ty>,
): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "Some" && _v.value._tag === "ECall" && _v.value.fn._tag === "ERef"
      ? (({
          value: {
            fn: { name: n },
            span: csp,
          },
        }) =>
          ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: task }, { value: sc }]) =>
                  ((str: Ty) => [
                    { span: synSpan(csp, 1), ty: Types.TyFn(str, task), sym: None },
                    { span: synSpan(csp, 2), ty: str, sym: None },
                    { span: synSpan(csp, 3), ty: aliasTys(taskRaw(sc.ty)), sym: None },
                  ])(Types.tPrim("string")))(
                  _v as [
                    Extract<[Option<Ty>, Option<Scheme>][0], { _tag: "Some" }>,
                    Extract<[Option<Ty>, Option<Scheme>][1], { _tag: "Some" }>,
                  ],
                )
              : [])(_tuple(_Map_get(spanKey(csp), tyAt), _Map_get(n, env0))))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
            };
          },
        )
      : [])(asTaskCall(e, exts, free));
  return concat(
    mine,
    _Array_flatMap((c: Expr) => taskCallTys(c, exts, free, env0, tyAt) as TypeAt[], children(e)),
  );
};
const bareTaskRefs = (e: Expr, exts: Map<string, number>, free: Set<string>): PErr[] =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "ECall"
      ? (({ value: { args } }) => _Array_flatMap((a: Expr) => bareTaskRefs(a, exts, free), args))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>;
          },
        )
      : ((_v) =>
          _v._tag === "ERef" && (({ name: n, span: sp }) => _Set_has(spanKey(sp), free))(_v)
            ? (({ name: n, span: sp }) =>
                unsupportedAt(
                  `extern '${n}' that returns a Task, other than called with all its arguments`,
                  sp,
                ))(_v)
            : _Array_flatMap((c: Expr) => bareTaskRefs(c, exts, free), children(e)))(e))(
    asTaskCall(e, exts, free),
  );
const resultOf: (ty: Ty) => Ty = (ty: Ty) => {
  while (true) {
    {
      const $loopMatch = ty;
      if ($loopMatch._tag === "TyFn") {
        const { to } = $loopMatch;
        ty = to;
        continue;
      }
      return ty;
    }
  }
};
const etaSpans: (e: Expr) => SpanAt[] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ELambda" &&
    _v.body._tag === "ECall" &&
    _v.body.fn._tag === "ERef" &&
    _v.body.origin._tag === "None" &&
    (({
      body: {
        fn: { span: rsp },
        span: csp,
      },
      span: sp,
    }) => spanKey(rsp) === spanKey(sp) && spanKey(csp) === spanKey(ctorCallSpan(sp)))(
      _v as Extract<Expr, { _tag: "ELambda" }> & {
        body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
          fn: Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["fn"],
            { _tag: "ERef" }
          >;
          origin: Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["origin"],
            { _tag: "None" }
          >;
        };
      },
    )
      ? (({
          body: {
            fn: { span: rsp },
            span: csp,
          },
          span: sp,
        }) => [sp])(
          _v as Extract<Expr, { _tag: "ELambda" }> & {
            body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
              origin: Extract<
                Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["origin"],
                { _tag: "None" }
              >;
            };
          },
        )
      : _Array_flatMap(etaSpans, children(e)))(e);
const emitWasm$ = (
  stmts: Stmt[],
  env0: Map<string, Scheme>,
  typedIn: TypeAt[],
  rtStmts: Stmt[],
  rtEnv: Map<string, Scheme>,
  lib0: MonoLib,
): Result<number[], PErr[]> => {
  const lib: MonoLib = {
    ...lib0,
    stmts: map((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
          return Ast.SLet(n, nsp, annot, unpattern(value), exported, doc, sp);
        }
        default: {
          const other = $match;
          return other;
        }
      }
    }, lib0.stmts),
  };
  const declared: string[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name: n } = $match;
        return [n];
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
  const opaque: Set<string> = _Set_fromArray(
    concat(
      _Array_flatMap(
        (s: Stmt) =>
          ((_v) =>
            _v._tag === "SType" &&
            _v.params.length === 0 &&
            _v.ctors.length === 0 &&
            _v.alias._tag === "None" &&
            _v.aliasType._tag === "None"
              ? (({ name: n }) => [n])(
                  _v as Extract<Stmt, { _tag: "SType" }> & {
                    alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                    aliasType: Extract<
                      Extract<Stmt, { _tag: "SType" }>["aliasType"],
                      { _tag: "None" }
                    >;
                  },
                )
              : ([] as string[]))(s),
        stmts,
      ),
      _Array_contains("VNode", declared) ? ([] as string[]) : ["VNode"],
    ),
  );
  const replaced: Set<string> = _Set_union(opaque, _Set_fromArray(aliasNames));
  const typed0: TypeAt[] = map(
    (t: TypeAt) => (mentions(replaced, t.ty) ? { ...t, ty: opaqueTys(opaque, aliasTys(t.ty)) } : t),
    typedIn,
  );
  const taskExts: Map<string, number> = _Map_fromEntries(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SExtern": {
          const { name } = $match;
          return _Option_mapOr(
            [] as [string, number][],
            (n: number) => [_tuple(name, n)],
            _Option_flatMap((sc: Scheme) => taskArity(sc.ty), _Map_get(name, env0)),
          );
        }
        default: {
          return [] as [string, number][];
        }
      }
    }, stmts),
  );
  const env: Map<string, Scheme> = _Map_fromEntries(
    _Array_flatMap(
      (n: string) =>
        _Option_mapOr(
          [] as [string, Scheme][],
          (sc: Scheme) => [
            _tuple(n, {
              ...sc,
              ty: opaqueTys(opaque, aliasTys(_Map_has(n, taskExts) ? taskRaw(sc.ty) : sc.ty)),
            }),
          ],
          _Map_get(n, env0),
        ),
      _Map_keys(env0),
    ),
  );
  const typed1: TypeAt[] = withJsxProps(stmts, withSetRefs(stmts, typed0));
  const tyAt: Map<string, Ty> = reduce(
    _curry(2, (m: Map<string, Ty>, t: TypeAt) => _Map_set(spanKey(t.span), t.ty, m)),
    new Map<string, Ty>(),
    typed1,
  );
  const lets: Set<string> = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n } = $match;
          return [n];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
  const plain: Stmt[] = map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
        const low: Expr = unpattern(
          lowerMaps(
            lowerLists(
              uniqueLocals(
                lowerTaskCalls(value, taskExts, taskRefSpans(value, taskExts)),
                new Map<string, string>(),
              ),
              (lsp: SpanAt) => isListAt(tyAt, lsp),
            ),
            (msp: SpanAt) => _Option_map((mk: WasmMapLit) => mk.ns, mapAt(tyAt, msp)),
          ),
        );
        const free: Set<string> = _Set_fromArray(
          map(
            (r: [string, SpanAt]) => (([f, rsp]: [string, SpanAt]) => refKey(f, rsp))(r),
            freeRefs(low, new Set<string>()),
          ),
        );
        return Ast.SLet(
          n,
          nsp,
          annot,
          etaCtors(low, ctorArity(tyAt, lets, free)),
          exported,
          doc,
          sp,
        );
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
  const typed: TypeAt[] = concat(
    concat(typed1, ctorCalls(plain, tyAt) as TypeAt[]),
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return concat(
            concat(
              concat(listTys(value, tyAt) as TypeAt[], mapTys(value, tyAt) as TypeAt[]),
              taskTys(value, tyAt) as TypeAt[],
            ),
            taskCallTys(value, taskExts, taskRefSpans(value, taskExts), env0, tyAt) as TypeAt[],
          );
        }
        default: {
          return [] as TypeAt[];
        }
      }
    }, stmts),
  );
  const mono: {
    items: LiftItem[];
    env: Map<string, Scheme>;
    errs: PErr[];
    generic: string[];
    instTys: Ty[];
  } = monomorphize(plain, env, typed, lib);
  const lifted: { stmts: Stmt[]; lifted: Lifted[] } = liftProgram(mono.items);
  const progItems: LiftItem[] = concat(
    zipItems(lifted.stmts, mono.items),
    map((l: Lifted) => ({ stmt: l.stmt, tys: l.tys }), lifted.lifted),
  );
  const progEnv: Map<string, Scheme> = reduce(
    _curry(2, (m: Map<string, Scheme>, l: Lifted) =>
      _Map_set(
        l.name,
        {
          vars: [] as number[],
          rvars: [] as number[],
          ty: l.ty,
          eq: [] as number[],
          ord: [] as number[],
          eqRows: [] as number[],
          ordRows: [] as number[],
        },
        m,
      ),
    ),
    mono.env,
    lifted.lifted,
  );
  const allTys: Ty[] = distinctTys(
    concat(
      concat(
        map((t: TypeAt) => t.ty, typed),
        mono.instTys,
      ),
      map((l: Lifted) => l.ty, lifted.lifted),
    ),
  );
  const dictName: Set<string> = _Set_fromArray(["Dict"]);
  const dicts: boolean = _Option_isSome(
    _Array_find((t: TypeAt) => mentions(dictName, t.ty), typedIn),
  );
  const tys0: {
    ctors: Map<string, WasmCtor>;
    byBase: Map<number, WasmCtor[]>;
    recs: Map<string, WasmRec>;
    arrows: Map<number, WasmArrow>;
    arrs: Map<number, WasmArr>;
    bases: Map<string, number>;
    repSeen: (a: Ty) => Option<WasmRep>;
    names: Map<number, string>;
    types: number[][];
    errs: PErr[];
    capped: boolean;
    payloads: Ty[];
    roots: number[];
    dicts: boolean;
  } = collectTypes(stmts, lib.stmts, progEnv, lib.env, allTys, dicts);
  const distinct: (a: number[]) => number[] = _Array_dedupe;
  const called: Set<string> = _Set_fromArray(
    _Array_flatMap(
      (n: string) =>
        ((_v) =>
          _v._tag === "Some" && _v.value[1]._tag === "InlineCall"
            ? (({ value: [, { to }] }) => [n, to])(
                _v as Extract<Option<[number, Inline]>, { _tag: "Some" }> & {
                  value: [
                    Extract<Option<[number, Inline]>, { _tag: "Some" }>["value"][0],
                    Extract<
                      Extract<Option<[number, Inline]>, { _tag: "Some" }>["value"][1],
                      { _tag: "InlineCall" }
                    >,
                  ];
                },
              )
            : [n])(_Map_get(helperStem(n), inlineCalls)),
      _Array_flatMap(
        (it: LiftItem) =>
          ((_v) =>
            _v._tag === "SLet" && _v.value._tag === "ELambda"
              ? (({ value: { params, body } }) =>
                  map(
                    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
                    freeRefs(body, _Set_fromArray(paramNames(params))),
                  ))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "SLet"
                ? (({ value }) =>
                    map(
                      (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
                      freeRefs(value, new Set<string>()),
                    ))(_v)
                : ([] as string[]))(it.stmt),
        progItems,
      ),
    ),
  );
  const externs: [
    string,
    Result<
      {
        name: string;
        params: WasmXPos[];
        result: WasmXPos;
        sig: WasmSig;
        imp: Option<WasmImport>;
        op: number[];
        val: Option<WasmImport>;
      },
      PErr[]
    >,
  ][] = _Array_flatMap(
    (se: [Stmt, Map<string, Scheme>]) =>
      (([st, e]: [Stmt, Map<string, Scheme>]) =>
        ((_v) =>
          _v._tag === "SExtern" &&
          (({ name, module: modName, imported, curried, span: sp }) =>
            modName !== "wasm" && _Set_has(name, called))(_v)
            ? (({ name, module: modName, imported, curried, span: sp }) => [
                _tuple(
                  name,
                  curried
                    ? (unsupported(`curried extern '${name}'`, sp) as Result<
                        {
                          name: string;
                          params: WasmXPos[];
                          result: WasmXPos;
                          sig: WasmSig;
                          imp: Option<WasmImport>;
                          op: number[];
                          val: Option<WasmImport>;
                        },
                        PErr[]
                      >)
                    : externOf(name, modName, imported, e, tys0, sp),
                ),
              ])(_v)
            : ([] as [
                string,
                Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<WasmImport>;
                    op: number[];
                    val: Option<WasmImport>;
                  },
                  PErr[]
                >,
              ][]))(st))(se),
    concat(
      map((st: Stmt) => _tuple(st, env), stmts),
      map((st: Stmt) => _tuple(st, lib.env), lib.stmts),
    ),
  );
  const bndRoots: [string, number[]][] = _Array_flatMap(
    (it: LiftItem) =>
      ((_v) =>
        _v._tag === "SLet" && _v.value._tag === "ELambda"
          ? (({ name, value: { params }, exported }) =>
              _Option_mapOr(
                [] as [string, number[]][],
                (reach: number[]) => [_tuple(name, reach)],
                _Option_flatMap(
                  (sig: WasmSig) =>
                    length(filter(isRef, concat([sig.result], sig.params))) === 0
                      ? sig.result._tag === "RUnit"
                        ? (Some([] as number[]) as Option<number[]>)
                        : (None as Option<number[]>)
                      : bndReach(tys0, sig),
                  _Option_flatMap(
                    (s: Scheme) => sigIn(s.ty, length(params), tys0),
                    exported ? _Map_get(name, progEnv) : (None as Option<Scheme>),
                  ),
                ),
              ))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : ([] as [string, number[]][]))(it.stmt),
    progItems,
  );
  const convertible: Set<string> = _Set_fromArray(
    map((nr: [string, number[]]) => (([n, ,]: [string, number[]]) => n)(nr), bndRoots),
  );
  const externReach: number[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            sig: WasmSig;
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      ((_v) =>
        _v[1]._tag === "Ok"
          ? (([, { value: x }]) => _Option_unwrapOr([] as number[], bndReach(tys0, x.sig)))(
              _v as [
                [
                  string,
                  Result<
                    {
                      sig: WasmSig;
                      name: string;
                      params: WasmXPos[];
                      result: WasmXPos;
                      imp: Option<WasmImport>;
                      op: number[];
                      val: Option<WasmImport>;
                    },
                    PErr[]
                  >,
                ][0],
                Extract<
                  [
                    string,
                    Result<
                      {
                        sig: WasmSig;
                        name: string;
                        params: WasmXPos[];
                        result: WasmXPos;
                        imp: Option<WasmImport>;
                        op: number[];
                        val: Option<WasmImport>;
                      },
                      PErr[]
                    >,
                  ][1],
                  { _tag: "Ok" }
                >,
              ],
            )
          : ([] as number[]))(nr),
    externs,
  );
  const externBool: boolean = _Option_isSome(
    _Array_find(
      (
        nr: [
          string,
          Result<
            {
              sig: WasmSig;
              params: WasmXPos[];
              result: WasmXPos;
              val: Option<WasmImport>;
              name: string;
              imp: Option<WasmImport>;
              op: number[];
            },
            PErr[]
          >,
        ],
      ) =>
        ((_v) =>
          _v[1]._tag === "Ok"
            ? (([, { value: x }]) =>
                _Array_contains(RI32 as WasmRep, x.sig.params) ||
                _Array_contains(XAny as WasmXPos, x.params) ||
                x.result._tag === "XAny" ||
                (_Option_isSome(x.val) && eq(x.result, XRep(RI32 as WasmRep))))(
                _v as [
                  [
                    string,
                    Result<
                      {
                        sig: WasmSig;
                        params: WasmXPos[];
                        result: WasmXPos;
                        val: Option<WasmImport>;
                        name: string;
                        imp: Option<WasmImport>;
                        op: number[];
                      },
                      PErr[]
                    >,
                  ][0],
                  Extract<
                    [
                      string,
                      Result<
                        {
                          sig: WasmSig;
                          params: WasmXPos[];
                          result: WasmXPos;
                          val: Option<WasmImport>;
                          name: string;
                          imp: Option<WasmImport>;
                          op: number[];
                        },
                        PErr[]
                      >,
                    ][1],
                    { _tag: "Ok" }
                  >,
                ],
              )
            : false)(nr),
      externs,
    ),
  );
  const showIdxs: number[] = distinct(
    _Array_flatMap(
      (i: number) => eqReach(tys0, i),
      distinct(
        _Array_flatMap((it: LiftItem) => {
          const $match = it.stmt;
          switch ($match._tag) {
            case "SLet": {
              const { value } = $match;
              return showRoots(value, it.tys, tys0);
            }
            default: {
              return [] as number[];
            }
          }
        }, progItems),
      ),
    ),
  );
  const tys: {
    recs: Map<string, WasmRec>;
    types: number[][];
    ctors: Map<string, WasmCtor>;
    byBase: Map<number, WasmCtor[]>;
    arrows: Map<number, WasmArrow>;
    arrs: Map<number, WasmArr>;
    bases: Map<string, number>;
    repSeen: (a: Ty) => Option<WasmRep>;
    names: Map<number, string>;
    errs: PErr[];
    capped: boolean;
    payloads: Ty[];
    roots: number[];
    dicts: boolean;
  } = withOrd(tys0, showIdxs);
  const taskIdxs: number[] = distinct(
    _Array_flatMap((t: Ty) => valueReach(tys, t), _Array_flatMap(taskResults, allTys)),
  );
  const usesTask: boolean = _Set_has("__wasm_jsTask", called);
  const unionMembers: Ty[] = _Array_flatMap(mixedMembers, allTys);
  const usesUnion: boolean = length(unionMembers) > 0;
  const unionIdxs: number[] = distinct(_Array_flatMap((t: Ty) => valueReach(tys, t), unionMembers));
  const anyFlags: Map<string, boolean[]> = _Map_fromEntries(
    _Array_flatMap(
      (
        nr: [
          string,
          Result<
            {
              params: WasmXPos[];
              name: string;
              result: WasmXPos;
              sig: WasmSig;
              imp: Option<WasmImport>;
              op: number[];
              val: Option<WasmImport>;
            },
            PErr[]
          >,
        ],
      ) =>
        ((_v) =>
          _v[1]._tag === "Ok"
            ? (([n, { value: x }]) =>
                _Array_contains(XAny as WasmXPos, x.params)
                  ? [
                      _tuple(
                        n,
                        map((p: WasmXPos) => p._tag === "XAny", x.params),
                      ),
                    ]
                  : ([] as [string, boolean[]][]))(
                _v as [
                  [
                    string,
                    Result<
                      {
                        params: WasmXPos[];
                        name: string;
                        result: WasmXPos;
                        sig: WasmSig;
                        imp: Option<WasmImport>;
                        op: number[];
                        val: Option<WasmImport>;
                      },
                      PErr[]
                    >,
                  ][0],
                  Extract<
                    [
                      string,
                      Result<
                        {
                          params: WasmXPos[];
                          name: string;
                          result: WasmXPos;
                          sig: WasmSig;
                          imp: Option<WasmImport>;
                          op: number[];
                          val: Option<WasmImport>;
                        },
                        PErr[]
                      >,
                    ][1],
                    { _tag: "Ok" }
                  >,
                ],
              )
            : ([] as [string, boolean[]][]))(nr),
      externs,
    ),
  );
  const anyAt: Ty[] = _Array_flatMap((it: LiftItem) => {
    const $match = it.stmt;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return anyTys(value, it.tys, anyFlags);
      }
      default: {
        return [] as Ty[];
      }
    }
  }, progItems);
  const anyReach: number[] = distinct(_Array_flatMap((t: Ty) => anyReachOf(tys, t), anyAt));
  const cbIdxs: number[] = distinct(
    _Array_flatMap(
      (t: Ty) =>
        ((_v) =>
          _v[0]._tag === "TyFn" &&
          _v[1]._tag === "Some" &&
          _v[1].value._tag === "RRef" &&
          (([
            { from: a, to: b },
            {
              value: { base: i },
            },
          ]) => _Map_has(i, tys.arrows))(
            _v as [
              Extract<[Ty, Option<WasmRep>][0], { _tag: "TyFn" }>,
              Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }> & {
                value: Extract<
                  Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }>["value"],
                  { _tag: "RRef" }
                >;
              },
            ],
          )
            ? (([
                { from: a, to: b },
                {
                  value: { base: i },
                },
              ]) =>
                ((ok: (a: Ty) => boolean) => (ok(a) && ok(b) ? [i] : ([] as number[])))((u: Ty) =>
                  ((_v) =>
                    _v._tag === "Some" && _v.value._tag === "RRef"
                      ? length(valueReach(tys, u)) > 0
                      : _v._tag === "Some"
                        ? true
                        : _v._tag === "None"
                          ? false
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(repOf$(u, tys.bases)),
                ))(
                _v as [
                  Extract<[Ty, Option<WasmRep>][0], { _tag: "TyFn" }>,
                  Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }> & {
                    value: Extract<
                      Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }>["value"],
                      { _tag: "RRef" }
                    >;
                  },
                ],
              )
            : ([] as number[]))(_tuple(t, repOf$(t, tys.bases))),
      anyAt,
    ),
  );
  const bndIdxs: number[] = distinct(
    concat(
      concat(
        concat(
          concat(
            _Array_flatMap(
              (nr: [string, number[]]) => (([, r]: [string, number[]]) => r)(nr),
              bndRoots,
            ),
            externReach,
          ),
          anyReach,
        ),
        taskIdxs,
      ),
      unionIdxs,
    ),
  );
  const bndLits: [string, SpanAt][] = map(
    (k: string) => _tuple(k, { start: 0, end: 0 }),
    concat(
      _Array_flatMap((i: number) => bndKeys(eqShape(tys, i)), bndIdxs),
      _Array_flatMap((i: number) => showText(eqShape(tys, i)), showIdxs),
    ),
  );
  const lits: [string, SpanAt][] = concat(
    _Array_flatMap(
      (it: LiftItem) =>
        ((_v) =>
          _v._tag === "SLet" && _v.value._tag === "ELambda"
            ? (({ value: { body } }) => strLits(body))(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                },
              )
            : _v._tag === "SLet"
              ? (({ value }) => strLits(value))(_v)
              : ([] as [string, SpanAt][]))(it.stmt),
      progItems,
    ),
    bndLits,
  );
  const litNames: string[] = _Array_dedupe(
    map((ls: [string, SpanAt]) => (([v, ,]: [string, SpanAt]) => v)(ls), lits),
  );
  const litErrs: PErr[] = _Array_flatMap(
    (ls: [string, SpanAt]) =>
      (([v, sp]: [string, SpanAt]) =>
        _Option_isSome(utf8(v))
          ? ([] as PErr[])
          : unsupportedAt("string literal with a lone surrogate", sp))(ls),
    lits,
  );
  const structStr: boolean = _Option_isSome(
    _Array_find(
      (i: number) => _Array_contains(RStr as WasmRep, eqParts(eqShape(tys, i))),
      _Array_flatMap((i: number) => eqReach(tys, i), distinct(tys.roots)),
    ),
  );
  const usesStr: boolean =
    length(lits) > 0 || _Option_isSome(_Array_find(hasStr, allTys)) || structStr;
  const externOk: {
    name: string;
    params: WasmXPos[];
    result: WasmXPos;
    sig: WasmSig;
    imp: Option<WasmImport>;
    op: number[];
    val: Option<WasmImport>;
  }[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      (([, r]: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ]) =>
        _Result_match(
          r,
          () =>
            [] as {
              name: string;
              params: WasmXPos[];
              result: WasmXPos;
              sig: WasmSig;
              imp: Option<WasmImport>;
              op: number[];
              val: Option<WasmImport>;
            }[],
          (x) => [x],
        ))(nr),
    externs,
  );
  const taskRefErrs: PErr[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return bareTaskRefs(value, taskExts, taskRefSpans(value, taskExts));
      }
      default: {
        return [] as PErr[];
      }
    }
  }, stmts);
  const externErrs: PErr[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      (([, r]: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ]) => errsOf(r))(nr),
    externs,
  );
  const externFailed: string[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      (([n, r]: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ]) =>
        _Result_match(
          r,
          () => [n],
          () => [] as string[],
        ))(nr),
    externs,
  );
  const unitJs: boolean =
    _Option_isSome(
      _Array_find(
        (i: number) => _Array_contains(RUnit as WasmRep, eqParts(eqShape(tys, i))),
        bndIdxs,
      ),
    ) ||
    _Option_isSome(
      _Array_find(
        (t: Ty) => {
          const $match = t;
          switch ($match._tag) {
            case "TyFn": {
              const { to: u } = $match;
              return eq(repOf$(u, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>);
            }
            default: {
              const u = $match;
              return eq(repOf$(u, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>);
            }
          }
        },
        concat(anyAt, unionMembers),
      ),
    );
  const strImported: WasmImport[] = concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  usesStr ? strImports : ([] as WasmImport[]),
                  length(bndIdxs) > 0 || externBool || usesUnion
                    ? bndImports
                    : ([] as WasmImport[]),
                ),
                usesUnion ? [showImport] : ([] as WasmImport[]),
              ),
              length(showIdxs) > 0 ? showImports : ([] as WasmImport[]),
            ),
            usesUnion ? unionImports : ([] as WasmImport[]),
          ),
          usesTask ? [taskImport] : ([] as WasmImport[]),
        ),
        length(cbIdxs) > 0 ? [callbackImport] : ([] as WasmImport[]),
      ),
      unitJs ? [unitImport] : ([] as WasmImport[]),
    ),
    _Option_isSome(
      _Array_find((i: number) => {
        const $match = eqShape(tys, i);
        switch ($match._tag) {
          case "EqRecord": {
            const { r } = $match;
            return r.ord;
          }
          default: {
            return false;
          }
        }
      }, bndIdxs),
    )
      ? [orderImport]
      : ([] as WasmImport[]),
  );
  const externVals: [string, WasmImport][] = _Array_flatMap(
    (x: {
      name: string;
      val: Option<WasmImport>;
      params: WasmXPos[];
      result: WasmXPos;
      sig: WasmSig;
      imp: Option<WasmImport>;
      op: number[];
    }) =>
      _Option_mapOr([] as [string, WasmImport][], (v: WasmImport) => [_tuple(x.name, v)], x.val),
    externOk,
  );
  const externImps: [string, WasmImport][] = _Array_flatMap(
    (x: {
      name: string;
      imp: Option<WasmImport>;
      params: WasmXPos[];
      result: WasmXPos;
      sig: WasmSig;
      op: number[];
      val: Option<WasmImport>;
    }) =>
      _Option_mapOr([] as [string, WasmImport][], (i: WasmImport) => [_tuple(x.name, i)], x.imp),
    externOk,
  );
  return ((imported: WasmImport[]) =>
    ((k: number) =>
      ((user: { fns: WasmFn[]; failed: string[]; errs: PErr[]; globals: WasmGlobal[] }) =>
        ((helpers: { fns: WasmFn[]; failed: string[]; errs: PErr[]; globals: WasmGlobal[] }) =>
          ((all: WasmFn[]) =>
            ((globals: WasmGlobal[]) =>
              ((stubFirst: number) =>
                ((made: { stubs: WasmStub[]; errs: PErr[] }) =>
                  ((stubs: WasmStub[]) =>
                    ((hasInit: boolean) =>
                      ((eqIdxs: number[]) =>
                        ((eqFirst: number) =>
                          ((eqs: Map<number, number>) =>
                            ((cmpIdxs: number[]) =>
                              ((cmpFirst: number) =>
                                ((cmps: Map<number, number>) =>
                                  ((paps: Map<string, WasmPap>) =>
                                    ((showFirst: number) =>
                                      ((shows: Map<number, number>) =>
                                        ((cvFirst: number) =>
                                          ((cbFirst: number) =>
                                            ((cbs: Map<number, number>) =>
                                              ((bnd: WasmBnd) =>
                                                ((shared: {
                                                  fns: Map<string, WasmFn>;
                                                  rt: Map<string, WasmFn>;
                                                  ctors: Map<string, WasmCtor>;
                                                  byBase: Map<number, WasmCtor[]>;
                                                  recs: Map<string, WasmRec>;
                                                  names: Map<number, string>;
                                                  bases: Map<string, number>;
                                                  arrows: Map<number, WasmArrow>;
                                                  arrs: Map<number, WasmArr>;
                                                  paps: Map<string, WasmPap>;
                                                  failed: Set<string>;
                                                  strs: Map<string, number>;
                                                  imports: Map<string, number>;
                                                  externs: Map<string, WasmExtern>;
                                                  globals: Map<string, WasmGlobal>;
                                                  eqs: Map<number, number>;
                                                  cmps: Map<number, number>;
                                                  shows: Map<number, number>;
                                                  tojs: Map<number, number>;
                                                  froms: Map<number, number>;
                                                  cbs: Map<number, number>;
                                                }) =>
                                                  ((bodies: Result<number[], PErr[]>[]) =>
                                                    ((stubBodies: number[][]) =>
                                                      ((initRes: Result<WasmGen[], PErr[]>) =>
                                                        ((laterInits: WasmGen[]) =>
                                                          ((
                                                            anyImport: (
                                                              a: string,
                                                              b: string,
                                                            ) => number,
                                                          ) =>
                                                            ((equals: number) =>
                                                              ((roots: Map<number, number>) =>
                                                                ((eqBodies: number[][]) =>
                                                                  ((strCmp: number) =>
                                                                    ((
                                                                      cmpFns: [
                                                                        string,
                                                                        number[],
                                                                        number[],
                                                                      ][],
                                                                    ) =>
                                                                      ((wrapped: WasmFn[]) =>
                                                                        ((
                                                                          extraFns0: [
                                                                            string,
                                                                            number[],
                                                                            number[],
                                                                          ][],
                                                                        ) =>
                                                                          ((wrapFirst: number) =>
                                                                            ((initFirst: number) =>
                                                                              ((
                                                                                initFns: [
                                                                                  string,
                                                                                  number[],
                                                                                  number[],
                                                                                ][],
                                                                              ) =>
                                                                                ((
                                                                                  init: Result<
                                                                                    number[],
                                                                                    PErr[]
                                                                                  >[],
                                                                                ) =>
                                                                                  ((
                                                                                    extraFns: [
                                                                                      string,
                                                                                      number[],
                                                                                      number[],
                                                                                    ][],
                                                                                  ) =>
                                                                                    ((
                                                                                      startFn: number,
                                                                                    ) =>
                                                                                      ((
                                                                                        structTys: number[][],
                                                                                      ) =>
                                                                                        ((
                                                                                          structs: number,
                                                                                        ) =>
                                                                                          ((
                                                                                            recGroup: number[][],
                                                                                          ) =>
                                                                                            ((
                                                                                              _v,
                                                                                            ) =>
                                                                                              _v.length ===
                                                                                              0
                                                                                                ? (Ok(
                                                                                                    concat(
                                                                                                      concat(
                                                                                                        concat(
                                                                                                          concat(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                concat(
                                                                                                                  concat(
                                                                                                                    concat(
                                                                                                                      [
                                                                                                                        0,
                                                                                                                        97,
                                                                                                                        115,
                                                                                                                        109,
                                                                                                                        1,
                                                                                                                        0,
                                                                                                                        0,
                                                                                                                        0,
                                                                                                                      ],
                                                                                                                      section(
                                                                                                                        1,
                                                                                                                        vec(
                                                                                                                          concat(
                                                                                                                            concat(
                                                                                                                              concat(
                                                                                                                                concat(
                                                                                                                                  concat(
                                                                                                                                    recGroup,
                                                                                                                                    map(
                                                                                                                                      (
                                                                                                                                        im: WasmImport,
                                                                                                                                      ) =>
                                                                                                                                        im.ty,
                                                                                                                                      imported,
                                                                                                                                    ),
                                                                                                                                  ),
                                                                                                                                  map(
                                                                                                                                    (
                                                                                                                                      f: WasmFn,
                                                                                                                                    ) =>
                                                                                                                                      concat(
                                                                                                                                        concat(
                                                                                                                                          concat(
                                                                                                                                            [
                                                                                                                                              96,
                                                                                                                                            ],
                                                                                                                                            vec(
                                                                                                                                              map(
                                                                                                                                                valType,
                                                                                                                                                f
                                                                                                                                                  .sig
                                                                                                                                                  .params,
                                                                                                                                              ),
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                          [
                                                                                                                                            1,
                                                                                                                                          ],
                                                                                                                                        ),
                                                                                                                                        valType(
                                                                                                                                          f
                                                                                                                                            .sig
                                                                                                                                            .result,
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                    all,
                                                                                                                                  ),
                                                                                                                                ),
                                                                                                                                hasInit
                                                                                                                                  ? [
                                                                                                                                      [
                                                                                                                                        96,
                                                                                                                                        0,
                                                                                                                                        0,
                                                                                                                                      ],
                                                                                                                                    ]
                                                                                                                                  : ([] as number[][]),
                                                                                                                              ),
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  i: number,
                                                                                                                                ) =>
                                                                                                                                  concat(
                                                                                                                                    concat(
                                                                                                                                      concat(
                                                                                                                                        [
                                                                                                                                          96,
                                                                                                                                          2,
                                                                                                                                        ],
                                                                                                                                        valType(
                                                                                                                                          RRef(
                                                                                                                                            i,
                                                                                                                                          ),
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                      valType(
                                                                                                                                        RRef(
                                                                                                                                          i,
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                    ),
                                                                                                                                    [
                                                                                                                                      1,
                                                                                                                                      127,
                                                                                                                                    ],
                                                                                                                                  ),
                                                                                                                                eqIdxs,
                                                                                                                              ),
                                                                                                                            ),
                                                                                                                            map(
                                                                                                                              (
                                                                                                                                x: [
                                                                                                                                  string,
                                                                                                                                  number[],
                                                                                                                                  number[],
                                                                                                                                ],
                                                                                                                              ) =>
                                                                                                                                (([
                                                                                                                                  ,
                                                                                                                                  ty,
                                                                                                                                  ,
                                                                                                                                ]: [
                                                                                                                                  string,
                                                                                                                                  number[],
                                                                                                                                  number[],
                                                                                                                                ]) =>
                                                                                                                                  ty)(
                                                                                                                                  x,
                                                                                                                                ),
                                                                                                                              extraFns,
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                    k ===
                                                                                                                      0 &&
                                                                                                                      length(
                                                                                                                        externVals,
                                                                                                                      ) ===
                                                                                                                        0
                                                                                                                      ? ([] as number[])
                                                                                                                      : section(
                                                                                                                          2,
                                                                                                                          vec(
                                                                                                                            concat(
                                                                                                                              concat(
                                                                                                                                map(
                                                                                                                                  (
                                                                                                                                    im: [
                                                                                                                                      number,
                                                                                                                                      WasmImport,
                                                                                                                                    ],
                                                                                                                                  ) =>
                                                                                                                                    (([
                                                                                                                                      i,
                                                                                                                                      m,
                                                                                                                                    ]: [
                                                                                                                                      number,
                                                                                                                                      WasmImport,
                                                                                                                                    ]) =>
                                                                                                                                      concat(
                                                                                                                                        concat(
                                                                                                                                          concat(
                                                                                                                                            strName(
                                                                                                                                              m.module,
                                                                                                                                            ),
                                                                                                                                            strName(
                                                                                                                                              m.name,
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                          [
                                                                                                                                            0,
                                                                                                                                          ],
                                                                                                                                        ),
                                                                                                                                        uleb(
                                                                                                                                          structs +
                                                                                                                                            i,
                                                                                                                                        ),
                                                                                                                                      ))(
                                                                                                                                      im,
                                                                                                                                    ),
                                                                                                                                  indexed(
                                                                                                                                    imported,
                                                                                                                                  ),
                                                                                                                                ),
                                                                                                                                map(
                                                                                                                                  (
                                                                                                                                    v: string,
                                                                                                                                  ) =>
                                                                                                                                    concat(
                                                                                                                                      concat(
                                                                                                                                        nameBytes(
                                                                                                                                          "'",
                                                                                                                                        ),
                                                                                                                                        vec(
                                                                                                                                          map(
                                                                                                                                            (
                                                                                                                                              b: number,
                                                                                                                                            ) => [
                                                                                                                                              b,
                                                                                                                                            ],
                                                                                                                                            _Option_unwrapOr(
                                                                                                                                              [] as number[],
                                                                                                                                              utf8(
                                                                                                                                                v,
                                                                                                                                              ),
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                      [
                                                                                                                                        3,
                                                                                                                                        111,
                                                                                                                                        0,
                                                                                                                                      ],
                                                                                                                                    ),
                                                                                                                                  litNames,
                                                                                                                                ),
                                                                                                                              ),
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  nv: [
                                                                                                                                    string,
                                                                                                                                    WasmImport,
                                                                                                                                  ],
                                                                                                                                ) =>
                                                                                                                                  (([
                                                                                                                                    ,
                                                                                                                                    v,
                                                                                                                                  ]: [
                                                                                                                                    string,
                                                                                                                                    WasmImport,
                                                                                                                                  ]) =>
                                                                                                                                    concat(
                                                                                                                                      concat(
                                                                                                                                        concat(
                                                                                                                                          concat(
                                                                                                                                            strName(
                                                                                                                                              v.module,
                                                                                                                                            ),
                                                                                                                                            strName(
                                                                                                                                              v.name,
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                          [
                                                                                                                                            3,
                                                                                                                                          ],
                                                                                                                                        ),
                                                                                                                                        v.ty,
                                                                                                                                      ),
                                                                                                                                      [
                                                                                                                                        0,
                                                                                                                                      ],
                                                                                                                                    ))(
                                                                                                                                    nv,
                                                                                                                                  ),
                                                                                                                                externVals,
                                                                                                                              ),
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                  ),
                                                                                                                  section(
                                                                                                                    3,
                                                                                                                    vec(
                                                                                                                      concat(
                                                                                                                        concat(
                                                                                                                          concat(
                                                                                                                            concat(
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  f: WasmFn,
                                                                                                                                ) =>
                                                                                                                                  uleb(
                                                                                                                                    structs +
                                                                                                                                      f.index,
                                                                                                                                  ),
                                                                                                                                all,
                                                                                                                              ),
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  st: WasmStub,
                                                                                                                                ) =>
                                                                                                                                  uleb(
                                                                                                                                    st
                                                                                                                                      .arrow
                                                                                                                                      .code,
                                                                                                                                  ),
                                                                                                                                stubs,
                                                                                                                              ),
                                                                                                                            ),
                                                                                                                            hasInit
                                                                                                                              ? [
                                                                                                                                  uleb(
                                                                                                                                    structs +
                                                                                                                                      k +
                                                                                                                                      length(
                                                                                                                                        all,
                                                                                                                                      ),
                                                                                                                                  ),
                                                                                                                                ]
                                                                                                                              : ([] as number[][]),
                                                                                                                          ),
                                                                                                                          map(
                                                                                                                            (
                                                                                                                              ji: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ],
                                                                                                                            ) =>
                                                                                                                              (([
                                                                                                                                j,
                                                                                                                                ,
                                                                                                                              ]: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ]) =>
                                                                                                                                uleb(
                                                                                                                                  structs +
                                                                                                                                    k +
                                                                                                                                    length(
                                                                                                                                      all,
                                                                                                                                    ) +
                                                                                                                                    (hasInit
                                                                                                                                      ? 1
                                                                                                                                      : 0) +
                                                                                                                                    j,
                                                                                                                                ))(
                                                                                                                                ji,
                                                                                                                              ),
                                                                                                                            indexed(
                                                                                                                              eqIdxs,
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                        map(
                                                                                                                          (
                                                                                                                            jx: [
                                                                                                                              number,
                                                                                                                              [
                                                                                                                                string,
                                                                                                                                number[],
                                                                                                                                number[],
                                                                                                                              ],
                                                                                                                            ],
                                                                                                                          ) =>
                                                                                                                            (([
                                                                                                                              j,
                                                                                                                              ,
                                                                                                                            ]: [
                                                                                                                              number,
                                                                                                                              [
                                                                                                                                string,
                                                                                                                                number[],
                                                                                                                                number[],
                                                                                                                              ],
                                                                                                                            ]) =>
                                                                                                                              uleb(
                                                                                                                                structs +
                                                                                                                                  k +
                                                                                                                                  length(
                                                                                                                                    all,
                                                                                                                                  ) +
                                                                                                                                  (hasInit
                                                                                                                                    ? 1
                                                                                                                                    : 0) +
                                                                                                                                  length(
                                                                                                                                    eqIdxs,
                                                                                                                                  ) +
                                                                                                                                  j,
                                                                                                                              ))(
                                                                                                                              jx,
                                                                                                                            ),
                                                                                                                          indexed(
                                                                                                                            extraFns,
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                  ),
                                                                                                                ),
                                                                                                                length(
                                                                                                                  globals,
                                                                                                                ) ===
                                                                                                                  0
                                                                                                                  ? ([] as number[])
                                                                                                                  : section(
                                                                                                                      6,
                                                                                                                      vec(
                                                                                                                        map(
                                                                                                                          (
                                                                                                                            g: WasmGlobal,
                                                                                                                          ) =>
                                                                                                                            concat(
                                                                                                                              concat(
                                                                                                                                concat(
                                                                                                                                  globalType(
                                                                                                                                    g.rep,
                                                                                                                                  ),
                                                                                                                                  [
                                                                                                                                    1,
                                                                                                                                  ],
                                                                                                                                ),
                                                                                                                                globalInit(
                                                                                                                                  g.rep,
                                                                                                                                ),
                                                                                                                              ),
                                                                                                                              [
                                                                                                                                11,
                                                                                                                              ],
                                                                                                                            ),
                                                                                                                          globals,
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                              ),
                                                                                                              section(
                                                                                                                7,
                                                                                                                vec(
                                                                                                                  concat(
                                                                                                                    map(
                                                                                                                      (
                                                                                                                        f: WasmFn,
                                                                                                                      ) =>
                                                                                                                        concat(
                                                                                                                          concat(
                                                                                                                            nameBytes(
                                                                                                                              f.name,
                                                                                                                            ),
                                                                                                                            [
                                                                                                                              0,
                                                                                                                            ],
                                                                                                                          ),
                                                                                                                          uleb(
                                                                                                                            f.index,
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      filter(
                                                                                                                        (
                                                                                                                          f: WasmFn,
                                                                                                                        ) =>
                                                                                                                          f.exported &&
                                                                                                                          !_Set_has(
                                                                                                                            f.name,
                                                                                                                            convertible,
                                                                                                                          ),
                                                                                                                        all,
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                    map(
                                                                                                                      (
                                                                                                                        jf: [
                                                                                                                          number,
                                                                                                                          WasmFn,
                                                                                                                        ],
                                                                                                                      ) =>
                                                                                                                        (([
                                                                                                                          j,
                                                                                                                          f,
                                                                                                                        ]: [
                                                                                                                          number,
                                                                                                                          WasmFn,
                                                                                                                        ]) =>
                                                                                                                          concat(
                                                                                                                            concat(
                                                                                                                              nameBytes(
                                                                                                                                f.name,
                                                                                                                              ),
                                                                                                                              [
                                                                                                                                0,
                                                                                                                              ],
                                                                                                                            ),
                                                                                                                            uleb(
                                                                                                                              wrapFirst +
                                                                                                                                j,
                                                                                                                            ),
                                                                                                                          ))(
                                                                                                                          jf,
                                                                                                                        ),
                                                                                                                      indexed(
                                                                                                                        wrapped,
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                  ),
                                                                                                                ),
                                                                                                              ),
                                                                                                            ),
                                                                                                            hasInit
                                                                                                              ? section(
                                                                                                                  8,
                                                                                                                  uleb(
                                                                                                                    startFn,
                                                                                                                  ),
                                                                                                                )
                                                                                                              : ([] as number[]),
                                                                                                          ),
                                                                                                          length(
                                                                                                            stubs,
                                                                                                          ) +
                                                                                                            length(
                                                                                                              cbIdxs,
                                                                                                            ) ===
                                                                                                            0
                                                                                                            ? ([] as number[])
                                                                                                            : section(
                                                                                                                9,
                                                                                                                vec(
                                                                                                                  [
                                                                                                                    concat(
                                                                                                                      [
                                                                                                                        3,
                                                                                                                        0,
                                                                                                                      ],
                                                                                                                      vec(
                                                                                                                        concat(
                                                                                                                          map(
                                                                                                                            (
                                                                                                                              st: WasmStub,
                                                                                                                            ) =>
                                                                                                                              uleb(
                                                                                                                                st.index,
                                                                                                                              ),
                                                                                                                            stubs,
                                                                                                                          ),
                                                                                                                          map(
                                                                                                                            (
                                                                                                                              ji: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ],
                                                                                                                            ) =>
                                                                                                                              (([
                                                                                                                                j,
                                                                                                                                ,
                                                                                                                              ]: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ]) =>
                                                                                                                                uleb(
                                                                                                                                  cbFirst +
                                                                                                                                    j,
                                                                                                                                ))(
                                                                                                                                ji,
                                                                                                                              ),
                                                                                                                            indexed(
                                                                                                                              cbIdxs,
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                  ],
                                                                                                                ),
                                                                                                              ),
                                                                                                        ),
                                                                                                        section(
                                                                                                          10,
                                                                                                          vec(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                concat(
                                                                                                                  concat(
                                                                                                                    _Array_flatMap(
                                                                                                                      (
                                                                                                                        b: Result<
                                                                                                                          number[],
                                                                                                                          PErr[]
                                                                                                                        >,
                                                                                                                      ) =>
                                                                                                                        _Result_match(
                                                                                                                          b,
                                                                                                                          () =>
                                                                                                                            [] as number[][],
                                                                                                                          (
                                                                                                                            x,
                                                                                                                          ) => [
                                                                                                                            x,
                                                                                                                          ],
                                                                                                                        ),
                                                                                                                      bodies,
                                                                                                                    ),
                                                                                                                    stubBodies,
                                                                                                                  ),
                                                                                                                  _Array_flatMap(
                                                                                                                    (
                                                                                                                      b: Result<
                                                                                                                        number[],
                                                                                                                        PErr[]
                                                                                                                      >,
                                                                                                                    ) =>
                                                                                                                      _Result_match(
                                                                                                                        b,
                                                                                                                        () =>
                                                                                                                          [] as number[][],
                                                                                                                        (
                                                                                                                          x,
                                                                                                                        ) => [
                                                                                                                          x,
                                                                                                                        ],
                                                                                                                      ),
                                                                                                                    init,
                                                                                                                  ),
                                                                                                                ),
                                                                                                                eqBodies,
                                                                                                              ),
                                                                                                              map(
                                                                                                                (
                                                                                                                  x: [
                                                                                                                    string,
                                                                                                                    number[],
                                                                                                                    number[],
                                                                                                                  ],
                                                                                                                ) =>
                                                                                                                  (([
                                                                                                                    ,
                                                                                                                    ,
                                                                                                                    body,
                                                                                                                  ]: [
                                                                                                                    string,
                                                                                                                    number[],
                                                                                                                    number[],
                                                                                                                  ]) =>
                                                                                                                    body)(
                                                                                                                    x,
                                                                                                                  ),
                                                                                                                extraFns,
                                                                                                              ),
                                                                                                            ),
                                                                                                          ),
                                                                                                        ),
                                                                                                      ),
                                                                                                      nameSection(
                                                                                                        concat(
                                                                                                          concat(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                map(
                                                                                                                  (
                                                                                                                    f: WasmFn,
                                                                                                                  ) =>
                                                                                                                    _tuple(
                                                                                                                      f.index,
                                                                                                                      f.name,
                                                                                                                    ),
                                                                                                                  all,
                                                                                                                ),
                                                                                                                map(
                                                                                                                  (
                                                                                                                    st: WasmStub,
                                                                                                                  ) =>
                                                                                                                    _tuple(
                                                                                                                      st.index,
                                                                                                                      st.name,
                                                                                                                    ),
                                                                                                                  stubs,
                                                                                                                ),
                                                                                                              ),
                                                                                                              hasInit
                                                                                                                ? [
                                                                                                                    _tuple(
                                                                                                                      startFn,
                                                                                                                      "__wasm_init",
                                                                                                                    ),
                                                                                                                  ]
                                                                                                                : ([] as [
                                                                                                                    number,
                                                                                                                    string,
                                                                                                                  ][]),
                                                                                                            ),
                                                                                                            map(
                                                                                                              (
                                                                                                                ji: [
                                                                                                                  number,
                                                                                                                  number,
                                                                                                                ],
                                                                                                              ) =>
                                                                                                                (([
                                                                                                                  j,
                                                                                                                  i,
                                                                                                                ]: [
                                                                                                                  number,
                                                                                                                  number,
                                                                                                                ]) =>
                                                                                                                  _tuple(
                                                                                                                    eqFirst +
                                                                                                                      j,
                                                                                                                    `__eq@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                                                                  ))(
                                                                                                                  ji,
                                                                                                                ),
                                                                                                              indexed(
                                                                                                                eqIdxs,
                                                                                                              ),
                                                                                                            ),
                                                                                                          ),
                                                                                                          map(
                                                                                                            (
                                                                                                              jx: [
                                                                                                                number,
                                                                                                                [
                                                                                                                  string,
                                                                                                                  number[],
                                                                                                                  number[],
                                                                                                                ],
                                                                                                              ],
                                                                                                            ) =>
                                                                                                              (([
                                                                                                                j,
                                                                                                                x,
                                                                                                              ]: [
                                                                                                                number,
                                                                                                                [
                                                                                                                  string,
                                                                                                                  number[],
                                                                                                                  number[],
                                                                                                                ],
                                                                                                              ]) =>
                                                                                                                (([
                                                                                                                  name,
                                                                                                                  ,
                                                                                                                  ,
                                                                                                                ]: [
                                                                                                                  string,
                                                                                                                  number[],
                                                                                                                  number[],
                                                                                                                ]) =>
                                                                                                                  _tuple(
                                                                                                                    cmpFirst +
                                                                                                                      j,
                                                                                                                    name,
                                                                                                                  ))(
                                                                                                                  x,
                                                                                                                ))(
                                                                                                                jx,
                                                                                                              ),
                                                                                                            indexed(
                                                                                                              extraFns,
                                                                                                            ),
                                                                                                          ),
                                                                                                        ),
                                                                                                      ),
                                                                                                    ),
                                                                                                  ) as Result<
                                                                                                    number[],
                                                                                                    PErr[]
                                                                                                  >)
                                                                                                : ((
                                                                                                    errs,
                                                                                                  ) =>
                                                                                                    Err(
                                                                                                      errs,
                                                                                                    ) as Result<
                                                                                                      number[],
                                                                                                      PErr[]
                                                                                                    >)(
                                                                                                    _v,
                                                                                                  ))(
                                                                                              concat(
                                                                                                concat(
                                                                                                  concat(
                                                                                                    concat(
                                                                                                      concat(
                                                                                                        concat(
                                                                                                          concat(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                concat(
                                                                                                                  mono.errs,
                                                                                                                  tys.errs,
                                                                                                                ),
                                                                                                                litErrs,
                                                                                                              ),
                                                                                                              taskRefErrs,
                                                                                                            ),
                                                                                                            externErrs,
                                                                                                          ),
                                                                                                          user.errs,
                                                                                                        ),
                                                                                                        helpers.errs,
                                                                                                      ),
                                                                                                      made.errs,
                                                                                                    ),
                                                                                                    _Array_flatMap(
                                                                                                      errsOf,
                                                                                                      bodies,
                                                                                                    ),
                                                                                                  ),
                                                                                                  earlyReads(
                                                                                                    user.fns,
                                                                                                    globals,
                                                                                                    topOrder(
                                                                                                      stmts,
                                                                                                    ),
                                                                                                  ),
                                                                                                ),
                                                                                                _Array_flatMap(
                                                                                                  errsOf,
                                                                                                  init,
                                                                                                ),
                                                                                              ),
                                                                                            ))(
                                                                                            structs ===
                                                                                              0
                                                                                              ? ([] as number[][])
                                                                                              : [
                                                                                                  concat(
                                                                                                    [
                                                                                                      78,
                                                                                                    ],
                                                                                                    vec(
                                                                                                      structTys,
                                                                                                    ),
                                                                                                  ),
                                                                                                ],
                                                                                          ))(
                                                                                          length(
                                                                                            structTys,
                                                                                          ),
                                                                                        ))(
                                                                                        concat(
                                                                                          tys.types,
                                                                                          map(
                                                                                            envType,
                                                                                            stubs,
                                                                                          ),
                                                                                        ),
                                                                                      ))(
                                                                                      k +
                                                                                        length(
                                                                                          all,
                                                                                        ) +
                                                                                        length(
                                                                                          stubs,
                                                                                        ),
                                                                                    ))(
                                                                                    concat(
                                                                                      extraFns0,
                                                                                      initFns,
                                                                                    ),
                                                                                  ))(
                                                                                  hasInit
                                                                                    ? [
                                                                                        _Result_map(
                                                                                          (
                                                                                            ps: WasmGen[],
                                                                                          ) => {
                                                                                            const first: WasmGen =
                                                                                              _Option_unwrapOr(
                                                                                                {
                                                                                                  code: [] as number[],
                                                                                                  rep: RNever as WasmRep,
                                                                                                  extra:
                                                                                                    [] as WasmRep[],
                                                                                                },
                                                                                                _Array_head(
                                                                                                  ps,
                                                                                                ),
                                                                                              );
                                                                                            return entry(
                                                                                              first.extra,
                                                                                              concat(
                                                                                                first.code,
                                                                                                flat(
                                                                                                  map(
                                                                                                    (
                                                                                                      jp: [
                                                                                                        number,
                                                                                                        WasmGen,
                                                                                                      ],
                                                                                                    ) =>
                                                                                                      (([
                                                                                                        j,
                                                                                                        ,
                                                                                                      ]: [
                                                                                                        number,
                                                                                                        WasmGen,
                                                                                                      ]) =>
                                                                                                        concat(
                                                                                                          [
                                                                                                            16,
                                                                                                          ],
                                                                                                          uleb(
                                                                                                            initFirst +
                                                                                                              j,
                                                                                                          ),
                                                                                                        ))(
                                                                                                        jp,
                                                                                                      ),
                                                                                                    indexed(
                                                                                                      laterInits,
                                                                                                    ),
                                                                                                  ),
                                                                                                ),
                                                                                              ),
                                                                                            );
                                                                                          },
                                                                                          initRes,
                                                                                        ),
                                                                                      ]
                                                                                    : ([] as Result<
                                                                                        number[],
                                                                                        PErr[]
                                                                                      >[]),
                                                                                ))(
                                                                                map(
                                                                                  (
                                                                                    jp: [
                                                                                      number,
                                                                                      WasmGen,
                                                                                    ],
                                                                                  ) =>
                                                                                    (([j, p]: [
                                                                                      number,
                                                                                      WasmGen,
                                                                                    ]) =>
                                                                                      _tuple(
                                                                                        `__wasm_init${show(j + 1)}`,
                                                                                        [96, 0, 0],
                                                                                        entry(
                                                                                          p.extra,
                                                                                          p.code,
                                                                                        ),
                                                                                      ))(jp),
                                                                                  indexed(
                                                                                    laterInits,
                                                                                  ),
                                                                                ),
                                                                              ))(
                                                                              cbFirst +
                                                                                length(cbIdxs),
                                                                            ))(
                                                                            cvFirst +
                                                                              2 * length(bndIdxs),
                                                                          ))(
                                                                          concat(
                                                                            concat(
                                                                              concat(
                                                                                concat(
                                                                                  cmpFns,
                                                                                  map(
                                                                                    (i: number) =>
                                                                                      _tuple(
                                                                                        `__show@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                                        concat(
                                                                                          concat(
                                                                                            [96, 1],
                                                                                            valType(
                                                                                              RRef(
                                                                                                i,
                                                                                              ),
                                                                                            ),
                                                                                          ),
                                                                                          [1, 111],
                                                                                        ),
                                                                                        showBody(
                                                                                          eqShape(
                                                                                            tys,
                                                                                            i,
                                                                                          ),
                                                                                          bnd,
                                                                                          shows,
                                                                                          roots,
                                                                                        ),
                                                                                      ),
                                                                                    showIdxs,
                                                                                  ),
                                                                                ),
                                                                                _Array_flatMap(
                                                                                  (i: number) => {
                                                                                    const key: string =
                                                                                      _Option_unwrapOr(
                                                                                        "",
                                                                                        _Map_get(
                                                                                          i,
                                                                                          tys.names,
                                                                                        ),
                                                                                      );
                                                                                    const shape: WasmEqShape =
                                                                                      eqShape(
                                                                                        tys,
                                                                                        i,
                                                                                      );
                                                                                    return [
                                                                                      _tuple(
                                                                                        `__toJs@${key}`,
                                                                                        concat(
                                                                                          concat(
                                                                                            [96, 1],
                                                                                            valType(
                                                                                              RRef(
                                                                                                i,
                                                                                              ),
                                                                                            ),
                                                                                          ),
                                                                                          [1, 111],
                                                                                        ),
                                                                                        toJsBody(
                                                                                          shape,
                                                                                          bnd,
                                                                                        ),
                                                                                      ),
                                                                                      _tuple(
                                                                                        `__fromJs@${key}`,
                                                                                        concat(
                                                                                          [
                                                                                            96, 1,
                                                                                            111, 1,
                                                                                          ],
                                                                                          valType(
                                                                                            RRef(i),
                                                                                          ),
                                                                                        ),
                                                                                        fromJsBody(
                                                                                          shape,
                                                                                          bnd,
                                                                                        ),
                                                                                      ),
                                                                                    ];
                                                                                  },
                                                                                  bndIdxs,
                                                                                ),
                                                                              ),
                                                                              map(
                                                                                (f: WasmFn) =>
                                                                                  _tuple(
                                                                                    `${f.name}@export`,
                                                                                    concat(
                                                                                      concat(
                                                                                        [96],
                                                                                        vec(
                                                                                          map(
                                                                                            (
                                                                                              r: WasmRep,
                                                                                            ) =>
                                                                                              valType(
                                                                                                outerRep(
                                                                                                  r,
                                                                                                ),
                                                                                              ),
                                                                                            f.sig
                                                                                              .params,
                                                                                          ),
                                                                                        ),
                                                                                      ),
                                                                                      f.sig.result
                                                                                        ._tag ===
                                                                                        "RUnit"
                                                                                        ? [0]
                                                                                        : concat(
                                                                                            [1],
                                                                                            valType(
                                                                                              outerRep(
                                                                                                f
                                                                                                  .sig
                                                                                                  .result,
                                                                                              ),
                                                                                            ),
                                                                                          ),
                                                                                    ),
                                                                                    wrapBody(
                                                                                      f,
                                                                                      bnd,
                                                                                    ),
                                                                                  ),
                                                                                wrapped,
                                                                              ),
                                                                            ),
                                                                            _Array_flatMap(
                                                                              (i: number) =>
                                                                                _Option_match(
                                                                                  _Map_get(
                                                                                    i,
                                                                                    tys.arrows,
                                                                                  ),
                                                                                  () =>
                                                                                    [] as [
                                                                                      string,
                                                                                      number[],
                                                                                      number[],
                                                                                    ][],
                                                                                  (a) => [
                                                                                    _tuple(
                                                                                      `__callback@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                                      [
                                                                                        96, 2, 111,
                                                                                        111, 1, 111,
                                                                                      ],
                                                                                      callbackBody(
                                                                                        a,
                                                                                        bnd,
                                                                                      ),
                                                                                    ),
                                                                                  ],
                                                                                ),
                                                                              cbIdxs,
                                                                            ),
                                                                          ),
                                                                        ))(
                                                                        filter(
                                                                          (f: WasmFn) =>
                                                                            f.exported &&
                                                                            _Set_has(
                                                                              f.name,
                                                                              convertible,
                                                                            ),
                                                                          user.fns,
                                                                        ),
                                                                      ))(
                                                                      map(
                                                                        (i: number) =>
                                                                          _tuple(
                                                                            `__cmp@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                            concat(
                                                                              concat(
                                                                                concat(
                                                                                  [96, 2],
                                                                                  valType(RRef(i)),
                                                                                ),
                                                                                valType(RRef(i)),
                                                                              ),
                                                                              [1, 127],
                                                                            ),
                                                                            cmpBody(
                                                                              eqShape(tys, i),
                                                                              cmps,
                                                                              strCmp,
                                                                              roots,
                                                                            ),
                                                                          ),
                                                                        cmpIdxs,
                                                                      ),
                                                                    ))(
                                                                    anyImport(
                                                                      "compareAny",
                                                                      "compare",
                                                                    ),
                                                                  ))(
                                                                  map(
                                                                    (i: number) =>
                                                                      eqBody(
                                                                        eqShape(tys, i),
                                                                        eqs,
                                                                        equals,
                                                                        roots,
                                                                      ),
                                                                    eqIdxs,
                                                                  ),
                                                                ))(collRoots(user.fns)))(
                                                              anyImport("eqAny", "equals"),
                                                            ))(
                                                            _curry(2, (any: string, str: string) =>
                                                              _Option_match(
                                                                _Map_get(any, shared.imports),
                                                                () =>
                                                                  _Option_unwrapOr(
                                                                    0,
                                                                    _Map_get(str, shared.imports),
                                                                  ),
                                                                (i) => i,
                                                              ),
                                                            ),
                                                          ))(
                                                          _Result_match(
                                                            initRes,
                                                            () => [] as WasmGen[],
                                                            (ps) => _Array_drop(1, ps),
                                                          ),
                                                        ))(
                                                        hasInit
                                                          ? initParts(shared, globals)
                                                          : (Ok([] as WasmGen[]) as Result<
                                                              WasmGen[],
                                                              PErr[]
                                                            >),
                                                      ))(
                                                      map(
                                                        (is: [number, WasmStub]) =>
                                                          (([i, st]: [number, WasmStub]) =>
                                                            stubBody(
                                                              st,
                                                              _Option_flatMap(
                                                                (n: WasmStub) =>
                                                                  n.f.name === st.f.name
                                                                    ? (Some(n) as Option<WasmStub>)
                                                                    : (None as Option<WasmStub>),
                                                                _Array_get(i + 1, stubs),
                                                              ),
                                                            ))(is),
                                                        indexed(stubs),
                                                      ),
                                                    ))(
                                                    tys.capped
                                                      ? ([] as Result<number[], PErr[]>[])
                                                      : concat(
                                                          map(
                                                            (f: WasmFn) => fnBody(shared, f),
                                                            user.fns,
                                                          ),
                                                          map(
                                                            (f: WasmFn) =>
                                                              fnBody(
                                                                {
                                                                  ...shared,
                                                                  fns: shared.rt,
                                                                  externs: new Map<
                                                                    string,
                                                                    WasmExtern
                                                                  >(),
                                                                  ctors: new Map<
                                                                    string,
                                                                    WasmCtor
                                                                  >(),
                                                                  recs: new Map<string, WasmRec>(),
                                                                  names: new Map<number, string>(),
                                                                  bases: new Map<string, number>(),
                                                                  arrows: new Map<
                                                                    number,
                                                                    WasmArrow
                                                                  >(),
                                                                  arrs: new Map<number, WasmArr>(),
                                                                  paps: new Map<string, WasmPap>(),
                                                                  globals: new Map<
                                                                    string,
                                                                    WasmGlobal
                                                                  >(),
                                                                  eqs: new Map<number, number>(),
                                                                  cmps: new Map<number, number>(),
                                                                  shows: new Map<number, number>(),
                                                                  tojs: new Map<number, number>(),
                                                                  froms: new Map<number, number>(),
                                                                  cbs: new Map<number, number>(),
                                                                  failed: new Set<string>(),
                                                                },
                                                                f,
                                                              ),
                                                            helpers.fns,
                                                          ),
                                                        ),
                                                  ))({
                                                  fns: tableOf(user.fns),
                                                  rt: tableOf(helpers.fns),
                                                  ctors: tys.ctors,
                                                  byBase: tys.byBase,
                                                  recs: tys.recs,
                                                  names: tys.names,
                                                  bases: tys.bases,
                                                  arrows: tys.arrows,
                                                  arrs: tys.arrs,
                                                  paps: paps,
                                                  failed: _Set_fromArray(
                                                    concat(
                                                      concat(user.failed, mono.generic),
                                                      externFailed,
                                                    ),
                                                  ),
                                                  strs: bnd.strs,
                                                  imports: bnd.imports,
                                                  externs: _Map_fromEntries(
                                                    map(
                                                      (x: {
                                                        name: string;
                                                        result: WasmXPos;
                                                        params: WasmXPos[];
                                                        op: number[];
                                                        sig: WasmSig;
                                                        imp: Option<WasmImport>;
                                                        val: Option<WasmImport>;
                                                      }) => {
                                                        const at: Option<number> = _Option_map(
                                                          (ji: [number, [string, WasmImport]]) =>
                                                            (([j, ,]: [
                                                              number,
                                                              [string, WasmImport],
                                                            ]) => length(strImported) + j)(ji),
                                                          _Array_find(
                                                            (ji: [number, [string, WasmImport]]) =>
                                                              (([, ni]: [
                                                                number,
                                                                [string, WasmImport],
                                                              ]) =>
                                                                (([n, ,]: [string, WasmImport]) =>
                                                                  n === x.name)(ni))(ji),
                                                            indexed(externImps),
                                                          ),
                                                        );
                                                        const glob: Option<number> = _Option_map(
                                                          (ji: [number, [string, WasmImport]]) =>
                                                            (([j, ,]: [
                                                              number,
                                                              [string, WasmImport],
                                                            ]) => length(litNames) + j)(ji),
                                                          _Array_find(
                                                            (ji: [number, [string, WasmImport]]) =>
                                                              (([, nv]: [
                                                                number,
                                                                [string, WasmImport],
                                                              ]) =>
                                                                (([n, ,]: [string, WasmImport]) =>
                                                                  n === x.name)(nv))(ji),
                                                            indexed(externVals),
                                                          ),
                                                        );
                                                        return _tuple(x.name, {
                                                          call: ((_v) =>
                                                            _v[0]._tag === "Some"
                                                              ? (([{ value: i }]) =>
                                                                  concat([16], uleb(i)))(
                                                                  _v as [
                                                                    Extract<
                                                                      [
                                                                        Option<number>,
                                                                        Option<number>,
                                                                      ][0],
                                                                      { _tag: "Some" }
                                                                    >,
                                                                    [
                                                                      Option<number>,
                                                                      Option<number>,
                                                                    ][1],
                                                                  ],
                                                                )
                                                              : _v[1]._tag === "Some"
                                                                ? (([, { value: g }]) =>
                                                                    concat([35], uleb(g)))(
                                                                    _v as [
                                                                      [
                                                                        Option<number>,
                                                                        Option<number>,
                                                                      ][0],
                                                                      Extract<
                                                                        [
                                                                          Option<number>,
                                                                          Option<number>,
                                                                        ][1],
                                                                        { _tag: "Some" }
                                                                      >,
                                                                    ],
                                                                  )
                                                                : x.op)(_tuple(at, glob)),
                                                          params: x.params,
                                                          result: x.result,
                                                          args: map(
                                                            (p: WasmXPos) =>
                                                              ((_v) =>
                                                                _v._tag === "XRep" &&
                                                                (({ rep: r }) =>
                                                                  _Option_isSome(at) &&
                                                                  !eq(jsParam(r), r))(_v)
                                                                  ? (({ rep: r }) =>
                                                                      toJsVal(
                                                                        bnd,
                                                                        r,
                                                                        [] as number[],
                                                                      ))(_v)
                                                                  : ([] as number[]))(p),
                                                            x.params,
                                                          ),
                                                          back: ((_v) =>
                                                            _v._tag === "XRep" &&
                                                            _v.rep._tag === "RI32" &&
                                                            _Option_isSome(glob)
                                                              ? hostCall(bnd, "unboxBool")
                                                              : _v._tag === "XRep" &&
                                                                  (({ rep: r }) =>
                                                                    (_Option_isSome(at) ||
                                                                      _Option_isSome(glob)) &&
                                                                    isRef(r))(_v)
                                                                ? (({ rep: r }) =>
                                                                    fromJsVal(
                                                                      bnd,
                                                                      r,
                                                                      [] as number[],
                                                                    ))(_v)
                                                                : ([] as number[]))(x.result),
                                                        });
                                                      },
                                                      externOk,
                                                    ),
                                                  ),
                                                  globals: _Map_fromEntries(
                                                    map(
                                                      (g: WasmGlobal) => _tuple(g.name, g),
                                                      globals,
                                                    ),
                                                  ),
                                                  eqs: eqs,
                                                  cmps: cmps,
                                                  shows: shows,
                                                  tojs: _Map_fromEntries(
                                                    map(
                                                      (i: number) =>
                                                        _tuple(
                                                          i,
                                                          _Option_unwrapOr(
                                                            0,
                                                            _Map_get(i, bnd.toJs),
                                                          ),
                                                        ),
                                                      concat(concat(taskIdxs, unionIdxs), anyReach),
                                                    ),
                                                  ),
                                                  froms: _Map_fromEntries(
                                                    map(
                                                      (i: number) =>
                                                        _tuple(
                                                          i,
                                                          _Option_unwrapOr(
                                                            0,
                                                            _Map_get(i, bnd.fromJs),
                                                          ),
                                                        ),
                                                      taskIdxs,
                                                    ),
                                                  ),
                                                  cbs: cbs,
                                                }))({
                                                imports: _Map_fromEntries(
                                                  map(
                                                    (im: [number, WasmImport]) =>
                                                      (([i, m]: [number, WasmImport]) =>
                                                        _tuple(m.name, i))(im),
                                                    indexed(strImported),
                                                  ),
                                                ),
                                                strs: _Map_fromEntries(
                                                  map(
                                                    (iv: [number, string]) =>
                                                      (([i, v]: [number, string]) => _tuple(v, i))(
                                                        iv,
                                                      ),
                                                    indexed(litNames),
                                                  ),
                                                ),
                                                toJs: _Map_fromEntries(
                                                  map(
                                                    (ji: [number, number]) =>
                                                      (([j, i]: [number, number]) =>
                                                        _tuple(i, cvFirst + 2 * j))(ji),
                                                    indexed(bndIdxs),
                                                  ),
                                                ),
                                                fromJs: _Map_fromEntries(
                                                  map(
                                                    (ji: [number, number]) =>
                                                      (([j, i]: [number, number]) =>
                                                        _tuple(i, cvFirst + 2 * j + 1))(ji),
                                                    indexed(bndIdxs),
                                                  ),
                                                ),
                                              }))(
                                              _Map_fromEntries(
                                                map(
                                                  (ji: [number, number]) =>
                                                    (([j, i]: [number, number]) =>
                                                      _tuple(i, cbFirst + j))(ji),
                                                  indexed(cbIdxs),
                                                ),
                                              ),
                                            ))(
                                            cvFirst +
                                              2 * length(bndIdxs) +
                                              length(
                                                filter(
                                                  (f: WasmFn) =>
                                                    f.exported && _Set_has(f.name, convertible),
                                                  user.fns,
                                                ),
                                              ),
                                          ))(showFirst + length(showIdxs)))(
                                        _Map_fromEntries(
                                          map(
                                            (ji: [number, number]) =>
                                              (([j, i]: [number, number]) =>
                                                _tuple(i, showFirst + j))(ji),
                                            indexed(showIdxs),
                                          ),
                                        ),
                                      ))(cmpFirst + length(cmpIdxs)))(
                                    _Map_fromEntries(
                                      map(
                                        (st: WasmStub) => {
                                          const own: WasmStub[] = _Array_flatMap(
                                            (k: number) =>
                                              _Option_mapOr(
                                                [] as WasmStub[],
                                                (x: WasmStub) => [x],
                                                _Array_get(st.index - stubFirst + k, stubs),
                                              ),
                                            upTo(length(st.f.sig.params)),
                                          );
                                          return _tuple(st.f.name, {
                                            first: st.index,
                                            envs: map((x: WasmStub) => x.env, own),
                                            clos: map((x: WasmStub) => x.arrow.clo, own),
                                          });
                                        },
                                        filter((st: WasmStub) => st.k === 0, stubs),
                                      ),
                                    ),
                                  ))(
                                  _Map_fromEntries(
                                    map(
                                      (ji: [number, number]) =>
                                        (([j, i]: [number, number]) => _tuple(i, cmpFirst + j))(ji),
                                      indexed(cmpIdxs),
                                    ),
                                  ),
                                ))(eqFirst + length(eqIdxs)))(
                              distinct(
                                _Array_flatMap(
                                  (root: number) => {
                                    const reach: number[] = eqReach(tys, root);
                                    return _Option_isSome(
                                      _Array_find((i: number) => !cmpLocal(tys, i, usesStr), reach),
                                    )
                                      ? ([] as number[])
                                      : reach;
                                  },
                                  distinct(
                                    concat(
                                      concat(
                                        _Array_flatMap(
                                          (f: WasmFn) => cmpRoots(f.body, f.tys, tys.bases),
                                          user.fns,
                                        ),
                                        _Array_flatMap(
                                          (g: WasmGlobal) => cmpRoots(g.body, g.tys, tys.bases),
                                          globals,
                                        ),
                                      ),
                                      _Array_flatMap(
                                        (f: WasmFn) =>
                                          _Option_mapOr(
                                            [] as number[],
                                            (sc: Scheme) => tyRoots(sc.ty, tys.bases),
                                            _Map_get(f.name, progEnv),
                                          ),
                                        filter((f: WasmFn) => calls("__wasm_lt", f.body), user.fns),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ))(
                            _Map_fromEntries(
                              map(
                                (ji: [number, number]) =>
                                  (([j, i]: [number, number]) => _tuple(i, eqFirst + j))(ji),
                                indexed(eqIdxs),
                              ),
                            ),
                          ))(k + length(all) + length(stubs) + (hasInit ? 1 : 0)))(
                        distinct(
                          _Array_flatMap(
                            (root: number) => {
                              const reach: number[] = eqReach(tys, root);
                              return _Option_isSome(
                                _Array_find(
                                  (i: number) => !eqLocal(eqShape(tys, i), usesStr),
                                  reach,
                                ),
                              )
                                ? ([] as number[])
                                : reach;
                            },
                            distinct(
                              concat(
                                concat(
                                  _Array_flatMap(
                                    (f: WasmFn) => eqRoots(f.body, f.tys, tys.bases),
                                    user.fns,
                                  ),
                                  _Array_flatMap(
                                    (g: WasmGlobal) => eqRoots(g.body, g.tys, tys.bases),
                                    globals,
                                  ),
                                ),
                                _Array_flatMap(
                                  (f: WasmFn) =>
                                    _Option_mapOr(
                                      [] as number[],
                                      (sc: Scheme) => tyRoots(sc.ty, tys.bases),
                                      _Map_get(f.name, progEnv),
                                    ),
                                  filter(
                                    (f: WasmFn) =>
                                      calls("__wasm_eq", f.body) || calls("__wasm_keyEq", f.body),
                                    user.fns,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ))(!tys.capped && length(globals) > 0))(made.stubs))(
                  stubsOf(
                    user.fns,
                    concat(
                      _Array_flatMap((f: WasmFn) => uses(f.body), user.fns),
                      _Array_flatMap((g: WasmGlobal) => uses(g.body), globals),
                    ),
                    progEnv,
                    tys,
                    length(tys.types),
                    stubFirst,
                  ),
                ))(k + length(all)))(
              map(
                (ig: [number, WasmGlobal]) =>
                  (([i, g]: [number, WasmGlobal]) => ({
                    ...g,
                    index: length(litNames) + length(externVals) + i,
                  }))(ig),
                indexed(user.globals),
              ),
            ))(concat(user.fns, helpers.fns)))(
          collectFns(
            map((st: Stmt) => ({ stmt: st, tys: new Map<string, Ty>() }), rtStmts),
            rtEnv,
            _curry(2, (ty: Ty, arity: number) => sigOf$(ty, arity, new Map<string, number>())),
            new Map<string, number>(),
            k + length(user.fns),
            false,
            new Set<string>(),
          ),
        ))(
        collectFns(
          progItems,
          progEnv,
          _curry(2, (ty: Ty, arity: number) => sigIn(ty, arity, tys)),
          tys.bases,
          k,
          true,
          convertible,
        ),
      ))(length(imported)))(
    concat(
      strImported,
      map((ni: [string, WasmImport]) => (([, i]: [string, WasmImport]) => i)(ni), externImps),
    ),
  );
};
export const emitWasm: _Curry<
  [
    stmts: Stmt[],
    env0: Map<string, Scheme>,
    typedIn: TypeAt[],
    rtStmts: Stmt[],
    rtEnv: Map<string, Scheme>,
    lib0: MonoLib,
  ],
  Result<number[], PErr[]>
> = _curry(6, emitWasm$);
