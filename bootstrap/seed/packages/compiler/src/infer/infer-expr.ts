import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  SeqElem,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "./types";
import type { Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { InferApi } from "../extensions/plugin";
import type { Ctx } from "./infer-ctx";

/**
 * A group member that failed to type: its diagnostic, and the state the rest
 * of the group resumes from. What a member solved before it failed stays
 * solved.
 */
export type MemberErr = { err: IErr; st: St };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_every,
  _Array_find,
  _Array_get,
  _Array_prepend,
  _Array_reverse,
  _Array_some,
  _List_concat,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Result_match,
  _Set_has,
  _Str_contains,
  _Str_length,
  _Str_split,
  _Str_startsWith,
  _curry,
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
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  max,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { groupLambda, localGroup, splitParams } from "../ast/names";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan, patSpan, typeSpan } from "../ast/spans";
import { slotExpr } from "../ast/walk";
import { closestName } from "../errors/suggest";
import { inferCallHooksOf, runInferCallHooks } from "../extensions/extensions";
import * as Env from "./infer-ctx";
import { fitsAt, lowerAnnot, unifyAt, withEnv, withLets } from "./infer-ctx";
import * as Errors from "./infer-err";
import { noErrs, typeErr, typeErrHelp, typeErrSuggest } from "./infer-err";
import {
  arrowChain,
  bindLabels,
  bindNameOf,
  bindParam,
  bindParams,
  isTupleParam,
  recordNameParamsFrom,
} from "./infer-params";
import { inferPat } from "./infer-pat";
import { closeGroup, letGroups, openGroup } from "./let-groups";
import { mark } from "./marks";
import { generalizeOver, instantiate, mono, tBool, tNumber, tString, widenLits } from "./schemes";
import * as Schemes from "./schemes";
import {
  freshRowVar,
  freshVar,
  lazyListMsg,
  noteLet,
  noteUse,
  recordAt,
  recordBinder,
  resolve,
  rExtend,
  rField,
  RowEmpty,
  RowExtend,
  RowVar,
  rVar,
  showType,
  takeArrows,
  tArrow,
  tCon,
  tLit,
  tRecord,
  tTuple,
  tUnion,
  tUnit,
  TyCon,
  TyFn,
  TyOneOf,
  TyRecord,
  TyVar,
  zonk,
} from "./types";
import * as Types from "./types";
import {
  isSwizzle,
  padMark,
  swizzleTy,
  vectorFields,
  vectorMark,
  vectorOps,
  vectorTy,
} from "./vectors";
const inferLoopParamsFrom = (
  ctx: Ctx,
  params: LoopParam[],
  i: number,
  envAcc: Map<string, Scheme>,
  frameAcc: Ty[],
  ownerAcc: Map<string, SpanAt>,
  st: St,
): Result<[Ty[], Map<string, Scheme>, Map<string, SpanAt>, St], IErr> => {
  const $match = _Array_get(i, params);
  switch ($match._tag) {
    case "None": {
      return Ok(_tuple(frameAcc, envAcc, ownerAcc, st)) as Result<
        [Ty[], Map<string, Scheme>, Map<string, SpanAt>, St],
        IErr
      >;
    }
    case "Some": {
      const { value: p } = $match;
      return _Result_flatMap(
        ([t, st1]) =>
          ((sp: SpanAt) =>
            inferLoopParamsFrom(
              ctx,
              params,
              i + 1,
              _Map_set(p.name, mono(t), envAcc),
              _Array_append(t, frameAcc),
              _Map_set(p.name, sp, ownerAcc),
              noteLet(sp, recordBinder(p.nameSpan, t, "let", p.name, None as Option<string>, st1)),
            ))(exprSpan(p.init)),
        inferExpr$(ctx, p.init, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unifyRecurArgsFrom = (
  ctx: Ctx,
  args: Expr[],
  frame: Ty[],
  i: number,
  st: St,
): Result<St, IErr> => {
  const $match = _Array_get(i, args);
  switch ($match._tag) {
    case "None": {
      return Ok(st) as Result<St, IErr>;
    }
    case "Some": {
      const { value: a } = $match;
      return _Result_flatMap(
        ([at, st1]) =>
          _Option_match(
            _Array_get(i, frame),
            () => unifyRecurArgsFrom(ctx, args, frame, i + 1, st1),
            (pt) =>
              _Result_flatMap(
                (st2) => unifyRecurArgsFrom(ctx, args, frame, i + 1, st2),
                unifyAt(ctx, at, pt, st1, exprSpan(a)),
              ),
          ),
        inferExpr$(ctx, a, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferRecur = (ctx: Ctx, args: Expr[], sp: SpanAt, st: St): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Err(typeErr("'recur' is only legal inside a loop body", sp)) as Result<[Ty, St], IErr>)
      : _v.length >= 1
        ? (([frame]) =>
            _Result_flatMap(
              (st1) =>
                (([t, st2]: [Ty, St]) => Ok(_tuple(t, st2)) as Result<[Ty, St], IErr>)(
                  freshVar(st1),
                ),
              unifyRecurArgsFrom(ctx, args, frame, 0, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(ctx.loopStack);
const rowHasOptional: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional || rowHasOptional(rest);
    }
    default: {
      return false;
    }
  }
};
const hasOptionalField = (t: Ty, st: St): boolean => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowHasOptional(row);
    }
    default: {
      return false;
    }
  }
};
/**
 * True when every known field is optional. This is what makes `f()` legal:
 * the nullary call applies `{}`, which only `fits` an all-optional domain.
 */
const rowAllOptional: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional && rowAllOptional(rest);
    }
    default: {
      return true;
    }
  }
};
const domainIsOmittableRecord = (t: Ty, st: St): boolean => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowAllOptional(row);
    }
    default: {
      return false;
    }
  }
};
/**
 * One pass per label, threading `st` but NOT `env`: a default is inferred in
 * the positional-only scope, so one label's default cannot read another's.
 */
