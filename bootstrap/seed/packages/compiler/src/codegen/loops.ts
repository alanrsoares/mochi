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
} from "../ast/ast";
import type { SpanAt } from "../infer/types";

/**
 * A loop-tail switch that cannot be a statement: an expression whose arms
 * yield `_recur(…)` / `_done(…)` steps. `always`: no arm leaves the loop.
 */
export type LoopStep = { body: Expr; always: boolean };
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
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_range,
  _Array_take,
  _List_concat,
  _Map_get,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _curry,
  _keyOf,
  _list,
  _setAdd,
  _tuple,
  concat,
  eq,
  identity,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { hasPipeHole, pipeAsCall } from "../ast/pipe";
import { children, mapChildren, slotExpr } from "../ast/walk";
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
const canStatementMatch: <A, B, C>(
  arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
  params: ({ name: string } & C)[],
) => boolean = _curry(
  2,
  <A, B, C>(
    arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
    params: ({ name: string } & C)[],
  ) =>
    allOf(
      (a: { guard: Option<A>; pattern: Pattern } & B) =>
        _Option_isNone(a.guard) && loopPatternSafe(a.pattern, params),
      arms,
    ),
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
const wrapStepTails = (e: Expr, sp: SpanAt): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      return e;
    }
    case "ETernary": {
      const { cond, thenE, elseE, span: tsp } = $match;
      return Ast.ETernary(cond, wrapStepTails(thenE, sp), wrapStepTails(elseE, sp), tsp);
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: lsp } = $match;
      return Ast.ELetIn(name, nameSpan, annot, value, wrapStepTails(body, sp), lsp);
    }
    case "EDo": {
      const { exprs, span: dsp } = $match;
      return Ast.EDo(wrapDoStepTail(exprs, sp), dsp);
    }
    case "EMatch": {
      const { scrutinee, arms, span: msp } = $match;
      return Ast.EMatch(
        scrutinee,
        map(
          (a: MatchArm) => ({
            pattern: a.pattern,
            guard: a.guard,
            body: wrapStepTails(a.body, sp),
          }),
          arms,
        ),
        msp,
      );
    }
    default: {
      return Ast.ECall(Ast.ERef("_done", sp), [e], None as Option<string>, sp);
    }
  }
};
const wrapDoStepTail = (exprs: Expr[], sp: SpanAt): Expr[] =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => [wrapStepTails(last, sp)])(_v)
      : _v.length >= 1
        ? (([first, ...rest]) => [first, ...wrapDoStepTail(rest, sp)])(_v)
        : _v.length === 0
          ? ([] as Expr[])
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);

/**
 * The step form of the switch `e`, or `None` when its arms are statements.
 */
export const loopStep: <A, B, C>(
  e: Expr,
  arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
  sp: SpanAt,
  params: ({ name: string } & C)[],
) => Option<LoopStep> = _curry(
  4,
  <A, B, C>(
    e: Expr,
    arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
    sp: SpanAt,
    params: ({ name: string } & C)[],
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
                ((last: number) =>
                  _Option_match(
                    _Array_get(last, es),
                    () => _tuple(e, false),
                    (x) =>
                      (([x2, a]: [Expr, boolean]) =>
                        _tuple(Ast.EDo(concat(_Array_take(last, es), [x2]), sp), a))(
                        toRecur(f, ps, x),
                      ),
                  ))(length(es) - 1))(_v)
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
const tailLoop = (f: string, lam: Expr): Expr => {
  const $match = lam;
  switch ($match._tag) {
    case "ELambda": {
      const { params: ps, body, span: sp } = $match;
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
                return found && !loopNeedsStep(b2, params)
                  ? Ast.ELambda(ps, Ast.ELoop(params, b2, sp), sp)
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
const arrayReads: Map<string, number> = new Map([
  ["length", 1],
  ["_Array_head", 1],
  ["_Array_get", 2],
  ["_Array_contains", 2],
]);
const isName = (n: string, e: Expr): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: m } = $match;
      return m === n;
    }
    default: {
      return false;
    }
  }
};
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
const helperOf = (ns: Map<string, Map<string, string>>, fn: Expr): string =>
  ((_v) =>
    _v._tag === "EField" && _v.target._tag === "ERef"
      ? (({ target: { name: target }, name: member }) =>
          _Option_unwrapOr("", _Option_flatMap(_Map_get(member), _Map_get(target, ns))))(
          _v as Extract<Expr, { _tag: "EField" }> & {
            target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
          },
        )
      : "")(fn);
