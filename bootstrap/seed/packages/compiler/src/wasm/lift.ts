import type { Expr, LamParam, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";

/**
 * A lifted lambda: its name, its new top-level `let`, its curried type,
 * captures first, and the span table of the function it comes from.
 */
export type Lifted = { name: string; stmt: Stmt; ty: Ty; tys: Map<string, Ty> };
/**
 * A statement with the span table of its function, which maps `spanKey`s
 * to inferred types.
 */
export type LiftItem = { stmt: Stmt; tys: Map<string, Ty> };
export type LiftOwner = { owner: string; tys: Map<string, Ty> };
export type LiftSt = { next: number; out: Lifted[] };

import type { Option } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_find,
  _Array_flatMap,
  _Array_head,
  _Array_range,
  _Array_reverse,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _curry,
  _keyOf,
  _list,
  _setAdd,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { spanKey } from "../ast/spans";
import { mapChildren, withChildren } from "../ast/walk";
import {
  bindAll,
  freeRefs,
  groupLambda,
  localGroup,
  mapScoped,
  paramBinds,
  scopedChildren,
  unbindAll,
  withGroup,
} from "../ast/names";
import * as Types from "../infer/types";
import { zipPairs } from "./code";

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
const callLifted = (e: Expr, renames: Map<string, string>, caps: Expr[]): Expr =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: n, span: sp }) =>
          _Option_match(
            _Map_get(n, renames),
            () => e,
            (l) =>
              length(caps) === 0
                ? Ast.ERef(l, sp)
                : Ast.ECall(Ast.ERef(l, sp), caps, None as Option<string>, sp),
          ))(_v)
      : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
        ? (({ fn: { name: n, span: nsp }, args, span: sp }) =>
            ((args2: Expr[]) => {
              const $match = _Map_get(n, renames);
              switch ($match._tag) {
                case "Some": {
                  const { value: l } = $match;
                  return Ast.ECall(
                    Ast.ERef(l, nsp),
                    concat(caps, args2),
                    None as Option<string>,
                    sp,
                  );
                }
                case "None": {
                  return Ast.ECall(Ast.ERef(n, nsp), args2, None as Option<string>, sp);
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            })(map((a: Expr) => callLifted(a, renames, caps), args)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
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
              const inner: Map<string, string> = unbindAll(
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
                renames,
              );
              return withGroup(
                group,
                map(
                  (g: {
                    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                    name: string;
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    sp: SpanAt;
                  }) => callLifted(groupLambda(g), inner, caps),
                  group,
                ),
                callLifted(rest, inner, caps),
              );
            })(localGroup(e))
          : mapScoped(
              e,
              _curry(2, (x: Expr, names: string[]) =>
                callLifted(x, unbindAll(names, renames), caps),
              ),
            ))(e);
const renameAt = (e: Expr, at: Map<string, string>): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n, span: sp } = $match;
      return _Option_mapOr(e, (m: string) => Ast.ERef(m, sp), _Map_get(`${n}@${spanKey(sp)}`, at));
    }
    default: {
      return mapChildren(e, (x: Expr) => renameAt(x, at));
    }
  }
};
const capName: (n: string) => string = (n: string) => `${n}#cap`;
const paramNames: (a: LamParam[]) => string[] = _Array_flatMap(paramBinds);
const liftFns = (
  fns: { params: LamParam[]; body: Expr; sp: SpanAt }[],
  group: string[],
  locals: Set<string>,
  o: LiftOwner,
  st: LiftSt,
): Option<{ values: Expr[]; st: LiftSt }> => {
  const refsIn: (a: LamParam[], b: Expr) => [string, SpanAt][] = _curry(
    2,
    (params: LamParam[], body: Expr) =>
      freeRefs(body, _Set_fromArray(concat(group, paramNames(params)))),
  );
  const caps: [string, SpanAt][] = filter(
    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => _Set_has(n, locals))(r),
    firstRefs(
      _Array_flatMap(
        (f: { params: LamParam[]; body: Expr; sp: SpanAt }) => refsIn(f.params, f.body),
        fns,
      ),
    ),
  );
  const capNames: string[] = map(
    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
    caps,
  );
  const capParams: string[] = map(capName, capNames);
  const capRefs: Expr[] = map(
    (r: [string, SpanAt]) => (([n, s]: [string, SpanAt]) => Ast.ERef(capName(n), s))(r),
    caps,
  );
  const tyAt: (a: SpanAt) => Ty[] = (sp: SpanAt) =>
    _Option_mapOr([] as Ty[], (t: Ty) => [t], _Map_get(spanKey(sp), o.tys));
  const capTys: Ty[] = _Array_flatMap(
    (r: [string, SpanAt]) => (([, s]: [string, SpanAt]) => tyAt(s))(r),
    caps,
  );
  const lamTys: Ty[] = _Array_flatMap(
    (f: { sp: SpanAt; params: LamParam[]; body: Expr }) => tyAt(f.sp),
    fns,
  );
  const names: string[] = map(
    (i: number) => `${o.owner}#lam${show(i)}`,
    _Array_range(st.next, st.next + length(fns)),
  );
  const renames: Map<string, string> = _Map_fromEntries(zipPairs(group, names));
  const liftFn: (
    a: LiftSt,
    b: string,
    c: { params: LamParam[]; body: Expr; sp: SpanAt },
    d: Ty,
  ) => LiftSt = _curry(4, (s: LiftSt, name: string, f, lamTy: Ty) => {
    const capsAt: Map<string, string> = _Map_fromEntries(
      _Array_flatMap(
        (r: [string, SpanAt]) =>
          (([n, sp]: [string, SpanAt]) =>
            _Array_contains(n, capNames)
              ? [_tuple(`${n}@${spanKey(sp)}`, capName(n))]
              : ([] as [string, string][]))(r),
        refsIn(f.params, f.body),
      ),
    );
    const direct: Expr = callLifted(
      renameAt(f.body, capsAt),
      unbindAll(paramNames(f.params), renames),
      capRefs,
    );
    const inner: Set<string> = _Set_fromArray(concat(capParams, paramNames(f.params)));
    return (([body, s2]: [Expr, LiftSt]) => {
      const params: LamParam[] = concat(
        map((n: string) => Ast.LPName(n, None as Option<TypeExpr>), capParams),
        f.params,
      );
      const value: Expr = Ast.ELambda(params, body, f.sp);
      const lifted: Lifted = {
        name: name,
        stmt: Ast.SLet(
          name,
          f.sp,
          None as Option<TypeExpr>,
          value,
          false,
          None as Option<string>,
          f.sp,
        ),
        ty: reduce(
          _curry(2, (acc: Ty, t: Ty) => Types.TyFn(t, acc)),
          lamTy,
          _Array_reverse(capTys),
        ),
        tys: o.tys,
      };
      return { next: s2.next, out: concat(s2.out, [lifted]) };
    })(lift(direct, inner, o, s));
  });
  return length(lamTys) === length(fns) && length(capTys) === length(caps)
    ? (Some({
        values: map(
          (nf: [string, { sp: SpanAt; params: LamParam[]; body: Expr }]) =>
            (([name, f]: [string, { sp: SpanAt; params: LamParam[]; body: Expr }]) =>
              length(caps) === 0
                ? Ast.ERef(name, f.sp)
                : Ast.ECall(
                    Ast.ERef(name, f.sp),
                    map((n: string) => Ast.ERef(n, f.sp), capNames),
                    None as Option<string>,
                    f.sp,
                  ))(nf),
          zipPairs(names, fns),
        ),
        st: reduce(
          _curry(
            2,
            (s: LiftSt, part: [[string, { params: LamParam[]; body: Expr; sp: SpanAt }], Ty]) =>
              (([nf, lamTy]: [[string, { params: LamParam[]; body: Expr; sp: SpanAt }], Ty]) =>
                (([name, f]: [string, { params: LamParam[]; body: Expr; sp: SpanAt }]) =>
                  liftFn(s, name, f, lamTy))(nf))(part),
          ),
          { next: st.next + length(fns), out: st.out },
          zipPairs(zipPairs(names, fns), lamTys),
        ),
      }) as Option<{ values: Expr[]; st: LiftSt }>)
    : (None as Option<{ values: Expr[]; st: LiftSt }>);
};
const lift = (e: Expr, locals: Set<string>, o: LiftOwner, st: LiftSt): [Expr, LiftSt] =>
  ((_v) =>
    _v._tag === "ELambda"
      ? (({ params, body, span: sp }) =>
          _Option_match(
            liftFns([{ params: params, body: body, sp: sp }], [] as string[], locals, o, st),
            () => _tuple(e, st),
            (r) => _tuple(_Option_unwrapOr(e, _Array_head(r.values)), r.st),
          ))(_v)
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
            const names: string[] = map(
              (g: {
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                sp: SpanAt;
              }) => g.name,
              group,
            );
            const $match = liftFns(
              map(
                (g: {
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) => g.fn,
                group,
              ),
              names,
              locals,
              o,
              st,
            );
            switch ($match._tag) {
              case "Some": {
                const { value: r } = $match;
                return (([rest2, st2]: [Expr, LiftSt]) =>
                  _tuple(withGroup(group, r.values, rest2), st2))(
                  lift(rest, bindAll(names, locals), o, r.st),
                );
              }
              case "None": {
                return _tuple(e, st);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(localGroup(e))
        : (([xs, st2]: [Expr[], LiftSt]) => _tuple(withChildren(e, xs), st2))(
            reduce(
              _curry(2, (acc: [Expr[], LiftSt], c: { expr: Expr; names: string[] }) =>
                (([done, s]: [Expr[], LiftSt]) =>
                  (([x, s2]: [Expr, LiftSt]) => _tuple(concat(done, [x]), s2))(
                    lift(c.expr, bindAll(c.names, locals), o, s),
                  ))(acc),
              ),
              _tuple([] as Expr[], st),
              scopedChildren(e),
            ),
          ))(e);
const liftValue = (value: Expr, o: LiftOwner, st: LiftSt): [Expr, LiftSt] => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return (([body2, st2]: [Expr, LiftSt]) => _tuple(Ast.ELambda(params, body2, sp), st2))(
        lift(body, _Set_fromArray(paramNames(params)), o, st),
      );
    }
    default: {
      return lift(value, new Set<string>(), o, st);
    }
  }
};
/**
 * The program with every inner lambda of a top-level function or value
 * lifted, and the lifted functions, in order. Each statement comes with its
 * span table, which maps `spanKey`s to inferred types.
 */
export const liftProgram: (items: LiftItem[]) => { stmts: Stmt[]; lifted: Lifted[] } = (
  items: LiftItem[],
) =>
  (([stmts, st]: [Stmt[], LiftSt]) => ({ stmts: stmts, lifted: st.out }))(
    reduce(
      _curry(2, (acc: [Stmt[], LiftSt], item: LiftItem) =>
        (([done, s]: [Stmt[], LiftSt]) => {
          const $match = item.stmt;
          switch ($match._tag) {
            case "SLet": {
              const { name, nameSpan: ns, annot, value, exported, doc, span: sp } = $match;
              return (([v2, s2]: [Expr, LiftSt]) =>
                _tuple(concat(done, [Ast.SLet(name, ns, annot, v2, exported, doc, sp)]), s2))(
                liftValue(value, { owner: name, tys: item.tys }, s),
              );
            }
            default: {
              const other = $match;
              return _tuple(concat(done, [other]), s);
            }
          }
        })(acc),
      ),
      _tuple([] as Stmt[], { next: 0, out: [] as Lifted[] }),
      items,
    ),
  );
