import type { Expr, LamParam, TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";
import type { TsApi } from "../extensions/plugin";
import type { TsEnv } from "../dts/ts-types";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_some,
  _Option_exists,
  _Str_join,
  _curry,
  _tuple,
  eq,
  length,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { tempMark } from "../ast/names";
import { annotOf, strayTypeVars } from "../ast/walk";
import * as TsTypes from "../dts/ts-types";
import { recsEnv, rowAliasName, schemeLetters, schemeRender, tsEnv, tsOf } from "../dts/ts-types";
import { runBindingHooks } from "../extensions/extensions";
import { isUnit, TyFn } from "../infer/types";
/**
 * A parameter's name in the type. A pattern and a `_` get a positional name,
 * because a type can have a name once. A trailing
 * labeled group is the one record that the runtime receives (ADR 0098).
 */
const paramName: <A>(p: LamParam, i: A) => string = _curry(2, <A>(p: LamParam, i: A) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        const $recur0 = inner;
        const $recur1 = i;
        p = $recur0;
        i = $recur1;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        if (name !== "_") {
          return name;
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
        return `${tempMark}lab`;
      }
      return `_${show(i)}`;
    }
  }
});
/**
 * `() => R` has a `unit` parameter in its type, and none in JS.
 */
const dropUnit: (t: Ty) => Ty = (t: Ty) => {
  const $match = t;
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: fromT, to: toT } = $match;
    if (isUnit(fromT)) {
      return toT;
    }
  }
  return t;
};
/**
 * Take one arrow for each lambda parameter, as `name: T` after those in `acc`.
 * Returns the texts and the type that is left.
 */
const takeParams = (t: Ty, params: LamParam[], env: TsEnv, acc: string[]): [string[], Ty] =>
  reduce(
    _curry(2, ([ps, rest]: [string[], Ty], p: LamParam) => {
      const $match = rest;
      switch ($match._tag) {
        case "TyFn": {
          const { from: fromT, to: toT } = $match;
          return _tuple(_Array_append(`${paramName(p, length(ps))}: ${tsOf(fromT, env)}`, ps), toT);
        }
        default: {
          return _tuple(ps, rest);
        }
      }
    }),
    _tuple(acc, t),
    params,
  );
/**
 * A function type that accepts each grouping of its arguments, as `_curry` does.
 * `_Curry` states that once (ADR 0093). It erases a generic head, so only a
 * concrete function can use it.
 */
const curriedFnType = (params: string[], ret: string): string =>
  length(params) <= 1
    ? `(${_Str_join(", ", params)}) => ${ret}`
    : `_Curry<[${_Str_join(", ", params)}], ${ret}>`;
/**
 * The parameters and the result of a lambda, with directly nested lambdas joined
 * to one level. A nullary lambda is a call level of its own, as in
 * `collapseLambda`: `mk()(3)` needs the type `() => (x: T) => R`.
 */
const flatParams = (t: Ty, value: Expr, env: TsEnv, acc: string[]): [string[], string] => {
  const $match = value;
  if (typeof $match === "object" && $match._tag === "ELambda" && $match.params.length === 0) {
    return _tuple(acc, tsOf(t, env));
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { params, body } = $match;
    const [ps, rest] = takeParams(t, params, env, acc);
    return flatParams(rest, body, env, ps);
  }
  return _tuple(acc, tsOf(t, env));
};
const flatFn = (t: Ty, value: Expr, env: TsEnv): [string[], string] => {
  const $match = value;
  if (typeof $match === "object" && $match._tag === "ELambda" && $match.params.length === 0) {
    const { body } = $match as Extract<Expr, { _tag: "ELambda" }>;
    const [ps, ret] = flatParams(dropUnit(t), body, env, [] as string[]);
    return _tuple([] as string[], length(ps) === 0 ? ret : curriedFnType(ps, ret));
  }
  return flatParams(t, value, env, [] as string[]);
};
/**
 * The type with one arrow for each written lambda.
 */
const nestedFn = (t: Ty, value: Expr, env: TsEnv): string => {
  const $match = value;
  if (typeof $match === "object" && $match._tag === "ELambda" && $match.params.length === 0) {
    const { body } = $match as Extract<Expr, { _tag: "ELambda" }>;
    return `() => ${nestedFn(dropUnit(t), body, env)}`;
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { params, body } = $match;
    const [ps, rest] = takeParams(t, params, env, [] as string[]);
    return `(${_Str_join(", ", ps)}) => ${nestedFn(rest, body, env)}`;
  }
  return tsOf(t, env);
};
/**
 * What a `bindingType` or `dtsBinding` hook prints types with (ADR 0055, 0109).
 */
