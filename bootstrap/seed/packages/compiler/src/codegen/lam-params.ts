import type { Expr, LamParam, TypeExpr } from "../ast/ast";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_get,
  _Option_match,
  _PSet,
  _P_MIN,
  _Set_add,
  _Str_join,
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
  add,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
const isLabeledParam: (p: LamParam) => boolean = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPLabeled") {
        return true;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return false;
    }
  }
};
const splitLamParams = (
  params: LamParam[],
  positional: LamParam[],
  labeled: LamParam[],
): [LamParam[], LamParam[]] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(positional, labeled)
      : _v.length >= 1
        ? (([p, ...rest]) =>
            isLabeledParam(p)
              ? splitLamParams(rest, positional, _Array_append(p, labeled))
              : splitLamParams(rest, _Array_append(p, positional), labeled))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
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
  })(splitLamParams(params, [] as LamParam[], [] as LamParam[]));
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
const paramNames: (p: LamParam) => string[] = (p: LamParam) => {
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
        return [name];
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return names;
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return fields;
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return [name];
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const labelDefaults: (lab: LamParam) => Expr[] = (lab: LamParam) =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => labelDefaults(inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
        ? (({ defaultValue: { value: d } }) => [d])(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "Some" }
              >;
            },
          )
        : ([] as Expr[]))(lab);
export const fillNames: <A>(fills: ({ labs: LamParam[] } & A)[], acc: Set<string>) => Set<string> =
  _curry(2, <A>(fills: ({ labs: LamParam[] } & A)[], acc: Set<string>) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([g, ...rest]) =>
              fillNames(
                rest,
                reduce(
                  _curry(2, (s: Set<string>, lab: LamParam) => {
                    const $match = lab;
                    switch ($match._tag) {
                      case "LPSpanned": {
                        const { param: inner } = $match;
                        const $match$ = inner;
                        switch ($match$._tag) {
                          case "LPLabeled": {
                            const { name } = $match$;
                            return _Set_add(name, s);
                          }
                          default: {
                            return s;
                          }
                        }
                      }
                      case "LPLabeled": {
                        const { name } = $match;
                        return _Set_add(name, s);
                      }
                      default: {
                        return s;
                      }
                    }
                  }),
                  acc,
                  g.labs,
                ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(fills),
  );
const addNames: <A>(names: A[], i: number, acc: Set<A>) => Set<A> = _curry(
  3,
  <A>(names: A[], i: number, acc: Set<A>) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, names);
        if ($loopMatch._tag === "None") {
          return acc;
        }
        if ($loopMatch._tag === "Some") {
          const { value: n } = $loopMatch;
          const $recur0 = names;
          const $recur1 = i + 1;
          const $recur2 = _Set_add(n, acc);
          names = $recur0;
          i = $recur1;
          acc = $recur2;
          continue;
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const paramNameSet$ = (params: LamParam[], i: number, acc: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, params);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: p } = $loopMatch;
        const $recur0 = params;
        const $recur1 = i + 1;
        const $recur2 = addNames(paramNames(p), 0, acc);
        params = $recur0;
        i = $recur1;
        acc = $recur2;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const paramNameSet: _Curry<
  [params: LamParam[], i: number, acc: Set<string>],
  Set<string>
> = _curry(3, paramNameSet$);
