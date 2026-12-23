import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";

/**
 * A loop-tail switch that cannot be a statement: an expression whose arms
 * yield `_recur(…)` / `_done(…)` steps. `always`: no arm leaves the loop.
 */
export type LoopStep = { body: Expr; always: boolean };
/**
 * What the rewrites ask about a node. `ns`: the prelude helper of each
 * `Ns.member`. `prim`: does inference type a node as a string, number or bool?
 */
export type Own = { ns: Map<string, Map<string, string>>; prim: Option<(a: Expr) => boolean> };
/**
 * How a `recur` argument grows its parameter's own array.
 */
export type Grow = { _tag: "GrowPush"; _0: Expr[] } | { _tag: "GrowAll"; _0: Expr };
/**
 * How a loop holds its state.
 * - `identity`: the state is the enclosing arrow's own parameters.
 * - `snapshot`: a closure in the body names a parameter, so the state takes
 *   synthetic names and each iteration binds the parameters as `const`s: the
 *   closure keeps the value of its own iteration (docs/semantics.md).
 * - `outer`: an init names a parameter, which a `let` would read from the new
 *   binding, so the inits become the arguments of an arrow (ADR 0200).
 */
export type LoopState = { identity: boolean; snapshot: boolean; outer: boolean };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_range,
  _Array_take,
  _List_concat,
  _Map_get,
  _Map_has,
  _Map_set,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_orElse,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _curry,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  _tuple,
  concat,
  eq,
  filter,
  identity,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { paramBinds } from "../ast/names";
import { hasPipeHole, pipeAsCall } from "../ast/pipe";
import { children, labelOf, mapChildren, slotExpr } from "../ast/walk";
import { distinctHoles } from "./lam-params";
import { allOf, someOf } from "./pattern";
export const hasRecur: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERecur") {
        return true;
      }
      if ($loopMatch._tag === "ELoop") {
        return false;
      }
      if ($loopMatch._tag === "ELambda") {
        return false;
      }
      if ($loopMatch._tag === "ELetBind") {
        return false;
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return someOf((p: InterpPart) => {
          const $match = p;
          switch ($match._tag) {
            case "IPExpr": {
              const { expr: x } = $match;
              return hasRecur(x);
            }
            case "IPLit": {
              return false;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts);
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return hasRecur(fn) || someOf(hasRecur, args);
      }
      if ($loopMatch._tag === "ELetIn") {
        const { value, body } = $loopMatch;
        return hasRecur(value) || hasRecur(body);
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return hasRecur(left) || hasRecur(right);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return someOf(hasRecur, exprs);
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        return hasRecur(cond) || hasRecur(thenE) || hasRecur(elseE);
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee, arms } = $loopMatch;
        return (
          hasRecur(scrutinee) ||
          someOf(
            (a: MatchArm) =>
              _Option_match(
                a.guard,
                () => false,
                (g) => hasRecur(g),
              ) || hasRecur(a.body),
            arms,
          )
        );
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return (
          _Option_match(
            spread,
            () => false,
            (sp) => hasRecur(sp),
          ) || someOf((f: Field) => hasRecur(f.value), fields)
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        e = target;
        continue;
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return someOf(hasRecur, elements);
      }
      if ($loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(slotExpr(el)), elements);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(slotExpr(el)), elements);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(slotExpr(el)), elements);
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return someOf((en: MapEntry) => hasRecur(en.key) || hasRecur(en.value), entries);
      }
      return false;
    }
  }
};
export const loopNeedsStep: <A>(e: Expr, params: ({ name: string } & A)[]) => boolean = _curry(
  2,
  <A>(e: Expr, params: ({ name: string } & A)[]) => {
    let $e = e;
    let $params = params;
    while (true) {
      const e = $e,
        params = $params;
      {
        const $loopMatch = e;
        if ($loopMatch._tag === "ETernary") {
          const { thenE, elseE } = $loopMatch;
          return loopNeedsStep(thenE, params) || loopNeedsStep(elseE, params);
        }
        if ($loopMatch._tag === "ELetIn") {
          const { body } = $loopMatch;
          const $recur0 = body;
          const $recur1 = params;
          $e = $recur0;
          $params = $recur1;
          continue;
        }
        if ($loopMatch._tag === "EDo") {
          const { exprs } = $loopMatch;
          const $recur0 = lastDoExpr(exprs);
          const $recur1 = params;
          $e = $recur0;
          $params = $recur1;
          continue;
        }
        if ($loopMatch._tag === "EMatch") {
          const { arms } = $loopMatch;
          return (
            hasRecur(e) &&
            (!canStatementMatch(arms, params) ||
              someOf((a: MatchArm) => loopNeedsStep(a.body, params), arms))
          );
        }
        return false;
      }
    }
  },
);
const loopBindingSafe: <A, B>(name: A, params: ({ name: A } & B)[]) => boolean = _curry(
  2,
  <A, B>(name: A, params: ({ name: A } & B)[]) =>
    !someOf((p: { name: A } & B) => eq(p.name, name), params),
);
const loopPayloadSafe: <A>(pattern: Pattern, params: ({ name: string } & A)[]) => boolean = _curry(
  2,
  <A>(pattern: Pattern, params: ({ name: string } & A)[]) => {
    const $match = pattern;
    switch ($match._tag) {
      case "PBind": {
        const { name } = $match;
        return loopBindingSafe(name, params);
      }
      case "PWild": {
        return true;
      }
      case "PBool": {
        return true;
      }
      case "PLit": {
        return true;
      }
      case "PStr": {
        return true;
      }
      default: {
        return false;
      }
    }
  },
);
const loopPatternSafe: <A>(pattern: Pattern, params: ({ name: string } & A)[]) => boolean = _curry(
  2,
  <A>(pattern: Pattern, params: ({ name: string } & A)[]) => {
    const $match = pattern;
    switch ($match._tag) {
      case "PCtor": {
        const { args } = $match;
        return allOf((p: Pattern) => loopPayloadSafe(p, params), args);
      }
      case "PBind": {
        const { name } = $match;
        return loopBindingSafe(name, params);
      }
      case "PWild": {
        return true;
      }
      case "PBool": {
        return true;
      }
      case "PLit": {
        return true;
      }
      case "PStr": {
        return true;
      }
      case "PUnit": {
        return true;
      }
      default: {
        return false;
      }
    }
  },
);
const canStatementMatch: <A, B>(
  arms: ({ pattern: Pattern } & A)[],
  params: ({ name: string } & B)[],
) => boolean = _curry(
  2,
  <A, B>(arms: ({ pattern: Pattern } & A)[], params: ({ name: string } & B)[]) =>
    allOf((a: { pattern: Pattern } & A) => loopPatternSafe(a.pattern, params), arms),
);
const alwaysRecur: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERecur") {
        return true;
      }
      if ($loopMatch._tag === "ETernary") {
        const { thenE: a, elseE: b } = $loopMatch;
        return alwaysRecur(a) && alwaysRecur(b);
      }
      if ($loopMatch._tag === "ELetIn") {
        const { body } = $loopMatch;
        e = body;
        continue;
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        e = lastDoExpr(exprs);
        continue;
      }
      if ($loopMatch._tag === "EMatch") {
        const { arms } = $loopMatch;
        return length(arms) > 0 && allOf((a: MatchArm) => alwaysRecur(a.body), arms);
      }
      return false;
    }
  }
};
const lastDoExpr: (exprs: Expr[]) => Expr = (exprs: Expr[]) =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => last)(_v)
      : _v.length >= 1
        ? (([, ...rest]) => lastDoExpr(rest))(_v)
        : _v.length === 0
          ? Ast.EUnit({ start: 0, end: 0 })
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
const mapTails = (f: (a: Expr) => Expr, e: Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ETernary": {
      const { cond, thenE, elseE, span: sp } = $match;
      return Ast.ETernary(cond, mapTails(f, thenE), mapTails(f, elseE), sp);
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, nameSpan, annot, value, mapTails(f, body), sp);
    }
    case "EDo": {
      const { exprs, span: sp } = $match;
      return Ast.EDo(
        concat(_Array_take(length(exprs) - 1, exprs), [mapTails(f, lastDoExpr(exprs))]),
        sp,
      );
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return Ast.EMatch(
        scrutinee,
        map((a: MatchArm) => ({ ...a, body: mapTails(f, a.body) }), arms),
        sp,
      );
    }
    default: {
      return f(e);
    }
  }
};
const wrapStepTails = (e: Expr, sp: SpanAt): Expr =>
  mapTails((x: Expr) => {
    const $match = x;
    switch ($match._tag) {
      case "ERecur": {
        return x;
      }
      default: {
        return Ast.ECall(Ast.ERef("_done", sp), [x], None as Option<string>, sp);
      }
    }
  }, e);