export const tsApiFor: (recs: Map<string, string>) => TsApi = (recs: Map<string, string>) => ({
  tsType: (t: Ty) => tsOf(t, recsEnv(recs)),
  aliasOf: (row: Row) => rowAliasName(row, recs),
});
const writesVar: (annot: Option<TypeExpr>) => boolean = (annot: Option<TypeExpr>) =>
  _Option_exists(
    (te: TypeExpr) => !eq(strayTypeVars([] as string[], te), [] as { name: string; sp: SpanAt }[]),
    annot,
  );
/**
 * Does a parameter of the lambda have a written type with a variable?
 */
const paramsWriteVar: (value: Expr) => boolean = (value: Expr) => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return _Array_some((p: LamParam) => writesVar(annotOf(p)), params) || paramsWriteVar(body);
    }
    default: {
      return false;
    }
  }
};
/**
 * The letters and the pins to print a binding with. A record alias can explain a
 * variable that inference found (ADR 0106), but not one that the author wrote: the
 * written type promises that each type is good (ADR 0302).
 */
export const bindingRender: <B>(
  sc: { vars: number[]; rvars: number[]; ty: Ty } & B,
  annot: Option<TypeExpr>,
  value: Expr,
  recs: Map<string, string>,
) => { env: TsEnv; head: string; pins: Map<number, string> } = _curry(
  4,
  <B>(
    sc: { vars: number[]; rvars: number[]; ty: Ty } & B,
    annot: Option<TypeExpr>,
    value: Expr,
    recs: Map<string, string>,
  ) =>
    writesVar(annot) || paramsWriteVar(value) ? schemeLetters(sc, recs) : schemeRender(sc, recs),
);
/**
 * The type of a binding, without the `const name:`. A plugin's `bindingType`
 * hook can replace it (ADR 0055).
 *
 * A concrete function takes `_Curry`. A generic one keeps its arrows, because
 * overloads break the inference of callbacks and type arguments in `tsc`. The
 * variables that one record alias explains print as that alias (ADR 0106). A
 * value cannot bind the others, so they print as `unknown`.
 */
export const bindingTsType: <A>(
  sc: { ty: Ty; vars: number[]; rvars: number[] } & A,
  annot: Option<TypeExpr>,
  value: Expr,
  recs: Map<string, string>,
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
) => string = _curry(
  5,
  <A>(
    sc: { ty: Ty; vars: number[]; rvars: number[] } & A,
    annot: Option<TypeExpr>,
    value: Expr,
    recs: Map<string, string>,
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  ) => {
    const $match = runBindingHooks(bindingHooks, value, sc.ty, tsApiFor(recs));
    switch ($match._tag) {
      case "Some": {
        const { value: ts } = $match;
        return ts;
      }
      case "None": {
        const rendered: { env: TsEnv; head: string; pins: Map<number, string> } = bindingRender(
          sc,
          annot,
          value,
          recs,
        );
        const $match$ = _tuple(value, sc.ty);
        if (
          typeof $match$[0] === "object" &&
          $match$[0]._tag === "ELambda" &&
          typeof $match$[1] === "object" &&
          $match$[1]._tag === "TyFn"
        ) {
          if (rendered.head === "") {
            const [params, ret] = flatFn(sc.ty, value, rendered.env);
            return curriedFnType(params, ret);
          } else {
            return `${rendered.head}${nestedFn(sc.ty, value, rendered.env)}`;
          }
        }
        return tsOf(sc.ty, tsEnv(rendered.pins, recs));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const isFn: (t: Ty) => boolean = (t: Ty) => {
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
/**
 * The result annotation of a concrete function's raw twin (ADR 0149), or `None`
 * for no twin, as for a function in a union. A recursive arrow needs it (TS7023). A
 * generic one gets none: a written result shows `Result<unknown, E>` gaps that `_curry`
 * hides.
 */
export const rawReturnTs: <A>(
  sc: { vars: number[]; rvars: number[]; ty: Ty } & A,
  annot: Option<TypeExpr>,
  value: Expr,
  recs: Map<string, string>,
) => Option<string> = _curry(
  4,
  <A>(
    sc: { vars: number[]; rvars: number[]; ty: Ty } & A,
    annot: Option<TypeExpr>,
    value: Expr,
    recs: Map<string, string>,
  ) => {
    const rendered: { env: TsEnv; head: string; pins: Map<number, string> } = bindingRender(
      sc,
      annot,
      value,
      recs,
    );
    if (rendered.head === "" && isFn(sc.ty)) {
      const [_params, ret] = flatFn(sc.ty, value, rendered.env);
      return Some(`: ${ret}`) as Option<string>;
    } else {
      return None as Option<string>;
    }
  },
);