const mentions = (n: string, e: Expr): boolean => capturesAny([n], true, e);
const onlyReads = (ns: Map<string, Map<string, string>>, n: string, e: Expr): boolean =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: m }) => m !== n)(_v)
      : _v._tag === "ELambda"
        ? !mentions(n, e)
        : _v._tag === "ELetBind"
          ? !mentions(n, e)
          : _v._tag === "EList"
            ? !mentions(n, e)
            : _v._tag === "ELoop"
              ? !mentions(n, e)
              : _v._tag === "ECall" &&
                  (({ fn, args }) =>
                    eq(
                      _Map_get(helperOf(ns, fn), arrayReads),
                      Some(length(args)) as Option<number>,
                    ))(_v)
                ? (({ fn, args }) => allOf((a: Expr) => isName(n, a) || onlyReads(ns, n, a), args))(
                    _v,
                  )
                : ((other) => allOf((x: Expr) => onlyReads(ns, n, x), children(other)))(_v))(
    flatPipe(e),
  );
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
const ownedArg = (ns: Map<string, Map<string, string>>, n: string, e: Expr): Option<Expr> => {
  const grown: Option<Expr> = ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 2 &&
    (({ fn, args: [x, xs], span: sp }) => isName(n, xs) && helperOf(ns, fn) === "_Array_append")(
      _v as Extract<Expr, { _tag: "ECall" }>,
    )
      ? (({ fn, args: [x, xs], span: sp }) =>
          Some(growBy(Ast.EArr([Ast.SEExpr(x)], sp), sp)) as Option<Expr>)(
          _v as Extract<Expr, { _tag: "ECall" }>,
        )
      : _v._tag === "ECall" &&
          _v.fn._tag === "ERef" &&
          _v.fn.name === "concat" &&
          _v.args.length === 2 &&
          _v.origin._tag === "Some" &&
          _v.origin.value === "op" &&
          (({ args: [xs, ys], span: sp }) => isName(n, xs))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
            },
          )
        ? (({ args: [xs, ys], span: sp }) => Some(growBy(ys, sp)) as Option<Expr>)(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
            },
          )
        : _v._tag === "EArr" &&
            _v.elements.length >= 1 &&
            _v.elements[0]._tag === "SESpread" &&
            (({ elements: [{ expr: xs }, ...rest], span: sp }) => isName(n, xs))(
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
          ? (({ elements: [{ expr: xs }, ...rest], span: sp }) =>
              Some(growBy(Ast.EArr(rest, sp), sp)) as Option<Expr>)(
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
          : _v._tag === "EArr"
            ? (Some(e) as Option<Expr>)
            : (None as Option<Expr>))(flatPipe(e));
  return isName(n, e)
    ? (Some(e) as Option<Expr>)
    : _Option_flatMap(
        (g: Expr) => (onlyReads(ns, n, g) ? (Some(g) as Option<Expr>) : (None as Option<Expr>)),
        grown,
      );
};
const ownedRecur = (
  ns: Map<string, Map<string, string>>,
  k: number,
  n: string,
  args: Expr[],
): Option<Expr[]> => {
  const before: Expr[] = _Array_take(k, args);
  const after: Expr[] = _Array_drop(k + 1, args);
  return !allOf((x: Expr) => onlyReads(ns, n, x), concat(before, after))
    ? (None as Option<Expr[]>)
    : _Option_flatMap(
        (a: Expr) =>
          _Option_isSome(growOf(a)) && someOf((x: Expr) => mentions(n, x), after)
            ? (None as Option<Expr[]>)
            : (Some(concat(concat(before, [a]), after)) as Option<Expr[]>),
        _Option_flatMap((a: Expr) => ownedArg(ns, n, a), _Array_get(k, args)),
      );
};
const ownedTail = (
  ns: Map<string, Map<string, string>>,
  k: number,
  n: string,
  e: Expr,
): Option<Expr> =>
  !hasRecur(e)
    ? (Some(e) as Option<Expr>)
    : ((_v) =>
        _v._tag === "ERecur"
          ? (({ args, span: sp }) =>
              _Option_map((as2: Expr[]) => Ast.ERecur(as2, sp), ownedRecur(ns, k, n, args)))(_v)
          : _v._tag === "ETernary" &&
              (({ cond: c, thenE: t, elseE: x, span: sp }) => onlyReads(ns, n, c))(_v)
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
                  _tuple(ownedTail(ns, k, n, t), ownedTail(ns, k, n, x)),
                ))(_v)
            : _v._tag === "ELetIn" &&
                (({ name, nameSpan: nsp, annot, value, body, span: sp }) =>
                  name !== n && onlyReads(ns, n, value))(_v)
              ? (({ name, nameSpan: nsp, annot, value, body, span: sp }) =>
                  _Option_map(
                    (b: Expr) => Ast.ELetIn(name, nsp, annot, value, b, sp),
                    ownedTail(ns, k, n, body),
                  ))(_v)
              : _v._tag === "EDo"
                ? (({ exprs: es, span: sp }) =>
                    ((last: number) =>
                      ((steps: Expr[]) =>
                        allOf((x: Expr) => onlyReads(ns, n, x), steps)
                          ? _Option_map(
                              (x: Expr) => Ast.EDo(concat(steps, [x]), sp),
                              ownedTail(ns, k, n, lastDoExpr(es)),
                            )
                          : (None as Option<Expr>))(_Array_take(last, es)))(length(es) - 1))(_v)
                : _v._tag === "EMatch" &&
                    (({ scrutinee: scrut, arms, span: sp }) => onlyReads(ns, n, scrut))(_v)
                  ? (({ scrutinee: scrut, arms, span: sp }) =>
                      ((done: MatchArm[]) =>
                        length(done) === length(arms)
                          ? (Some(Ast.EMatch(scrut, done, sp)) as Option<Expr>)
                          : (None as Option<Expr>))(
                        _Array_flatMap(
                          (arm: MatchArm) =>
                            _Option_mapOr(
                              [] as MatchArm[],
                              (a: MatchArm) => [a],
                              ownedArm(ns, k, n, arm),
                            ),
                          arms,
                        ),
                      ))(_v)
                  : (None as Option<Expr>))(e);