/**
 * The step form of the switch `e`, or `None` when its arms are statements.
 */
export const loopStep: <A, B>(
  e: Expr,
  arms: ({ pattern: Pattern } & A)[],
  sp: SpanAt,
  params: ({ name: string } & B)[],
) => Option<LoopStep> = _curry(
  4,
  <A, B>(
    e: Expr,
    arms: ({ pattern: Pattern } & A)[],
    sp: SpanAt,
    params: ({ name: string } & B)[],
  ) =>
    canStatementMatch(arms, params)
      ? (None as Option<LoopStep>)
      : (Some({ body: wrapStepTails(e, sp), always: alwaysRecur(e) }) as Option<LoopStep>),
);
const capturesAny = (names: string[], inLam: boolean, e: Expr): boolean => {
  let $names = names;
  let $inLam = inLam;
  let $e = e;
  while (true) {
    const names = $names,
      inLam = $inLam,
      e = $e;
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name: n } = $loopMatch;
        return inLam && _Array_contains(n, names);
      }
      if ($loopMatch._tag === "ELambda") {
        const { params: ps, body } = $loopMatch;
        return (
          capturesAny(names, true, body) || someOf((p: LamParam) => defaultCaptures(names, p), ps)
        );
      }
      if ($loopMatch._tag === "ELetBind") {
        const { value, body } = $loopMatch;
        return capturesAny(names, inLam, value) || capturesAny(names, true, body);
      }
      if ($loopMatch._tag === "ELoop") {
        const { params: ps, body } = $loopMatch;
        return (
          someOf((p: LoopParam) => capturesAny(names, inLam, p.init), ps) ||
          capturesAny(names, inLam, body)
        );
      }
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), args);
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return someOf((p: InterpPart) => {
          const $match = p;
          switch ($match._tag) {
            case "IPExpr": {
              const { expr: x } = $match;
              return capturesAny(names, inLam, x);
            }
            case "IPLit": {
              return false;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts);
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return (
          capturesAny(names, inLam, fn) || someOf((x: Expr) => capturesAny(names, inLam, x), args)
        );
      }
      if ($loopMatch._tag === "ELetIn") {
        const { value, body } = $loopMatch;
        return capturesAny(names, inLam, value) || capturesAny(names, inLam, body);
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return capturesAny(names, inLam, left) || capturesAny(names, inLam, right);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), exprs);
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        return (
          capturesAny(names, inLam, cond) ||
          capturesAny(names, inLam, thenE) ||
          capturesAny(names, inLam, elseE)
        );
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee, arms } = $loopMatch;
        return (
          capturesAny(names, inLam, scrutinee) ||
          someOf(
            (a: MatchArm) =>
              _Option_match(
                a.guard,
                () => false,
                (g) => capturesAny(names, inLam, g),
              ) || capturesAny(names, inLam, a.body),
            arms,
          )
        );
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return (
          _Option_match(
            spread,
            () => false,
            (sp) => capturesAny(names, inLam, sp),
          ) || someOf((f: Field) => capturesAny(names, inLam, f.value), fields)
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        const $recur0 = names;
        const $recur1 = inLam;
        const $recur2 = target;
        $names = $recur0;
        $inLam = $recur1;
        $e = $recur2;
        continue;
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), elements);
      }
      if ($loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, slotExpr(el)), elements);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, true, slotExpr(el)), elements);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, slotExpr(el)), elements);
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return someOf(
          (en: MapEntry) =>
            capturesAny(names, inLam, en.key) || capturesAny(names, inLam, en.value),
          entries,
        );
      }
      return false;
    }
  }
};
const defaultCaptures = (names: string[], p: LamParam): boolean =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => defaultCaptures(names, inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
        ? (({ defaultValue: { value: d } }) => capturesAny(names, true, d))(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "Some" }
              >;
            },
          )
        : false)(p);
const plainParam: (p: LamParam) => Option<[string, SpanAt]> = (p: LamParam) =>
  ((_v) =>
    _v._tag === "LPSpanned" && _v.param._tag === "LPName" && _v.nameSpans.length === 1
      ? (({ param: { name }, nameSpans: [nsp] }) =>
          Some(_tuple(name, nsp)) as Option<[string, SpanAt]>)(
          _v as Extract<LamParam, { _tag: "LPSpanned" }> & {
            param: Extract<Extract<LamParam, { _tag: "LPSpanned" }>["param"], { _tag: "LPName" }>;
          },
        )
      : (None as Option<[string, SpanAt]>))(p);
const plainParams: (ps: LamParam[]) => Option<[string, SpanAt][]> = (ps: LamParam[]) => {
  const named: [string, SpanAt][] = _Array_flatMap(
    (p: LamParam) =>
      _Option_mapOr([] as [string, SpanAt][], (n: [string, SpanAt]) => [n], plainParam(p)),
    ps,
  );
  return length(named) === length(ps)
    ? (Some(named) as Option<[string, SpanAt][]>)
    : (None as Option<[string, SpanAt][]>);
};
const toRecur = (f: string, ps: string[], e: Expr): [Expr, boolean] =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.origin._tag === "None" &&
    (({ fn: { name: g }, args, span: sp }) => g === f && length(args) === length(ps))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
      },
    )
      ? (({ fn: { name: g }, args, span: sp }) => _tuple(Ast.ERecur(args, sp), true))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
          },
        )
      : _v._tag === "ETernary"
        ? (({ cond: c, thenE: t, elseE: x, span: sp }) =>
            (([t2, a]: [Expr, boolean]) =>
              (([x2, b]: [Expr, boolean]) => _tuple(Ast.ETernary(c, t2, x2, sp), a || b))(
                toRecur(f, ps, x),
              ))(toRecur(f, ps, t)))(_v)
        : _v._tag === "ELetIn"
          ? (({ name, nameSpan: ns, annot, value, body, span: sp }) =>
              name === f || _Array_contains(name, ps)
                ? _tuple(e, false)
                : (([b2, a]: [Expr, boolean]) =>
                    _tuple(Ast.ELetIn(name, ns, annot, value, b2, sp), a))(toRecur(f, ps, body)))(
              _v,
            )
          : _v._tag === "EDo"
            ? (({ exprs: es, span: sp }) =>
                ((last: number) => {
                  const $match = _Array_get(last, es);
                  switch ($match._tag) {
                    case "Some": {
                      const { value: x } = $match;
                      return (([x2, a]: [Expr, boolean]) =>
                        _tuple(Ast.EDo(concat(_Array_take(last, es), [x2]), sp), a))(
                        toRecur(f, ps, x),
                      );
                    }
                    case "None": {
                      return _tuple(e, false);
                    }
                    default: {
                      throw new Error("non-exhaustive match");
                    }
                  }
                })(length(es) - 1))(_v)
            : _v._tag === "EMatch"
              ? (({ scrutinee: scrut, arms, span: sp }) =>
                  ((done: [MatchArm, boolean][]) =>
                    _tuple(
                      Ast.EMatch(
                        scrut,
                        map(
                          (d: [MatchArm, boolean]) => (([arm, ,]: [MatchArm, boolean]) => arm)(d),
                          done,
                        ),
                        sp,
                      ),
                      someOf(
                        (d: [MatchArm, boolean]) => (([, a]: [MatchArm, boolean]) => a)(d),
                        done,
                      ),
                    ))(
                    map(
                      (arm: MatchArm) =>
                        someOf(
                          (nm: string) => nm === f || _Array_contains(nm, ps),
                          boundIn(arm.pattern),
                        )
                          ? _tuple(arm, false)
                          : (([b2, a]: [Expr, boolean]) => _tuple({ ...arm, body: b2 }, a))(
                              toRecur(f, ps, arm.body),
                            ),
                      arms,
                    ),
                  ))(_v)
              : _tuple(e, false))(e);
const boundIn: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat([name], boundIn(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap(boundIn, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap((f: PatField) => boundIn(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap(boundIn, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(boundIn, ps), _Option_mapOr([] as string[], boundIn, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(boundIn, ps), _Option_mapOr([] as string[], boundIn, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([] as string[], boundIn, _Array_head(alts));
    }
    default: {
      return [] as string[];
    }
  }
};
const givesArray = (f: string, n: number, k: number, e: Expr): boolean =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: g }) => g !== f)(_v)
      : _v._tag === "ECall" &&
          _v.fn._tag === "ERef" &&
          (({ fn: { name: g }, args }) => g === f && length(args) === n)(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            },
          )
        ? (({ fn: { name: g }, args }) =>
            _Option_exists(isArrayLit, _Array_get(k, args)) &&
            allOf((x: Expr) => givesArray(f, n, k, x), args))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            },
          )
        : ((other) => allOf((x: Expr) => givesArray(f, n, k, x), children(other)))(_v))(
    flatPipe(e),
  );
