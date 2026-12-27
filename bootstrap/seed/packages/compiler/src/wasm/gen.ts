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
  WasmPlan,
  WasmSeq,
  WasmXPos,
} from "./context";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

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
  _Array_range,
  _Array_reverse,
  _Array_some,
  _Array_take,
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
  _Result_flatMap,
  _Result_map,
  _Result_match,
  _Set_has,
  _Str_startsWith,
  _curry,
  _done,
  _push,
  _pushAll,
  _recur,
  _tuple,
  concat,
  eq,
  filter,
  gt,
  length,
  map,
  pi,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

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
import { isColl, allSome, setLabel, mapLabel, jsUnion, recKey, tupleFields, repKey } from "./keys";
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
import {
  EqRecord,
  EqArray,
  EqVariant,
  eqShape,
  numHash,
  strHash,
  structHash,
  comparedRep,
} from "./compare";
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
  <A, B, C, D>(ra: Result<A, B[]>, rb: Result<C, B[]>, build: (a: A, b: C) => D) => {
    const $match = _tuple(ra, rb);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Ok" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "Ok"
    ) {
      const [{ value: a }, { value: b }] = $match as [
        Extract<[Result<A, B[]>, Result<C, B[]>][0], { _tag: "Ok" }>,
        Extract<[Result<A, B[]>, Result<C, B[]>][1], { _tag: "Ok" }>,
      ];
      return Ok(build(a, b)) as Result<D, B[]>;
    }
    return Err(concat(errsOf(ra), errsOf(rb))) as Result<D, B[]>;
  },
);
const setAll: (slots: number[]) => number[] = (slots: number[]) =>
  _Array_flatMap((s: number) => concat([33], uleb(s)), _Array_reverse(slots));
