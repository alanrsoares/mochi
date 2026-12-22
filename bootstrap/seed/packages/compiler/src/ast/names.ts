import type {
  Expr,
  Field,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  PatField,
  Pattern,
  Stmt,
  TypeExpr,
} from "./ast";
import type { SpanAt } from "../infer/types";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_head,
  _List_concat,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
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
  add,
  concat,
  eq,
  filter,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "./ast";
import { children, elemExprs, interpExprs, labelOf, paramDefaults } from "./walk";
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
export const patBinds: (p: Pattern) => string[] = (p: Pattern) => {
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
const freeRefs$ = (e: Expr, bound: Set<string>): [string, SpanAt][] => {
  let $e = e;
  let $bound = bound;
  while (true) {
    const e = $e,
      bound = $bound;
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name, span: sp } = $loopMatch;
        return _Set_has(name, bound) ? ([] as [string, SpanAt][]) : [_tuple(name, sp)];
      }
      if ($loopMatch._tag === "ENum") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "EUnit") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "EBool") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "EStr") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args, origin } = $loopMatch;
        return concat(
          eq(origin, Some("op") as Option<string>)
            ? ([] as [string, SpanAt][])
            : freeRefs$(fn, bound),
          _Array_flatMap((a: Expr) => freeRefs$(a, bound), args),
        );
      }
      if ($loopMatch._tag === "ELambda") {
        const { params, body } = $loopMatch;
        return (([positional, ,]: [LamParam[], LamParam[]]) =>
          concat(
            _Array_flatMap(
              (d: Expr) => freeRefs$(d, bindAll(_Array_flatMap(paramBinds, positional), bound)),
              paramDefaults(params),
            ),
            freeRefs$(body, bindAll(_Array_flatMap(paramBinds, params), bound)),
          ))(splitParams(params));
      }
      if ($loopMatch._tag === "ELetIn") {
        const { name, value, body } = $loopMatch;
        return ((_v) =>
          _v._tag === "ELambda"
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
            : concat(freeRefs$(value, bound), freeRefs$(body, _Set_add(name, bound))))(value);
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return concat(freeRefs$(left, bound), freeRefs$(right, bound));
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond: c, thenE: t, elseE: f } = $loopMatch;
        return concat(concat(freeRefs$(c, bound), freeRefs$(t, bound)), freeRefs$(f, bound));
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee: scrut, arms } = $loopMatch;
        return concat(
          freeRefs$(scrut, bound),
          _Array_flatMap((arm: MatchArm) => {
            const inner: Set<string> = bindAll(patBinds(arm.pattern), bound);
            return concat(
              _Option_mapOr([] as [string, SpanAt][], (g: Expr) => freeRefs$(g, inner), arm.guard),
              freeRefs$(arm.body, inner),
            );
          }, arms),
        );
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return concat(
          _Array_flatMap((f: Field) => freeRefs$(f.value, bound), fields),
          _Option_mapOr([] as [string, SpanAt][], (s: Expr) => freeRefs$(s, bound), spread),
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target, name, span: sp } = $loopMatch;
        {
          const $loopMatch = target;
          if ($loopMatch._tag === "ERef") {
            const { name: ns, span: nsp } = $loopMatch;
            return _Set_has(ns, bound)
              ? ([] as [string, SpanAt][])
              : [_tuple(ns, nsp), _tuple(`${ns}.${name}`, sp)];
          }
          const $recur0 = target;
          const $recur1 = bound;
          $e = $recur0;
          $bound = $recur1;
          continue;
        }
      }
      if ($loopMatch._tag === "EArr") {
        const { elements: elems } = $loopMatch;
        return _Array_flatMap((x: Expr) => freeRefs$(x, bound), elemExprs(elems));
      }
      if ($loopMatch._tag === "EList") {
        const { elements: elems } = $loopMatch;
        return _Array_flatMap((x: Expr) => freeRefs$(x, bound), elemExprs(elems));
      }
      if ($loopMatch._tag === "ESet") {
        const { elements: elems } = $loopMatch;
        return _Array_flatMap((x: Expr) => freeRefs$(x, bound), elemExprs(elems));
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return _Array_flatMap(
          (x: MapEntry) => concat(freeRefs$(x.key, bound), freeRefs$(x.value, bound)),
          entries,
        );
      }
      if ($loopMatch._tag === "ELoop") {
        const { params, body } = $loopMatch;
        return concat(
          _Array_flatMap((p: LoopParam) => freeRefs$(p.init, bound), params),
          freeRefs$(
            body,
            bindAll(
              map((p: LoopParam) => p.name, params),
              bound,
            ),
          ),
        );
      }
      if ($loopMatch._tag === "ELetBind") {
        const { param, value, body } = $loopMatch;
        return concat(freeRefs$(value, bound), freeRefs$(body, bindAll(paramBinds(param), bound)));
      }
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), args);
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements: es } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), es);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs: es } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), es);
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), interpExprs(parts));
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Every reference to a name outside `bound`, with its span, in source order.
 * An operator's callee is the prelude's, never a local. `Ns.member` is also a
 * reference to the name `Ns.member`.
 */
export const freeRefs: _Curry<[e: Expr, bound: Set<string>], [string, SpanAt][]> = _curry(
  2,
  freeRefs$,
);