const tailLoop = (
  own: Own,
  f: string,
  given: (a: number, b: number) => boolean,
  lam: Expr,
): Expr => {
  const $match = lam;
  switch ($match._tag) {
    case "ELambda": {
      const { params: ps0, body, span: sp } = $match;
      const ps: LamParam[] = distinctHoles(ps0);
      return ((_v) =>
        _v._tag === "Some" &&
        (({ value: named }) =>
          !someOf((nn: [string, SpanAt]) => (([nm, ,]: [string, SpanAt]) => nm === f)(nn), named))(
          _v,
        )
          ? (({ value: named }) =>
              (([b2, found]: [Expr, boolean]) => {
                const params: LoopParam[] = map(
                  (nn: [string, SpanAt]) =>
                    (([nm, nsp]: [string, SpanAt]) => ({
                      name: nm,
                      nameSpan: nsp,
                      init: Ast.ERef(nm, nsp),
                    }))(nn),
                  named,
                );
                const scanned: Expr = scanTail(own, params, true, b2);
                return found && !loopNeedsStep(scanned, params)
                  ? ((n: number) =>
                      ((owns: (a: number, b: Expr) => boolean) =>
                        Ast.ELambda(
                          ps,
                          Ast.ELoop(params, ownLoop(own, params, owns, scanned), sp),
                          sp,
                        ))(
                        _curry(
                          2,
                          (k: number, grown: Expr) =>
                            growsAt(grown, k) && givesArray(f, n, k, grown) && given(n, k),
                        ),
                      ))(length(params))
                  : lam;
              })(
                toRecur(
                  f,
                  map((nn: [string, SpanAt]) => (([nm, ,]: [string, SpanAt]) => nm)(nn), named),
                  body,
                ),
              ))(_v)
          : lam)(plainParams(ps));
    }
    default: {
      return lam;
    }
  }
};

export const GrowPush = (_0: Expr[]): Grow => ({ _tag: "GrowPush", _0 });
export const GrowAll = (_0: Expr): Grow => ({ _tag: "GrowAll", _0 });
const pushMark: string = "@push";
const pushAllMark: string = "@pushAll";
/**
 * The `Grow` that `ownLoop` put at a `recur` argument.
 */
export const growOf: (arg: Expr) => Option<Grow> = (arg: Expr) =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.fn.name === "@push"
      ? (({ args: xs }) => Some(GrowPush(xs)) as Option<Grow>)(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "ECall" &&
          _v.fn._tag === "ERef" &&
          _v.fn.name === "@pushAll" &&
          _v.args.length === 1
        ? (({ args: [xs] }) => Some(GrowAll(xs)) as Option<Grow>)(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            },
          )
        : (None as Option<Grow>))(arg);
const collReads: Map<string, number> = new Map([
  ["length", 1],
  ["_Array_head", 1],
  ["_Array_get", 2],
  ["_Array_contains", 2],
  ["_Map_has", 2],
  ["_Map_get", 2],
  ["_Map_getOr", 3],
  ["_Map_size", 1],
  ["_Set_has", 2],
  ["_Set_size", 1],
]);
const heldPath = (held: Map<string, string[]>, e: Expr): Option<string[]> =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: n }) => _Map_get(n, held))(_v)
      : _v._tag === "EField" && _v.optional === false
        ? (({ target, name: f }) =>
            ((_v) =>
              _v._tag === "Some" &&
              _v.value.length >= 1 &&
              (({ value: [g, ...rest] }) => f === g)(
                _v as Extract<Option<string[]>, { _tag: "Some" }>,
              )
                ? (({ value: [g, ...rest] }) => Some(rest) as Option<string[]>)(
                    _v as Extract<Option<string[]>, { _tag: "Some" }>,
                  )
                : (None as Option<string[]>))(heldPath(held, target)))(_v)
        : (None as Option<string[]>))(e);
const isHeld = (held: Map<string, string[]>, e: Expr): boolean =>
  ((_v) => (_v._tag === "Some" && _v.value.length === 0 ? true : false))(heldPath(held, e));
const flatPipe: (e: Expr) => Expr = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return ((_v) =>
        _v._tag === "ECall" && (({ fn, args, origin }) => !fast && !hasPipeHole(right))(_v)
          ? (({ fn, args, origin }) => Ast.ECall(fn, _Array_append(left, args), origin, sp))(_v)
          : pipeAsCall(left, right, fast, sp))(right);
    }
    default: {
      return e;
    }
  }
};
const helperOf = (own: Own, fn: Expr): string =>
  ((_v) =>
    _v._tag === "EField" && _v.target._tag === "ERef"
      ? (({ target: { name: target }, name: member }) =>
          _Option_unwrapOr("", _Option_flatMap(_Map_get(member), _Map_get(target, own.ns))))(
          _v as Extract<Expr, { _tag: "EField" }> & {
            target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
          },
        )
      : "")(fn);
const mentions = (held: Map<string, string[]>, e: Expr): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n } = $match;
      return _Map_has(n, held);
    }
    case "EField": {
      const { target, name: f } = $match;
      return ((_v) =>
        _v._tag === "Some" && _v.value.length >= 1
          ? (({ value: [g] }) => f === g)(_v as Extract<Option<string[]>, { _tag: "Some" }>)
          : _v._tag === "Some" && _v.value.length === 0
            ? true
            : _v._tag === "None"
              ? mentions(held, target)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(heldPath(held, target));
    }
    default: {
      return someOf((x: Expr) => mentions(held, x), children(e));
    }
  }
};
const onlyReads = (own: Own, held: Map<string, string[]>, e: Expr): boolean =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: m }) => !_Map_has(m, held))(_v)
      : _v._tag === "EField" && (({ target }) => _Option_isSome(heldPath(held, target)))(_v)
        ? (({ target }) => !mentions(held, e))(_v)
        : _v._tag === "ELambda"
          ? !mentions(held, e)
          : _v._tag === "ELetBind"
            ? !mentions(held, e)
            : _v._tag === "EList"
              ? !mentions(held, e)
              : _v._tag === "ELoop"
                ? !mentions(held, e)
                : _v._tag === "ECall" &&
                    _v.fn._tag === "ERef" &&
                    _v.args.length === 2 &&
                    (({ fn: { name: m }, args: [i] }) =>
                      _Array_contains(m, [hasMark, atMark, scanMark]))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                      },
                    )
                  ? (({ fn: { name: m }, args: [i] }) => !isHeld(held, i))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                      },
                    )
                  : _v._tag === "ECall" &&
                      (({ fn, args }) =>
                        eq(
                          _Map_get(helperOf(own, fn), collReads),
                          Some(length(args)) as Option<number>,
                        ))(_v)
                    ? (({ fn, args }) =>
                        ((last: number) =>
                          allOf((x: Expr) => onlyReads(own, held, x), _Array_take(last, args)) &&
                          allOf(
                            (x: Expr) => isHeld(held, x) || onlyReads(own, held, x),
                            _Array_drop(last, args),
                          ))(length(args) - 1))(_v)
                    : ((other) => allOf((x: Expr) => onlyReads(own, held, x), children(other)))(
                        _v,
                      ))(flatPipe(e));
const growBy = (xs: Expr, sp: SpanAt): Expr =>
  ((_v) =>
    _v._tag === "EArr" && (({ elements: els }) => allOf(isPlainSlot, els))(_v)
      ? (({ elements: els }) =>
          Ast.ECall(Ast.ERef(pushMark, sp), map(slotExpr, els), None as Option<string>, sp))(_v)
      : Ast.ECall(Ast.ERef(pushAllMark, sp), [xs], None as Option<string>, sp))(xs);
