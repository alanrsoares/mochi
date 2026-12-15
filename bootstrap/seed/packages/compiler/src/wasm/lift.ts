import type {
  Expr,
  Field,
  LamParam,
  LoopParam,
  MatchArm,
  PatField,
  Pattern,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";

/**
 * A lifted lambda: its name, its new top-level `let` and its curried type,
 * captures first.
 */
export type Lifted = { name: string; stmt: Stmt; ty: Ty };
export type LiftSt = { next: number; out: Lifted[] };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_reverse,
  _List_concat,
  _Map_get,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _curry,
  _done,
  _keyOf,
  _list,
  _recur,
  _setAdd,
  _tuple,
  add,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";

/**
 * The span table's key for a node.
 */
export const spanKey: (sp: SpanAt) => string = (sp: SpanAt) => `${show(sp.start)}:${show(sp.end)}`;
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return Some(name) as Option<string>;
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramName(inner);
    }
    default: {
      return None as Option<string>;
    }
  }
};
const paramNames: (params: LamParam[]) => string[] = (params: LamParam[]) =>
  _Array_flatMap(
    (p: LamParam) => _Option_mapOr([] as string[], (n: string) => [n], paramName(p)),
    params,
  );
const addAll: <A>(names: A[], set: Set<A>) => Set<A> = _curry(2, <A>(names: A[], set: Set<A>) =>
  reduce(
    _curry(2, (acc: Set<A>, n: A) => _Set_add(n, acc)),
    set,
    names,
  ),
);
const patNames: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat([name], patNames(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap(patNames, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap((f: PatField) => patNames(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap(patNames, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patNames, ps), _Option_mapOr([] as string[], patNames, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patNames, ps), _Option_mapOr([] as string[], patNames, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([] as string[], patNames, _Array_head(alts));
    }
    default: {
      return [] as string[];
    }
  }
};
const freeRefs = (e: Expr, bound: Set<string>): [string, SpanAt][] => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name, span: sp } = $match;
      return _Set_has(name, bound) ? ([] as [string, SpanAt][]) : [_tuple(name, sp)];
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return concat(
        _Option_isSome(origin) ? ([] as [string, SpanAt][]) : freeRefs(fn, bound),
        _Array_flatMap((a: Expr) => freeRefs(a, bound), args),
      );
    }
    case "ELambda": {
      const { params, body } = $match;
      return freeRefs(body, addAll(paramNames(params), bound));
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return concat(freeRefs(value, bound), freeRefs(body, _Set_add(name, bound)));
    }
    case "EPipe": {
      const { left, right } = $match;
      return concat(freeRefs(left, bound), freeRefs(right, bound));
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f } = $match;
      return concat(concat(freeRefs(c, bound), freeRefs(t, bound)), freeRefs(f, bound));
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat(
        freeRefs(scrut, bound),
        _Array_flatMap((arm: MatchArm) => {
          const inner: Set<string> = addAll(patNames(arm.pattern), bound);
          return concat(
            _Option_mapOr([] as [string, SpanAt][], (g: Expr) => freeRefs(g, inner), arm.guard),
            freeRefs(arm.body, inner),
          );
        }, arms),
      );
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return concat(
        _Array_flatMap((f: Field) => freeRefs(f.value, bound), fields),
        _Option_mapOr([] as [string, SpanAt][], (s: Expr) => freeRefs(s, bound), spread),
      );
    }
    case "EField": {
      const { target } = $match;
      return freeRefs(target, bound);
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat(
        _Array_flatMap((p: LoopParam) => freeRefs(p.init, bound), params),
        freeRefs(
          body,
          addAll(
            map((p: LoopParam) => p.name, params),
            bound,
          ),
        ),
      );
    }
    case "ERecur": {
      const { args } = $match;
      return _Array_flatMap((a: Expr) => freeRefs(a, bound), args);
    }
    case "ETuple": {
      const { elements: es } = $match;
      return _Array_flatMap((a: Expr) => freeRefs(a, bound), es);
    }
    case "EDo": {
      const { exprs: es } = $match;
      return _Array_flatMap((a: Expr) => freeRefs(a, bound), es);
    }
    default: {
      return [] as [string, SpanAt][];
    }
  }
};
const zipWith: <A, B, C>(f: (a: A, b: B) => C, xs: A[], ys: B[]) => C[] = _curry(
  3,
  <A, B, C>(f: (a: A, b: B) => C, xs: A[], ys: B[]) => {
    let i: number = 0;
    let acc = [] as C[];
    while (true) {
      const _step = ((_v) =>
        _v[0]._tag === "Some" && _v[1]._tag === "Some"
          ? (([{ value: x }, { value: y }]) => _recur(i + 1, concat(acc, [f(x, y)])))(
              _v as [
                Extract<[Option<A>, Option<B>][0], { _tag: "Some" }>,
                Extract<[Option<A>, Option<B>][1], { _tag: "Some" }>,
              ],
            )
          : _done(acc))(_tuple(_Array_get(i, xs), _Array_get(i, ys)));
      if (_step._tag === "recur") {
        [i, acc] = _step.args;
        continue;
      }
      return _step.value;
    }
  },
);
const firstRefs: <A, B>(refs: [A, B][]) => [A, B][] = <A, B>(refs: [A, B][]) =>
  reduce(
    _curry(2, (acc: [A, B][], r: [A, B]) =>
      (([n, ,]: [A, B]) =>
        _Option_isSome(_Array_find((x: [A, B]) => (([m, ,]: [A, B]) => eq(m, n))(x), acc))
          ? acc
          : concat(acc, [r]))(r),
    ),
    [] as [A, B][],
    refs,
  );
