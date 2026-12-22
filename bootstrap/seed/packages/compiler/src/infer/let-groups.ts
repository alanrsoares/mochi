import type { Stmt } from "../ast/ast";
import type { SpanAt, St, Ty } from "./types";
import type { AliasInfo, Scheme } from "./schemes";
import type { HostPlugin } from "../extensions/plugin";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Map_delete,
  _Map_get,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_toArray,
  _Str_startsWith,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pDel,
  _pDrop,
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
  _recur,
  _setAdd,
  _tuple,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { freeRefs } from "../ast/names";
import { exprSpan } from "../ast/spans";
import * as Env from "./infer-ctx";
import { withLets } from "./infer-ctx";
import { stronglyConnected } from "./scc";
import { generalizeOver, mono } from "./schemes";
import { freshVar, noteLet } from "./types";
import * as Types from "./types";
const idxOfFrom = (lets: Stmt[], i0: number, acc0: Map<string, number>): Map<string, number> => {
  let i: number = i0;
  let acc: Map<string, number> = acc0;
  while (true) {
    const _step = ((_v) =>
      _v._tag === "None"
        ? _done(acc)
        : _v._tag === "Some" && _v.value._tag === "SLet"
          ? (({ value: { name } }) => _recur(i + 1, _Map_set(name, i, acc)))(
              _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
              },
            )
          : _v._tag === "Some"
            ? _recur(i + 1, acc)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, lets));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const depsOf: <A>(letStmt: Stmt, idxOf: Map<string, A>) => A[] = _curry(
  2,
  <A>(letStmt: Stmt, idxOf: Map<string, A>) => {
    const $match = letStmt;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return _Array_flatMap(
          (r: string) =>
            _Option_match(
              _Map_get(r, idxOf),
              () => [] as A[],
              (j) => [j],
            ),
          _Set_toArray(
            _Set_fromArray(
              map(([name, ,]: [string, SpanAt]) => name, freeRefs(value, new Set<string>())),
            ),
          ),
        );
      }
      default: {
        return [] as A[];
      }
    }
  },
);
/**
 * `lets` in groups that refer to each other. A group comes after every group
 * that it uses.
 */
export const letGroups: (lets: Stmt[]) => Stmt[][] = (lets: Stmt[]) => {
  const idxOf: Map<string, number> = idxOfFrom(lets, 0, new Map<string, number>());
  return map(
    _Array_flatMap((i: number) =>
      _Option_match(
        _Array_get(i, lets),
        () => [] as Stmt[],
        (s) => [s],
      ),
    ),
    stronglyConnected(map((s: Stmt) => depsOf(s, idxOf), lets)),
  );
};
const preBindGroupFrom = (
  group: Stmt[],
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(env, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name }) =>
                    (([v, st1]: [Ty, St]) =>
                      preBindGroupFrom(rest, _Map_set(name, mono(v), env), st1))(freshVar(st)))(_v)
                : preBindGroupFrom(rest, env, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const openGroup$ = (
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
] =>
  (([env, st1]: [Map<string, Scheme>, St]) => {
    const names: string[] = _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name } = $match;
          return [name];
        }
        default: {
          return [] as string[];
        }
      }
    }, group);
    return _tuple({ ...ctx, env: env, scopeNames: _Array_concat(names, ctx.scopeNames) }, st1);
  })(preBindGroupFrom(group, ctx.env, st));
/**
 * The scope inside a group. Its names are in `scopeNames` because a `let … in`
 * inside a member must see their free variables.
 */
export const openGroup: _Curry<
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
    group: Stmt[],
    st: St,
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
  ]
> = _curry(3, openGroup$);
const dropGroupFrom: <A>(group: Stmt[], env: Map<string, A>) => Map<string, A> = _curry(
  2,
  <A>(group: Stmt[], env: Map<string, A>) =>
    ((_v) =>
      _v.length === 0
        ? env
        : _v.length >= 1
          ? (([s, ...rest]) =>
              ((_v) =>
                _v._tag === "SLet"
                  ? (({ name }) => dropGroupFrom(rest, _Map_delete(name, env)))(_v)
                  : dropGroupFrom(rest, env))(s))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(group),
);
const generalizeGroupFrom = (
  group: Stmt[],
  bodyTypes: Map<string, Ty>,
  preEnv: Map<string, Scheme>,
  env: Map<string, Scheme>,
  names: string[],
  st: St,
): Map<string, Scheme> =>
  ((_v) =>
    _v.length === 0
      ? env
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name, annot }) =>
                    _Option_match(
                      _Map_get(name, bodyTypes),
                      () =>
                        generalizeGroupFrom(
                          rest,
                          bodyTypes,
                          preEnv,
                          _Option_match(
                            _Map_get(name, preEnv),
                            () => env,
                            (sc) => _Map_set(name, sc, env),
                          ),
                          names,
                          st,
                        ),
                      (t) => {
                        const widen: boolean = _Option_match(
                          annot,
                          () => true,
                          () => false,
                        );
                        return generalizeGroupFrom(
                          rest,
                          bodyTypes,
                          preEnv,
                          _Map_set(name, generalizeOver(env, names, t, st, widen), env),
                          names,
                          st,
                        );
                      },
                    ))(_v)
                : generalizeGroupFrom(rest, bodyTypes, preEnv, env, names, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const noteGroupLets = (
  group: Stmt[],
  letOwner: Map<string, SpanAt>,
  st: St,
): [Map<string, SpanAt>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(letOwner, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet" && (({ name, value }) => !_Str_startsWith("$", name))(_v)
                ? (({ name, value }) =>
                    ((sp: SpanAt) =>
                      noteGroupLets(rest, _Map_set(name, sp, letOwner), noteLet(sp, st)))(
                      exprSpan(value),
                    ))(_v)
                : noteGroupLets(rest, letOwner, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const closeGroup$ = (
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
  inner: {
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
  bodyTypes: Map<string, Ty>,
  st: St,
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
] => {
  const env: Map<string, Scheme> = generalizeGroupFrom(
    group,
    bodyTypes,
    inner.env,
    dropGroupFrom(group, inner.env),
    ctx.scopeNames,
    st,
  );
  return (([letOwner, st1]: [Map<string, SpanAt>, St]) =>
    _tuple(withLets(ctx, env, letOwner), st1))(noteGroupLets(group, ctx.letOwner, st));
};
/**
 * The scope after a group: `ctx` with each member generalized. `inner` is the
 * scope inside the group, and `bodyTypes` has the type of each member that
 * typed.
 */
export const closeGroup: _Curry<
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
    inner: {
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
    bodyTypes: Map<string, Ty>,
    st: St,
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
  ]
> = _curry(5, closeGroup$);
