import type { Expr, LamParam, LoopParam, MatchArm, PatField, Pattern, Stmt, TypeExpr } from "./ast";
import type { SpanAt } from "../infer/types";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_head,
  _List_concat,
  _Map_delete,
  _Map_get,
  _Map_set,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _recur,
  _setAdd,
  _tuple,
  add,
  concat,
  filter,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "./ast";
import { children, labelOf, paramDefaults, withChildren } from "./walk";
/**
 * The type names that a module declares.
 */
export const declaredTypeNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SType": {
          const { name } = $match;
          return [name];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * Every name a parameter binds.
 */
export const paramBinds: (p: LamParam) => string[] = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return [name];
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return [name];
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return fields;
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return names;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The names a pattern binds. An or-pattern's alternatives bind the same names.
 */
const patBinds: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat([name], patBinds(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap(patBinds, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap((f: PatField) => patBinds(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap(patBinds, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patBinds, ps), _Option_mapOr([] as string[], patBinds, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patBinds, ps), _Option_mapOr([] as string[], patBinds, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([] as string[], patBinds, _Array_head(alts));
    }
    default: {
      return [] as string[];
    }
  }
};
/**
 * Every name that a binder in `e` binds.
 */
export const binders: (e: Expr) => string[] = (e: Expr) => {
  const own: string[] = ((_v) =>
    _v._tag === "ELambda"
      ? (({ params }) => _Array_flatMap(paramBinds, params))(_v)
      : _v._tag === "ELetIn"
        ? (({ name: n }) => [n])(_v)
        : _v._tag === "ELetBind"
          ? (({ param }) => paramBinds(param))(_v)
          : _v._tag === "EMatch"
            ? (({ arms }) => _Array_flatMap((a: MatchArm) => patBinds(a.pattern), arms))(_v)
            : _v._tag === "ELoop"
              ? (({ params }) => map((p: LoopParam) => p.name, params))(_v)
              : ([] as string[]))(e);
  return concat(own, _Array_flatMap(binders, children(e)));
};
/**
 * Every local binder in a program. A top-level `let` is not one.
 */
export const localBinderNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return binders(value);
        }
        case "SExpr": {
          const { value } = $match;
          return binders(value);
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * A lambda's positional parameters, and its trailing labeled group.
 */
export const splitParams: (params: LamParam[]) => [LamParam[], LamParam[]] = (params: LamParam[]) =>
  _tuple(
    filter((p: LamParam) => _Option_isNone(labelOf(p)), params),
    filter((p: LamParam) => _Option_isSome(labelOf(p)), params),
  );
/**
 * Adjacent local lambdas, which may call each other (ADR 0067), and the
 * expression after them. A lambda whose name is already in the group starts
 * the next group (ADR 0197): each name in a group means one lambda.
 */
export const localGroup: (e: Expr) => [
  {
    name: string;
    ns: SpanAt;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
    sp: SpanAt;
  }[],
  Expr,
] = (e: Expr) => {
  let cur: Expr = e;
  let acc: {
    name: string;
    ns: SpanAt;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
    sp: SpanAt;
  }[] = [] as {
    name: string;
    ns: SpanAt;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
    sp: SpanAt;
  }[];
  while (true) {
    const _step = ((_v) =>
      _v._tag === "ELetIn" && _v.value._tag === "ELambda"
        ? (({
            name,
            nameSpan: ns,
            annot,
            value: { params, body, span: lsp },
            body: rest,
            span: sp,
          }) =>
            _Option_isSome(
              _Array_find(
                (g: {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }) => g.name === name,
                acc,
              ),
            )
              ? _done(_tuple(acc, cur))
              : _recur(
                  rest,
                  concat(acc, [
                    {
                      name: name,
                      ns: ns,
                      annot: annot,
                      fn: { params: params, body: body, sp: lsp },
                      sp: sp,
                    },
                  ]),
                ))(
            _v as Extract<Expr, { _tag: "ELetIn" }> & {
              value: Extract<Extract<Expr, { _tag: "ELetIn" }>["value"], { _tag: "ELambda" }>;
            },
          )
        : _done(_tuple(acc, cur)))(cur);
    if (_step._tag === "recur") {
      [cur, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
/**
 * A group member's lambda.
 */
export const groupLambda: <A, B>(
  g: { fn: { params: LamParam[]; body: Expr; sp: SpanAt } & A } & B,
) => Expr = <A, B>(g: { fn: { params: LamParam[]; body: Expr; sp: SpanAt } & A } & B) =>
  Ast.ELambda(g.fn.params, g.fn.body, g.fn.sp);
/**
 * `set` with `names` added.
 */
export const bindAll: <A>(names: A[], set: Set<A>) => Set<A> = _curry(
  2,
  <A>(names: A[], set: Set<A>) =>
    reduce(
      _curry(2, (acc: Set<A>, n: A) => _Set_add(n, acc)),
      set,
      names,
    ),
);
const unbindAll$ = (names: string[], scope: Map<string, string>): Map<string, string> =>
  reduce(
    _curry(2, (acc: Map<string, string>, n: string) => _Map_delete(n, acc)),
    scope,
    names,
  );
/**
 * `scope` without `names`.
 */
export const unbindAll: _Curry<
  [names: string[], scope: Map<string, string>],
  Map<string, string>
> = _curry(2, unbindAll$);
/**
 * A `localGroup` with `values` in place of its lambdas, around `rest`.
 */
export const withGroup: <A>(
  group: ({ name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A)[],
  values: Expr[],
  rest: Expr,
) => Expr = _curry(
  3,
  <A>(
    group: ({ name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A)[],
    values: Expr[],
    rest: Expr,
  ) =>
    ((_v) =>
      _v[0].length >= 1 && _v[1].length >= 1
        ? (([[g, ...gs], [v, ...vs]]) =>
            Ast.ELetIn(g.name, g.ns, g.annot, v, withGroup(gs, vs, rest), g.sp))(_v)
        : rest)(_tuple(group, values)),
);
/**
 * Each of an expression's `children`, with the names that the expression binds
 * in it. A local lambda also sees its adjacent group, which spans more than
 * one expression: take a `let` of a lambda apart with `localGroup` first.
 */
export const scopedChildren: (e: Expr) => { expr: Expr; names: string[] }[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return (([positional, ,]: [LamParam[], LamParam[]]) => {
        const names: string[] = _Array_flatMap(paramBinds, positional);
        return concat(
          map((expr: Expr) => ({ expr: expr, names: names }), paramDefaults(params)),
          [{ expr: body, names: _Array_flatMap(paramBinds, params) }],
        );
      })(splitParams(params));
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return [
        { expr: value, names: [] as string[] },
        { expr: body, names: [name] },
      ];
    }
    case "ELetBind": {
      const { param, value, body } = $match;
      return [
        { expr: value, names: [] as string[] },
        { expr: body, names: paramBinds(param) },
      ];
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat(
        [{ expr: scrut, names: [] as string[] }],
        _Array_flatMap((arm: MatchArm) => {
          const names: string[] = patBinds(arm.pattern);
          return concat(
            _Option_mapOr(
              [] as { expr: Expr; names: string[] }[],
              (expr: Expr) => [{ expr: expr, names: names }],
              arm.guard,
            ),
            [{ expr: arm.body, names: names }],
          );
        }, arms),
      );
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat(
        map((p: LoopParam) => ({ expr: p.init, names: [] as string[] }), params),
        [{ expr: body, names: map((p: LoopParam) => p.name, params) }],
      );
    }
    default: {
      return map((expr: Expr) => ({ expr: expr, names: [] as string[] }), children(e));
    }
  }
};
const mapScoped$ = (e: Expr, f: (a: Expr, b: string[]) => Expr): Expr =>
  withChildren(
    e,
    map((c: { expr: Expr; names: string[] }) => f(c.expr, c.names), scopedChildren(e)),
  );
/**
 * `e` with `f` applied to each of its `children` and the names that `e` binds
 * in it.
 */
export const mapScoped: _Curry<[e: Expr, f: (a: Expr, b: string[]) => Expr], Expr> = _curry(
  2,
  mapScoped$,
);
const freeRefs$ = (e: Expr, bound: Set<string>): [string, SpanAt][] =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name, span: sp }) =>
          _Set_has(name, bound) ? ([] as [string, SpanAt][]) : [_tuple(name, sp)])(_v)
      : _v._tag === "ELetIn" && _v.value._tag === "ELambda"
        ? (([group, rest]: [
            {
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              sp: SpanAt;
            }[],
            Expr,
          ]) => {
            const inner: Set<string> = bindAll(
              map(
                (g: {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }) => g.name,
                group,
              ),
              bound,
            );
            return concat(
              _Array_flatMap(
                (g: {
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) => freeRefs$(groupLambda(g), inner),
                group,
              ),
              freeRefs$(rest, inner),
            );
          })(localGroup(e))
        : _v._tag === "EField" && _v.target._tag === "ERef"
          ? (({ target: { name: ns, span: nsp }, name, span: sp }) =>
              _Set_has(ns, bound)
                ? ([] as [string, SpanAt][])
                : [_tuple(ns, nsp), _tuple(`${ns}.${name}`, sp)])(
              _v as Extract<Expr, { _tag: "EField" }> & {
                target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
              },
            )
          : _Array_flatMap(
              (c: { expr: Expr; names: string[] }) => freeRefs$(c.expr, bindAll(c.names, bound)),
              scopedChildren(e),
            ))(e);
/**
 * Every reference to a name outside `bound`, with its span, in source order.
 * An operator's callee is the prelude's, never a local. `Ns.member` is also a
 * reference to the name `Ns.member`.
 */
export const freeRefs: _Curry<[e: Expr, bound: Set<string>], [string, SpanAt][]> = _curry(
  2,
  freeRefs$,
);
const uniqueLocals$ = (e: Expr, scope: Map<string, string>): Expr =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: n, span: sp }) =>
          _Option_mapOr(e, (u: string) => Ast.ERef(u, sp), _Map_get(n, scope)))(_v)
      : _v._tag === "ELetIn" && _v.value._tag === "ELambda"
        ? (([group, rest]: [
            {
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              sp: SpanAt;
            }[],
            Expr,
          ]) => {
            const inner: Map<string, string> = reduce(
              _curry(
                2,
                (
                  m: Map<string, string>,
                  g: {
                    name: string;
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                    sp: SpanAt;
                  },
                ) => _Map_set(g.name, uniqueName(g.name, g.ns), m),
              ),
              scope,
              group,
            );
            return withGroup(
              map(
                (g: {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }) => ({ ...g, name: uniqueName(g.name, g.ns) }),
                group,
              ),
              map(
                (g: {
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) => uniqueLocals$(groupLambda(g), inner),
                group,
              ),
              uniqueLocals$(rest, inner),
            );
          })(localGroup(e))
        : _v._tag === "ELetIn"
          ? (({ name, nameSpan: ns, annot, value, body, span: sp }) =>
              Ast.ELetIn(
                uniqueName(name, ns),
                ns,
                annot,
                uniqueLocals$(value, scope),
                uniqueLocals$(body, _Map_set(name, uniqueName(name, ns), scope)),
                sp,
              ))(_v)
          : mapScoped$(
              e,
              _curry(2, (x: Expr, names: string[]) => uniqueLocals$(x, unbindAll$(names, scope))),
            ))(e);
/**
 * `e` with each `let … in` binder and its references renamed to
 * `name$<binder start>`, which no other binder has. A parameter, pattern or
 * loop name hides an outer local. After this, a rewrite that moves a group
 * boundary (eta-expansion, hoisting) cannot change what a name means.
 */
export const uniqueLocals: _Curry<[e: Expr, scope: Map<string, string>], Expr> = _curry(
  2,
  uniqueLocals$,
);
const uniqueName = (name: string, ns: SpanAt): string => concat(concat(name, "$"), show(ns.start));