const liftAll = (
  es: Expr[],
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr[], LiftSt] =>
  reduce(
    _curry(2, (acc: [Expr[], LiftSt], e: Expr) =>
      (([done, s]: [Expr[], LiftSt]) =>
        (([e2, s2]: [Expr, LiftSt]) => _tuple(concat(done, [e2]), s2))(
          lift(e, locals, owner, tys, s),
        ))(acc),
    ),
    _tuple([] as Expr[], st),
    es,
  );
const liftOpt = (
  o: Option<Expr>,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Option<Expr>, LiftSt] =>
  _Option_match(
    o,
    () => _tuple(None as Option<Expr>, st),
    (e) =>
      (([e2, s2]: [Expr, LiftSt]) => _tuple(Some(e2) as Option<Expr>, s2))(
        lift(e, locals, owner, tys, st),
      ),
  );
const liftLambda = (
  e: Expr,
  params: LamParam[],
  body: Expr,
  sp: SpanAt,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr, LiftSt] => {
  const names: string[] = paramNames(params);
  const caps: [string, SpanAt][] = filter(
    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => _Set_has(n, locals))(r),
    firstRefs(freeRefs(body, _Set_fromArray(names))),
  );
  const capNames: string[] = map(
    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
    caps,
  );
  const capTys: Ty[] = _Array_flatMap(
    (r: [string, SpanAt]) =>
      (([, s]: [string, SpanAt]) =>
        _Option_mapOr([] as Ty[], (t: Ty) => [t], _Map_get(spanKey(s), tys)))(r),
    caps,
  );
  return ((_v) =>
    _v._tag === "Some" &&
    (({ value: lamTy }) => eq(length(names), length(params)) && eq(length(capTys), length(caps)))(
      _v,
    )
      ? (({ value: lamTy }) =>
          (([body2, st2]: [Expr, LiftSt]) => {
            const name: string = `${owner}$lam${show(st2.next)}`;
            const ty: Ty = reduce(
              _curry(2, (acc: Ty, t: Ty) => Types.TyFn(t, acc)),
              lamTy,
              _Array_reverse(capTys),
            );
            const stmt: Stmt = Ast.SLet(
              name,
              sp,
              None as Option<TypeExpr>,
              Ast.ELambda(
                concat(
                  map((n: string) => Ast.LPName(n, None as Option<TypeExpr>), capNames),
                  params,
                ),
                body2,
                sp,
              ),
              false,
              None as Option<string>,
              sp,
            );
            const replaced: Expr =
              length(caps) === 0
                ? Ast.ERef(name, sp)
                : Ast.ECall(
                    Ast.ERef(name, sp),
                    map((n: string) => Ast.ERef(n, sp), capNames),
                    None as Option<string>,
                    sp,
                  );
            return _tuple(replaced, {
              next: st2.next + 1,
              out: concat(st2.out, [{ name: name, stmt: stmt, ty: ty }]),
            });
          })(lift(body, _Set_fromArray(concat(capNames, names)), owner, tys, st)))(_v)
      : _tuple(e, st))(_Map_get(spanKey(sp), tys));
};
const lift = (
  e: Expr,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr, LiftSt] => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return liftLambda(e, params, body, sp, locals, owner, tys, st);
    }
    case "ECall": {
      const { fn, args, origin, span: sp } = $match;
      return (([fn2, s1]: [Expr, LiftSt]) =>
        (([args2, s2]: [Expr[], LiftSt]) => _tuple(Ast.ECall(fn2, args2, origin, sp), s2))(
          liftAll(args, locals, owner, tys, s1),
        ))(lift(fn, locals, owner, tys, st));
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return (([v2, s1]: [Expr, LiftSt]) =>
        (([b2, s2]: [Expr, LiftSt]) => _tuple(Ast.ELetIn(name, ns, annot, v2, b2, sp), s2))(
          lift(body, _Set_add(name, locals), owner, tys, s1),
        ))(lift(value, locals, owner, tys, st));
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return (([l2, s1]: [Expr, LiftSt]) =>
        (([r2, s2]: [Expr, LiftSt]) => _tuple(Ast.EPipe(l2, r2, fast, sp), s2))(
          lift(right, locals, owner, tys, s1),
        ))(lift(left, locals, owner, tys, st));
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f, span: sp } = $match;
      return (([xs, s]: [Expr[], LiftSt]) =>
        ((_v) =>
          _v.length === 3
            ? (([c2, t2, f2]) => _tuple(Ast.ETernary(c2, t2, f2, sp), s))(_v)
            : _tuple(e, st))(xs))(liftAll([c, t, f], locals, owner, tys, st));
    }
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return (([s2, st1]: [Expr, LiftSt]) =>
        (([arms2, st2]: [MatchArm[], LiftSt]) => _tuple(Ast.EMatch(s2, arms2, sp), st2))(
          reduce(
            _curry(2, (acc: [MatchArm[], LiftSt], arm: MatchArm) =>
              (([done, s]: [MatchArm[], LiftSt]) => {
                const inner: Set<string> = addAll(patNames(arm.pattern), locals);
                return (([g2, sg]: [Option<Expr>, LiftSt]) =>
                  (([b2, sb]: [Expr, LiftSt]) =>
                    _tuple(concat(done, [{ pattern: arm.pattern, guard: g2, body: b2 }]), sb))(
                    lift(arm.body, inner, owner, tys, sg),
                  ))(liftOpt(arm.guard, inner, owner, tys, s));
              })(acc),
            ),
            _tuple([] as MatchArm[], st1),
            arms,
          ),
        ))(lift(scrut, locals, owner, tys, st));
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return (([vs, s1]: [Expr[], LiftSt]) =>
        (([sp2, s2]: [Option<Expr>, LiftSt]) => {
          const fields2: Field[] = zipWith(
            _curry(2, (f: Field, v: Expr) => ({ ...f, value: v })),
            fields,
            vs,
          );
          return _tuple(Ast.ERecord(fields2, sp2, sp), s2);
        })(liftOpt(spread, locals, owner, tys, s1)))(
        liftAll(
          map((f: Field) => f.value, fields),
          locals,
          owner,
          tys,
          st,
        ),
      );
    }
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return (([t2, s]: [Expr, LiftSt]) => _tuple(Ast.EField(t2, name, optional, sp), s))(
        lift(target, locals, owner, tys, st),
      );
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return (([inits, s1]: [Expr[], LiftSt]) => {
        const params2: LoopParam[] = zipWith(
          _curry(2, (p: LoopParam, v: Expr) => ({ ...p, init: v })),
          params,
          inits,
        );
        return (([b2, s2]: [Expr, LiftSt]) => _tuple(Ast.ELoop(params2, b2, sp), s2))(
          lift(
            body,
            addAll(
              map((p: LoopParam) => p.name, params),
              locals,
            ),
            owner,
            tys,
            s1,
          ),
        );
      })(
        liftAll(
          map((p: LoopParam) => p.init, params),
          locals,
          owner,
          tys,
          st,
        ),
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return (([args2, s]: [Expr[], LiftSt]) => _tuple(Ast.ERecur(args2, sp), s))(
        liftAll(args, locals, owner, tys, st),
      );
    }
    default: {
      return _tuple(e, st);
    }
  }
};
const liftProgram$ = (stmts: Stmt[], tys: Map<string, Ty>): { stmts: Stmt[]; lifted: Lifted[] } =>
  ((r: [Stmt[], LiftSt]) =>
    (([done, st]: [Stmt[], LiftSt]) => ({ stmts: done, lifted: st.out }))(r))(
    reduce(
      _curry(2, (acc: [Stmt[], LiftSt], s: Stmt) =>
        (([done, st]: [Stmt[], LiftSt]) =>
          ((_v) =>
            _v._tag === "SLet" && _v.value._tag === "ELambda"
              ? (({
                  name,
                  nameSpan: ns,
                  annot,
                  value: { params, body, span: lsp },
                  exported,
                  doc,
                  span: sp,
                }) =>
                  (([b2, st2]: [Expr, LiftSt]) =>
                    _tuple(
                      concat(done, [
                        Ast.SLet(name, ns, annot, Ast.ELambda(params, b2, lsp), exported, doc, sp),
                      ]),
                      st2,
                    ))(lift(body, _Set_fromArray(paramNames(params)), name, tys, st)))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : ((other) => _tuple(concat(done, [other]), st))(_v))(s))(acc),
      ),
      _tuple([] as Stmt[], { next: 0, out: [] as Lifted[] }),
      stmts,
    ),
  );
