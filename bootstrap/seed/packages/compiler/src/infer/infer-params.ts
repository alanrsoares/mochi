import type { LamParam } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "./types";
import type { AliasInfo, Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { HostPlugin } from "../extensions/plugin";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Map_get,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Result_flatMap,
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
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { typeSpan } from "../ast/spans";
import * as Env from "./infer-ctx";
import { fitsAt, lowerAnnot } from "./infer-ctx";
import { mono } from "./schemes";
import {
  freshRowVar,
  freshVar,
  rExtend,
  recordBinder,
  rField,
  RowEmpty,
  tArrow,
  tRecord,
  tTuple,
  tUnit,
  TyCon,
} from "./types";
import * as Types from "./types";
const bindParamNamesFrom: <A>(
  names: A[],
  env: Map<A, Scheme>,
  st: St,
) => [Ty[], Map<A, Scheme>, St] = _curry(3, <A>(names: A[], env: Map<A, Scheme>, st: St) =>
  ((_v) =>
    _v.length === 0
      ? _tuple([] as Ty[], env, st)
      : _v.length >= 1
        ? (([n, ...rest]) =>
            (([t, st1]: [Ty, St]) =>
              (([restTs, env2, st2]: [Ty[], Map<A, Scheme>, St]) =>
                _tuple(_Array_prepend(t, restTs), env2, st2))(
                bindParamNamesFrom(rest, _Map_set(n, mono(t), env), st1),
              ))(freshVar(st)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(names),
);
const bindParamFieldsFrom = (
  fields: string[],
  env: Map<string, Scheme>,
  row: Row,
  st: St,
): [Row, Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(row, env, st)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            (([ft, st1]: [Ty, St]) =>
              bindParamFieldsFrom(rest, _Map_set(f, mono(ft), env), rExtend(f, ft, row), st1))(
              freshVar(st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const recordParamNamesFrom = (
  names: string[],
  spans: SpanAt[],
  types: Ty[],
  i: number,
  st: St,
): St =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
      ? (([{ value: n }, { value: sp }, { value: t }]) =>
          recordParamNamesFrom(
            names,
            spans,
            types,
            i + 1,
            recordBinder(sp, t, "parameter", n, None as Option<string>, st),
          ))(
          _v as [
            Extract<[Option<string>, Option<SpanAt>, Option<Ty>][0], { _tag: "Some" }>,
            Extract<[Option<string>, Option<SpanAt>, Option<Ty>][1], { _tag: "Some" }>,
            Extract<[Option<string>, Option<SpanAt>, Option<Ty>][2], { _tag: "Some" }>,
          ],
        )
      : st)(_tuple(_Array_get(i, names), _Array_get(i, spans), _Array_get(i, types)));
const envTypesOf: <A, B, C>(names: A[], env: Map<A, { ty: B } & C>) => B[] = _curry(
  2,
  <A, B, C>(names: A[], env: Map<A, { ty: B } & C>) =>
    _Array_flatMap(
      (n: A) =>
        _Option_match(
          _Map_get(n, env),
          () => [] as B[],
          (sc) => [sc.ty],
        ),
      names,
    ),
);
const bindParam$ = (
  p: LamParam,
  env: Map<string, Scheme>,
  st: St,
): [Ty, Map<string, Scheme>, St] => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      return (([t, env1, st1]: [Ty, Map<string, Scheme>, St]) => {
        const $match$ = inner;
        switch ($match$._tag) {
          case "LPTuple": {
            const { names } = $match$;
            const elems: Ty[] = ((_v) =>
              _v._tag === "TyCon" ? (({ args: ts }) => ts)(_v) : ([] as Ty[]))(t);
            return _tuple(t, env1, recordParamNamesFrom(names, spans, elems, 0, st1));
          }
          case "LPRecord": {
            const { fields } = $match$;
            return _tuple(
              t,
              env1,
              recordParamNamesFrom(fields, spans, envTypesOf(fields, env1), 0, st1),
            );
          }
          default: {
            return _tuple(t, env1, st1);
          }
        }
      })(bindParam$(inner, env, st));
    }
    case "LPName": {
      const { name } = $match;
      return (([t, st1]: [Ty, St]) => _tuple(t, _Map_set(name, mono(t), env), st1))(freshVar(st));
    }
    case "LPTuple": {
      const { names } = $match;
      return (([elems, env1, st1]: [Ty[], Map<string, Scheme>, St]) =>
        _tuple(tTuple(elems), env1, st1))(bindParamNamesFrom(names, env, st));
    }
    case "LPRecord": {
      const { fields } = $match;
      return (([rowBase, st1]: [Row, St]) =>
        (([row, env1, st2]: [Row, Map<string, Scheme>, St]) => _tuple(tRecord(row), env1, st2))(
          bindParamFieldsFrom(fields, env, rowBase, st1),
        ))(freshRowVar(st));
    }
    case "LPLabeled": {
      const { name } = $match;
      return (([t, st1]: [Ty, St]) => _tuple(t, _Map_set(name, mono(t), env), st1))(freshVar(st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const bindParam: _Curry<
  [p: LamParam, env: Map<string, Scheme>, st: St],
  [Ty, Map<string, Scheme>, St]
> = _curry(3, bindParam$);
const bindParamsFrom = (
  params: LamParam[],
  env: Map<string, Scheme>,
  st: St,
): [Ty[], Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple([] as Ty[], env, st)
      : _v.length >= 1
        ? (([p, ...rest]) =>
            (([t, env1, st1]: [Ty, Map<string, Scheme>, St]) =>
              (([restTs, env2, st2]: [Ty[], Map<string, Scheme>, St]) =>
                _tuple(_Array_prepend(t, restTs), env2, st2))(bindParamsFrom(rest, env1, st1)))(
              bindParam$(p, env, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const constrainParamAnnotsFrom = (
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
  params: LamParam[],
  paramTypes: Ty[],
  vars: Map<string, Ty>,
  st: St,
): Result<[Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(vars, st)) as Result<[Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([param, ...rest]) =>
            ((_v) =>
              _v.length === 0
                ? (Ok(_tuple(vars, st)) as Result<[Map<string, Ty>, St], IErr>)
                : _v.length >= 1
                  ? (([paramT, ...restTypes]) =>
                      ((_v) =>
                        _v._tag === "LPSpanned" &&
                        _v.param._tag === "LPName" &&
                        _v.param.annot._tag === "Some"
                          ? (({
                              param: {
                                annot: { value: te },
                              },
                            }) =>
                              (([annotT, vars1, st1]: [Ty, Map<string, Ty>, St]) =>
                                _Result_flatMap(
                                  (st2) =>
                                    constrainParamAnnotsFrom(ctx, rest, restTypes, vars1, st2),
                                  fitsAt(ctx, paramT, annotT, st1, typeSpan(te)),
                                ))(lowerAnnot(ctx, te, vars, st)))(
                              _v as Extract<LamParam, { _tag: "LPSpanned" }> & {
                                param: Extract<
                                  Extract<LamParam, { _tag: "LPSpanned" }>["param"],
                                  { _tag: "LPName" }
                                > & {
                                  annot: Extract<
                                    Extract<
                                      Extract<LamParam, { _tag: "LPSpanned" }>["param"],
                                      { _tag: "LPName" }
                                    >["annot"],
                                    { _tag: "Some" }
                                  >;
                                };
                              },
                            )
                          : constrainParamAnnotsFrom(ctx, rest, restTypes, vars, st))(param))(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(paramTypes))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const bindParams$ = (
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
  params: LamParam[],
  st: St,
): Result<[Ty[], Map<string, Scheme>, Map<string, Ty>, St], IErr> =>
  (([types, env, st1]: [Ty[], Map<string, Scheme>, St]) =>
    _Result_flatMap(
      ([vars, st2]) =>
        Ok(_tuple(types, env, vars, st2)) as Result<
          [Ty[], Map<string, Scheme>, Map<string, Ty>, St],
          IErr
        >,
      constrainParamAnnotsFrom(ctx, params, types, new Map<string, Ty>(), st1),
    ))(bindParamsFrom(params, ctx.env, st));
/**
 * A lambda's positional parameters: their types, the scope they make, the type
 * variables of their annotations, and the state.
 */
export const bindParams: _Curry<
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
    params: LamParam[],
    st: St,
  ],
  Result<[Ty[], Map<string, Scheme>, Map<string, Ty>, St], IErr>
> = _curry(3, bindParams$);
const rowOfLabFields: <A>(
  fields: ({ name: string; fieldType: Ty; omittable: boolean } & A)[],
) => Row = <A>(fields: ({ name: string; fieldType: Ty; omittable: boolean } & A)[]) =>
  ((_v) =>
    _v.length === 0
      ? (RowEmpty as Row)
      : _v.length >= 1
        ? (([f, ...rest]) => rField(f.name, f.fieldType, rowOfLabFields(rest), f.omittable))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const envWithLabFields: <A, I>(
  fields: ({ name: A; bodyType: Ty } & I)[],
  env: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(
  2,
  <A, I>(fields: ({ name: A; bodyType: Ty } & I)[], env: Map<A, Scheme>) =>
    ((_v) =>
      _v.length === 0
        ? env
        : _v.length >= 1
          ? (([f, ...rest]) => envWithLabFields(rest, _Map_set(f.name, mono(f.bodyType), env)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(fields),
);
/**
 * Each labeled param at its name span, typed as the body sees it.
 */
const recordLabParamsFrom: <A>(
  labs: LamParam[],
  fields: ({ name: string; bodyType: Ty } & A)[],
  st: St,
) => St = _curry(3, <A>(labs: LamParam[], fields: ({ name: string; bodyType: Ty } & A)[], st: St) =>
  ((_v) =>
    _v.length === 0
      ? st
      : _v.length >= 1 &&
          _v[0]._tag === "LPSpanned" &&
          _v[0].param._tag === "LPLabeled" &&
          _v[0].nameSpans.length >= 1
        ? (([
            {
              param: { name },
              nameSpans: [sp],
            },
            ...rest
          ]) =>
            recordLabParamsFrom(
              rest,
              fields,
              _Option_match(
                _Array_find((f: { name: string; bodyType: Ty } & A) => f.name === name, fields),
                () => st,
                (f) => recordBinder(sp, f.bodyType, "parameter", name, None as Option<string>, st),
              ),
            ))(
            _v as [
              Extract<LamParam[][number], { _tag: "LPSpanned" }> & {
                param: Extract<
                  Extract<LamParam[][number], { _tag: "LPSpanned" }>["param"],
                  { _tag: "LPLabeled" }
                >;
              },
              ...LamParam[],
            ],
          )
        : _v.length >= 1
          ? (([, ...rest]) => recordLabParamsFrom(rest, fields, st))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(labs),
);
/**
 * `types` and `env` with a lambda's labeled group (ADR 0098 §2): one record
 * parameter after the positional ones.
 */
export const bindLabels: <G>(
  labs: LamParam[],
  fields: ({ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty } & G)[],
  types: Ty[],
  env: Map<string, Scheme>,
  st: St,
) => [Ty[], Map<string, Scheme>, St] = _curry(
  5,
  <G>(
    labs: LamParam[],
    fields: ({ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty } & G)[],
    types: Ty[],
    env: Map<string, Scheme>,
    st: St,
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(types, env, st)
        : _tuple(
            _Array_append(tRecord(rowOfLabFields(fields)), types),
            envWithLabFields(fields, env),
            recordLabParamsFrom(labs, fields, st),
          ))(labs),
);
const recordNameParamsFrom$ = (params: LamParam[], types: Ty[], st: St): St =>
  ((_v) =>
    _v[0].length >= 1 &&
    _v[0][0]._tag === "LPSpanned" &&
    _v[0][0].param._tag === "LPName" &&
    _v[0][0].nameSpans.length >= 1 &&
    _v[1].length >= 1
      ? (([
          [
            {
              param: { name },
              nameSpans: [sp],
            },
            ...rest
          ],
          [t, ...ts],
        ]) =>
          recordNameParamsFrom$(
            rest,
            ts,
            recordBinder(sp, t, "parameter", name, None as Option<string>, st),
          ))(
          _v as [
            [
              Extract<[LamParam[], Ty[]][0][number], { _tag: "LPSpanned" }> & {
                param: Extract<
                  Extract<[LamParam[], Ty[]][0][number], { _tag: "LPSpanned" }>["param"],
                  { _tag: "LPName" }
                >;
              },
              ...[LamParam[], Ty[]][0],
            ],
            [LamParam[], Ty[]][1],
          ],
        )
      : _v[0].length >= 1 && _v[1].length >= 1
        ? (([[, ...rest], [, ...ts]]) => recordNameParamsFrom$(rest, ts, st))(_v)
        : st)(_tuple(params, types));
/**
 * Each plain positional name at its span, after the body has constrained it.
 */
export const recordNameParamsFrom: _Curry<[params: LamParam[], types: Ty[], st: St], St> = _curry(
  3,
  recordNameParamsFrom$,
);
const arrowChain$ = (paramTypes: Ty[], resultT: Ty): Ty =>
  ((_v) =>
    _v.length === 0
      ? tArrow(tUnit, resultT)
      : _v.length === 1
        ? (([p]) => tArrow(p, resultT))(_v)
        : _v.length >= 1
          ? (([p, ...rest]) => tArrow(p, arrowChain$(rest, resultT)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(paramTypes);
export const arrowChain: _Curry<[paramTypes: Ty[], resultT: Ty], Ty> = _curry(2, arrowChain$);
export const isTupleParam: (p: LamParam) => boolean = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPTuple") {
        return true;
      }
      return false;
    }
  }
};
export const bindNameOf: (p: LamParam) => Option<string> = (p: LamParam) => {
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
        return Some(name) as Option<string>;
      }
      return None as Option<string>;
    }
  }
};