const isPlainSlot: (el: SeqElem) => boolean = (el: SeqElem) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      return true;
    }
    case "SESpread": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isEmptyColl = (own: Own, e: Expr): boolean =>
  ((_v) =>
    _v._tag === "EField" && _v.target._tag === "ERef" && _v.name === "empty"
      ? (({ target: { name: target } }) => target === "Map" || target === "Set")(
          _v as Extract<Expr, { _tag: "EField" }> & {
            target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "EMap" && _v.entries.length === 0
        ? true
        : _v._tag === "ESet" && _v.elements.length === 0
          ? true
          : _v._tag === "ECall" &&
              _v.args.length === 1 &&
              _v.args[0]._tag === "EArr" &&
              _v.args[0].elements.length === 0
            ? (({ fn }) => helperOf(own, fn) === "_Set_fromArray")(
                _v as Extract<Expr, { _tag: "ECall" }> & {
                  args: [
                    Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "EArr" }>,
                  ];
                },
              )
            : false)(e);
const nativeWrite = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> => {
  const write: Option<[Expr, string, Expr, Expr[], SpanAt]> = ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 3 &&
    (({ fn, args: [k, v, m], span: sp }) => isHeld(held, m) && helperOf(own, fn) === "_Map_set")(
      _v as Extract<Expr, { _tag: "ECall" }>,
    )
      ? (({ fn, args: [k, v, m], span: sp }) =>
          Some(_tuple(m, "set", k, [k, v], sp)) as Option<[Expr, string, Expr, Expr[], SpanAt]>)(
          _v as Extract<Expr, { _tag: "ECall" }>,
        )
      : _v._tag === "ECall" &&
          _v.args.length === 2 &&
          (({ fn, args: [k, s], span: sp }) => isHeld(held, s) && helperOf(own, fn) === "_Set_add")(
            _v as Extract<Expr, { _tag: "ECall" }>,
          )
        ? (({ fn, args: [k, s], span: sp }) =>
            Some(_tuple(s, "add", k, [k], sp)) as Option<[Expr, string, Expr, Expr[], SpanAt]>)(
            _v as Extract<Expr, { _tag: "ECall" }>,
          )
        : (None as Option<[Expr, string, Expr, Expr[], SpanAt]>))(flatPipe(e));
  return _Option_flatMap(
    (w: [Expr, string, Expr, Expr[], SpanAt]) =>
      (([coll, method, k, args, sp]: [Expr, string, Expr, Expr[], SpanAt]) =>
        _Option_exists((f: (a: Expr) => boolean) => f(k), own.prim) &&
        allOf((x: Expr) => onlyReads(own, held, x), args)
          ? (Some(
              Ast.ECall(Ast.EField(coll, method, false, sp), args, None as Option<string>, sp),
            ) as Option<Expr>)
          : (None as Option<Expr>))(w),
    write,
  );
};
const appendOf = (own: Own, e: Expr): Option<[Expr, Expr, SpanAt]> =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 2 &&
    (({ fn, args: [x, xs], span: sp }) => helperOf(own, fn) === "_Array_append")(
      _v as Extract<Expr, { _tag: "ECall" }>,
    )
      ? (({ fn, args: [x, xs], span: sp }) =>
          Some(_tuple(xs, Ast.EArr([Ast.SEExpr(x)], sp), sp)) as Option<[Expr, Expr, SpanAt]>)(
          _v as Extract<Expr, { _tag: "ECall" }>,
        )
      : _v._tag === "ECall" &&
          _v.fn._tag === "ERef" &&
          _v.fn.name === "concat" &&
          _v.args.length === 2 &&
          _v.origin._tag === "Some" &&
          _v.origin.value === "op"
        ? (({ args: [xs, ys], span: sp }) =>
            Some(_tuple(xs, ys, sp)) as Option<[Expr, Expr, SpanAt]>)(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
            },
          )
        : _v._tag === "EArr" && _v.elements.length >= 1 && _v.elements[0]._tag === "SESpread"
          ? (({ elements: [{ expr: xs }, ...rest], span: sp }) =>
              Some(_tuple(xs, Ast.EArr(rest, sp), sp)) as Option<[Expr, Expr, SpanAt]>)(
              _v as Extract<Expr, { _tag: "EArr" }> & {
                elements: [
                  Extract<
                    Extract<Expr, { _tag: "EArr" }>["elements"][number],
                    { _tag: "SESpread" }
                  >,
                  ...Extract<Expr, { _tag: "EArr" }>["elements"],
                ];
              },
            )
          : (None as Option<[Expr, Expr, SpanAt]>))(flatPipe(e));
const ownedArg = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> =>
  ((_v) =>
    _v._tag === "Some" &&
    (({ value: [xs, ys, sp] }) => isHeld(held, xs) && onlyReads(own, held, ys))(
      _v as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>,
    )
      ? (({ value: [xs, ys, sp] }) => Some(growBy(ys, sp)) as Option<Expr>)(
          _v as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>,
        )
      : nextValue(own, [] as string[], held, e))(appendOf(own, e));