/**
 * The program with every inner lambda of a top-level function lifted, and
 * the lifted functions, in order. `tys` maps `spanKey`s to inferred types.
 */
export const liftProgram: _Curry<
  [stmts: Stmt[], tys: Map<string, Ty>],
  { stmts: Stmt[]; lifted: Lifted[] }
> = _curry(2, liftProgram$);
const children: (e: Expr) => Expr[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return concat(_Option_isSome(origin) ? ([] as Expr[]) : [fn], args);
    }
    case "ELambda": {
      const { body } = $match;
      return [body];
    }
    case "ELetIn": {
      const { value, body } = $match;
      return [value, body];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [left, right];
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f } = $match;
      return [c, t, f];
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat(
        [scrut],
        _Array_flatMap(
          (arm: MatchArm) =>
            concat(
              _Option_mapOr([] as Expr[], (g: Expr) => [g], arm.guard),
              [arm.body],
            ),
          arms,
        ),
      );
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return concat(
        map((f: Field) => f.value, fields),
        _Option_mapOr([] as Expr[], (s: Expr) => [s], spread),
      );
    }
    case "EField": {
      const { target } = $match;
      return [target];
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat(
        map((p: LoopParam) => p.init, params),
        [body],
      );
    }
    case "ERecur": {
      const { args } = $match;
      return args;
    }
    case "ETuple": {
      const { elements: es } = $match;
      return es;
    }
    case "EDo": {
      const { exprs: es } = $match;
      return es;
    }
    default: {
      return [] as Expr[];
    }
  }
};
/**
 * Every use of a name in an expression, with the number of arguments it is
 * called with, or -1 where it is used as a value. Locals that shadow a
 * top-level name count too, which only makes a closure stub that goes unused.
 */
