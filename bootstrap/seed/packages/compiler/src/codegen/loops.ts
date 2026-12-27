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
export type Own = {
  ns: Map<string, Map<string, string>>;
  prim: Option<(a: Expr) => boolean>;
  bool: Option<(a: Expr) => boolean>;
};
/**
 * How a `recur` argument grows its parameter's own collection.
 */
export type Grow =
  | { _tag: "GrowPush"; _0: Expr[] }
  | { _tag: "GrowAll"; _0: Expr }
  | { _tag: "GrowWrite"; _0: string; _1: Expr[] };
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

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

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
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  identity,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { binders, paramBinds } from "../ast/names";
import { hasPipeHole, pipeAsCall } from "../ast/pipe";
import { exprSpan } from "../ast/spans";
import { children, labelOf, mapChildren, slotExpr } from "../ast/walk";
import { distinctHoles } from "./lam-params";
import { allOf, someOf } from "./pattern";
export const hasRecur: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERecur") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELoop") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELambda") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetBind") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EInterp") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return hasRecur(fn) || someOf(hasRecur, args);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetIn") {
        const { value, body } = $loopMatch;
        return hasRecur(value) || hasRecur(body);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return hasRecur(left) || hasRecur(right);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return someOf(hasRecur, exprs);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        return hasRecur(cond) || hasRecur(thenE) || hasRecur(elseE);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EMatch") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return (
          _Option_match(
            spread,
            () => false,
            (sp) => hasRecur(sp),
          ) || someOf((f: Field) => hasRecur(f.value), fields)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        e = target;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return someOf(hasRecur, elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(slotExpr(el)), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(slotExpr(el)), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(slotExpr(el)), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EMap") {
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
        if (typeof $loopMatch === "object" && $loopMatch._tag === "ETernary") {
          const { thenE, elseE } = $loopMatch;
          return loopNeedsStep(thenE, params) || loopNeedsStep(elseE, params);
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetIn") {
          const { body } = $loopMatch;
          const $recur0 = body;
          const $recur1 = params;
          $e = $recur0;
          $params = $recur1;
          continue;
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "EDo") {
          const { exprs } = $loopMatch;
          const $recur0 = lastDoExpr(exprs);
          const $recur1 = params;
          $e = $recur0;
          $params = $recur1;
          continue;
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "EMatch") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERecur") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ETernary") {
        const { thenE: a, elseE: b } = $loopMatch;
        return alwaysRecur(a) && alwaysRecur(b);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetIn") {
        const { body } = $loopMatch;
        e = body;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        e = lastDoExpr(exprs);
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EMatch") {
        const { arms } = $loopMatch;
        return length(arms) > 0 && allOf((a: MatchArm) => alwaysRecur(a.body), arms);
      }
      return false;
    }
  }
};
const lastDoExpr: (exprs: Expr[]) => Expr = (exprs: Expr[]) => {
  const $match = exprs;
  if ($match.length === 1) {
    const [last] = $match;
    return last;
  }
  if ($match.length >= 1) {
    const [, ...rest] = $match;
    return lastDoExpr(rest);
  }
  if ($match.length === 0) {
    return Ast.EUnit({ start: 0, end: 0 });
  }
  throw new Error("non-exhaustive match");
};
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERef") {
        const { name: n } = $loopMatch;
        return inLam && _Array_contains(n, names);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELambda") {
        const { params: ps, body } = $loopMatch;
        return (
          capturesAny(names, true, body) || someOf((p: LamParam) => defaultCaptures(names, p), ps)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetBind") {
        const { value, body } = $loopMatch;
        return capturesAny(names, inLam, value) || capturesAny(names, true, body);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELoop") {
        const { params: ps, body } = $loopMatch;
        return (
          someOf((p: LoopParam) => capturesAny(names, inLam, p.init), ps) ||
          capturesAny(names, inLam, body)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), args);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EInterp") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return (
          capturesAny(names, inLam, fn) || someOf((x: Expr) => capturesAny(names, inLam, x), args)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetIn") {
        const { value, body } = $loopMatch;
        return capturesAny(names, inLam, value) || capturesAny(names, inLam, body);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return capturesAny(names, inLam, left) || capturesAny(names, inLam, right);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), exprs);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        return (
          capturesAny(names, inLam, cond) ||
          capturesAny(names, inLam, thenE) ||
          capturesAny(names, inLam, elseE)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EMatch") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return (
          _Option_match(
            spread,
            () => false,
            (sp) => capturesAny(names, inLam, sp),
          ) || someOf((f: Field) => capturesAny(names, inLam, f.value), fields)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        const $recur0 = names;
        const $recur1 = inLam;
        const $recur2 = target;
        $names = $recur0;
        $inLam = $recur1;
        $e = $recur2;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, slotExpr(el)), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, true, slotExpr(el)), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, slotExpr(el)), elements);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EMap") {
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
const defaultCaptures = (names: string[], p: LamParam): boolean => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "LPSpanned") {
    const { param: inner } = $match;
    return defaultCaptures(names, inner);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "LPLabeled" &&
    typeof $match.defaultValue === "object" &&
    $match.defaultValue._tag === "Some"
  ) {
    const {
      defaultValue: { value: d },
    } = $match as Extract<LamParam, { _tag: "LPLabeled" }> & {
      defaultValue: Extract<
        Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
        { _tag: "Some" }
      >;
    };
    return capturesAny(names, true, d);
  }
  return false;
};
const plainParam: (p: LamParam) => Option<[string, SpanAt]> = (p: LamParam) => {
  const $match = p;
  if (
    typeof $match === "object" &&
    $match._tag === "LPSpanned" &&
    typeof $match.param === "object" &&
    $match.param._tag === "LPName" &&
    $match.nameSpans.length === 1
  ) {
    const {
      param: { name },
      nameSpans: [nsp],
    } = $match as Extract<LamParam, { _tag: "LPSpanned" }> & {
      param: Extract<Extract<LamParam, { _tag: "LPSpanned" }>["param"], { _tag: "LPName" }>;
    };
    return Some(_tuple(name, nsp)) as Option<[string, SpanAt]>;
  }
  return None as Option<[string, SpanAt]>;
};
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
const toRecur = (f: string, ps: string[], e: Expr): [Expr, boolean] => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: { name: g },
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    if (g === f && length(args) === length(ps)) {
      return _tuple(Ast.ERecur(args, sp), true);
    }
  }
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { cond: c, thenE: t, elseE: x, span: sp } = $match;
    const [t2, a] = toRecur(f, ps, t);
    const [x2, b] = toRecur(f, ps, x);
    return _tuple(Ast.ETernary(c, t2, x2, sp), a || b);
  }
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
    if (name === f || _Array_contains(name, ps)) {
      return _tuple(e, false);
    } else {
      const [b2, a] = toRecur(f, ps, body);
      return _tuple(Ast.ELetIn(name, ns, annot, value, b2, sp), a);
    }
  }
  if (typeof $match === "object" && $match._tag === "EDo") {
    const { exprs: es, span: sp } = $match;
    const last: number = length(es) - 1;
    const $match$ = _Array_get(last, es);
    switch ($match$._tag) {
      case "Some": {
        const { value: x } = $match$;
        const [x2, a] = toRecur(f, ps, x);
        return _tuple(Ast.EDo(concat(_Array_take(last, es), [x2]), sp), a);
      }
      case "None": {
        return _tuple(e, false);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (typeof $match === "object" && $match._tag === "EMatch") {
    const { scrutinee: scrut, arms, span: sp } = $match;
    const done: [MatchArm, boolean][] = map((arm: MatchArm) => {
      if (someOf((nm: string) => nm === f || _Array_contains(nm, ps), boundIn(arm.pattern))) {
        return _tuple(arm, false);
      } else {
        const [b2, a] = toRecur(f, ps, arm.body);
        return _tuple({ ...arm, body: b2 }, a);
      }
    }, arms);
    return _tuple(
      Ast.EMatch(
        scrut,
        map((d: [MatchArm, boolean]) => {
          const [arm, ,] = d;
          return arm;
        }, done),
        sp,
      ),
      someOf((d: [MatchArm, boolean]) => {
        const [, a] = d;
        return a;
      }, done),
    );
  }
  return _tuple(e, false);
};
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
const givesNew = (
  isNew: (a: Expr) => boolean,
  f: string,
  n: number,
  k: number,
  e: Expr,
): boolean => {
  const $match = flatPipe(e);
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: g } = $match;
    return g !== f;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: g },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    if (g === f && length(args) === n) {
      return (
        _Option_exists(isNew, _Array_get(k, args)) &&
        allOf((x: Expr) => givesNew(isNew, f, n, k, x), args)
      );
    }
  }
  {
    const other = $match;
    return allOf((x: Expr) => givesNew(isNew, f, n, k, x), children(other));
  }
};
const tailLoop = (
  own: Own,
  f: string,
  given: (a: (a: Expr) => boolean, b: number, c: number) => boolean,
  lam: Expr,
): Expr => {
  const $match = lam;
  switch ($match._tag) {
    case "ELambda": {
      const { params: ps0, body, span: sp } = $match;
      const ps: LamParam[] = distinctHoles(ps0);
      const $match$ = plainParams(ps);
      if (typeof $match$ === "object" && $match$._tag === "Some") {
        const { value: named } = $match$;
        if (
          !someOf((nn: [string, SpanAt]) => {
            const [nm, ,] = nn;
            return nm === f;
          }, named)
        ) {
          const [b2, found] = toRecur(
            f,
            map((nn: [string, SpanAt]) => {
              const [nm, ,] = nn;
              return nm;
            }, named),
            body,
          );
          const params: LoopParam[] = map((nn: [string, SpanAt]) => {
            const [nm, nsp] = nn;
            return { name: nm, nameSpan: nsp, init: Ast.ERef(nm, nsp) };
          }, named);
          const scanned: Expr = scanTail(own, params, true, b2);
          if (found && !loopNeedsStep(scanned, params)) {
            const n: number = length(params);
            const owns: (a: (a: Expr) => boolean, b: number, c: Expr) => boolean = _curry(
              3,
              (isNew: (a: Expr) => boolean, k: number, grown: Expr) =>
                growsAt(grown, k) && givesNew(isNew, f, n, k, grown) && given(isNew, n, k),
            );
            return Ast.ELambda(ps, Ast.ELoop(params, ownLoop(own, params, owns, scanned), sp), sp);
          } else {
            return lam;
          }
        }
      }
      return lam;
    }
    default: {
      return lam;
    }
  }
};