const labFieldsFrom = (
  ctx: Ctx,
  labs: LamParam[],
  env: Map<string, Scheme>,
  vars: Map<string, Ty>,
  st: St,
): Result<[{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(
          _tuple([] as { name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], st),
        ) as Result<
          [{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St],
          IErr
        >)
      : _v.length >= 1
        ? (([lab, ...rest]) =>
            ((_v) =>
              _v._tag === "LPSpanned"
                ? (({ param: inner }) => labFieldsFrom(ctx, [inner, ...rest], env, vars, st))(_v)
                : _v._tag === "LPLabeled"
                  ? (({ name, annot, optional, defaultValue }) =>
                      (([fieldT, vars1, st1]: [Ty, Map<string, Ty>, St]) =>
                        _Result_flatMap(
                          ([fieldT1, st2]) =>
                            ((bodyT: Ty) =>
                              ((omittable: boolean) =>
                                _Result_flatMap(
                                  ([fields, stN]) =>
                                    Ok(
                                      _tuple(
                                        _Array_prepend(
                                          {
                                            name: name,
                                            fieldType: fieldT1,
                                            omittable: omittable,
                                            bodyType: bodyT,
                                          },
                                          fields,
                                        ),
                                        stN,
                                      ),
                                    ) as Result<
                                      [
                                        {
                                          name: string;
                                          fieldType: Ty;
                                          omittable: boolean;
                                          bodyType: Ty;
                                        }[],
                                        St,
                                      ],
                                      IErr
                                    >,
                                  labFieldsFrom(ctx, rest, env, vars1, st2),
                                ))(
                                optional ||
                                  _Option_match(
                                    defaultValue,
                                    () => false,
                                    () => true,
                                  ),
                              ))(
                              _Option_match(
                                defaultValue,
                                () => (optional ? tCon("Option", [fieldT1]) : fieldT1),
                                () => fieldT1,
                              ),
                            ),
                          _Option_match(
                            defaultValue,
                            () => Ok(_tuple(fieldT, st1)) as Result<[Ty, St], IErr>,
                            (d) =>
                              _Result_flatMap(
                                ([dt, s2]) =>
                                  _Option_match(
                                    annot,
                                    () => {
                                      const widened: Ty = widenLits(zonk(dt, s2));
                                      return _Result_flatMap(
                                        (s3) => Ok(_tuple(widened, s3)) as Result<[Ty, St], IErr>,
                                        unifyAt(ctx, fieldT, widened, s2, exprSpan(d)),
                                      );
                                    },
                                    () =>
                                      _Result_flatMap(
                                        (s3) => Ok(_tuple(fieldT, s3)) as Result<[Ty, St], IErr>,
                                        fitsAt(ctx, dt, fieldT, s2, exprSpan(d)),
                                      ),
                                  ),
                                inferExpr$(withEnv(ctx, env), d, st1),
                              ),
                          ),
                        ))(
                        _Option_match(
                          annot,
                          () => (([t, s1]: [Ty, St]) => _tuple(t, vars, s1))(freshVar(st)),
                          (te) => lowerAnnot(ctx, te, vars, st),
                        ),
                      ))(_v)
                  : labFieldsFrom(ctx, rest, env, vars, st))(lab))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(labs);
const inferCallArgs = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  st: St,
  callSpan: SpanAt,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(fnT, st)) as Result<[Ty, St], IErr>)
      : _v.length >= 1
        ? (([arg, ...rest]) =>
            _Result_flatMap(
              ([argT, st1]) =>
                ((_v) =>
                  _v._tag === "TyFn"
                    ? (({ from: fromT, to: toT }) =>
                        hasOptionalField(fromT, st1)
                          ? _Result_flatMap(
                              (st2) => inferCallArgs(ctx, toT, rest, st2, callSpan),
                              fitsAt(ctx, argT, fromT, st1, exprSpan(arg)),
                            )
                          : (([resultT, st2]: [Ty, St]) =>
                              _Result_flatMap(
                                (st3) => inferCallArgs(ctx, resultT, rest, st3, callSpan),
                                unifyAt(ctx, fnT, tArrow(argT, resultT), st2, exprSpan(arg)),
                              ))(freshVar(st1)))(_v)
                    : (([resultT, st2]: [Ty, St]) =>
                        _Result_flatMap(
                          (st3) => inferCallArgs(ctx, resultT, rest, st3, callSpan),
                          unifyAt(ctx, fnT, tArrow(argT, resultT), st2, exprSpan(arg)),
                        ))(freshVar(st1)))(resolve(fnT, st1)),
              inferExpr$(ctx, arg, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(args);
const isBuiltinCall = (ctx: Ctx, name: string): boolean =>
  _Map_has(name, ctx.letOwner) === false && _Set_has(name, ctx.localNames) === false;
const reachesList: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "List"
      ? true
      : _v._tag === "TyCon" && _v.name === "Task"
        ? false
        : _v._tag === "TyCon" && _v.name === "Promise"
          ? false
          : _v._tag === "TyCon"
            ? (({ args: targs }) => _Array_some(reachesList, targs))(_v)
            : _v._tag === "TyRecord"
              ? (({ row }) => rowReachesList(row))(_v)
              : false)(t);
const rowReachesList: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, rest } = $match;
      return reachesList(ft) || rowReachesList(rest);
    }
    default: {
      return false;
    }
  }
};
const checkEqEligible = (
  ctx: Ctx,
  fn: Expr,
  fnT: Ty,
  st: St,
  builtin: boolean,
): Result<undefined, IErr> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return (name === "eq" || name === "compare") && (builtin || isBuiltinCall(ctx, name))
        ? ((_v) =>
            _v._tag === "TyFn"
              ? (({ from: operandT }) =>
                  reachesList(zonk(operandT, st))
                    ? (Err(
                        typeErrHelp(
                          lazyListMsg,
                          exprSpan(fn),
                          "force it first with `List.toArray`",
                        ),
                      ) as Result<undefined, IErr>)
                    : (Ok(undefined) as Result<undefined, IErr>))(_v)
              : (Ok(undefined) as Result<undefined, IErr>))(resolve(fnT, st))
        : (Ok(undefined) as Result<undefined, IErr>);
    }
    default: {
      return Ok(undefined) as Result<undefined, IErr>;
    }
  }
};
const inferTupleLet = (
  ctx: Ctx,
  param: LamParam,
  body: Expr,
  lamSpan: SpanAt,
  value: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([valueT, st1]) =>
      (([paramT, bodyEnv, st2]: [Ty, Map<string, Scheme>, St]) =>
        _Result_flatMap(
          (st3) =>
            _Result_flatMap(
              ([bodyT, st4]) =>
                Ok(_tuple(bodyT, recordAt(lamSpan, tArrow(paramT, bodyT), st4))) as Result<
                  [Ty, St],
                  IErr
                >,
              inferExpr$(withEnv(ctx, bodyEnv), body, st3),
            ),
          unifyAt(ctx, paramT, valueT, st2, exprSpan(value)),
        ))(bindParam(param, ctx.env, st1)),
    inferExpr$(ctx, value, st),
  );