const ownedAt = (
  own: Own,
  held: Map<string, string[]>,
  k: number,
  xs: Expr[],
  next: (a: Expr) => Option<Expr>,
): Option<Expr[]> => {
  const before: Expr[] = _Array_take(k, xs);
  const after: Expr[] = _Array_drop(k + 1, xs);
  return !allOf((x: Expr) => onlyReads(own, held, x), concat(before, after))
    ? (None as Option<Expr[]>)
    : _Option_flatMap(
        (x: Expr) =>
          isHeld(held, x) || isArrayLit(x) || !someOf((y: Expr) => mentions(held, y), after)
            ? (Some(concat(concat(before, [x]), after)) as Option<Expr[]>)
            : (None as Option<Expr[]>),
        _Option_flatMap((x: Expr) => next(x), _Array_get(k, xs)),
      );
};
const holdBy = (
  held: Map<string, string[]>,
  p: LamParam,
  path: string[],
): Option<Map<string, string[]>> => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        const $recur0 = held;
        const $recur1 = inner;
        const $recur2 = path;
        held = $recur0;
        p = $recur1;
        path = $recur2;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name: n } = $loopMatch;
        return Some(_Map_set(n, path, held)) as Option<Map<string, string[]>>;
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return ((_v) =>
          _v.length >= 1
            ? (([f, ...rest]) =>
                Some(_Array_contains(f, fields) ? _Map_set(f, rest, held) : held) as Option<
                  Map<string, string[]>
                >)(_v)
            : _v.length === 0
              ? (None as Option<Map<string, string[]>>)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(path);
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return ((_v) =>
          _v.length >= 1
            ? (([i, ...rest]) =>
                Some(
                  reduce(
                    _curry(2, (h: Map<string, string[]>, n: string) => _Map_set(n, rest, h)),
                    held,
                    _Array_flatMap(
                      (k: number) =>
                        _Option_mapOr([] as string[], (n: string) => [n], _Array_get(k, names)),
                      filter((k: number) => show(k) === i, _Array_range(0, length(names))),
                    ),
                  ),
                ) as Option<Map<string, string[]>>)(_v)
            : _v.length === 0
              ? (None as Option<Map<string, string[]>>)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(path);
      }
      if ($loopMatch._tag === "LPLabeled") {
        return None as Option<Map<string, string[]>>;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const holdLet = (
  own: Own,
  held: Map<string, string[]>,
  p: LamParam,
  value: Expr,
): Option<Map<string, string[]>> =>
  _Option_isSome(labelOf(p)) || someOf((n: string) => _Map_has(n, held), paramBinds(p))
    ? (None as Option<Map<string, string[]>>)
    : _Option_match(
        heldPath(held, value),
        () =>
          onlyReads(own, held, value)
            ? (Some(held) as Option<Map<string, string[]>>)
            : (None as Option<Map<string, string[]>>),
        (path) => holdBy(held, p, path),
      );
const ownedTails = (
  own: Own,
  held: Map<string, string[]>,
  next: (a: Map<string, string[]>, b: Expr) => Option<Expr>,
  e: Expr,
): Option<Expr> => {
  const $match = next(held, e);
  switch ($match._tag) {
    case "Some": {
      const { value: done } = $match;
      return Some(done) as Option<Expr>;
    }
    case "None": {
      return ((_v) =>
        _v._tag === "ETernary" &&
        (({ cond: c, thenE: t, elseE: x, span: sp }) => onlyReads(own, held, c))(_v)
          ? (({ cond: c, thenE: t, elseE: x, span: sp }) =>
              ((_v) =>
                _v[0]._tag === "Some" && _v[1]._tag === "Some"
                  ? (([{ value: t2 }, { value: x2 }]) =>
                      Some(Ast.ETernary(c, t2, x2, sp)) as Option<Expr>)(
                      _v as [
                        Extract<[Option<Expr>, Option<Expr>][0], { _tag: "Some" }>,
                        Extract<[Option<Expr>, Option<Expr>][1], { _tag: "Some" }>,
                      ],
                    )
                  : (None as Option<Expr>))(
                _tuple(ownedTails(own, held, next, t), ownedTails(own, held, next, x)),
              ))(_v)
          : _v._tag === "ELetIn"
            ? (({ name, nameSpan: nsp, annot, value, body, span: sp }) =>
                _Option_map(
                  (b: Expr) => Ast.ELetIn(name, nsp, annot, value, b, sp),
                  _Option_flatMap(
                    (h: Map<string, string[]>) => ownedTails(own, h, next, body),
                    holdLet(own, held, Ast.LPName(name, None as Option<TypeExpr>), value),
                  ),
                ))(_v)
            : _v._tag === "ECall" &&
                _v.fn._tag === "ELambda" &&
                _v.fn.params.length === 1 &&
                _v.args.length === 1
              ? (({
                  fn: {
                    params: [p],
                    body,
                    span: lsp,
                  },
                  args: [value],
                  origin,
                  span: sp,
                }) =>
                  _Option_map(
                    (b: Expr) => Ast.ECall(Ast.ELambda([p], b, lsp), [value], origin, sp),
                    _Option_flatMap(
                      (h: Map<string, string[]>) => ownedTails(own, h, next, body),
                      holdLet(own, held, p, value),
                    ),
                  ))(
                  _v as Extract<Expr, { _tag: "ECall" }> & {
                    fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "EDo"
                ? (({ exprs: es, span: sp }) =>
                    ((steps: Expr[]) =>
                      allOf((x: Expr) => onlyReads(own, held, x), steps)
                        ? _Option_map(
                            (x: Expr) => Ast.EDo(concat(steps, [x]), sp),
                            ownedTails(own, held, next, lastDoExpr(es)),
                          )
                        : (None as Option<Expr>))(_Array_take(length(es) - 1, es)))(_v)
                : _v._tag === "EMatch" &&
                    (({ scrutinee: scrut, arms, span: sp }) => onlyReads(own, held, scrut))(_v)
                  ? (({ scrutinee: scrut, arms, span: sp }) =>
                      _Option_map(
                        (done: MatchArm[]) => Ast.EMatch(scrut, done, sp),
                        mapAll(
                          (arm: MatchArm) =>
                            someOf((n: string) => _Map_has(n, held), boundIn(arm.pattern)) ||
                            _Option_exists((g: Expr) => !onlyReads(own, held, g), arm.guard)
                              ? (None as Option<MatchArm>)
                              : _Option_map(
                                  (b: Expr) => ({ ...arm, body: b }),
                                  ownedTails(own, held, next, arm.body),
                                ),
                          arms,
                        ),
                      ))(_v)
                  : (None as Option<Expr>))(e);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const ownedTail = (own: Own, k: number, n: string, e: Expr): Option<Expr> =>
  ownedTails(
    own,
    _Map_set(n, [] as string[], new Map<string, string[]>()),
    _curry(2, (held: Map<string, string[]>, x: Expr) =>
      !hasRecur(x)
        ? (Some(x) as Option<Expr>)
        : ((_v) =>
            _v._tag === "ERecur"
              ? (({ args, span: sp }) =>
                  _Option_map(
                    (as2: Expr[]) => Ast.ERecur(as2, sp),
                    ownedAt(own, held, k, args, (a: Expr) => ownedArg(own, held, a)),
                  ))(_v)
              : (None as Option<Expr>))(x),
    ),
    e,
  );
const isArrayLit: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EArr": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const ownLoop: <A>(
  own: Own,
  params: ({ name: string } & A)[],
  owns: (a: number, b: Expr) => boolean,
  body: Expr,
) => Expr = _curry(
  4,
  <A>(
    own: Own,
    params: ({ name: string } & A)[],
    owns: (a: number, b: Expr) => boolean,
    body: Expr,
  ) =>
    loopNeedsStep(body, params)
      ? body
      : reduce(
          _curry(2, (b: Expr, k: number) => {
            const $match = _Array_get(k, params);
            switch ($match._tag) {
              case "Some": {
                const { value: p } = $match;
                return _Option_unwrapOr(
                  b,
                  _Option_flatMap(
                    (grown: Expr) =>
                      owns(k, grown) ? (Some(grown) as Option<Expr>) : (None as Option<Expr>),
                    ownedTail(own, k, p.name, b),
                  ),
                );
              }
              case "None": {
                return b;
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }),
          body,
          _Array_range(0, length(params)),
        ),
);
const loopsIn = (own: Own, e: Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      return letLoops(own, [] as Expr[], e);
    }
    default: {
      return ownedIn(
        own,
        mapChildren(e, (x: Expr) => loopsIn(own, x)),
      );
    }
  }
};
const letLoops = (own: Own, before: Expr[], e: Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan: nsp, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(
        name,
        nsp,
        annot,
        tailLoop(
          own,
          name,
          _curry(2, (n: number, k: number) =>
            allOf((x: Expr) => givesArray(name, n, k, x), concat(before, [body])),
          ),
          loopsIn(own, value),
        ),
        letLoops(
          own,
          ((_v) => (_v._tag === "ELambda" ? concat(before, [value]) : ([] as Expr[])))(value),
          body,
        ),
        sp,
      );
    }
    default: {
      return loopsIn(own, e);
    }
  }
};
const ownedIn = (own: Own, e: Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(
        params,
        ownLoop(
          own,
          params,
          _curry(2, (k: number, _: Expr) =>
            _Option_exists((p: LoopParam) => isArrayLit(p.init), _Array_get(k, params)),
          ),
          scanTail(own, params, true, body),
        ),
        sp,
      );
    }
    default: {
      const other = $match;
      return ownFold(own, other);
    }
  }
};
const isRef: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const rawRead = (own: Own, e: Expr): Option<[Expr, Pattern]> =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 2 &&
    (({ fn, args: [i, s], span: sp }) => isRef(i) && isRef(s))(
      _v as Extract<Expr, { _tag: "ECall" }>,
    )
      ? (({ fn, args: [i, s], span: sp }) =>
          ((_v) =>
            _v === "_Str_codeAt"
              ? (Some(
                  _tuple(
                    Ast.ECall(Ast.ERef("@codeAt", sp), [i, s], None as Option<string>, sp),
                    Ast.PLit(-1, "-1", sp),
                  ),
                ) as Option<[Expr, Pattern]>)
              : _v === "_Str_get"
                ? (Some(
                    _tuple(
                      Ast.ECall(Ast.ERef("@charAt", sp), [i, s], None as Option<string>, sp),
                      Ast.PStr("", sp),
                    ),
                  ) as Option<[Expr, Pattern]>)
                : (None as Option<[Expr, Pattern]>))(helperOf(own, fn)))(
          _v as Extract<Expr, { _tag: "ECall" }>,
        )
      : (None as Option<[Expr, Pattern]>))(flatPipe(e));
const isCharLit: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PLit": {
      const { value: n } = $match;
      return n >= 0;
    }
    case "PStr": {
      const { value: s } = $match;
      return s !== "";
    }
    default: {
      return false;
    }
  }
};
const opCall = (op: string, left: Expr, right: Expr, sp: SpanAt): Expr =>
  Ast.ECall(Ast.ERef(op, sp), [left, right], Some("op") as Option<string>, sp);
const guardAfter = (test: Expr, g: Expr, sp: SpanAt): Option<Expr> =>
  Some(opCall("and", test, g, sp)) as Option<Expr>;
