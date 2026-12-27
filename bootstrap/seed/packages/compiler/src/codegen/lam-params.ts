import type { Expr, LamParam, TypeExpr } from "../ast/ast";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  _Array_append,
  _Array_concat,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_some,
  _Array_take,
  _Set_has,
  _Str_join,
  _curry,
  _tuple,
  concat,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { bindAll, paramBinds, splitParams, tempMark } from "../ast/names";
const absorbParams = (
  params: LamParam[],
  acc: LamParam[],
  fills: { labVar: string; labs: LamParam[] }[],
  labN: number,
): [LamParam[], { labVar: string; labs: LamParam[] }[], number] => {
  const [positional, labeled] = splitParams(params);
  const acc1: LamParam[] = _Array_concat(acc, positional);
  const $match = labeled;
  if ($match.length === 0) {
    return _tuple(acc1, fills, labN);
  }
  {
    const labVar: string = labN === 0 ? `${tempMark}lab` : `${tempMark}lab${show(labN)}`;
    return _tuple(
      _Array_append(Ast.LPName(labVar, None as Option<TypeExpr>), acc1),
      _Array_append({ labVar: labVar, labs: labeled }, fills),
      labN + 1,
    );
  }
};
const collapseLambdaFrom = (
  params: LamParam[],
  body: Expr,
  acc: LamParam[],
  fills: { labVar: string; labs: LamParam[] }[],
  labN: number,
): [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]] => {
  const [acc1, fills1, labN1] = absorbParams(params, acc, fills, labN);
  const $match = body;
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { params: params2, body: body2 } = $match;
    if (length(params) > 0 && length(params2) > 0 && !rebinds(params2, acc1, fills1)) {
      return collapseLambdaFrom(params2, body2, acc1, fills1, labN1);
    }
  }
  return _tuple(distinctHoles(acc1), body, fills1);
};
const rebinds: <A>(
  params: LamParam[],
  acc: LamParam[],
  fills: ({ labs: LamParam[] } & A)[],
) => boolean = _curry(
  3,
  <A>(params: LamParam[], acc: LamParam[], fills: ({ labs: LamParam[] } & A)[]) => {
    const bound: Set<string> = fillNames(fills, paramNameSet$(acc, new Set<string>()));
    return _Array_some(
      (n: string) => n !== "_" && _Set_has(n, bound),
      _Array_flatMap(paramBinds, params),
    );
  },
);
const isHole: (p: LamParam) => boolean = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return name === "_";
      }
      return false;
    }
  }
};
const renameHole = (p: LamParam, name: string): LamParam => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      return Ast.LPSpanned(renameHole(inner, name), spans);
    }
    case "LPName": {
      const { annot } = $match;
      return Ast.LPName(name, annot);
    }
    default: {
      return p;
    }
  }
};
/**
 * The parameters with each `_` but the last under a name of its own: JS allows a
 * name once in a list.
 */
export const distinctHoles: (params: LamParam[]) => LamParam[] = (params: LamParam[]) => {
  let i: number = length(params) - 1;
  let seen: boolean = false;
  let out: LamParam[] = params;
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < params.length) {
      {
        const $loopMatch = params[i];
        {
          const p = $loopMatch;
          if (!isHole(p)) {
            const $recur0: number = i - 1;
            const $recur1: boolean = seen;
            const $recur2: LamParam[] = out;
            i = $recur0;
            seen = $recur1;
            out = $recur2;
            continue;
          } else {
            if (!seen) {
              const $recur0: number = i - 1;
              const $recur1: boolean = true;
              const $recur2: LamParam[] = out;
              i = $recur0;
              seen = $recur1;
              out = $recur2;
              continue;
            } else {
              const $recur0: number = i - 1;
              const $recur1: boolean = true;
              const $recur2: LamParam[] = concat(
                concat(_Array_take(i, out), [renameHole(p, `_$${show(i)}`)]),
                _Array_drop(i + 1, out),
              );
              i = $recur0;
              seen = $recur1;
              out = $recur2;
              continue;
            }
          }
        }
      }
    } else {
      return out;
    }
  }
};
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return name;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return ((slots: string) =>
          ((tail: string) => `[${slots}${tail}]`)(
            ((_v) => (typeof _v === "object" && _v._tag === "Some" && _v.value === "_" ? "," : ""))(
              _Array_get(length(names) - 1, names),
            ),
          ))(
          _Str_join(
            ", ",
            map((name: string) => (name === "_" ? "" : name), names),
          ),
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return `{ ${_Str_join(", ", fields)} }`;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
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