export const GrowPush = (_0: Expr[]): Grow => ({ _tag: "GrowPush", _0 });
export const GrowAll = (_0: Expr): Grow => ({ _tag: "GrowAll", _0 });
export const GrowWrite = _curry(2, (_0, _1) => ({ _tag: "GrowWrite", _0, _1 })) as (
  _0: string,
  _1: Expr[],
) => Grow;
const pushMark: string = "@push";
const pushAllMark: string = "@pushAll";
const writeMark: string = "@write";
const builtMark: string = "@built";
/**
 * The `Grow` that `ownLoop` put at a `recur` argument.
 */
export const growOf: (arg: Expr) => Option<Grow> = (arg: Expr) => {
  const $match = arg;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "@push"
  ) {
    const { args: xs } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return Some(GrowPush(xs)) as Option<Grow>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "@pushAll" &&
    $match.args.length === 1
  ) {
    const {
      args: [xs],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return Some(GrowAll(xs)) as Option<Grow>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "@write" &&
    $match.args.length >= 1 &&
    typeof $match.args[0] === "object" &&
    $match.args[0]._tag === "EStr"
  ) {
    const {
      args: [{ value: method }, ...xs],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      args: [
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "EStr" }>,
        ...Extract<Expr, { _tag: "ECall" }>["args"],
      ];
    };
    return Some(GrowWrite(method, xs)) as Option<Grow>;
  }
  return None as Option<Grow>;
};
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
const heldPath = (held: Map<string, string[]>, e: Expr): Option<string[]> => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: n } = $match;
    return _Map_get(n, held);
  }
  if (typeof $match === "object" && $match._tag === "EField" && $match.optional === false) {
    const { target, name: f } = $match;
    const $match$ = heldPath(held, target);
    if (typeof $match$ === "object" && $match$._tag === "Some" && $match$.value.length >= 1) {
      const {
        value: [g, ...rest],
      } = $match$ as Extract<Option<string[]>, { _tag: "Some" }>;
      if (f === g) {
        return Some(rest) as Option<string[]>;
      }
    }
    return None as Option<string[]>;
  }
  return None as Option<string[]>;
};
const isHeld = (held: Map<string, string[]>, e: Expr): boolean => {
  const $match = heldPath(held, e);
  if (typeof $match === "object" && $match._tag === "Some" && $match.value.length === 0) {
    return true;
  }
  return false;
};
const flatPipe: (e: Expr) => Expr = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      const $match$ = right;
      if (typeof $match$ === "object" && $match$._tag === "ECall") {
        const { fn, args, origin } = $match$;
        if (!fast && !hasPipeHole(right)) {
          return Ast.ECall(fn, _Array_append(left, args), origin, sp);
        }
      }
      return pipeAsCall(left, right, fast, sp);
    }
    default: {
      return e;
    }
  }
};
const helperOf = (own: Own, fn: Expr): string => {
  const $match = fn;
  if (
    typeof $match === "object" &&
    $match._tag === "EField" &&
    typeof $match.target === "object" &&
    $match.target._tag === "ERef"
  ) {
    const {
      target: { name: target },
      name: member,
    } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    return _Option_unwrapOr("", _Option_flatMap(_Map_get(member), _Map_get(target, own.ns)));
  }
  return "";
};
const mentions = (held: Map<string, string[]>, e: Expr): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n } = $match;
      return _Map_has(n, held);
    }
    case "EField": {
      const { target, name: f } = $match;
      const $match$ = heldPath(held, target);
      if (typeof $match$ === "object" && $match$._tag === "Some" && $match$.value.length >= 1) {
        const {
          value: [g],
        } = $match$ as Extract<Option<string[]>, { _tag: "Some" }>;
        return f === g;
      }
      if (typeof $match$ === "object" && $match$._tag === "Some" && $match$.value.length === 0) {
        return true;
      }
      if (typeof $match$ === "object" && $match$._tag === "None") {
        return mentions(held, target);
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      return someOf((x: Expr) => mentions(held, x), children(e));
    }
  }
};
const onlyReads = (own: Own, held: Map<string, string[]>, e: Expr): boolean => {
  const $match = flatPipe(e);
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: m } = $match;
    return !_Map_has(m, held);
  }
  if (typeof $match === "object" && $match._tag === "EField") {
    const { target } = $match;
    if (_Option_isSome(heldPath(held, target))) {
      return !mentions(held, e);
    }
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    return !mentions(held, e);
  }
  if (typeof $match === "object" && $match._tag === "ELetBind") {
    return !mentions(held, e);
  }
  if (typeof $match === "object" && $match._tag === "EList") {
    return !mentions(held, e);
  }
  if (typeof $match === "object" && $match._tag === "ELoop") {
    return !mentions(held, e);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.args.length === 2
  ) {
    const {
      fn: { name: m },
      args: [i],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    if (_Array_contains(m, [hasMark, atMark, scanMark])) {
      return !isHeld(held, i);
    }
  }
  if (typeof $match === "object" && $match._tag === "ECall") {
    const { fn, args } = $match;
    if (eq(_Map_get(helperOf(own, fn), collReads), Some(length(args)) as Option<number>)) {
      const last: number = length(args) - 1;
      return (
        allOf((x: Expr) => onlyReads(own, held, x), _Array_take(last, args)) &&
        allOf((x: Expr) => isHeld(held, x) || onlyReads(own, held, x), _Array_drop(last, args))
      );
    }
  }
  {
    const other = $match;
    return allOf((x: Expr) => onlyReads(own, held, x), children(other));
  }
};
const growBy = (xs: Expr, sp: SpanAt): Expr => {
  const $match = xs;
  if (typeof $match === "object" && $match._tag === "EArr") {
    const { elements: els } = $match;
    if (allOf(isPlainSlot, els)) {
      return Ast.ECall(Ast.ERef(pushMark, sp), map(slotExpr, els), None as Option<string>, sp);
    }
  }
  return Ast.ECall(Ast.ERef(pushAllMark, sp), [xs], None as Option<string>, sp);
};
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
const isEmptyColl = (own: Own, e: Expr): boolean => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "EField" &&
    typeof $match.target === "object" &&
    $match.target._tag === "ERef" &&
    $match.name === "empty"
  ) {
    const {
      target: { name: target },
    } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    return target === "Map" || target === "Set";
  }
  if (typeof $match === "object" && $match._tag === "EMap" && $match.entries.length === 0) {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "ESet" && $match.elements.length === 0) {
    return true;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 1 &&
    typeof $match.args[0] === "object" &&
    $match.args[0]._tag === "EArr" &&
    $match.args[0].elements.length === 0
  ) {
    const { fn } = $match as Extract<Expr, { _tag: "ECall" }> & {
      args: [Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "EArr" }>];
    };
    return helperOf(own, fn) === "_Set_fromArray";
  }
  return false;
};
const isNewColl = (own: Own, e: Expr): boolean => {
  const $match = flatPipe(e);
  if (typeof $match === "object" && $match._tag === "EMap") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "ESet") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "ECall" && $match.args.length === 1) {
    const { fn } = $match as Extract<Expr, { _tag: "ECall" }>;
    return _Array_contains(helperOf(own, fn), ["_Set_fromArray", "_Map_fromEntries"]);
  }
  return isEmptyColl(own, e);
};
const writeOf = (
  own: Own,
  held: Map<string, string[]>,
  e: Expr,
): Option<[Expr, string, Expr[], SpanAt]> => {
  const write: Option<[Expr, string, Expr, Expr[], SpanAt]> = ((_v) =>
    typeof _v === "object" &&
    _v._tag === "ECall" &&
    _v.args.length === 3 &&
    (({ fn, args: [k, v, m], span: sp }) => isHeld(held, m) && helperOf(own, fn) === "_Map_set")(
      _v as Extract<Expr, { _tag: "ECall" }>,
    )
      ? (({ fn, args: [k, v, m], span: sp }) =>
          Some(_tuple(m, "set", k, [k, v], sp)) as Option<[Expr, string, Expr, Expr[], SpanAt]>)(
          _v as Extract<Expr, { _tag: "ECall" }>,
        )
      : typeof _v === "object" &&
          _v._tag === "ECall" &&
          _v.args.length === 2 &&
          (({ fn, args: [k, s], span: sp }) => isHeld(held, s) && helperOf(own, fn) === "_Set_add")(
            _v as Extract<Expr, { _tag: "ECall" }>,
          )
        ? (({ fn, args: [k, s], span: sp }) =>
            Some(_tuple(s, "add", k, [k], sp)) as Option<[Expr, string, Expr, Expr[], SpanAt]>)(
            _v as Extract<Expr, { _tag: "ECall" }>,
          )
        : (None as Option<[Expr, string, Expr, Expr[], SpanAt]>))(flatPipe(e));
  return _Option_flatMap((w: [Expr, string, Expr, Expr[], SpanAt]) => {
    const [coll, method, k, args, sp] = w;
    return _Option_exists((f: (a: Expr) => boolean) => f(k), own.prim) &&
      allOf((x: Expr) => onlyReads(own, held, x), args)
      ? (Some(_tuple(coll, method, args, sp)) as Option<[Expr, string, Expr[], SpanAt]>)
      : (None as Option<[Expr, string, Expr[], SpanAt]>);
  }, write);
};
const nativeWrite = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> =>
  _Option_map(
    (w: [Expr, string, Expr[], SpanAt]) => {
      const [coll, method, args, sp] = w;
      return Ast.ECall(Ast.EField(coll, method, false, sp), args, None as Option<string>, sp);
    },
    writeOf(own, held, e),
  );