const inferAppliedAt = (
  ctx: Ctx,
  fn: Expr,
  fnT: Ty,
  args: Expr[],
  builtin: boolean,
  st1: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? ((_v) =>
          _v._tag === "TyFn"
            ? (({ from: fromT, to: toT }) =>
                domainIsOmittableRecord(fromT, st1)
                  ? _Result_flatMap(
                      (st2) => Ok(_tuple(toT, st2)) as Result<[Ty, St], IErr>,
                      fitsAt(ctx, tRecord(RowEmpty as Row), fromT, st1, exprSpan(fn)),
                    )
                  : (([resultT, st2]: [Ty, St]) =>
                      _Result_flatMap(
                        (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
                        unifyAt(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan(fn)),
                      ))(freshVar(st1)))(_v)
            : (([resultT, st2]: [Ty, St]) =>
                _Result_flatMap(
                  (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
                  unifyAt(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan(fn)),
                ))(freshVar(st1)))(resolve(fnT, st1))
      : _Result_flatMap(
          ([resultT, st2]) =>
            _Result_map(
              (_: undefined) => _tuple(resultT, st2),
              checkEqEligible(ctx, fn, fnT, st2, builtin),
            ),
          inferCallArgs(ctx, fnT, args, st1, exprSpan(fn)),
        ))(args);
const inferApplied = (ctx: Ctx, fn: Expr, args: Expr[], st: St): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([fnT, st1]) => inferAppliedAt(ctx, fn, fnT, args, false, st1),
    inferExpr$(ctx, fn, st),
  );
const operandOf = (
  arg: Expr,
  t: Ty,
  st: St,
): { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean } => {
  const ty: Ty = resolve(t, st);
  return {
    ty: ty,
    sp: exprSpan(arg),
    fields: ((_v) =>
      _v._tag === "TyRecord" ? vectorFields(zonk(ty, st)) : (None as Option<string>))(ty),
    known: ((_v) => (_v._tag === "TyVar" ? false : true))(ty),
  };
};
const inferOperands = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  st: St,
): Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(
          _tuple([] as { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], fnT, st),
        ) as Result<
          [{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], Ty, St],
          IErr
        >)
      : _v.length >= 1
        ? (([arg, ...rest]) =>
            _Result_flatMap(
              ([argT, st1]) =>
                ((operand: { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }) =>
                  (([resultT, st2]: [Ty, St]) =>
                    _Result_flatMap(
                      (st3) =>
                        _Result_flatMap(
                          ([operands, leftT, st4]) =>
                            Ok(_tuple([operand, ...operands], leftT, st4)) as Result<
                              [
                                { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[],
                                Ty,
                                St,
                              ],
                              IErr
                            >,
                          inferOperands(ctx, resultT, rest, st3),
                        ),
                      unifyAt(
                        ctx,
                        fnT,
                        tArrow(_Option_isSome(operand.fields) ? tNumber : argT, resultT),
                        st2,
                        operand.sp,
                      ),
                    ))(freshVar(st1)))(operandOf(arg, argT, st1)),
              inferExpr$(ctx, arg, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(args);
const sizesErr: <A, B>(first: { ty: Ty } & A, other: { ty: Ty; sp: SpanAt } & B, st: St) => IErr =
  _curry(3, <A, B>(first: { ty: Ty } & A, other: { ty: Ty; sp: SpanAt } & B, st: St) =>
    typeErr(
      `the two vectors must have the same fields, got ${showType(zonk(first.ty, st))} and ${showType(zonk(other.ty, st))}`,
      other.sp,
    ),
  );
const missingArgErr: (fn: Expr) => IErr = (fn: Expr) =>
  typeErr("with a vector, this function needs all its arguments", exprSpan(fn));
const inferArith = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  word: string,
  fnT: Ty,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([operands, leftT, st1]) =>
      ((_v) =>
        _v.length === 0
          ? (Ok(_tuple(leftT, st1)) as Result<[Ty, St], IErr>)
          : isArrow(resolve(leftT, st1))
            ? (Err(missingArgErr(fn)) as Result<[Ty, St], IErr>)
            : _v.length >= 1
              ? (([first, ...others]) =>
                  ((_v) =>
                    _v[0]._tag === "Some"
                      ? (([{ value: o }]) =>
                          Err(
                            typeErrHelp(
                              "this operand can be a number or a vector",
                              o.sp,
                              "write its type, for example `(k: number) => v * k`",
                            ),
                          ) as Result<[Ty, St], IErr>)(
                          _v as [
                            Extract<
                              [
                                Option<{
                                  known: boolean;
                                  fields: Option<string>;
                                  sp: SpanAt;
                                  ty: Ty;
                                }>,
                                Option<{
                                  fields: Option<string>;
                                  known: boolean;
                                  sp: SpanAt;
                                  ty: Ty;
                                }>,
                              ][0],
                              { _tag: "Some" }
                            >,
                            [
                              Option<{
                                known: boolean;
                                fields: Option<string>;
                                sp: SpanAt;
                                ty: Ty;
                              }>,
                              Option<{
                                fields: Option<string>;
                                known: boolean;
                                sp: SpanAt;
                                ty: Ty;
                              }>,
                            ][1],
                          ],
                        )
                      : _v[1]._tag === "Some"
                        ? (([, { value: o }]) =>
                            Err(sizesErr(first, o, st1)) as Result<[Ty, St], IErr>)(
                            _v as [
                              [
                                Option<{
                                  known: boolean;
                                  fields: Option<string>;
                                  sp: SpanAt;
                                  ty: Ty;
                                }>,
                                Option<{
                                  fields: Option<string>;
                                  known: boolean;
                                  sp: SpanAt;
                                  ty: Ty;
                                }>,
                              ][0],
                              Extract<
                                [
                                  Option<{
                                    known: boolean;
                                    fields: Option<string>;
                                    sp: SpanAt;
                                    ty: Ty;
                                  }>,
                                  Option<{
                                    fields: Option<string>;
                                    known: boolean;
                                    sp: SpanAt;
                                    ty: Ty;
                                  }>,
                                ][1],
                                { _tag: "Some" }
                              >,
                            ],
                          )
                        : ((fields: string) =>
                            ((vecT: Ty) =>
                              ((opT: Ty) =>
                                ((origin: string) =>
                                  Ok(
                                    _tuple(vecT, mark(e, origin, recordNode(fn, opT, st1))),
                                  ) as Result<[Ty, St], IErr>)(
                                  vectorMark(
                                    word,
                                    fields,
                                    map(
                                      (o: {
                                        fields: Option<string>;
                                        known: boolean;
                                        sp: SpanAt;
                                        ty: Ty;
                                      }) => _Option_isSome(o.fields),
                                      operands,
                                    ),
                                  ),
                                ))(
                                reduce(
                                  _curry(
                                    2,
                                    (
                                      t: Ty,
                                      o: {
                                        fields: Option<string>;
                                        known: boolean;
                                        sp: SpanAt;
                                        ty: Ty;
                                      },
                                    ) => tArrow(_Option_isSome(o.fields) ? vecT : tNumber, t),
                                  ),
                                  vecT,
                                  _Array_reverse(operands),
                                ),
                              ))(vectorTy(fields)))(_Option_unwrapOr("", first.fields)))(
                    _tuple(
                      _Array_find(
                        (o: { known: boolean; fields: Option<string>; sp: SpanAt; ty: Ty }) =>
                          !o.known,
                        operands,
                      ),
                      _Array_find(
                        (o: { fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }) =>
                          !eq(o.fields, first.fields),
                        others,
                      ),
                    ),
                  ))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(
        filter(
          (o: { fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }) =>
            _Option_isSome(o.fields),
          operands,
        ),
      ),
    inferOperands(ctx, fnT, args, recordNode(fn, fnT, st)),
  );
const isArrow: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isNumberTy: (t: Ty) => boolean = (t: Ty) =>
  ((_v) => (_v._tag === "TyCon" && _v.name === "number" ? true : false))(t);
const inferEach = (
  ctx: Ctx,
  args: Expr[],
  st: St,
): Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(
          _tuple([] as { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], st),
        ) as Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], St], IErr>)
      : _v.length >= 1
        ? (([arg, ...rest]) =>
            _Result_flatMap(
              ([t, st1]) =>
                _Result_flatMap(
                  ([operands, st2]) =>
                    Ok(_tuple([operandOf(arg, t, st2), ...operands], st2)) as Result<
                      [{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], St],
                      IErr
                    >,
                  inferEach(ctx, rest, st1),
                ),
              inferExpr$(ctx, arg, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(args);
const inferWhole = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  arity: number,
  outT: Ty,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([operands, st1]) =>
      ((_v) =>
        _v[1]._tag === "Some"
          ? (([, { value: o }]) =>
              Err(
                o.known
                  ? typeErr(`this function takes a vector, got ${showType(zonk(o.ty, st1))}`, o.sp)
                  : typeErrHelp(
                      "this function takes a vector, and the type here is not known",
                      o.sp,
                      "write its type, for example `(v: Vec3) => length(v)`",
                    ),
              ) as Result<[Ty, St], IErr>)(
              _v as [
                [
                  { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }[],
                  Option<{ fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }>,
                ][0],
                Extract<
                  [
                    { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }[],
                    Option<{ fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }>,
                  ][1],
                  { _tag: "Some" }
                >,
              ],
            )
          : _v[0].length >= 1 && (([[first, ...others]]) => length(args) === arity)(_v)
            ? (([[first, ...others]]) =>
                _Option_match(
                  _Array_find(
                    (o: { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }) =>
                      !eq(o.fields, first.fields),
                    others,
                  ),
                  () => {
                    const fields: string = _Option_unwrapOr("", first.fields);
                    const vecT: Ty = vectorTy(fields);
                    const toVector: boolean = !isNumberTy(outT);
                    const resultT: Ty = toVector ? vecT : tNumber;
                    const fnT: Ty = reduce(
                      _curry(
                        2,
                        (
                          t: Ty,
                          _: { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt },
                        ) => tArrow(vecT, t),
                      ),
                      resultT,
                      operands,
                    );
                    const st2: St = recordNode(fn, fnT, st1);
                    return Ok(
                      _tuple(
                        resultT,
                        fields === "xyzw" ? st2 : mark(e, padMark(fields, toVector), st2),
                      ),
                    ) as Result<[Ty, St], IErr>;
                  },
                  (o) => Err(sizesErr(first, o, st1)) as Result<[Ty, St], IErr>,
                ))(_v)
            : (Err(typeErr(`this function takes ${show(arity)} vectors`, exprSpan(fn))) as Result<
                [Ty, St],
                IErr
              >))(
        _tuple(
          operands,
          _Array_find(
            (o: { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }) =>
              _Option_isNone(o.fields),
            operands,
          ),
        ),
      ),
    inferEach(ctx, args, st),
  );
const asGpu: (found: Option<Scheme>) => Option<Scheme> = (found: Option<Scheme>) =>
  ((_v) =>
    _v._tag === "Some" && (({ value: sc }) => sc.gpu)(_v)
      ? (({ value: sc }) => Some(sc) as Option<Scheme>)(_v)
      : (None as Option<Scheme>))(found);
const gpuScheme = (ctx: Ctx, fn: Expr): Option<Scheme> =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name }) => asGpu(_Map_get(name, ctx.env)))(_v)
      : _v._tag === "EField" &&
          _v.target._tag === "ERef" &&
          (({ target: { name: alias }, name }) => !_Map_has(alias, ctx.env))(
            _v as Extract<Expr, { _tag: "EField" }> & {
              target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
            },
          )
        ? (({ target: { name: alias }, name }) =>
            asGpu(_Map_get(name, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns))))(
            _v as Extract<Expr, { _tag: "EField" }> & {
              target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
            },
          )
        : (None as Option<Scheme>))(fn);
const isShader = (name: string, sc: Scheme): boolean => sc.gpu && name === "shader";
const shaderNameErr: (sp: SpanAt) => IErr = (sp: SpanAt) =>
  typeErr(
    "'shader' is not a value: call it with a top-level function, such as 'shader(fragment)'",
    sp,
  );
const calledName: (fn: Expr) => string = (fn: Expr) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return name;
    }
    case "EField": {
      const { name } = $match;
      return name;
    }
    default: {
      return "";
    }
  }
};
const inferShaderCall = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  sc: Scheme,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  (([fnT, st1]: [Ty, St]) =>
    _Result_flatMap(
      ([t, st2]) => Ok(_tuple(t, mark(e, "shader", st2))) as Result<[Ty, St], IErr>,
      inferAppliedAt(ctx, fn, fnT, args, false, recordNode(fn, fnT, st1)),
    ))(instantiate(sc, st));
const inferGpuCall = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  fnT: Ty,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  (([params, outT]: [Ty[], Ty]) =>
    _Array_every(isNumberTy, params) && isNumberTy(outT) && !eq(args, [] as Expr[])
      ? inferArith(ctx, e, fn, "fn", fnT, args, st)
      : !eq(params, [] as Ty[]) &&
          _Array_every((t: Ty) => eq(vectorFields(t), Some("xyzw") as Option<string>), params)
        ? inferWhole(ctx, e, fn, length(params), outT, args, st)
        : inferApplied(ctx, fn, args, st))(takeArrows(fnT, 9));