const genSeq = (ctx: WasmCtx, es: Expr[], extra0: WasmRep[]): Result<WasmSeq, HookErr[]> => {
  const inner: WasmCtx = { ...ctx, tail: false };
  return (([seq, errs]: [WasmSeq, HookErr[]]) => {
    const $match = errs;
    if ($match.length === 0) {
      return Ok(seq) as Result<WasmSeq, HookErr[]>;
    }
    return Err(errs) as Result<WasmSeq, HookErr[]>;
  })(
    es.reduce(
      (acc: [WasmSeq, HookErr[]], e: Expr) => {
        const [s, errs] = acc;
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
      },
      _tuple({ codes: [] as number[][], reps: [] as WasmRep[], extra: extra0 }, [] as HookErr[]),
    ),
  );
};
const binOp = (name: string, rep: WasmRep): Option<[number, WasmRep]> => {
  const $match = _tuple(name, rep);
  if ($match[0] === "add" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(160, RF64 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "sub" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(161, RF64 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "mul" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(162, RF64 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "div" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(163, RF64 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "lt" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(99, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "gt" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(100, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "lte" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(101, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "gte" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(102, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "eq" && typeof $match[1] === "object" && $match[1]._tag === "RF64") {
    return Some(_tuple(97, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "eq" && typeof $match[1] === "object" && $match[1]._tag === "RI32") {
    return Some(_tuple(70, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  if ($match[0] === "eq" && typeof $match[1] === "object" && $match[1]._tag === "RUnit") {
    return Some(_tuple(70, RI32 as WasmRep)) as Option<[number, WasmRep]>;
  }
  return None as Option<[number, WasmRep]>;
};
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
  const $match = _tuple(_Map_get(a.idx, ctx.names), nameAt(3), nameAt(4));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some" &&
    typeof $match[2] === "object" &&
    $match[2]._tag === "Some"
  ) {
    const [{ value: k }, { value: h }, { value: g }] = $match as [
      Extract<[Option<string>, Option<string>, Option<string>][0], { _tag: "Some" }>,
      Extract<[Option<string>, Option<string>, Option<string>][1], { _tag: "Some" }>,
      Extract<[Option<string>, Option<string>, Option<string>][2], { _tag: "Some" }>,
    ];
    const $match$ = _Map_get(
      `{${label}:${k},${label}Count:number,${label}Fill:number,${label}Idx:${h},${label}Log:${g}}`,
      ctx.recs,
    );
    switch ($match$._tag) {
      case "Some": {
        const { value: r } = $match$;
        return Ok({
          code: concat(code, structNew(r.idx)),
          rep: RRef(r.idx),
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
  }
  return unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>;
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
      const $match$ = _Array_head(r.fields);
      if (
        typeof $match$ === "object" &&
        $match$._tag === "Some" &&
        typeof $match$.value === "object" &&
        $match$.value._tag === "RRef"
      ) {
        const {
          value: { base: ai },
        } = $match$ as Extract<Option<WasmRep>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
        };
        const slot: number = ctx.base + length(extra);
        const count: number[] = concat(concat(get(slot), structGet(r.idx, 1)), [171]);
        return Ok({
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
                                  concat(code, rootCall(collRoots(_Map_values(ctx.fns)), r.idx)),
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
        }) as Result<WasmGen, HookErr[]>;
      }
      return unsupported("type of this Set or Map", sp) as Result<WasmGen, HookErr[]>;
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
        _curry(2, (acc: Result<Expr[], Expr>[], el: SeqElem) => {
          const $match$ = _tuple(el, _Array_get(length(acc) - 1, acc));
          if (
            typeof $match$[0] === "object" &&
            $match$[0]._tag === "SEExpr" &&
            typeof $match$[1] === "object" &&
            $match$[1]._tag === "Some" &&
            typeof $match$[1].value === "object" &&
            $match$[1].value._tag === "Ok"
          ) {
            const [
              { expr: x },
              {
                value: { value: run },
              },
            ] = $match$ as [
              Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SEExpr" }>,
              Extract<[SeqElem, Option<Result<Expr[], Expr>>][1], { _tag: "Some" }> & {
                value: Extract<
                  Extract<[SeqElem, Option<Result<Expr[], Expr>>][1], { _tag: "Some" }>["value"],
                  { _tag: "Ok" }
                >;
              },
            ];
            if (length(run) < maxFixed) {
              return concat(_Array_take(length(acc) - 1, acc), [
                Ok(concat(run, [x])) as Result<Expr[], Expr>,
              ]);
            }
          }
          if (typeof $match$[0] === "object" && $match$[0]._tag === "SEExpr") {
            const [{ expr: x }] = $match$ as [
              Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SEExpr" }>,
              [SeqElem, Option<Result<Expr[], Expr>>][1],
            ];
            return concat(acc, [Ok([x]) as Result<Expr[], Expr>]);
          }
          if (typeof $match$[0] === "object" && $match$[0]._tag === "SESpread") {
            const [{ expr: x }] = $match$ as [
              Extract<[SeqElem, Option<Result<Expr[], Expr>>][0], { _tag: "SESpread" }>,
              [SeqElem, Option<Result<Expr[], Expr>>][1],
            ];
            return concat(acc, [Err(x) as Result<Expr[], Expr>]);
          }
          throw new Error("non-exhaustive match");
        }),
        [] as Result<Expr[], Expr>[],
        elems,
      );
      const inner: WasmCtx = { ...ctx, tail: false };
      const spread: (a: Expr, b: WasmRep[]) => Result<WasmGen, HookErr[]> = (
        x: Expr,
        ex: WasmRep[],
      ) =>
        _Result_flatMap(
          (g: WasmGen) =>
            _Result_flatMap(
              (s: WasmGen) => fitAt$(ctx, s, RRef(a.idx), sp),
              _Option_match(
                collOf(ctx, g.rep),
                () => Ok(g) as Result<WasmGen, HookErr[]>,
                () => unwrapColl(ctx, [g.rep], g.code, g.extra, sp),
              ),
            ),
          gen$(inner, x, ex),
        );
      const one: (a: Result<Expr[], Expr>, b: WasmRep[]) => Result<WasmGen, HookErr[]> = (
        part: Result<Expr[], Expr>,
        ex: WasmRep[],
      ) => {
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
              _Result_flatMap(
                (q: WasmSeq) =>
                  fitArgs(
                    ctx,
                    q,
                    map((_: Expr) => a.elem, xs),
                    sp,
                  ),
                genSeq(inner, xs, ex),
              ),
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
      };
      const $match$ = parts;
      if ($match$.length === 0) {
        return Ok({ code: arrNewFixed(a.idx, 0), rep: RRef(a.idx), extra: extra }) as Result<
          WasmGen,
          HookErr[]
        >;
      }
      if ($match$.length === 1 && typeof $match$[0] === "object" && $match$[0]._tag === "Err") {
        const [{ error: x }] = $match$ as [
          Extract<Result<Expr[], Expr>[][number], { _tag: "Err" }>,
        ];
        return _Result_flatMap(
          (g: WasmGen) =>
            Ok(concatArrs(ctx, a, g.code, arrNewFixed(a.idx, 0), g.extra)) as Result<
              WasmGen,
              HookErr[]
            >,
          spread(x, extra),
        );
      }
      if ($match$.length >= 1) {
        const [first, ...rest] = $match$;
        return _Result_flatMap(
          (g0: WasmGen) =>
            reduce(
              _curry(2, (acc: Result<WasmGen, HookErr[]>, part: Result<Expr[], Expr>) =>
                _Result_flatMap(
                  (g: WasmGen) =>
                    _Result_flatMap(
                      (h: WasmGen) =>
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
        );
      }
      throw new Error("non-exhaustive match");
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
  const $match = _tuple(name, s.codes, firstArr);
  if ($match[0] === "__wasm_len" && $match[1].length === 1) {
    const [, [xs]] = $match;
    return Ok({
      code: concat(concat(xs, arrLen), toF64),
      rep: RF64 as WasmRep,
      extra: s.extra,
    }) as Result<WasmGen, HookErr[]>;
  }
  if (
    $match[0] === "__wasm_at" &&
    $match[1].length === 2 &&
    typeof $match[2] === "object" &&
    $match[2]._tag === "Some"
  ) {
    const [, [xs, i], { value: a }] = $match as [
      [string, number[][], Option<WasmArr>][0],
      [string, number[][], Option<WasmArr>][1],
      Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
    ];
    return Ok({
      code: concat(concat(concat(xs, i), toI32), arrGet(a)),
      rep: a.elem,
      extra: s.extra,
    }) as Result<WasmGen, HookErr[]>;
  }
  if (
    $match[0] === "__wasm_setOf" &&
    $match[1].length === 5 &&
    typeof $match[2] === "object" &&
    $match[2]._tag === "Some"
  ) {
    const [, [xs, n, f, ix, log], { value: a }] = $match as [
      [string, number[][], Option<WasmArr>][0],
      [string, number[][], Option<WasmArr>][1],
      Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
    ];
    return wrapColl(ctx, setLabel, a, concat(concat(concat(concat(xs, n), f), ix), log), s, sp);
  }
  if (
    $match[0] === "__wasm_mapOf" &&
    $match[1].length === 5 &&
    typeof $match[2] === "object" &&
    $match[2]._tag === "Some"
  ) {
    const [, [xs, n, f, ix, log], { value: a }] = $match as [
      [string, number[][], Option<WasmArr>][0],
      [string, number[][], Option<WasmArr>][1],
      Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
    ];
    return wrapColl(ctx, mapLabel, a, concat(concat(concat(concat(xs, n), f), ix), log), s, sp);
  }
  if ($match[0] === "__wasm_setRaw" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 0, sp);
  }
  if ($match[0] === "__wasm_mapRaw" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 0, sp);
  }
  if ($match[0] === "__wasm_setCount" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 1, sp);
  }
  if ($match[0] === "__wasm_mapCount" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 1, sp);
  }
  if ($match[0] === "__wasm_setFill" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 2, sp);
  }
  if ($match[0] === "__wasm_mapFill" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 2, sp);
  }
  if ($match[0] === "__wasm_setIdx" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 3, sp);
  }
  if ($match[0] === "__wasm_mapIdx" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 3, sp);
  }
  if ($match[0] === "__wasm_setLog" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 4, sp);
  }
  if ($match[0] === "__wasm_mapLog" && $match[1].length === 1) {
    const [, [m]] = $match;
    return unwrapField(ctx, s, m, 4, sp);
  }
  if ($match[0] === "__wasm_setRelink" && $match[1].length === 2) {
    const [, [m, xs]] = $match;
    return relink(ctx, s, m, xs, slot, sp);
  }
  if ($match[0] === "__wasm_mapRelink" && $match[1].length === 2) {
    const [, [m, xs]] = $match;
    return relink(ctx, s, m, xs, slot, sp);
  }
  if ($match[0] === "__wasm_hash" && $match[1].length === 1) {
    const [, [x]] = $match;
    const $match$ = _Array_head(s.reps);
    if (
      typeof $match$ === "object" &&
      $match$._tag === "Some" &&
      typeof $match$.value === "object" &&
      $match$.value._tag === "RStr"
    ) {
      const $match$$ = _tuple(
        _Map_get("length", ctx.imports),
        _Map_get("charCodeAt", ctx.imports),
        _Map_get("test", ctx.imports),
      );
      if (
        typeof $match$$[0] === "object" &&
        $match$$[0]._tag === "Some" &&
        typeof $match$$[1] === "object" &&
        $match$$[1]._tag === "Some" &&
        typeof $match$$[2] === "object" &&
        $match$$[2]._tag === "Some"
      ) {
        const [{ value: len }, { value: code }, { value: isStr }] = $match$$ as [
          Extract<[Option<number>, Option<number>, Option<number>][0], { _tag: "Some" }>,
          Extract<[Option<number>, Option<number>, Option<number>][1], { _tag: "Some" }>,
          Extract<[Option<number>, Option<number>, Option<number>][2], { _tag: "Some" }>,
        ];
        return Ok(
          strHash(
            x,
            { len: len, code: code, isStr: isStr, num: _Map_get("numOrZero", ctx.imports) },
            slot,
            s.extra,
          ),
        ) as Result<WasmGen, HookErr[]>;
      }
      return unsupported("string operation 'hash' (import missing)", sp) as Result<
        WasmGen,
        HookErr[]
      >;
    }
    if (
      typeof $match$ === "object" &&
      $match$._tag === "Some" &&
      typeof $match$.value === "object" &&
      $match$.value._tag === "RRef"
    ) {
      const {
        value: { base: i },
      } = $match$ as Extract<Option<WasmRep>, { _tag: "Some" }> & {
        value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
      };
      return Ok(structHash(ctx, i, x, s.extra)) as Result<WasmGen, HookErr[]>;
    }
    {
      const r = $match$;
      return Ok(numHash(r, x, slot, s.extra)) as Result<WasmGen, HookErr[]>;
    }
  }
  if ($match[0] === "__wasm_hashes" && $match[1].length === 1) {
    const [, [x]] = $match;
    const hashes: number = ((_v) =>
      typeof _v === "object" &&
      _v._tag === "Some" &&
      typeof _v.value === "object" &&
      _v.value._tag === "RF64"
        ? 1
        : typeof _v === "object" &&
            _v._tag === "Some" &&
            typeof _v.value === "object" &&
            _v.value._tag === "RI32"
          ? 1
          : typeof _v === "object" &&
              _v._tag === "Some" &&
              typeof _v.value === "object" &&
              _v.value._tag === "RStr"
            ? 1
            : typeof _v === "object" &&
                _v._tag === "Some" &&
                typeof _v.value === "object" &&
                _v.value._tag === "RRef"
              ? (({ value: { base: i } }) =>
                  ((_v) =>
                    typeof _v === "object" && _v._tag === "EqRecord"
                      ? 1
                      : typeof _v === "object" && _v._tag === "EqVariant"
                        ? 1
                        : typeof _v === "object" && _v._tag === "EqArray"
                          ? 1
                          : 0)(eqShape(ctx, i)))(
                  _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<WasmRep>, { _tag: "Some" }>["value"],
                      { _tag: "RRef" }
                    >;
                  },
                )
              : 0)(_Array_head(s.reps));
    return Ok({
      code: concat(x, [26, 65, hashes]),
      rep: RI32 as WasmRep,
      extra: s.extra,
    }) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_setElems" && $match[1].length === 1) {
    const [, [xs]] = $match;
    return unwrapColl(ctx, s.reps, xs, s.extra, sp);
  }
  if ($match[0] === "__wasm_mapEntries" && $match[1].length === 1) {
    const [, [xs]] = $match;
    return unwrapColl(ctx, s.reps, xs, s.extra, sp);
  }
  if ($match[0] === "__wasm_toJs" && $match[1].length === 1) {
    const [, [x]] = $match;
    const $match$ = s.reps;
    if ($match$.length === 1 && typeof $match$[0] === "object" && $match$[0]._tag === "RRef") {
      const [{ base: i }] = $match$ as [Extract<WasmRep[][number], { _tag: "RRef" }>];
      if (_Map_has(i, ctx.tojs)) {
        return Ok({
          code: concat(concat(x, [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.tojs)))),
          rep: RStr as WasmRep,
          extra: s.extra,
        }) as Result<WasmGen, HookErr[]>;
      }
    }
    return unsupported("Task result that does not cross to JS", sp) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_fromJs" && $match[1].length === 1) {
    const [, [x]] = $match;
    const $match$ = repAt(ctx, sp);
    if (typeof $match$ === "object" && $match$._tag === "RRef") {
      const { base: i } = $match$;
      if (_Map_has(i, ctx.froms)) {
        return Ok({
          code: concat(concat(x, [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.froms)))),
          rep: RRef(i),
          extra: s.extra,
        }) as Result<WasmGen, HookErr[]>;
      }
    }
    return unsupported("Task result that does not cross from JS", sp) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_jsTask" && $match[1].length === 1) {
    const [, [c]] = $match;
    const $match$ = _tuple(s.reps, _Map_get("task", ctx.imports));
    if (
      $match$[0].length === 1 &&
      typeof $match$[0][0] === "object" &&
      $match$[0][0]._tag === "RRef" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "Some"
    ) {
      const [[{ base: i }], { value: imp }] = $match$ as [
        [Extract<[WasmRep[], Option<number>][0][number], { _tag: "RRef" }>],
        Extract<[WasmRep[], Option<number>][1], { _tag: "Some" }>,
      ];
      const $match$$ = _Map_get(i, ctx.arrows);
      switch ($match$$._tag) {
        case "Some": {
          const { value: a } = $match$$;
          return Ok({
            code: concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(concat(c, [33]), uleb(slot)), [32]), uleb(slot)),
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
            extra: concat(s.extra, [RRef(i)]),
          }) as Result<WasmGen, HookErr[]>;
        }
        case "None": {
          return unsupported("Task closure", sp) as Result<WasmGen, HookErr[]>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    return unsupported("Task closure", sp) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_fsqrt" && $match[1].length === 1) {
    const [, [x]] = $match;
    return Ok({ code: concat(x, [159]), rep: RF64 as WasmRep, extra: s.extra }) as Result<
      WasmGen,
      HookErr[]
    >;
  }
  if ($match[0] === "__wasm_fmin" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    return Ok({
      code: concat(concat(a, b), [164]),
      rep: RF64 as WasmRep,
      extra: s.extra,
    }) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_fmax" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    return Ok({
      code: concat(concat(a, b), [165]),
      rep: RF64 as WasmRep,
      extra: s.extra,
    }) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_lt" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    const $match$ = s.reps;
    if (
      $match$.length === 2 &&
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "RF64" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "RF64"
    ) {
      return Ok({
        code: concat(concat(a, b), [99]),
        rep: RI32 as WasmRep,
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    if (
      $match$.length === 2 &&
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "RStr" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "RStr"
    ) {
      return strCall(
        ctx,
        _Map_has("compareAny", ctx.imports) ? "compareAny" : "compare",
        concat(a, b),
        [65, 0, 72],
        RI32 as WasmRep,
        s.extra,
        sp,
      );
    }
    if (
      $match$.length === 2 &&
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "RUnit" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "RUnit"
    ) {
      return Ok({
        code: concat(concat(a, b), [73]),
        rep: RI32 as WasmRep,
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    if (
      $match$.length === 2 &&
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "RI32" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "RI32"
    ) {
      return Ok({
        code: concat(concat(a, b), [73]),
        rep: RI32 as WasmRep,
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    if (
      $match$.length === 2 &&
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "RRef" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "RRef"
    ) {
      const [{ base: i }] = $match$ as [
        Extract<WasmRep[][number], { _tag: "RRef" }>,
        Extract<WasmRep[][number], { _tag: "RRef" }>,
      ];
      if (_Map_has(i, ctx.cmps)) {
        return Ok({
          code: concat(
            concat(concat(concat(a, b), [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.cmps)))),
            [65, 0, 72],
          ),
          rep: RI32 as WasmRep,
          extra: s.extra,
        }) as Result<WasmGen, HookErr[]>;
      }
    }
    return unsupported(
      "order on this type (not on functions, or a type that may hold one)",
      sp,
    ) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_eq" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    const $match$ = reduce(join, RNever as WasmRep, s.reps);
    if (typeof $match$ === "object" && $match$._tag === "RF64") {
      return Ok({
        code: concat(concat(a, b), [97]),
        rep: RI32 as WasmRep,
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    if (typeof $match$ === "object" && $match$._tag === "RStr") {
      return strCall(
        ctx,
        _Map_has("eqAny", ctx.imports) ? "eqAny" : "equals",
        concat(a, b),
        [] as number[],
        RI32 as WasmRep,
        s.extra,
        sp,
      );
    }
    if (typeof $match$ === "object" && $match$._tag === "RRef") {
      const { base: i } = $match$;
      if (_Map_has(i, ctx.eqs)) {
        return Ok({
          code: concat(concat(concat(a, b), [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.eqs)))),
          rep: RI32 as WasmRep,
          extra: s.extra,
        }) as Result<WasmGen, HookErr[]>;
      }
    }
    if (typeof $match$ === "object" && $match$._tag === "RRef") {
      return unsupported(
        "equality on this type (not on functions, or a type that may hold one)",
        sp,
      ) as Result<WasmGen, HookErr[]>;
    }
    return Ok({ code: concat(concat(a, b), [70]), rep: RI32 as WasmRep, extra: s.extra }) as Result<
      WasmGen,
      HookErr[]
    >;
  }
  if ($match[0] === "__wasm_keyEq" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    const $match$ = reduce(join, RNever as WasmRep, s.reps);
    if (typeof $match$ === "object" && $match$._tag === "RF64") {
      const both: number[] = concat(get(slot), get(slot + 1));
      return Ok({
        code: concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(concat(a, set(slot)), b), set(slot + 1)), both),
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
        extra: concat(s.extra, [RF64 as WasmRep, RF64 as WasmRep]),
      }) as Result<WasmGen, HookErr[]>;
    }
    if (typeof $match$ === "object" && $match$._tag === "RStr") {
      if (_Map_has("sameKey", ctx.imports)) {
        return strCall(ctx, "sameKey", concat(a, b), [] as number[], RI32 as WasmRep, s.extra, sp);
      }
    }
    return genIntrinsic(ctx, "__wasm_eq", s, sp);
  }
  if ($match[0] === "__wasm_setKey" && $match[1].length === 1) {
    const [, [x]] = $match;
    const rep: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_head(s.reps));
    return rep._tag === "RStr" && _Map_has("storeKey", ctx.imports)
      ? strCall(ctx, "storeKey", x, [] as number[], RStr as WasmRep, s.extra, sp)
      : (Ok({
          code: rep._tag === "RF64" ? concat(concat(concat(x, [68]), f64Bytes(0)), [160]) : x,
          rep: rep,
          extra: s.extra,
        }) as Result<WasmGen, HookErr[]>);
  }
  if ($match[0] === "__wasm_new" && $match[1].length === 1) {
    const [, [n]] = $match;
    const $match$ = arrAt(ctx, sp);
    switch ($match$._tag) {
      case "Some": {
        const { value: a } = $match$;
        return Ok({
          code: concat(concat(n, toI32), arrNewDefault(a.idx)),
          rep: RRef(a.idx),
          extra: s.extra,
        }) as Result<WasmGen, HookErr[]>;
      }
      case "None": {
        return unsupported(`array type of '${name}'`, sp) as Result<WasmGen, HookErr[]>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (
    $match[0] === "__wasm_set" &&
    $match[1].length === 3 &&
    typeof $match[2] === "object" &&
    $match[2]._tag === "Some"
  ) {
    const [, [xs, i, v], { value: a }] = $match as [
      [string, number[][], Option<WasmArr>][0],
      [string, number[][], Option<WasmArr>][1],
      Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
    ];
    return Ok({
      code: concat(
        concat(concat(concat(concat(concat(xs, tee(slot)), i), toI32), v), arrSet(a.idx)),
        get(slot),
      ),
      rep: RRef(a.idx),
      extra: concat(s.extra, [RRef(a.idx)]),
    }) as Result<WasmGen, HookErr[]>;
  }
  if (
    $match[0] === "__wasm_copy" &&
    $match[1].length === 5 &&
    typeof $match[2] === "object" &&
    $match[2]._tag === "Some"
  ) {
    const [, [dst, at, src, from, n], { value: a }] = $match as [
      [string, number[][], Option<WasmArr>][0],
      [string, number[][], Option<WasmArr>][1],
      Extract<[string, number[][], Option<WasmArr>][2], { _tag: "Some" }>,
    ];
    return Ok({
      code: concat(
        concat(
          concat(
            concat(
              concat(
                concat(concat(concat(concat(concat(dst, tee(slot)), at), toI32), src), from),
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
      extra: concat(s.extra, [RRef(a.idx)]),
    }) as Result<WasmGen, HookErr[]>;
  }
  if ($match[0] === "__wasm_strLen" && $match[1].length === 1) {
    const [, [x]] = $match;
    return strCall(ctx, "length", x, toF64, RF64 as WasmRep, s.extra, sp);
  }
  if ($match[0] === "__wasm_strCode" && $match[1].length === 2) {
    const [, [x, i]] = $match;
    return strCall(
      ctx,
      "charCodeAt",
      concat(concat(x, i), toI32),
      toF64,
      RF64 as WasmRep,
      s.extra,
      sp,
    );
  }
  if ($match[0] === "__wasm_strSub" && $match[1].length === 3) {
    const [, [x, a, b]] = $match;
    return strCall(
      ctx,
      "substring",
      concat(concat(concat(concat(x, a), toI32), b), toI32),
      [] as number[],
      RStr as WasmRep,
      s.extra,
      sp,
    );
  }
  if ($match[0] === "__wasm_strFrom" && $match[1].length === 1) {
    const [, [n]] = $match;
    return strCall(
      ctx,
      "fromCharCode",
      concat(n, toI32),
      [] as number[],
      RStr as WasmRep,
      s.extra,
      sp,
    );
  }
  return unsupported(`intrinsic '${name}'`, sp) as Result<WasmGen, HookErr[]>;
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
const genericFieldCall = (
  ctx: WasmCtx,
  name: string,
  label: string,
  s: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const found: Option<[number, number, WasmRep]> = ((_v) =>
    typeof _v === "object" &&
    _v._tag === "Some" &&
    typeof _v.value === "object" &&
    _v.value._tag === "RRef"
      ? (({ value: { base: i } }) =>
          _Option_flatMap(
            (rec: WasmRec) =>
              _Option_flatMap(
                (jl: [number, string]) => {
                  const [j, ,] = jl;
                  return _Option_map(
                    (rep: WasmRep) => _tuple(i, j, rep),
                    _Array_get(j, rec.fields),
                  );
                },
                _Array_find((jl: [number, string]) => {
                  const [, l] = jl;
                  return l === label;
                }, indexed(rec.labels)),
              ),
            _Option_flatMap((k: string) => _Map_get(k, ctx.recs), _Map_get(i, ctx.names)),
          ))(
          _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
          },
        )
      : (None as Option<[number, number, WasmRep]>))(_Array_head(s.reps));
  const $match = _tuple(found, s.codes);
  {
    if (_Array_contains(RNever as WasmRep, s.reps)) {
      return Ok({
        code: concat(flat(s.codes), [0]),
        rep: RNever as WasmRep,
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "Some" && $match[1].length === 1) {
    const [
      {
        value: [i, j, rep],
      },
      [rcv],
    ] = $match as [
      Extract<[Option<[number, number, WasmRep]>, number[][]][0], { _tag: "Some" }>,
      [Option<[number, number, WasmRep]>, number[][]][1],
    ];
    return Ok({ code: concat(rcv, structGet(i, j)), rep: rep, extra: s.extra }) as Result<
      WasmGen,
      HookErr[]
    >;
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "Some" && $match[1].length === 2) {
    const [
      {
        value: [i, j, rep],
      },
    ] = $match as [
      Extract<[Option<[number, number, WasmRep]>, number[][]][0], { _tag: "Some" }>,
      [Option<[number, number, WasmRep]>, number[][]][1],
    ];
    return _Result_flatMap(
      (fit: WasmSeq) =>
        Ok({
          code: concat(
            concat(concat(concat(flat(fit.codes), [251, 5]), uleb(i)), uleb(j)),
            [65, 0],
          ),
          rep: RUnit as WasmRep,
          extra: fit.extra,
        }) as Result<WasmGen, HookErr[]>,
      fitArgs(ctx, s, [RRef(i), rep], sp),
    );
  }
  return unsupported(`extern '${name}' on a record without the field '${label}'`, sp) as Result<
    WasmGen,
    HookErr[]
  >;
};
const usesCopy: <A>(
  x: { params: WasmXPos[]; call: number[]; result: WasmXPos } & A,
  s: WasmSeq,
) => boolean = _curry(
  2,
  <A>(x: { params: WasmXPos[]; call: number[]; result: WasmXPos } & A, s: WasmSeq) => {
    const copied: (a: number) => boolean = (i: number) => {
      const $match = _tuple(_Array_get(i, x.params), _Array_get(i, s.reps));
      if (
        typeof $match[0] === "object" &&
        $match[0]._tag === "Some" &&
        typeof $match[0].value === "object" &&
        $match[0].value._tag === "XRep" &&
        typeof $match[1] === "object" &&
        $match[1]._tag === "Some"
      ) {
        const [
          {
            value: { rep: want },
          },
          { value: got },
        ] = $match as [
          Extract<[Option<WasmXPos>, Option<WasmRep>][0], { _tag: "Some" }> & {
            value: Extract<
              Extract<[Option<WasmXPos>, Option<WasmRep>][0], { _tag: "Some" }>["value"],
              { _tag: "XRep" }
            >;
          },
          Extract<[Option<WasmXPos>, Option<WasmRep>][1], { _tag: "Some" }>,
        ];
        return isRef(got) && isRef(want) && !eq(got, want);
      }
      return false;
    };
    const $match = x.call;
    if ($match.length >= 2 && $match[0] === 251 && $match[1] === 5) {
      return copied(0) || copied(1);
    }
    if ($match.length >= 2 && $match[0] === 251 && $match[1] === 2) {
      return (
        copied(0) &&
        ((_v) =>
          typeof _v === "object" && _v._tag === "XRep" ? (({ rep: r }) => isRef(r))(_v) : false)(
          x.result,
        )
      );
    }
    return false;
  },
);
const externCall = (
  ctx: WasmCtx,
  name: string,
  s0: WasmSeq,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = _Map_get(name, ctx.externs);
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value.field === "object" &&
    $match.value.field._tag === "Some"
  ) {
    const {
      value: {
        field: { value: label },
        params,
      },
    } = $match as Extract<Option<WasmExtern>, { _tag: "Some" }> & {
      value: Extract<Option<WasmExtern>, { _tag: "Some" }>["value"] & {
        field: Extract<
          Extract<Option<WasmExtern>, { _tag: "Some" }>["value"]["field"],
          { _tag: "Some" }
        >;
      };
    };
    if (length(s0.codes) === length(params)) {
      return genericFieldCall(ctx, name, label, s0, sp);
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: x } = $match;
    if (usesCopy(x, s0)) {
      return unsupported(
        `extern '${name}' that gets or sets a record field through a copy, because the types differ`,
        sp,
      ) as Result<WasmGen, HookErr[]>;
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: x } = $match;
    if (length(s0.codes) === length(x.params)) {
      return _Result_flatMap(
        (s: WasmSeq) =>
          (() => {
            const host: (a: string, b: number[]) => Result<number[], HookErr[]> = (
              n: string,
              code: number[],
            ) => {
              const $match$ = _Map_get(n, ctx.imports);
              switch ($match$._tag) {
                case "Some": {
                  const { value: i } = $match$;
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
            };
            const toJs: (a: WasmRep, b: number[]) => Result<number[], HookErr[]> = (
              r: WasmRep,
              c: number[],
            ) => {
              const $match$ = r;
              if (typeof $match$ === "object" && $match$._tag === "RF64") {
                return host("boxNum", c);
              }
              if (typeof $match$ === "object" && $match$._tag === "RI32") {
                return host("boxBool", c);
              }
              if (typeof $match$ === "object" && $match$._tag === "RUnit") {
                return host("unit", concat(c, [26]));
              }
              if (typeof $match$ === "object" && $match$._tag === "RStr") {
                return Ok(c) as Result<number[], HookErr[]>;
              }
              if (typeof $match$ === "object" && $match$._tag === "RRef") {
                const { base: i } = $match$;
                if (_Map_has(i, ctx.tojs)) {
                  return Ok(
                    concat(concat(c, [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.tojs)))),
                  ) as Result<number[], HookErr[]>;
                }
              }
              return unsupported(
                `extern '${name}' with a type variable at a struct type`,
                sp,
              ) as Result<number[], HookErr[]>;
            };
            return _Result_flatMap(
              (codes: number[][]) =>
                ((call: number[]) =>
                  _Result_flatMap(
                    (out: { code: number[]; rep: WasmRep }) =>
                      Ok({ code: out.code, rep: out.rep, extra: s.extra }) as Result<
                        WasmGen,
                        HookErr[]
                      >,
                    ((_v) =>
                      typeof _v === "object" && _v._tag === "XRep"
                        ? (({ rep: r }) =>
                            Ok({ code: concat(call, x.back), rep: r }) as Result<
                              { code: number[]; rep: WasmRep },
                              HookErr[]
                            >)(_v)
                        : typeof _v === "object" && _v._tag === "XUnit"
                          ? (Ok({ code: concat(call, [65, 0]), rep: RUnit as WasmRep }) as Result<
                              { code: number[]; rep: WasmRep },
                              HookErr[]
                            >)
                          : typeof _v === "object" && _v._tag === "XAny"
                            ? ((_v) =>
                                typeof _v === "object" && _v._tag === "RUnit"
                                  ? (Ok({
                                      code: concat(call, [26, 65, 0]),
                                      rep: RUnit as WasmRep,
                                    }) as Result<{ code: number[]; rep: WasmRep }, HookErr[]>)
                                  : typeof _v === "object" && _v._tag === "RF64"
                                    ? _Result_map(
                                        (c: number[]) => ({ code: c, rep: RF64 as WasmRep }),
                                        host("unboxNum", call),
                                      )
                                    : typeof _v === "object" && _v._tag === "RI32"
                                      ? _Result_map(
                                          (c: number[]) => ({ code: c, rep: RI32 as WasmRep }),
                                          host("unboxBool", call),
                                        )
                                      : typeof _v === "object" && _v._tag === "RStr"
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
                map((jc: [number, number[]]) => {
                  const [j, c] = jc;
                  const $match$ = _tuple(_Array_get(j, x.params), _Array_get(j, s.reps));
                  if (
                    typeof $match$[0] === "object" &&
                    $match$[0]._tag === "Some" &&
                    typeof $match$[0].value === "object" &&
                    $match$[0].value._tag === "XUnit"
                  ) {
                    return Ok(concat(c, [26])) as Result<number[], HookErr[]>;
                  }
                  if (
                    typeof $match$[0] === "object" &&
                    $match$[0]._tag === "Some" &&
                    typeof $match$[0].value === "object" &&
                    $match$[0].value._tag === "XAny" &&
                    typeof $match$[1] === "object" &&
                    $match$[1]._tag === "Some"
                  ) {
                    const [, { value: r }] = $match$ as [
                      Extract<[Option<WasmXPos>, Option<WasmRep>][0], { _tag: "Some" }> & {
                        value: Extract<
                          Extract<
                            [Option<WasmXPos>, Option<WasmRep>][0],
                            { _tag: "Some" }
                          >["value"],
                          { _tag: "XAny" }
                        >;
                      },
                      Extract<[Option<WasmXPos>, Option<WasmRep>][1], { _tag: "Some" }>,
                    ];
                    return toJs(r, c);
                  }
                  return Ok(
                    concat(c, _Option_unwrapOr([] as number[], _Array_get(j, x.args))),
                  ) as Result<number[], HookErr[]>;
                }, indexed(s.codes)),
              ),
            );
          })(),
        fitArgs(
          ctx,
          s0,
          map(([j, p]: [number, WasmXPos]) => {
            const $match$ = p;
            switch ($match$._tag) {
              case "XRep": {
                const { rep: r } = $match$;
                return r;
              }
              default: {
                return _Option_unwrapOr(RNever as WasmRep, _Array_get(j, s0.reps));
              }
            }
          }, indexed(x.params)),
          sp,
        ),
      );
    }
  }
  return unsupported(`partial application of extern '${name}'`, sp) as Result<WasmGen, HookErr[]>;
};
const genJsArr = (
  ctx: WasmCtx,
  kids: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const host: (a: string) => Option<number[]> = (n: string) =>
    _Option_map((i: number) => concat([16], uleb(i)), _Map_get(n, ctx.imports));
  const conv: (a: WasmRep, b: number[]) => Option<number[]> = (r: WasmRep, c: number[]) => {
    const $match = r;
    if (typeof $match === "object" && $match._tag === "RF64") {
      return _Option_map((h: number[]) => concat(c, h), host("boxNum"));
    }
    if (typeof $match === "object" && $match._tag === "RI32") {
      return _Option_map((h: number[]) => concat(c, h), host("boxBool"));
    }
    if (typeof $match === "object" && $match._tag === "RUnit") {
      return _Option_map((h: number[]) => concat(concat(c, [26]), h), host("unit"));
    }
    if (typeof $match === "object" && $match._tag === "RStr") {
      return Some(c) as Option<number[]>;
    }
    if (typeof $match === "object" && $match._tag === "RRef") {
      const { base: i } = $match;
      if (_Map_has(i, ctx.tojs)) {
        return Some(
          concat(concat(c, [16]), uleb(_Option_unwrapOr(0, _Map_get(i, ctx.tojs)))),
        ) as Option<number[]>;
      }
    }
    return None as Option<number[]>;
  };
  return _Result_flatMap(
    (s: WasmSeq) =>
      ((slot: number) => {
        const $match = _tuple(host("arrNew"), host("arrPush"));
        if (
          typeof $match[0] === "object" &&
          $match[0]._tag === "Some" &&
          typeof $match[1] === "object" &&
          $match[1]._tag === "Some"
        ) {
          const [{ value: fresh }, { value: push }] = $match as [
            Extract<[Option<number[]>, Option<number[]>][0], { _tag: "Some" }>,
            Extract<[Option<number[]>, Option<number[]>][1], { _tag: "Some" }>,
          ];
          return _Result_flatMap(
            (pushes: number[][]) =>
              Ok({
                code: concat(concat(concat(fresh, set(slot)), flat(pushes)), get(slot)),
                rep: RStr as WasmRep,
                extra: concat(s.extra, [RStr as WasmRep]),
              }) as Result<WasmGen, HookErr[]>,
            allOk(
              map((jc: [number, number[]]) => {
                const [j, c] = jc;
                const $match$ = conv(_Option_unwrapOr(RNever as WasmRep, _Array_get(j, s.reps)), c);
                switch ($match$._tag) {
                  case "Some": {
                    const { value: x } = $match$;
                    return Ok(concat(concat(get(slot), x), push)) as Result<number[], HookErr[]>;
                  }
                  case "None": {
                    return unsupported("JSX child of this type", sp) as Result<number[], HookErr[]>;
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              }, indexed(s.codes)),
            ),
          );
        }
        return unsupported("JSX children (import missing)", sp) as Result<WasmGen, HookErr[]>;
      })(ctx.base + length(s.extra)),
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
  fsp: SpanAt,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = _tuple(op, args);
  if ($match[0] === "and" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    const ga: Result<WasmGen, HookErr[]> = genCond(ctx, a, extra);
    const gb: Result<WasmGen, HookErr[]> = genCond(
      { ...ctx, depth: ctx.depth + 1 },
      b,
      extraOr(ga, extra),
    );
    return both(
      ga,
      gb,
      _curry(2, (x: WasmGen, y: WasmGen) => ({
        code: concat(concat(concat(x.code, [4, 127]), y.code), [5, 65, 0, 11]),
        rep: RI32 as WasmRep,
        extra: y.extra,
      })),
    );
  }
  if ($match[0] === "or" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    const ga: Result<WasmGen, HookErr[]> = genCond(ctx, a, extra);
    const gb: Result<WasmGen, HookErr[]> = genCond(
      { ...ctx, depth: ctx.depth + 1 },
      b,
      extraOr(ga, extra),
    );
    return both(
      ga,
      gb,
      _curry(2, (x: WasmGen, y: WasmGen) => ({
        code: concat(concat(concat(x.code, [4, 127, 65, 1, 5]), y.code), [11]),
        rep: RI32 as WasmRep,
        extra: y.extra,
      })),
    );
  }
  if ($match[0] === "negate" && $match[1].length === 1) {
    const [, [a]] = $match;
    return _Result_flatMap(
      (ga: WasmGen) =>
        Ok({ code: concat(ga.code, [154]), rep: RF64 as WasmRep, extra: ga.extra }) as Result<
          WasmGen,
          HookErr[]
        >,
      gen$({ ...ctx, tail: false }, a, extra),
    );
  }
  if ($match[0] === "not" && $match[1].length === 1) {
    const [, [a]] = $match;
    return _Result_flatMap(
      (ga: WasmGen) =>
        Ok({ code: concat(ga.code, [69]), rep: RI32 as WasmRep, extra: ga.extra }) as Result<
          WasmGen,
          HookErr[]
        >,
      gen$({ ...ctx, tail: false }, a, extra),
    );
  }
  if ($match[0] === "mod" && $match[1].length === 2) {
    return _Result_flatMap(
      (s: WasmSeq) => {
        const $match$ = _Map_get("floorMod", ctx.rt);
        switch ($match$._tag) {
          case "Some": {
            const { value: f } = $match$;
            return Ok({
              code: concat(flat(s.codes), callOp(ctx, f)),
              rep: RF64 as WasmRep,
              extra: s.extra,
            }) as Result<WasmGen, HookErr[]>;
          }
          case "None": {
            return unsupported("operator 'mod' (runtime helper missing)", sp) as Result<
              WasmGen,
              HookErr[]
            >;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
      genSeq(ctx, args, extra),
    );
  }
  if ($match[0] === "concat" && $match[1].length === 2) {
    return _Result_flatMap(
      (s0: WasmSeq) =>
        _Result_flatMap(
          (s: WasmSeq) =>
            ((rep: WasmRep) => {
              const $match$ = _tuple(s.codes, arrOf(ctx, rep));
              if (
                $match$[0].length === 2 &&
                typeof $match$[1] === "object" &&
                $match$[1]._tag === "Some"
              ) {
                const [[ca, cb], { value: a }] = $match$ as [
                  [number[][], Option<WasmArr>][0],
                  Extract<[number[][], Option<WasmArr>][1], { _tag: "Some" }>,
                ];
                return Ok(concatArrs(ctx, a, ca, cb, s.extra)) as Result<WasmGen, HookErr[]>;
              }
              {
                if (rep._tag === "RStr") {
                  return strCall(
                    ctx,
                    "concat",
                    flat(s.codes),
                    [] as number[],
                    RStr as WasmRep,
                    s.extra,
                    sp,
                  );
                }
              }
              return unsupported("operator 'concat' (only on arrays and strings)", sp) as Result<
                WasmGen,
                HookErr[]
              >;
            })(reduce(join, RNever as WasmRep, s.reps)),
          fitPair(ctx, s0, repAt(ctx, sp), sp),
        ),
      genSeq(ctx, args, extra),
    );
  }
  if ($match[0] === "eq" && $match[1].length === 2) {
    if (comparedRep(fsp, args, ctx.tys, ctx.bases)._tag === "RStr") {
      return _Result_flatMap(
        (s: WasmSeq) =>
          strCall(ctx, "equals", flat(s.codes), [] as number[], RI32 as WasmRep, s.extra, sp),
        genSeq(ctx, args, extra),
      );
    }
  }
  if ($match[0] === "eq" && $match[1].length === 2) {
    if (isRef(comparedRep(fsp, args, ctx.tys, ctx.bases))) {
      return _Result_flatMap(
        (s0: WasmSeq) =>
          ((rep: WasmRep) =>
            _Result_flatMap(
              (s: WasmSeq) => {
                const $match$ = reduce(join, RNever as WasmRep, s.reps);
                if (typeof $match$ === "object" && $match$._tag === "RRef") {
                  const { base: i } = $match$;
                  if (_Map_has(i, ctx.eqs)) {
                    return Ok({
                      code: concat(
                        concat(flat(s.codes), [16]),
                        uleb(_Option_unwrapOr(0, _Map_get(i, ctx.eqs))),
                      ),
                      rep: RI32 as WasmRep,
                      extra: s.extra,
                    }) as Result<WasmGen, HookErr[]>;
                  }
                }
                return unsupported(
                  "operator 'eq' on this type (not on functions, or a type that may hold one)",
                  sp,
                ) as Result<WasmGen, HookErr[]>;
              },
              fitPair(ctx, s0, rep, sp),
            ))(comparedRep(fsp, args, ctx.tys, ctx.bases)),
        genSeq(ctx, args, extra),
      );
    }
  }
  if ($match[1].length === 2) {
    return _Result_flatMap(
      (s: WasmSeq) => {
        const $match$ = binOp(op, orF64(reduce(join, RNever as WasmRep, s.reps)));
        if (typeof $match$ === "object" && $match$._tag === "Some") {
          const {
            value: [code, rep],
          } = $match$ as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>;
          return Ok({ code: concat(flat(s.codes), [code]), rep: rep, extra: s.extra }) as Result<
            WasmGen,
            HookErr[]
          >;
        }
        if (typeof $match$ === "object" && $match$._tag === "None") {
          return unsupported(`operator '${op}'`, sp) as Result<WasmGen, HookErr[]>;
        }
        throw new Error("non-exhaustive match");
      },
      genSeq(ctx, args, extra),
    );
  }
  return unsupported(`operator '${op}'`, sp) as Result<WasmGen, HookErr[]>;
};
const mixedUse = (ctx: WasmCtx, f: string, tag: Option<string>, args: Expr[]): boolean => {
  const prelude: Option<string> = unprelude(f);
  const name: string = _Option_unwrapOr(f, prelude);
  const builtin: boolean =
    _Option_isSome(prelude) || !(isBound(ctx, name) || _Map_has(name, ctx.externs));
  const checked: boolean = eq(tag, Some("op") as Option<string>)
    ? name !== "and" && name !== "or"
    : (name === "compare" || name === "show") && builtin;
  return checked && _Array_some((a: Expr) => mixedAt(ctx, a), args);
};
const genMixed = (
  ctx: WasmCtx,
  name: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const host: (a: string, b: WasmRep) => Result<WasmGen, HookErr[]> = (imp: string, rep) =>
    _Result_flatMap(
      (s: WasmSeq) =>
        _Result_flatMap(
          (q: WasmSeq) => {
            const $match = _Map_get(imp, ctx.imports);
            switch ($match._tag) {
              case "Some": {
                const { value: i } = $match;
                return Ok({
                  code: concat(concat(flat(q.codes), [16]), uleb(i)),
                  rep: rep,
                  extra: q.extra,
                });
              }
              case "None": {
                return unsupported(`'${name}' on a union (import missing)`, sp);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          },
          fitArgs(
            ctx,
            s,
            map((_: Expr) => RStr as WasmRep, args),
            sp,
          ),
        ),
      genSeq(ctx, args, extra),
    );
  const $match = _tuple(name, args);
  if ($match[0] === "eq" && $match[1].length === 2) {
    return host("eqAny", RI32 as WasmRep);
  }
  if ($match[0] === "compare" && $match[1].length === 2) {
    return _Result_map(
      (g: WasmGen) => ({ ...g, code: concat(g.code, [183]), rep: RF64 as WasmRep }),
      host("compareAny", RI32 as WasmRep),
    );
  }
  if ($match[0] === "show" && $match[1].length === 1) {
    return host("show", RStr as WasmRep);
  }
  return unsupported(`'${name}' on a union of more than one base type`, sp) as Result<
    WasmGen,
    HookErr[]
  >;
};
const mixedAt = (ctx: WasmCtx, e: Expr): boolean =>
  _Option_exists(
    (t: Ty) => {
      const $match = t;
      if (typeof $match === "object" && $match._tag === "TyOneOf") {
        const { members: ms } = $match;
        return jsUnion(ms);
      }
      if (
        typeof $match === "object" &&
        $match._tag === "TyCon" &&
        $match.name === "$host" &&
        $match.args.length === 0
      ) {
        return true;
      }
      return false;
    },
    _Map_get(spanKey(exprSpan(e)), ctx.tys),
  );
const isBound = (ctx: WasmCtx, name: string): boolean =>
  _Map_has(name, ctx.scope) ||
  _Map_has(name, ctx.fns) ||
  _Map_has(name, ctx.globals) ||
  _Set_has(name, ctx.failed);
const genCall = (
  ctx: WasmCtx,
  spelled: string,
  fsp: SpanAt,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const s: Result<WasmSeq, HookErr[]> = genSeq(ctx, args, extra);
  const prelude: Option<string> = unprelude(spelled);
  const name: string = _Option_unwrapOr(spelled, prelude);
  const bound: boolean = _Option_isNone(prelude) && isBound(ctx, name);
  const $match = bound ? (None as Option<WasmCtor>) : ctorAt(ctx, name, repAt(ctx, sp));
  if (typeof $match === "object" && $match._tag === "None") {
    if (!bound && _Option_isNone(prelude) && _Map_has(name, ctx.externs)) {
      return _Result_flatMap((ok: WasmSeq) => externCall(ctx, name, ok, sp), s);
    }
  }
  if (typeof $match === "object" && $match._tag === "None") {
    if (!bound && name === "compare" && length(args) === 2) {
      return _Result_flatMap(
        (ok: WasmSeq) => {
          const $match$ = ok.reps;
          if (
            $match$.length === 2 &&
            typeof $match$[0] === "object" &&
            $match$[0]._tag === "RF64" &&
            typeof $match$[1] === "object" &&
            $match$[1]._tag === "RF64"
          ) {
            const slot: number = ctx.base + length(ok.extra);
            const both: number[] = concat(get(slot), get(slot + 1));
            return Ok({
              code: concat(
                concat(
                  concat(
                    concat(concat(concat(flat(ok.codes), set(slot + 1)), set(slot)), both),
                    [100],
                  ),
                  both,
                ),
                [99, 107, 183],
              ),
              rep: RF64 as WasmRep,
              extra: concat(ok.extra, [RF64 as WasmRep, RF64 as WasmRep]),
            }) as Result<WasmGen, HookErr[]>;
          }
          if (
            $match$.length === 2 &&
            typeof $match$[0] === "object" &&
            $match$[0]._tag === "RStr" &&
            typeof $match$[1] === "object" &&
            $match$[1]._tag === "RStr"
          ) {
            return strCall(ctx, "compare", flat(ok.codes), [183], RF64 as WasmRep, ok.extra, sp);
          }
          if (
            $match$.length === 2 &&
            typeof $match$[0] === "object" &&
            $match$[0]._tag === "RUnit" &&
            typeof $match$[1] === "object" &&
            $match$[1]._tag === "RUnit"
          ) {
            return Ok({
              code: concat(concat(flat(ok.codes), [26, 26, 68]), f64Bytes(0)),
              rep: RF64 as WasmRep,
              extra: ok.extra,
            }) as Result<WasmGen, HookErr[]>;
          }
          if (
            $match$.length === 2 &&
            typeof $match$[0] === "object" &&
            $match$[0]._tag === "RI32" &&
            typeof $match$[1] === "object" &&
            $match$[1]._tag === "RI32"
          ) {
            const slot: number = ctx.base + length(ok.extra);
            const both: number[] = concat(get(slot), get(slot + 1));
            return Ok({
              code: concat(
                concat(
                  concat(
                    concat(concat(concat(flat(ok.codes), set(slot + 1)), set(slot)), both),
                    [75],
                  ),
                  both,
                ),
                [73, 107, 183],
              ),
              rep: RF64 as WasmRep,
              extra: concat(ok.extra, [RI32 as WasmRep, RI32 as WasmRep]),
            }) as Result<WasmGen, HookErr[]>;
          }
          if (
            $match$.length === 2 &&
            typeof $match$[0] === "object" &&
            $match$[0]._tag === "RRef" &&
            typeof $match$[1] === "object" &&
            $match$[1]._tag === "RRef"
          ) {
            const [{ base: i }, { base: j }] = $match$ as [
              Extract<WasmRep[][number], { _tag: "RRef" }>,
              Extract<WasmRep[][number], { _tag: "RRef" }>,
            ];
            if (i === j && _Map_has(i, ctx.cmps)) {
              return Ok({
                code: concat(
                  concat(
                    concat(flat(ok.codes), [16]),
                    uleb(_Option_unwrapOr(0, _Map_get(i, ctx.cmps))),
                  ),
                  [183],
                ),
                rep: RF64 as WasmRep,
                extra: ok.extra,
              }) as Result<WasmGen, HookErr[]>;
            }
          }
          {
            const reps = $match$;
            if (_Array_contains(RNever as WasmRep, reps)) {
              return Ok({
                code: concat(flat(ok.codes), [0]),
                rep: RNever as WasmRep,
                extra: ok.extra,
              }) as Result<WasmGen, HookErr[]>;
            }
          }
          return unsupported(
            "call to 'compare' (not on functions, or a type that may hold one)",
            sp,
          ) as Result<WasmGen, HookErr[]>;
        },
        _Result_flatMap(
          (s0: WasmSeq) => fitPair(ctx, s0, comparedRep(fsp, args, ctx.tys, ctx.bases), sp),
          s,
        ),
      );
    }
  }
  if (typeof $match === "object" && $match._tag === "None") {
    if (!bound && name === "show") {
      return _Result_flatMap((ok: WasmSeq) => {
        const $match$ = ok.reps;
        if ($match$.length === 1 && typeof $match$[0] === "object" && $match$[0]._tag === "RRef") {
          const [{ base: i }] = $match$ as [Extract<WasmRep[][number], { _tag: "RRef" }>];
          if (_Map_has(i, ctx.shows)) {
            return Ok({
              code: concat(
                concat(flat(ok.codes), [16]),
                uleb(_Option_unwrapOr(0, _Map_get(i, ctx.shows))),
              ),
              rep: RStr as WasmRep,
              extra: ok.extra,
            }) as Result<WasmGen, HookErr[]>;
          }
        }
        if (
          $match$.length === 1 &&
          typeof $match$[0] === "object" &&
          $match$[0]._tag === "RNever"
        ) {
          return Ok({
            code: concat(flat(ok.codes), [0]),
            rep: RNever as WasmRep,
            extra: ok.extra,
          }) as Result<WasmGen, HookErr[]>;
        }
        return unsupported(
          `show of this type (not a function, a \`Dict\`, or a record with an optional field or more than ${show(maxOrd)} fields)`,
          sp,
        ) as Result<WasmGen, HookErr[]>;
      }, s);
    }
  }
  if (typeof $match === "object" && $match._tag === "None") {
    if (!bound && _Str_startsWith("__wasm_", name)) {
      return _Result_flatMap((ok: WasmSeq) => genIntrinsic(ctx, name, ok, sp), s);
    }
  }
  if (typeof $match === "object" && $match._tag === "None") {
    if (!bound && _Option_isSome(mathOp(name)) && length(args) === 1) {
      return _Result_flatMap((ok: WasmSeq) => {
        const $match$ = _tuple(mathOp(name), ok.reps);
        if (
          typeof $match$[0] === "object" &&
          $match$[0]._tag === "Some" &&
          $match$[1].length === 1 &&
          typeof $match$[1][0] === "object" &&
          $match$[1][0]._tag === "RF64"
        ) {
          const [{ value: op }] = $match$ as [
            Extract<[Option<number>, WasmRep[]][0], { _tag: "Some" }>,
            [Extract<[Option<number>, WasmRep[]][1][number], { _tag: "RF64" }>],
          ];
          return Ok({
            code: concat(flat(ok.codes), [op]),
            rep: RF64 as WasmRep,
            extra: ok.extra,
          }) as Result<WasmGen, HookErr[]>;
        }
        if (
          typeof $match$[0] === "object" &&
          $match$[0]._tag === "Some" &&
          $match$[1].length === 1 &&
          typeof $match$[1][0] === "object" &&
          $match$[1][0]._tag === "RNever"
        ) {
          return Ok({
            code: concat(flat(ok.codes), [0]),
            rep: RNever as WasmRep,
            extra: ok.extra,
          }) as Result<WasmGen, HookErr[]>;
        }
        return unsupported(`call to '${name}' (only on a number)`, sp) as Result<
          WasmGen,
          HookErr[]
        >;
      }, s);
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: c } = $match;
    if (length(args) === length(c.fields)) {
      return _Result_map(
        (fit: WasmSeq) => newCtor(c, flat(fit.codes), fit.extra),
        _Result_flatMap((ok: WasmSeq) => fitArgs(ctx, ok, c.fields, sp), s),
      );
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    return Err(
      concat(unsupportedAt(`partial application of constructor '${name}'`, sp), errsOf(s)),
    ) as Result<WasmGen, HookErr[]>;
  }
  if (typeof $match === "object" && $match._tag === "None") {
    if (_Option_isSome(prelude)) {
      return Err(concat(unsupportedAt(`call to '${name}'`, sp), errsOf(s))) as Result<
        WasmGen,
        HookErr[]
      >;
    }
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return genFnCall(ctx, name, args, s, sp);
  }
  throw new Error("non-exhaustive match");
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
            const $match$$ = _Result_flatMap(
              (ok: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & B) =>
                fitArgs(ctx, ok, concat(f.sig.params, paramsOf(ctx, f.sig.result)), sp),
              s,
            );
            if (typeof $match$$ === "object" && $match$$._tag === "Ok") {
              const { value: ok } = $match$$;
              if (length(args) < n) {
                return genPap(ctx, f, ok, sp);
              }
            }
            if (typeof $match$$ === "object" && $match$$._tag === "Ok") {
              const { value: ok } = $match$$;
              if (length(args) === n) {
                return Ok({
                  code: concat(flat(ok.codes), callOp(ctx, f)),
                  rep: f.sig.result,
                  extra: ok.extra,
                }) as Result<WasmGen, HookErr[]>;
              }
            }
            if (typeof $match$$ === "object" && $match$$._tag === "Ok") {
              const { value: ok } = $match$$;
              const rest: { code: number[]; gets: number[][]; extra: WasmRep[] } = stash(
                ctx,
                _Array_drop(n, ok.codes),
                _Array_drop(n, ok.reps),
                ok.extra,
              );
              return genApply(
                ctx,
                concat(
                  concat(concat(flat(_Array_take(n, ok.codes)), rest.code), [16]),
                  uleb(f.index),
                ),
                f.sig.result,
                rest.gets,
                rest.extra,
                sp,
              );
            }
            if (typeof $match$$ === "object" && $match$$._tag === "Err") {
              const { error: es } = $match$$;
              return Err(es) as Result<WasmGen, HookErr[]>;
            }
            throw new Error("non-exhaustive match");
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
    const $match = _Option_flatMap(
      (p: WasmPap) => {
        const $match = _tuple(_Array_get(k, p.envs), _Array_get(k, p.clos));
        if (
          typeof $match[0] === "object" &&
          $match[0]._tag === "Some" &&
          typeof $match[1] === "object" &&
          $match[1]._tag === "Some"
        ) {
          const [{ value: env }, { value: clo }] = $match as [
            Extract<[Option<number>, Option<number>][0], { _tag: "Some" }>,
            Extract<[Option<number>, Option<number>][1], { _tag: "Some" }>,
          ];
          return Some(
            _tuple(p.first + k, env, clo, k === 0 ? p.held : (None as Option<number>)),
          ) as Option<[number, number, number, Option<number>]>;
        }
        return None as Option<[number, number, number, Option<number>]>;
      },
      _Map_get(f.name, ctx.paps),
    );
    if (typeof $match === "object" && $match._tag === "Some") {
      const {
        value: [stub, env, clo, held],
      } = $match as Extract<Option<[number, number, number, Option<number>]>, { _tag: "Some" }>;
      return Ok({
        code: _Option_match(
          held,
          () => concat(concat(concat([210], uleb(stub)), flat(s.codes)), structNew(env)),
          (g) => concat([35], uleb(g)),
        ),
        rep: RRef(clo),
        extra: s.extra,
      }) as Result<WasmGen, HookErr[]>;
    }
    if (typeof $match === "object" && $match._tag === "None") {
      return unsupported(`'${f.name}' as a value`, sp) as Result<WasmGen, HookErr[]>;
    }
    throw new Error("non-exhaustive match");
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
  ) =>
    _Result_flatMap(
      (s: WasmSeq) => {
        if (length(s.codes) < 2) {
          return genApply(ctx, code, rep, s.codes, s.extra, sp);
        } else {
          const st: { code: number[]; gets: number[][]; extra: WasmRep[] } = stash(
            ctx,
            s.codes,
            s.reps,
            s.extra,
          );
          return genApply(ctx, concat(code, st.code), rep, st.gets, st.extra, sp);
        }
      },
      fitArgs(ctx, s0, paramsOf(ctx, rep), sp),
    ),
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
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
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
            if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
              if (acc.rep._tag === "RNever") {
                return Ok({
                  code: concat(acc.code, [0]),
                  rep: RNever as WasmRep,
                  extra: acc.extra,
                }) as Result<WasmGen, HookErr[]>;
              }
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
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
  const [ie, reps] = _Result_match(
    inits,
    () =>
      _tuple(
        extra,
        map((_: LoopParam) => RF64 as WasmRep, params),
      ),
    (s) => _tuple(s.extra, s.reps),
  );
  const first: number = ctx.base + length(ie);
  return (([scope, slots]: [Map<string, WasmLocal>, number[]]) => {
    const label: number = ctx.depth + 1;
    const gb: Result<WasmGen, HookErr[]> = gen$(
      {
        ...ctx,
        scope: scope,
        depth: label,
        loopAt: Some({ label: label, slots: slots, reps: reps }) as Option<WasmLoop>,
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
          typeof _v[0] === "object" &&
          _v[0]._tag === "Some" &&
          typeof _v[1] === "object" &&
          _v[1]._tag === "Some"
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
};
const fitTo$ = (ctx: WasmCtx, g: WasmGen, target: WasmRep): WasmGen => {
  const slot: number = ctx.base + length(g.extra);
  const $match = _tuple(recOf(ctx, g.rep), recOf(ctx, target));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some"
  ) {
    const [{ value: a }, { value: b }] = $match as [
      Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "Some" }>,
      Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
    ];
    if (!eq(g.rep, target) && !isColl(a)) {
      return fitRec(ctx, g, a, b, slot, concat([33], uleb(slot)), concat(g.extra, [g.rep]));
    }
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "None" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some"
  ) {
    const [, { value: b }] = $match as [
      Extract<[Option<WasmRec>, Option<WasmRec>][0], { _tag: "None" }>,
      Extract<[Option<WasmRec>, Option<WasmRec>][1], { _tag: "Some" }>,
    ];
    if (g.rep._tag === "RUnit") {
      return fitRec(
        ctx,
        g,
        {
          idx: 0,
          labels: [] as string[],
          fields: [] as WasmRep[],
          opts: [] as string[],
          ord: false,
        },
        b,
        slot,
        [26],
        g.extra,
      );
    }
  }
  return fitUnion(ctx, g, target);
};
export const fitTo: _Curry<[ctx: WasmCtx, g: WasmGen, target: WasmRep], WasmGen> = _curry(
  3,
  fitTo$,
);
const unfit = (rep: WasmRep, target: WasmRep): boolean => {
  const $match = _tuple(rep, target);
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "RRef" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "RStr"
  ) {
    return true;
  }
  return isRef(rep) && isRef(target) && !eq(rep, target);
};
const unfitAt: <A>(sp: SpanAt) => Result<A, HookErr[]> = <A>(sp: SpanAt) =>
  unsupported("'Set', 'Map' or 'List' of a type that only fits the expected one", sp) as Result<
    A,
    HookErr[]
  >;
const noJsForm: <A>(sp: SpanAt) => Result<A, HookErr[]> = <A>(sp: SpanAt) =>
  unsupported(
    "a member of a union with no JS form (a 'List', a 'Dict' or a 'Map' that can be one, a 'Task' or a function like one)",
    sp,
  ) as Result<A, HookErr[]>;
const fitAt$ = (
  ctx: WasmCtx,
  g: WasmGen,
  target: WasmRep,
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const f: WasmGen = fitTo$(ctx, g, target);
  return unfit(f.rep, target)
    ? target._tag === "RStr"
      ? (noJsForm(sp) as Result<WasmGen, HookErr[]>)
      : (unfitAt(sp) as Result<WasmGen, HookErr[]>)
    : (Ok(f) as Result<WasmGen, HookErr[]>);
};
/**
 * `fitTo`, or a diagnostic at `sp` when the value cannot convert.
 */
export const fitAt: _Curry<
  [ctx: WasmCtx, g: WasmGen, target: WasmRep, sp: SpanAt],
  Result<WasmGen, HookErr[]>
> = _curry(4, fitAt$);
const fitArgs: <A>(
  ctx: WasmCtx,
  s: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & A,
  targets: WasmRep[],
  sp: SpanAt,
) => Result<WasmSeq, HookErr[]> = _curry(
  4,
  <A>(
    ctx: WasmCtx,
    s: { reps: WasmRep[]; extra: WasmRep[]; codes: number[][] } & A,
    targets: WasmRep[],
    sp: SpanAt,
  ) => checkFit(fitSeq(ctx, s, targets), targets, sp),
);
const checkFit = (s: WasmSeq, targets: WasmRep[], sp: SpanAt): Result<WasmSeq, HookErr[]> => {
  const bad: WasmRep[] = _Array_flatMap((ir: [number, WasmRep]) => {
    const [i, rep] = ir;
    return _Option_mapOr(
      [] as WasmRep[],
      (t: WasmRep) => (unfit(rep, t) ? [t] : ([] as WasmRep[])),
      _Array_get(i, targets),
    );
  }, indexed(s.reps));
  return eq(bad, [] as WasmRep[])
    ? (Ok(s) as Result<WasmSeq, HookErr[]>)
    : _Array_contains(RStr as WasmRep, bad)
      ? (noJsForm(sp) as Result<WasmSeq, HookErr[]>)
      : (unfitAt(sp) as Result<WasmSeq, HookErr[]>);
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
    const $match = _tuple(g.rep, target);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RF64" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RStr"
    ) {
      return host("boxNum");
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RI32" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RStr"
    ) {
      return host("boxBool");
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RUnit" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RStr"
    ) {
      return _Option_mapOr(
        g,
        (i: number) => ({ ...g, code: concat(concat(g.code, [26, 16]), uleb(i)), rep: target }),
        _Map_get("unit", ctx.imports),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RRef" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RStr"
    ) {
      const [{ base: i }] = $match as [
        Extract<[WasmRep, WasmRep][0], { _tag: "RRef" }>,
        Extract<[WasmRep, WasmRep][1], { _tag: "RStr" }>,
      ];
      return _Option_mapOr(
        g,
        (c: number) => ({
          ...g,
          code: concat(concat(g.code, [16]), uleb(c)),
          rep: RStr as WasmRep,
        }),
        _Map_get(i, ctx.tojs),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RRef" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RRef"
    ) {
      const [{ base: i }, { base: j }] = $match as [
        Extract<[WasmRep, WasmRep][0], { _tag: "RRef" }>,
        Extract<[WasmRep, WasmRep][1], { _tag: "RRef" }>,
      ];
      if (i !== j) {
        const $match$ = _tuple(_Map_get(i, ctx.tojs), _Map_get(j, ctx.froms));
        if (
          typeof $match$[0] === "object" &&
          $match$[0]._tag === "Some" &&
          typeof $match$[1] === "object" &&
          $match$[1]._tag === "Some"
        ) {
          const [{ value: to }, { value: from }] = $match$ as [
            Extract<[Option<number>, Option<number>][0], { _tag: "Some" }>,
            Extract<[Option<number>, Option<number>][1], { _tag: "Some" }>,
          ];
          return {
            ...g,
            code: concat(concat(concat(concat(g.code, [16]), uleb(to)), [16]), uleb(from)),
            rep: target,
          };
        }
        return g;
      }
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RStr" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RF64"
    ) {
      return host("unboxNum");
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RStr" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RI32"
    ) {
      return host("unboxBool");
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RStr" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RUnit"
    ) {
      return { ...g, code: concat(g.code, [26, 65, 0]), rep: target };
    }
    return g;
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
      map((jl: [number, string]) => {
        const [j, l] = jl;
        return fitField(
          ctx,
          a,
          slot,
          l,
          _Option_unwrapOr(RNever as WasmRep, _Array_get(j, b.fields)),
          _Array_contains(l, b.opts),
        );
      }, indexed(b.labels)),
    ),
  );
const fitField = (
  ctx: WasmCtx,
  a: WasmRec,
  slot: number,
  l: string,
  want: WasmRep,
  optional: boolean,
): Option<number[]> => {
  const $match = fieldOf(a, l);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [j, have],
    } = $match as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>;
    return fitValue(
      ctx,
      concat(concat([32], uleb(slot)), structGet(a.idx, j)),
      have,
      want,
      optional && !_Array_contains(l, a.opts),
    );
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return _Option_map(
      (c: WasmCtor) => newCtor(c, [] as number[], [] as WasmRep[]).code,
      ctorAt(ctx, "None", want),
    );
  }
  throw new Error("non-exhaustive match");
};
const fitValue = (
  ctx: WasmCtx,
  code: number[],
  have: WasmRep,
  want: WasmRep,
  wraps: boolean,
): Option<number[]> => {
  const fitted: (a: WasmRep) => Option<number[]> = (target: WasmRep) => {
    const g = fitUnion(ctx, { code: code, rep: have, extra: [] }, target);
    return eq(g.rep, target) ? (Some(g.code) as Option<number[]>) : (None as Option<number[]>);
  };
  const $match = wraps
    ? ctorAt(ctx, have._tag === "RUnit" ? "None" : "Some", want)
    : (None as Option<WasmCtor>);
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: c } = $match;
    if (have._tag === "RUnit") {
      return Some(
        concat(concat(code, [26]), newCtor(c, [] as number[], [] as WasmRep[]).code),
      ) as Option<number[]>;
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: c } = $match;
    return _Option_map(
      (code: number[]) => newCtor(c, code, [] as WasmRep[]).code,
      fitted(_Option_unwrapOr(have, _Array_get(0, c.fields))),
    );
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return fitted(want);
  }
  throw new Error("non-exhaustive match");
};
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
      _curry(2, (acc: WasmSeq, ic: [number, number[]]) => {
        const [i, code] = ic;
        const rep: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_get(i, s.reps));
        const g: WasmGen = fitTo$(
          ctx,
          { code: code, rep: rep, extra: acc.extra },
          _Option_unwrapOr(rep, _Array_get(i, targets)),
        );
        return { codes: _push(acc.codes, g.code), reps: _push(acc.reps, g.rep), extra: g.extra };
      }),
      { codes: [] as number[][], reps: [] as WasmRep[], extra: s.extra },
      indexed(s.codes),
    ),
);
const fitFields = (
  ctx: WasmCtx,
  s: WasmSeq,
  r: WasmRec,
  labels: string[],
  sp: SpanAt,
): Result<WasmSeq, HookErr[]> => {
  const wants: WasmRep[] = map((il: [number, string]) => {
    const [i, l] = il;
    return _Option_mapOr(
      _Option_unwrapOr(RNever as WasmRep, _Array_get(i, s.reps)),
      (jr: [number, WasmRep]) => {
        const [, rep] = jr;
        return rep;
      },
      fieldOf(r, l),
    );
  }, indexed(labels));
  return _Option_mapOr(
    unfitAt(sp) as Result<WasmSeq, HookErr[]>,
    (codes: number[][]) => Ok({ ...s, codes: codes, reps: wants }) as Result<WasmSeq, HookErr[]>,
    allSome(
      map((il: [number, string]) => {
        const [i, l] = il;
        const code: number[] = _Option_unwrapOr([] as number[], _Array_get(i, s.codes));
        const have: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_get(i, s.reps));
        return have._tag === "RNever"
          ? (Some(code) as Option<number[]>)
          : fitValue(
              ctx,
              code,
              have,
              _Option_unwrapOr(have, _Array_get(i, wants)),
              _Array_contains(l, r.opts),
            );
      }, indexed(labels)),
    ),
  );
};
const fitPair = (ctx: WasmCtx, s: WasmSeq, rep: WasmRep, sp: SpanAt): Result<WasmSeq, HookErr[]> =>
  _Array_contains(RNever as WasmRep, s.reps) || !isRef(rep)
    ? (Ok(s) as Result<WasmSeq, HookErr[]>)
    : fitArgs(ctx, s, [rep, rep], sp);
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
const ordCode = (r: WasmRec, labels: string[]): number[] =>
  r.ord ? concat([68], f64Bytes(ordNumber(r, labels))) : ([] as number[]);
const ordNumber = (r: WasmRec, labels: string[]): number => {
  const digit: (a: string) => number = (l: string) =>
    _Option_mapOr(
      0,
      (jl: [number, string]) => {
        const [j, ,] = jl;
        return j + 1;
      },
      _Array_find((jl: [number, string]) => {
        const [, m] = jl;
        return m === l;
      }, indexed(r.labels)),
    );
  return reduce(
    _curry(2, (n: number, l: string) => n * 16 + digit(l)),
    0,
    _Array_reverse(labels),
  );
};
const grows = (base: Option<WasmRec>, labels: string[]): boolean =>
  _Option_mapOr(
    false,
    (r: WasmRec) => _Array_some((l: string) => !_Array_contains(l, r.labels), labels),
    base,
  );
const grownOrd = (from: WasmRec, r: WasmRec, labels: string[], code: number[]): number[] => {
  const added: string[] = filter((l: string) => !_Array_contains(l, from.labels), labels);
  const count: number = length(from.labels);
  const zeros: number = reduce(
    _curry(2, (n: number, _: number) => n * 16),
    1,
    _Array_range(0, count),
  );
  const last: number = ordNumber(r, added) * zeros;
  const before: number[] = map(
    (a: string) =>
      length(
        filter(
          (l: string) => _Array_contains(l, from.labels),
          _Array_take(
            _Option_mapOr(
              0,
              (jr: [number, WasmRep]) => {
                const [j, ,] = jr;
                return j;
              },
              fieldOf(r, a),
            ),
            r.labels,
          ),
        ),
      ),
    added,
  );
  if (eq(added, [] as string[]) || !r.ord) {
    return ordGet(r, code);
  } else {
    if (count < 2) {
      return concat([68], f64Bytes(ordNumber(r, from.labels) + last));
    } else {
      const long: (a: number) => number[] = (n: number) => concat([66], sleb(n));
      const digit: (a: number) => number[] = (k: number) =>
        concat(
          concat(concat(concat(concat(ordGet(from, code), [177]), long(4 * k)), [136]), long(15)),
          [131],
        );
      const moved: (a: number) => number[] = (k: number) =>
        concat(
          concat(
            concat(
              digit(k),
              _Array_flatMap(
                (n: number) => concat(concat(digit(k), long(n)), [86, 173, 124]),
                before,
              ),
            ),
            long(4 * k),
          ),
          [134],
        );
      return concat(
        concat(
          concat(
            _Array_flatMap(
              (k: number) => concat(moved(k), k === 0 ? ([] as number[]) : [124]),
              _Array_range(0, count),
            ),
            [186, 68],
          ),
          f64Bytes(last),
        ),
        [160],
      );
    }
  }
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
    typeof _v === "object" &&
    _v._tag === "Ok" &&
    typeof _v.value === "object" &&
    _v.value._tag === "Some"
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
  const $match = _tuple(gb, vals);
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Ok" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Ok"
  ) {
    const [{ value: b }, { value: s0 }] = $match as [
      Extract<[Result<Option<WasmGen>, HookErr[]>, Result<WasmSeq, HookErr[]>][0], { _tag: "Ok" }>,
      Extract<[Result<Option<WasmGen>, HookErr[]>, Result<WasmSeq, HookErr[]>][1], { _tag: "Ok" }>,
    ];
    const found: Option<WasmRec> = _Option_match(
      b,
      () =>
        _Option_orElse(
          _Option_flatMap(
            (k: string) => _Map_get(k, ctx.recs),
            recKey(
              map((il: [number, string]) => {
                const [i, l] = il;
                return _tuple(
                  l,
                  _Option_flatMap((r: WasmRep) => repKey(r, ctx.names), _Array_get(i, s0.reps)),
                );
              }, indexed(labels)),
            ),
          ),
          recOf(ctx, repAt(ctx, sp)),
        ),
      (g) => (grows(recOf(ctx, g.rep), labels) ? recOf(ctx, repAt(ctx, sp)) : recOf(ctx, g.rep)),
    );
    return _Result_flatMap(
      (s: WasmSeq) => {
        const $match$ = found;
        if (typeof $match$ === "object" && $match$._tag === "Some") {
          const { value: r } = $match$;
          if (_Option_isNone(b) && eq(labels, r.labels)) {
            return Ok({
              code: concat(concat(flat(s.codes), ordCode(r, labels)), structNew(r.idx)),
              rep: RRef(r.idx),
              extra: s.extra,
            }) as Result<WasmGen, HookErr[]>;
          }
        }
        if (typeof $match$ === "object" && $match$._tag === "Some") {
          const { value: r } = $match$;
          const from: WasmRec = _Option_unwrapOr(
            r,
            _Option_flatMap((g: WasmGen) => recOf(ctx, g.rep), b),
          );
          const first: number = ctx.base + length(s.extra);
          const bslot: number = first + length(labels);
          const slots: number[] = map((il: [number, string]) => {
            const [i, ,] = il;
            return first + i;
          }, indexed(labels));
          const load: number[] = _Array_flatMap((l: string) => {
            const $match$$ = _Array_find((il: [number, string]) => {
              const [, m] = il;
              return m === l;
            }, indexed(labels));
            if (typeof $match$$ === "object" && $match$$._tag === "Some") {
              const {
                value: [i],
              } = $match$$ as Extract<Option<[number, string]>, { _tag: "Some" }>;
              return concat([32], uleb(first + i));
            }
            if (typeof $match$$ === "object" && $match$$._tag === "None") {
              return concat(
                concat([32], uleb(bslot)),
                _Option_mapOr(
                  [] as number[],
                  (jr: [number, WasmRep]) => {
                    const [j, ,] = jr;
                    return structGet(from.idx, j);
                  },
                  fieldOf(from, l),
                ),
              );
            }
            throw new Error("non-exhaustive match");
          }, r.labels);
          return Ok({
            code: concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        _Option_mapOr([] as number[], (g: WasmGen) => g.code, b),
                        flat(s.codes),
                      ),
                      setAll(slots),
                    ),
                    _Option_mapOr([] as number[], (_: WasmGen) => concat([33], uleb(bslot)), b),
                  ),
                  load,
                ),
                _Option_isSome(b) ? grownOrd(from, r, labels, get(bslot)) : ordCode(r, labels),
              ),
              structNew(r.idx),
            ),
            rep: RRef(r.idx),
            extra: concat(
              concat(s.extra, s.reps),
              _Option_mapOr([] as WasmRep[], (g: WasmGen) => [g.rep], b),
            ),
          }) as Result<WasmGen, HookErr[]>;
        }
        if (typeof $match$ === "object" && $match$._tag === "None") {
          return unsupported(
            "record (only closed records of number, bool, string, records and variants)",
            sp,
          ) as Result<WasmGen, HookErr[]>;
        }
        throw new Error("non-exhaustive match");
      },
      _Option_mapOr(
        Ok(s0) as Result<WasmSeq, HookErr[]>,
        (r: WasmRec) => fitFields(ctx, s0, r, labels, sp),
        found,
      ),
    );
  }
  return Err(
    concat(
      _Result_match(
        gb,
        (es) => es,
        () => [] as HookErr[],
      ),
      errsOf(vals),
    ),
  ) as Result<WasmGen, HookErr[]>;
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
    (plan: WasmPlan) =>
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
                                map((jb: [number, WasmBind]) => {
                                  const [j, bd] = jb;
                                  return bindCode(bd, first + j);
                                }, binds),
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
              _curry(2, (m: Map<string, WasmLocal>, jb: [number, WasmBind]) => {
                const [j, b] = jb;
                return _Map_set(b.name, { slot: first + j, rep: b.rep }, m);
              }),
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
  const differ: boolean = _Array_some((r: WasmRep) => !eq(r, rep) && r._tag !== "RNever", reps);
  const want: WasmRep = differ ? repAt(ctx, sp) : rep;
  return want._tag === "RStr" || isRef(want) ? want : rep;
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
  return (([gens, errs, ex]: [WasmGen[], HookErr[], WasmRep[]]) => {
    const $match = _tuple(gs, errs);
    if (typeof $match[0] === "object" && $match[0]._tag === "Ok" && $match[1].length === 0) {
      const [{ value: s }] = $match as [
        Extract<[Result<WasmGen, HookErr[]>, HookErr[]][0], { _tag: "Ok" }>,
        [Result<WasmGen, HookErr[]>, HookErr[]][1],
      ];
      if (srep._tag === "RNever") {
        return Ok(s) as Result<WasmGen, HookErr[]>;
      }
    }
    if (typeof $match[0] === "object" && $match[0]._tag === "Ok" && $match[1].length === 0) {
      const [{ value: s }] = $match as [
        Extract<[Result<WasmGen, HookErr[]>, HookErr[]][0], { _tag: "Ok" }>,
        [Result<WasmGen, HookErr[]>, HookErr[]][1],
      ];
      const rep: WasmRep = branchRep(
        ctx,
        map((g: WasmGen) => g.rep, gens),
        sp,
      );
      return _Result_flatMap(
        ([fitted, ex]) =>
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
          }) as Result<WasmGen, HookErr[]>,
        reduce(
          _curry(2, (acc: Result<[number[][], WasmRep[]], HookErr[]>, kg: [number, WasmGen]) =>
            _Result_flatMap(
              ([done, x]) =>
                (([k, g]: [number, WasmGen]) =>
                  _Result_flatMap(
                    (f: WasmGen) =>
                      Ok(
                        _tuple(concat(done, [concat(concat(f.code, [12]), uleb(n - k))]), f.extra),
                      ) as Result<[number[][], WasmRep[]], HookErr[]>,
                    fitAt$(ctx, { ...g, extra: x }, rep, sp),
                  ))(kg),
              acc,
            ),
          ),
          Ok(_tuple([] as number[][], ex)) as Result<[number[][], WasmRep[]], HookErr[]>,
          indexed(gens),
        ),
      );
    }
    return Err(concat(errsOf(gs), errs)) as Result<WasmGen, HookErr[]>;
  })(
    reduce(
      _curry(2, (acc: [WasmGen[], HookErr[], WasmRep[]], ka: [number, MatchArm]) => {
        const [gens, errs, ex] = acc;
        const [k, arm] = ka;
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
      }),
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
    (s: WasmSeq) =>
      (([pieces, ,]: [Result<number[], HookErr[]>[], number]) =>
        _Result_flatMap((codes: number[][]) => {
          const $match = _tuple(codes, _Map_get("concat", ctx.imports), strConst(ctx, ""));
          if (
            $match[0].length === 0 &&
            typeof $match[2] === "object" &&
            $match[2]._tag === "Some"
          ) {
            const [, , { value: c }] = $match as [
              [number[][], Option<number>, Option<number[]>][0],
              [number[][], Option<number>, Option<number[]>][1],
              Extract<[number[][], Option<number>, Option<number[]>][2], { _tag: "Some" }>,
            ];
            return Ok({ code: c, rep: RStr as WasmRep, extra: s.extra }) as Result<
              WasmGen,
              HookErr[]
            >;
          }
          if ($match[0].length >= 1 && typeof $match[1] === "object" && $match[1]._tag === "Some") {
            const [[first, ...rest], { value: i }] = $match as [
              [number[][], Option<number>, Option<number[]>][0],
              Extract<[number[][], Option<number>, Option<number[]>][1], { _tag: "Some" }>,
              [number[][], Option<number>, Option<number[]>][2],
            ];
            return Ok({
              code: concat(
                first,
                flat(map((c: number[]) => concat(concat(c, [16]), uleb(i)), rest)),
              ),
              rep: RStr as WasmRep,
              extra: s.extra,
            }) as Result<WasmGen, HookErr[]>;
          }
          return unsupported("interpolation (import missing)", sp) as Result<WasmGen, HookErr[]>;
        }, allOk(pieces)))(
        parts.reduce(
          (acc: [Result<number[], HookErr[]>[], number], p: InterpPart) => {
            const [done, i] = acc;
            const $match = p;
            if (typeof $match === "object" && $match._tag === "IPLit" && $match.value === "") {
              return acc;
            }
            if (typeof $match === "object" && $match._tag === "IPLit") {
              const { value: v } = $match;
              return _tuple(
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
              );
            }
            if (typeof $match === "object" && $match._tag === "IPExpr") {
              const { expr: e } = $match;
              return _tuple(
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
              );
            }
            throw new Error("non-exhaustive match");
          },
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
): Result<WasmGen, HookErr[]> => {
  const $match = ctorAt(ctx, name, repAt(ctx, sp));
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: c } = $match;
    if (length(c.fields) === 0 && !_Map_has(name, ctx.globals) && !_Map_has(name, ctx.fns)) {
      return Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, HookErr[]>;
    }
  }
  const $match$ = _tuple(_Map_get(name, ctx.fns), _Map_get(name, ctx.globals));
  if (typeof $match$[0] === "object" && $match$[0]._tag === "Some") {
    const [{ value: f }] = $match$ as [
      Extract<[Option<WasmFn>, Option<WasmGlobal>][0], { _tag: "Some" }>,
      [Option<WasmFn>, Option<WasmGlobal>][1],
    ];
    return genPap(ctx, f, { codes: [] as number[][], reps: [], extra: extra }, sp);
  }
  if (
    typeof $match$[0] === "object" &&
    $match$[0]._tag === "None" &&
    typeof $match$[1] === "object" &&
    $match$[1]._tag === "Some"
  ) {
    const [, { value: g }] = $match$ as [
      Extract<[Option<WasmFn>, Option<WasmGlobal>][0], { _tag: "None" }>,
      Extract<[Option<WasmFn>, Option<WasmGlobal>][1], { _tag: "Some" }>,
    ];
    return Ok({ code: globalGet(g), rep: g.rep, extra: extra }) as Result<WasmGen, HookErr[]>;
  }
  {
    if (_Set_has(name, ctx.failed)) {
      return Err([] as HookErr[]) as Result<WasmGen, HookErr[]>;
    }
  }
  {
    if (
      _Option_exists((x: WasmExtern) => eq(x.params, [] as WasmXPos[]), _Map_get(name, ctx.externs))
    ) {
      return externCall(
        ctx,
        name,
        { codes: [] as number[][], reps: [] as WasmRep[], extra: extra },
        sp,
      );
    }
  }
  {
    if (name === "pi" && !_Map_has(name, ctx.externs)) {
      return preludePi(extra) as Result<WasmGen, HookErr[]>;
    }
  }
  return unrefd(name, sp) as Result<WasmGen, HookErr[]>;
};
const genPreludeRef = (
  ctx: WasmCtx,
  name: string,
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, HookErr[]> => {
  const $match = ctorAt(ctx, name, repAt(ctx, sp));
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: c } = $match;
    if (length(c.fields) === 0) {
      return Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, HookErr[]>;
    }
  }
  {
    if (name === "pi") {
      return preludePi(extra) as Result<WasmGen, HookErr[]>;
    }
  }
  return unrefd(name, sp) as Result<WasmGen, HookErr[]>;
};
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
const gen$ = (ctx: WasmCtx, e: Expr, extra: WasmRep[]): Result<WasmGen, HookErr[]> => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ENum") {
    const { value: v } = $match;
    return Ok({ code: concat([68], f64Bytes(v)), rep: RF64 as WasmRep, extra: extra }) as Result<
      WasmGen,
      HookErr[]
    >;
  }
  if (typeof $match === "object" && $match._tag === "EBool") {
    const { value: v } = $match;
    return Ok({ code: [65, v ? 1 : 0], rep: RI32 as WasmRep, extra: extra }) as Result<
      WasmGen,
      HookErr[]
    >;
  }
  if (typeof $match === "object" && $match._tag === "EUnit") {
    return Ok({ code: [65, 0], rep: RUnit as WasmRep, extra: extra }) as Result<WasmGen, HookErr[]>;
  }
  if (typeof $match === "object" && $match._tag === "EStr") {
    const { value: v, span: sp } = $match;
    const $match$ = strConst(ctx, v);
    switch ($match$._tag) {
      case "Some": {
        const { value: c } = $match$;
        return Ok({ code: c, rep: RStr as WasmRep, extra: extra }) as Result<WasmGen, HookErr[]>;
      }
      case "None": {
        return unsupported("string literal (import missing)", sp) as Result<WasmGen, HookErr[]>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (typeof $match === "object" && $match._tag === "EInterp") {
    const { parts, span: sp } = $match;
    return genInterp(ctx, parts, extra, sp);
  }
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: spelled, span: sp } = $match;
    const $match$ = unprelude(spelled);
    switch ($match$._tag) {
      case "Some": {
        const { value: name } = $match$;
        return genPreludeRef(ctx, name, extra, sp);
      }
      case "None": {
        return genRef(ctx, spelled, extra, sp);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: f },
      args,
      origin: tag,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    if (mixedUse(ctx, f, tag, args)) {
      return genMixed(ctx, _Option_unwrapOr(f, unprelude(f)), args, extra, sp);
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    const {
      fn: { name: op, span: fsp },
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return genOp(ctx, op, fsp, args, extra, sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: { name },
      args: kids,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    if (name === jsArrName) {
      return genJsArr(ctx, kids, extra, sp);
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: { name, span: rsp },
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    const $match$ = _Map_get(helperStem(name), inlineCalls);
    if (
      typeof $match$ === "object" &&
      $match$._tag === "Some" &&
      typeof $match$.value[1] === "object" &&
      $match$.value[1]._tag === "InlineOp"
    ) {
      const {
        value: [n, { op }],
      } = $match$ as Extract<Option<[number, WasmInline]>, { _tag: "Some" }> & {
        value: [
          Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][0],
          Extract<
            Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][1],
            { _tag: "InlineOp" }
          >,
        ];
      };
      if (n === length(args) && !_Map_has(name, ctx.scope)) {
        return op === "eq"
          ? gen$(ctx, Ast.ECall(Ast.ERef(op, rsp), args, Some("op") as Option<string>, sp), extra)
          : genOp(ctx, op, rsp, args, extra, sp);
      }
    }
    if (
      typeof $match$ === "object" &&
      $match$._tag === "Some" &&
      typeof $match$.value[1] === "object" &&
      $match$.value[1]._tag === "InlineCall"
    ) {
      const {
        value: [n, { to }],
      } = $match$ as Extract<Option<[number, WasmInline]>, { _tag: "Some" }> & {
        value: [
          Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][0],
          Extract<
            Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][1],
            { _tag: "InlineCall" }
          >,
        ];
      };
      if (n === length(args) && !_Map_has(name, ctx.scope)) {
        return gen$(ctx, Ast.ECall(Ast.ERef(to, rsp), args, None as Option<string>, sp), extra);
      }
    }
    return genCall(ctx, name, rsp, args, extra, sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "EField" &&
    typeof $match.fn.target === "object" &&
    $match.fn.target._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: {
        target: { name: ns },
        name,
      },
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }> & {
        target: Extract<
          Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }>["target"],
          { _tag: "ERef" }
        >;
      };
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    if (!_Map_has(ns, ctx.scope) && !_Map_has(ns, ctx.globals)) {
      return unsupported(`call to '${ns}.${name}' (prelude namespaces)`, sp) as Result<
        WasmGen,
        HookErr[]
      >;
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn,
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return _Result_flatMap(
      (gf: WasmGen) =>
        _Result_flatMap(
          (s: WasmSeq) => applyAll(ctx, gf.code, gf.rep, s, sp),
          genSeq(ctx, args, gf.extra),
        ),
      gen$({ ...ctx, tail: false }, fn, extra),
    );
  }
  if (typeof $match === "object" && $match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return gen$(ctx, pipeCall(left, right, fast, sp), extra);
  }
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { cond: c, thenE: t, elseE: f, span: sp } = $match;
    const branch: WasmCtx = { ...ctx, depth: ctx.depth + 1 };
    const gc: Result<WasmGen, HookErr[]> = genCond(ctx, c, extra);
    const gt: Result<WasmGen, HookErr[]> = gen$(branch, t, extraOr(gc, extra));
    const gf: Result<WasmGen, HookErr[]> = gen$(branch, f, extraOr(gt, extraOr(gc, extra)));
    const $match$ = _tuple(gc, gt, gf);
    if (
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "Ok" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "Ok" &&
      typeof $match$[2] === "object" &&
      $match$[2]._tag === "Ok"
    ) {
      const [{ value: a }, { value: b }, { value: d }] = $match$ as [
        Extract<
          [Result<WasmGen, HookErr[]>, Result<WasmGen, HookErr[]>, Result<WasmGen, HookErr[]>][0],
          { _tag: "Ok" }
        >,
        Extract<
          [Result<WasmGen, HookErr[]>, Result<WasmGen, HookErr[]>, Result<WasmGen, HookErr[]>][1],
          { _tag: "Ok" }
        >,
        Extract<
          [Result<WasmGen, HookErr[]>, Result<WasmGen, HookErr[]>, Result<WasmGen, HookErr[]>][2],
          { _tag: "Ok" }
        >,
      ];
      const rep: WasmRep = branchRep(ctx, [b.rep, d.rep], sp);
      return _Result_flatMap(
        (b1: WasmGen) =>
          _Result_flatMap(
            (d1: WasmGen) =>
              Ok({
                code: concat(a.code, block(4, rep, concat(concat(b1.code, [5]), d1.code))),
                rep: rep,
                extra: d1.extra,
              }) as Result<WasmGen, HookErr[]>,
            fitAt$(ctx, { ...d, extra: b1.extra }, rep, sp),
          ),
        fitAt$(ctx, { ...b, extra: d.extra }, rep, sp),
      );
    }
    return Err(concat(concat(errsOf(gc), errsOf(gt)), errsOf(gf))) as Result<WasmGen, HookErr[]>;
  }
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    const { name, nameSpan, annot, value, body } = $match;
    const gv: Result<WasmGen, HookErr[]> = _Result_flatMap(
      (g: WasmGen) =>
        _Option_isSome(annot)
          ? fitAt$(ctx, g, repAt(ctx, nameSpan), nameSpan)
          : (Ok(g) as Result<WasmGen, HookErr[]>),
      gen$({ ...ctx, tail: false }, value, extra),
    );
    const ve: WasmRep[] = extraOr(gv, extra);
    const rep: WasmRep = _Result_match(
      gv,
      () => RNever as WasmRep,
      (g) => g.rep,
    );
    const slot: number = ctx.base + length(ve);
    const gb: Result<WasmGen, HookErr[]> = gen$(
      { ...ctx, scope: _Map_set(name, { slot: slot, rep: rep }, ctx.scope) },
      body,
      concat(ve, [rep]),
    );
    return both(
      gv,
      gb,
      _curry(2, (v: WasmGen, b: WasmGen) => ({
        code: concat(concat(concat(v.code, [33]), uleb(slot)), b.code),
        rep: b.rep,
        extra: b.extra,
      })),
    );
  }
  if (typeof $match === "object" && $match._tag === "EDo") {
    const { exprs: es, span: sp } = $match;
    const $match$ = _Array_get(length(es) - 1, es);
    switch ($match$._tag) {
      case "Some": {
        const { value: last } = $match$;
        const gs: Result<WasmSeq, HookErr[]> = genSeq(ctx, _Array_take(length(es) - 1, es), extra);
        const gl: Result<WasmGen, HookErr[]> = gen$(ctx, last, extraOr(gs, extra));
        return both(
          gs,
          gl,
          _curry(2, (s: WasmSeq, l: WasmGen) => ({
            code: concat(
              _Array_flatMap((c: number[]) => concat(c, [26]), s.codes),
              l.code,
            ),
            rep: l.rep,
            extra: l.extra,
          })),
        );
      }
      case "None": {
        return unsupported("empty do block", sp) as Result<WasmGen, HookErr[]>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (typeof $match === "object" && $match._tag === "ELoop") {
    const { params, body } = $match;
    return genLoop(ctx, params, body, extra);
  }
  if (typeof $match === "object" && $match._tag === "ERecord") {
    const { fields, spread, span: sp } = $match;
    return genRecord(ctx, fields, spread, extra, sp);
  }
  if (typeof $match === "object" && $match._tag === "ETuple") {
    const { elements: es, span: sp } = $match;
    return genRecord(
      ctx,
      map((le: [string, Expr]) => {
        const [l, e] = le;
        return { name: l, nameSpan: sp, value: e };
      }, tupleFields(es)),
      None as Option<Expr>,
      extra,
      sp,
    );
  }
  if (typeof $match === "object" && $match._tag === "EField") {
    const { target, name, span: sp } = $match;
    return _Result_flatMap(
      (g: WasmGen) => {
        const $match$ = _Option_flatMap(
          (r: WasmRec) => _Option_map((jr: [number, WasmRep]) => _tuple(r, jr), fieldOf(r, name)),
          recOf(ctx, g.rep),
        );
        if (typeof $match$ === "object" && $match$._tag === "Some") {
          const {
            value: [r, [j, rep]],
          } = $match$ as Extract<Option<[WasmRec, [number, WasmRep]]>, { _tag: "Some" }>;
          return Ok({
            code: concat(g.code, structGet(r.idx, j)),
            rep: rep,
            extra: g.extra,
          }) as Result<WasmGen, HookErr[]>;
        }
        if (typeof $match$ === "object" && $match$._tag === "None") {
          if (g.rep._tag === "RNever") {
            return Ok({
              code: concat(g.code, [0]),
              rep: RNever as WasmRep,
              extra: g.extra,
            }) as Result<WasmGen, HookErr[]>;
          }
        }
        if (typeof $match$ === "object" && $match$._tag === "None") {
          return unsupported(`field access '.${name}'`, sp) as Result<WasmGen, HookErr[]>;
        }
        throw new Error("non-exhaustive match");
      },
      gen$({ ...ctx, tail: false }, target, extra),
    );
  }
  if (typeof $match === "object" && $match._tag === "EMatch") {
    const { scrutinee: scrut, arms, span: sp } = $match;
    return genMatch(ctx, scrut, arms, extra, sp);
  }
  if (typeof $match === "object" && $match._tag === "EArr") {
    const { elements: elems, span: sp } = $match;
    return genArr(ctx, elems, extra, sp);
  }
  if (typeof $match === "object" && $match._tag === "ERecur") {
    const { args, span: sp } = $match;
    const $match$ = ctx.loopAt;
    switch ($match$._tag) {
      case "Some": {
        const { value: l } = $match$;
        return _Result_map(
          (s: WasmSeq) => ({
            code: concat(
              concat(concat(flat(s.codes), setAll(l.slots)), [12]),
              uleb(ctx.depth - l.label),
            ),
            rep: RNever as WasmRep,
            extra: s.extra,
          }),
          _Result_flatMap((s: WasmSeq) => fitArgs(ctx, s, l.reps, sp), genSeq(ctx, args, extra)),
        );
      }
      case "None": {
        return unsupported("recur outside a loop", sp) as Result<WasmGen, HookErr[]>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  {
    const other = $match;
    return unsupported(exprKind(other), exprSpan(other)) as Result<WasmGen, HookErr[]>;
  }
};
export const gen: _Curry<
  [ctx: WasmCtx, e: Expr, extra: WasmRep[]],
  Result<WasmGen, HookErr[]>
> = _curry(3, gen$);
export const ctxOf: <X>(
  shared: {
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
        tys: Map<number, Ty>;
      }
    >;
    externs: Map<
      string,
      {
        args: number[][];
        back: number[];
        call: number[];
        field: Option<string>;
        params: WasmXPos[];
        result: WasmXPos;
      }
    >;
    imports: Map<string, number>;
    strs: Map<string, number>;
    failed: Set<string>;
    paps: Map<string, { clos: number[]; envs: number[]; first: number; held: Option<number> }>;
    arrs: Map<number, { elem: WasmRep; idx: number }>;
    arrows: Map<number, { clo: number; code: number; param: WasmRep; result: WasmRep }>;
    bases: Map<string, number>;
    names: Map<number, string>;
    recs: Map<
      string,
      { fields: WasmRep[]; idx: number; labels: string[]; opts: string[]; ord: boolean }
    >;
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
        tys: Map<number, Ty>;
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
        tys: Map<number, Ty>;
      }
    >;
  } & X,
  tys: Map<number, Ty>,
  scope: Map<string, WasmLocal>,
  base: number,
  tail: boolean,
) => WasmCtx = _curry(
  5,
  <X>(
    shared: {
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
          tys: Map<number, Ty>;
        }
      >;
      externs: Map<
        string,
        {
          args: number[][];
          back: number[];
          call: number[];
          field: Option<string>;
          params: WasmXPos[];
          result: WasmXPos;
        }
      >;
      imports: Map<string, number>;
      strs: Map<string, number>;
      failed: Set<string>;
      paps: Map<string, { clos: number[]; envs: number[]; first: number; held: Option<number> }>;
      arrs: Map<number, { elem: WasmRep; idx: number }>;
      arrows: Map<number, { clo: number; code: number; param: WasmRep; result: WasmRep }>;
      bases: Map<string, number>;
      names: Map<number, string>;
      recs: Map<
        string,
        { fields: WasmRep[]; idx: number; labels: string[]; opts: string[]; ord: boolean }
      >;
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
          tys: Map<number, Ty>;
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
          tys: Map<number, Ty>;
        }
      >;
    } & X,
    tys: Map<number, Ty>,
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
    scope: scope,
    base: base,
    depth: 0,
    loopAt: None,
    tail: tail,
    ret: RNever as WasmRep,
  }),
);
