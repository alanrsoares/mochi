import type { Stmt } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmCtor, WasmSig } from "./layout";
import type { WasmExtern, WasmInline, WasmXPos } from "./context";
import type { WasmImport } from "./imports";
import type { WasmBnd } from "./boundary";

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
  _Map_fromEntries,
  _Map_get,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _curry,
  _keyOf,
  _list,
  _setAdd,
  _tuple,
  concat,
  eq,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Layout from "./layout";
import * as Context from "./context";
import * as Boundary from "./boundary";
import { arrowArity, conventionOf, hostArity } from "../ast/externs";
import { freeRefs, paramBinds } from "../ast/names";
import {
  RI32,
  RStr,
  RRef,
  RNever,
  unsupported,
  valType,
  isRef,
  uleb,
  vec,
  utf8,
  indexed,
  errsOf,
  structGet,
  arity,
} from "./code";
import { allSome, repOf, resultOf } from "./keys";
import { paramTys } from "./layout";
import { XRep, XUnit, XAny, InlineCall, helperStem, inlineCalls } from "./context";
import { hostCall, toJsVal, fromJsVal, bndReach, outerRep } from "./boundary";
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
  ) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value.word === "get" &&
      _v[1].length === 1 &&
      _v[1][0]._tag === "XRep" &&
      _v[2]._tag === "XRep"
        ? (([
            {
              value: { target },
            },
            [{ rep: rcv }],
            { rep: f },
          ]) =>
            _Option_map(
              (ij: [number, number]) => (([i, j]: [number, number]) => structGet(i, j))(ij),
              recField(tys, rcv, target, f),
            ))(
            _v as [
              Extract<
                [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][0],
                { _tag: "Some" }
              >,
              [
                Extract<
                  [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][1][number],
                  { _tag: "XRep" }
                >,
              ],
              Extract<
                [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][2],
                { _tag: "XRep" }
              >,
            ],
          )
        : _v[0]._tag === "Some" &&
            _v[0].value.word === "set" &&
            _v[1].length === 2 &&
            _v[1][0]._tag === "XRep" &&
            _v[1][1]._tag === "XRep" &&
            _v[2]._tag === "XUnit"
          ? (([
              {
                value: { target },
              },
              [{ rep: rcv }, { rep: f }],
            ]) =>
              _Option_map(
                (ij: [number, number]) =>
                  (([i, j]: [number, number]) => concat(concat([251, 5], uleb(i)), uleb(j)))(ij),
                recField(tys, rcv, target, f),
              ))(
              _v as [
                Extract<
                  [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][0],
                  { _tag: "Some" }
                >,
                [
                  Extract<
                    [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][1][number],
                    { _tag: "XRep" }
                  >,
                  Extract<
                    [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][1][number],
                    { _tag: "XRep" }
                  >,
                ],
                Extract<
                  [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][2],
                  { _tag: "XUnit" }
                >,
              ],
            )
          : (None as Option<number[]>))(_tuple(conventionOf(modName), ps, r)),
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
  HookErr[]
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
          HookErr[]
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
                  HookErr[]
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
                            HookErr[]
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
                            HookErr[]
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
                              HookErr[]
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
                  HookErr[]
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
const isJsOnly: (modName: string) => boolean = (modName: string) =>
  ((_v) =>
    _v._tag === "Some" && _v.value.word === "meta"
      ? true
      : _v._tag === "Some" && _v.value.word === "lazy"
        ? true
        : false)(conventionOf(modName));
/**
 * The externs that the program calls: `ok` the resolved ones, `failed` the
 * names of the others with their diagnostics in `errs`, and `tasks` whether a
 * call awaits a JS promise (ADR 0215).
 */
