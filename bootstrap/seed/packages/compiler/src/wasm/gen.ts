import type { Expr, Field, InterpPart, LoopParam, MatchArm, SeqElem } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmArrow, WasmCtor } from "./layout";
import type {
  WasmBind,
  WasmCtx,
  WasmExtern,
  WasmFn,
  WasmGen,
  WasmGlobal,
  WasmInline,
  WasmLocal,
  WasmLoop,
  WasmPap,
  WasmSeq,
  WasmXPos,
} from "./context";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_reverse,
  _Array_take,
  _List_concat,
  _Map_get,
  _Map_has,
  _Map_set,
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
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_match,
  _Set_has,
  _Str_startsWith,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _push,
  _pushAll,
  _recur,
  _tuple,
  concat,
  eq,
  gt,
  length,
  map,
  pi,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { children, interpExprs } from "../ast/walk";
import * as Types from "../infer/types";
import * as Code from "./code";
import * as Layout from "./layout";
import * as Context from "./context";
import { unprelude } from "./mono";
import {
  RF64,
  RI32,
  RUnit,
  RStr,
  RRef,
  RNever,
  unsupportedAt,
  unsupported,
  sleb,
  orF64,
  isRef,
  join,
  block,
  uleb,
  f64Bytes,
  flat,
  indexed,
  errsOf,
  structNew,
  structGet,
  arrNewFixed,
  arrNewDefault,
  arrGet,
  arrSet,
  arrLen,
  arrCopy,
  toI32,
  toF64,
  get,
  tee,
  set,
  upTo,
} from "./code";
import { allSome, setLabel, mapLabel, jsUnion, recKey, tupleFields, repKey } from "./keys";
import {
  XRep,
  XUnit,
  XAny,
  globalGet,
  arrOf,
  arrAt,
  collOf,
  strConst,
  ctorAt,
  repAt,
  callOp,
  tailTo,
  InlineOp,
  InlineCall,
  helperStem,
  collRoots,
  rootCall,
  inlineCalls,
  recOf,
  fieldOf,
  maxOrd,
  ordGet,
  allOk,
  pipeCall,
} from "./context";
import { patPlan, dispatch, bindCode } from "./match";
import { EqRecord, EqArray, EqVariant, eqShape, numHash, strHash, structHash } from "./compare";
import { jsArrName } from "./boundary";
import { mathOp } from "./extern";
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
const extraOr: <A, B>(r: Result<{ extra: WasmRep[] } & B, A>, fallback: WasmRep[]) => WasmRep[] =
  _curry(2, <A, B>(r: Result<{ extra: WasmRep[] } & B, A>, fallback: WasmRep[]) => {
    const $match = r;
    switch ($match._tag) {
      case "Ok": {
        const { value: g } = $match;
        return g.extra;
      }
      case "Err": {
        return fallback;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
export const both: <A, B, C, D>(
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
const genSeq = (ctx: WasmCtx, es: Expr[], extra0: WasmRep[]): Result<WasmSeq, HookErr[]> => {
  const inner: WasmCtx = { ...ctx, tail: false };
  return (([seq, errs]: [WasmSeq, HookErr[]]) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(seq) as Result<WasmSeq, HookErr[]>)
        : (Err(errs) as Result<WasmSeq, HookErr[]>))(errs))(
    es.reduce(
      (acc: [WasmSeq, HookErr[]], e: Expr) =>
        (([s, errs]: [WasmSeq, HookErr[]]) => {
          const $match = gen$(inner, e, s.extra);
          switch ($match._tag) {
            case "Ok": {
              const { value: g } = $match;
              return _tuple(
                { codes: _push(s.codes, g.code), reps: _push(s.reps, g.rep), extra: g.extra },
                errs,
              );
            }
            case "Err": {
              const { error: more } = $match;
              return _tuple(s, _pushAll(errs, more));
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        })(acc),
      _tuple({ codes: [] as number[][], reps: [] as WasmRep[], extra: extra0 }, [] as HookErr[]),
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
const wrapColl = (
  ctx: WasmCtx,
  label: string,
  a: WasmArr,
  code: number[],
  s: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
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
            () => unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>,
            (r) =>
              Ok({
                code: concat(code, structNew(r.idx)),
                rep: RRef(r.idx),
                extra: s.extra,
              }) as Result<WasmGen, HookErr[]>,
          ))(
          _v as [
            Extract<[Option<string>, Option<string>, Option<string>][0], { _tag: "Some" }>,
            Extract<[Option<string>, Option<string>, Option<string>][1], { _tag: "Some" }>,
            Extract<[Option<string>, Option<string>, Option<string>][2], { _tag: "Some" }>,
          ],
        )
      : (unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>))(
    _tuple(_Map_get(a.idx, ctx.names), nameAt(3), nameAt(4)),
  );
};
const unwrapColl = (
  ctx: WasmCtx,
  reps: WasmRep[],
  code: number[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = _Option_flatMap((r: WasmRep) => collOf(ctx, r), _Array_head(reps));
  switch ($match._tag) {
    case "Some": {
      const { value: r } = $match;
      return ((_v) =>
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
                  }) as Result<WasmGen, HookErr[]>)(
                  concat(concat(get(slot), structGet(r.idx, 1)), [171]),
                ))(ctx.base + length(extra)))(
              _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<WasmRep>, { _tag: "Some" }>["value"],
                  { _tag: "RRef" }
                >;
              },
            )
          : (unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>))(
        _Array_head(r.fields),
      );
    }
    case "None": {
      return unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unwrapField = (
  ctx: WasmCtx,
  s: WasmSeq,
  code: number[],
  j: number,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = _Option_flatMap((r: WasmRep) => collOf(ctx, r), _Array_head(s.reps));
  switch ($match._tag) {
    case "Some": {
      const { value: r } = $match;
      return Ok({
        code: concat(code, structGet(r.idx, j)),
        rep: _Option_unwrapOr(RNever as WasmRep, _Array_get(j, r.fields)),
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    case "None": {
      return unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const relink = (
  ctx: WasmCtx,
  s: WasmSeq,
  m: number[],
  xs: number[],
  slot: number,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = _Option_flatMap((r: WasmRep) => collOf(ctx, r), _Array_head(s.reps));
  switch ($match._tag) {
    case "Some": {
      const { value: r } = $match;
      return Ok({
        code: concat(
          concat(concat(concat(concat(concat(m, tee(slot)), xs), [251, 5]), uleb(r.idx)), [0]),
          get(slot),
        ),
        rep: RRef(r.idx),
        extra: concat(s.extra, [RRef(r.idx)]),
      }) as Result<WasmGen, HookErr[]>;
    }
    case "None": {
      return unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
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
): Result<WasmGen, HookErr[]> => {
  const $match = arrAt(ctx, sp);
  switch ($match._tag) {
    case "Some": {
      const { value: a } = $match;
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
      const spread: (a: Expr, b: WasmRep[]) => Result<WasmGen, HookErr[]> = _curry(
        2,
        (x: Expr, ex: WasmRep[]) =>
          _Result_flatMap(
            (g) =>
              _Option_match(
                collOf(ctx, g.rep),
                () => Ok(g) as Result<WasmGen, HookErr[]>,
                () => unwrapColl(ctx, [g.rep], g.code, g.extra, sp),
              ),
            gen$(inner, x, ex),
          ),
      );
      const one: (a: Result<Expr[], Expr>, b: WasmRep[]) => Result<WasmGen, HookErr[]> = _curry(
        2,
        (part: Result<Expr[], Expr>, ex: WasmRep[]) => {
          const $match$ = part;
          switch ($match$._tag) {
            case "Ok": {
              const { value: xs } = $match$;
              return _Result_map(
                (q: WasmSeq) => ({
                  code: concat(flat(q.codes), arrNewFixed(a.idx, length(xs))),
                  rep: RRef(a.idx),
                  extra: q.extra,
                }),
                genSeq(inner, xs, ex),
              );
            }
            case "Err": {
              const { error: x } = $match$;
              return spread(x, ex);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
      );
      return ((_v) =>
        _v.length === 0
          ? (Ok({ code: arrNewFixed(a.idx, 0), rep: RRef(a.idx), extra: extra }) as Result<
              WasmGen,
              HookErr[]
            >)
          : _v.length === 1 && _v[0]._tag === "Err"
            ? (([{ error: x }]) =>
                _Result_flatMap(
                  (g) =>
                    Ok(concatArrs(ctx, a, g.code, arrNewFixed(a.idx, 0), g.extra)) as Result<
                      WasmGen,
                      HookErr[]
                    >,
                  spread(x, extra),
                ))(_v as [Extract<Result<Expr[], Expr>[][number], { _tag: "Err" }>])
            : _v.length >= 1
              ? (([first, ...rest]) =>
                  _Result_flatMap(
                    (g0) =>
                      reduce(
                        _curry(2, (acc: Result<WasmGen, HookErr[]>, part: Result<Expr[], Expr>) =>
                          _Result_flatMap(
                            (g) =>
                              _Result_flatMap(
                                (h) =>
                                  Ok(concatArrs(ctx, a, g.code, h.code, h.extra)) as Result<
                                    WasmGen,
                                    HookErr[]
                                  >,
                                one(part, g.extra),
                              ),
                            acc,
                          ),
                        ),
                        Ok(g0) as Result<WasmGen, HookErr[]>,
                        rest,
                      ),
                    one(first, extra),
                  ))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(parts);
    }
    case "None": {
      return unsupported(
        "array (only arrays of number, bool, string, closed records, variants, functions and arrays)",
        sp,
      ) as Result<WasmGen, HookErr[]>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genIntrinsic = (
  ctx: WasmCtx,
  name: string,
  s: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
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
          }) as Result<WasmGen, HookErr[]>)(_v)
      : _v[0] === "__wasm_at" && _v[1].length === 2 && _v[2]._tag === "Some"
        ? (([, [xs, i], { value: a }]) =>
            Ok({
              code: concat(concat(concat(xs, i), toI32), arrGet(a)),
              rep: a.elem,
              extra: s.extra,
            }) as Result<WasmGen, HookErr[]>)(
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
                                                        ) as Result<WasmGen, HookErr[]>)(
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
                                                      ) as Result<WasmGen, HookErr[]>))(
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
                                                      HookErr[]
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
                                                      HookErr[]
                                                    >)(_v))(_Array_head(s.reps)))(_v)
                                      : _v[0] === "__wasm_hashes" && _v[1].length === 1
                                        ? (([, [x]]) =>
                                            ((hashes: number) =>
                                              Ok({
                                                code: concat(x, [26, 65, hashes]),
                                                rep: RI32 as WasmRep,
                                                extra: s.extra,
                                              }) as Result<WasmGen, HookErr[]>)(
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
                                                          }) as Result<WasmGen, HookErr[]>)(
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
                                                        ) as Result<WasmGen, HookErr[]>))(s.reps))(
                                                  _v,
                                                )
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
                                                            }) as Result<WasmGen, HookErr[]>)(_v)
                                                        : (unsupported(
                                                            "Task result that does not cross from JS",
                                                            sp,
                                                          ) as Result<WasmGen, HookErr[]>))(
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
                                                                  ) as Result<WasmGen, HookErr[]>,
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
                                                                  }) as Result<WasmGen, HookErr[]>,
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
                                                            ) as Result<WasmGen, HookErr[]>))(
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
                                                        }) as Result<WasmGen, HookErr[]>)(_v)
                                                    : _v[0] === "__wasm_fmin" && _v[1].length === 2
                                                      ? (([, [a, b]]) =>
                                                          Ok({
                                                            code: concat(concat(a, b), [164]),
                                                            rep: RF64 as WasmRep,
                                                            extra: s.extra,
                                                          }) as Result<WasmGen, HookErr[]>)(_v)
                                                      : _v[0] === "__wasm_fmax" &&
                                                          _v[1].length === 2
                                                        ? (([, [a, b]]) =>
                                                            Ok({
                                                              code: concat(concat(a, b), [165]),
                                                              rep: RF64 as WasmRep,
                                                              extra: s.extra,
                                                            }) as Result<WasmGen, HookErr[]>)(_v)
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
                                                                    }) as Result<
                                                                      WasmGen,
                                                                      HookErr[]
                                                                    >)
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
                                                                          HookErr[]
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
                                                                            HookErr[]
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
                                                                                HookErr[]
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
                                                                              HookErr[]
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
                                                                      }) as Result<
                                                                        WasmGen,
                                                                        HookErr[]
                                                                      >)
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
                                                                              HookErr[]
                                                                            >)(_v)
                                                                        : _v._tag === "RRef"
                                                                          ? (unsupported(
                                                                              "equality on this type (not on functions, or a type that may hold one)",
                                                                              sp,
                                                                            ) as Result<
                                                                              WasmGen,
                                                                              HookErr[]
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
                                                                              HookErr[]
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
                                                                            HookErr[]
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
                                                                        HookErr[]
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
                                                                            HookErr[]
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
                                                                            HookErr[]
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
                                                                          HookErr[]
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
                                                                            HookErr[]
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
                                                                                  HookErr[]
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
): Result<WasmGen, HookErr[]> => {
  const $match = _Map_get(name, ctx.imports);
  switch ($match._tag) {
    case "Some": {
      const { value: i } = $match;
      return Ok({
        code: concat(concat(concat(code, [16]), uleb(i)), after),
        rep: rep,
        extra: extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    case "None": {
      return unsupported(`string operation '${name}' (import missing)`, sp) as Result<
        WasmGen,
        HookErr[]
      >;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const externCall = (
  ctx: WasmCtx,
  name: string,
  s: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> =>
  ((_v) =>
    _v._tag === "Some" && (({ value: x }) => length(s.codes) === length(x.params))(_v)
      ? (({ value: x }) =>
          (() => {
            const host: (a: string, b: number[]) => Result<number[], HookErr[]> = _curry(
              2,
              (n: string, code: number[]) => {
                const $match = _Map_get(n, ctx.imports);
                switch ($match._tag) {
                  case "Some": {
                    const { value: i } = $match;
                    return Ok(concat(concat(code, [16]), uleb(i))) as Result<number[], HookErr[]>;
                  }
                  case "None": {
                    return unsupported(`extern '${name}' (import '${n}' missing)`, sp) as Result<
                      number[],
                      HookErr[]
                    >;
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              },
            );
            const toJs: (a: WasmRep, b: number[]) => Result<number[], HookErr[]> = _curry(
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
                          ? (Ok(c) as Result<number[], HookErr[]>)
                          : _v._tag === "RRef" && (({ base: i }) => _Map_has(i, ctx.tojs))(_v)
                            ? (({ base: i }) =>
                                Ok(
                                  concat(
                                    concat(c, [16]),
                                    uleb(_Option_unwrapOr(0, _Map_get(i, ctx.tojs))),
                                  ),
                                ) as Result<number[], HookErr[]>)(_v)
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
                                ) as Result<number[], HookErr[]>))(r),
            );
            return _Result_flatMap(
              (codes) =>
                ((call: number[]) =>
                  _Result_flatMap(
                    (out) =>
                      Ok({ code: out.code, rep: out.rep, extra: s.extra }) as Result<
                        WasmGen,
                        HookErr[]
                      >,
                    ((_v) =>
                      _v._tag === "XRep"
                        ? (({ rep: r }) =>
                            Ok({ code: concat(call, x.back), rep: r }) as Result<
                              { code: number[]; rep: WasmRep },
                              HookErr[]
                            >)(_v)
                        : _v._tag === "XUnit"
                          ? (Ok({ code: concat(call, [65, 0]), rep: RUnit as WasmRep }) as Result<
                              { code: number[]; rep: WasmRep },
                              HookErr[]
                            >)
                          : _v._tag === "XAny"
                            ? ((_v) =>
                                _v._tag === "RUnit"
                                  ? (Ok({
                                      code: concat(call, [26, 65, 0]),
                                      rep: RUnit as WasmRep,
                                    }) as Result<{ code: number[]; rep: WasmRep }, HookErr[]>)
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
                                            HookErr[]
                                          >)
                                        : (unsupported(
                                            `extern '${name}' with a type variable at a struct type`,
                                            sp,
                                          ) as Result<
                                            { code: number[]; rep: WasmRep },
                                            HookErr[]
                                          >))(repAt(ctx, sp))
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
                          ? (Ok(concat(c, [26])) as Result<number[], HookErr[]>)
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
                              ) as Result<number[], HookErr[]>))(
                        _tuple(_Array_get(j, x.params), _Array_get(j, s.reps)),
                      ))(jc),
                  indexed(s.codes),
                ),
              ),
            );
          })())(_v)
      : (unsupported(`partial application of extern '${name}'`, sp) as Result<WasmGen, HookErr[]>))(
    _Map_get(name, ctx.externs),
  );
const genJsArr = (
  ctx: WasmCtx,
  kids: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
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
                    }) as Result<WasmGen, HookErr[]>,
                  allOk(
                    map(
                      (jc: [number, number[]]) =>
                        (([j, c]: [number, number[]]) => {
                          const $match = conv(
                            _Option_unwrapOr(RNever as WasmRep, _Array_get(j, s.reps)),
                            c,
                          );
                          switch ($match._tag) {
                            case "Some": {
                              const { value: x } = $match;
                              return Ok(concat(concat(get(slot), x), push)) as Result<
                                number[],
                                HookErr[]
                              >;
                            }
                            case "None": {
                              return unsupported("JSX child of this type", sp) as Result<
                                number[],
                                HookErr[]
                              >;
                            }
                            default: {
                              throw new Error("non-exhaustive match");
                            }
                          }
                        })(jc),
                      indexed(s.codes),
                    ),
                  ),
                ))(
                _v as [
                  Extract<[Option<number[]>, Option<number[]>][0], { _tag: "Some" }>,
                  Extract<[Option<number[]>, Option<number[]>][1], { _tag: "Some" }>,
                ],
              )
            : (unsupported("JSX children (import missing)", sp) as Result<WasmGen, HookErr[]>))(
          _tuple(host("arrNew"), host("arrPush")),
        ))(ctx.base + length(s.extra)),
    genSeq(ctx, kids, extra),
  );
};
const newCtor = (c: WasmCtor, payload: number[], extra: WasmRep[]): WasmGen => ({
  code: concat(concat(concat([65], sleb(c.tag)), payload), structNew(c.idx)),
  rep: RRef(c.base),
  extra: extra,
});
const genCond = (ctx: WasmCtx, c: Expr, extra: WasmRep[]): Result<WasmGen, HookErr[]> =>
  _Result_map(
    (g: WasmGen) => fitTo$(ctx, g, RI32 as WasmRep),
    gen$({ ...ctx, tail: false }, c, extra),
  );
