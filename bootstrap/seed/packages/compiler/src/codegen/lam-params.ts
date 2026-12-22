import type { Expr, LamParam, TypeExpr } from "../ast/ast";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Str_join,
  _curry,
  _tuple,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { bindAll, paramBinds, splitParams } from "../ast/names";
const absorbParams = (
  params: LamParam[],
  acc: LamParam[],
  fills: { labVar: string; labs: LamParam[] }[],
  labN: number,
): [LamParam[], { labVar: string; labs: LamParam[] }[], number] =>
  (([positional, labeled]: [LamParam[], LamParam[]]) => {
    const acc1: LamParam[] = _Array_concat(acc, positional);
    return ((_v) =>
      _v.length === 0
        ? _tuple(acc1, fills, labN)
        : ((labVar: string) =>
            _tuple(
              _Array_append(Ast.LPName(labVar, None as Option<TypeExpr>), acc1),
              _Array_append({ labVar: labVar, labs: labeled }, fills),
              labN + 1,
            ))(labN === 0 ? "$lab" : `$lab${show(labN)}`))(labeled);
  })(splitParams(params));
const collapseLambdaFrom = (
  params: LamParam[],
  body: Expr,
  acc: LamParam[],
  fills: { labVar: string; labs: LamParam[] }[],
  labN: number,
): [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]] =>
  (([acc1, fills1, labN1]: [LamParam[], { labVar: string; labs: LamParam[] }[], number]) =>
    ((_v) =>
      _v._tag === "ELambda" &&
      (({ params: params2, body: body2 }) => length(params) > 0 && length(params2) > 0)(_v)
        ? (({ params: params2, body: body2 }) =>
            collapseLambdaFrom(params2, body2, acc1, fills1, labN1))(_v)
        : _tuple(acc1, body, fills1))(body))(absorbParams(params, acc, fills, labN));
const collapseLambda$ = (
  params: LamParam[],
  body: Expr,
): [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]] =>
  collapseLambdaFrom(
    params,
    body,
    [] as LamParam[],
    [] as { labVar: string; labs: LamParam[] }[],
    0,
  );
export const collapseLambda: _Curry<
  [params: LamParam[], body: Expr],
  [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]
> = _curry(2, collapseLambda$);
export const genParam: (p: LamParam) => string = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return name;
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return ((slots: string) =>
          ((tail: string) => `[${slots}${tail}]`)(
            ((_v) => (_v._tag === "Some" && _v.value === "_" ? "," : ""))(
              _Array_get(length(names) - 1, names),
            ),
          ))(
          _Str_join(
            ", ",
            map((name: string) => (name === "_" ? "" : name), names),
          ),
        );
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return `{ ${_Str_join(", ", fields)} }`;
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return name;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `acc` with the names that the labeled groups `fills` bind.
 */
export const fillNames: <A>(fills: ({ labs: LamParam[] } & A)[], acc: Set<string>) => Set<string> =
  _curry(2, <A>(fills: ({ labs: LamParam[] } & A)[], acc: Set<string>) =>
    bindAll(
      _Array_flatMap((g: { labs: LamParam[] } & A) => _Array_flatMap(paramBinds, g.labs), fills),
      acc,
    ),
  );
const paramNameSet$ = (params: LamParam[], acc: Set<string>): Set<string> =>
  bindAll(_Array_flatMap(paramBinds, params), acc);
/**
 * `acc` with every JS binding a lambda's parameters introduce: a `const` may
 * not reuse one.
 */
export const paramNameSet: _Curry<[params: LamParam[], acc: Set<string>], Set<string>> = _curry(
  2,
  paramNameSet$,
);
