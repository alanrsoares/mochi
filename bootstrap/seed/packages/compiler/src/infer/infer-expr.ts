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
import type { AliasInfo, Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { HostPlugin, InferApi } from "../extensions/plugin";

/**
 * A group member that failed to type: its diagnostic, and the state the rest
 * of the group resumes from. src/infer.ts mutates its substitution in place,
 * so whatever a member solved before failing stays solved; carrying the
 * state back is the same thing, done functionally.
 */
export type MemberErr = { err: IErr; st: St };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_get,
  _Array_prepend,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Result_match,
  _Set_has,
  _Str_startsWith,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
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
  _tuple,
  eq,
  filter,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { groupLambda, localGroup, splitParams } from "../ast/names";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan, patSpan } from "../ast/spans";
import { slotExpr } from "../ast/walk";
import { closestName } from "../errors/suggest";
import { inferCallHooksOf, runInferCallHooks } from "../extensions/extensions";
import * as Env from "./infer-ctx";
import { fitsAt, lowerAnnot, pinTo, unifyAt, withEnv, withLets } from "./infer-ctx";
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
  tArrow,
  tCon,
  tLit,
  tRecord,
  tTuple,
  tUnit,
  TyCon,
  TyFn,
  TyRecord,
  TyVar,
  zonk,
} from "./types";
import * as Types from "./types";
const inferLoopParamsFrom = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  params: LoopParam[],
  i: number,
  envAcc: Map<string, Scheme>,
  frameAcc: Ty[],
  ownerAcc: Map<string, SpanAt>,
  st: St,
): Result<[Ty[], Map<string, Scheme>, Map<string, SpanAt>, St], IErr> =>
  _Option_match(
    _Array_get(i, params),
    () =>
      Ok(_tuple(frameAcc, envAcc, ownerAcc, st)) as Result<
        [Ty[], Map<string, Scheme>, Map<string, SpanAt>, St],
        IErr
      >,
    (p) =>
      _Result_flatMap(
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
      ),
  );
const unifyRecurArgsFrom = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  args: Expr[],
  frame: Ty[],
  i: number,
  st: St,
): Result<St, IErr> =>
  _Option_match(
    _Array_get(i, args),
    () => Ok(st) as Result<St, IErr>,
    (a) =>
      _Result_flatMap(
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
      ),
  );
const inferRecur = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  args: Expr[],
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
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
const domainNeedsFits = (t: Ty, st: St): boolean => {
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
                        domainNeedsFits(fromT, st1)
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
const isBuiltinCall = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  name: string,
): boolean => _Map_has(name, ctx.letOwner) === false && _Set_has(name, ctx.localNames) === false;
const reachesList: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "List"
      ? true
      : _v._tag === "TyCon" && _v.name === "Task"
        ? false
        : _v._tag === "TyCon" && _v.name === "Promise"
          ? false
          : _v._tag === "TyCon"
            ? (({ args: targs }) => length(filter(reachesList, targs)) > 0)(_v)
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
const inferApplied = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  fn: Expr,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([fnT, st1]) => inferAppliedAt(ctx, fn, fnT, args, false, st1),
    inferExpr$(ctx, fn, st),
  );
const inferOpCall = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  fn: Expr,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_match(
        _Map_get(name, ctx.ops),
        () => inferApplied(ctx, fn, args, st),
        (sc) =>
          (([t, st1]: [Ty, St]) =>
            inferAppliedAt(ctx, fn, t, args, true, recordAt(exprSpan(fn), t, st1)))(
            instantiate(sc, st),
          ),
      );
    }
    default: {
      return inferApplied(ctx, fn, args, st);
    }
  }
};
const inferNormalCall = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
      : inferApplied(ctx, fn, args, st))(_tuple(fn, args));
const inferTernary = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  cond: Expr,
  thenE: Expr,
  elseE: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([condT, st1]) =>
      _Result_flatMap(
        (st2) =>
          _Result_flatMap(
            ([thenT, st3]) =>
              _Result_flatMap(
                ([elseT, st4]) =>
                  _Result_flatMap(
                    (st5) => Ok(_tuple(thenT, st5)) as Result<[Ty, St], IErr>,
                    unifyAt(ctx, thenT, elseT, st4, exprSpan(elseE)),
                  ),
                inferExpr$(ctx, elseE, st3),
              ),
            inferExpr$(ctx, thenE, st2),
          ),
        unifyAt(ctx, condT, tBool, st1, exprSpan(cond)),
      ),
    inferExpr$(ctx, cond, st),
  );