const appendOf = (own: Own, e: Expr): Option<[Expr, Expr, SpanAt]> => {
  const $match = flatPipe(e);
  if (typeof $match === "object" && $match._tag === "ECall" && $match.args.length === 2) {
    const {
      fn,
      args: [x, xs],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }>;
    if (helperOf(own, fn) === "_Array_append") {
      return Some(_tuple(xs, Ast.EArr([Ast.SEExpr(x)], sp), sp)) as Option<[Expr, Expr, SpanAt]>;
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "concat" &&
    $match.args.length === 2 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    const {
      args: [xs, ys],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return Some(_tuple(xs, ys, sp)) as Option<[Expr, Expr, SpanAt]>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EArr" &&
    $match.elements.length >= 1 &&
    typeof $match.elements[0] === "object" &&
    $match.elements[0]._tag === "SESpread"
  ) {
    const {
      elements: [{ expr: xs }, ...rest],
      span: sp,
    } = $match as Extract<Expr, { _tag: "EArr" }> & {
      elements: [
        Extract<Extract<Expr, { _tag: "EArr" }>["elements"][number], { _tag: "SESpread" }>,
        ...Extract<Expr, { _tag: "EArr" }>["elements"],
      ];
    };
    return Some(_tuple(xs, Ast.EArr(rest, sp), sp)) as Option<[Expr, Expr, SpanAt]>;
  }
  return None as Option<[Expr, Expr, SpanAt]>;
};
const ownedArg = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> => {
  const $match = appendOf(own, e);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [xs, ys, sp],
    } = $match as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>;
    if (isHeld(held, xs) && onlyReads(own, held, ys)) {
      return Some(growBy(ys, sp)) as Option<Expr>;
    }
  }
  return _Option_orElse(
    nextValue(own, [] as string[], held, e),
    _Option_map(
      (w: [Expr, string, Expr[], SpanAt]) => {
        const [, method, args, sp] = w;
        return Ast.ECall(
          Ast.ERef(writeMark, sp),
          [Ast.EStr(method, sp), ...args],
          None as Option<string>,
          sp,
        );
      },
      writeOf(own, held, e),
    ),
  );
};
const markBuilt = (own: Own, name: string, held: Map<string, string[]>, e: Expr): Expr => {
  if (!mentions(held, e)) {
    return e;
  } else {
    if (!someOf((n: string) => _Map_has(n, held), binders(e))) {
      return builtIn(own, held, e);
    } else {
      const sp: SpanAt = exprSpan(e);
      return Ast.EDo([builtIn(own, held, Ast.ERef(name, sp)), e], sp);
    }
  }
};
const builtIn = (own: Own, held: Map<string, string[]>, e: Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n, span: sp } = $match;
      return _Map_has(n, held)
        ? Ast.ECall(Ast.ERef(builtMark, sp), [e], None as Option<string>, sp)
        : e;
    }
    default: {
      const $match$ = flatPipe(e);
      if (typeof $match$ === "object" && $match$._tag === "ECall") {
        const { fn, args, origin, span: sp } = $match$;
        if (eq(_Map_get(helperOf(own, fn), collReads), Some(length(args)) as Option<number>)) {
          const last: number = length(args) - 1;
          return Ast.ECall(
            fn,
            concat(
              map((x: Expr) => builtIn(own, held, x), _Array_take(last, args)),
              map(
                (x: Expr) => (isHeld(held, x) ? x : builtIn(own, held, x)),
                _Array_drop(last, args),
              ),
            ),
            origin,
            sp,
          );
        }
      }
      return mapChildren(e, (x: Expr) => builtIn(own, held, x));
    }
  }
};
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        const $recur0 = held;
        const $recur1 = inner;
        const $recur2 = path;
        held = $recur0;
        p = $recur1;
        path = $recur2;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name: n } = $loopMatch;
        return Some(_Map_set(n, path, held)) as Option<Map<string, string[]>>;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        {
          const $match = path;
          if ($match.length >= 1) {
            const [f, ...rest] = $match;
            return Some(_Array_contains(f, fields) ? _Map_set(f, rest, held) : held) as Option<
              Map<string, string[]>
            >;
          }
          if ($match.length === 0) {
            return None as Option<Map<string, string[]>>;
          }
          throw new Error("non-exhaustive match");
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        {
          const $match = path;
          if ($match.length >= 1) {
            const [i, ...rest] = $match;
            return Some(
              reduce(
                _curry(2, (h: Map<string, string[]>, n: string) => _Map_set(n, rest, h)),
                held,
                _Array_flatMap(
                  (k: number) =>
                    _Option_mapOr([] as string[], (n: string) => [n], _Array_get(k, names)),
                  filter((k: number) => show(k) === i, _Array_range(0, length(names))),
                ),
              ),
            ) as Option<Map<string, string[]>>;
          }
          if ($match.length === 0) {
            return None as Option<Map<string, string[]>>;
          }
          throw new Error("non-exhaustive match");
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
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
): Option<Map<string, string[]>> => {
  if (_Option_isSome(labelOf(p)) || someOf((n: string) => _Map_has(n, held), paramBinds(p))) {
    return None as Option<Map<string, string[]>>;
  } else {
    const $match = heldPath(held, value);
    switch ($match._tag) {
      case "Some": {
        const { value: path } = $match;
        return holdBy(held, p, path);
      }
      case "None": {
        return onlyReads(own, held, value)
          ? (Some(held) as Option<Map<string, string[]>>)
          : (None as Option<Map<string, string[]>>);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};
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
      const $match$ = e;
      if (typeof $match$ === "object" && $match$._tag === "ETernary") {
        const { cond: c, thenE: t, elseE: x, span: sp } = $match$;
        if (onlyReads(own, held, c)) {
          const $match$$ = _tuple(ownedTails(own, held, next, t), ownedTails(own, held, next, x));
          if (
            typeof $match$$[0] === "object" &&
            $match$$[0]._tag === "Some" &&
            typeof $match$$[1] === "object" &&
            $match$$[1]._tag === "Some"
          ) {
            const [{ value: t2 }, { value: x2 }] = $match$$ as [
              Extract<[Option<Expr>, Option<Expr>][0], { _tag: "Some" }>,
              Extract<[Option<Expr>, Option<Expr>][1], { _tag: "Some" }>,
            ];
            return Some(Ast.ETernary(c, t2, x2, sp)) as Option<Expr>;
          }
          return None as Option<Expr>;
        }
      }
      if (typeof $match$ === "object" && $match$._tag === "ELetIn") {
        const { name, nameSpan: nsp, annot, value, body, span: sp } = $match$;
        return _Option_map(
          (b: Expr) => Ast.ELetIn(name, nsp, annot, value, b, sp),
          _Option_flatMap(
            (h: Map<string, string[]>) => ownedTails(own, h, next, body),
            holdLet(own, held, Ast.LPName(name, None as Option<TypeExpr>), value),
          ),
        );
      }
      if (
        typeof $match$ === "object" &&
        $match$._tag === "ECall" &&
        typeof $match$.fn === "object" &&
        $match$.fn._tag === "ELambda" &&
        $match$.fn.params.length === 1 &&
        $match$.args.length === 1
      ) {
        const {
          fn: {
            params: [p],
            body,
            span: lsp,
          },
          args: [value],
          origin,
          span: sp,
        } = $match$ as Extract<Expr, { _tag: "ECall" }> & {
          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
        };
        return _Option_map(
          (b: Expr) => Ast.ECall(Ast.ELambda([p], b, lsp), [value], origin, sp),
          _Option_flatMap(
            (h: Map<string, string[]>) => ownedTails(own, h, next, body),
            holdLet(own, held, p, value),
          ),
        );
      }
      if (typeof $match$ === "object" && $match$._tag === "EDo") {
        const { exprs: es, span: sp } = $match$;
        const steps: Expr[] = _Array_take(length(es) - 1, es);
        return allOf((x: Expr) => onlyReads(own, held, x), steps)
          ? _Option_map(
              (x: Expr) => Ast.EDo(concat(steps, [x]), sp),
              ownedTails(own, held, next, lastDoExpr(es)),
            )
          : (None as Option<Expr>);
      }
      if (typeof $match$ === "object" && $match$._tag === "EMatch") {
        const { scrutinee: scrut, arms, span: sp } = $match$;
        if (onlyReads(own, held, scrut)) {
          return _Option_map(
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
          );
        }
      }
      return None as Option<Expr>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const ownedTail = (
  own: Own,
  k: number,
  n: string,
  leave: (a: Map<string, string[]>, b: Expr) => Expr,
  e: Expr,
): Option<Expr> =>
  ownedTails(
    own,
    _Map_set(n, [] as string[], new Map<string, string[]>()),
    _curry(2, (held: Map<string, string[]>, x: Expr) => {
      if (!hasRecur(x)) {
        return Some(leave(held, x)) as Option<Expr>;
      } else {
        const $match = x;
        switch ($match._tag) {
          case "ERecur": {
            const { args, span: sp } = $match;
            return _Option_map(
              (as2: Expr[]) => Ast.ERecur(as2, sp),
              ownedAt(own, held, k, args, (a: Expr) => ownedArg(own, held, a)),
            );
          }
          default: {
            return None as Option<Expr>;
          }
        }
      }
    }),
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
  owns: (a: (a: Expr) => boolean, b: number, c: Expr) => boolean,
  body: Expr,
) => Expr = _curry(
  4,
  <A>(
    own: Own,
    params: ({ name: string } & A)[],
    owns: (a: (a: Expr) => boolean, b: number, c: Expr) => boolean,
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
                      owns(isArrayLit, k, grown)
                        ? (Some(grown) as Option<Expr>)
                        : owns((x: Expr) => isNewColl(own, x), k, grown)
                          ? ownedTail(
                              own,
                              k,
                              p.name,
                              _curry(2, (h: Map<string, string[]>, x: Expr) =>
                                markBuilt(own, p.name, h, x),
                              ),
                              b,
                            )
                          : (None as Option<Expr>),
                    ownedTail(
                      own,
                      k,
                      p.name,
                      _curry(2, (_: Map<string, string[]>, x: Expr) => x),
                      b,
                    ),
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
const boolTernary: <A, B>(
  cond: Expr,
  arms: ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[],
  sp: SpanAt,
) => Option<Expr> = _curry(
  3,
  <A, B>(
    cond: Expr,
    arms: ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[],
    sp: SpanAt,
  ) => {
    const $match = arms;
    if (
      $match.length === 2 &&
      typeof $match[0].pattern === "object" &&
      $match[0].pattern._tag === "PBool" &&
      typeof $match[0].guard === "object" &&
      $match[0].guard._tag === "None" &&
      typeof $match[1].guard === "object" &&
      $match[1].guard._tag === "None"
    ) {
      const [
        {
          pattern: { value: v },
          body,
        },
        { pattern, body: other },
      ] = $match as [
        ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number] & {
          pattern: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["pattern"],
            { _tag: "PBool" }
          >;
          guard: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["guard"],
            { _tag: "None" }
          >;
        },
        ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number] & {
          guard: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["guard"],
            { _tag: "None" }
          >;
        },
      ];
      return _Option_map(
        ([yes, no]: [Expr, Expr]) =>
          Ast.ETernary(
            narrows(cond)
              ? Ast.ECall(Ast.ERef("@bool", sp), [cond], None as Option<string>, exprSpan(cond))
              : cond,
            yes,
            no,
            sp,
          ),
        ((_v) =>
          typeof _v === "object" && _v._tag === "PBool" && (({ value: w }) => eq(v, w))(_v)
            ? (({ value: w }) => None as Option<[Expr, Expr]>)(_v)
            : typeof _v === "object" && _v._tag === "PBool"
              ? (Some(v ? _tuple(body, other) : _tuple(other, body)) as Option<[Expr, Expr]>)
              : typeof _v === "object" && _v._tag === "PWild"
                ? (Some(v ? _tuple(body, other) : _tuple(other, body)) as Option<[Expr, Expr]>)
                : (None as Option<[Expr, Expr]>))(pattern),
      );
    }
    return None as Option<Expr>;
  },
);
const litTernary: <A, B>(
  cond: Expr,
  arms: ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[],
  sp: SpanAt,
) => Option<Expr> = _curry(
  3,
  <A, B>(
    cond: Expr,
    arms: ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[],
    sp: SpanAt,
  ) => {
    const $match = arms;
    if (
      $match.length === 2 &&
      typeof $match[0].pattern === "object" &&
      $match[0].pattern._tag === "PBool" &&
      typeof $match[0].guard === "object" &&
      $match[0].guard._tag === "None" &&
      typeof $match[1].pattern === "object" &&
      $match[1].pattern._tag === "PWild" &&
      typeof $match[1].guard === "object" &&
      $match[1].guard._tag === "None"
    ) {
      const [
        {
          pattern: { value: v, span: vsp },
          body,
        },
        { body: other },
      ] = $match as [
        ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number] & {
          pattern: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["pattern"],
            { _tag: "PBool" }
          >;
          guard: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["guard"],
            { _tag: "None" }
          >;
        },
        ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number] & {
          pattern: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["pattern"],
            { _tag: "PWild" }
          >;
          guard: Extract<
            ({ body: Expr; guard: Option<A>; pattern: Pattern } & B)[][number]["guard"],
            { _tag: "None" }
          >;
        },
      ];
      return Some(
        Ast.ETernary(
          Ast.ECall(
            Ast.ERef("@is", sp),
            [cond, Ast.EBool(v, vsp)],
            None as Option<string>,
            exprSpan(cond),
          ),
          body,
          other,
          sp,
        ),
      ) as Option<Expr>;
    }
    return None as Option<Expr>;
  },
);
const narrows: (c: Expr) => boolean = (c: Expr) => {
  const $match = c;
  if (typeof $match === "object" && $match._tag === "ERef") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "EField") {
    return true;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    return true;
  }
  return false;
};
const loopsIn = (own: Own, e: Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      return letLoops(own, [] as Expr[], e);
    }
    case "EMatch": {
      const { scrutinee: cond, arms, span: sp } = $match;
      const plain: Expr = _Option_unwrapOr(
        e,
        _Option_exists((f: (a: Expr) => boolean) => f(cond), own.bool)
          ? boolTernary(cond, arms, sp)
          : litTernary(cond, arms, sp),
      );
      return ownedIn(
        own,
        mapChildren(plain, (x: Expr) => loopsIn(own, x)),
      );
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
          _curry(3, (isNew: (a: Expr) => boolean, n: number, k: number) =>
            allOf((x: Expr) => givesNew(isNew, name, n, k, x), concat(before, [body])),
          ),
          loopsIn(own, value),
        ),
        letLoops(
          own,
          ((_v) =>
            typeof _v === "object" && _v._tag === "ELambda"
              ? concat(before, [value])
              : ([] as Expr[]))(value),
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
          _curry(3, (isNew: (a: Expr) => boolean, k: number, _: Expr) =>
            _Option_exists((p: LoopParam) => isNew(p.init), _Array_get(k, params)),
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
const rawRead = (own: Own, e: Expr): Option<[Expr, Pattern]> => {
  const $match = flatPipe(e);
  if (typeof $match === "object" && $match._tag === "ECall" && $match.args.length === 2) {
    const {
      fn,
      args: [i, s],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }>;
    if (isRef(i) && isRef(s)) {
      const $match$ = helperOf(own, fn);
      if ($match$ === "_Str_codeAt") {
        return Some(
          _tuple(
            Ast.ECall(Ast.ERef("@codeAt", sp), [i, s], None as Option<string>, sp),
            Ast.PLit(-1, "-1", sp),
          ),
        ) as Option<[Expr, Pattern]>;
      }
      if ($match$ === "_Str_get") {
        return Some(
          _tuple(
            Ast.ECall(Ast.ERef("@charAt", sp), [i, s], None as Option<string>, sp),
            Ast.PStr("", sp),
          ),
        ) as Option<[Expr, Pattern]>;
      }
      return None as Option<[Expr, Pattern]>;
    }
  }
  return None as Option<[Expr, Pattern]>;
};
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
  <A, B>(none: Pattern, arms: ({ pattern: Pattern; guard: Option<A> } & B)[]) => {
    const $match = arms;
    if ($match.length === 0) {
      return None;
    }
    if ($match.length >= 1) {
      const [a, ...rest] = $match;
      const $match$ = a.pattern;
      if (
        typeof $match$ === "object" &&
        $match$._tag === "PCtor" &&
        $match$.ctor === "Some" &&
        typeof $match$.ns === "object" &&
        $match$.ns._tag === "None"
      ) {
        return absentArm(none, rest);
      }
      if (
        typeof $match$ === "object" &&
        $match$._tag === "PCtor" &&
        $match$.ctor === "None" &&
        $match$.args.length === 0 &&
        typeof $match$.ns === "object" &&
        $match$.ns._tag === "None"
      ) {
        return _Option_isSome(a.guard)
          ? None
          : (Some({ ...a, pattern: none }) as Option<{ pattern: Pattern; guard: Option<A> } & B>);
      }
      if (typeof $match$ === "object" && $match$._tag === "PWild") {
        return _Option_isSome(a.guard)
          ? None
          : (Some({ ...a, pattern: none }) as Option<{ pattern: Pattern; guard: Option<A> } & B>);
      }
      return None;
    }
    throw new Error("non-exhaustive match");
  },
);
const presentArm: <A>(
  none: Pattern,
  a: { pattern: Pattern; guard: Option<Expr> } & A,
) => Option<{ pattern: Pattern; guard: Option<Expr> } & A> = _curry(
  2,
  <A>(none: Pattern, a: { pattern: Pattern; guard: Option<Expr> } & A) => {
    const $match = _tuple(a.pattern, a.guard);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "PBind" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "Some"
    ) {
      const [{ name: c, span: sp }, { value: g }] = $match as [
        Extract<[Pattern, Option<Expr>][0], { _tag: "PBind" }>,
        Extract<[Pattern, Option<Expr>][1], { _tag: "Some" }>,
      ];
      const test: Expr = ((_v) =>
        typeof _v === "object" && _v._tag === "PStr"
          ? opCall("gt", Ast.ERef(c, sp), Ast.EStr("", sp), sp)
          : opCall("gte", Ast.ERef(c, sp), Ast.ENum(0, "0", sp), sp))(none);
      return Some({ ...a, guard: guardAfter(test, g, sp) }) as Option<
        { pattern: Pattern; guard: Option<Expr> } & A
      >;
    }
    if (typeof $match[0] === "object" && $match[0]._tag === "PWild") {
      return None;
    }
    return Some(a) as Option<{ pattern: Pattern; guard: Option<Expr> } & A>;
  },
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
  ) => {
    const $match = arms;
    if ($match.length === 0) {
      return None;
    }
    if ($match.length >= 1) {
      const [a, ...rest] = $match;
      const $match$ = a.pattern;
      if (
        typeof $match$ === "object" &&
        $match$._tag === "PCtor" &&
        $match$.ctor === "Some" &&
        $match$.args.length === 1 &&
        typeof $match$.ns === "object" &&
        $match$.ns._tag === "None"
      ) {
        const {
          args: [p],
        } = $match$ as Extract<Pattern, { _tag: "PCtor" }> & {
          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
        };
        if (_Option_isSome(a.guard)) {
          return isTotalPat(p) || isCharLit(p)
            ? rawArms(none, rest, absent, concat(present, [{ ...a, pattern: p }]))
            : None;
        }
      }
      {
        if (_Option_isSome(a.guard)) {
          return None;
        }
      }
      if (
        typeof $match$ === "object" &&
        $match$._tag === "PCtor" &&
        $match$.ctor === "None" &&
        $match$.args.length === 0 &&
        typeof $match$.ns === "object" &&
        $match$.ns._tag === "None"
      ) {
        return rawArms(
          none,
          rest,
          _Option_orElse(
            Some({ ...a, pattern: none }) as Option<{ pattern: Pattern; guard: Option<Expr> } & A>,
            absent,
          ),
          present,
        );
      }
      if (
        typeof $match$ === "object" &&
        $match$._tag === "PCtor" &&
        $match$.ctor === "Some" &&
        $match$.args.length === 1 &&
        typeof $match$.ns === "object" &&
        $match$.ns._tag === "None"
      ) {
        const {
          args: [p],
        } = $match$ as Extract<Pattern, { _tag: "PCtor" }> & {
          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
        };
        return isTotalPat(p)
          ? _Option_map(
              (x: { pattern: Pattern; guard: Option<Expr> } & A) =>
                concat(concat([x], present), [{ ...a, pattern: p }]),
              _Option_orElse(absentArm(none, rest), absent),
            )
          : isCharLit(p)
            ? rawArms(none, rest, absent, concat(present, [{ ...a, pattern: p }]))
            : None;
      }
      if (typeof $match$ === "object" && $match$._tag === "PWild") {
        const $match$$ = absent;
        switch ($match$$._tag) {
          case "Some": {
            const { value: x } = $match$$;
            return Some(concat(concat([x], present), [a])) as Option<
              ({ pattern: Pattern; guard: Option<Expr> } & A)[]
            >;
          }
          case "None": {
            return _Option_map(
              (xs: ({ pattern: Pattern; guard: Option<Expr> } & A)[]) => concat(xs, [a]),
              mapAll(
                (x: { pattern: Pattern; guard: Option<Expr> } & A) => presentArm(none, x),
                present,
              ),
            );
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      return None;
    }
    throw new Error("non-exhaustive match");
  },
);
const hasMark: string = "@has";
const atMark: string = "@at";
const scanMark: string = "@scan";
/**
 * The index and the array of a scan whose last arm also takes `None`.
 */
export const sharedScan: (e: Expr) => Option<[Expr, Expr]> = (e: Expr) => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "@scan" &&
    $match.args.length === 2
  ) {
    const {
      args: [i, xs],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return Some(_tuple(i, xs)) as Option<[Expr, Expr]>;
  }
  return None as Option<[Expr, Expr]>;
};
/**
 * Is `e` the raw read of a scan? The type at its span is still the `Option` that
 * the source reads.
 */
export const isRawRead: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name },
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return _Array_contains(name, [atMark, "@codeAt", "@charAt"]);
  }
  return false;
};
const elementSwitch = (
  read: (a: string) => Expr,
  flat: (a: MatchArm[]) => boolean,
  arms: MatchArm[],
  absent: Option<Expr>,
  present: MatchArm[],
  sp: SpanAt,
): Option<Expr> => {
  const split: (a: Expr, b: MatchArm[]) => Option<Expr> = (body: Expr, some: MatchArm[]) =>
    Some(Ast.ETernary(read(hasMark), Ast.EMatch(read(atMark), some, sp), body, sp)) as Option<Expr>;
  const $match = arms;
  if ($match.length === 0) {
    return _Option_flatMap((body: Expr) => split(body, present), absent);
  }
  if ($match.length >= 1) {
    const [a, ...rest] = $match;
    const $match$ = a.pattern;
    if (
      typeof $match$ === "object" &&
      $match$._tag === "PCtor" &&
      $match$.ctor === "Some" &&
      $match$.args.length === 1 &&
      typeof $match$.ns === "object" &&
      $match$.ns._tag === "None"
    ) {
      const {
        args: [p],
      } = $match$ as Extract<Pattern, { _tag: "PCtor" }> & {
        ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
      };
      return elementSwitch(read, flat, rest, absent, concat(present, [{ ...a, pattern: p }]), sp);
    }
    {
      if (_Option_isSome(a.guard)) {
        return None as Option<Expr>;
      }
    }
    if (
      typeof $match$ === "object" &&
      $match$._tag === "PCtor" &&
      $match$.ctor === "None" &&
      $match$.args.length === 0 &&
      typeof $match$.ns === "object" &&
      $match$.ns._tag === "None"
    ) {
      return elementSwitch(
        read,
        flat,
        rest,
        _Option_orElse(Some(a.body) as Option<Expr>, absent),
        present,
        sp,
      );
    }
    if (typeof $match$ === "object" && $match$._tag === "PWild") {
      const $match$$ = absent;
      switch ($match$$._tag) {
        case "Some": {
          const { value: body } = $match$$;
          return split(body, concat(present, [a]));
        }
        case "None": {
          return someOf((x: MatchArm) => _Option_isNone(x.guard) && isTotalPat(x.pattern), present)
            ? split(a.body, present)
            : flat(present)
              ? (Some(Ast.EMatch(read(scanMark), concat(present, [a]), sp)) as Option<Expr>)
              : (None as Option<Expr>);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    return None as Option<Expr>;
  }
  throw new Error("non-exhaustive match");
};
const scanArray = (
  own: Own,
  flat: (a: MatchArm[]) => boolean,
  scrut: Expr,
  arms: MatchArm[],
  sp: SpanAt,
): Option<Expr> => {
  const $match = flatPipe(scrut);
  if (typeof $match === "object" && $match._tag === "ECall" && $match.args.length === 2) {
    const {
      fn,
      args: [i, xs],
      span: csp,
    } = $match as Extract<Expr, { _tag: "ECall" }>;
    if (isRef(i) && isRef(xs) && helperOf(own, fn) === "_Array_get") {
      return elementSwitch(
        (mark: string) => Ast.ECall(Ast.ERef(mark, csp), [i, xs], None as Option<string>, csp),
        flat,
        arms,
        None as Option<Expr>,
        [] as MatchArm[],
        sp,
      );
    }
  }
  return None as Option<Expr>;
};
const scanString = (own: Own, scrut: Expr, arms: MatchArm[], sp: SpanAt): Option<Expr> =>
  _Option_flatMap(
    (r: [Expr, Pattern]) => {
      const [read, none] = r;
      return _Option_map(
        (raw: MatchArm[]) => Ast.EMatch(read, raw, sp),
        rawArms(none, arms, None as Option<MatchArm>, [] as MatchArm[]),
      );
    },
    rawRead(own, scrut),
  );
const scanTail: <A>(own: Own, params: ({ name: string } & A)[], stmt: boolean, e: Expr) => Expr =
  _curry(4, <A>(own: Own, params: ({ name: string } & A)[], stmt: boolean, e: Expr) => {
    if (!hasRecur(e)) {
      return e;
    } else {
      const $match = e;
      switch ($match._tag) {
        case "ETernary": {
          const { cond: c, thenE: t, elseE: x, span: sp } = $match;
          return Ast.ETernary(
            c,
            scanTail(own, params, stmt, t),
            scanTail(own, params, stmt, x),
            sp,
          );
        }
        case "ELetIn": {
          const { name, nameSpan: nsp, annot, value, body, span: sp } = $match;
          return Ast.ELetIn(name, nsp, annot, value, scanTail(own, params, stmt, body), sp);
        }
        case "EDo": {
          const { exprs: es, span: sp } = $match;
          return Ast.EDo(
            concat(_Array_take(length(es) - 1, es), [scanTail(own, params, stmt, lastDoExpr(es))]),
            sp,
          );
        }
        case "EMatch": {
          const { scrutinee: scrut, arms, span: sp } = $match;
          const flat: (a: MatchArm[]) => boolean = (some) =>
            stmt && canStatementMatch(some, params);
          const scan: Expr = _Option_unwrapOr(
            e,
            _Option_orElse(scanArray(own, flat, scrut, arms, sp), scanString(own, scrut, arms, sp)),
          );
          return scanArms(own, params, stmt, scan);
        }
        default: {
          return e;
        }
      }
    }
  });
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
const extendBy = (xs: Expr, ys: Expr, sp: SpanAt): Expr => {
  const $match = ys;
  if (
    typeof $match === "object" &&
    $match._tag === "EArr" &&
    $match.elements.length === 1 &&
    typeof $match.elements[0] === "object" &&
    $match.elements[0]._tag === "SEExpr"
  ) {
    const {
      elements: [{ expr: y }],
    } = $match as Extract<Expr, { _tag: "EArr" }> & {
      elements: [Extract<Extract<Expr, { _tag: "EArr" }>["elements"][number], { _tag: "SEExpr" }>];
    };
    return Ast.ECall(Ast.ERef(appendMark, sp), [xs, y], None as Option<string>, sp);
  }
  return Ast.ECall(Ast.ERef(extendMark, sp), [xs, ys], None as Option<string>, sp);
};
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
const nextTail = (own: Own, path: string[], held: Map<string, string[]>, e: Expr): Option<Expr> => {
  if (eq(heldPath(held, e), Some(path) as Option<string[]>)) {
    return Some(e) as Option<Expr>;
  } else {
    const $match = path;
    if ($match.length === 0) {
      return nextColl(own, held, e);
    }
    if ($match.length >= 1) {
      const [f, ...rest] = $match;
      const $match$ = e;
      switch ($match$._tag) {
        case "ETuple": {
          const { elements: es, span: sp } = $match$;
          return _Option_map(
            (done: Expr[]) => Ast.ETuple(done, sp),
            _Option_flatMap(
              (k: number) => ownedAt(own, held, k, es, (x: Expr) => nextValue(own, rest, held, x)),
              _Array_find((k: number) => show(k) === f, _Array_range(0, length(es))),
            ),
          );
        }
        case "ERecord": {
          const { fields, spread, span: sp } = $match$;
          const same: boolean = _Option_exists(
            (s: Expr) => eq(heldPath(held, s), Some(path) as Option<string[]>),
            spread,
          );
          const values: Expr[] = map((x: Field) => x.value, fields);
          if (!same && _Option_exists((s: Expr) => !onlyReads(own, held, s), spread)) {
            return None as Option<Expr>;
          } else {
            const $match$$ = fieldAt(f, fields);
            switch ($match$$._tag) {
              case "Some": {
                const { value: k } = $match$$;
                return _Option_map(
                  (done: Expr[]) =>
                    Ast.ERecord(
                      _Array_flatMap(
                        (i: number) => {
                          const $match$$$ = _tuple(_Array_get(i, fields), _Array_get(i, done));
                          if (
                            typeof $match$$$[0] === "object" &&
                            $match$$$[0]._tag === "Some" &&
                            typeof $match$$$[1] === "object" &&
                            $match$$$[1]._tag === "Some"
                          ) {
                            const [{ value: x }, { value }] = $match$$$ as [
                              Extract<[Option<Field>, Option<Expr>][0], { _tag: "Some" }>,
                              Extract<[Option<Field>, Option<Expr>][1], { _tag: "Some" }>,
                            ];
                            return [{ ...x, value: value }];
                          }
                          return [] as Field[];
                        },
                        _Array_range(0, length(fields)),
                      ),
                      spread,
                      sp,
                    ),
                  ownedAt(own, held, k, values, (x: Expr) => nextValue(own, rest, held, x)),
                );
              }
              case "None": {
                return same && allOf((x: Expr) => onlyReads(own, held, x), values)
                  ? (Some(e) as Option<Expr>)
                  : (None as Option<Expr>);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
        }
        default: {
          return None as Option<Expr>;
        }
      }
    }
    throw new Error("non-exhaustive match");
  }
};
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
const keepsOrder = (own: Own, e: Expr, xs: Expr, ys: Expr): boolean => {
  const $match = flatPipe(e);
  if (typeof $match === "object" && $match._tag === "ECall") {
    const { fn } = $match;
    if (helperOf(own, fn) === "_Array_append") {
      return isStill(ys) || stillItems(own, xs);
    }
  }
  return true;
};
const stillItems = (own: Own, e: Expr): boolean => {
  const $match = appendOf(own, e);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [xs, ys],
    } = $match as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>;
    return isStill(ys) && stillItems(own, xs);
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return isStill(e);
  }
  throw new Error("non-exhaustive match");
};
const nextArray = (own: Own, held: Map<string, string[]>, e: Expr): Option<Expr> => {
  const $match = appendOf(own, e);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [xs, ys, sp],
    } = $match as Extract<Option<[Expr, Expr, SpanAt]>, { _tag: "Some" }>;
    if (onlyReads(own, held, ys)) {
      return isHeld(held, xs)
        ? (Some(extendBy(xs, ys, sp)) as Option<Expr>)
        : mentions(held, ys) || !keepsOrder(own, e, xs, ys)
          ? (None as Option<Expr>)
          : _Option_map((x: Expr) => extendBy(x, ys, sp), nextArray(own, held, xs));
    }
  }
  return None as Option<Expr>;
};
const isSpread: (item: SeqElem) => boolean = (item: SeqElem) => {
  const $match = item;
  switch ($match._tag) {
    case "SESpread": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isStill: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "EUnit") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "ENum") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "EBool") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "EStr") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "EArr") {
    const { elements: items } = $match;
    return !someOf(isSpread, items) && allOf(isStill, children(e));
  }
  if (typeof $match === "object" && $match._tag === "ETuple") {
    return allOf(isStill, children(e));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ERecord" &&
    typeof $match.spread === "object" &&
    $match.spread._tag === "None"
  ) {
    return allOf(isStill, children(e));
  }
  return false;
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
const foldsNative$ = (own: Own, init: Expr, xs: Expr): boolean =>
  isStill(init) || isStill(xs) || isEmptyColl(own, init);