const inferOpCall = (ctx: Ctx, e: Expr, fn: Expr, args: Expr[], st: St): Result<[Ty, St], IErr> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      const $match$ = _Map_get(name, ctx.ops);
      switch ($match$._tag) {
        case "Some": {
          const { value: sc } = $match$;
          return (([t, st1]: [Ty, St]) =>
            _Set_has(name, vectorOps)
              ? inferArith(ctx, e, fn, "op", t, args, st1)
              : inferAppliedAt(ctx, fn, t, args, true, recordAt(exprSpan(fn), t, st1)))(
            instantiate(sc, st),
          );
        }
        case "None": {
          return inferApplied(ctx, fn, args, st);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return inferApplied(ctx, fn, args, st);
    }
  }
};
const inferNormalCall = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v[0]._tag === "ELambda" && _v[0].params.length === 1 && _v[1].length === 1
      ? (([
          {
            params: [param],
            body,
            span: lamSpan,
          },
          [value],
        ]) =>
          isTupleParam(param)
            ? inferTupleLet(ctx, param, body, lamSpan, value, st)
            : inferApplied(ctx, fn, args, st))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ELambda" }>, [Expr, Expr[]][1]],
        )
      : ((_v) =>
          _v._tag === "Some" && (({ value: sc }) => isShader(calledName(fn), sc))(_v)
            ? (({ value: sc }) => inferShaderCall(ctx, e, fn, sc, args, st))(_v)
            : _v._tag === "Some"
              ? (({ value: sc }) => inferGpuCall(ctx, e, fn, sc.ty, args, st))(_v)
              : _v._tag === "None"
                ? inferApplied(ctx, fn, args, st)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(gpuScheme(ctx, fn)))(_tuple(fn, args));
const inferCond = (ctx: Ctx, cond: Expr, st: St): Result<St, IErr> =>
  _Result_flatMap(
    ([condT, st1]) => unifyAt(ctx, condT, tBool, st1, exprSpan(cond)),
    inferExpr$(ctx, cond, st),
  );
const inferTernary = (
  ctx: Ctx,
  cond: Expr,
  thenE: Expr,
  elseE: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    (st1) =>
      _Result_flatMap(
        ([thenT, st2]) =>
          _Result_flatMap(
            ([elseT, st3]) =>
              _Result_flatMap(
                (st4) => Ok(_tuple(thenT, st4)) as Result<[Ty, St], IErr>,
                unifyAt(ctx, thenT, elseT, st3, exprSpan(elseE)),
              ),
            inferExpr$(ctx, elseE, st2),
          ),
        inferExpr$(ctx, thenE, st1),
      ),
    inferCond(ctx, cond, st),
  );
const typeOfMix = (types: Ty[], st: St): Ty =>
  tUnion(map((t: Ty) => widenLits(zonk(t, st)), types));
