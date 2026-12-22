import type { SpanAt, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmCtor, WasmSig } from "./layout";
import type { WasmXPos } from "./context";

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _List_concat,
  _Map_get,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
  _curry,
  _keyOf,
  _list,
  _tuple,
  concat,
  eq,
  map,
} from "@mochi/compiler/runtime";

import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Layout from "./layout";
import * as Context from "./context";
import {
  RI32,
  RNever,
  RRef,
  RStr,
  arity,
  indexed,
  isRef,
  structGet,
  uleb,
  unsupported,
  utf8,
  valType,
  vec,
} from "./code";
import { allSome, repOf, resultOf } from "./keys";
import { paramTys } from "./layout";
import { XAny, XRep, XUnit } from "./context";
import { bndReach, converts, outerRep } from "./boundary";
export const jsParam: (r: WasmRep) => WasmRep = (r: WasmRep) =>
  r._tag === "RI32" || isRef(r) ? (RStr as WasmRep) : r;
const xPos: <A>(t: Ty, tys: { bases: Map<string, number> } & A) => Option<WasmXPos> = _curry(
  2,
  <A>(t: Ty, tys: { bases: Map<string, number> } & A) =>
    ((_v) =>
      _v._tag === "TyVar"
        ? (Some(XAny as WasmXPos) as Option<WasmXPos>)
        : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
          ? (Some(XUnit as WasmXPos) as Option<WasmXPos>)
          : _Option_map((r: WasmRep) => XRep(r), repOf(t, tys.bases)))(t),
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
export const externOf: <A>(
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
    imp: Option<{ name: string; module: string; ty: number[] }>;
    op: number[];
    val: Option<{ name: string; module: string; ty: number[] }>;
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
            imp: Option<{ name: string; module: string; ty: number[] }>;
            op: number[];
            val: Option<{ name: string; module: string; ty: number[] }>;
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
                  imp: None as Option<{ name: string; module: string; ty: number[] }>,
                  op: [] as number[],
                  val: Some({
                    name: imported,
                    module: modName,
                    ty: valType(jsParam(r)),
                  }) as Option<{ name: string; module: string; ty: number[] }>,
                }) as Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<{ name: string; module: string; ty: number[] }>;
                    op: number[];
                    val: Option<{ name: string; module: string; ty: number[] }>;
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
                            imp: None as Option<{ name: string; module: string; ty: number[] }>,
                            op: op,
                            val: None as Option<{ name: string; module: string; ty: number[] }>,
                          }) as Result<
                            {
                              name: string;
                              params: WasmXPos[];
                              result: WasmXPos;
                              sig: WasmSig;
                              imp: Option<{ name: string; module: string; ty: number[] }>;
                              op: number[];
                              val: Option<{ name: string; module: string; ty: number[] }>;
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
                            }) as Option<{ name: string; module: string; ty: number[] }>,
                            op: [] as number[],
                            val: None as Option<{ name: string; module: string; ty: number[] }>,
                          }) as Result<
                            {
                              name: string;
                              params: WasmXPos[];
                              result: WasmXPos;
                              sig: WasmSig;
                              imp: Option<{ name: string; module: string; ty: number[] }>;
                              op: number[];
                              val: Option<{ name: string; module: string; ty: number[] }>;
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
                                imp: Option<{ name: string; module: string; ty: number[] }>;
                                op: number[];
                                val: Option<{ name: string; module: string; ty: number[] }>;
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
                    imp: Option<{ name: string; module: string; ty: number[] }>;
                    op: number[];
                    val: Option<{ name: string; module: string; ty: number[] }>;
                  },
                  PErr[]
                >))(pos);
  },
);
export const mathOp: (name: string) => Option<number> = (name: string) =>
  ((_v) =>
    _v === "floor"
      ? (Some(156) as Option<number>)
      : _v === "ceil"
        ? (Some(155) as Option<number>)
        : _v === "abs"
          ? (Some(153) as Option<number>)
          : (None as Option<number>))(name);