const inferBindBody = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
const inferRecordRow = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  fields: Field[],
  st: St,
): Result<[Row, St], IErr> =>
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
const lookupField = (row: Row, name: string): Option<[Ty, boolean]> => {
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  field: Expr,
  target: Expr,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([targetT, st1]) =>
      ((zonked: Ty) =>
        ((_v) =>
          _v._tag === "TyRecord"
            ? (({ row }) =>
                ((_v) =>
                  _v._tag === "Some"
                    ? (({ value: [ft, optional] }) =>
                        optional
                          ? (Ok(
                              _tuple(tCon("Option", [ft]), mark(field, "optional", st1)),
                            ) as Result<[Ty, St], IErr>)
                          : (Ok(_tuple(ft, st1)) as Result<[Ty, St], IErr>))(
                        _v as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>,
                      )
                    : _v._tag === "None"
                      ? rowEndsEmpty(row)
                        ? (Err(typeErr(`record missing field '${name}'`, sp)) as Result<
                            [Ty, St],
                            IErr
                          >)
                        : inferDuckField(ctx, targetT, name, sp, st1)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(lookupField(row, name)))(_v)
            : inferDuckField(ctx, targetT, name, sp, st1))(zonked))(zonk(targetT, st1)),
    inferExpr$(ctx, target, st),
  );
const inferDuckField = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  tname: string,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Option_match(
    _Map_get(name, _Map_getOr(new Map<string, Scheme>(), tname, ctx.ns)),
    () => Err(typeErr(`'${tname}' has no member '${name}'`, sp)) as Result<[Ty, St], IErr>,
    (sc) =>
      (([t, st1]: [Ty, St]) => Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>)(instantiate(sc, st)),
  );
const inferInterpParts = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  parts: InterpPart[],
  st: St,
): Result<St, IErr> =>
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
const inferTupleElems = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  elements: Expr[],
  st: St,
): Result<[Ty[], St], IErr> =>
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  con: string,
  elements: SeqElem[],
  st: St,
): Result<[Ty, St], IErr> =>
  (([elem, st1]: [Ty, St]) =>
    _Result_flatMap(
      (st2) => Ok(_tuple(tCon(con, [elem]), st2)) as Result<[Ty, St], IErr>,
      inferSeqSlotsElems(ctx, con, elem, elements, st1),
    ))(freshVar(st));