export const uses: (e: Expr) => [string, number][] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name }) => [_tuple(name, -1)])(_v)
      : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
        ? (({ fn: { name }, args }) =>
            concat([_tuple(name, length(args))], _Array_flatMap(uses, args)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
        : _v._tag === "EPipe" && _v.right._tag === "ERef"
          ? (({ left, right: { name } }) => concat([_tuple(name, 1)], uses(left)))(
              _v as Extract<Expr, { _tag: "EPipe" }> & {
                right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
              },
            )
          : _v._tag === "EPipe" &&
              _v.right._tag === "ECall" &&
              _v.right.fn._tag === "ERef" &&
              _v.right.origin._tag === "None"
            ? (({
                left,
                right: {
                  fn: { name },
                  args,
                },
              }) =>
                concat(
                  concat([_tuple(name, length(args) + 1)], uses(left)),
                  _Array_flatMap(uses, args),
                ))(
                _v as Extract<Expr, { _tag: "EPipe" }> & {
                  right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
                    fn: Extract<
                      Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
                      { _tag: "ERef" }
                    >;
                    origin: Extract<
                      Extract<
                        Extract<Expr, { _tag: "EPipe" }>["right"],
                        { _tag: "ECall" }
                      >["origin"],
                      { _tag: "None" }
                    >;
                  };
                },
              )
            : _Array_flatMap(uses, children(e)))(e);