export const externsOf: <A, B, C, D>(
  stmts: Stmt[],
  low: {
    items: ({ stmt: Stmt } & A)[];
    declEnv: Map<string, Scheme>;
    lib: { env: Map<string, Scheme>; stmts: Stmt[] } & B;
  } & C,
  tys: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & D,
) => {
  ok: {
    name: string;
    params: WasmXPos[];
    result: WasmXPos;
    sig: WasmSig;
    imp: Option<WasmImport>;
    op: number[];
    val: Option<WasmImport>;
  }[];
  errs: HookErr[];
  failed: string[];
  tasks: boolean;
} = _curry(
  3,
  <A, B, C, D>(
    stmts: Stmt[],
    low: {
      items: ({ stmt: Stmt } & A)[];
      declEnv: Map<string, Scheme>;
      lib: { env: Map<string, Scheme>; stmts: Stmt[] } & B;
    } & C,
    tys: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & D,
  ) => {
    const called: Set<string> = _Set_fromArray(
      _Array_flatMap(
        (n: string) =>
          ((_v) =>
            _v._tag === "Some" && _v.value[1]._tag === "InlineCall"
              ? (({ value: [, { to }] }) => [n, to])(
                  _v as Extract<Option<[number, WasmInline]>, { _tag: "Some" }> & {
                    value: [
                      Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][0],
                      Extract<
                        Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][1],
                        { _tag: "InlineCall" }
                      >,
                    ];
                  },
                )
              : [n])(_Map_get(helperStem(n), inlineCalls)),
        _Array_flatMap(
          (it: { stmt: Stmt } & A) =>
            ((_v) =>
              _v._tag === "SLet" && _v.value._tag === "ELambda"
                ? (({ value: { params, body } }) =>
                    map(
                      (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
                      freeRefs(body, _Set_fromArray(_Array_flatMap(paramBinds, params))),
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
          low.items,
        ),
      ),
    );
    const found: [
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
        HookErr[]
      >,
    ][] = _Array_flatMap(
      (se: [Stmt, Map<string, Scheme>]) =>
        (([st, e]: [Stmt, Map<string, Scheme>]) =>
          ((_v) =>
            _v._tag === "SExtern" &&
            (({ name, typeExpr: te, module: modName, imported, hostWords: words, span: sp }) =>
              (modName !== "wasm" || !eq(words, [] as string[])) && _Set_has(name, called))(_v)
              ? (({
                  name,
                  typeExpr: te,
                  module: modName,
                  imported,
                  hostWords: words,
                  span: sp,
                }) => [
                  _tuple(
                    name,
                    !eq(words, [] as string[])
                      ? (unsupported(`${_Str_join(" ", words)} extern '${name}'`, sp) as Result<
                          {
                            name: string;
                            params: WasmXPos[];
                            result: WasmXPos;
                            sig: WasmSig;
                            imp: Option<WasmImport>;
                            op: number[];
                            val: Option<WasmImport>;
                          },
                          HookErr[]
                        >)
                      : isJsOnly(modName)
                        ? (unsupported(`meta or lazy extern '${name}'`, sp) as Result<
                            {
                              name: string;
                              params: WasmXPos[];
                              result: WasmXPos;
                              sig: WasmSig;
                              imp: Option<WasmImport>;
                              op: number[];
                              val: Option<WasmImport>;
                            },
                            HookErr[]
                          >)
                        : hostArity(modName, te) < arrowArity(te)
                          ? (unsupported(
                              `extern '${name}' whose host returns a function`,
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
                              HookErr[]
                            >)
                          : externOf(name, modName, imported, e, tys, sp),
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
                    HookErr[]
                  >,
                ][]))(st))(se),
      concat(
        map((st: Stmt) => _tuple(st, low.declEnv), stmts),
        map((st: Stmt) => _tuple(st, low.lib.env), low.lib.stmts),
      ),
    );
    return {
      ok: _Array_flatMap(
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
              HookErr[]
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
              HookErr[]
            >,
          ]) => {
            const $match = r;
            switch ($match._tag) {
              case "Ok": {
                const { value: x } = $match;
                return [x];
              }
              case "Err": {
                return [] as {
                  name: string;
                  params: WasmXPos[];
                  result: WasmXPos;
                  sig: WasmSig;
                  imp: Option<WasmImport>;
                  op: number[];
                  val: Option<WasmImport>;
                }[];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(nr),
        found,
      ),
      errs: _Array_flatMap(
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
              HookErr[]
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
              HookErr[]
            >,
          ]) => errsOf(r))(nr),
        found,
      ),
      failed: _Array_flatMap(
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
              HookErr[]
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
              HookErr[]
            >,
          ]) => {
            const $match = r;
            switch ($match._tag) {
              case "Ok": {
                return [] as string[];
              }
              case "Err": {
                return [n];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(nr),
        found,
      ),
      tasks: _Set_has("__wasm_jsTask", called),
    };
  },
);
/**
 * The imported functions, and the imported values, which are globals. Each
 * comes with its extern's name.
 */
export const externImports: <A, B, C>(xs: ({ name: A; imp: Option<B> } & C)[]) => [A, B][] = <
  A,
  B,
  C,
>(
  xs: ({ name: A; imp: Option<B> } & C)[],
) =>
  _Array_flatMap(
    (x: { name: A; imp: Option<B> } & C) =>
      _Option_mapOr([] as [A, B][], (i: B) => [_tuple(x.name, i)], x.imp),
    xs,
  );
export const externVals: <A, B, C>(xs: ({ name: A; val: Option<B> } & C)[]) => [A, B][] = <A, B, C>(
  xs: ({ name: A; val: Option<B> } & C)[],
) =>
  _Array_flatMap(
    (x: { name: A; val: Option<B> } & C) =>
      _Option_mapOr([] as [A, B][], (v: B) => [_tuple(x.name, v)], x.val),
    xs,
  );
const placeOf: <A, B>(name: A, first: number, entries: [A, B][]) => Option<number> = _curry(
  3,
  <A, B>(name: A, first: number, entries: [A, B][]) =>
    _Option_map(
      (je: [number, [A, B]]) => (([j, ,]: [number, [A, B]]) => first + j)(je),
      _Array_find(
        (je: [number, [A, B]]) =>
          (([, e]: [number, [A, B]]) => (([n, ,]: [A, B]) => eq(n, name))(e))(je),
        indexed(entries),
      ),
    ),
);
/**
 * How `gen` calls each extern, when its imported functions start at index
 * `firstFn` and its imported values at global `firstGlobal`.
 */
export const externCalls: <A, B, C, D>(
  xs: ({
    name: A;
    imp: Option<B>;
    val: Option<C>;
    result: WasmXPos;
    params: WasmXPos[];
    op: number[];
  } & D)[],
  bnd: WasmBnd,
  firstFn: number,
  firstGlobal: number,
) => Map<A, WasmExtern> = _curry(
  4,
  <A, B, C, D>(
    xs: ({
      name: A;
      imp: Option<B>;
      val: Option<C>;
      result: WasmXPos;
      params: WasmXPos[];
      op: number[];
    } & D)[],
    bnd: WasmBnd,
    firstFn: number,
    firstGlobal: number,
  ) => {
    const imps = externImports(xs);
    const vals = externVals(xs);
    return _Map_fromEntries(
      map(
        (
          x: {
            name: A;
            result: WasmXPos;
            params: WasmXPos[];
            op: number[];
            imp: Option<B>;
            val: Option<C>;
          } & D,
        ) => {
          const at: Option<number> = placeOf(x.name, firstFn, imps);
          const glob: Option<number> = placeOf(x.name, firstGlobal, vals);
          return _tuple(x.name, {
            call: ((_v) =>
              _v[0]._tag === "Some"
                ? (([{ value: i }]) => concat([16], uleb(i)))(
                    _v as [
                      Extract<[Option<number>, Option<number>][0], { _tag: "Some" }>,
                      [Option<number>, Option<number>][1],
                    ],
                  )
                : _v[1]._tag === "Some"
                  ? (([, { value: g }]) => concat([35], uleb(g)))(
                      _v as [
                        [Option<number>, Option<number>][0],
                        Extract<[Option<number>, Option<number>][1], { _tag: "Some" }>,
                      ],
                    )
                  : x.op)(_tuple(at, glob)),
            params: x.params,
            result: x.result,
            args: map(
              (p: WasmXPos) =>
                ((_v) =>
                  _v._tag === "XRep" &&
                  (({ rep: r }) => _Option_isSome(at) && !eq(jsParam(r), r))(_v)
                    ? (({ rep: r }) => toJsVal(bnd, r, [] as number[]))(_v)
                    : ([] as number[]))(p),
              x.params,
            ),
            back: ((_v) =>
              _v._tag === "XRep" && _v.rep._tag === "RI32" && _Option_isSome(glob)
                ? hostCall(bnd, "unboxBool")
                : _v._tag === "XRep" &&
                    (({ rep: r }) => (_Option_isSome(at) || _Option_isSome(glob)) && isRef(r))(_v)
                  ? (({ rep: r }) => fromJsVal(bnd, r, [] as number[]))(_v)
                  : ([] as number[]))(x.result),
          });
        },
        xs,
      ),
    );
  },
);
