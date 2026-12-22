import type { Expr, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty, TypeAt } from "../infer/types";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Map_get,
  _Option_exists,
  _Option_flatMap,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_codeAt,
  _Str_split,
  _curry,
  _keyOf,
  _setAdd,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { spanKey } from "../ast/spans";
import { freeRefs } from "../ast/names";
import { children, mapChildren } from "../ast/walk";
import * as Types from "../infer/types";
import { resultOf } from "./keys";
import { refKey, unprelude } from "./mono";
const ctorFields: (ty: Ty) => number = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { to } = $match;
      return 1 + ctorFields(to);
    }
    default: {
      return 0;
    }
  }
};
const ctorArity = (
  c: string,
  sp: SpanAt,
  tyAt: Map<string, Ty>,
  lets: Set<string>,
  free: Set<string>,
): Option<number> => {
  const parts: string[] = _Str_split(".", _Option_unwrapOr(c, unprelude(c)));
  const name: string = _Option_unwrapOr(c, _Array_get(length(parts) - 1, parts));
  return _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(0, name)) &&
    _Set_has(refKey(c, sp), free) &&
    !_Set_has(c, lets)
    ? _Option_flatMap(
        (ty: Ty) =>
          ctorFields(ty) > 0 ? (Some(ctorFields(ty)) as Option<number>) : (None as Option<number>),
        _Map_get(spanKey(sp), tyAt),
      )
    : (None as Option<number>);
};
const ctorCallSpan: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({ start: sp.end, end: sp.end });
const etaIn = (e: Expr, arity: (a: string, b: SpanAt) => Option<number>): Expr =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef"
      ? (({ fn: { name: c, span: csp }, args, origin, span: sp }) =>
          Ast.ECall(
            Ast.ERef(c, csp),
            map((a: Expr) => etaIn(a, arity), args),
            origin,
            sp,
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "EPipe" && _v.right._tag === "ERef"
        ? (({ left, right: { name: c, span: csp }, fast, span: sp }) =>
            Ast.EPipe(etaIn(left, arity), Ast.ERef(c, csp), fast, sp))(
            _v as Extract<Expr, { _tag: "EPipe" }> & {
              right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
            },
          )
        : _v._tag === "ERef"
          ? (({ name: c, span: sp }) =>
              _Option_match(
                arity(c, sp),
                () => e,
                (n) => {
                  const at: SpanAt = ctorCallSpan(sp);
                  const names: string[] = map(
                    (i: number) => `$c${show(sp.start)}_${show(i)}`,
                    _Array_range(0, n),
                  );
                  return Ast.ELambda(
                    map((x: string) => Ast.LPName(x, None as Option<TypeExpr>), names),
                    Ast.ECall(
                      Ast.ERef(c, sp),
                      map((x: string) => Ast.ERef(x, at), names),
                      None as Option<string>,
                      at,
                    ),
                    sp,
                  );
                },
              ))(_v)
          : mapChildren(e, (x: Expr) => etaIn(x, arity)))(e);
const etaCtors$ = (e: Expr, tyAt: Map<string, Ty>, lets: Set<string>): Expr => {
  const free: Set<string> = _Set_fromArray(
    map(
      (r: [string, SpanAt]) => (([n, sp]: [string, SpanAt]) => refKey(n, sp))(r),
      freeRefs(e, new Set<string>()),
    ),
  );
  return etaIn(
    e,
    _curry(2, (c: string, sp: SpanAt) => ctorArity(c, sp, tyAt, lets, free)),
  );
};
/**
 * `e` with each constructor that is used as a value, and has fields, as a
 * lambda that calls it. `tyAt` gives the type at a span, and `lets` holds the
 * top-level `let`s.
 */
export const etaCtors: _Curry<[e: Expr, tyAt: Map<string, Ty>, lets: Set<string>], Expr> = _curry(
  3,
  etaCtors$,
);
const etaSpans: (e: Expr) => SpanAt[] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ELambda" &&
    _v.body._tag === "ECall" &&
    _v.body.fn._tag === "ERef" &&
    _v.body.origin._tag === "None" &&
    (({
      body: {
        fn: { span: rsp },
        span: csp,
      },
      span: sp,
    }) => spanKey(rsp) === spanKey(sp) && spanKey(csp) === spanKey(ctorCallSpan(sp)))(
      _v as Extract<Expr, { _tag: "ELambda" }> & {
        body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
          fn: Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["fn"],
            { _tag: "ERef" }
          >;
          origin: Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["origin"],
            { _tag: "None" }
          >;
        };
      },
    )
      ? (({
          body: {
            fn: { span: rsp },
            span: csp,
          },
          span: sp,
        }) => [sp])(
          _v as Extract<Expr, { _tag: "ELambda" }> & {
            body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
              origin: Extract<
                Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["origin"],
                { _tag: "None" }
              >;
            };
          },
        )
      : _Array_flatMap(etaSpans, children(e)))(e);
const etaTys$ = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] =>
  _Array_flatMap(
    (sp: SpanAt) =>
      _Option_mapOr(
        [] as TypeAt[],
        (ty: Ty) => [{ span: ctorCallSpan(sp), ty: resultOf(ty), sym: None }],
        _Map_get(spanKey(sp), tyAt),
      ),
    etaSpans(e),
  );
/**
 * The types of the calls in `e`, a result of `etaCtors`, that it made: each is
 * the result of the constructor at its lambda's span.
 */
export const etaTys: _Curry<[e: Expr, tyAt: Map<string, Ty>], TypeAt[]> = _curry(2, etaTys$);