const isTotalPat: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      return true;
    }
    case "PWild": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const absentArm: <A, B>(
  none: Pattern,
  arms: ({ pattern: Pattern; guard: Option<A> } & B)[],
) => Option<{ pattern: Pattern; guard: Option<A> } & B> = _curry(
  2,
  <A, B>(none: Pattern, arms: ({ pattern: Pattern; guard: Option<A> } & B)[]) =>
    ((_v) =>
      _v.length === 0
        ? None
        : _v.length >= 1
          ? (([a, ...rest]) =>
              ((_v) =>
                _v._tag === "PCtor" && _v.ctor === "Some" && _v.ns._tag === "None"
                  ? absentArm(none, rest)
                  : _v._tag === "PCtor" &&
                      _v.ctor === "None" &&
                      _v.args.length === 0 &&
                      _v.ns._tag === "None"
                    ? _Option_isSome(a.guard)
                      ? None
                      : (Some({ ...a, pattern: none }) as Option<
                          { pattern: Pattern; guard: Option<A> } & B
                        >)
                    : _v._tag === "PWild"
                      ? _Option_isSome(a.guard)
                        ? None
                        : (Some({ ...a, pattern: none }) as Option<
                            { pattern: Pattern; guard: Option<A> } & B
                          >)
                      : None)(a.pattern))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(arms),
);
const presentArm: <A>(
  none: Pattern,
  a: { pattern: Pattern; guard: Option<Expr> } & A,
) => Option<{ pattern: Pattern; guard: Option<Expr> } & A> = _curry(
  2,
  <A>(none: Pattern, a: { pattern: Pattern; guard: Option<Expr> } & A) =>
    ((_v) =>
      _v[0]._tag === "PBind" && _v[1]._tag === "Some"
        ? (([{ name: c, span: sp }, { value: g }]) =>
            ((test: Expr) =>
              Some({ ...a, guard: guardAfter(test, g, sp) }) as Option<
                { pattern: Pattern; guard: Option<Expr> } & A
              >)(
              ((_v) =>
                _v._tag === "PStr"
                  ? opCall("gt", Ast.ERef(c, sp), Ast.EStr("", sp), sp)
                  : opCall("gte", Ast.ERef(c, sp), Ast.ENum(0, "0", sp), sp))(none),
            ))(
            _v as [
              Extract<[Pattern, Option<Expr>][0], { _tag: "PBind" }>,
              Extract<[Pattern, Option<Expr>][1], { _tag: "Some" }>,
            ],
          )
        : _v[0]._tag === "PWild"
          ? None
          : (Some(a) as Option<{ pattern: Pattern; guard: Option<Expr> } & A>))(
      _tuple(a.pattern, a.guard),
    ),
);
const mapAll: <A, B>(f: (a: A) => Option<B>, xs: A[]) => Option<B[]> = _curry(
  2,
  <A, B>(f: (a: A) => Option<B>, xs: A[]) => {
    const ys = _Array_flatMap((x: A) => _Option_mapOr([] as B[], (y: B) => [y], f(x)), xs);
    return length(ys) === length(xs) ? (Some(ys) as Option<B[]>) : None;
  },
);
const rawArms: <A>(
  none: Pattern,
  arms: ({ pattern: Pattern; guard: Option<Expr> } & A)[],
  absent: Option<{ pattern: Pattern; guard: Option<Expr> } & A>,
  present: ({ pattern: Pattern; guard: Option<Expr> } & A)[],
) => Option<({ pattern: Pattern; guard: Option<Expr> } & A)[]> = _curry(
  4,
  <A>(
    none: Pattern,
    arms: ({ pattern: Pattern; guard: Option<Expr> } & A)[],
    absent: Option<{ pattern: Pattern; guard: Option<Expr> } & A>,
    present: ({ pattern: Pattern; guard: Option<Expr> } & A)[],
  ) =>
    ((_v) =>
      _v.length === 0
        ? None
        : _v.length >= 1
          ? (([a, ...rest]) =>
              ((_v) =>
                _v._tag === "PCtor" &&
                _v.ctor === "Some" &&
                _v.args.length === 1 &&
                _v.ns._tag === "None" &&
                (({ args: [p] }) => _Option_isSome(a.guard))(
                  _v as Extract<Pattern, { _tag: "PCtor" }> & {
                    ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                  },
                )
                  ? (({ args: [p] }) =>
                      isTotalPat(p) || isCharLit(p)
                        ? rawArms(none, rest, absent, concat(present, [{ ...a, pattern: p }]))
                        : None)(
                      _v as Extract<Pattern, { _tag: "PCtor" }> & {
                        ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                      },
                    )
                  : _Option_isSome(a.guard)
                    ? None
                    : _v._tag === "PCtor" &&
                        _v.ctor === "None" &&
                        _v.args.length === 0 &&
                        _v.ns._tag === "None"
                      ? rawArms(
                          none,
                          rest,
                          _Option_orElse(
                            Some({ ...a, pattern: none }) as Option<
                              { pattern: Pattern; guard: Option<Expr> } & A
                            >,
                            absent,
                          ),
                          present,
                        )
                      : _v._tag === "PCtor" &&
                          _v.ctor === "Some" &&
                          _v.args.length === 1 &&
                          _v.ns._tag === "None"
                        ? (({ args: [p] }) =>
                            isTotalPat(p)
                              ? _Option_map(
                                  (x: { pattern: Pattern; guard: Option<Expr> } & A) =>
                                    concat(concat([x], present), [{ ...a, pattern: p }]),
                                  _Option_orElse(absentArm(none, rest), absent),
                                )
                              : isCharLit(p)
                                ? rawArms(
                                    none,
                                    rest,
                                    absent,
                                    concat(present, [{ ...a, pattern: p }]),
                                  )
                                : None)(
                            _v as Extract<Pattern, { _tag: "PCtor" }> & {
                              ns: Extract<
                                Extract<Pattern, { _tag: "PCtor" }>["ns"],
                                { _tag: "None" }
                              >;
                            },
                          )
                        : _v._tag === "PWild"
                          ? _Option_match(
                              absent,
                              () =>
                                _Option_map(
                                  (xs: ({ pattern: Pattern; guard: Option<Expr> } & A)[]) =>
                                    concat(xs, [a]),
                                  mapAll(
                                    (x: { pattern: Pattern; guard: Option<Expr> } & A) =>
                                      presentArm(none, x),
                                    present,
                                  ),
                                ),
                              (x) =>
                                Some(concat(concat([x], present), [a])) as Option<
                                  ({ pattern: Pattern; guard: Option<Expr> } & A)[]
                                >,
                            )
                          : None)(a.pattern))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(arms),
);
const hasMark: string = "@has";
const atMark: string = "@at";
const scanMark: string = "@scan";
/**
 * The index and the array of a scan whose last arm also takes `None`.
 */
export const sharedScan: (e: Expr) => Option<[Expr, Expr]> = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.fn.name === "@scan" && _v.args.length === 2
      ? (({ args: [i, xs] }) => Some(_tuple(i, xs)) as Option<[Expr, Expr]>)(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : (None as Option<[Expr, Expr]>))(e);
/**
 * Is `e` the raw read of a scan? The type at its span is still the `Option` that
 * the source reads.
 */
export const isRawRead: (e: Expr) => boolean = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef"
      ? (({ fn: { name } }) => _Array_contains(name, [atMark, "@codeAt", "@charAt"]))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : false)(e);
const elementSwitch = (
  read: (a: string) => Expr,
  flat: (a: MatchArm[]) => boolean,
  arms: MatchArm[],
  absent: Option<Expr>,
  present: MatchArm[],
  sp: SpanAt,
): Option<Expr> => {
  const split: (a: Expr, b: MatchArm[]) => Option<Expr> = _curry(
    2,
    (body: Expr, some: MatchArm[]) =>
      Some(
        Ast.ETernary(read(hasMark), Ast.EMatch(read(atMark), some, sp), body, sp),
      ) as Option<Expr>,
  );
  return ((_v) =>
    _v.length === 0
      ? _Option_flatMap((body: Expr) => split(body, present), absent)
      : _v.length >= 1
        ? (([a, ...rest]) =>
            ((_v) =>
              _v._tag === "PCtor" &&
              _v.ctor === "Some" &&
              _v.args.length === 1 &&
              _v.ns._tag === "None"
                ? (({ args: [p] }) =>
                    elementSwitch(
                      read,
                      flat,
                      rest,
                      absent,
                      concat(present, [{ ...a, pattern: p }]),
                      sp,
                    ))(
                    _v as Extract<Pattern, { _tag: "PCtor" }> & {
                      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                    },
                  )
                : _Option_isSome(a.guard)
                  ? (None as Option<Expr>)
                  : _v._tag === "PCtor" &&
                      _v.ctor === "None" &&
                      _v.args.length === 0 &&
                      _v.ns._tag === "None"
                    ? elementSwitch(
                        read,
                        flat,
                        rest,
                        _Option_orElse(Some(a.body) as Option<Expr>, absent),
                        present,
                        sp,
                      )
                    : _v._tag === "PWild"
                      ? _Option_match(
                          absent,
                          () =>
                            someOf(
                              (x: MatchArm) => _Option_isNone(x.guard) && isTotalPat(x.pattern),
                              present,
                            )
                              ? split(a.body, present)
                              : flat(present)
                                ? (Some(
                                    Ast.EMatch(read(scanMark), concat(present, [a]), sp),
                                  ) as Option<Expr>)
                                : (None as Option<Expr>),
                          (body) => split(body, concat(present, [a])),
                        )
                      : (None as Option<Expr>))(a.pattern))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
};
const scanArray = (
  own: Own,
  flat: (a: MatchArm[]) => boolean,
  scrut: Expr,
  arms: MatchArm[],
  sp: SpanAt,
): Option<Expr> =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 2 &&
    (({ fn, args: [i, xs], span: csp }) =>
      isRef(i) && isRef(xs) && helperOf(own, fn) === "_Array_get")(
      _v as Extract<Expr, { _tag: "ECall" }>,
    )
      ? (({ fn, args: [i, xs], span: csp }) =>
          elementSwitch(
            (mark: string) => Ast.ECall(Ast.ERef(mark, csp), [i, xs], None as Option<string>, csp),
            flat,
            arms,
            None as Option<Expr>,
            [] as MatchArm[],
            sp,
          ))(_v as Extract<Expr, { _tag: "ECall" }>)
      : (None as Option<Expr>))(flatPipe(scrut));
const scanString = (own: Own, scrut: Expr, arms: MatchArm[], sp: SpanAt): Option<Expr> =>
  _Option_flatMap(
    (r: [Expr, Pattern]) =>
      (([read, none]: [Expr, Pattern]) =>
        _Option_map(
          (raw: MatchArm[]) => Ast.EMatch(read, raw, sp),
          rawArms(none, arms, None as Option<MatchArm>, [] as MatchArm[]),
        ))(r),
    rawRead(own, scrut),
  );
const scanTail: <A>(own: Own, params: ({ name: string } & A)[], stmt: boolean, e: Expr) => Expr =
  _curry(4, <A>(own: Own, params: ({ name: string } & A)[], stmt: boolean, e: Expr) =>
    !hasRecur(e)
      ? e
      : ((_v) =>
          _v._tag === "ETernary"
            ? (({ cond: c, thenE: t, elseE: x, span: sp }) =>
                Ast.ETernary(
                  c,
                  scanTail(own, params, stmt, t),
                  scanTail(own, params, stmt, x),
                  sp,
                ))(_v)
            : _v._tag === "ELetIn"
              ? (({ name, nameSpan: nsp, annot, value, body, span: sp }) =>
                  Ast.ELetIn(name, nsp, annot, value, scanTail(own, params, stmt, body), sp))(_v)
              : _v._tag === "EDo"
                ? (({ exprs: es, span: sp }) =>
                    Ast.EDo(
                      concat(_Array_take(length(es) - 1, es), [
                        scanTail(own, params, stmt, lastDoExpr(es)),
                      ]),
                      sp,
                    ))(_v)
                : _v._tag === "EMatch"
                  ? (({ scrutinee: scrut, arms, span: sp }) =>
                      ((flat: (a: MatchArm[]) => boolean) =>
                        ((scan: Expr) => scanArms(own, params, stmt, scan))(
                          _Option_unwrapOr(
                            e,
                            _Option_orElse(
                              scanArray(own, flat, scrut, arms, sp),
                              scanString(own, scrut, arms, sp),
                            ),
                          ),
                        ))((some) => stmt && canStatementMatch(some, params)))(_v)
                  : e)(e),
  );
const scanArms: <A>(own: Own, params: ({ name: string } & A)[], stmt: boolean, e: Expr) => Expr =
  _curry(4, <A>(own: Own, params: ({ name: string } & A)[], stmt: boolean, e: Expr) => {
    const $match = e;
    switch ($match._tag) {
      case "EMatch": {
        const { scrutinee: scrut, arms, span: sp } = $match;
        const inner: boolean = stmt && canStatementMatch(arms, params);
        return Ast.EMatch(
          scrut,
          map((a: MatchArm) => ({ ...a, body: scanTail(own, params, inner, a.body) }), arms),
          sp,
        );
      }
      case "ETernary": {
        const { cond: c, thenE: t, elseE: x, span: sp } = $match;
        return Ast.ETernary(c, scanArms(own, params, stmt, t), scanTail(own, params, stmt, x), sp);
      }
      default: {
        return e;
      }
    }
  });
const foldMark: string = "@fold";
const appendMark: string = "@append";
const extendMark: string = "@extend";
const extendBy = (xs: Expr, ys: Expr, sp: SpanAt): Expr =>
  ((_v) =>
    _v._tag === "EArr" && _v.elements.length === 1 && _v.elements[0]._tag === "SEExpr"
      ? (({ elements: [{ expr: y }] }) =>
          Ast.ECall(Ast.ERef(appendMark, sp), [xs, y], None as Option<string>, sp))(
          _v as Extract<Expr, { _tag: "EArr" }> & {
            elements: [
              Extract<Extract<Expr, { _tag: "EArr" }>["elements"][number], { _tag: "SEExpr" }>,
            ];
          },
        )
      : Ast.ECall(Ast.ERef(extendMark, sp), [xs, ys], None as Option<string>, sp))(ys);
const fieldAt: <A, B>(f: A, fields: ({ name: A } & B)[]) => Option<number> = _curry(
  2,
  <A, B>(f: A, fields: ({ name: A } & B)[]) =>
    _Array_find(
      (k: number) => _Option_exists((x: { name: A } & B) => eq(x.name, f), _Array_get(k, fields)),
      _Array_range(0, length(fields)),
    ),
);
const nextValue = (own: Own, path: string[], held: Map<string, string[]>, e: Expr): Option<Expr> =>
  ownedTails(
    own,
    held,
    _curry(2, (h: Map<string, string[]>, x: Expr) => nextTail(own, path, h, x)),
    e,
  );
const nextTail = (own: Own, path: string[], held: Map<string, string[]>, e: Expr): Option<Expr> =>
  eq(heldPath(held, e), Some(path) as Option<string[]>)
    ? (Some(e) as Option<Expr>)
    : ((_v) =>
        _v.length === 0
          ? nextColl(own, held, e)
          : _v.length >= 1
            ? (([f, ...rest]) =>
                ((_v) =>
                  _v._tag === "ETuple"
                    ? (({ elements: es, span: sp }) =>
                        _Option_map(
                          (done: Expr[]) => Ast.ETuple(done, sp),
                          _Option_flatMap(
                            (k: number) =>
                              ownedAt(own, held, k, es, (x: Expr) => nextValue(own, rest, held, x)),
                            _Array_find((k: number) => show(k) === f, _Array_range(0, length(es))),
                          ),
                        ))(_v)
                    : _v._tag === "ERecord"
                      ? (({ fields, spread, span: sp }) =>
                          ((same: boolean) =>
                            ((values: Expr[]) =>
                              !same && _Option_exists((s: Expr) => !onlyReads(own, held, s), spread)
                                ? (None as Option<Expr>)
                                : _Option_match(
                                    fieldAt(f, fields),
                                    () =>
                                      same && allOf((x: Expr) => onlyReads(own, held, x), values)
                                        ? (Some(e) as Option<Expr>)
                                        : (None as Option<Expr>),
                                    (k) =>
                                      _Option_map(
                                        (done: Expr[]) =>
                                          Ast.ERecord(
                                            _Array_flatMap(
                                              (i: number) =>
                                                ((_v) =>
                                                  _v[0]._tag === "Some" && _v[1]._tag === "Some"
                                                    ? (([{ value: x }, { value }]) => [
                                                        { ...x, value: value },
                                                      ])(
                                                        _v as [
                                                          Extract<
                                                            [Option<Field>, Option<Expr>][0],
                                                            { _tag: "Some" }
                                                          >,
                                                          Extract<
                                                            [Option<Field>, Option<Expr>][1],
                                                            { _tag: "Some" }
                                                          >,
                                                        ],
                                                      )
                                                    : ([] as Field[]))(
                                                  _tuple(
                                                    _Array_get(i, fields),
                                                    _Array_get(i, done),
                                                  ),
                                                ),
                                              _Array_range(0, length(fields)),
                                            ),
                                            spread,
                                            sp,
                                          ),
                                        ownedAt(own, held, k, values, (x: Expr) =>
                                          nextValue(own, rest, held, x),
                                        ),
                                      ),
                                  ))(map((x: Field) => x.value, fields)))(
                            _Option_exists(
                              (s: Expr) => eq(heldPath(held, s), Some(path) as Option<string[]>),
                              spread,
                            ),
                          ))(_v)
                      : (None as Option<Expr>))(e))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(path);
const nextColl = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> =>
  isEmptyColl(own, e)
    ? (Some(e) as Option<Expr>)
    : _Option_orElse(
        nativeWrite(own, held, e),
        _Option_orElse(
          isArrayLit(e) && onlyReads(own, held, e)
            ? (Some(e) as Option<Expr>)
            : (None as Option<Expr>),
          nextArray(own, held, e),
        ),
      );
const keepsOrder = (own: Own, e: Expr, xs: Expr, ys: Expr): boolean =>
  ((_v) =>
    _v._tag === "ECall" && (({ fn }) => helperOf(own, fn) === "_Array_append")(_v)
      ? (({ fn }) => isStill(ys) || stillItems(own, xs))(_v)
      : true)(flatPipe(e));
const stillItems = (own: Own, e: Expr): boolean =>
  ((_v) =>
    _v._tag === "Some"
      ? (({ value: [xs, ys] }) => isStill(ys) && stillItems(own, xs))(
          _v as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>,
        )
      : _v._tag === "None"
        ? isStill(e)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(appendOf(own, e));
const nextArray = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> =>
  ((_v) =>
    _v._tag === "Some" &&
    (({ value: [xs, ys, sp] }) => onlyReads(own, held, ys))(
      _v as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>,
    )
      ? (({ value: [xs, ys, sp] }) =>
          isHeld(held, xs)
            ? (Some(extendBy(xs, ys, sp)) as Option<Expr>)
            : mentions(held, ys) || !keepsOrder(own, e, xs, ys)
              ? (None as Option<Expr>)
              : _Option_map((x: Expr) => extendBy(x, ys, sp), nextArray(own, held, xs)))(
          _v as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>,
        )
      : (None as Option<Expr>))(appendOf(own, e));
const isStill: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    case "ELambda": {
      return true;
    }
    case "EUnit": {
      return true;
    }
    case "ENum": {
      return true;
    }
    case "EBool": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EArr": {
      return allOf(isStill, children(e));
    }
    case "ETuple": {
      return allOf(isStill, children(e));
    }
    case "ERecord": {
      return allOf(isStill, children(e));
    }
    default: {
      return false;
    }
  }
};
const ownPaths: (init: Expr) => string[][] = (init: Expr) => {
  const $match = init;
  switch ($match._tag) {
    case "EArr": {
      return [[] as string[]];
    }
    case "ETuple": {
      const { elements: es } = $match;
      return _Array_flatMap(
        (k: number) =>
          _Option_mapOr([] as string[][], (x: Expr) => pathsIn(show(k), x), _Array_get(k, es)),
        _Array_range(0, length(es)),
      );
    }
    case "ERecord": {
      const { fields } = $match;
      return _Array_flatMap((f: Field) => pathsIn(f.name, f.value), fields);
    }
    default: {
      return [] as string[][];
    }
  }
};
const pathsIn = (name: string, e: Expr): string[][] =>
  map((p: string[]) => [name, ...p], ownPaths(e));