const genOp = (
  ctx: WasmCtx,
  op: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> =>
  ((_v) =>
    _v[0] === "and" && _v[1].length === 2
      ? (([, [a, b]]) =>
          ((ga: Result<WasmGen, HookErr[]>) =>
            ((gb: Result<WasmGen, HookErr[]>) =>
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
            ((ga: Result<WasmGen, HookErr[]>) =>
              ((gb: Result<WasmGen, HookErr[]>) =>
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
                  }) as Result<WasmGen, HookErr[]>,
                gen$({ ...ctx, tail: false }, a, extra),
              ))(_v)
          : _v[0] === "not" && _v[1].length === 1
            ? (([, [a]]) =>
                _Result_flatMap(
                  (ga) =>
                    Ok({
                      code: concat(ga.code, [69]),
                      rep: RI32 as WasmRep,
                      extra: ga.extra,
                    }) as Result<WasmGen, HookErr[]>,
                  gen$({ ...ctx, tail: false }, a, extra),
                ))(_v)
            : _v[0] === "mod" && _v[1].length === 2
              ? _Result_flatMap(
                  (s) =>
                    _Option_match(
                      _Map_get("floorMod", ctx.rt),
                      () =>
                        unsupported("operator 'mod' (runtime helper missing)", sp) as Result<
                          WasmGen,
                          HookErr[]
                        >,
                      (f) =>
                        Ok({
                          code: concat(flat(s.codes), callOp(ctx, f)),
                          rep: RF64 as WasmRep,
                          extra: s.extra,
                        }) as Result<WasmGen, HookErr[]>,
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
                                Ok(concatArrs(ctx, a, ca, cb, s.extra)) as Result<
                                  WasmGen,
                                  HookErr[]
                                >)(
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
                                ) as Result<WasmGen, HookErr[]>))(
                          _tuple(s.codes, arrOf(ctx, rep)),
                        ))(reduce(join, RNever as WasmRep, s.reps)),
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
                                    }) as Result<WasmGen, HookErr[]>)(_v)
                                : (unsupported(
                                    "operator 'eq' on this type (not on functions, or a type that may hold one)",
                                    sp,
                                  ) as Result<WasmGen, HookErr[]>))(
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
                                    }) as Result<WasmGen, HookErr[]>)(
                                    _v as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>,
                                  )
                                : _v._tag === "None"
                                  ? (unsupported(`operator '${op}'`, sp) as Result<
                                      WasmGen,
                                      HookErr[]
                                    >)
                                  : (() => {
                                      throw new Error("non-exhaustive match");
                                    })())(
                              binOp(op, orF64(reduce(join, RNever as WasmRep, s.reps))),
                            ),
                          genSeq(ctx, args, extra),
                        )
                      : (unsupported(`operator '${op}'`, sp) as Result<WasmGen, HookErr[]>))(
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
): Result<WasmGen, HookErr[]> => {
  const host: (a: string, b: WasmRep) => Result<WasmGen, HookErr[]> = _curry(
    2,
    (imp: string, rep) =>
      _Result_flatMap(
        (s) =>
          ((codes: number[][]) => {
            const $match = _Map_get(imp, ctx.imports);
            switch ($match._tag) {
              case "Some": {
                const { value: i } = $match;
                return Ok({
                  code: concat(concat(flat(codes), [16]), uleb(i)),
                  rep: rep,
                  extra: s.extra,
                });
              }
              case "None": {
                return unsupported(`'${name}' on a union (import missing)`, sp);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(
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
              HookErr[]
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
): Result<WasmGen, HookErr[]> => {
  const s: Result<WasmSeq, HookErr[]> = genSeq(ctx, args, extra);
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
                        }) as Result<WasmGen, HookErr[]>)(concat(get(slot), get(slot + 1))))(
                      ctx.base + length(ok.extra),
                    )
                  : _v.length === 2 && _v[0]._tag === "RStr" && _v[1]._tag === "RStr"
                    ? strCall(ctx, "compare", flat(ok.codes), [183], RF64 as WasmRep, ok.extra, sp)
                    : _v.length === 2 && _v[0]._tag === "RUnit" && _v[1]._tag === "RUnit"
                      ? (Ok({
                          code: concat(concat(flat(ok.codes), [26, 26, 68]), f64Bytes(0)),
                          rep: RF64 as WasmRep,
                          extra: ok.extra,
                        }) as Result<WasmGen, HookErr[]>)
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
                              }) as Result<WasmGen, HookErr[]>)(concat(get(slot), get(slot + 1))))(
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
                              }) as Result<WasmGen, HookErr[]>)(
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
                                }) as Result<WasmGen, HookErr[]>)(_v)
                            : (unsupported(
                                "call to 'compare' (not on functions, or a type that may hold one)",
                                sp,
                              ) as Result<WasmGen, HookErr[]>))(ok.reps),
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
                        }) as Result<WasmGen, HookErr[]>)(
                        _v as [Extract<WasmRep[][number], { _tag: "RRef" }>],
                      )
                    : _v.length === 1 && _v[0]._tag === "RNever"
                      ? (Ok({
                          code: concat(flat(ok.codes), [0]),
                          rep: RNever as WasmRep,
                          extra: ok.extra,
                        }) as Result<WasmGen, HookErr[]>)
                      : (unsupported(
                          `show of this type (not a function, a \`Dict\`, or a record with an optional field or more than ${show(maxOrd)} fields)`,
                          sp,
                        ) as Result<WasmGen, HookErr[]>))(ok.reps),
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
                            }) as Result<WasmGen, HookErr[]>)(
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
                            }) as Result<WasmGen, HookErr[]>)
                          : (unsupported(`call to '${name}' (only on a number)`, sp) as Result<
                              WasmGen,
                              HookErr[]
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
                    ) as Result<WasmGen, HookErr[]>)
                  : _v._tag === "None" && _Option_isSome(prelude)
                    ? (Err(concat(unsupportedAt(`call to '${name}'`, sp), errsOf(s))) as Result<
                        WasmGen,
                        HookErr[]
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
  s: Result<{ reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B, HookErr[]>,
  sp: SpanAt,
) => Result<WasmGen, HookErr[]> = _curry(
  5,
  <A, B>(
    ctx: WasmCtx,
    name: string,
    args: A[],
    s: Result<{ reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B, HookErr[]>,
    sp: SpanAt,
  ) => {
    const $match = _Map_get(name, ctx.scope);
    switch ($match._tag) {
      case "Some": {
        const { value: l } = $match;
        return _Result_flatMap(
          (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
            applyAll(ctx, concat([32], uleb(l.slot)), l.rep, ok, sp),
          s,
        );
      }
      case "None": {
        const $match$ = _Map_get(name, ctx.fns);
        switch ($match$._tag) {
          case "Some": {
            const { value: f } = $match$;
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
                      }) as Result<WasmGen, HookErr[]>)(_v)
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
                      ? (({ error: es }) => Err(es) as Result<WasmGen, HookErr[]>)(_v)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(
              _Result_map(
                (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
                  fitSeq(ctx, ok, concat(f.sig.params, paramsOf(ctx, f.sig.result))),
                s,
              ),
            );
          }
          case "None": {
            const $match$$ = _Map_get(name, ctx.globals);
            switch ($match$$._tag) {
              case "Some": {
                const { value: g } = $match$$;
                return _Result_flatMap(
                  (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
                    applyAll(ctx, globalGet(g), g.rep, ok, sp),
                  s,
                );
              }
              case "None": {
                return Err(
                  concat(
                    _Set_has(name, ctx.failed)
                      ? ([] as HookErr[])
                      : unsupportedAt(
                          `call to '${name}' (only functions of this module and closures)`,
                          sp,
                        ),
                    errsOf(s),
                  ),
                ) as Result<WasmGen, HookErr[]>;
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const genPap: <B>(
  ctx: WasmCtx,
  f: WasmFn,
  s: { codes: number[][]; extra: WasmRep[] } & B,
  sp: SpanAt,
) => Result<WasmGen, HookErr[]> = _curry(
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
            }) as Result<WasmGen, HookErr[]>)(
            _v as Extract<Option<[number, number, number]>, { _tag: "Some" }>,
          )
        : _v._tag === "None"
          ? (unsupported(`'${f.name}' as a value`, sp) as Result<WasmGen, HookErr[]>)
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
) => Result<WasmGen, HookErr[]> = _curry(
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
): Result<WasmGen, HookErr[]> => {
  let i: number = 0;
  let acc: WasmGen = { code: code, rep: rep, extra: extra };
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < args.length) {
      {
        const $loopMatch = args[i];
        {
          const arg = $loopMatch;
          {
            const $loopMatch = recOfArrow(ctx, acc.rep);
            if ($loopMatch._tag === "Some") {
              const { value: a } = $loopMatch;
              {
                const slot: number = ctx.base + length(acc.extra);
                {
                  const last: boolean = i === length(args) - 1;
                  const $recur0: number = i + 1;
                  const $recur1: WasmGen = {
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
                  };
                  i = $recur0;
                  acc = $recur1;
                  continue;
                }
              }
            }
            if ($loopMatch._tag === "None") {
              if (acc.rep._tag === "RNever") {
                return Ok({
                  code: concat(acc.code, [0]),
                  rep: RNever as WasmRep,
                  extra: acc.extra,
                }) as Result<WasmGen, HookErr[]>;
              }
            }
            if ($loopMatch._tag === "None") {
              return unsupported("call of a value that is not a function", sp) as Result<
                WasmGen,
                HookErr[]
              >;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return Ok(acc) as Result<WasmGen, HookErr[]>;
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
): Result<WasmGen, HookErr[]> => {
  const inits: Result<WasmSeq, HookErr[]> = genSeq(
    ctx,
    map((p: LoopParam) => p.init, params),
    extra,
  );
  return (([ie, reps]: [WasmRep[], WasmRep[]]) => {
    const first: number = ctx.base + length(ie);
    return (([scope, slots]: [Map<string, WasmLocal>, number[]]) => {
      const label: number = ctx.depth + 1;
      const gb: Result<WasmGen, HookErr[]> = gen$(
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
const fitTo$ = (ctx: WasmCtx, g: WasmGen, target: WasmRep): WasmGen => {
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
export const fitTo: _Curry<[ctx: WasmCtx, g: WasmGen, target: WasmRep], WasmGen> = _curry(
  3,
  fitTo$,
);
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
          const g: WasmGen = fitTo$(
            ctx,
            { code: code, rep: rep, extra: acc.extra },
            _Option_unwrapOr(rep, _Array_get(i, targets)),
          );
          return { codes: _push(acc.codes, g.code), reps: _push(acc.reps, g.rep), extra: g.extra };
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
          return { codes: _push(acc.codes, g.code), reps: _push(acc.reps, g.rep), extra: g.extra };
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
const paramsOf = (ctx: WasmCtx, rep: WasmRep): WasmRep[] => {
  const $match = recOfArrow(ctx, rep);
  switch ($match._tag) {
    case "Some": {
      const { value: a } = $match;
      return concat([a.param], paramsOf(ctx, a.result));
    }
    case "None": {
      return [] as WasmRep[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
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
const genRecord = (
  ctx: WasmCtx,
  fields: Field[],
  spread: Option<Expr>,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const inner: WasmCtx = { ...ctx, tail: false };
  const gb: Result<Option<WasmGen>, HookErr[]> = _Option_match(
    spread,
    () => Ok(None as Option<WasmGen>) as Result<Option<WasmGen>, HookErr[]>,
    (b) => _Result_map((g: WasmGen) => Some(g) as Option<WasmGen>, gen$(inner, b, extra)),
  );
  const be: WasmRep[] = ((_v) =>
    _v._tag === "Ok" && _v.value._tag === "Some"
      ? (({ value: { value: g } }) => g.extra)(
          _v as Extract<Result<Option<WasmGen>, HookErr[]>, { _tag: "Ok" }> & {
            value: Extract<
              Extract<Result<Option<WasmGen>, HookErr[]>, { _tag: "Ok" }>["value"],
              { _tag: "Some" }
            >;
          },
        )
      : extra)(gb);
  const labels: string[] = map((f: Field) => f.name, fields);
  const vals: Result<WasmSeq, HookErr[]> = genSeq(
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
                      }) as Result<WasmGen, HookErr[]>)(_v)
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
                                }) as Result<WasmGen, HookErr[]>)(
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
                        ) as Result<WasmGen, HookErr[]>)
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
            Extract<
              [Result<Option<WasmGen>, HookErr[]>, Result<WasmSeq, HookErr[]>][0],
              { _tag: "Ok" }
            >,
            Extract<
              [Result<Option<WasmGen>, HookErr[]>, Result<WasmSeq, HookErr[]>][1],
              { _tag: "Ok" }
            >,
          ],
        )
      : (Err(
          concat(
            _Result_match(
              gb,
              (es) => es,
              () => [] as HookErr[],
            ),
            errsOf(vals),
          ),
        ) as Result<WasmGen, HookErr[]>))(_tuple(gb, vals));
};
const genArm = (
  ctx: WasmCtx,
  arm: MatchArm,
  slot: number,
  srep: WasmRep,
  out: number,
  extra: WasmRep[],
): Result<WasmGen, HookErr[]> =>
  _Result_flatMap(
    (plan) =>
      ((first: number) =>
        ((binds: [number, WasmBind][]) =>
          ((scope: Map<string, WasmLocal>) =>
            ((inner: WasmCtx) =>
              ((ex: WasmRep[]) =>
                ((gg: Result<WasmGen, HookErr[]>) =>
                  ((gb: Result<WasmGen, HookErr[]>) =>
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
                    ))(gen$(inner, arm.body, extraOr(gg, ex))))(
                  _Option_match(
                    arm.guard,
                    () =>
                      Ok({ code: [] as number[], rep: RI32 as WasmRep, extra: ex }) as Result<
                        WasmGen,
                        HookErr[]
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
const branchRep = (ctx: WasmCtx, reps: WasmRep[], sp: SpanAt): WasmRep => {
  const rep: WasmRep = reduce(
    _curry(2, (acc: WasmRep, r: WasmRep) => join(acc, r)),
    RNever as WasmRep,
    reps,
  );
  const differ: boolean = _Option_isSome(
    _Array_find((r: WasmRep) => !eq(r, rep) && r._tag !== "RNever", reps),
  );
  return differ && repAt(ctx, sp)._tag === "RStr" ? (RStr as WasmRep) : rep;
};
const genMatch = (
  ctx: WasmCtx,
  scrut: Expr,
  arms: MatchArm[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const gs: Result<WasmGen, HookErr[]> = gen$({ ...ctx, tail: false }, scrut, extra);
  const se: WasmRep[] = extraOr(gs, extra);
  const srep: WasmRep = _Result_match(
    gs,
    () => RNever as WasmRep,
    (g) => g.rep,
  );
  const slot: number = ctx.base + length(se);
  const n: number = length(arms);
  return (([gens, errs, ex]: [WasmGen[], HookErr[], WasmRep[]]) =>
    ((_v) =>
      _v[0]._tag === "Ok" &&
      _v[1].length === 0 &&
      (([{ value: s }]) => srep._tag === "RNever")(
        _v as [
          Extract<[Result<WasmGen, HookErr[]>, HookErr[]][0], { _tag: "Ok" }>,
          [Result<WasmGen, HookErr[]>, HookErr[]][1],
        ],
      )
        ? (([{ value: s }]) => Ok(s) as Result<WasmGen, HookErr[]>)(
            _v as [
              Extract<[Result<WasmGen, HookErr[]>, HookErr[]][0], { _tag: "Ok" }>,
              [Result<WasmGen, HookErr[]>, HookErr[]][1],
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
                  }) as Result<WasmGen, HookErr[]>)(
                  indexed(gens).reduce(
                    (acc: [number[][], WasmRep[]], kg: [number, WasmGen]) =>
                      (([done, x]: [number[][], WasmRep[]]) =>
                        (([k, g]: [number, WasmGen]) => {
                          const f: WasmGen = fitTo$(ctx, { ...g, extra: x }, rep);
                          return _tuple(
                            _push(done, concat(concat(f.code, [12]), uleb(n - k))),
                            f.extra,
                          );
                        })(kg))(acc),
                    _tuple([] as number[][], ex),
                  ),
                ))(
                branchRep(
                  ctx,
                  map((g: WasmGen) => g.rep, gens),
                  sp,
                ),
              ))(
              _v as [
                Extract<[Result<WasmGen, HookErr[]>, HookErr[]][0], { _tag: "Ok" }>,
                [Result<WasmGen, HookErr[]>, HookErr[]][1],
              ],
            )
          : (Err(concat(errsOf(gs), errs)) as Result<WasmGen, HookErr[]>))(_tuple(gs, errs)))(
    reduce(
      _curry(2, (acc: [WasmGen[], HookErr[], WasmRep[]], ka: [number, MatchArm]) =>
        (([gens, errs, ex]: [WasmGen[], HookErr[], WasmRep[]]) =>
          (([k, arm]: [number, MatchArm]) => {
            const $match = genArm(ctx, arm, slot, srep, n - k, ex);
            switch ($match._tag) {
              case "Ok": {
                const { value: g } = $match;
                return _tuple(_push(gens, g), errs, g.extra);
              }
              case "Err": {
                const { error: more } = $match;
                return _tuple(gens, _pushAll(errs, more), ex);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(ka))(acc),
      ),
      _tuple([] as WasmGen[], [] as HookErr[], concat(se, [srep])),
      indexed(arms),
    ),
  );
};
const genInterp = (
  ctx: WasmCtx,
  parts: InterpPart[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> =>
  _Result_flatMap(
    (s) =>
      (([pieces, ,]: [Result<number[], HookErr[]>[], number]) =>
        _Result_flatMap(
          (codes) =>
            ((_v) =>
              _v[0].length === 0 && _v[2]._tag === "Some"
                ? (([, , { value: c }]) =>
                    Ok({ code: c, rep: RStr as WasmRep, extra: s.extra }) as Result<
                      WasmGen,
                      HookErr[]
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
                      }) as Result<WasmGen, HookErr[]>)(
                      _v as [
                        [number[][], Option<number>, Option<number[]>][0],
                        Extract<
                          [number[][], Option<number>, Option<number[]>][1],
                          { _tag: "Some" }
                        >,
                        [number[][], Option<number>, Option<number[]>][2],
                      ],
                    )
                  : (unsupported("interpolation (import missing)", sp) as Result<
                      WasmGen,
                      HookErr[]
                    >))(_tuple(codes, _Map_get("concat", ctx.imports), strConst(ctx, ""))),
          allOk(pieces),
        ))(
        parts.reduce(
          (acc: [Result<number[], HookErr[]>[], number], p: InterpPart) =>
            (([done, i]: [Result<number[], HookErr[]>[], number]) =>
              ((_v) =>
                _v._tag === "IPLit" && _v.value === ""
                  ? acc
                  : _v._tag === "IPLit"
                    ? (({ value: v }) =>
                        _tuple(
                          _push(
                            done,
                            _Option_mapOr(
                              unsupported("interpolation (import missing)", sp) as Result<
                                number[],
                                HookErr[]
                              >,
                              (c: number[]) => Ok(c) as Result<number[], HookErr[]>,
                              strConst(ctx, v),
                            ),
                          ),
                          i,
                        ))(_v)
                    : _v._tag === "IPExpr"
                      ? (({ expr: e }) =>
                          _tuple(
                            _push(
                              done,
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
                              ) as Result<number[], HookErr[]>,
                            ),
                            i + 1,
                          ))(_v)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(p))(acc),
          _tuple([] as Result<number[], HookErr[]>[], 0),
        ),
      ),
    genSeq(ctx, interpExprs(parts), extra),
  );
const genRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = _Map_get(name, ctx.scope);
  switch ($match._tag) {
    case "Some": {
      const { value: l } = $match;
      return Ok({ code: concat([32], uleb(l.slot)), rep: l.rep, extra: extra }) as Result<
        WasmGen,
        HookErr[]
      >;
    }
    case "None": {
      return genTopRef(ctx, name, extra, sp);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genTopRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> =>
  ((_v) =>
    _v._tag === "Some" &&
    (({ value: c }) =>
      length(c.fields) === 0 && !_Map_has(name, ctx.globals) && !_Map_has(name, ctx.fns))(_v)
      ? (({ value: c }) => Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, HookErr[]>)(_v)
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
                  Ok({ code: globalGet(g), rep: g.rep, extra: extra }) as Result<
                    WasmGen,
                    HookErr[]
                  >)(
                  _v as [
                    Extract<[Option<WasmFn>, Option<WasmGlobal>][0], { _tag: "None" }>,
                    Extract<[Option<WasmFn>, Option<WasmGlobal>][1], { _tag: "Some" }>,
                  ],
                )
              : _Set_has(name, ctx.failed)
                ? (Err([] as HookErr[]) as Result<WasmGen, HookErr[]>)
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
                    ? (preludePi(extra) as Result<WasmGen, HookErr[]>)
                    : (unrefd(name, sp) as Result<WasmGen, HookErr[]>))(
          _tuple(_Map_get(name, ctx.fns), _Map_get(name, ctx.globals)),
        ))(ctorAt(ctx, name, repAt(ctx, sp)));
const genPreludeRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> =>
  ((_v) =>
    _v._tag === "Some" && (({ value: c }) => length(c.fields) === 0)(_v)
      ? (({ value: c }) => Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, HookErr[]>)(_v)
      : name === "pi"
        ? (preludePi(extra) as Result<WasmGen, HookErr[]>)
        : (unrefd(name, sp) as Result<WasmGen, HookErr[]>))(ctorAt(ctx, name, repAt(ctx, sp)));
const preludePi: <A>(extra: WasmRep[]) => Result<WasmGen, A> = <A>(extra: WasmRep[]) =>
  Ok({ code: concat([68], f64Bytes(pi)), rep: RF64 as WasmRep, extra: extra }) as Result<
    WasmGen,
    A
  >;
const unrefd: <A>(name: string, sp: SpanAt) => Result<A, HookErr[]> = _curry(
  2,
  <A>(name: string, sp: SpanAt) =>
    unsupported(
      `reference to '${name}' (only locals, top-level names of the program and nullary constructors)`,
      sp,
    ) as Result<A, HookErr[]>,
);
const gen$ = (ctx: WasmCtx, e: Expr, extra: WasmRep[]): Result<WasmGen, HookErr[]> =>
  ((_v) =>
    _v._tag === "ENum"
      ? (({ value: v }) =>
          Ok({ code: concat([68], f64Bytes(v)), rep: RF64 as WasmRep, extra: extra }) as Result<
            WasmGen,
            HookErr[]
          >)(_v)
      : _v._tag === "EBool"
        ? (({ value: v }) =>
            Ok({ code: [65, v ? 1 : 0], rep: RI32 as WasmRep, extra: extra }) as Result<
              WasmGen,
              HookErr[]
            >)(_v)
        : _v._tag === "EUnit"
          ? (Ok({ code: [65, 0], rep: RUnit as WasmRep, extra: extra }) as Result<
              WasmGen,
              HookErr[]
            >)
          : _v._tag === "EStr"
            ? (({ value: v, span: sp }) =>
                _Option_match(
                  strConst(ctx, v),
                  () =>
                    unsupported("string literal (import missing)", sp) as Result<
                      WasmGen,
                      HookErr[]
                    >,
                  (c) =>
                    Ok({ code: c, rep: RStr as WasmRep, extra: extra }) as Result<
                      WasmGen,
                      HookErr[]
                    >,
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
                                _v as Extract<Option<[number, WasmInline]>, { _tag: "Some" }> & {
                                  value: [
                                    Extract<
                                      Option<[number, WasmInline]>,
                                      { _tag: "Some" }
                                    >["value"][0],
                                    Extract<
                                      Extract<
                                        Option<[number, WasmInline]>,
                                        { _tag: "Some" }
                                      >["value"][1],
                                      { _tag: "InlineOp" }
                                    >,
                                  ];
                                },
                              )
                                ? (({ value: [n, { op }] }) => genOp(ctx, op, args, extra, sp))(
                                    _v as Extract<
                                      Option<[number, WasmInline]>,
                                      { _tag: "Some" }
                                    > & {
                                      value: [
                                        Extract<
                                          Option<[number, WasmInline]>,
                                          { _tag: "Some" }
                                        >["value"][0],
                                        Extract<
                                          Extract<
                                            Option<[number, WasmInline]>,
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
                                      _v as Extract<
                                        Option<[number, WasmInline]>,
                                        { _tag: "Some" }
                                      > & {
                                        value: [
                                          Extract<
                                            Option<[number, WasmInline]>,
                                            { _tag: "Some" }
                                          >["value"][0],
                                          Extract<
                                            Extract<
                                              Option<[number, WasmInline]>,
                                              { _tag: "Some" }
                                            >["value"][1],
                                            { _tag: "InlineCall" }
                                          >,
                                        ];
                                      },
                                    )
                                  ? (({ value: [n, { to }] }) =>
                                      gen$(
                                        ctx,
                                        Ast.ECall(
                                          Ast.ERef(to, rsp),
                                          args,
                                          None as Option<string>,
                                          sp,
                                        ),
                                        extra,
                                      ))(
                                      _v as Extract<
                                        Option<[number, WasmInline]>,
                                        { _tag: "Some" }
                                      > & {
                                        value: [
                                          Extract<
                                            Option<[number, WasmInline]>,
                                            { _tag: "Some" }
                                          >["value"][0],
                                          Extract<
                                            Extract<
                                              Option<[number, WasmInline]>,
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
                              ) as Result<WasmGen, HookErr[]>)(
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
                                  gen$({ ...ctx, tail: false }, fn, extra),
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
                                  gen$(ctx, pipeCall(left, right, fast, sp), extra))(_v)
                              : _v._tag === "ETernary"
                                ? (({ cond: c, thenE: t, elseE: f, span: sp }) =>
                                    ((branch: WasmCtx) =>
                                      ((gc: Result<WasmGen, HookErr[]>) =>
                                        ((gt: Result<WasmGen, HookErr[]>) =>
                                          ((gf: Result<WasmGen, HookErr[]>) =>
                                            ((_v) =>
                                              _v[0]._tag === "Ok" &&
                                              _v[1]._tag === "Ok" &&
                                              _v[2]._tag === "Ok"
                                                ? (([{ value: a }, { value: b }, { value: d }]) =>
                                                    ((rep: WasmRep) =>
                                                      ((box: (a: WasmGen) => WasmGen) =>
                                                        ((b1: WasmGen) =>
                                                          ((d1: WasmGen) =>
                                                            Ok({
                                                              code: concat(
                                                                a.code,
                                                                block(
                                                                  4,
                                                                  rep,
                                                                  concat(
                                                                    concat(b1.code, [5]),
                                                                    d1.code,
                                                                  ),
                                                                ),
                                                              ),
                                                              rep: rep,
                                                              extra: d1.extra,
                                                            }) as Result<WasmGen, HookErr[]>)(
                                                            box({ ...d, extra: b1.extra }),
                                                          ))(box({ ...b, extra: d.extra })))(
                                                        (g: WasmGen) =>
                                                          rep._tag === "RStr"
                                                            ? fitTo$(ctx, g, rep)
                                                            : g,
                                                      ))(branchRep(ctx, [b.rep, d.rep], sp)))(
                                                    _v as [
                                                      Extract<
                                                        [
                                                          Result<WasmGen, HookErr[]>,
                                                          Result<WasmGen, HookErr[]>,
                                                          Result<WasmGen, HookErr[]>,
                                                        ][0],
                                                        { _tag: "Ok" }
                                                      >,
                                                      Extract<
                                                        [
                                                          Result<WasmGen, HookErr[]>,
                                                          Result<WasmGen, HookErr[]>,
                                                          Result<WasmGen, HookErr[]>,
                                                        ][1],
                                                        { _tag: "Ok" }
                                                      >,
                                                      Extract<
                                                        [
                                                          Result<WasmGen, HookErr[]>,
                                                          Result<WasmGen, HookErr[]>,
                                                          Result<WasmGen, HookErr[]>,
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
                                                  ) as Result<WasmGen, HookErr[]>))(
                                              _tuple(gc, gt, gf),
                                            ))(gen$(branch, f, extraOr(gt, extraOr(gc, extra)))))(
                                          gen$(branch, t, extraOr(gc, extra)),
                                        ))(genCond(ctx, c, extra)))({
                                      ...ctx,
                                      depth: ctx.depth + 1,
                                    }))(_v)
                                : _v._tag === "ELetIn"
                                  ? (({ name, nameSpan, annot, value, body }) =>
                                      ((gv: Result<WasmGen, HookErr[]>) =>
                                        ((ve: WasmRep[]) =>
                                          ((rep: WasmRep) =>
                                            ((slot: number) =>
                                              ((gb: Result<WasmGen, HookErr[]>) =>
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
                                                gen$(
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
                                              ? fitTo$(ctx, g, repAt(ctx, nameSpan))
                                              : g,
                                          gen$({ ...ctx, tail: false }, value, extra),
                                        ),
                                      ))(_v)
                                  : _v._tag === "EDo"
                                    ? (({ exprs: es, span: sp }) =>
                                        _Option_match(
                                          _Array_get(length(es) - 1, es),
                                          () =>
                                            unsupported("empty do block", sp) as Result<
                                              WasmGen,
                                              HookErr[]
                                            >,
                                          (last) => {
                                            const gs: Result<WasmSeq, HookErr[]> = genSeq(
                                              ctx,
                                              _Array_take(length(es) - 1, es),
                                              extra,
                                            );
                                            const gl: Result<WasmGen, HookErr[]> = gen$(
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
                                                            }) as Result<WasmGen, HookErr[]>)(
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
                                                            }) as Result<WasmGen, HookErr[]>)
                                                          : _v._tag === "None"
                                                            ? (unsupported(
                                                                `field access '.${name}'`,
                                                                sp,
                                                              ) as Result<WasmGen, HookErr[]>)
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
                                                  gen$({ ...ctx, tail: false }, target, extra),
                                                ))(_v)
                                            : _v._tag === "EMatch"
                                              ? (({ scrutinee: scrut, arms, span: sp }) =>
                                                  genMatch(ctx, scrut, arms, extra, sp))(_v)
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
                                                          ) as Result<WasmGen, HookErr[]>,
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
                                                      ) as Result<WasmGen, HookErr[]>)(_v))(e);
export const gen: _Curry<
  [ctx: WasmCtx, e: Expr, extra: WasmRep[]],
  Result<WasmGen, HookErr[]>
> = _curry(3, gen$);
export const ctxOf: <Y>(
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
