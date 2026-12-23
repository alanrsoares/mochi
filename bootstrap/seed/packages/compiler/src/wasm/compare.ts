import type { Expr } from "../ast/ast";
import type { Row, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { WasmArr, WasmFnTy, WasmRec, WasmRep } from "./code";
import type { WasmCtor } from "./layout";
import type { WasmCtx, WasmFn, WasmGen, WasmGlobal } from "./context";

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

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_sortBy,
  _List_concat,
  _Map_get,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Str_chars,
  _Str_contains,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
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
  _recur,
  _tuple,
  compare,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import { match } from "@onrails/pattern";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { children } from "../ast/walk";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Code from "./code";
import * as Layout from "./layout";
import * as Context from "./context";
import { listTy } from "./arrays";
import {
  RF64,
  RI32,
  RStr,
  RRef,
  RNever,
  sleb,
  valType,
  join,
  uleb,
  f64Bytes,
  flat,
  indexed,
  structGet,
  refCast,
  arrNewDefault,
  arrGet,
  arrSet,
  arrLen,
  arrCopy,
  get,
  tee,
  set,
  entry,
  upTo,
} from "./code";
import { optTy, setLabel, isTupleRec, repOf, isColl } from "./keys";
import { structFn } from "./layout";
import { helperStem, rootCall, andAll, calls } from "./context";
export const EqRecord = (r: WasmRec): WasmEqShape => ({ _tag: "EqRecord", r });
export const EqArray = (a: WasmArr): WasmEqShape => ({ _tag: "EqArray", a });
export const EqVariant = _curry(2, (base, ctors) => ({ _tag: "EqVariant", base, ctors })) as (
  base: number,
  ctors: WasmCtor[],
) => WasmEqShape;
export const EqSet = _curry(2, (r, arr) => ({ _tag: "EqSet", r, arr })) as (
  r: WasmRec,
  arr: WasmArr,
) => WasmEqShape;
export const EqMap = _curry(3, (r, arr, entry) => ({ _tag: "EqMap", r, arr, entry })) as (
  r: WasmRec,
  arr: WasmArr,
  entry: WasmRec,
) => WasmEqShape;
export const EqList: WasmEqShape = { _tag: "EqList" };
export const EqOpaque: WasmEqShape = { _tag: "EqOpaque" };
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
export const eqShape: <A>(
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
export const eqParts: (shape: WasmEqShape) => WasmRep[] = (shape: WasmEqShape) => {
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
export const eqReach: <A>(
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
const tyRoots = (ty: Ty, bases: Map<string, number>): number[] =>
  concat(
    ((_v) =>
      _v._tag === "Some" && _v.value._tag === "RRef"
        ? (({ value: { base: i } }) => [i])(
            _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
            },
          )
        : ([] as number[]))(repOf(ty, bases)),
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
const eqRoots$ = (e: Expr, tys: Map<string, Ty>, bases: Map<string, number>): number[] =>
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
              _Array_flatMap((c: Expr) => eqRoots$(c, tys, bases), args),
            ))(
            reduce(
              join,
              RNever as WasmRep,
              map(
                (a: Expr) =>
                  _Option_unwrapOr(
                    RNever as WasmRep,
                    _Option_flatMap(
                      (t: Ty) => repOf(t, bases),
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
      : _Array_flatMap((c: Expr) => eqRoots$(c, tys, bases), children(e)))(e);
const eqRoots: _Curry<[e: Expr, tys: Map<string, Ty>, bases: Map<string, number>], number[]> =
  _curry(3, eqRoots$);
const cmpRoots$ = (e: Expr, tys: Map<string, Ty>, bases: Map<string, number>): number[] =>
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
                _Option_flatMap((t: Ty) => repOf(t, bases), _Map_get(spanKey(exprSpan(a)), tys)),
              ),
              cmpRoots$(a, tys, bases),
            ),
            cmpRoots$(b, tys, bases),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _Array_flatMap((c: Expr) => cmpRoots$(c, tys, bases), children(e)))(e);
const cmpRoots: _Curry<[e: Expr, tys: Map<string, Ty>, bases: Map<string, number>], number[]> =
  _curry(3, cmpRoots$);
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
export const maybeDict: <A>(tys: { dicts: boolean } & A, shape: WasmEqShape) => boolean = _curry(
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
  const rooted: (a: WasmRec) => number[] = (r: WasmRec) => {
    const $match = _Map_get(r.idx, roots);
    switch ($match._tag) {
      case "Some": {
        return concat(
          concat(
            concat(
              concat(concat(concat(get(0), rootCall(roots, r.idx)), set(0)), get(1)),
              rootCall(roots, r.idx),
            ),
            set(1),
          ),
          same,
        );
      }
      case "None": {
        return same;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  };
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
const numHash$ = (rep: Option<WasmRep>, x: number[], slot: number, extra: WasmRep[]): WasmGen =>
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
export const numHash: _Curry<
  [rep: Option<WasmRep>, x: number[], slot: number, extra: WasmRep[]],
  WasmGen
> = _curry(4, numHash$);

const strHash$ = (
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
export const strHash: _Curry<
  [x: number[], imps: WasmStrHashImports, slot: number, extra: WasmRep[]],
  WasmGen
> = _curry(4, strHash$);
const structHash$ = (ctx: WasmCtx, i: number, x: number[], extra: WasmRep[]): WasmGen => {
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
                          strHash$(field, { len: len, code: code, isStr: isStr }, at, acc.extra),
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
                return mix(acc, numHash$(Some(f) as Option<WasmRep>, field, at, acc.extra));
              }
              case "RI32": {
                return mix(acc, numHash$(Some(f) as Option<WasmRep>, field, at, acc.extra));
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
export const structHash: _Curry<[ctx: WasmCtx, i: number, x: number[], extra: WasmRep[]], WasmGen> =
  _curry(4, structHash$);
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
const compared: <A>(
  rootsOf: (a: Expr, b: Map<string, Ty>, c: Map<string, number>) => number[],
  helpers: string[],
  local: (a: number) => boolean,
  fns: WasmFn[],
  globals: WasmGlobal[],
  env: Map<string, Scheme>,
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    bases: Map<string, number>;
  } & A,
) => number[] = _curry(
  7,
  <A>(
    rootsOf: (a: Expr, b: Map<string, Ty>, c: Map<string, number>) => number[],
    helpers: string[],
    local: (a: number) => boolean,
    fns: WasmFn[],
    globals: WasmGlobal[],
    env: Map<string, Scheme>,
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      bases: Map<string, number>;
    } & A,
  ) =>
    _Array_dedupe(
      _Array_flatMap(
        (root: number) => {
          const reach: number[] = eqReach(tys, root);
          return _Option_isSome(_Array_find((i: number) => !local(i), reach))
            ? ([] as number[])
            : reach;
        },
        _Array_dedupe(
          concat(
            concat(
              _Array_flatMap((f: WasmFn) => rootsOf(f.body, f.tys, tys.bases), fns),
              _Array_flatMap((g: WasmGlobal) => rootsOf(g.body, g.tys, tys.bases), globals),
            ),
            _Array_flatMap(
              (f: WasmFn) =>
                _Option_mapOr(
                  [] as number[],
                  (sc: Scheme) => tyRoots(sc.ty, tys.bases),
                  _Map_get(f.name, env),
                ),
              filter(
                (f: WasmFn) =>
                  _Option_isSome(_Array_find((h: string) => calls(h, f.body), helpers)),
                fns,
              ),
            ),
          ),
        ),
      ),
    ),
);
/**
 * The struct types that need an eq function (ADR 0179). A `Set` and a `Map`
 * compare without order (ADR 0201).
 */
export const eqTypes: <A>(
  fns: WasmFn[],
  globals: WasmGlobal[],
  env: Map<string, Scheme>,
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    bases: Map<string, number>;
  } & A,
  strs: boolean,
) => number[] = _curry(
  5,
  <A>(
    fns: WasmFn[],
    globals: WasmGlobal[],
    env: Map<string, Scheme>,
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      bases: Map<string, number>;
    } & A,
    strs: boolean,
  ) =>
    compared(
      eqRoots,
      ["__wasm_eq", "__wasm_keyEq"],
      (i: number) => eqLocal(eqShape(tys, i), strs),
      fns,
      globals,
      env,
      tys,
    ),
);
/**
 * The struct types that need a compare function, for `compare` or a sort
 * helper (ADR 0193).
 */
export const cmpTypes: <A>(
  fns: WasmFn[],
  globals: WasmGlobal[],
  env: Map<string, Scheme>,
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
    bases: Map<string, number>;
  } & A,
  strs: boolean,
) => number[] = _curry(
  5,
  <A>(
    fns: WasmFn[],
    globals: WasmGlobal[],
    env: Map<string, Scheme>,
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
      bases: Map<string, number>;
    } & A,
    strs: boolean,
  ) =>
    compared(
      cmpRoots,
      ["__wasm_lt"],
      (i: number) => cmpLocal(tys, i, strs),
      fns,
      globals,
      env,
      tys,
    ),
);
const pairTy: (i: number) => number[] = (i: number) =>
  concat(concat(concat([96, 2], valType(RRef(i))), valType(RRef(i))), [1, 127]);
/**
 * The eq function of each struct type. `eqs` has their indices, `equals` is
 * the import that compares strings and `roots` the collections' root calls.
 */
export const eqFns: <A>(
  ids: number[],
  tys: {
    names: Map<number, string>;
    arrs: Map<number, WasmArr>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  eqs: Map<number, number>,
  equals: number,
  roots: Map<number, number>,
) => { name: string; sig: WasmFnTy; body: number[] }[] = _curry(
  5,
  <A>(
    ids: number[],
    tys: {
      names: Map<number, string>;
      arrs: Map<number, WasmArr>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    eqs: Map<number, number>,
    equals: number,
    roots: Map<number, number>,
  ) =>
    map(
      (i: number) =>
        structFn("__eq", tys, i, pairTy(i), eqBody(eqShape(tys, i), eqs, equals, roots)),
      ids,
    ),
);
/**
 * The compare function of each struct type, as `eqFns`.
 */
export const cmpFns: <A>(
  ids: number[],
  tys: {
    names: Map<number, string>;
    arrs: Map<number, WasmArr>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  cmps: Map<number, number>,
  strCmp: number,
  roots: Map<number, number>,
) => { name: string; sig: WasmFnTy; body: number[] }[] = _curry(
  5,
  <A>(
    ids: number[],
    tys: {
      names: Map<number, string>;
      arrs: Map<number, WasmArr>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    cmps: Map<number, number>,
    strCmp: number,
    roots: Map<number, number>,
  ) =>
    map(
      (i: number) =>
        structFn("__cmp", tys, i, pairTy(i), cmpBody(eqShape(tys, i), cmps, strCmp, roots)),
      ids,
    ),
);