const ownFold = (own: Own, e: Expr): Expr =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 3 &&
    _v.args[0]._tag === "ELambda" &&
    _v.args[0].params.length === 2 &&
    (({
      fn,
      args: [
        {
          params: [p, q],
          body,
          span: lsp,
        },
        init,
        xs,
      ],
      origin,
      span: sp,
    }) => helperOf(own, fn) === "reduce")(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        args: [
          Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ELambda" }>,
          Extract<Expr, { _tag: "ECall" }>["args"][number],
          Extract<Expr, { _tag: "ECall" }>["args"][number],
        ];
      },
    )
      ? (({
          fn,
          args: [
            {
              params: [p, q],
              body,
              span: lsp,
            },
            init,
            xs,
          ],
          origin,
          span: sp,
        }) =>
          ((paths: string[][]) =>
            (([next, owned]: [Expr, boolean]) =>
              owned
                ? Ast.ECall(
                    isStill(init) || isStill(xs) || isEmptyColl(own, init)
                      ? Ast.ERef(foldMark, sp)
                      : fn,
                    [Ast.ELambda([p, q], next, lsp), init, xs],
                    origin,
                    sp,
                  )
                : e)(
              reduce(
                _curry(2, (acc: [Expr, boolean], path: string[]) =>
                  (([b, ,]: [Expr, boolean]) =>
                    _Option_mapOr(
                      acc,
                      (b2: Expr) => _tuple(b2, true),
                      _Option_flatMap(
                        (held: Map<string, string[]>) =>
                          someOf((n: string) => _Map_has(n, held), paramBinds(q))
                            ? (None as Option<Expr>)
                            : nextValue(own, path, held, b),
                        holdBy(new Map<string, string[]>(), p, path),
                      ),
                    ))(acc),
                ),
                _tuple(body, false),
                paths,
              ),
            ))(isEmptyColl(own, init) ? [[] as string[]] : ownPaths(init)))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            args: [
              Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ELambda" }>,
              Extract<Expr, { _tag: "ECall" }>["args"][number],
              Extract<Expr, { _tag: "ECall" }>["args"][number],
            ];
          },
        )
      : e)(flatPipe(e));
