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
 * How a loop holds its state.
 * - `identity`: the state is the enclosing arrow's own parameters.
 * - `snapshot`: a closure in the body names a parameter, so the state takes
 *   synthetic names and each iteration binds the parameters as `const`s: the
 *   closure keeps the value of its own iteration (docs/semantics.md).
 * - `outer`: an init names a parameter, which a `let` would read from the new
 *   binding, so the inits become the arguments of an arrow (ADR 0200).
 */
export type LoopState = { identity: boolean; snapshot: boolean; outer: boolean };

import type { Option } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_take,
  _List_concat,
  _Option_isNone,
  _Option_mapOr,
  _Option_match,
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
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { allOf, someOf } from "./pattern";
import { mapKids } from "../infer/infer";
const seqElemExpr: (el: SeqElem) => Expr = (el: SeqElem) => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return e;
    }
    case "SESpread": {
      const { expr: e } = $match;
      return e;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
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
        return someOf((el: SeqElem) => hasRecur(seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(seqElemExpr(el)), elements);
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
        return someOf((el: SeqElem) => capturesAny(names, inLam, seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, true, seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, seqElemExpr(el)), elements);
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
const tailLoopsIn: (e: Expr) => Expr = (e: Expr) => {
  const $match = mapKids(e, tailLoopsIn);
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, ns, annot, tailLoop(name, value), body, sp);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
export const tailLoops: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) =>
  map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan: ns, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(name, ns, annot, tailLoop(name, tailLoopsIn(value)), exported, doc, sp);
      }
      case "SExpr": {
        const { value, span: sp } = $match;
        return Ast.SExpr(tailLoopsIn(value), sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
const identityLoop: <A>(params: ({ init: Expr; name: string; nameSpan: SpanAt } & A)[]) => boolean =
  <A>(params: ({ init: Expr; name: string; nameSpan: SpanAt } & A)[]) =>
    allOf((p: { init: Expr; name: string; nameSpan: SpanAt } & A) => {
      const $match = p.init;
      switch ($match._tag) {
        case "ERef": {
          const { name: n, span: sp } = $match;
          return n === p.name && eq(sp, p.nameSpan);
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