const unifyAny = (ctx: Ctx, types: Ty[], t: Ty, st: St, sp: SpanAt): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([first, ...rest]) =>
            _Result_match(
              unifyAt(ctx, first, t, st, sp),
              (e) =>
                length(rest) === 0
                  ? (Err(e) as Result<St, IErr>)
                  : _Result_mapErr((_: IErr) => e, unifyAny(ctx, rest, t, st, sp)),
              (st1) => Ok(st1) as Result<St, IErr>,
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(types);
const addBranch = (
  ctx: Ctx,
  mayMix: (a: Ty) => boolean,
  types: Ty[],
  t: Ty,
  st: St,
  sp: SpanAt,
): Result<[Ty[], St], IErr> => {
  const mixes: boolean = _Array_every((b: Ty) => mayMix(widenLits(zonk(b, st))), [...types, t]);
  const isUnion: boolean = ((_v) => (_v._tag === "TyOneOf" ? true : false))(zonk(t, st));
  const $match = unifyAny(ctx, types, t, st, sp);
  switch ($match._tag) {
    case "Ok": {
      const { value: st1 } = $match;
      return Ok(
        _tuple((mixes && isUnion) || length(types) === 0 ? _Array_append(t, types) : types, st1),
      ) as Result<[Ty[], St], IErr>;
    }
    case "Err": {
      const { error: e } = $match;
      return mixes
        ? (Ok(_tuple(_Array_append(t, types), st)) as Result<[Ty[], St], IErr>)
        : (Err(e) as Result<[Ty[], St], IErr>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const addBranches = (
  ctx: Ctx,
  mayMix: (a: Ty) => boolean,
  types: Ty[],
  more: Ty[],
  st: St,
  sp: SpanAt,
): Result<[Ty[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(types, st)) as Result<[Ty[], St], IErr>)
      : _v.length >= 1
        ? (([t, ...rest]) =>
            _Result_flatMap(
              ([types1, st1]) => addBranches(ctx, mayMix, types1, rest, st1, sp),
              addBranch(ctx, mayMix, types, t, st, sp),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(more);
const branchTypes = (
  ctx: Ctx,
  e: Expr,
  mayMix: (a: Ty) => boolean,
  st: St,
): Result<[Ty[], St], IErr> => {
  const $match = e;
  switch ($match._tag) {
    case "ETernary": {
      const { cond, thenE, elseE, span: sp } = $match;
      return _Result_flatMap(
        (st1) =>
          _Result_flatMap(
            ([thenTs, st2]) =>
              _Result_flatMap(
                ([elseTs, st3]) =>
                  _Result_flatMap(
                    ([types, st4]) =>
                      Ok(_tuple(types, recordAt(sp, typeOfMix(types, st4), st4))) as Result<
                        [Ty[], St],
                        IErr
                      >,
                    addBranches(ctx, mayMix, thenTs, elseTs, st3, exprSpan(elseE)),
                  ),
                branchTypes(ctx, elseE, mayMix, st2),
              ),
            branchTypes(ctx, thenE, mayMix, st1),
          ),
        inferCond(ctx, cond, st),
      );
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return _Result_flatMap(
        ([scrutT, st1]) =>
          _Result_flatMap(
            ([types, st2]) =>
              Ok(_tuple(types, recordAt(sp, typeOfMix(types, st2), st2))) as Result<
                [Ty[], St],
                IErr
              >,
            armTypes(ctx, scrutT, [] as Ty[], arms, mayMix, st1),
          ),
        inferExpr$(ctx, scrutinee, st),
      );
    }
    default: {
      return _Result_flatMap(
        ([t, st1]) => Ok(_tuple([t], st1)) as Result<[Ty[], St], IErr>,
        inferExpr$(ctx, e, st),
      );
    }
  }
};
const armTypes = (
  ctx: Ctx,
  scrutT: Ty,
  types: Ty[],
  arms: MatchArm[],
  mayMix: (a: Ty) => boolean,
  st: St,
): Result<[Ty[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(types, st)) as Result<[Ty[], St], IErr>)
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            _Result_flatMap(
              ([armCtx, st1]) =>
                _Result_flatMap(
                  ([bodyTs, st2]) =>
                    _Result_flatMap(
                      ([types1, st3]) => armTypes(ctx, scrutT, types1, rest, mayMix, st3),
                      addBranches(ctx, mayMix, types, bodyTs, st2, exprSpan(arm.body)),
                    ),
                  branchTypes(armCtx, arm.body, mayMix, st1),
                ),
              inferArmHead(ctx, scrutT, arm, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const inferMixed = (
  ctx: Ctx,
  e: Expr,
  mayMix: (a: Ty) => boolean,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([types, st1]) => Ok(_tuple(typeOfMix(types, st1), st1)) as Result<[Ty, St], IErr>,
    branchTypes(ctx, e, mayMix, st),
  );
const inferBindBody = (
  ctx: Ctx,
  param: LamParam,
  paramSpan: SpanAt,
  body: Expr,
  payloadT: Ty,
  mkBody: (a: Ty) => Ty,
  st: St,
): Result<[Ty, St], IErr> =>
  (([paramT, bodyEnv, st1]: [Ty, Map<string, Scheme>, St]) =>
    _Result_flatMap(
      (st2) =>
        ((stNamed: St) =>
          _Result_flatMap(
            ([bodyT, st3]) =>
              (([resT, st4]: [Ty, St]) => {
                const wantBody: Ty = mkBody(resT);
                return _Result_flatMap(
                  (st5) => Ok(_tuple(wantBody, st5)) as Result<[Ty, St], IErr>,
                  unifyAt(ctx, bodyT, wantBody, st4, exprSpan(body)),
                );
              })(freshVar(st3)),
            inferExpr$(withEnv(ctx, bodyEnv), body, stNamed),
          ))(
          _Option_match(
            bindNameOf(param),
            () => st2,
            (name) => recordBinder(paramSpan, payloadT, "let", name, None as Option<string>, st2),
          ),
        ),
      unifyAt(ctx, paramT, payloadT, st1, paramSpan),
    ))(bindParam(param, ctx.env, st));
const inferTwoSlotBind = (
  ctx: Ctx,
  param: LamParam,
  paramSpan: SpanAt,
  value: Expr,
  body: Expr,
  valT: Ty,
  ctor: string,
  st: St,
): Result<[Ty, St], IErr> =>
  (([payloadT, st1]: [Ty, St]) =>
    (([errT, st2]: [Ty, St]) =>
      _Result_flatMap(
        (st3) =>
          inferBindBody(
            ctx,
            param,
            paramSpan,
            body,
            payloadT,
            (resT: Ty) => tCon(ctor, [resT, errT]),
            st3,
          ),
        unifyAt(ctx, valT, tCon(ctor, [payloadT, errT]), st2, exprSpan(value)),
      ))(freshVar(st1)))(freshVar(st));
const inferQuestionBind = (
  ctx: Ctx,
  bind: Expr,
  param: LamParam,
  paramSpan: SpanAt,
  value: Expr,
  body: Expr,
  valT: Ty,
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = resolve(valT, st);
  switch ($match._tag) {
    case "TyVar": {
      return inferTwoSlotBind(
        ctx,
        param,
        paramSpan,
        value,
        body,
        valT,
        "Result",
        mark(bind, "Result", st),
      );
    }
    case "TyCon": {
      const { name } = $match;
      return name === "Option"
        ? (([payloadT, st1]: [Ty, St]) =>
            _Result_flatMap(
              (st2) =>
                inferBindBody(
                  ctx,
                  param,
                  paramSpan,
                  body,
                  payloadT,
                  (resT: Ty) => tCon("Option", [resT]),
                  st2,
                ),
              unifyAt(ctx, valT, tCon("Option", [payloadT]), st1, exprSpan(value)),
            ))(freshVar(mark(bind, "Option", st)))
        : name === "Result"
          ? inferTwoSlotBind(
              ctx,
              param,
              paramSpan,
              value,
              body,
              valT,
              "Result",
              mark(bind, "Result", st),
            )
          : (Err(
              typeErr(
                `let? requires Option or Result, got ${showType(zonk(valT, st))}`,
                exprSpan(value),
              ),
            ) as Result<[Ty, St], IErr>);
    }
    default: {
      return Err(
        typeErr(`let? requires Option or Result, got ${showType(zonk(valT, st))}`, exprSpan(value)),
      ) as Result<[Ty, St], IErr>;
    }
  }
};
const inferLetBind = (
  ctx: Ctx,
  bind: Expr,
  param: LamParam,
  paramSpan: SpanAt,
  monad: string,
  value: Expr,
  body: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([valT, st1]) =>
      monad === "Task"
        ? inferTwoSlotBind(ctx, param, paramSpan, value, body, valT, "Task", st1)
        : inferQuestionBind(ctx, bind, param, paramSpan, value, body, valT, st1),
    inferExpr$(ctx, value, st),
  );
const inferRecordRow = (ctx: Ctx, fields: Field[], st: St): Result<[Row, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(RowEmpty as Row, st)) as Result<[Row, St], IErr>)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            _Result_flatMap(
              ([restRow, st1]) =>
                _Result_flatMap(
                  ([ft, st2]) =>
                    Ok(_tuple(rExtend(f.name, ft, restRow), st2)) as Result<[Row, St], IErr>,
                  inferExpr$(ctx, f.value, st1),
                ),
              inferRecordRow(ctx, rest, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const inferVectorWrites = (
  ctx: Ctx,
  known: string,
  written: string,
  fields: Field[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            ((letters: string[]) =>
              ((want: Option<Ty>) =>
                ((_v) =>
                  _v[0]._tag === "None"
                    ? (Err(typeErr(`record missing field '${f.name}'`, f.nameSpan)) as Result<
                        St,
                        IErr
                      >)
                    : _v[0]._tag === "Some" && _v[1]._tag === "None" && _v[2] === true
                      ? (([{ value: t }, ,]) =>
                          _Result_flatMap(
                            ([got, st1]) =>
                              _Result_flatMap(
                                (st2) =>
                                  inferVectorWrites(ctx, known, concat(written, f.name), rest, st2),
                                unifyAt(ctx, t, got, st1, exprSpan(f.value)),
                              ),
                            inferExpr$(ctx, f.value, st),
                          ))(
                          _v as [
                            Extract<[Option<Ty>, Option<string>, boolean][0], { _tag: "Some" }>,
                            Extract<[Option<Ty>, Option<string>, boolean][1], { _tag: "None" }>,
                            [Option<Ty>, Option<string>, boolean][2],
                          ],
                        )
                      : (Err(
                          typeErr(`'${f.name}' writes a field a second time`, f.nameSpan),
                        ) as Result<St, IErr>))(
                  _tuple(
                    want,
                    _Array_find((l: string) => _Str_contains(l, written), letters),
                    length(_Array_dedupe(letters)) === length(letters),
                  ),
                ))(
                _Str_length(f.name) === 1 && _Str_contains(f.name, known)
                  ? (Some(tNumber) as Option<Ty>)
                  : swizzleTy(known, f.name),
              ))(_Str_split("", f.name)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const inferUpdate = (
  ctx: Ctx,
  base: Expr,
  fields: Field[],
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([row, st1]) =>
      _Result_flatMap(
        ([baseT, st2]) =>
          (([tailVar, st3]: [Row, St]) =>
            _Result_flatMap(
              (st4) => Ok(_tuple(baseT, st4)) as Result<[Ty, St], IErr>,
              unifyAt(ctx, baseT, tRecord(rWithTail(row, tailVar)), st3, sp),
            ))(freshRowVar(st2)),
        inferExpr$(ctx, base, st1),
      ),
    inferRecordRow(ctx, fields, st),
  );
const inferSwizzleUpdate = (
  ctx: Ctx,
  e: Expr,
  base: Expr,
  fields: Field[],
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([baseT, st1]) =>
      _Option_match(
        vectorFields(zonk(baseT, st1)),
        () => inferUpdate(ctx, base, fields, sp, st),
        (known) =>
          _Result_flatMap(
            (st2) => Ok(_tuple(baseT, mark(e, "update", st2))) as Result<[Ty, St], IErr>,
            inferVectorWrites(ctx, known, "", fields, st1),
          ),
      ),
    inferExpr$(ctx, base, st),
  );
const rWithTail = (row: Row, tail: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return tail;
    }
    case "RowVar": {
      const { id } = $match;
      return rVar(id);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField(label, fieldType, rWithTail(rest, tail), optional);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const lookupField$ = (row: Row, name: string): Option<[Ty, boolean]> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType, optional, rest } = $loopMatch;
        if (label === name) {
          return Some(_tuple(fieldType, optional)) as Option<[Ty, boolean]>;
        } else {
          const $recur0 = rest;
          const $recur1 = name;
          row = $recur0;
          name = $recur1;
          continue;
        }
      }
      return None as Option<[Ty, boolean]>;
    }
  }
};
export const lookupField: _Curry<[row: Row, name: string], Option<[Ty, boolean]>> = _curry(
  2,
  lookupField$,
);
const rowEndsEmpty: (row: Row) => boolean = (row: Row) => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowEmpty") {
        return true;
      }
      if ($loopMatch._tag === "RowExtend") {
        const { rest } = $loopMatch;
        row = rest;
        continue;
      }
      if ($loopMatch._tag === "RowVar") {
        return false;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const inferFieldAccess = (
  ctx: Ctx,
  field: Expr,
  target: Expr,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([targetT, st1]) =>
      ((zonked: Ty) => {
        const $match = zonked;
        switch ($match._tag) {
          case "TyRecord": {
            const { row } = $match;
            return ((_v) =>
              _v._tag === "Some"
                ? (({ value: [ft, optional] }) =>
                    optional
                      ? (Ok(_tuple(tCon("Option", [ft]), mark(field, "optional", st1))) as Result<
                          [Ty, St],
                          IErr
                        >)
                      : (Ok(_tuple(ft, st1)) as Result<[Ty, St], IErr>))(
                    _v as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>,
                  )
                : _v._tag === "None"
                  ? _Option_match(
                      _Option_flatMap(
                        (fields: string) => swizzleTy(fields, name),
                        vectorFields(zonked),
                      ),
                      () =>
                        rowEndsEmpty(row)
                          ? (Err(typeErr(`record missing field '${name}'`, sp)) as Result<
                              [Ty, St],
                              IErr
                            >)
                          : inferDuckField(ctx, targetT, name, sp, st1),
                      (t) => Ok(_tuple(t, mark(field, "swizzle", st1))) as Result<[Ty, St], IErr>,
                    )
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(lookupField$(row, name));
          }
          default: {
            return inferDuckField(ctx, targetT, name, sp, st1);
          }
        }
      })(zonk(targetT, st1)),
    inferExpr$(ctx, target, st),
  );
const inferDuckField = (
  ctx: Ctx,
  targetT: Ty,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  (([fieldT, st2]: [Ty, St]) =>
    (([restRow, st3]: [Row, St]) =>
      _Result_flatMap(
        (st4) => Ok(_tuple(fieldT, st4)) as Result<[Ty, St], IErr>,
        unifyAt(ctx, targetT, tRecord(rExtend(name, fieldT, restRow)), st3, sp),
      ))(freshRowVar(st2)))(freshVar(st));
const inferNsField = (
  ctx: Ctx,
  tname: string,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v._tag === "Some" && (({ value: sc }) => isShader(name, sc))(_v)
      ? (({ value: sc }) => Err(shaderNameErr(sp)) as Result<[Ty, St], IErr>)(_v)
      : _v._tag === "Some"
        ? (({ value: sc }) =>
            (([t, st1]: [Ty, St]) => Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>)(
              instantiate(sc, st),
            ))(_v)
        : _v._tag === "None"
          ? (Err(typeErr(`'${tname}' has no member '${name}'`, sp)) as Result<[Ty, St], IErr>)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Map_get(name, _Map_getOr(new Map<string, Scheme>(), tname, ctx.ns)));
const inferInterpParts = (ctx: Ctx, parts: InterpPart[], st: St): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1 && _v[0]._tag === "IPLit"
        ? (([, ...rest]) => inferInterpParts(ctx, rest, st))(
            _v as [Extract<InterpPart[][number], { _tag: "IPLit" }>, ...InterpPart[]],
          )
        : _v.length >= 1 && _v[0]._tag === "IPExpr"
          ? (([{ expr: ex }, ...rest]) =>
              _Result_flatMap(
                ([t, st1]) =>
                  _Result_flatMap(
                    (st2) => inferInterpParts(ctx, rest, st2),
                    unifyAt(ctx, t, tString, st1, exprSpan(ex)),
                  ),
                inferExpr$(ctx, ex, st),
              ))(_v as [Extract<InterpPart[][number], { _tag: "IPExpr" }>, ...InterpPart[]])
          : (() => {
              throw new Error("non-exhaustive match");
            })())(parts);
const inferTupleElems = (ctx: Ctx, elements: Expr[], st: St): Result<[Ty[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple([] as Ty[], st)) as Result<[Ty[], St], IErr>)
      : _v.length >= 1
        ? (([el, ...rest]) =>
            _Result_flatMap(
              ([t, st1]) =>
                _Result_flatMap(
                  ([restTs, st2]) =>
                    Ok(_tuple(_Array_prepend(t, restTs), st2)) as Result<[Ty[], St], IErr>,
                  inferTupleElems(ctx, rest, st1),
                ),
              inferExpr$(ctx, el, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elements);
const inferSeqSlotsElems = (
  ctx: Ctx,
  con: string,
  elem: Ty,
  elements: SeqElem[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([slot, ...rest]) =>
            ((ex: Expr) =>
              _Result_flatMap(
                ([et, st1]) =>
                  ((want: Ty) =>
                    _Result_flatMap(
                      (st2) => inferSeqSlotsElems(ctx, con, elem, rest, st2),
                      unifyAt(ctx, want, et, st1, exprSpan(ex)),
                    ))(
                    ((_v) =>
                      _v._tag === "SEExpr"
                        ? elem
                        : _v._tag === "SESpread"
                          ? tCon(con, [elem])
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(slot),
                  ),
                inferExpr$(ctx, ex, st),
              ))(slotExpr(slot)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elements);
const inferSeqSlots = (
  ctx: Ctx,
  con: string,
  elements: SeqElem[],
  st: St,
): Result<[Ty, St], IErr> =>
  (([elem, st1]: [Ty, St]) =>
    _Result_flatMap(
      (st2) => Ok(_tuple(tCon(con, [elem]), st2)) as Result<[Ty, St], IErr>,
      inferSeqSlotsElems(ctx, con, elem, elements, st1),
    ))(freshVar(st));
const inferMapEntries = (ctx: Ctx, k: Ty, v: Ty, entries: MapEntry[], st: St): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([ent, ...rest]) =>
            _Result_flatMap(
              ([kt, st1]) =>
                _Result_flatMap(
                  (st2) =>
                    _Result_flatMap(
                      ([vt, st3]) =>
                        _Result_flatMap(
                          (st4) => inferMapEntries(ctx, k, v, rest, st4),
                          unifyAt(ctx, v, vt, st3, exprSpan(ent.value)),
                        ),
                      inferExpr$(ctx, ent.value, st2),
                    ),
                  unifyAt(ctx, k, kt, st1, exprSpan(ent.key)),
                ),
              inferExpr$(ctx, ent.key, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(entries);
const inferMapExpr = (ctx: Ctx, entries: MapEntry[], st: St): Result<[Ty, St], IErr> =>
  (([k, st1]: [Ty, St]) =>
    (([v, st2]: [Ty, St]) =>
      _Result_flatMap(
        (st3) => Ok(_tuple(tCon("Map", [k, v]), st3)) as Result<[Ty, St], IErr>,
        inferMapEntries(ctx, k, v, entries, st2),
      ))(freshVar(st1)))(freshVar(st));
const mergeEnvBindingsFrom: <A>(
  keys: A[],
  bindings: Map<A, Ty>,
  env: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(3, <A>(keys: A[], bindings: Map<A, Ty>, env: Map<A, Scheme>) =>
  ((_v) =>
    _v.length === 0
      ? env
      : _v.length >= 1
        ? (([k, ...rest]) =>
            _Option_match(
              _Map_get(k, bindings),
              () => mergeEnvBindingsFrom(rest, bindings, env),
              (t) => mergeEnvBindingsFrom(rest, bindings, _Map_set(k, mono(t), env)),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(keys),
);
const mergeEnvBindings: <A>(bindings: Map<A, Ty>, env: Map<A, Scheme>) => Map<A, Scheme> = _curry(
  2,
  <A>(bindings: Map<A, Ty>, env: Map<A, Scheme>) =>
    mergeEnvBindingsFrom(_Map_keys(bindings), bindings, env),
);
const inferArmHead = (ctx: Ctx, scrutT: Ty, arm: MatchArm, st: St): Result<[Ctx, St], IErr> =>
  _Result_flatMap(
    ([patT, bindings, st1]) =>
      _Result_flatMap(
        (st2) =>
          ((armCtx: Ctx) =>
            _Result_flatMap(
              (st3) => Ok(_tuple(armCtx, st3)) as Result<[Ctx, St], IErr>,
              _Option_match(
                arm.guard,
                () => Ok(st2) as Result<St, IErr>,
                (g) =>
                  _Result_flatMap(
                    ([guardT, stg]) => unifyAt(ctx, tBool, guardT, stg, exprSpan(g)),
                    inferExpr$(armCtx, g, st2),
                  ),
              ),
            ))(withEnv(ctx, mergeEnvBindings(bindings, ctx.env))),
        unifyAt(ctx, scrutT, patT, st1, patSpan(arm.pattern)),
      ),
    inferPat(ctx, arm.pattern, st),
  );
const inferArms = (ctx: Ctx, scrutT: Ty, resultT: Ty, arms: MatchArm[], st: St): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            _Result_flatMap(
              ([armCtx, st1]) =>
                _Result_flatMap(
                  ([bodyT, st2]) =>
                    _Result_flatMap(
                      (st3) => inferArms(ctx, scrutT, resultT, rest, st3),
                      unifyAt(ctx, resultT, bodyT, st2, exprSpan(arm.body)),
                    ),
                  inferExpr$(armCtx, arm.body, st1),
                ),
              inferArmHead(ctx, scrutT, arm, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const inferMatch = (ctx: Ctx, scrutinee: Expr, arms: MatchArm[], st: St): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([scrutT, st1]) =>
      (([resultT, st2]: [Ty, St]) =>
        _Result_flatMap(
          (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
          inferArms(ctx, scrutT, resultT, arms, st2),
        ))(freshVar(st1)),
    inferExpr$(ctx, scrutinee, st),
  );
const inferExpr$ = (ctx: Ctx, e: Expr, st: St): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([t, st1]) => Ok(_tuple(t, recordNode(e, t, st1))) as Result<[Ty, St], IErr>,
    inferExprRaw(ctx, e, st),
  );
/**
 * The type of `e` and the state. Records every node's type at its span, so the
 * TypeScript backend can annotate lambda parameters and empty literals
 * (ADR 0090).
 */
export const inferExpr: _Curry<[ctx: Ctx, e: Expr, st: St], Result<[Ty, St], IErr>> = _curry(
  3,
  inferExpr$,
);
const recordNode = (e: Expr, t: Ty, st: St): St => {
  const $match = e;
  switch ($match._tag) {
    case "EField": {
      const { name, span: sp } = $match;
      return recordBinder(sp, t, "property", name, None as Option<string>, st);
    }
    default: {
      return recordAt(exprSpan(e), t, st);
    }
  }
};
const inferExprRaw = (ctx: Ctx, e: Expr, st: St): Result<[Ty, St], IErr> => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return Ok(_tuple(tNumber, st)) as Result<[Ty, St], IErr>;
    }
    case "EUnit": {
      return Ok(_tuple(tUnit, st)) as Result<[Ty, St], IErr>;
    }
    case "EBool": {
      return Ok(_tuple(tBool, st)) as Result<[Ty, St], IErr>;
    }
    case "EStr": {
      const { value } = $match;
      return Ok(_tuple(tLit(value), st)) as Result<[Ty, St], IErr>;
    }
    case "ERef": {
      const { name, span: sp } = $match;
      return ((_v) =>
        _v._tag === "Some" && (({ value: sc }) => isShader(name, sc))(_v)
          ? (({ value: sc }) => Err(shaderNameErr(sp)) as Result<[Ty, St], IErr>)(_v)
          : _v._tag === "Some"
            ? (({ value: sc }) =>
                (([t, st1]: [Ty, St]) =>
                  Ok(
                    _tuple(
                      t,
                      _Option_match(
                        _Map_get(name, ctx.letOwner),
                        () => st1,
                        (vsp) => noteUse(vsp, t, st1),
                      ),
                    ),
                  ) as Result<[Ty, St], IErr>)(instantiate(sc, st)))(_v)
            : _v._tag === "None"
              ? ctx.open
                ? _Set_has(name, ctx.localNames)
                  ? (Err(
                      typeErrHelp(
                        `'${name}' is not in scope here`,
                        sp,
                        "it is bound elsewhere in this file, but not around this use — check the binder's extent",
                      ),
                    ) as Result<[Ty, St], IErr>)
                  : (([t, st1]: [Ty, St]) => Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>)(
                      freshVar(st),
                    )
                : _Option_match(
                    closestName(name, _Map_keys(ctx.env)),
                    () =>
                      Err(
                        typeErrHelp(
                          `unbound variable '${name}'`,
                          sp,
                          "bind the name before using it, or check the spelling",
                        ),
                      ) as Result<[Ty, St], IErr>,
                    (hint) =>
                      Err(
                        typeErrSuggest(
                          `unbound variable '${name}'`,
                          sp,
                          `did you mean '${hint}'?`,
                          hint,
                        ),
                      ) as Result<[Ty, St], IErr>,
                  )
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(_Map_get(name, ctx.env));
    }
    case "ELambda": {
      const { params, body } = $match;
      return (([posParams, labParams]: [LamParam[], LamParam[]]) =>
        _Result_flatMap(
          ([posTypes, posEnv, vars, st1]) =>
            _Result_flatMap(
              ([labFields, st2]) =>
                (([types, bodyEnv, st3]: [Ty[], Map<string, Scheme>, St]) =>
                  _Result_flatMap(
                    ([bodyT, st4]) =>
                      Ok(
                        _tuple(
                          arrowChain(types, bodyT),
                          recordNameParamsFrom(posParams, posTypes, st4),
                        ),
                      ) as Result<[Ty, St], IErr>,
                    inferExpr$(withEnv(ctx, bodyEnv), body, st3),
                  ))(bindLabels(labParams, labFields, posTypes, posEnv, st2)),
              labFieldsFrom(ctx, labParams, posEnv, vars, st1),
            ),
          bindParams(ctx, posParams, st),
        ))(splitParams(params));
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: _span } = $match;
      const $match$ = value;
      switch ($match$._tag) {
        case "ELambda": {
          return (([group, tail]: [
            {
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              sp: SpanAt;
            }[],
            Expr,
          ]) => {
            const lets: Stmt[] = map(
              (g: {
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                sp: SpanAt;
              }) =>
                Ast.SLet(
                  g.name,
                  g.ns,
                  g.annot,
                  groupLambda(g),
                  false,
                  None as Option<string>,
                  g.sp,
                ),
              group,
            );
            return (([localCtx, localSt, localErrs]: [Ctx, St, IErr[]]) => {
              const $match$$ = _Array_get(0, localErrs);
              switch ($match$$._tag) {
                case "Some": {
                  const { value: firstErr } = $match$$;
                  return Err(firstErr) as Result<[Ty, St], IErr>;
                }
                case "None": {
                  return inferExpr$(localCtx, tail, localSt);
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            })(inferGroups$(ctx, letGroups(lets), st, noErrs));
          })(localGroup(e));
        }
        default: {
          return _Result_flatMap(
            ([valT, st1]) =>
              _Result_flatMap(
                ([pinned, st2]) =>
                  ((widen: boolean) =>
                    ((sc: Scheme) =>
                      ((vsp: SpanAt) =>
                        (($ctx: Ctx) =>
                          inferExpr$(
                            $ctx,
                            body,
                            noteLet(
                              vsp,
                              recordBinder(
                                nameSpan,
                                pinned,
                                "let",
                                name,
                                None as Option<string>,
                                st2,
                              ),
                            ),
                          ))(
                          withLets(
                            ctx,
                            _Map_set(name, sc, ctx.env),
                            _Map_set(name, vsp, ctx.letOwner),
                          ),
                        ))(exprSpan(value)))(
                      generalizeOver(ctx.env, ctx.scopeNames, pinned, st2, widen),
                    ))(
                    _Option_match(
                      annot,
                      () => true,
                      () => false,
                    ),
                  ),
                _Option_match(
                  annot,
                  () => Ok(_tuple(valT, st1)) as Result<[Ty, St], IErr>,
                  (te) => pinTo(ctx, te, value, valT, st1),
                ),
              ),
            inferExpr$(ctx, value, st),
          );
        }
      }
    }
    case "ELetBind": {
      const { param, paramSpan, monad, value, body } = $match;
      return inferLetBind(ctx, e, param, paramSpan, monad, value, body, st);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      const api: InferApi = {
        inferExpr: _curry(2, (e: Expr, st0: St) => inferExpr$(ctx, e, st0)),
        inferMixed: _curry(3, (e: Expr, mayMix: (a: Ty) => boolean, st0: St) =>
          inferMixed(ctx, e, mayMix, st0),
        ),
        unify: _curry(4, (left: Ty, right: Ty, st0: St, sp: SpanAt) =>
          unifyAt(ctx, left, right, st0, sp),
        ),
        passTo: _curry(4, (argT: Ty, paramT: Ty, st0: St, sp: SpanAt) =>
          hasOptionalField(paramT, st0)
            ? fitsAt(ctx, argT, paramT, st0, sp)
            : unifyAt(ctx, argT, paramT, st0, sp),
        ),
      };
      return _Result_flatMap(
        (claimed) =>
          _Option_match(
            claimed,
            () =>
              eq(origin, Some("op") as Option<string>)
                ? inferOpCall(ctx, e, fn, args, st)
                : inferNormalCall(ctx, e, fn, args, st),
            (r) => Ok(r) as Result<[Ty, St], IErr>,
          ),
        runInferCallHooks(inferCallHooksOf(ctx.plugins), fn, args, origin, st, api),
      );
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return inferExpr$(ctx, pipeAsCall(left, right, fast, sp), st);
    }
    case "EDo": {
      const { exprs } = $match;
      return inferDo(ctx, exprs, st);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return inferTernary(ctx, cond, thenE, elseE, st);
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      const $match$ = spread;
      switch ($match$._tag) {
        case "None": {
          return _Result_flatMap(
            ([row, st1]) => Ok(_tuple(tRecord(row), st1)) as Result<[Ty, St], IErr>,
            inferRecordRow(ctx, fields, st),
          );
        }
        case "Some": {
          const { value: base } = $match$;
          return _Array_some((f: Field) => isSwizzle(f.name), fields)
            ? inferSwizzleUpdate(ctx, e, base, fields, sp, st)
            : inferUpdate(ctx, base, fields, sp, st);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "EField": {
      const { target, name, span: sp } = $match;
      const $match$ = target;
      switch ($match$._tag) {
        case "ERef": {
          const { name: tname } = $match$;
          return _Map_has(tname, ctx.ns) && !_Map_has(tname, ctx.env)
            ? inferNsField(ctx, tname, name, sp, st)
            : inferFieldAccess(ctx, e, target, name, sp, st);
        }
        default: {
          return inferFieldAccess(ctx, e, target, name, sp, st);
        }
      }
    }
    case "ETuple": {
      const { elements } = $match;
      return _Result_flatMap(
        ([elems, st1]) => Ok(_tuple(tTuple(elems), st1)) as Result<[Ty, St], IErr>,
        inferTupleElems(ctx, elements, st),
      );
    }
    case "EArr": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "Array", elements, st);
    }
    case "EList": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "List", elements, st);
    }
    case "ESet": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "Set", elements, st);
    }
    case "EMap": {
      const { entries } = $match;
      return inferMapExpr(ctx, entries, st);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return inferMatch(ctx, scrutinee, arms, st);
    }
    case "ELoop": {
      const { params, body } = $match;
      return _Result_flatMap(
        ([frame, bodyEnv, bodyOwner, st1]) =>
          inferExpr$(
            {
              ...ctx,
              env: bodyEnv,
              loopStack: _Array_prepend(frame, ctx.loopStack),
              letOwner: bodyOwner,
            },
            body,
            st1,
          ),
        inferLoopParamsFrom(ctx, params, 0, ctx.env, [] as Ty[], ctx.letOwner, st),
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return inferRecur(ctx, args, sp, st);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Result_flatMap(
        (st1) => Ok(_tuple(tString, st1)) as Result<[Ty, St], IErr>,
        inferInterpParts(ctx, parts, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferDo = (ctx: Ctx, exprs: Expr[], st: St): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Err(typeErr("internal: empty do block", { start: 0, end: 0 })) as Result<[Ty, St], IErr>)
      : _v.length === 1
        ? (([last]) => inferExpr$(ctx, last, st))(_v)
        : _v.length >= 1
          ? (([first, ...rest]) =>
              _Result_flatMap(([, st1]) => inferDo(ctx, rest, st1), inferExpr$(ctx, first, st)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);

/**
 * `t`, the type of `value`, pinned to a binding's annotation (ADR 0044, 0081).
 * Do this before the binding generalizes: a literal against a union then keeps
 * the union and does not widen to `string`.
 */
const pinTo = (ctx: Ctx, te: TypeExpr, value: Expr, t: Ty, st: St): Result<[Ty, St], IErr> =>
  (([annotT, , st1]: [Ty, Map<string, Ty>, St]) =>
    _Result_map(
      (st2: St) => _tuple(annotT, st2),
      fitsValue(ctx, value, t, annotT, st1, typeSpan(te)),
    ))(lowerAnnot(ctx, te, new Map<string, Ty>(), st));
const lambdaArity: (params: LamParam[]) => number = (params: LamParam[]) =>
  (([posParams, labParams]: [LamParam[], LamParam[]]) =>
    max(1, length(posParams) + (length(labParams) === 0 ? 0 : 1)))(splitParams(params));
const returnsOptional = (value: Expr, expected: Ty, st: St): boolean => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return (([, ret]: [Ty[], Ty]) => hasOptionalField(ret, st) || returnsOptional(body, ret, st))(
        takeArrows(zonk(expected, st), lambdaArity(params)),
      );
    }
    default: {
      return false;
    }
  }
};
const fitsValue = (
  ctx: Ctx,
  value: Expr,
  actual: Ty,
  expected: Ty,
  st: St,
  sp: SpanAt,
): Result<St, IErr> =>
  ((_v) =>
    _v._tag === "ELambda" &&
    (({ params, body, span: lamSpan }) => returnsOptional(value, expected, st))(_v)
      ? (({ params, body, span: lamSpan }) =>
          _Result_map(
            (st1: St) => recordAt(lamSpan, expected, st1),
            fitsReturn(ctx, lambdaArity(params), body, actual, expected, st, sp),
          ))(_v)
      : fitsAt(ctx, actual, expected, st, sp))(value);
const fitsReturn = (
  ctx: Ctx,
  arity: number,
  body: Expr,
  actual: Ty,
  expected: Ty,
  st: St,
  sp: SpanAt,
): Result<St, IErr> =>
  arity === 0
    ? fitsValue(ctx, body, actual, expected, st, sp)
    : ((_v) =>
        _v[0]._tag === "TyFn" && _v[1]._tag === "TyFn"
          ? (([{ from: af, to: at }, { from: ef, to: et }]) =>
              _Result_flatMap(
                (st1) => fitsReturn(ctx, arity - 1, body, at, et, st1, sp),
                unifyAt(ctx, af, ef, st, sp),
              ))(
              _v as [
                Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
                Extract<[Ty, Ty][1], { _tag: "TyFn" }>,
              ],
            )
          : fitsAt(ctx, actual, expected, st, sp))(
        _tuple(resolve(actual, st), resolve(expected, st)),
      );
const tieMember = (
  ctx: Ctx,
  selfT: Ty,
  annot: Option<TypeExpr>,
  value: Expr,
  t: Ty,
  span: SpanAt,
  st: St,
): Result<[Ty, St], MemberErr> => {
  const $match = annot;
  switch ($match._tag) {
    case "None": {
      return _Result_mapErr(
        (err: IErr) => ({ err: err, st: st }),
        _Result_map((st1: St) => _tuple(t, st1), unifyAt(ctx, selfT, t, st, span)),
      );
    }
    case "Some": {
      const { value: te } = $match;
      return (([annotT, , st1]: [Ty, Map<string, Ty>, St]) => {
        const bodyT: Ty = returnsOptional(value, annotT, st1) ? annotT : t;
        const $match$ = unifyAt(ctx, selfT, bodyT, st1, span);
        switch ($match$._tag) {
          case "Err": {
            const { error: err } = $match$;
            return Err({ err: err, st: st }) as Result<[Ty, St], MemberErr>;
          }
          case "Ok": {
            const { value: st2 } = $match$;
            return _Result_mapErr(
              (err: IErr) => ({ err: err, st: st2 }),
              _Result_map(
                (st3: St) => _tuple(annotT, st3),
                fitsValue(ctx, value, t, annotT, st2, typeSpan(te)),
              ),
            );
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      })(lowerAnnot(ctx, te, new Map<string, Ty>(), st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferMember = (
  ctx: Ctx,
  name: string,
  annot: Option<TypeExpr>,
  value: Expr,
  span: SpanAt,
  st: St,
): Result<[Ty, St], MemberErr> =>
  ((_v) =>
    _v._tag === "Err"
      ? (({ error: e }) => Err({ err: e, st: st }) as Result<[Ty, St], MemberErr>)(_v)
      : _v._tag === "Ok"
        ? (({ value: [t, st1] }) =>
            _Option_match(
              _Map_get(name, ctx.env),
              () =>
                Err({
                  err: typeErr(`internal: missing self-binding for '${name}'`, span),
                  st: st1,
                }) as Result<[Ty, St], MemberErr>,
              (selfSc) => tieMember(ctx, selfSc.ty, annot, value, t, span, st1),
            ))(_v as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(inferExpr$(ctx, value, st));
const inferGroupFrom = (
  ctx: Ctx,
  group: Stmt[],
  st: St,
  errs: IErr[],
): [Map<string, Ty>, St, IErr[]] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(new Map<string, Ty>(), st, errs)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name, nameSpan, annot, value, doc, span }) =>
                    ((_v) =>
                      _v._tag === "Err"
                        ? (({ error: me }) =>
                            inferGroupFrom(ctx, rest, me.st, _Array_append(me.err, errs)))(_v)
                        : _v._tag === "Ok"
                          ? (({ value: [pinned, st3] }) =>
                              ((stNamed: St) =>
                                (([restTypes, st4, errs1]: [Map<string, Ty>, St, IErr[]]) =>
                                  _tuple(_Map_set(name, pinned, restTypes), st4, errs1))(
                                  inferGroupFrom(ctx, rest, stNamed, errs),
                                ))(
                                _Str_startsWith("$", name)
                                  ? st3
                                  : recordBinder(nameSpan, pinned, "let", name, doc, st3),
                              ))(_v as Extract<Result<[Ty, St], MemberErr>, { _tag: "Ok" }>)
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(inferMember(ctx, name, annot, value, span, st)))(_v)
                : inferGroupFrom(ctx, rest, st, errs))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const inferGroups$ = (ctx: Ctx, groups: Stmt[][], st: St, errs: IErr[]): [Ctx, St, IErr[]] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(ctx, st, errs)
      : _v.length >= 1
        ? (([group, ...rest]) =>
            (([inner, st1]: [Ctx, St]) =>
              (([bodyTypes, st2, errs1]: [Map<string, Ty>, St, IErr[]]) =>
                (([after, st3]: [Ctx, St]) => inferGroups$(after, rest, st3, errs1))(
                  closeGroup(ctx, inner, group, bodyTypes, st2),
                ))(inferGroupFrom(inner, group, st1, errs)))(openGroup(ctx, group, st)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(groups);
/**
 * Infer `groups` in order. Returns the scope after them, the state and `errs`
 * with one diagnostic for each member that failed: a failure does not stop the
 * others (ADR 0004 §3).
 */
export const inferGroups: _Curry<
  [ctx: Ctx, groups: Stmt[][], st: St, errs: IErr[]],
  [Ctx, St, IErr[]]
> = _curry(4, inferGroups$);