/**
 * Can a fold read its array before its start value, as the native `reduce` does?
 * One of the two has to be still.
 */
export const foldsNative: _Curry<[own: Own, init: Expr, xs: Expr], boolean> = _curry(
  3,
  foldsNative$,
);
const ownFold = (own: Own, e: Expr): Expr => {
  const $match = flatPipe(e);
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 3 &&
    typeof $match.args[0] === "object" &&
    $match.args[0]._tag === "ELambda" &&
    $match.args[0].params.length === 2
  ) {
    const {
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
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      args: [
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ELambda" }>,
        Extract<Expr, { _tag: "ECall" }>["args"][number],
        Extract<Expr, { _tag: "ECall" }>["args"][number],
      ];
    };
    if (helperOf(own, fn) === "reduce") {
      const paths: string[][] = isEmptyColl(own, init) ? [[] as string[]] : ownPaths(init);
      const [next, owned] = reduce(
        _curry(2, (acc: [Expr, boolean], path: string[]) => {
          const [b, ,] = acc;
          return _Option_mapOr(
            acc,
            (b2: Expr) => _tuple(b2, true),
            _Option_flatMap(
              (held: Map<string, string[]>) =>
                someOf((n: string) => _Map_has(n, held), paramBinds(q))
                  ? (None as Option<Expr>)
                  : nextValue(own, path, held, b),
              holdBy(new Map<string, string[]>(), p, path),
            ),
          );
        }),
        _tuple(body, false),
        paths,
      );
      return owned
        ? Ast.ECall(
            foldsNative$(own, init, xs) ? Ast.ERef(foldMark, sp) : fn,
            [Ast.ELambda([p, q], next, lsp), init, xs],
            origin,
            sp,
          )
        : e;
    }
  }
  return e;
};
const rewriteLoops$ = (own: Own, stmts: Stmt[]): Stmt[] => {
  const given: (a: string, b: (a: Expr) => boolean, c: number, d: number) => boolean = (
    name: string,
    isNew: (a: Expr) => boolean,
    n: number,
    k: number,
  ) =>
    allOf((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: other, value, exported } = $match;
          return other === name ? !exported : givesNew(isNew, name, n, k, value);
        }
        case "SExpr": {
          const { value } = $match;
          return givesNew(isNew, name, n, k, value);
        }
        default: {
          return true;
        }
      }
    }, stmts);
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
            _curry(3, (isNew: (a: Expr) => boolean, n: number, k: number) =>
              given(name, isNew, n, k),
            ),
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return [args];
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ETernary") {
        const { thenE: t, elseE: x } = $loopMatch;
        return concat(tailRecurs(t), tailRecurs(x));
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELetIn") {
        const { body } = $loopMatch;
        e = body;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EDo") {
        const { exprs: es } = $loopMatch;
        e = lastDoExpr(es);
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EMatch") {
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
 * Does each `recur` of the loop only write to parameter `k`? Its binding is then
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