const ownedArm = (
  ns: Map<string, Map<string, string>>,
  k: number,
  n: string,
  arm: MatchArm,
): Option<MatchArm> =>
  _Array_contains(n, boundIn(arm.pattern)) ||
  _Option_exists((g: Expr) => !onlyReads(ns, n, g), arm.guard)
    ? (None as Option<MatchArm>)
    : _Option_map((b: Expr) => ({ ...arm, body: b }), ownedTail(ns, k, n, arm.body));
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
  ns: Map<string, Map<string, string>>,
  params: ({ name: string; init: Expr } & A)[],
  body: Expr,
) => Expr = _curry(
  3,
  <A>(
    ns: Map<string, Map<string, string>>,
    params: ({ name: string; init: Expr } & A)[],
    body: Expr,
  ) =>
    loopNeedsStep(body, params)
      ? body
      : reduce(
          _curry(2, (b: Expr, k: number) =>
            ((_v) =>
              _v._tag === "Some" && (({ value: p }) => isArrayLit(p.init))(_v)
                ? (({ value: p }) => _Option_unwrapOr(b, ownedTail(ns, k, p.name, b)))(_v)
                : b)(_Array_get(k, params)),
          ),
          body,
          _Array_range(0, length(params)),
        ),
);
const loopsIn = (ns: Map<string, Map<string, string>>, e: Expr): Expr => {
  const $match = mapChildren(e, (x: Expr) => loopsIn(ns, x));
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan: nsp, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, nsp, annot, tailLoop(name, value), body, sp);
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(params, ownLoop(ns, params, body), sp);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const rewriteLoops$ = (ns: Map<string, Map<string, string>>, stmts: Stmt[]): Stmt[] =>
  map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(name, nsp, annot, tailLoop(name, loopsIn(ns, value)), exported, doc, sp);
      }
      case "SExpr": {
        const { value, span: sp } = $match;
        return Ast.SExpr(loopsIn(ns, value), sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
/**
 * The statements with self tail calls as loops, and with the arrays that a loop
 * owns grown in place. `ns`: the prelude helper of each `Ns.member`.
 */
export const rewriteLoops: _Curry<[ns: Map<string, Map<string, string>>, stmts: Stmt[]], Stmt[]> =
  _curry(2, rewriteLoops$);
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
