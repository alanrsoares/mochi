import type { SpanAt, Ty } from "../infer/types";
import type { HookErr } from "../extensions/plugin";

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
/**
 * A closed record's struct type: its index, and its fields in sorted label
 * order with their value types.
 * `ord` marks a type with a last field that holds the build order of its
 * labels, which `show` prints (ADR 0239).
 */
export type WasmRec = {
  idx: number;
  labels: string[];
  fields: WasmRep[];
  opts: string[];
  ord: boolean;
};
/**
 * An array type `[T]` (ADR 0169): `(array (mut T))`, a ref element stored
 * nullable so `array.new_default` makes any array.
 */
export type WasmArr = { idx: number; elem: WasmRep };
/**
 * The type of a function definition: its own entry in the type section, or
 * the index of one that `layout.mochi` made.
 */
export type WasmFnTy = { _tag: "OwnTy"; ty: number[] } | { _tag: "TyIndex"; index: number };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Some,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_mapIndexed,
  _Array_range,
  _List_concat,
  _Map_fromEntries,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Str_chars,
  _Str_codeAt,
  _Str_length,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _own,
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
  _pRead,
  _pSame,
  _pTrieOf,
  _setAdd,
  _tuple,
  abs,
  concat,
  floor,
  length,
  map,
  mod,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
export const RF64: WasmRep = { _tag: "RF64" };
export const RI32: WasmRep = { _tag: "RI32" };
export const RUnit: WasmRep = { _tag: "RUnit" };
export const RStr: WasmRep = { _tag: "RStr" };
export const RRef = (base: number): WasmRep => ({ _tag: "RRef", base });
export const RNever: WasmRep = { _tag: "RNever" };

const unsupportedAt$ = (what: string, sp: SpanAt): HookErr[] => [
  { message: `wasm: unsupported ${what}`, start: sp.start, end: sp.end },
];
export const unsupportedAt: _Curry<[what: string, sp: SpanAt], HookErr[]> = _curry(
  2,
  unsupportedAt$,
);
export const unsupported: <A>(what: string, sp: SpanAt) => Result<A, HookErr[]> = _curry(
  2,
  <A>(what: string, sp: SpanAt) => Err(unsupportedAt$(what, sp)) as Result<A, HookErr[]>,
);
/**
 * Signed LEB128 of a non-negative integer, for `i32.const` and heap types.
 */