const rewriteLoops$ = (own: Own, stmts: Stmt[]): Stmt[] => {
  const given: (a: string, b: number, c: number) => boolean = _curry(
    3,
    (name: string, n: number, k: number) =>
      allOf((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SLet": {
            const { name: other, value, exported } = $match;
            return other === name ? !exported : givesArray(name, n, k, value);
          }
          case "SExpr": {
            const { value } = $match;
            return givesArray(name, n, k, value);
          }
          default: {
            return true;
          }
        }
      }, stmts),
  );
  return map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(
          name,
          nsp,
          annot,
          tailLoop(
            own,
            name,
            _curry(2, (n: number, k: number) => given(name, n, k)),
            loopsIn(own, value),
          ),
          exported,
          doc,
          sp,
        );
      }
      case "SExpr": {
        const { value, span: sp } = $match;
        return Ast.SExpr(loopsIn(own, value), sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
};
/**
 * The statements with self tail calls as loops, with the collections that a
 * loop or a fold owns changed in place, and with scans of a string or an array
 * on raw values.
 */
export const rewriteLoops: _Curry<[own: Own, stmts: Stmt[]], Stmt[]> = _curry(2, rewriteLoops$);
const tailRecurs: (e: Expr) => Expr[][] = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return [args];
      }
      if ($loopMatch._tag === "ETernary") {
        const { thenE: t, elseE: x } = $loopMatch;
        return concat(tailRecurs(t), tailRecurs(x));
      }
      if ($loopMatch._tag === "ELetIn") {
        const { body } = $loopMatch;
        e = body;
        continue;
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs: es } = $loopMatch;
        e = lastDoExpr(es);
        continue;
      }
      if ($loopMatch._tag === "EMatch") {
        const { arms } = $loopMatch;
        return _Array_flatMap((a: MatchArm) => tailRecurs(a.body), arms);
      }
      return [] as Expr[][];
    }
  }
};
const growsAt = (body: Expr, k: number): boolean =>
  someOf(
    (args: Expr[]) => _Option_exists((a: Expr) => !isRef(a) && !isArrayLit(a), _Array_get(k, args)),
    tailRecurs(body),
  );
const onlyGrows$ = (body: Expr, k: number): boolean => {
  const recurs: Expr[][] = tailRecurs(body);
  return (
    length(recurs) > 0 &&
    allOf((args: Expr[]) => _Option_isSome(_Option_flatMap(growOf, _Array_get(k, args))), recurs)
  );
};
/**
 * Does each `recur` of the loop only push to parameter `k`? Its binding is then
 * a `const`.
 */
export const onlyGrows: _Curry<[body: Expr, k: number], boolean> = _curry(2, onlyGrows$);
const identityLoop: <A>(params: ({ init: Expr; name: string; nameSpan: SpanAt } & A)[]) => boolean =
  <A>(params: ({ init: Expr; name: string; nameSpan: SpanAt } & A)[]) =>
    allOf((p: { init: Expr; name: string; nameSpan: SpanAt } & A) => {
      const $match = p.init;
      switch ($match._tag) {
        case "ERef": {
          const { name: n, span: sp } = $match;
          return (
            n === p.name &&
            (sp === p.nameSpan || (sp.start === p.nameSpan.start && sp.end === p.nameSpan.end))
          );
        }
        default: {
          return false;
        }
      }
    }, params);

export const loopState: <A>(
  params: ({ name: string; init: Expr; nameSpan: SpanAt } & A)[],
  body: Expr,
) => LoopState = _curry(
  2,
  <A>(params: ({ name: string; init: Expr; nameSpan: SpanAt } & A)[], body: Expr) => {
    const names: string[] = map(
      (p: { name: string; init: Expr; nameSpan: SpanAt } & A) => p.name,
      params,
    );
    const identity: boolean = identityLoop(params);
    const snapshot: boolean = capturesAny(names, false, body);
    return {
      identity: identity,
      snapshot: snapshot,
      outer:
        !snapshot &&
        !identity &&
        someOf(
          (p: { init: Expr; name: string; nameSpan: SpanAt } & A) =>
            capturesAny(names, true, p.init),
          params,
        ),
    };
  },
);
/**
 * Can the loop's `let`s stand in a block that already binds `bound`? A clash
 * would be a JS redeclaration (ADR 0056).
 */
export const loopFitsBlock: <A>(
  params: ({ name: string; init: Expr; nameSpan: SpanAt } & A)[],
  bound: Set<string>,
) => boolean = _curry(
  2,
  <A>(params: ({ name: string; init: Expr; nameSpan: SpanAt } & A)[], bound: Set<string>) => {
    const names: string[] = map(
      (p: { name: string; init: Expr; nameSpan: SpanAt } & A) => p.name,
      params,
    );
    const distinct: boolean = _Set_size(_Set_fromArray(names)) === length(names);
    return identityLoop(params) || (distinct && !someOf((n: string) => _Set_has(n, bound), names));
  },
);