const inferMapEntries = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  k: Ty,
  v: Ty,
  entries: MapEntry[],
  st: St,
): Result<St, IErr> =>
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
const inferMapExpr = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  entries: MapEntry[],
  st: St,
): Result<[Ty, St], IErr> =>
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
const inferArms = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  scrutT: Ty,
  resultT: Ty,
  arms: MatchArm[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            _Result_flatMap(
              ([patT, bindings, st1]) =>
                _Result_flatMap(
                  (st2) =>
                    ((armCtx: {
                      env: Map<string, Scheme>;
                      open: boolean;
                      ns: Map<string, Map<string, Scheme>>;
                      aliasMap: Map<string, AliasInfo>;
                      plugins: HostPlugin[];
                      ops: Map<string, Scheme>;
                      loopStack: Ty[][];
                      letOwner: Map<string, SpanAt>;
                      localNames: Set<string>;
                      scopeNames: string[];
                    }) =>
                      _Result_flatMap(
                        (st3) =>
                          _Result_flatMap(
                            ([bodyT, st4]) =>
                              _Result_flatMap(
                                (st5) => inferArms(ctx, scrutT, resultT, rest, st5),
                                unifyAt(ctx, resultT, bodyT, st4, exprSpan(arm.body)),
                              ),
                            inferExpr$(armCtx, arm.body, st3),
                          ),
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
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const inferMatch = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  scrutinee: Expr,
  arms: MatchArm[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([scrutT, st1]) =>
      (([resultT, st2]: [Ty, St]) =>
        _Result_flatMap(
          (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
          inferArms(ctx, scrutT, resultT, arms, st2),
        ))(freshVar(st1)),
    inferExpr$(ctx, scrutinee, st),
  );
const inferExpr$ = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  e: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([t, st1]) =>
      Ok(
        _tuple(
          t,
          ((_v) =>
            _v._tag === "EField"
              ? (({ name, span: sp }) =>
                  recordBinder(sp, t, "property", name, None as Option<string>, st1))(_v)
              : recordAt(exprSpan(e), t, st1))(e),
        ),
      ) as Result<[Ty, St], IErr>,
    inferExprRaw(ctx, e, st),
  );
/**
 * Recording wrapper over `inferExprRaw` (mirrors src/infer.ts's `infer`):
 * every expression node's inferred type lands in `st.recorded`, keyed by span,
 * so the TS backend can annotate lambda params and empty literals (ADR 0090).
 */
export const inferExpr: _Curry<
  [
    ctx: {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: HostPlugin[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    e: Expr,
    st: St,
  ],
  Result<[Ty, St], IErr>
> = _curry(3, inferExpr$);
const inferExprRaw = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  e: Expr,
  st: St,
): Result<[Ty, St], IErr> => {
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
      return _Option_match(
        _Map_get(name, ctx.env),
        () =>
          ctx.open
            ? _Set_has(name, ctx.localNames)
              ? (Err(
                  typeErrHelp(
                    `'${name}' is not in scope here`,
                    sp,
                    "it is bound elsewhere in this file, but not around this use — check the binder's extent",
                  ),
                ) as Result<[Ty, St], IErr>)
              : (([t, st1]: [Ty, St]) => Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>)(freshVar(st))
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
              ),
        (sc) =>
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
            ) as Result<[Ty, St], IErr>)(instantiate(sc, st)),
      );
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
            return (([localCtx, localSt, localErrs]: [
              {
                env: Map<string, Scheme>;
                open: boolean;
                ns: Map<string, Map<string, Scheme>>;
                aliasMap: Map<string, AliasInfo>;
                plugins: HostPlugin[];
                ops: Map<string, Scheme>;
                loopStack: Ty[][];
                letOwner: Map<string, SpanAt>;
                localNames: Set<string>;
                scopeNames: string[];
              },
              St,
              IErr[],
            ]) =>
              _Option_match(
                _Array_get(0, localErrs),
                () => inferExpr$(localCtx, tail, localSt),
                (firstErr) => Err(firstErr) as Result<[Ty, St], IErr>,
              ))(inferGroups$(ctx, letGroups(lets), st, noErrs));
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
                        (($ctx: {
                          env: Map<string, Scheme>;
                          open: boolean;
                          ns: Map<string, Map<string, Scheme>>;
                          aliasMap: Map<string, AliasInfo>;
                          plugins: HostPlugin[];
                          ops: Map<string, Scheme>;
                          loopStack: Ty[][];
                          letOwner: Map<string, SpanAt>;
                          localNames: Set<string>;
                          scopeNames: string[];
                        }) =>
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
                  (te) => pinTo(ctx, te, valT, st1),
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
        unify: _curry(4, (left: Ty, right: Ty, st0: St, sp: SpanAt) =>
          unifyAt(ctx, left, right, st0, sp),
        ),
      };
      return _Result_flatMap(
        (claimed) =>
          _Option_match(
            claimed,
            () =>
              eq(origin, Some("op") as Option<string>)
                ? inferOpCall(ctx, fn, args, st)
                : inferNormalCall(ctx, fn, args, st),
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
      return _Option_match(
        spread,
        () =>
          _Result_flatMap(
            ([row, st1]) => Ok(_tuple(tRecord(row), st1)) as Result<[Ty, St], IErr>,
            inferRecordRow(ctx, fields, st),
          ),
        (spreadExpr) =>
          _Result_flatMap(
            ([row, st1]) =>
              _Result_flatMap(
                ([baseT, st2]) =>
                  (([tailVar, st3]: [Row, St]) =>
                    _Result_flatMap(
                      (st4) => Ok(_tuple(baseT, st4)) as Result<[Ty, St], IErr>,
                      unifyAt(ctx, baseT, tRecord(rWithTail(row, tailVar)), st3, sp),
                    ))(freshRowVar(st2)),
                inferExpr$(ctx, spreadExpr, st1),
              ),
            inferRecordRow(ctx, fields, st),
          ),
      );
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
const inferDo = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  exprs: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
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

const inferMember = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
              (selfSc) =>
                _Result_match(
                  unifyAt(ctx, selfSc.ty, t, st1, span),
                  (e) => Err({ err: e, st: st1 }) as Result<[Ty, St], MemberErr>,
                  (st2) =>
                    _Option_match(
                      annot,
                      () => Ok(_tuple(t, st2)) as Result<[Ty, St], MemberErr>,
                      (te) =>
                        _Result_mapErr((e: IErr) => ({ err: e, st: st2 }), pinTo(ctx, te, t, st2)),
                    ),
                ),
            ))(_v as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(inferExpr$(ctx, value, st));
const inferGroupFrom = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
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
const inferGroups$ = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  groups: Stmt[][],
  st: St,
  errs: IErr[],
): [
  {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  St,
  IErr[],
] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(ctx, st, errs)
      : _v.length >= 1
        ? (([group, ...rest]) =>
            (([inner, st1]: [
              {
                env: Map<string, Scheme>;
                open: boolean;
                ns: Map<string, Map<string, Scheme>>;
                aliasMap: Map<string, AliasInfo>;
                plugins: HostPlugin[];
                ops: Map<string, Scheme>;
                loopStack: Ty[][];
                letOwner: Map<string, SpanAt>;
                localNames: Set<string>;
                scopeNames: string[];
              },
              St,
            ]) =>
              (([bodyTypes, st2, errs1]: [Map<string, Ty>, St, IErr[]]) =>
                (([after, st3]: [
                  {
                    env: Map<string, Scheme>;
                    open: boolean;
                    ns: Map<string, Map<string, Scheme>>;
                    aliasMap: Map<string, AliasInfo>;
                    plugins: HostPlugin[];
                    ops: Map<string, Scheme>;
                    loopStack: Ty[][];
                    letOwner: Map<string, SpanAt>;
                    localNames: Set<string>;
                    scopeNames: string[];
                  },
                  St,
                ]) => inferGroups$(after, rest, st3, errs1))(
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
  [
    ctx: {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: HostPlugin[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    groups: Stmt[][],
    st: St,
    errs: IErr[],
  ],
  [
    {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: HostPlugin[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    St,
    IErr[],
  ]
> = _curry(4, inferGroups$);