export const sleb: (n: number) => number[] = (n: number) => {
  let rest: number = n;
  const acc: number[] = [] as number[];
  while (true) {
    if (rest < 64) {
      return concat(acc, [rest]);
    } else {
      const $recur0: number = floor(rest / 128);
      acc.push(mod(rest, 128) + 128);
      rest = $recur0;
      continue;
    }
  }
};
export const valType: (r: WasmRep) => number[] = (r: WasmRep) => {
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
export const orF64: (r: WasmRep) => WasmRep = (r: WasmRep) =>
  r._tag === "RNever" ? (RF64 as WasmRep) : r;
export const isRef: (r: WasmRep) => boolean = (r: WasmRep) => {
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
export const join: _Curry<[a: WasmRep, b: WasmRep], WasmRep> = _curry(2, join$);
const block$ = (op: number, rep: WasmRep, body: number[]): number[] =>
  rep._tag === "RNever"
    ? concat(concat([op, 64], body), [11, 0])
    : concat(concat(concat([op], valType(rep)), body), [11]);
export const block: _Curry<[op: number, rep: WasmRep, body: number[]], number[]> = _curry(
  3,
  block$,
);
/**
 * Unsigned LEB128, for sizes, counts and indices.
 */
export const uleb: (n: number) => number[] = (n: number) => {
  let rest: number = n;
  const acc: number[] = [] as number[];
  while (true) {
    if (rest < 128) {
      return concat(acc, [rest]);
    } else {
      const $recur0: number = floor(rest / 128);
      acc.push(mod(rest, 128) + 128);
      rest = $recur0;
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
  const [biased, frac] =
    x !== x
      ? _tuple(2047, 2251799813685248)
      : a === infinity
        ? _tuple(2047, 0)
        : a === 0
          ? _tuple(0, 0)
          : expFrac(a);
  return concat(
    map((s: number) => mod(floor(frac / s), 256), byteScales),
    [mod(floor(frac / two48), 16) + mod(biased, 16) * 16, floor(biased / 16) + (neg ? 128 : 0)],
  );
};
export const nameBytes: (s: string) => number[] = (s: string) => {
  const units: number[] = map((c: string) => _Option_unwrapOr(0, _Str_codeAt(0, c)), _Str_chars(s));
  return concat(uleb(length(units)), units);
};
export const flat: <A>(chunks: A[][]) => A[] = <A>(chunks: A[][]) =>
  _Array_flatMap((c: A[]) => c, chunks);
export const vec: (items: number[][]) => number[] = (items: number[][]) =>
  concat(uleb(length(items)), flat(items));
export const utf8: (s: string) => Option<number[]> = (s: string) => {
  const unit: (a: number) => number[] = (i: number) => {
    const c: number = _Option_unwrapOr(0, _Str_codeAt(i, s));
    const d: number = _Option_unwrapOr(0, _Str_codeAt(i + 1, s));
    const b: number = _Option_unwrapOr(0, _Str_codeAt(i - 1, s));
    if (c < 128) {
      return [c];
    } else {
      if (c < 2048) {
        return [192 + floor(c / 64), 128 + mod(c, 64)];
      } else {
        if (c >= 55296 && c < 56320 && d >= 56320 && d < 57344) {
          const p: number = (c - 55296) * 1024 + (d - 56320) + 65536;
          return [
            240 + floor(p / 262144),
            128 + mod(floor(p / 4096), 64),
            128 + mod(floor(p / 64), 64),
            128 + mod(p, 64),
          ];
        } else {
          return c >= 56320 && c < 57344 && b >= 55296 && b < 56320
            ? ([] as number[])
            : c >= 55296 && c < 57344
              ? [-1]
              : [224 + floor(c / 4096), 128 + mod(floor(c / 64), 64), 128 + mod(c, 64)];
        }
      }
    }
  };
  const bytes: number[] = _Array_flatMap(unit, _Array_range(0, _Str_length(s)));
  return _Array_contains(-1, bytes)
    ? (None as Option<number[]>)
    : (Some(bytes) as Option<number[]>);
};
export const indexed: <A>(xs: A[]) => [number, A][] = <A>(xs: A[]) =>
  _Array_mapIndexed(
    _curry(2, (x: A, i: number) => _tuple(i, x)),
    xs,
  );
export const zipPairs: <A, B>(xs: A[], ys: B[]) => [A, B][] = _curry(2, <A, B>(xs: A[], ys: B[]) =>
  _Array_flatMap(
    (i: number) => {
      const $match = _tuple(_Array_get(i, xs), _Array_get(i, ys));
      if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
        const [{ value: x }, { value: y }] = $match as [
          Extract<[Option<A>, Option<B>][0], { _tag: "Some" }>,
          Extract<[Option<A>, Option<B>][1], { _tag: "Some" }>,
        ];
        return [_tuple(x, y)];
      }
      return [] as [A, B][];
    },
    _Array_range(0, length(xs)),
  ),
);
export const errsOf: <A, B>(r: Result<A, B[]>) => B[] = <A, B>(r: Result<A, B[]>) => {
  const $match = r;
  switch ($match._tag) {
    case "Ok": {
      return [] as B[];
    }
    case "Err": {
      const { error: es } = $match;
      return es;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const structNew: (idx: number) => number[] = (idx: number) => concat([251, 0], uleb(idx));
const structGet$ = (idx: number, field: number): number[] =>
  concat(concat([251, 2], uleb(idx)), uleb(field));
export const structGet: _Curry<[idx: number, field: number], number[]> = _curry(2, structGet$);
export const refCast: (idx: number) => number[] = (idx: number) => concat([251, 22], sleb(idx));
export const refTest: (idx: number) => number[] = (idx: number) => concat([251, 20], sleb(idx));
const arrNewFixed$ = (idx: number, n: number): number[] =>
  concat(concat([251, 8], uleb(idx)), uleb(n));
export const arrNewFixed: _Curry<[idx: number, n: number], number[]> = _curry(2, arrNewFixed$);
export const arrNewDefault: (idx: number) => number[] = (idx: number) =>
  concat([251, 7], uleb(idx));
export const arrGet: (a: WasmArr) => number[] = (a: WasmArr) =>
  concat(concat([251, 11], uleb(a.idx)), isRef(a.elem) ? [212] : ([] as number[]));
export const arrSet: (idx: number) => number[] = (idx: number) => concat([251, 14], uleb(idx));
export const arrLen = [251, 15];
export const arrCopy: (idx: number) => number[] = (idx: number) =>
  concat(concat([251, 17], uleb(idx)), uleb(idx));
export const toI32 = [252, 3];
export const toF64 = [184];
export const get: (slot: number) => number[] = (slot: number) => concat([32], uleb(slot));
export const tee: (slot: number) => number[] = (slot: number) => concat([34], uleb(slot));
export const set: (slot: number) => number[] = (slot: number) => concat([33], uleb(slot));
export const arity: (ty: Ty) => number = (ty: Ty) => {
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
export const strName: (v: string) => number[] = (v: string) =>
  vec(map((b: number) => [b], _Option_unwrapOr([] as number[], utf8(v))));
const entry$ = (locals: WasmRep[], code: number[]): number[] => {
  const body: number[] = concat(
    concat(vec(map((r: WasmRep) => concat([1], valType(r)), locals)), code),
    [11],
  );
  return concat(uleb(length(body)), body);
};
export const entry: _Curry<[locals: WasmRep[], code: number[]], number[]> = _curry(2, entry$);
export const upTo = _Array_range(0);
const dropParams$ = (ty: Ty, k: number): Option<Ty> => {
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
export const dropParams: _Curry<[ty: Ty, k: number], Option<Ty>> = _curry(2, dropParams$);
export const OwnTy = (ty: number[]): WasmFnTy => ({ _tag: "OwnTy", ty });
export const TyIndex = (index: number): WasmFnTy => ({ _tag: "TyIndex", index });
const slotsOf$ = (first: number, ids: number[]): Map<number, number> =>
  _Map_fromEntries(
    map((ji: [number, number]) => {
      const [j, i] = ji;
      return _tuple(i, first + j);
    }, indexed(ids)),
  );
/**
 * From each id to its function index, for ids whose functions are next to
 * each other from `first` on.
 */
export const slotsOf: _Curry<[first: number, ids: number[]], Map<number, number>> = _curry(
  2,
  slotsOf$,
);
