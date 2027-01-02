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
import type { Scheme, VarSets } from "./schemes";
import type { IErr } from "./infer-err";
import type { InferApi } from "../extensions/plugin";
import type { Ctx, LetOwner } from "./infer-ctx";
import type { Want } from "./infer-pat";

/**
 * A group member that failed to type: its diagnostic, and the state the rest
 * of the group resumes from. What a member solved before it failed stays
 * solved.
 */
export type MemberErr = { err: IErr; st: St };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_contains,
  _Array_dedupe,
  _Array_drop,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_reverse,
  _Array_some,
  _Array_sort,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_union,
  _Str_contains,
  _Str_join,
  _Str_length,
  _Str_split,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  max,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import {
  freeRefs,
  groupLambda,
  isInner,
  isPatternParam,
  localGroup,
  splitParams,
} from "../ast/names";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan, patSpan, typeSpan } from "../ast/spans";
import { children, elemExprs, slotExpr } from "../ast/walk";
import { closestName } from "../errors/suggest";
import { inferCallHooksOf, runInferCallHooks } from "../extensions/extensions";
import * as Env from "./infer-ctx";
import {
  fitsAt,
  fitsInsideAt,
  fitsPatternAt,
  lowerAnnot,
  unifyAt,
  withEnv,
  withLets,
} from "./infer-ctx";
import * as Errors from "./infer-err";
import {
  noErrs,
  typeErr,
  typeErrClosest,
  typeErrHelp,
  typeErrSuggest,
  withoutEdits,
} from "./infer-err";
import {
  arrowChain,
  bindLabels,
  bindNameOf,
  bindBinder,
  bindParams,
  recordNameParamsFrom,
} from "./infer-params";
import { inferPat } from "./infer-pat";
import { closeGroup, isCtor, isValue, letGroups, openGroup } from "./let-groups";
import { mark } from "./marks";
import {
  emptyVarSets,
  freeInType,
  generalizeOver,
  heldVars,
  instantiate,
  mono,
  openVars,
  tBool,
  tNumber,
  tString,
  settledType,
} from "./schemes";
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
  isClosed,
  isLoose,
  isStrVar,
  shownIn,
  takeArrows,
  tArrow,
  tCon,
  strVar,
  tRecord,
  tTuple,
  tUnion,
  tUnit,
  TyCon,
  TyFn,
  TyOneOf,
  TySingleton,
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
  ownerAcc: Map<string, LetOwner>,
  st: St,
): Result<[Ty[], Map<string, Scheme>, Map<string, LetOwner>, St], IErr> => {
  const $match = _Array_get(i, params);
  switch ($match._tag) {
    case "None": {
      return Ok(_tuple(frameAcc, envAcc, ownerAcc, st)) as Result<
        [Ty[], Map<string, Scheme>, Map<string, LetOwner>, St],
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
              _Map_set(p.name, { letAt: sp, letScheme: mono(t) }, ownerAcc),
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
        ([at, st1]) => {
          const $match$ = _Array_get(i, frame);
          switch ($match$._tag) {
            case "None": {
              return unifyRecurArgsFrom(ctx, args, frame, i + 1, st1);
            }
            case "Some": {
              const { value: pt } = $match$;
              return _Result_flatMap(
                (st2: St) => unifyRecurArgsFrom(ctx, args, frame, i + 1, st2),
                passTo(ctx, at, pt, st1, exprSpan(a)),
              );
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        inferExpr$(ctx, a, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferRecur = (ctx: Ctx, args: Expr[], sp: SpanAt, st: St): Result<[Ty, St], IErr> => {
  const $match = ctx.loopStack;
  if ($match.length === 0) {
    return Err(typeErr("'recur' is only legal inside a loop body", sp)) as Result<[Ty, St], IErr>;
  }
  if ($match.length >= 1) {
    const [frame] = $match;
    return _Result_flatMap(
      (st1: St) =>
        (([t, st2]: [Ty, St]) => Ok(_tuple(t, st2)) as Result<[Ty, St], IErr>)(freshVar(st1)),
      unifyRecurArgsFrom(ctx, args, frame, 0, st),
    );
  }
  throw new Error("non-exhaustive match");
};
/**
 * Whether a value of another type may stand for a `t`: it can leave out an optional
 * field, or have fewer strings than a union (ADR 0304).
 */
const acceptsLess = (t: Ty, st: St): boolean => {
  const $match = resolve(t, st);
  switch ($match._tag) {
    case "TyOneOf": {
      return true;
    }
    default: {
      return isLoose(zonk(t, st));
    }
  }
};
const oneWay = (argT: Ty, paramT: Ty, st: St): boolean =>
  acceptsLess(paramT, st) || isLoose(zonk(argT, st));
const passTo = (ctx: Ctx, argT: Ty, paramT: Ty, st: St, sp: SpanAt): Result<St, IErr> =>
  oneWay(argT, paramT, st) ? fitsAt(ctx, argT, paramT, st, sp) : unifyAt(ctx, argT, paramT, st, sp);
const takePart = (ctx: Ctx, whole: Ty, part: Ty, st: St, sp: SpanAt): Result<St, IErr> =>
  isLoose(zonk(whole, st))
    ? fitsInsideAt(ctx, part, whole, st, sp)
    : unifyAt(ctx, whole, part, st, sp);
/**
 * True when every known field is optional. This is what makes `f()` legal:
 * the nullary call applies `{}`, which only `fits` an all-optional domain. An
 * open row can have fields that are not known here, so it does not count.
 */
const rowAllOptional: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional && rowAllOptional(rest);
    }
    case "RowEmpty": {
      return true;
    }
    default: {
      return false;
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
): Result<[{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St], IErr> => {
  const $match = labs;
  if ($match.length === 0) {
    return Ok(
      _tuple([] as { name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], st),
    ) as Result<[{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St], IErr>;
  }
  if ($match.length >= 1) {
    const [lab, ...rest] = $match;
    const $match$ = lab;
    switch ($match$._tag) {
      case "LPSpanned": {
        const { param: inner } = $match$;
        return labFieldsFrom(ctx, [inner, ...rest], env, vars, st);
      }
      case "LPLabeled": {
        const { name, annot, optional, defaultValue } = $match$;
        const [fieldT, vars1, st1] = _Option_match(
          annot,
          () => {
            const [t, s1] = freshVar(st);
            return _tuple(t, vars, s1);
          },
          (te) => lowerAnnot(ctx, te, vars, st),
        );
        return _Result_flatMap(
          ([fieldT1, st2]) =>
            ((bodyT: Ty) =>
              ((omittable: boolean) =>
                _Result_flatMap(
                  ([fields, stN]) =>
                    Ok(
                      _tuple(
                        _Array_prepend(
                          { name: name, fieldType: fieldT1, omittable: omittable, bodyType: bodyT },
                          fields,
                        ),
                        stN,
                      ),
                    ) as Result<
                      [{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St],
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
                ([dt, s2]) => {
                  const $match$$ = annot;
                  switch ($match$$._tag) {
                    case "Some": {
                      return _Result_flatMap(
                        (s3: St) => Ok(_tuple(fieldT, s3)) as Result<[Ty, St], IErr>,
                        fitsAt(ctx, dt, fieldT, s2, exprSpan(d)),
                      );
                    }
                    case "None": {
                      const widened: Ty = settledType(dt, s2);
                      return _Result_flatMap(
                        (s3: St) => Ok(_tuple(widened, s3)) as Result<[Ty, St], IErr>,
                        unifyAt(ctx, fieldT, widened, s2, exprSpan(d)),
                      );
                    }
                    default: {
                      throw new Error("non-exhaustive match");
                    }
                  }
                },
                inferExpr$(withEnv(ctx, env), d, st1),
              ),
          ),
        );
      }
      default: {
        return labFieldsFrom(ctx, rest, env, vars, st);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const inferCallArgs = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  known: Option<Ty>[],
  st: St,
  callSpan: SpanAt,
): Result<[Ty, St], IErr> => {
  const $match = args;
  if ($match.length === 0) {
    return Ok(_tuple(fnT, st)) as Result<[Ty, St], IErr>;
  }
  if ($match.length >= 1) {
    const [arg, ...rest] = $match;
    const [found, others] = ((_v) =>
      _v.length >= 1
        ? (([t, ...ts]) => _tuple(t, ts))(_v)
        : _v.length === 0
          ? _tuple(None as Option<Ty>, [] as Option<Ty>[])
          : (() => {
              throw new Error("non-exhaustive match");
            })())(known);
    return _Result_flatMap(
      ([argT, st1]) => {
        const $match$ = resolve(fnT, st1);
        switch ($match$._tag) {
          case "TyFn": {
            const { from: fromT, to: toT } = $match$;
            if (oneWay(argT, fromT, st1)) {
              return _Result_flatMap(
                (st2: St) => inferCallArgs(ctx, toT, rest, others, st2, callSpan),
                fitsAt(ctx, argT, fromT, st1, exprSpan(arg)),
              );
            } else {
              const [resultT, st2] = freshVar(st1);
              return _Result_flatMap(
                (st3: St) => inferCallArgs(ctx, resultT, rest, others, st3, callSpan),
                unifyAt(ctx, tArrow(argT, resultT), fnT, st2, exprSpan(arg)),
              );
            }
          }
          default: {
            const [resultT, st2] = freshVar(st1);
            return _Result_flatMap(
              (st3: St) => inferCallArgs(ctx, resultT, rest, others, st3, callSpan),
              unifyAt(ctx, tArrow(argT, resultT), fnT, st2, exprSpan(arg)),
            );
          }
        }
      },
      _Option_match(
        found,
        () => inferExpr$(ctx, arg, st),
        (t) => Ok(_tuple(t, st)) as Result<[Ty, St], IErr>,
      ),
    );
  }
  throw new Error("non-exhaustive match");
};
const isAt = (err: IErr, e: Expr): boolean => {
  const sp: SpanAt = exprSpan(e);
  return sp.start === err.start && sp.end === err.end;
};
const isInside = (err: IErr, e: Expr): boolean => {
  const sp: SpanAt = exprSpan(e);
  return sp.start <= err.start && err.end <= sp.end;
};
const isAtArg = (e: IErr, args: Expr[]): boolean => _Array_some((a: Expr) => isAt(e, a), args);
const isLambda: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const hasLambda: (a: Expr[]) => boolean = _Array_some(isLambda);
const partsOf: (e: Expr) => Expr[] = (e: Expr) => {
  const $match = e;
  if ($match._tag === "ELambda") {
    const { body } = $match;
    return [body];
  }
  if ($match._tag === "ETernary") {
    const { thenE, elseE } = $match;
    return [thenE, elseE];
  }
  if ($match._tag === "EMatch") {
    const { arms } = $match;
    return map((arm: MatchArm) => arm.body, arms);
  }
  if ($match._tag === "ELetIn") {
    const { body } = $match;
    return [body];
  }
  if ($match._tag === "EDo") {
    const { exprs } = $match;
    return _Array_drop(length(exprs) - 1, exprs);
  }
  if ($match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return partsOf(pipeAsCall(left, right, fast, sp));
  }
  if ($match._tag === "EArr") {
    const { elements } = $match;
    return elemExprs(elements);
  }
  if ($match._tag === "EList") {
    const { elements } = $match;
    return elemExprs(elements);
  }
  if ($match._tag === "ESet") {
    const { elements } = $match;
    return elemExprs(elements);
  }
  if ($match._tag === "EMap") {
    const { entries } = $match;
    return _Array_flatMap((entry: MapEntry) => [entry.key, entry.value], entries);
  }
  if ($match._tag === "ETuple") {
    const { elements } = $match;
    return elements;
  }
  if ($match._tag === "ERecord") {
    const { fields } = $match;
    return map((f: Field) => f.value, fields);
  }
  if ($match._tag === "ECall" && $match.origin._tag === "None") {
    const { fn, args } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return isCtor(fn) ? args : ([] as Expr[]);
  }
  return [] as Expr[];
};
const hasParts: (e: Expr) => boolean = (e: Expr) => length(partsOf(e)) > 0;
const isLiteral: (e: Expr) => boolean = (e: Expr) => !isLambda(e) && hasParts(e);
const schemeOf = (ctx: Ctx, fn: Expr): Option<Scheme> => {
  const $match = fn;
  if ($match._tag === "ERef") {
    const { name } = $match;
    return _Map_get(name, ctx.env);
  }
  if ($match._tag === "EField" && $match.target._tag === "ERef") {
    const {
      target: { name: alias },
      name,
    } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    if (!_Map_has(alias, ctx.env)) {
      return _Map_get(name, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns));
    }
  }
  return None as Option<Scheme>;
};
const canGuide = (ctx: Ctx, e: Expr, err: IErr): boolean =>
  isAt(err, e) ||
  ((_v) =>
    _v._tag === "ELambda"
      ? isInside(err, e)
      : _v._tag === "ECall" &&
          (({ fn }) =>
            _Option_exists((sc: Scheme) => eq(sc.vars, [] as number[]), schemeOf(ctx, fn)))(_v)
        ? (({ fn }) => false)(_v)
        : _Array_some((part: Expr) => canGuide(ctx, part, err), partsOf(e)))(e);
const inferArgTypes = (
  ctx: Ctx,
  args: Expr[],
  known: Option<Ty>[],
  st: St,
): Result<[[Ty, SpanAt][], St], IErr> => {
  const $match = _tuple(args, known);
  if ($match[0].length === 0) {
    return Ok(_tuple([] as [Ty, SpanAt][], st)) as Result<[[Ty, SpanAt][], St], IErr>;
  }
  if ($match[0].length >= 1 && $match[1].length >= 1 && $match[1][0]._tag === "Some") {
    const [[arg, ...rest], [{ value: t }, ...others]] = $match as [
      [Expr[], Option<Ty>[]][0],
      [Extract<[Expr[], Option<Ty>[]][1][number], { _tag: "Some" }>, ...[Expr[], Option<Ty>[]][1]],
    ];
    return _Result_flatMap(
      ([ts, st1]) =>
        Ok(_tuple([_tuple(t, exprSpan(arg)), ...ts], st1)) as Result<[[Ty, SpanAt][], St], IErr>,
      inferArgTypes(ctx, rest, others, st),
    );
  }
  if ($match[0].length >= 1) {
    const [[arg, ...rest]] = $match;
    return _Result_flatMap(
      ([t, st1]) =>
        _Result_flatMap(
          ([ts, st2]) =>
            Ok(_tuple([_tuple(t, exprSpan(arg)), ...ts], st2)) as Result<
              [[Ty, SpanAt][], St],
              IErr
            >,
          inferArgTypes(ctx, rest, _Array_drop(1, known), st1),
        ),
      inferExpr$(ctx, arg, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const pairUp: <A, B>(argTs: A[], params: B[]) => [A, B][] = _curry(
  2,
  <A, B>(argTs: A[], params: B[]) => {
    const $match = _tuple(argTs, params);
    if ($match[0].length >= 1 && $match[1].length >= 1) {
      const [[a, ...as_], [p, ...ps]] = $match;
      return [_tuple(a, p), ...pairUp(as_, ps)];
    }
    return [] as [A, B][];
  },
);
const passAll = (ctx: Ctx, pairs: [[Ty, SpanAt], Ty][], st: St): Result<St, IErr> => {
  const $match = pairs;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1) {
    const [[[argT, sp], paramT], ...rest] = $match;
    return _Result_flatMap((st1: St) => passAll(ctx, rest, st1), passTo(ctx, argT, paramT, st, sp));
  }
  throw new Error("non-exhaustive match");
};
const inferUnionsFirst = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  known: Option<Ty>[],
  st: St,
  err: IErr,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([argTs, st1]) =>
      (([params, ret]: [Ty[], Ty]) => {
        const pairs: [[Ty, SpanAt], Ty][] = pairUp(argTs, params);
        const isUnion: (a: [[Ty, SpanAt], Ty]) => boolean = ([$·argT, ,]) => {
          const [argT, ,] = $·argT;
          return isLoose(zonk(argT, st1));
        };
        return length(params) === length(args) && _Array_some(isUnion, pairs)
          ? _Result_mapErr(
              (_: IErr) => err,
              _Result_map(
                (st2: St) => _tuple(ret, st2),
                passAll(
                  ctx,
                  concat(
                    filter(isUnion, pairs),
                    filter((pair: [[Ty, SpanAt], Ty]) => !isUnion(pair), pairs),
                  ),
                  st1,
                ),
              ),
            )
          : (Err(err) as Result<[Ty, St], IErr>);
      })(takeArrows(zonk(fnT, st1), length(args))),
    inferArgTypes(ctx, args, known, st),
  );
const inferKnown = (
  ctx: Ctx,
  args: Expr[],
  known: Option<Ty>[],
  waits: (a: Expr) => boolean,
  st: St,
): Result<[Option<Ty>[], St], IErr> => {
  const $match = _tuple(args, known);
  if ($match[0].length === 0) {
    return Ok(_tuple([] as Option<Ty>[], st)) as Result<[Option<Ty>[], St], IErr>;
  }
  if ($match[0].length >= 1 && $match[1].length >= 1 && $match[1][0]._tag === "Some") {
    const [[, ...rest], [{ value: t }, ...others]] = $match as [
      [Expr[], Option<Ty>[]][0],
      [Extract<[Expr[], Option<Ty>[]][1][number], { _tag: "Some" }>, ...[Expr[], Option<Ty>[]][1]],
    ];
    return _Result_map(
      ([ts, st1]: [Option<Ty>[], St]) => _tuple([Some(t) as Option<Ty>, ...ts], st1),
      inferKnown(ctx, rest, others, waits, st),
    );
  }
  if ($match[0].length >= 1) {
    const [[arg, ...rest]] = $match;
    return _Result_flatMap(
      ([found, st1]) =>
        _Result_flatMap(
          ([others, st2]) =>
            Ok(_tuple([found, ...others], st2)) as Result<[Option<Ty>[], St], IErr>,
          inferKnown(ctx, rest, _Array_drop(1, known), waits, st1),
        ),
      waits(arg)
        ? (Ok(_tuple(None as Option<Ty>, st)) as Result<[Option<Ty>, St], IErr>)
        : _Result_map(
            ([t, st1]: [Ty, St]) => _tuple(Some(t) as Option<Ty>, st1),
            inferExpr$(ctx, arg, st),
          ),
    );
  }
  throw new Error("non-exhaustive match");
};
const passKnown = (ctx: Ctx, pairs: [[Expr, Option<Ty>], Ty][], st: St): Result<St, IErr> => {
  const $match = pairs;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1) {
    const [[[arg, found], paramT], ...rest] = $match;
    return _Result_flatMap(
      ([argT, st1]) =>
        _Result_flatMap(
          (st2: St) => passKnown(ctx, rest, st2),
          passTo(ctx, argT, paramT, st1, exprSpan(arg)),
        ),
      _Option_match(
        found,
        () => inferExprAs(ctx, arg, paramT, st),
        (t) => Ok(_tuple(t, st)) as Result<[Ty, St], IErr>,
      ),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferLambdasLast = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  known: Option<Ty>[],
  st: St,
  err: IErr,
): Result<[Ty, St], IErr> => {
  const [params, ret] = takeArrows(zonk(fnT, st), length(args));
  const pairs: [[Expr, Option<Ty>], Ty][] = pairUp(pairUp(args, known), params);
  const isLooseAt: (a: [[Expr, Option<Ty>], Ty]) => boolean = ([$·found, paramT]) => {
    const [, found] = $·found;
    return isLoose(paramT) || _Option_exists((t: Ty) => isLoose(zonk(t, st)), found);
  };
  return length(params) === length(args) && _Array_some(isLooseAt, pairs)
    ? _Result_mapErr(
        (e: IErr) => (isAtArg(e, args) ? err : e),
        _Result_map(
          (st1: St) => _tuple(ret, st1),
          passKnown(
            ctx,
            concat(
              concat(
                filter(([$·found, ,]: [[Expr, Option<Ty>], Ty]) => {
                  const [, found] = $·found;
                  return _Option_isSome(found);
                }, pairs),
                filter(([$·arg·found, ,]: [[Expr, Option<Ty>], Ty]) => {
                  const [arg, found] = $·arg·found;
                  return _Option_isNone(found) && !isLambda(arg);
                }, pairs),
              ),
              filter(([$·arg, ,]: [[Expr, Option<Ty>], Ty]) => {
                const [arg, ,] = $·arg;
                return isLambda(arg);
              }, pairs),
            ),
            st,
          ),
        ),
      )
    : (Err(err) as Result<[Ty, St], IErr>);
};
const usesOpen = (ctx: Ctx, e: Expr, st: St): boolean => {
  const isOpen: (a: [string, SpanAt]) => boolean = ([name, ,]) => {
    const $match = _Map_get(name, ctx.env);
    switch ($match._tag) {
      case "Some": {
        const { value: sc } = $match;
        const vars: VarSets = openVars(sc, st);
        return _Set_size(vars.tv) + _Set_size(vars.rv) > 0;
      }
      case "None": {
        return false;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  };
  return _Array_some(isOpen, freeRefs(e, _Set_fromArray([] as string[])));
};
const canGoFirst = (ctx: Ctx, plain: Expr[], rest: Expr[], st: St): boolean => {
  const isOpen: (a: Expr) => boolean = (e: Expr) => usesOpen(ctx, e, st);
  const open: number = length(filter(isOpen, plain));
  return open === 0 || (open === 1 && !_Array_some(isOpen, rest));
};
const isInLambda = (e: IErr, args: Expr[]): boolean =>
  _Array_some((a: Expr) => {
    const sp: SpanAt = exprSpan(a);
    return isLambda(a) && sp.start <= e.start && e.end <= sp.end;
  }, args);
const inferKnownAfter = (
  ctx: Ctx,
  args: Expr[],
  lambdas: Expr[],
  st: St,
  err: IErr,
): Result<[Option<Ty>[], St], IErr> =>
  _Result_mapErr(
    (e: IErr) => (isInLambda(err, lambdas) ? e : err),
    inferKnown(ctx, args, [] as Option<Ty>[], isLambda, st),
  );
const inferWithLambda = (
  ctx: Ctx,
  fn: Expr,
  fnT: Ty,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> => {
  const callSpan: SpanAt = exprSpan(fn);
  const plain: Expr[] = filter((arg: Expr) => !isLambda(arg), args);
  const early: boolean = canGoFirst(ctx, plain, [fn, ...filter(isLambda, args)], st);
  return _Result_flatMap(
    ([known, st1]) => {
      const $match = inferCallArgs(ctx, fnT, args, known, st1, callSpan);
      switch ($match._tag) {
        case "Err": {
          const { error: err } = $match;
          return _Result_flatMap(
            ([found, st2]) => inferLambdasLast(ctx, fnT, args, found, st2, err),
            early
              ? (Ok(_tuple(known, st1)) as Result<[Option<Ty>[], St], IErr>)
              : inferKnownAfter(ctx, args, args, st, err),
          );
        }
        default: {
          const done = $match;
          return done;
        }
      }
    },
    early
      ? inferKnown(ctx, args, [] as Option<Ty>[], isLambda, st)
      : (Ok(_tuple([] as Option<Ty>[], st)) as Result<[Option<Ty>[], St], IErr>),
  );
};
const inferPlaced = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  known: Option<Ty>[],
  st: St,
  err: IErr,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([known1, st1]) => inferLambdasLast(ctx, fnT, args, known1, st1, err),
    inferKnown(ctx, args, known, hasParts, st),
  );
const askPlugins = (
  ctx: Ctx,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  st: St,
): Result<Option<[Ty, St]>, IErr> => {
  const api: InferApi = {
    inferExpr: _curry(2, (e: Expr, st0: St) => inferExpr$(ctx, e, st0)),
    inferMixed: _curry(3, (e: Expr, mayMix: (a: Ty) => boolean, st0: St) =>
      inferMixed(ctx, e, mayMix, st0),
    ),
    unify: _curry(4, (left: Ty, right: Ty, st0: St, sp: SpanAt) =>
      unifyAt(ctx, left, right, st0, sp),
    ),
    passTo: _curry(4, (argT: Ty, paramT: Ty, st0: St, sp: SpanAt) =>
      passTo(ctx, argT, paramT, st0, sp),
    ),
  };
  return runInferCallHooks(inferCallHooksOf(ctx.plugins), fn, args, origin, st, api);
};
const inferPipedCall = (
  ctx: Ctx,
  fn: Expr,
  inner: Expr,
  firstArgs: Expr[],
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> => {
  const early: boolean = canGoFirst(ctx, args, [fn], st);
  return _Result_flatMap(
    ([known, st1]) =>
      ((inOrder: () => Result<[Ty, St], IErr>) => {
        const $match = inOrder();
        switch ($match._tag) {
          case "Err": {
            const { error: err } = $match;
            return _Result_flatMap(
              ([found, st2]) =>
                ((isLooseArg: (a: Option<Ty>) => boolean) =>
                  !_Array_some(isLooseArg, found)
                    ? (Err(err) as Result<[Ty, St], IErr>)
                    : _Result_flatMap(
                        ([innerT, st3]) =>
                          _Result_flatMap(
                            ([firstKnown, st4]) =>
                              _Result_flatMap(
                                ([ret, st5]) =>
                                  (([, partT]: [Ty[], Ty]) =>
                                    Ok(_tuple(ret, recordNode(fn, partT, st5))) as Result<
                                      [Ty, St],
                                      IErr
                                    >)(takeArrows(innerT, length(firstArgs))),
                                inferLambdasLast(
                                  ctx,
                                  innerT,
                                  concat(firstArgs, args),
                                  concat(firstKnown, found),
                                  st4,
                                  err,
                                ),
                              ),
                            inferKnown(ctx, firstArgs, [] as Option<Ty>[], isLambda, st3),
                          ),
                        inferExpr$(ctx, inner, st2),
                      ))((t: Option<Ty>) => _Option_exists((ty: Ty) => isLoose(zonk(ty, st2)), t)),
              early
                ? (Ok(_tuple(known, st1)) as Result<[Option<Ty>[], St], IErr>)
                : inferKnownAfter(ctx, args, firstArgs, st, err),
            );
          }
          default: {
            const done = $match;
            return done;
          }
        }
      })(() =>
        _Result_flatMap(
          ([fnT, st2]) =>
            inferCallArgs(ctx, fnT, args, known, recordNode(fn, fnT, st2), exprSpan(fn)),
          inferNormalCall(ctx, fn, inner, firstArgs, st1),
        ),
      ),
    early
      ? inferKnown(ctx, args, [] as Option<Ty>[], isLambda, st)
      : (Ok(_tuple([] as Option<Ty>[], st)) as Result<[Option<Ty>[], St], IErr>),
  );
};
const isBuiltinCall = (ctx: Ctx, name: string): boolean =>
  _Map_has(name, ctx.letOwner) === false && _Set_has(name, ctx.localNames) === false;
const reachesList: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.name === "List") {
    return true;
  }
  if ($match._tag === "TyCon" && $match.name === "Task") {
    return false;
  }
  if ($match._tag === "TyCon" && $match.name === "Promise") {
    return false;
  }
  if ($match._tag === "TyCon") {
    const { args: targs } = $match;
    return _Array_some(reachesList, targs);
  }
  if ($match._tag === "TyRecord") {
    const { row } = $match;
    return rowReachesList(row);
  }
  return false;
};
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
      if ((name === "eq" || name === "compare") && (builtin || isBuiltinCall(ctx, name))) {
        const $match$ = resolve(fnT, st);
        switch ($match$._tag) {
          case "TyFn": {
            const { from: operandT } = $match$;
            return reachesList(zonk(operandT, st))
              ? (Err(
                  typeErrHelp(lazyListMsg, exprSpan(fn), "force it first with `toArray`"),
                ) as Result<undefined, IErr>)
              : (Ok(undefined) as Result<undefined, IErr>);
          }
          default: {
            return Ok(undefined) as Result<undefined, IErr>;
          }
        }
      } else {
        return Ok(undefined) as Result<undefined, IErr>;
      }
    }
    default: {
      return Ok(undefined) as Result<undefined, IErr>;
    }
  }
};
const inferPatternLet = (
  ctx: Ctx,
  param: LamParam,
  body: Expr,
  lamSpan: SpanAt,
  value: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([valueT, st1]) =>
      _Result_flatMap(
        ([paramT, bodyEnv, st3]) =>
          _Result_flatMap(
            ([bodyT, st4]) =>
              Ok(_tuple(bodyT, recordAt(lamSpan, tArrow(paramT, bodyT), st4))) as Result<
                [Ty, St],
                IErr
              >,
            inferExpr$(withEnv(ctx, bodyEnv), body, st3),
          ),
        bindBinder(ctx, param, valueT, exprSpan(value), st1),
      ),
    inferExpr$(ctx, value, st),
  );
const inferAppliedAt = (
  ctx: Ctx,
  fn: Expr,
  fnT: Ty,
  args: Expr[],
  builtin: boolean,
  st1: St,
): Result<[Ty, St], IErr> => {
  const $match = args;
  if ($match.length === 0) {
    const $match$ = resolve(fnT, st1);
    switch ($match$._tag) {
      case "TyFn": {
        const { from: fromT, to: toT } = $match$;
        if (domainIsOmittableRecord(fromT, st1)) {
          return _Result_flatMap(
            (st2: St) => Ok(_tuple(toT, st2)) as Result<[Ty, St], IErr>,
            fitsAt(ctx, tRecord(RowEmpty as Row), fromT, st1, exprSpan(fn)),
          );
        } else {
          const [resultT, st2] = freshVar(st1);
          return _Result_flatMap(
            (st3: St) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
            unifyAt(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan(fn)),
          );
        }
      }
      default: {
        const [resultT, st2] = freshVar(st1);
        return _Result_flatMap(
          (st3: St) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
          unifyAt(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan(fn)),
        );
      }
    }
  }
  if ($match.length >= 1) {
    const [first] = $match;
    return _Result_flatMap(
      ([known, st2]) =>
        ((inOrder: Result<[Ty, St], IErr>) =>
          ((unionsFirst: Result<[Ty, St], IErr>) =>
            _Result_flatMap(
              ([resultT, st3]) =>
                _Result_map(
                  (_: undefined) => _tuple(resultT, st3),
                  checkEqEligible(ctx, fn, fnT, st3, builtin),
                ),
              ((_v) =>
                _v._tag === "Err" &&
                (({ error: e }) =>
                  _Array_some(isLiteral, args) &&
                  _Array_some((a: Expr) => canGuide(ctx, a, e), args))(_v)
                  ? (({ error: e }) => inferPlaced(ctx, fnT, args, known, st2, e))(_v)
                  : ((done) => done)(_v))(unionsFirst),
            ))(
            ((_v) =>
              _v._tag === "Err" && (({ error: e }) => isAtArg(e, args))(_v)
                ? (({ error: e }) => inferUnionsFirst(ctx, fnT, args, known, st2, e))(_v)
                : ((done) => done)(_v))(inOrder),
          ))(
          hasLambda(args)
            ? inferWithLambda(ctx, fn, fnT, args, st2)
            : inferCallArgs(ctx, fnT, args, known, st2, exprSpan(fn)),
        ),
      hasLambda(args) || hasParts(first)
        ? (Ok(_tuple([] as Option<Ty>[], st1)) as Result<[Option<Ty>[], St], IErr>)
        : _Result_map(
            ([t, st2]: [Ty, St]) => _tuple([Some(t) as Option<Ty>], st2),
            inferExpr$(ctx, first, st1),
          ),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferApplied = (ctx: Ctx, fn: Expr, args: Expr[], st: St): Result<[Ty, St], IErr> => {
  const $match = fn;
  if ($match._tag === "ECall" && $match.origin._tag === "None") {
    const { fn: inner, args: firstArgs } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    if (hasLambda(firstArgs) && !eq(args, [] as Expr[]) && !hasLambda(args)) {
      return _Result_flatMap(
        (claimed: Option<[Ty, St]>) =>
          ((applied: (a: [Ty, St]) => Result<[Ty, St], IErr>) => {
            const $match$ = claimed;
            switch ($match$._tag) {
              case "Some": {
                const { value: typed } = $match$;
                return applied(typed);
              }
              case "None": {
                const $match$$ = inferPipedCall(ctx, fn, inner, firstArgs, args, st);
                if ($match$$._tag === "Err") {
                  const { error: e } = $match$$;
                  if (_Array_some((a: Expr) => canGuide(ctx, a, e), args)) {
                    return _Result_flatMap(applied, inferNormalCall(ctx, fn, inner, firstArgs, st));
                  }
                }
                {
                  const done = $match$$;
                  return done;
                }
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(([fnT, st1]: [Ty, St]) =>
            inferAppliedAt(ctx, fn, fnT, args, false, recordNode(fn, fnT, st1)),
          ),
        askPlugins(ctx, inner, firstArgs, None as Option<string>, st),
      );
    }
  }
  return _Result_flatMap(
    ([fnT, st1]) => inferAppliedAt(ctx, fn, fnT, args, false, st1),
    inferExpr$(ctx, fn, st),
  );
};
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
    known: ((_v) => (_v._tag === "TyVar" ? (({ id }) => isStrVar(id, st))(_v) : true))(ty),
  };
};
const inferOperands = (
  ctx: Ctx,
  fnT: Ty,
  args: Expr[],
  st: St,
): Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], Ty, St], IErr> => {
  const $match = args;
  if ($match.length === 0) {
    return Ok(
      _tuple([] as { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], fnT, st),
    ) as Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], Ty, St], IErr>;
  }
  if ($match.length >= 1) {
    const [arg, ...rest] = $match;
    return _Result_flatMap(
      ([argT, st1]) =>
        ((operand: { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }) =>
          (([resultT, st2]: [Ty, St]) =>
            _Result_flatMap(
              (st3: St) =>
                _Result_flatMap(
                  ([operands, leftT, st4]) =>
                    Ok(_tuple([operand, ...operands], leftT, st4)) as Result<
                      [{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], Ty, St],
                      IErr
                    >,
                  inferOperands(ctx, resultT, rest, st3),
                ),
              unifyAt(
                ctx,
                tArrow(_Option_isSome(operand.fields) ? tNumber : argT, resultT),
                fnT,
                st2,
                operand.sp,
              ),
            ))(freshVar(st1)))(operandOf(arg, argT, st1)),
      inferExpr$(ctx, arg, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const sizesErr: <A, B>(first: { ty: Ty } & A, other: { ty: Ty; sp: SpanAt } & B, st: St) => IErr =
  _curry(3, <A, B>(first: { ty: Ty } & A, other: { ty: Ty; sp: SpanAt } & B, st: St) =>
    typeErr(
      `the two vectors must have the same fields, got ${shownIn(first.ty, st)} and ${shownIn(other.ty, st)}`,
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
    ([operands, leftT, st1]) => {
      const $match = filter(
        (o: { fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }) =>
          _Option_isSome(o.fields),
        operands,
      );
      if ($match.length === 0) {
        return Ok(_tuple(leftT, st1)) as Result<[Ty, St], IErr>;
      }
      {
        if (isArrow(resolve(leftT, st1))) {
          return Err(missingArgErr(fn)) as Result<[Ty, St], IErr>;
        }
      }
      if ($match.length >= 1) {
        const [first, ...others] = $match;
        const $match$ = _tuple(
          _Array_find(
            (o: { known: boolean; fields: Option<string>; sp: SpanAt; ty: Ty }) => !o.known,
            operands,
          ),
          _Array_find(
            (o: { fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }) =>
              !eq(o.fields, first.fields),
            others,
          ),
        );
        if ($match$[0]._tag === "Some") {
          const [{ value: o }] = $match$ as [
            Extract<
              [
                Option<{ known: boolean; fields: Option<string>; sp: SpanAt; ty: Ty }>,
                Option<{ fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }>,
              ][0],
              { _tag: "Some" }
            >,
            [
              Option<{ known: boolean; fields: Option<string>; sp: SpanAt; ty: Ty }>,
              Option<{ fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }>,
            ][1],
          ];
          return Err(
            typeErrHelp(
              "this operand can be a number or a vector",
              o.sp,
              "write its type, for example `(k: number) => v * k`",
            ),
          ) as Result<[Ty, St], IErr>;
        }
        if ($match$[1]._tag === "Some") {
          const [, { value: o }] = $match$ as [
            [
              Option<{ known: boolean; fields: Option<string>; sp: SpanAt; ty: Ty }>,
              Option<{ fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }>,
            ][0],
            Extract<
              [
                Option<{ known: boolean; fields: Option<string>; sp: SpanAt; ty: Ty }>,
                Option<{ fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }>,
              ][1],
              { _tag: "Some" }
            >,
          ];
          return Err(sizesErr(first, o, st1)) as Result<[Ty, St], IErr>;
        }
        {
          const fields: string = _Option_unwrapOr("", first.fields);
          const vecT: Ty = vectorTy(fields);
          const opT: Ty = reduce(
            _curry(2, (t: Ty, o: { fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }) =>
              tArrow(_Option_isSome(o.fields) ? vecT : tNumber, t),
            ),
            vecT,
            _Array_reverse(operands),
          );
          const origin: string = vectorMark(
            word,
            fields,
            map(
              (o: { fields: Option<string>; known: boolean; sp: SpanAt; ty: Ty }) =>
                _Option_isSome(o.fields),
              operands,
            ),
          );
          return Ok(_tuple(vecT, mark(e, origin, recordNode(fn, opT, st1)))) as Result<
            [Ty, St],
            IErr
          >;
        }
      }
      throw new Error("non-exhaustive match");
    },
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
const isNumberTy: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.name === "number") {
    return true;
  }
  return false;
};
const inferEach = (
  ctx: Ctx,
  args: Expr[],
  st: St,
): Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], St], IErr> => {
  const $match = args;
  if ($match.length === 0) {
    return Ok(
      _tuple([] as { ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], st),
    ) as Result<[{ ty: Ty; sp: SpanAt; fields: Option<string>; known: boolean }[], St], IErr>;
  }
  if ($match.length >= 1) {
    const [arg, ...rest] = $match;
    return _Result_flatMap(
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
    );
  }
  throw new Error("non-exhaustive match");
};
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
    ([operands, st1]) => {
      const $match = _tuple(
        operands,
        _Array_find(
          (o: { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }) =>
            _Option_isNone(o.fields),
          operands,
        ),
      );
      if ($match[1]._tag === "Some") {
        const [, { value: o }] = $match as [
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
        ];
        return Err(
          o.known
            ? typeErr(`this function takes a vector, got ${shownIn(o.ty, st1)}`, o.sp)
            : typeErrHelp(
                "this function takes a vector, and the type here is not known",
                o.sp,
                "write its type, for example `(v: Vec3) => length(v)`",
              ),
        ) as Result<[Ty, St], IErr>;
      }
      if ($match[0].length >= 1) {
        const [[first, ...others]] = $match;
        if (length(args) === arity) {
          const $match$ = _Array_find(
            (o: { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }) =>
              !eq(o.fields, first.fields),
            others,
          );
          switch ($match$._tag) {
            case "Some": {
              const { value: o } = $match$;
              return Err(sizesErr(first, o, st1)) as Result<[Ty, St], IErr>;
            }
            case "None": {
              const fields: string = _Option_unwrapOr("", first.fields);
              const vecT: Ty = vectorTy(fields);
              const toVector: boolean = !isNumberTy(outT);
              const resultT: Ty = toVector ? vecT : tNumber;
              const fnT: Ty = reduce(
                _curry(
                  2,
                  (t: Ty, _: { fields: Option<string>; known: boolean; ty: Ty; sp: SpanAt }) =>
                    tArrow(vecT, t),
                ),
                resultT,
                operands,
              );
              const st2: St = recordNode(fn, fnT, st1);
              return Ok(
                _tuple(resultT, fields === "xyzw" ? st2 : mark(e, padMark(fields, toVector), st2)),
              ) as Result<[Ty, St], IErr>;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
      return Err(typeErr(`this function takes ${show(arity)} vectors`, exprSpan(fn))) as Result<
        [Ty, St],
        IErr
      >;
    },
    inferEach(ctx, args, st),
  );
const asGpu: (found: Option<Scheme>) => Option<Scheme> = (found: Option<Scheme>) => {
  const $match = found;
  if ($match._tag === "Some") {
    const { value: sc } = $match;
    if (sc.gpu) {
      return Some(sc) as Option<Scheme>;
    }
  }
  return None as Option<Scheme>;
};
const gpuScheme = (ctx: Ctx, fn: Expr): Option<Scheme> => asGpu(schemeOf(ctx, fn));
const isShader = (name: string, sc: Scheme): boolean =>
  sc.gpu && (name === "shader" || name === "vertexShader");
const shaderNameErr = (name: string, sp: SpanAt): IErr =>
  typeErr(
    `'${name}' is not a value: call it with a top-level function, such as '${name}(${name === "shader" ? "fragment" : "corner"})'`,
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
): Result<[Ty, St], IErr> => {
  const [fnT, st1] = instantiate(sc, st);
  return _Result_flatMap(
    ([t, st2]) => Ok(_tuple(t, mark(e, "shader", st2))) as Result<[Ty, St], IErr>,
    inferAppliedAt(ctx, fn, fnT, args, false, recordNode(fn, fnT, st1)),
  );
};
const inferGpuCall = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  fnT: Ty,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> => {
  const [params, outT] = takeArrows(fnT, 9);
  return _Array_every(isNumberTy, params) && isNumberTy(outT) && !eq(args, [] as Expr[])
    ? inferArith(ctx, e, fn, "fn", fnT, args, st)
    : !eq(params, [] as Ty[]) &&
        _Array_every((t: Ty) => eq(vectorFields(t), Some("xyzw") as Option<string>), params)
      ? inferWhole(ctx, e, fn, length(params), outT, args, st)
      : inferApplied(ctx, fn, args, st);
};
const inferOpCall = (ctx: Ctx, e: Expr, fn: Expr, args: Expr[], st: St): Result<[Ty, St], IErr> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      const $match$ = _Map_get(name, ctx.ops);
      switch ($match$._tag) {
        case "Some": {
          const { value: sc } = $match$;
          const [t, st1] = instantiate(sc, st);
          return _Set_has(name, vectorOps)
            ? inferArith(ctx, e, fn, "op", t, args, st1)
            : inferAppliedAt(ctx, fn, t, args, true, recordAt(exprSpan(fn), t, st1));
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
): Result<[Ty, St], IErr> => {
  const $match = _tuple(fn, args);
  if ($match[0]._tag === "ELambda" && $match[0].params.length === 1 && $match[1].length === 1) {
    const [
      {
        params: [param],
        body,
        span: lamSpan,
      },
      [value],
    ] = $match as [Extract<[Expr, Expr[]][0], { _tag: "ELambda" }>, [Expr, Expr[]][1]];
    return isPatternParam(param)
      ? inferPatternLet(ctx, param, body, lamSpan, value, st)
      : inferApplied(ctx, fn, args, st);
  }
  const $match$ = gpuScheme(ctx, fn);
  if ($match$._tag === "Some") {
    const { value: sc } = $match$;
    if (isShader(calledName(fn), sc)) {
      return inferShaderCall(ctx, e, fn, sc, args, st);
    }
  }
  if ($match$._tag === "Some") {
    const { value: sc } = $match$;
    return inferGpuCall(ctx, e, fn, sc.ty, args, st);
  }
  if ($match$._tag === "None") {
    return inferApplied(ctx, fn, args, st);
  }
  throw new Error("non-exhaustive match");
};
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
  expected: Option<Ty>,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    (st1: St) =>
      _Result_flatMap(
        ([thenT, st2]) =>
          _Result_flatMap(
            ([elseT, st3]) => joinBranch(ctx, thenT, elseT, st3, exprSpan(elseE)),
            inferTail(ctx, elseE, expected, st2),
          ),
        inferTail(ctx, thenE, expected, st1),
      ),
    inferCond(ctx, cond, st),
  );
const inferTail = (ctx: Ctx, e: Expr, expected: Option<Ty>, st: St): Result<[Ty, St], IErr> => {
  const $match = expected;
  switch ($match._tag) {
    case "None": {
      return inferExpr$(ctx, e, st);
    }
    case "Some": {
      const { value: want } = $match;
      return _Result_flatMap(
        ([t, st1]) =>
          _Result_map((st2: St) => _tuple(want, st2), fitsAt(ctx, t, want, st1, exprSpan(e))),
        inferExprAs(ctx, e, want, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const typeOfMix = (types: Ty[], st: St): Ty => tUnion(map((t: Ty) => settledType(t, st), types));
const unifyAny = (ctx: Ctx, types: Ty[], t: Ty, st: St, sp: SpanAt): Result<St, IErr> => {
  const $match = types;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    const $match$ = takePart(ctx, first, t, st, sp);
    switch ($match$._tag) {
      case "Ok": {
        const { value: st1 } = $match$;
        return Ok(st1) as Result<St, IErr>;
      }
      case "Err": {
        const { error: e } = $match$;
        return length(rest) === 0
          ? (Err(e) as Result<St, IErr>)
          : _Result_mapErr((_: IErr) => e, unifyAny(ctx, rest, t, st, sp));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const joinBranch = (ctx: Ctx, t: Ty, next: Ty, st: St, sp: SpanAt): Result<[Ty, St], IErr> => {
  const $match = takePart(ctx, t, next, st, sp);
  switch ($match._tag) {
    case "Ok": {
      const { value: st1 } = $match;
      return Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>;
    }
    case "Err": {
      const { error: e } = $match;
      return isLoose(zonk(next, st))
        ? _Result_mapErr(
            (_: IErr) => e,
            _Result_map((st1: St) => _tuple(next, st1), takePart(ctx, next, t, st, sp)),
          )
        : (Err(e) as Result<[Ty, St], IErr>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const addBranch = (
  ctx: Ctx,
  mayMix: (a: Ty) => boolean,
  types: Ty[],
  t: Ty,
  st: St,
  sp: SpanAt,
): Result<[Ty[], St], IErr> => {
  const mixes: boolean = _Array_every((b: Ty) => mayMix(settledType(b, st)), [...types, t]);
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
      if (mixes) {
        return Ok(_tuple(_Array_append(t, types), st)) as Result<[Ty[], St], IErr>;
      } else {
        const $match$ = types;
        if ($match$.length === 1) {
          const [only] = $match$;
          return _Result_map(
            ([joined, st1]: [Ty, St]) => _tuple([joined], st1),
            joinBranch(ctx, only, t, st, sp),
          );
        }
        return Err(e) as Result<[Ty[], St], IErr>;
      }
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
): Result<[Ty[], St], IErr> => {
  const $match = more;
  if ($match.length === 0) {
    return Ok(_tuple(types, st)) as Result<[Ty[], St], IErr>;
  }
  if ($match.length >= 1) {
    const [t, ...rest] = $match;
    return _Result_flatMap(
      ([types1, st1]) => addBranches(ctx, mayMix, types1, rest, st1, sp),
      addBranch(ctx, mayMix, types, t, st, sp),
    );
  }
  throw new Error("non-exhaustive match");
};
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
        (st1: St) =>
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
): Result<[Ty[], St], IErr> => {
  const $match = arms;
  if ($match.length === 0) {
    return Ok(_tuple(types, st)) as Result<[Ty[], St], IErr>;
  }
  if ($match.length >= 1) {
    const [arm, ...rest] = $match;
    return _Result_flatMap(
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
    );
  }
  throw new Error("non-exhaustive match");
};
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
  _Result_flatMap(
    ([paramT, bodyEnv, st2]) =>
      ((stNamed: St) =>
        _Result_flatMap(
          ([bodyT, st3]) =>
            (([resT, st4]: [Ty, St]) => {
              const wantBody: Ty = mkBody(resT);
              return _Result_flatMap(
                (st5: St) => Ok(_tuple(wantBody, st5)) as Result<[Ty, St], IErr>,
                unifyAt(ctx, bodyT, wantBody, st4, exprSpan(body)),
              );
            })(freshVar(st3)),
          inferExpr$(withEnv(ctx, bodyEnv), body, stNamed),
        ))(
        _Option_match(
          bindNameOf(param),
          () => st2,
          (name) => recordBinder(paramSpan, paramT, "let", name, None as Option<string>, st2),
        ),
      ),
    bindBinder(ctx, param, payloadT, paramSpan, st),
  );
const inferTwoSlotBind = (
  ctx: Ctx,
  param: LamParam,
  paramSpan: SpanAt,
  value: Expr,
  body: Expr,
  valT: Ty,
  ctor: string,
  st: St,
): Result<[Ty, St], IErr> => {
  const [payloadT, st1] = freshVar(st);
  const [errT, st2] = freshVar(st1);
  return _Result_flatMap(
    (st3: St) =>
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
  );
};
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
      if (name === "Option") {
        const [payloadT, st1] = freshVar(mark(bind, "Option", st));
        return _Result_flatMap(
          (st2: St) =>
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
        );
      } else {
        return name === "Result"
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
              typeErr(`let? requires Option or Result, got ${shownIn(valT, st)}`, exprSpan(value)),
            ) as Result<[Ty, St], IErr>);
      }
    }
    default: {
      return Err(
        typeErr(`let? requires Option or Result, got ${shownIn(valT, st)}`, exprSpan(value)),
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
  inferRecordRowAs(ctx, fields, RowEmpty as Row, st);
const inferRecordRowAs = (
  ctx: Ctx,
  fields: Field[],
  want: Row,
  st: St,
): Result<[Row, St], IErr> => {
  const $match = fields;
  if ($match.length === 0) {
    return Ok(_tuple(RowEmpty as Row, st)) as Result<[Row, St], IErr>;
  }
  if ($match.length >= 1) {
    const [f, ...rest] = $match;
    return _Result_flatMap(
      ([restRow, st1]) =>
        _Result_flatMap(
          ([ft, st2]) => Ok(_tuple(rExtend(f.name, ft, restRow), st2)) as Result<[Row, St], IErr>,
          ((_v) =>
            _v._tag === "Some"
              ? (({ value: [t] }) => inferExprAs(ctx, f.value, t, st1))(
                  _v as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>,
                )
              : _v._tag === "None"
                ? inferExpr$(ctx, f.value, st1)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(lookupField$(want, f.name)),
        ),
      inferRecordRowAs(ctx, rest, want, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferVectorWrites = (
  ctx: Ctx,
  known: string,
  written: string,
  fields: Field[],
  st: St,
): Result<St, IErr> => {
  const $match = fields;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1) {
    const [f, ...rest] = $match;
    const letters: string[] = _Str_split("", f.name);
    const want: Option<Ty> =
      _Str_length(f.name) === 1 && _Str_contains(f.name, known)
        ? (Some(tNumber) as Option<Ty>)
        : swizzleTy(known, f.name);
    const $match$ = _tuple(
      want,
      _Array_find((l: string) => _Str_contains(l, written), letters),
      length(_Array_dedupe(letters)) === length(letters),
    );
    if ($match$[0]._tag === "None") {
      return Err(typeErr(`record missing field '${f.name}'`, f.nameSpan)) as Result<St, IErr>;
    }
    if ($match$[0]._tag === "Some" && $match$[1]._tag === "None" && $match$[2] === true) {
      const [{ value: t }, ,] = $match$ as [
        Extract<[Option<Ty>, Option<string>, boolean][0], { _tag: "Some" }>,
        Extract<[Option<Ty>, Option<string>, boolean][1], { _tag: "None" }>,
        [Option<Ty>, Option<string>, boolean][2],
      ];
      return _Result_flatMap(
        ([got, st1]) =>
          _Result_flatMap(
            (st2: St) => inferVectorWrites(ctx, known, concat(written, f.name), rest, st2),
            unifyAt(ctx, t, got, st1, exprSpan(f.value)),
          ),
        inferExpr$(ctx, f.value, st),
      );
    }
    return Err(typeErr(`'${f.name}' writes a field a second time`, f.nameSpan)) as Result<St, IErr>;
  }
  throw new Error("non-exhaustive match");
};
const inferUpdate = (
  ctx: Ctx,
  base: Expr,
  fields: Field[],
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> => {
  const plain: Result<[Ty, St], IErr> = _Result_flatMap(
    ([row, st1]) =>
      _Result_flatMap(
        ([baseT, st2]) => updateType(ctx, baseT, row, fields, sp, st2),
        inferExpr$(ctx, base, st1),
      ),
    inferRecordRow(ctx, fields, st),
  );
  const $match = plain;
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      const $match$ = filter((f: Field) => hasParts(f.value) && canGuide(ctx, f.value, e), fields);
      if ($match$.length === 0) {
        return plain;
      }
      {
        const wrong = $match$;
        return _Result_flatMap(
          ([baseT, st1]) =>
            ((old: Row) =>
              _Array_some((f: Field) => givesType(f.name, old), wrong)
                ? updateFrom(ctx, baseT, fields, old, sp, st1)
                : plain)(fieldsOf(baseT, st1)),
          inferExpr$(ctx, base, st),
        );
      }
    }
    default: {
      return plain;
    }
  }
};
const fieldsOf = (t: Ty, st: St): Row => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return row;
    }
    default: {
      return RowEmpty as Row;
    }
  }
};
const givesType = (name: string, row: Row): boolean => {
  const $match = lookupField$(row, name);
  if ($match._tag === "Some") {
    const {
      value: [t],
    } = $match as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>;
    return isLoose(t);
  }
  if ($match._tag === "None") {
    return false;
  }
  throw new Error("non-exhaustive match");
};
const inferUpdateAs = (
  ctx: Ctx,
  base: Expr,
  fields: Field[],
  want: Row,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([baseT, st1]) => updateFrom(ctx, baseT, fields, joinRows(want, fieldsOf(baseT, st1)), sp, st1),
    inferExpr$(ctx, base, st),
  );
const updateFrom = (
  ctx: Ctx,
  baseT: Ty,
  fields: Field[],
  row: Row,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([got, st1]) => updateType(ctx, baseT, got, fields, sp, st1),
    inferRecordRowAs(ctx, fields, row, st),
  );
const joinRows = (row: Row, rest: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: t, optional, rest: more } = $match;
      return rField(label, t, joinRows(more, rest), optional);
    }
    default: {
      return rest;
    }
  }
};
const updateType = (
  ctx: Ctx,
  baseT: Ty,
  row: Row,
  fields: Field[],
  sp: SpanAt,
  st2: St,
): Result<[Ty, St], IErr> => {
  const [tailVar, st3] = freshRowVar(st2);
  const added: string[] = newFields(zonk(baseT, st2), fields);
  const kept: Row = rowWithout(row, added);
  return _Result_flatMap(
    (st4: St) =>
      Ok(
        _tuple(
          ((_v) =>
            _v[0].length >= 1 && _v[1]._tag === "TyRecord"
              ? (([, { row: old }]) => tRecord(rWithTail(old, rowOnly(row, added))))(
                  _v as [[string[], Ty][0], Extract<[string[], Ty][1], { _tag: "TyRecord" }>],
                )
              : baseT)(_tuple(added, zonk(baseT, st4))),
          st4,
        ),
      ) as Result<[Ty, St], IErr>,
    takePart(ctx, baseT, tRecord(rWithTail(kept, tailVar)), st3, sp),
  );
};
const newFields = (t: Ty, fields: Field[]): string[] => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row: old } = $match;
      return rowEndsEmpty(old)
        ? filter(
            (name: string) => _Option_isNone(lookupField$(old, name)),
            map((f: Field) => f.name, fields),
          )
        : ([] as string[]);
    }
    default: {
      return [] as string[];
    }
  }
};
const rowWithout = (row: Row, names: string[]): Row => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType: t, optional, rest } = $loopMatch;
        if (_Array_contains(label, names)) {
          const $recur0 = rest;
          const $recur1 = names;
          row = $recur0;
          names = $recur1;
          continue;
        } else {
          return rField(label, t, rowWithout(rest, names), optional);
        }
      }
      return row;
    }
  }
};
const rowOnly = (row: Row, names: string[]): Row => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType: t, optional, rest } = $loopMatch;
        if (_Array_contains(label, names)) {
          return rField(label, t, rowOnly(rest, names), optional);
        } else {
          const $recur0 = rest;
          const $recur1 = names;
          row = $recur0;
          names = $recur1;
          continue;
        }
      }
      return row;
    }
  }
};
const inferSwizzleUpdate = (
  ctx: Ctx,
  e: Expr,
  base: Expr,
  fields: Field[],
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([baseT, st1]) => {
      const $match = vectorFields(zonk(baseT, st1));
      switch ($match._tag) {
        case "None": {
          return inferUpdate(ctx, base, fields, sp, st);
        }
        case "Some": {
          const { value: known } = $match;
          return _Result_flatMap(
            (st2: St) => Ok(_tuple(baseT, mark(e, "update", st2))) as Result<[Ty, St], IErr>,
            inferVectorWrites(ctx, known, "", fields, st1),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    },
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
const fieldNames: (row: Row) => string[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, rest } = $match;
      return [label, ...fieldNames(rest)];
    }
    default: {
      return [] as string[];
    }
  }
};
/**
 * The field of a pattern has no target before it. It is also the name that the code
 * below uses, so an edit of the field alone is no fix.
 */
const missingFieldErr = (name: string, sp: SpanAt, names: string[]): IErr => {
  const err: IErr = typeErrClosest(`record missing field '${name}'`, sp, name, names);
  return sp.end - sp.start === _Str_length(name) ? withoutEdits(err) : err;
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
            const $match$ = lookupField$(row, name);
            if ($match$._tag === "Some") {
              const {
                value: [ft, optional],
              } = $match$ as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>;
              return optional
                ? (Ok(_tuple(tCon("Option", [ft]), mark(field, "optional", st1))) as Result<
                    [Ty, St],
                    IErr
                  >)
                : (Ok(_tuple(ft, st1)) as Result<[Ty, St], IErr>);
            }
            if ($match$._tag === "None") {
              const $match$$ = _Option_flatMap(
                (fields: string) => swizzleTy(fields, name),
                vectorFields(zonked),
              );
              switch ($match$$._tag) {
                case "Some": {
                  const { value: t } = $match$$;
                  return Ok(_tuple(t, mark(field, "swizzle", st1))) as Result<[Ty, St], IErr>;
                }
                case "None": {
                  return rowEndsEmpty(row)
                    ? (Err(missingFieldErr(name, sp, fieldNames(row))) as Result<[Ty, St], IErr>)
                    : inferDuckField(ctx, targetT, name, sp, st1);
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }
            throw new Error("non-exhaustive match");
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
): Result<[Ty, St], IErr> => {
  const [fieldT, st2] = freshVar(st);
  const [restRow, st3] = freshRowVar(st2);
  return _Result_flatMap(
    (st4: St) => Ok(_tuple(fieldT, st4)) as Result<[Ty, St], IErr>,
    unifyAt(ctx, targetT, tRecord(rExtend(name, fieldT, restRow)), st3, sp),
  );
};
const inferNsField = (
  ctx: Ctx,
  tname: string,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = _Map_get(name, _Map_getOr(new Map<string, Scheme>(), tname, ctx.ns));
  if ($match._tag === "Some") {
    const { value: sc } = $match;
    if (isShader(name, sc)) {
      return Err(shaderNameErr(name, sp)) as Result<[Ty, St], IErr>;
    }
  }
  if ($match._tag === "Some") {
    const { value: sc } = $match;
    const [t, st1] = instantiate(sc, st);
    return Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>;
  }
  if ($match._tag === "None") {
    const members: string[] = _Map_keys(_Map_getOr(new Map<string, Scheme>(), tname, ctx.ns));
    const err: IErr = typeErrClosest(`'${tname}' has no member '${name}'`, sp, name, members);
    return Err(
      err.help._tag === "None" && length(members) > 0
        ? {
            ...err,
            help: Some(`it has: ${_Str_join(", ", _Array_sort(members))}`) as Option<string>,
          }
        : err,
    ) as Result<[Ty, St], IErr>;
  }
  throw new Error("non-exhaustive match");
};
/**
 * The namespaces with the member `field` that `name` can be a misspelling of.
 */
const nearNamespaces = (ctx: Ctx, name: string, field: string): string[] =>
  ctx.open || _Map_has(name, ctx.env)
    ? ([] as string[])
    : filter(
        (ns: string) =>
          _Map_has(field, _Map_getOr(new Map<string, Scheme>(), ns, ctx.ns)) &&
          _Option_isSome(closestName(name, [ns])),
        _Map_keys(ctx.ns),
      );
const isStringLit: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TySingleton" && $match.base === "string") {
    return true;
  }
  return false;
};
/**
 * Whether `t` is a written string, or a union that has a string or one of those.
 */
const holdsString: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members } = $match;
      return _Array_some((m: Ty) => eq(m, tString) || isStringLit(m), members);
    }
    default: {
      return isStringLit(t);
    }
  }
};
const inferInterpParts = (ctx: Ctx, parts: InterpPart[], st: St): Result<St, IErr> => {
  const $match = parts;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1 && $match[0]._tag === "IPLit") {
    const [, ...rest] = $match as [
      Extract<InterpPart[][number], { _tag: "IPLit" }>,
      ...InterpPart[],
    ];
    return inferInterpParts(ctx, rest, st);
  }
  if ($match.length >= 1 && $match[0]._tag === "IPExpr") {
    const [{ expr: ex }, ...rest] = $match as [
      Extract<InterpPart[][number], { _tag: "IPExpr" }>,
      ...InterpPart[],
    ];
    return _Result_flatMap(
      ([t, st1]) =>
        _Result_flatMap(
          (st2: St) => inferInterpParts(ctx, rest, st2),
          holdsString(zonk(t, st1))
            ? (Ok(st1) as Result<St, IErr>)
            : unifyAt(ctx, t, tString, st1, exprSpan(ex)),
        ),
      inferExpr$(ctx, ex, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferTupleElems = (
  ctx: Ctx,
  elements: Expr[],
  wants: Ty[],
  st: St,
): Result<[Ty[], St], IErr> => {
  const $match = elements;
  if ($match.length === 0) {
    return Ok(_tuple([] as Ty[], st)) as Result<[Ty[], St], IErr>;
  }
  if ($match.length >= 1) {
    const [el, ...rest] = $match;
    return _Result_flatMap(
      ([t, st1]) =>
        _Result_flatMap(
          ([restTs, st2]) => Ok(_tuple(_Array_prepend(t, restTs), st2)) as Result<[Ty[], St], IErr>,
          inferTupleElems(ctx, rest, _Array_drop(1, wants), st1),
        ),
      _Option_match(
        _Array_head(wants),
        () => inferExpr$(ctx, el, st),
        (want) => inferExprAs(ctx, el, want, st),
      ),
    );
  }
  throw new Error("non-exhaustive match");
};
const slotsOf: (e: Expr) => Expr[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EArr": {
      return partsOf(e);
    }
    case "EList": {
      return partsOf(e);
    }
    case "ESet": {
      return partsOf(e);
    }
    case "EMap": {
      return partsOf(e);
    }
    default: {
      return [] as Expr[];
    }
  }
};
const allSlots: (e: Expr) => Expr[] = (e: Expr) =>
  concat(slotsOf(e), _Array_flatMap(allSlots, children(e)));
const maxWidened: number = 8;
const widerCtx = (ctx: Ctx, e: Expr, err: IErr): Option<Ctx> => {
  const slots: Expr[] = _Set_has(err.start, ctx.widened) ? ([] as Expr[]) : allSlots(e);
  if (!_Array_some((slot: Expr) => isAt(err, slot), slots)) {
    return None as Option<Ctx>;
  } else {
    const starts: number[] =
      _Set_size(ctx.widened) < maxWidened
        ? [err.start]
        : map((slot: Expr) => exprSpan(slot).start, slots);
    return Some({
      ...ctx,
      widened: _Set_union(ctx.widened, _Set_fromArray(starts)),
    }) as Option<Ctx>;
  }
};
const isWidened = (ctx: Ctx, slots: Expr[]): boolean =>
  _Set_size(ctx.widened) > 0 &&
  _Array_some((slot: Expr) => _Set_has(exprSpan(slot).start, ctx.widened), slots);
const holds = (e: Expr, err: IErr): boolean => {
  const parts: Expr[] = ((_v) =>
    _v._tag === "ECall" &&
    _v.origin._tag === "Some" &&
    (({ args, origin: { value: origin } }) => origin !== "op")(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
      },
    )
      ? (({ args, origin: { value: origin } }) => args)(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : partsOf(e))(e);
  return _Array_some((part: Expr) => isAt(err, part) || holds(part, err), parts);
};
const exactErr = (e: Expr, first: IErr, err: IErr): IErr =>
  isAt(err, e) && holds(e, first)
    ? first
    : reduce(
        _curry(2, (found: IErr, child: Expr) => exactErr(child, first, found)),
        err,
        filter((child: Expr) => isInside(err, child), children(e)),
      );
const inferTop$ = (ctx: Ctx, e: Expr, st: St): Result<[Ty, St], IErr> => {
  const $match = inferExpr$({ ...ctx, isLocal: true }, e, st);
  switch ($match._tag) {
    case "Err": {
      const { error: first } = $match;
      const $match$ = widerCtx(ctx, e, first);
      switch ($match$._tag) {
        case "Some": {
          const { value: wider } = $match$;
          return _Result_mapErr((err: IErr) => exactErr(e, first, err), inferTop$(wider, e, st));
        }
        case "None": {
          return Err(first) as Result<[Ty, St], IErr>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      const done = $match;
      return done;
    }
  }
};
/**
 * `inferExpr` for a top-level expression, read again for each literal that has a wider type.
 */
export const inferTop: _Curry<[ctx: Ctx, e: Expr, st: St], Result<[Ty, St], IErr>> = _curry(
  3,
  inferTop$,
);
const inferSlots = (
  ctx: Ctx,
  slots: SeqElem[],
  parts: [SeqElem, Ty][],
  st: St,
): Result<[[SeqElem, Ty][], St], IErr> => {
  const $match = slots;
  if ($match.length === 0) {
    return Ok(_tuple(parts, st)) as Result<[[SeqElem, Ty][], St], IErr>;
  }
  if ($match.length >= 1) {
    const [slot, ...rest] = $match;
    const $match$ = inferExpr$(ctx, slotExpr(slot), st);
    if ($match$._tag === "Err") {
      const { error: e } = $match$;
      return Err(e) as Result<[[SeqElem, Ty][], St], IErr>;
    }
    if ($match$._tag === "Ok") {
      const {
        value: [t, st1],
      } = $match$ as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>;
      return inferSlots(ctx, rest, _Array_append(_tuple(slot, t), parts), st1);
    }
    throw new Error("non-exhaustive match");
  }
  throw new Error("non-exhaustive match");
};
const inferEntries = (
  ctx: Ctx,
  entries: MapEntry[],
  keys: [SeqElem, Ty][],
  values: [SeqElem, Ty][],
  st: St,
): Result<[[SeqElem, Ty][], [SeqElem, Ty][], St], IErr> => {
  const $match = entries;
  if ($match.length === 0) {
    return Ok(_tuple(keys, values, st)) as Result<[[SeqElem, Ty][], [SeqElem, Ty][], St], IErr>;
  }
  if ($match.length >= 1) {
    const [ent, ...rest] = $match;
    return _Result_flatMap(
      ([kt, st1]) =>
        _Result_flatMap(
          ([vt, st2]) =>
            inferEntries(
              ctx,
              rest,
              _Array_append(_tuple(Ast.SEExpr(ent.key), kt), keys),
              _Array_append(_tuple(Ast.SEExpr(ent.value), vt), values),
              st2,
            ),
          inferExpr$(ctx, ent.value, st1),
        ),
      inferExpr$(ctx, ent.key, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const elemOf = (con: string, slot: SeqElem, t: Ty, st: St): Option<Ty> => {
  const $match = _tuple(slot, resolve(t, st));
  if ($match[0]._tag === "SESpread" && $match[1]._tag === "TyCon" && $match[1].args.length === 1) {
    const [
      ,
      {
        name,
        args: [inner],
      },
    ] = $match as [
      Extract<[SeqElem, Ty][0], { _tag: "SESpread" }>,
      Extract<[SeqElem, Ty][1], { _tag: "TyCon" }>,
    ];
    return name === con ? (Some(inner) as Option<Ty>) : (None as Option<Ty>);
  }
  if ($match[0]._tag === "SESpread") {
    return None as Option<Ty>;
  }
  return Some(t) as Option<Ty>;
};
const widestOf = (
  ctx: Ctx,
  con: string,
  a: Ty,
  b: Ty,
  parts: [SeqElem, Ty][],
  st: St,
  sp: SpanAt,
): Option<[Ty, St]> => {
  const $match = parts;
  if ($match.length === 0) {
    return None as Option<[Ty, St]>;
  }
  if ($match.length >= 1) {
    const [[slot, t], ...rest] = $match;
    const $match$ = elemOf(con, slot, t, st);
    if ($match$._tag === "Some") {
      const { value: wide } = $match$;
      if (isLoose(zonk(wide, st))) {
        const $match$$ = _Result_flatMap(
          (st1: St) => takePart(ctx, wide, b, st1, sp),
          takePart(ctx, wide, a, st, sp),
        );
        switch ($match$$._tag) {
          case "Ok": {
            const { value: st2 } = $match$$;
            return Some(_tuple(wide, st2)) as Option<[Ty, St]>;
          }
          case "Err": {
            return widestOf(ctx, con, a, b, rest, st, sp);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
    return widestOf(ctx, con, a, b, rest, st, sp);
  }
  throw new Error("non-exhaustive match");
};
const joinSlot = (
  ctx: Ctx,
  con: string,
  elem: Ty,
  slot: SeqElem,
  t: Ty,
  parts: [SeqElem, Ty][],
  st: St,
): Result<[Ty, St], IErr> => {
  const sp: SpanAt = exprSpan(slotExpr(slot));
  const want: Ty = ((_v) =>
    _v._tag === "SEExpr"
      ? elem
      : _v._tag === "SESpread"
        ? tCon(con, [elem])
        : (() => {
            throw new Error("non-exhaustive match");
          })())(slot);
  const $match = takePart(ctx, want, t, st, sp);
  switch ($match._tag) {
    case "Ok": {
      const { value: st1 } = $match;
      return Ok(_tuple(elem, st1)) as Result<[Ty, St], IErr>;
    }
    case "Err": {
      const { error: e } = $match;
      const $match$ = _Option_flatMap(
        (part: Ty) => widestOf(ctx, con, elem, part, parts, st, sp),
        elemOf(con, slot, t, st),
      );
      switch ($match$._tag) {
        case "Some": {
          const { value: found } = $match$;
          return Ok(found) as Result<[Ty, St], IErr>;
        }
        case "None": {
          return Err(e) as Result<[Ty, St], IErr>;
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
};
const joinSlots = (
  ctx: Ctx,
  con: string,
  elem: Ty,
  parts: [SeqElem, Ty][],
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = parts;
  if ($match.length === 0) {
    return Ok(_tuple(elem, st)) as Result<[Ty, St], IErr>;
  }
  if ($match.length >= 1) {
    const [[slot, t], ...rest] = $match;
    return _Result_flatMap(
      ([elem1, st1]) => joinSlots(ctx, con, elem1, rest, st1),
      joinSlot(ctx, con, elem, slot, t, parts, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const joinEntries = (
  ctx: Ctx,
  k: Ty,
  v: Ty,
  keys: [SeqElem, Ty][],
  values: [SeqElem, Ty][],
  st: St,
): Result<[Ty, Ty, St], IErr> => {
  const $match = _tuple(keys, values);
  if ($match[0].length >= 1 && $match[1].length >= 1) {
    const [[[key, kt], ...restKeys], [[value, vt], ...restValues]] = $match;
    return _Result_flatMap(
      ([k1, st1]) =>
        _Result_flatMap(
          ([v1, st2]) => joinEntries(ctx, k1, v1, restKeys, restValues, st2),
          joinSlot(ctx, "Map", v, value, vt, values, st1),
        ),
      joinSlot(ctx, "Map", k, key, kt, keys, st),
    );
  }
  return Ok(_tuple(k, v, st)) as Result<[Ty, Ty, St], IErr>;
};
const inferSeqSlotsElems = (
  ctx: Ctx,
  con: string,
  elem: Ty,
  elements: SeqElem[],
  placed: boolean,
  st: St,
): Result<St, IErr> => {
  const $match = elements;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1) {
    const [slot, ...rest] = $match;
    const ex: Expr = slotExpr(slot);
    const want: Ty = ((_v) =>
      _v._tag === "SEExpr"
        ? elem
        : _v._tag === "SESpread"
          ? tCon(con, [elem])
          : (() => {
              throw new Error("non-exhaustive match");
            })())(slot);
    return _Result_flatMap(
      ([et, st1]) =>
        _Result_flatMap(
          (st2: St) => inferSeqSlotsElems(ctx, con, elem, rest, placed, st2),
          takePart(ctx, want, et, st1, exprSpan(ex)),
        ),
      placed ? inferExprAs(ctx, ex, want, st) : inferExpr$(ctx, ex, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferSeqSlots = (
  ctx: Ctx,
  con: string,
  elements: SeqElem[],
  st: St,
): Result<[Ty, St], IErr> => {
  const [elem, st1] = freshVar(st);
  return isWidened(ctx, elemExprs(elements))
    ? _Result_flatMap(
        ([parts, st2]) =>
          _Result_flatMap(
            ([wide, st3]) => Ok(_tuple(tCon(con, [wide]), st3)) as Result<[Ty, St], IErr>,
            joinSlots(ctx, con, elem, parts, st2),
          ),
        inferSlots(ctx, elements, [] as [SeqElem, Ty][], st1),
      )
    : _Result_flatMap(
        (st2: St) => Ok(_tuple(tCon(con, [elem]), st2)) as Result<[Ty, St], IErr>,
        inferSeqSlotsElems(ctx, con, elem, elements, false, st1),
      );
};
const inferMapEntries = (
  ctx: Ctx,
  k: Ty,
  v: Ty,
  entries: MapEntry[],
  placed: boolean,
  st: St,
): Result<St, IErr> => {
  const read: (a: Expr, b: Ty, c: St) => Result<[Ty, St], IErr> = (e: Expr, want: Ty, st0: St) =>
    placed ? inferExprAs(ctx, e, want, st0) : inferExpr$(ctx, e, st0);
  const $match = entries;
  if ($match.length === 0) {
    return Ok(st) as Result<St, IErr>;
  }
  if ($match.length >= 1) {
    const [ent, ...rest] = $match;
    return _Result_flatMap(
      ([kt, st1]) =>
        _Result_flatMap(
          (st2: St) =>
            _Result_flatMap(
              ([vt, st3]) =>
                _Result_flatMap(
                  (st4: St) => inferMapEntries(ctx, k, v, rest, placed, st4),
                  takePart(ctx, v, vt, st3, exprSpan(ent.value)),
                ),
              read(ent.value, v, st2),
            ),
          takePart(ctx, k, kt, st1, exprSpan(ent.key)),
        ),
      read(ent.key, k, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferMapExpr = (ctx: Ctx, entries: MapEntry[], st: St): Result<[Ty, St], IErr> => {
  const [k, st1] = freshVar(st);
  const [v, st2] = freshVar(st1);
  const exprs: Expr[] = _Array_flatMap((ent: MapEntry) => [ent.key, ent.value], entries);
  return isWidened(ctx, exprs)
    ? _Result_flatMap(
        ([keys, values, st3]) =>
          _Result_flatMap(
            ([wideK, wideV, st4]) =>
              Ok(_tuple(tCon("Map", [wideK, wideV]), st4)) as Result<[Ty, St], IErr>,
            joinEntries(ctx, k, v, keys, values, st3),
          ),
        inferEntries(ctx, entries, [] as [SeqElem, Ty][], [] as [SeqElem, Ty][], st2),
      )
    : _Result_flatMap(
        (st3: St) => Ok(_tuple(tCon("Map", [k, v]), st3)) as Result<[Ty, St], IErr>,
        inferMapEntries(ctx, k, v, entries, false, st2),
      );
};
const mergeEnvBindingsFrom: <A>(
  keys: A[],
  bindings: Map<A, Ty>,
  env: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(3, <A>(keys: A[], bindings: Map<A, Ty>, env: Map<A, Scheme>) => {
  const $match = keys;
  if ($match.length === 0) {
    return env;
  }
  if ($match.length >= 1) {
    const [k, ...rest] = $match;
    const $match$ = _Map_get(k, bindings);
    switch ($match$._tag) {
      case "Some": {
        const { value: t } = $match$;
        return mergeEnvBindingsFrom(rest, bindings, _Map_set(k, mono(t), env));
      }
      case "None": {
        return mergeEnvBindingsFrom(rest, bindings, env);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
});
const mergeEnvBindings: <A>(bindings: Map<A, Ty>, env: Map<A, Scheme>) => Map<A, Scheme> = _curry(
  2,
  <A>(bindings: Map<A, Ty>, env: Map<A, Scheme>) =>
    mergeEnvBindingsFrom(_Map_keys(bindings), bindings, env),
);
const inferArmHead = (ctx: Ctx, scrutT: Ty, arm: MatchArm, st: St): Result<[Ctx, St], IErr> => {
  const want: Option<Want> = isLoose(zonk(scrutT, st))
    ? (Some({ place: scrutT, reads: scrutT }) as Option<Want>)
    : (None as Option<Want>);
  return _Result_flatMap(
    ([patT, bindings, st1]) =>
      _Result_flatMap(
        (st2: St) =>
          ((armCtx: Ctx) =>
            _Result_flatMap(
              (st3: St) => Ok(_tuple(armCtx, st3)) as Result<[Ctx, St], IErr>,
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
        isLoose(zonk(scrutT, st1))
          ? fitsPatternAt(ctx, patT, scrutT, st1, patSpan(arm.pattern))
          : unifyAt(ctx, scrutT, patT, st1, patSpan(arm.pattern)),
      ),
    inferPat(ctx, arm.pattern, want, st),
  );
};
const inferArms = (
  ctx: Ctx,
  scrutT: Ty,
  resultT: Ty,
  arms: MatchArm[],
  expected: Option<Ty>,
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = arms;
  if ($match.length === 0) {
    return Ok(_tuple(resultT, st)) as Result<[Ty, St], IErr>;
  }
  if ($match.length >= 1) {
    const [arm, ...rest] = $match;
    return _Result_flatMap(
      ([armCtx, st1]) =>
        _Result_flatMap(
          ([bodyT, st2]) =>
            _Result_flatMap(
              ([joinedT, st3]) => inferArms(ctx, scrutT, joinedT, rest, expected, st3),
              joinBranch(ctx, resultT, bodyT, st2, exprSpan(arm.body)),
            ),
          inferTail(armCtx, arm.body, expected, st1),
        ),
      inferArmHead(ctx, scrutT, arm, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferMatch = (
  ctx: Ctx,
  scrutinee: Expr,
  arms: MatchArm[],
  expected: Option<Ty>,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([scrutT, st1]) =>
      (([resultT, st2]: [Ty, St]) => inferArms(ctx, scrutT, resultT, arms, expected, st2))(
        freshVar(st1),
      ),
    inferExpr$(ctx, scrutinee, st),
  );
const notAtPart: IErr = typeErr("internal: not at a part", { start: 0, end: 0 });
const inferExpr$ = (ctx: Ctx, e: Expr, st: St): Result<[Ty, St], IErr> =>
  ctx.finding
    ? _Result_mapErr((_: IErr) => notAtPart, inferExpr$({ ...ctx, finding: false }, e, st))
    : _Result_flatMap(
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
const inferLetIn = (ctx: Ctx, e: Expr, expected: Option<Ty>, st: St): Result<[Ty, St], IErr> => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: _span } = $match;
      const own: Ctx = { ...ctx, finding: false };
      const $match$ = value;
      switch ($match$._tag) {
        case "ELambda": {
          const [group, tail] = localGroup(e);
          const lets: Stmt[] = map(
            (g: {
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              sp: SpanAt;
            }) =>
              Ast.SLet(g.name, g.ns, g.annot, groupLambda(g), false, None as Option<string>, g.sp),
            group,
          );
          const [localCtx, localSt, localErrs] = inferGroups$(own, letGroups(lets), st, noErrs);
          const $match$$ = _Array_get(0, localErrs);
          switch ($match$$._tag) {
            case "Some": {
              const { value: firstErr } = $match$$;
              return Err(firstErr) as Result<[Ty, St], IErr>;
            }
            case "None": {
              return inferTail({ ...localCtx, finding: ctx.finding }, tail, expected, localSt);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        default: {
          return _Result_flatMap(
            ([pinned, st2]) =>
              ((widen: boolean) =>
                ((held: VarSets) =>
                  ((sc: Scheme) =>
                    ((vsp: SpanAt) =>
                      (($ctx: Ctx) =>
                        inferTail(
                          $ctx,
                          body,
                          expected,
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
                          _Map_set(name, { letAt: vsp, letScheme: sc }, ctx.letOwner),
                        ),
                      ))(exprSpan(value)))(
                    generalizeOver(ctx.env, ctx.scopeNames, held, pinned, st2, widen),
                  ))(isValue(value) ? emptyVarSets : heldVars(pinned, st2, emptyVarSets)))(
                _Option_match(
                  annot,
                  () => true,
                  () => false,
                ),
              ),
            _Option_match(
              annot,
              () => inferExpr$(ctx, value, st),
              (te) => inferPinned(own, te, value, st),
            ),
          );
        }
      }
    }
    default: {
      return inferTail(ctx, e, expected, st);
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
      return Ok(strVar(value, st)) as Result<[Ty, St], IErr>;
    }
    case "ERef": {
      const { name, span: sp } = $match;
      const $match$ = _Map_get(name, ctx.env);
      if ($match$._tag === "Some") {
        const { value: sc } = $match$;
        if (isShader(name, sc)) {
          return Err(shaderNameErr(name, sp)) as Result<[Ty, St], IErr>;
        }
      }
      if ($match$._tag === "Some") {
        const { value: sc } = $match$;
        const [t, st1] = instantiate(sc, st);
        return Ok(
          _tuple(
            t,
            ((_v) =>
              _v._tag === "Some" &&
              (({ value: owner }) =>
                owner.letScheme === sc ||
                (eq(owner.letScheme.vars, sc.vars) &&
                  eq(owner.letScheme.rvars, sc.rvars) &&
                  eq(owner.letScheme.ty, sc.ty) &&
                  eq(owner.letScheme.eq, sc.eq) &&
                  eq(owner.letScheme.ord, sc.ord) &&
                  eq(owner.letScheme.eqRows, sc.eqRows) &&
                  eq(owner.letScheme.ordRows, sc.ordRows) &&
                  eq(owner.letScheme.gpu, sc.gpu)))(_v)
                ? (({ value: owner }) => noteUse(owner.letAt, t, st1))(_v)
                : st1)(_Map_get(name, ctx.letOwner)),
          ),
        ) as Result<[Ty, St], IErr>;
      }
      if ($match$._tag === "None") {
        if (ctx.open) {
          if (_Set_has(name, ctx.localNames)) {
            return Err(
              typeErrHelp(
                `'${name}' is not in scope here`,
                sp,
                "it is bound elsewhere in this file, but not around this use — check the binder's extent",
              ),
            ) as Result<[Ty, St], IErr>;
          } else {
            const [t, st1] = freshVar(st);
            return Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>;
          }
        } else {
          const $match$$ = closestName(name, _Map_keys(ctx.env));
          switch ($match$$._tag) {
            case "Some": {
              const { value: hint } = $match$$;
              return Err(
                typeErrSuggest(`unbound variable '${name}'`, sp, `did you mean '${hint}'?`, hint),
              ) as Result<[Ty, St], IErr>;
            }
            case "None": {
              return Err(
                typeErrHelp(
                  `unbound variable '${name}'`,
                  sp,
                  "bind the name before using it, or check the spelling",
                ),
              ) as Result<[Ty, St], IErr>;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
      throw new Error("non-exhaustive match");
    }
    case "ELambda": {
      const { params, body } = $match;
      return inferLambda(ctx, params, body, None as Option<Ty>, st);
    }
    case "ELetIn": {
      return inferLetIn(ctx, e, None as Option<Ty>, st);
    }
    case "ELetBind": {
      const { param, paramSpan, monad, value, body } = $match;
      return inferLetBind(ctx, e, param, paramSpan, monad, value, body, st);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return _Result_flatMap(
        (claimed: Option<[Ty, St]>) => {
          const $match$ = claimed;
          switch ($match$._tag) {
            case "Some": {
              const { value: r } = $match$;
              return Ok(r) as Result<[Ty, St], IErr>;
            }
            case "None": {
              return eq(origin, Some("op") as Option<string>)
                ? inferOpCall(ctx, e, fn, args, st)
                : inferNormalCall(ctx, e, fn, args, st);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        askPlugins(ctx, fn, args, origin, st),
      );
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return inferExpr$(ctx, pipeAsCall(left, right, fast, sp), st);
    }
    case "EDo": {
      const { exprs } = $match;
      return inferDo(ctx, exprs, None as Option<Ty>, st);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return inferTernary(ctx, cond, thenE, elseE, None as Option<Ty>, st);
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
          const { name: tname, span: tsp } = $match$;
          if (_Map_has(tname, ctx.ns) && !_Map_has(tname, ctx.env)) {
            return inferNsField(ctx, tname, name, sp, st);
          } else {
            const $match$$ = nearNamespaces(ctx, tname, name);
            if ($match$$.length === 0) {
              return inferFieldAccess(ctx, e, target, name, sp, st);
            }
            {
              const near = $match$$;
              return Err(
                typeErrClosest(
                  `unbound variable '${tname}'`,
                  tsp,
                  tname,
                  concat(_Map_keys(ctx.env), near),
                ),
              ) as Result<[Ty, St], IErr>;
            }
          }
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
        inferTupleElems(ctx, elements, [] as Ty[], st),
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
      return inferMatch(ctx, scrutinee, arms, None as Option<Ty>, st);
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
        (st1: St) => Ok(_tuple(tString, st1)) as Result<[Ty, St], IErr>,
        inferInterpParts(ctx, parts, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isUnknown: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const expectParams = (
  ctx: Ctx,
  types: Ty[],
  expected: Ty,
  st: St,
  sp: SpanAt,
): Result<St, IErr> => {
  const $match = _tuple(types, resolve(expected, st));
  if ($match[0].length >= 1 && $match[1]._tag === "TyFn") {
    const [[t, ...ts], { from, to }] = $match as [
      [Ty[], Ty][0],
      Extract<[Ty[], Ty][1], { _tag: "TyFn" }>,
    ];
    return _Result_flatMap(
      (st1: St) => expectParams(ctx, ts, to, st1, sp),
      isUnknown(resolve(t, st)) && (ctx.finding || isLoose(zonk(from, st)))
        ? unifyAt(ctx, t, from, st, sp)
        : (Ok(st) as Result<St, IErr>),
    );
  }
  return Ok(st) as Result<St, IErr>;
};
const inferLambda = (
  ctx: Ctx,
  params: LamParam[],
  body: Expr,
  expected: Option<Ty>,
  st: St,
): Result<[Ty, St], IErr> => {
  const [posParams, labParams] = splitParams(params);
  return _Result_flatMap(
    ([posTypes, posEnv, vars, st0]) =>
      _Result_flatMap(
        (st1: St) =>
          _Result_flatMap(
            ([labFields, st2]) =>
              (([types, bodyEnv, st3]: [Ty[], Map<string, Scheme>, St]) => {
                const want: Option<Ty> = _Option_flatMap(
                  (t: Ty) => resultOf(t, max(1, length(types)), st3),
                  expected,
                );
                return _Result_flatMap(
                  ([bodyT, st4]) =>
                    Ok(
                      _tuple(
                        arrowChain(types, bodyT),
                        recordNameParamsFrom(posParams, posTypes, st4),
                      ),
                    ) as Result<[Ty, St], IErr>,
                  inferBody(withEnv(ctx, bodyEnv), body, want, st3),
                );
              })(bindLabels(labParams, labFields, posTypes, posEnv, st2)),
            labFieldsFrom(ctx, labParams, posEnv, vars, st1),
          ),
        _Option_match(
          expected,
          () => Ok(st0) as Result<St, IErr>,
          (t) => expectParams(ctx, posTypes, t, st0, exprSpan(body)),
        ),
      ),
    bindParams(ctx, posParams, st),
  );
};
const resultOf = (t: Ty, arity: number, st: St): Option<Ty> => {
  const [params, ret] = takeArrows(zonk(t, st), arity);
  return length(params) === arity ? (Some(ret) as Option<Ty>) : (None as Option<Ty>);
};
const inferBody = (ctx: Ctx, body: Expr, want: Option<Ty>, st: St): Result<[Ty, St], IErr> => {
  if (ctx.finding) {
    return inferTail(ctx, body, want, st);
  } else {
    const plain: Result<[Ty, St], IErr> = inferExpr$(ctx, body, st);
    const $match = want;
    if ($match._tag === "Some") {
      const { value: w } = $match;
      if (isLoose(zonk(w, st)) && hasParts(body)) {
        const fitted: Result<St, IErr> = _Result_flatMap(
          ([t, st1]) => fitsValue(ctx, body, t, w, st1, exprSpan(body)),
          plain,
        );
        const $match$ = fitted;
        if ($match$._tag === "Err") {
          const { error: e } = $match$;
          if (canGuide(ctx, body, e)) {
            return inferExprAs(ctx, body, w, st);
          }
        }
        return plain;
      }
    }
    return plain;
  }
};
const inferExprAs = (ctx: Ctx, e: Expr, expected: Ty, st: St): Result<[Ty, St], IErr> =>
  ctx.finding
    ? _Result_flatMap(
        ([t, st1]) =>
          _Result_map(
            (st2: St) => _tuple(expected, st2),
            fitsValue(ctx, e, t, expected, st1, exprSpan(e)),
          ),
        inferPartsAs(ctx, e, memberFor(ctx, e, expected, st), st),
      )
    : isLoose(zonk(expected, st))
      ? _Result_map(
          ([t, st1]: [Ty, St]) => _tuple(t, recordNode(e, t, st1)),
          inferPartsAs(ctx, e, memberFor(ctx, e, expected, st), st),
        )
      : inferExpr$(ctx, e, st);
const memberFor = (ctx: Ctx, e: Expr, t: Ty, st: St): Ty => {
  const $match = resolve(t, st);
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    const whole = $match;
    if (isClosed(whole)) {
      const $match$ = filter((m: Ty) => hasShape(ctx, e, resolve(m, st), st), members);
      if ($match$.length === 1) {
        const [only] = $match$;
        return resolve(only, st);
      }
      return whole;
    }
  }
  {
    const shape = $match;
    return shape;
  }
};
const hasShape = (ctx: Ctx, e: Expr, shape: Ty, st: St): boolean => {
  const $match = _tuple(e, shape);
  if ($match[0]._tag === "EArr" && $match[1]._tag === "TyCon" && $match[1].name === "Array") {
    return true;
  }
  if ($match[0]._tag === "EList" && $match[1]._tag === "TyCon" && $match[1].name === "List") {
    return true;
  }
  if ($match[0]._tag === "ESet" && $match[1]._tag === "TyCon" && $match[1].name === "Set") {
    return true;
  }
  if ($match[0]._tag === "EMap" && $match[1]._tag === "TyCon" && $match[1].name === "Map") {
    return true;
  }
  if ($match[0]._tag === "ETuple" && $match[1]._tag === "TyCon" && $match[1].name === "tuple") {
    const [{ elements }, { args: parts }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ETuple" }>,
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    return length(elements) === length(parts);
  }
  if ($match[0]._tag === "ERecord" && $match[1]._tag === "TyRecord") {
    return true;
  }
  if ($match[0]._tag === "ELambda" && $match[1]._tag === "TyFn") {
    return true;
  }
  if (
    $match[0]._tag === "ECall" &&
    $match[0].origin._tag === "None" &&
    $match[1]._tag === "TyCon"
  ) {
    const [{ fn, args }, { name }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ECall" }> & {
        origin: Extract<Extract<[Expr, Ty][0], { _tag: "ECall" }>["origin"], { _tag: "None" }>;
      },
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    if (isCtor(fn)) {
      return _Option_exists(
        (sc: Scheme) => {
          const [, ret] = takeArrows(zonk(sc.ty, st), length(args));
          const $match$ = ret;
          switch ($match$._tag) {
            case "TyCon": {
              const { name: own } = $match$;
              return own === name;
            }
            default: {
              return false;
            }
          }
        },
        schemeOf(ctx, fn),
      );
    }
  }
  return false;
};
const isAtPart = (ctx: Ctx, err: IErr, e: Expr, st: St): boolean => {
  const isWrong: boolean = isAt(err, e) && !usesOpen(ctx, e, st);
  return isWrong || _Array_some((part: Expr) => isAtPart(ctx, err, part, st), partsOf(e));
};
const atPart = (ctx: Ctx, value: Expr, annotT: Ty, annotSp: SpanAt, err: IErr, st: St): IErr => {
  const vars: VarSets = freeInType(zonk(annotT, st));
  const isAbout: boolean = err.start === annotSp.start && err.end === annotSp.end;
  if (isAbout && _Set_size(vars.tv) + _Set_size(vars.rv) === 0) {
    const $match = inferExprAs({ ...ctx, finding: true }, value, annotT, st);
    if ($match._tag === "Err") {
      const { error: found } = $match;
      if (isAtPart(ctx, found, value, st)) {
        return found;
      }
    }
    return err;
  } else {
    return err;
  }
};
const inferPartsAs = (ctx: Ctx, e: Expr, want: Ty, st: St): Result<[Ty, St], IErr> => {
  const $match = _tuple(e, want);
  if ($match[0]._tag === "ELambda") {
    const [{ params, body }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ELambda" }>,
      [Expr, Ty][1],
    ];
    return inferLambda(ctx, params, body, Some(want) as Option<Ty>, st);
  }
  if ($match[0]._tag === "ETernary") {
    const [{ cond, thenE, elseE }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ETernary" }>,
      [Expr, Ty][1],
    ];
    return inferTernary(ctx, cond, thenE, elseE, Some(want) as Option<Ty>, st);
  }
  if ($match[0]._tag === "EMatch") {
    const [{ scrutinee, arms }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "EMatch" }>,
      [Expr, Ty][1],
    ];
    return inferMatch(ctx, scrutinee, arms, Some(want) as Option<Ty>, st);
  }
  if ($match[0]._tag === "ELetIn") {
    return inferLetIn(ctx, e, Some(want) as Option<Ty>, st);
  }
  if ($match[0]._tag === "EDo") {
    const [{ exprs }] = $match as [Extract<[Expr, Ty][0], { _tag: "EDo" }>, [Expr, Ty][1]];
    return inferDo(ctx, exprs, Some(want) as Option<Ty>, st);
  }
  if ($match[0]._tag === "EPipe") {
    const [{ left, right, fast, span: sp }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "EPipe" }>,
      [Expr, Ty][1],
    ];
    return inferExprAs(ctx, pipeAsCall(left, right, fast, sp), want, st);
  }
  if (
    $match[0]._tag === "EArr" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "Array" &&
    $match[1].args.length === 1
  ) {
    const [
      { elements },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Expr, Ty][0], { _tag: "EArr" }>,
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    return inferSeqAs(ctx, "Array", elem, elements, st);
  }
  if (
    $match[0]._tag === "EList" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "List" &&
    $match[1].args.length === 1
  ) {
    const [
      { elements },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Expr, Ty][0], { _tag: "EList" }>,
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    return inferSeqAs(ctx, "List", elem, elements, st);
  }
  if (
    $match[0]._tag === "ESet" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "Set" &&
    $match[1].args.length === 1
  ) {
    const [
      { elements },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ESet" }>,
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    return inferSeqAs(ctx, "Set", elem, elements, st);
  }
  if (
    $match[0]._tag === "EMap" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "Map" &&
    $match[1].args.length === 2
  ) {
    const [
      { entries },
      {
        args: [k, v],
      },
    ] = $match as [
      Extract<[Expr, Ty][0], { _tag: "EMap" }>,
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    return _Result_map(
      (st1: St) => _tuple(want, st1),
      inferMapEntries(ctx, k, v, entries, true, st),
    );
  }
  if ($match[0]._tag === "ETuple" && $match[1]._tag === "TyCon" && $match[1].name === "tuple") {
    const [{ elements }, { args: wants }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ETuple" }>,
      Extract<[Expr, Ty][1], { _tag: "TyCon" }>,
    ];
    return _Result_map(
      ([elems, st1]: [Ty[], St]) => _tuple(tTuple(elems), st1),
      inferTupleElems(ctx, elements, wants, st),
    );
  }
  if (
    $match[0]._tag === "ERecord" &&
    $match[0].spread._tag === "None" &&
    $match[1]._tag === "TyRecord"
  ) {
    const [{ fields }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ERecord" }> & {
        spread: Extract<Extract<[Expr, Ty][0], { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
      },
      Extract<[Expr, Ty][1], { _tag: "TyRecord" }>,
    ];
    const $match$ = zonk(want, st);
    switch ($match$._tag) {
      case "TyRecord": {
        const { row } = $match$;
        return _Result_map(
          ([got, st1]: [Row, St]) => _tuple(tRecord(got), st1),
          inferRecordRowAs(ctx, fields, row, st),
        );
      }
      default: {
        return inferExpr$(ctx, e, st);
      }
    }
  }
  if (
    $match[0]._tag === "ERecord" &&
    $match[0].spread._tag === "Some" &&
    $match[1]._tag === "TyRecord"
  ) {
    const [
      {
        fields,
        spread: { value: base },
        span: sp,
      },
    ] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ERecord" }> & {
        spread: Extract<Extract<[Expr, Ty][0], { _tag: "ERecord" }>["spread"], { _tag: "Some" }>;
      },
      Extract<[Expr, Ty][1], { _tag: "TyRecord" }>,
    ];
    if (!_Array_some((f: Field) => isSwizzle(f.name), fields)) {
      const $match$ = zonk(want, st);
      switch ($match$._tag) {
        case "TyRecord": {
          const { row } = $match$;
          return inferUpdateAs(ctx, base, fields, row, sp, st);
        }
        default: {
          return inferExprRaw(ctx, e, st);
        }
      }
    }
  }
  if ($match[0]._tag === "ECall" && $match[0].origin._tag === "None") {
    const [{ fn, args }] = $match as [
      Extract<[Expr, Ty][0], { _tag: "ECall" }> & {
        origin: Extract<Extract<[Expr, Ty][0], { _tag: "ECall" }>["origin"], { _tag: "None" }>;
      },
      [Expr, Ty][1],
    ];
    if (isCtor(fn)) {
      return inferCtorAs(ctx, e, fn, args, want, st);
    }
  }
  return inferExpr$(ctx, e, st);
};
const inferSeqAs = (
  ctx: Ctx,
  con: string,
  elem: Ty,
  elements: SeqElem[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_map(
    (st1: St) => _tuple(tCon(con, [elem]), st1),
    inferSeqSlotsElems(ctx, con, elem, elements, true, st),
  );
const inferCtorAs = (
  ctx: Ctx,
  e: Expr,
  fn: Expr,
  args: Expr[],
  want: Ty,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([fnT, st1]) =>
      (([params, ret]: [Ty[], Ty]) => {
        const $match = unifyAt(ctx, ret, want, st1, exprSpan(fn));
        if ($match._tag === "Ok") {
          const { value: st2 } = $match;
          if (length(params) === length(args)) {
            return _Result_map(
              (st3: St) => _tuple(ret, st3),
              passKnown(
                ctx,
                pairUp(
                  map((arg: Expr) => _tuple(arg, None as Option<Ty>), args),
                  params,
                ),
                st2,
              ),
            );
          }
        }
        return inferExpr$(ctx, e, st);
      })(takeArrows(zonk(fnT, st1), length(args))),
    inferExpr$(ctx, fn, st),
  );
const inferDo = (ctx: Ctx, exprs: Expr[], expected: Option<Ty>, st: St): Result<[Ty, St], IErr> => {
  const $match = exprs;
  if ($match.length === 0) {
    return Err(typeErr("internal: empty do block", { start: 0, end: 0 })) as Result<[Ty, St], IErr>;
  }
  if ($match.length === 1) {
    const [last] = $match;
    return inferTail(ctx, last, expected, st);
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return _Result_flatMap(
      ([, st1]) => inferDo(ctx, rest, expected, st1),
      inferExpr$(ctx, first, st),
    );
  }
  throw new Error("non-exhaustive match");
};

/**
 * `t`, the type of `value`, pinned to a binding's annotation (ADR 0044, 0081).
 * Do this before the binding generalizes: a literal against a union then keeps
 * the union and does not widen to `string`.
 */
const pinTo = (ctx: Ctx, te: TypeExpr, value: Expr, t: Ty, st: St): Result<[Ty, St], IErr> => {
  const [annotT, , st1] = lowerAnnot(ctx, te, new Map<string, Ty>(), st);
  return _Result_map(
    (st2: St) => _tuple(annotT, st2),
    fitsValue(ctx, value, t, annotT, st1, typeSpan(te)),
  );
};
const isWorthPlacing = (ctx: Ctx, value: Expr, annotT: Ty, err: IErr, st: St): boolean =>
  isLoose(zonk(annotT, st)) && (!isInside(err, value) || canGuide(ctx, value, err));
const inferPinned = (ctx: Ctx, te: TypeExpr, value: Expr, st: St): Result<[Ty, St], IErr> => {
  const plain: Result<[Ty, St], IErr> = _Result_flatMap(
    ([t, st1]) => pinTo(ctx, te, value, t, st1),
    inferExpr$(ctx, value, st),
  );
  const $match = plain;
  switch ($match._tag) {
    case "Err": {
      const { error: err } = $match;
      const [annotT, , st1] = lowerAnnot(ctx, te, new Map<string, Ty>(), st);
      const placed: Result<[Ty, St], IErr> = isWorthPlacing(ctx, value, annotT, err, st1)
        ? _Result_flatMap(
            ([t, st2]) =>
              _Result_map(
                (st3: St) => _tuple(annotT, st3),
                fitsValue(ctx, value, t, annotT, st2, typeSpan(te)),
              ),
            inferExprAs(ctx, value, annotT, st1),
          )
        : (Err(err) as Result<[Ty, St], IErr>);
      return _Result_mapErr((e: IErr) => atPart(ctx, value, annotT, typeSpan(te), e, st1), placed);
    }
    default: {
      const done = $match;
      return done;
    }
  }
};
const lambdaArity: (params: LamParam[]) => number = (params: LamParam[]) => {
  const [posParams, labParams] = splitParams(params);
  return max(1, length(posParams) + (length(labParams) === 0 ? 0 : 1));
};
const returnsLess = (value: Expr, expected: Ty, st: St): boolean => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      const [, ret] = takeArrows(zonk(expected, st), lambdaArity(params));
      return acceptsLess(ret, st) || returnsLess(body, ret, st);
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
): Result<St, IErr> => {
  const $match = value;
  if ($match._tag === "ELambda") {
    const { params, body, span: lamSpan } = $match;
    if (returnsLess(value, expected, st)) {
      return _Result_map(
        (st1: St) => {
          const $match$ = resolve(expected, st1);
          switch ($match$._tag) {
            case "TyFn": {
              return recordAt(lamSpan, expected, st1);
            }
            default: {
              return st1;
            }
          }
        },
        fitsReturn(ctx, lambdaArity(params), body, actual, expected, st, sp),
      );
    }
  }
  return fitsAt(ctx, actual, expected, st, sp);
};
const fitsReturn = (
  ctx: Ctx,
  arity: number,
  body: Expr,
  actual: Ty,
  expected: Ty,
  st: St,
  sp: SpanAt,
): Result<St, IErr> => {
  if (arity === 0) {
    return fitsValue(ctx, body, actual, expected, st, sp);
  } else {
    const $match = _tuple(resolve(actual, st), resolve(expected, st));
    if ($match[0]._tag === "TyFn" && $match[1]._tag === "TyFn") {
      const [{ from: af, to: at }, { from: ef, to: et }] = $match as [
        Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
        Extract<[Ty, Ty][1], { _tag: "TyFn" }>,
      ];
      return _Result_flatMap(
        (st1: St) => fitsReturn(ctx, arity - 1, body, at, et, st1, sp),
        unifyAt(ctx, af, ef, st, sp),
      );
    }
    return fitsAt(ctx, actual, expected, st, sp);
  }
};
const tieMember = (
  ctx: Ctx,
  selfT: Ty,
  written: Option<[Ty, SpanAt]>,
  value: Expr,
  t: Ty,
  span: SpanAt,
  st: St,
): Result<[Ty, St], MemberErr> => {
  const $match = written;
  if ($match._tag === "None") {
    return _Result_mapErr(
      (err: IErr) => ({ err: err, st: st }),
      _Result_map((st1: St) => _tuple(t, st1), unifyAt(ctx, selfT, t, st, span)),
    );
  }
  if ($match._tag === "Some") {
    const {
      value: [annotT, annotSp],
    } = $match as Extract<Option<[Ty, SpanAt]>, { _tag: "Some" }>;
    const bodyT: Ty = returnsLess(value, annotT, st) ? annotT : t;
    const $match$ = unifyAt(ctx, selfT, bodyT, st, span);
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
            fitsValue(ctx, value, t, annotT, st2, annotSp),
          ),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const tieFirst = (
  ctx: Ctx,
  name: string,
  value: Expr,
  annotT: Ty,
  span: SpanAt,
  st: St,
): Result<St, IErr> => {
  const $match = _Map_get(name, ctx.env);
  if ($match._tag === "Some") {
    const { value: selfSc } = $match;
    if (returnsLess(value, annotT, st)) {
      return unifyAt(ctx, selfSc.ty, annotT, st, span);
    }
  }
  return Ok(st) as Result<St, IErr>;
};
const inferMember = (
  ctx: Ctx,
  name: string,
  annot: Option<TypeExpr>,
  value: Expr,
  span: SpanAt,
  st: St,
): Result<[Ty, St], MemberErr> => {
  const $match = readMember({ ...ctx, isLocal: true }, name, annot, value, span, st);
  if ($match._tag === "Err") {
    const { error: me } = $match;
    if (!ctx.isLocal) {
      const $match$ = widerCtx(ctx, value, me.err);
      switch ($match$._tag) {
        case "Some": {
          const { value: wider } = $match$;
          return _Result_mapErr(
            (last: MemberErr) => {
              const isAll: boolean = last.err.start === span.start && last.err.end === span.end;
              return {
                err: isAll && holds(value, me.err) ? me.err : exactErr(value, me.err, last.err),
                st: last.st,
              };
            },
            inferMember(wider, name, annot, value, span, st),
          );
        }
        case "None": {
          return Err(me) as Result<[Ty, St], MemberErr>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
  {
    const done = $match;
    return done;
  }
};
const readMember = (
  ctx: Ctx,
  name: string,
  annot: Option<TypeExpr>,
  value: Expr,
  span: SpanAt,
  st: St,
): Result<[Ty, St], MemberErr> => {
  const [written, st0] = _Option_match(
    annot,
    () => _tuple(None as Option<[Ty, SpanAt]>, st),
    (te) => {
      const [annotT, , st1] = lowerAnnot(ctx, te, new Map<string, Ty>(), st);
      return _tuple(Some(_tuple(annotT, typeSpan(te))) as Option<[Ty, SpanAt]>, st1);
    },
  );
  const tied: (a: Result<[Ty, St], IErr>) => Result<[Ty, St], MemberErr> = (
    found: Result<[Ty, St], IErr>,
  ) => {
    const $match = found;
    if ($match._tag === "Err") {
      const { error: e } = $match;
      return Err({ err: e, st: st }) as Result<[Ty, St], MemberErr>;
    }
    if ($match._tag === "Ok") {
      const {
        value: [t, st1],
      } = $match as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>;
      const $match$ = _Map_get(name, ctx.env);
      switch ($match$._tag) {
        case "None": {
          return Err({
            err: typeErr(`internal: missing self-binding for '${name}'`, span),
            st: st1,
          }) as Result<[Ty, St], MemberErr>;
        }
        case "Some": {
          const { value: selfSc } = $match$;
          return tieMember(ctx, selfSc.ty, written, value, t, span, st1);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  };
  const read: Result<[Ty, St], MemberErr> = ((_v) =>
    _v[0]._tag === "Err" &&
    _v[1]._tag === "Some" &&
    (([
      { error: first },
      {
        value: [annotT],
      },
    ]) => isWorthPlacing(ctx, value, annotT, first.err, st0))(
      _v as [
        Extract<[Result<[Ty, St], MemberErr>, Option<[Ty, SpanAt]>][0], { _tag: "Err" }>,
        Extract<[Result<[Ty, St], MemberErr>, Option<[Ty, SpanAt]>][1], { _tag: "Some" }>,
      ],
    )
      ? (([
          { error: first },
          {
            value: [annotT],
          },
        ]) =>
          _Result_mapErr(
            (second: MemberErr) => ({ err: second.err, st: first.st }),
            tied(
              _Result_flatMap(
                (st1: St) => inferExprAs(ctx, value, annotT, st1),
                tieFirst(ctx, name, value, annotT, span, st0),
              ),
            ),
          ))(
          _v as [
            Extract<[Result<[Ty, St], MemberErr>, Option<[Ty, SpanAt]>][0], { _tag: "Err" }>,
            Extract<[Result<[Ty, St], MemberErr>, Option<[Ty, SpanAt]>][1], { _tag: "Some" }>,
          ],
        )
      : (([done]) => done)(_v))(_tuple(tied(inferExpr$(ctx, value, st0)), written));
  const $match = _tuple(read, written);
  if ($match[0]._tag === "Err" && $match[1]._tag === "Some") {
    const [
      { error: last },
      {
        value: [annotT, annotSp],
      },
    ] = $match as [
      Extract<[Result<[Ty, St], MemberErr>, Option<[Ty, SpanAt]>][0], { _tag: "Err" }>,
      Extract<[Result<[Ty, St], MemberErr>, Option<[Ty, SpanAt]>][1], { _tag: "Some" }>,
    ];
    return Err({ err: atPart(ctx, value, annotT, annotSp, last.err, st0), st: last.st }) as Result<
      [Ty, St],
      MemberErr
    >;
  }
  return read;
};
const inferGroupFrom = (
  ctx: Ctx,
  group: Stmt[],
  st: St,
  errs: IErr[],
): [Map<string, Ty>, St, IErr[]] => {
  const $match = group;
  if ($match.length === 0) {
    return _tuple(new Map<string, Ty>(), st, errs);
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    switch ($match$._tag) {
      case "SLet": {
        const { name, nameSpan, annot, value, doc, span } = $match$;
        const $match$$ = inferMember(ctx, name, annot, value, span, st);
        if ($match$$._tag === "Err") {
          const { error: me } = $match$$;
          return inferGroupFrom(ctx, rest, me.st, _Array_append(me.err, errs));
        }
        if ($match$$._tag === "Ok") {
          const {
            value: [pinned, st3],
          } = $match$$ as Extract<Result<[Ty, St], MemberErr>, { _tag: "Ok" }>;
          const stNamed: St = isInner(name)
            ? st3
            : recordBinder(nameSpan, pinned, "let", name, doc, st3);
          const [restTypes, st4, errs1] = inferGroupFrom(ctx, rest, stNamed, errs);
          return _tuple(_Map_set(name, pinned, restTypes), st4, errs1);
        }
        throw new Error("non-exhaustive match");
      }
      default: {
        return inferGroupFrom(ctx, rest, st, errs);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const inferGroups$ = (ctx: Ctx, groups: Stmt[][], st: St, errs: IErr[]): [Ctx, St, IErr[]] => {
  const $match = groups;
  if ($match.length === 0) {
    return _tuple(ctx, st, errs);
  }
  if ($match.length >= 1) {
    const [group, ...rest] = $match;
    const [inner, st1] = openGroup(ctx, group, st);
    const [bodyTypes, st2, errs1] = inferGroupFrom(inner, group, st1, errs);
    const [after, st3] = closeGroup(ctx, inner, group, bodyTypes, st2);
    return inferGroups$(after, rest, st3, errs1);
  }
  throw new Error("non-exhaustive match");
};
/**
 * Infer `groups` in order. Returns the scope after them, the state and `errs`
 * with one diagnostic for each member that failed: a failure does not stop the
 * others (ADR 0004 §3).
 */
export const inferGroups: _Curry<
  [ctx: Ctx, groups: Stmt[][], st: St, errs: IErr[]],
  [Ctx, St, IErr[]]
> = _curry(4, inferGroups$);
