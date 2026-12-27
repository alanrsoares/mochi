import type { Expr, LamParam, Stmt, TypeExpr } from "../ast/ast";
import type { BinderSym, Row, SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";

export type ExternFn = { name: string; scheme: Scheme; stmt: Stmt; tys: TypeAt[] };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Map_get,
  _Map_has,
  _Option_exists,
  _Option_flatMap,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_codeAt,
  _Str_split,
  _curry,
  _tuple,
  concat,
  gt,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { tempMark } from "../ast/names";
import { spanKey, synSpan } from "../ast/spans";
import { freeRefs, groupLambda, localGroup, withGroup } from "../ast/names";
import { children, mapChildren } from "../ast/walk";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { indexed } from "./code";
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
  tyAt: Map<number, Ty>,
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
const etaIn = (e: Expr, arity: (a: string, b: SpanAt) => Option<number>): Expr => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: c, span: csp },
      args,
      origin,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return Ast.ECall(
      Ast.ERef(c, csp),
      map((a: Expr) => etaIn(a, arity), args),
      origin,
      sp,
    );
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ERef"
  ) {
    const {
      left,
      right: { name: c, span: csp },
      fast,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
    };
    return Ast.EPipe(etaIn(left, arity), Ast.ERef(c, csp), fast, sp);
  }
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: c, span: sp } = $match;
    const $match$ = arity(c, sp);
    switch ($match$._tag) {
      case "Some": {
        const { value: n } = $match$;
        const at: SpanAt = ctorCallSpan(sp);
        const names: string[] = map(
          (i: number) => `${tempMark}c${show(sp.start)}_${show(i)}`,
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
      }
      case "None": {
        return e;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  return mapChildren(e, (x: Expr) => etaIn(x, arity));
};
const etaCtors$ = (e: Expr, tyAt: Map<number, Ty>, lets: Set<string>): Expr => {
  const free: Set<string> = _Set_fromArray(
    map(
      (r: [string, SpanAt]) => {
        const [n, sp] = r;
        return refKey(n, sp);
      },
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
export const etaCtors: _Curry<[e: Expr, tyAt: Map<number, Ty>, lets: Set<string>], Expr> = _curry(
  3,
  etaCtors$,
);
const etaSpans: (e: Expr) => SpanAt[] = (e: Expr) => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ELambda" &&
    typeof $match.body === "object" &&
    $match.body._tag === "ECall" &&
    typeof $match.body.fn === "object" &&
    $match.body.fn._tag === "ERef" &&
    typeof $match.body.origin === "object" &&
    $match.body.origin._tag === "None"
  ) {
    const {
      body: {
        fn: { span: rsp },
        span: csp,
      },
      span: sp,
    } = $match as Extract<Expr, { _tag: "ELambda" }> & {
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
    };
    if (spanKey(rsp) === spanKey(sp) && spanKey(csp) === spanKey(ctorCallSpan(sp))) {
      return [sp];
    }
  }
  return _Array_flatMap(etaSpans, children(e));
};
const etaTys$ = (e: Expr, tyAt: Map<number, Ty>): TypeAt[] =>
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
export const etaTys: _Curry<[e: Expr, tyAt: Map<number, Ty>], TypeAt[]> = _curry(2, etaTys$);
const valueRefs: (e: Expr) => [string, SpanAt][] = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: n, span: sp } = $match;
    return [_tuple(n, sp)];
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const { args } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return _Array_flatMap(valueRefs, args);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ERef"
  ) {
    const { left } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
    };
    return valueRefs(left);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall" &&
    typeof $match.right.fn === "object" &&
    $match.right.fn._tag === "ERef"
  ) {
    const {
      left,
      right: { args },
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
        fn: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
          { _tag: "ERef" }
        >;
      };
    };
    return concat(valueRefs(left), _Array_flatMap(valueRefs, args));
  }
  return _Array_flatMap(valueRefs, children(e));
};
const paramsOfTy: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return [a, ...paramsOfTy(b)];
    }
    default: {
      return [] as Ty[];
    }
  }
};
const fnTys: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return concat(concat([ty], fnTys(a)), fnTys(b));
    }
    case "TyCon": {
      const { args: xs } = $match;
      return _Array_flatMap(fnTys, xs);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowFnTys(row);
    }
    default: {
      return [] as Ty[];
    }
  }
};
const rowFnTys: (row: Row) => Ty[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return concat(fnTys(t), rowFnTys(rest));
    }
    default: {
      return [] as Ty[];
    }
  }
};
/**
 * The function types that an extern of type `ty` gives to JS.
 */
export const givenFnTys: (ty: Ty) => Ty[] = (ty: Ty) => _Array_flatMap(fnTys, paramsOfTy(ty));
const ownValues: <A, B>(
  group: ({ fn: { body: Expr; sp: SpanAt } & A; name: string } & B)[],
  tyAt: Map<number, Ty>,
  given: Ty[],
) => [{ fn: { sp: SpanAt; body: Expr } & A; name: string } & B, Ty][] = _curry(
  3,
  <A, B>(
    group: ({ fn: { body: Expr; sp: SpanAt } & A; name: string } & B)[],
    tyAt: Map<number, Ty>,
    given: Ty[],
  ) => {
    const used: Set<string> = _Set_fromArray(
      map(
        (r: [string, SpanAt]) => {
          const [n, ,] = r;
          return n;
        },
        _Array_flatMap(
          (g: { fn: { body: Expr; sp: SpanAt } & A; name: string } & B) => valueRefs(g.fn.body),
          group,
        ),
      ),
    );
    return _Array_flatMap((g: { fn: { sp: SpanAt; body: Expr } & A; name: string } & B) => {
      const $match = _Map_get(spanKey(g.fn.sp), tyAt);
      if (typeof $match === "object" && $match._tag === "Some") {
        const { value: ty } = $match;
        if (_Set_has(g.name, used) && _Array_contains(ty, given)) {
          return [_tuple(g, ty)];
        }
      }
      return [] as [{ fn: { sp: SpanAt; body: Expr } & A; name: string } & B, Ty][];
    }, group);
  },
);
const selfName: (n: string) => string = (n: string) => `${tempMark}self_${n}`;
const selfAt = (n: string, sp: SpanAt): Expr =>
  Ast.ECall(
    Ast.ERef("prelude:$selfAt", synSpan(sp, 1)),
    [Ast.ERef(selfName(n), synSpan(sp, 2))],
    None as Option<string>,
    sp,
  );
const readSelf = (e: Expr, own: Set<string>): Expr => {
  const go: (a: Expr) => Expr = (x: Expr) => readSelf(x, own);
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: n, span: sp } = $match;
    return _Set_has(n, own) ? selfAt(n, sp) : e;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: n, span: nsp },
      args,
      origin,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return Ast.ECall(Ast.ERef(n, nsp), map(go, args), origin, sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ERef"
  ) {
    const {
      left,
      right: { name: n, span: nsp },
      fast,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
    };
    return Ast.EPipe(go(left), Ast.ERef(n, nsp), fast, sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall" &&
    typeof $match.right.fn === "object" &&
    $match.right.fn._tag === "ERef"
  ) {
    const {
      left,
      right: {
        fn: { name: n, span: nsp },
        args,
        origin,
        span: csp,
      },
      fast,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
        fn: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
          { _tag: "ERef" }
        >;
      };
    };
    return Ast.EPipe(go(left), Ast.ECall(Ast.ERef(n, nsp), map(go, args), origin, csp), fast, sp);
  }
  return mapChildren(e, go);
};
const holdSelves$ = (e: Expr, tyAt: Map<number, Ty>, given: Ty[]): Expr => {
  const go: (a: Expr) => Expr = (x: Expr) => holdSelves$(x, tyAt, given);
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ELetIn" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ELambda"
  ) {
    const [group, rest] = localGroup(e);
    const own: {
      fn: { sp: SpanAt; body: Expr; params: LamParam[] };
      name: string;
      ns: SpanAt;
      annot: Option<TypeExpr>;
      sp: SpanAt;
    }[] = map(
      (
        gt: [
          {
            fn: { sp: SpanAt; body: Expr; params: LamParam[] };
            name: string;
            ns: SpanAt;
            annot: Option<TypeExpr>;
            sp: SpanAt;
          },
          Ty,
        ],
      ) => {
        const [g, ,] = gt;
        return g;
      },
      ownValues(group, tyAt, given),
    );
    const names: Set<string> = _Set_fromArray(
      map(
        (g: {
          name: string;
          fn: { sp: SpanAt; body: Expr; params: LamParam[] };
          ns: SpanAt;
          annot: Option<TypeExpr>;
          sp: SpanAt;
        }) => g.name,
        own,
      ),
    );
    const lambdas: Expr[] = map(
      (g: {
        fn: { params: LamParam[]; body: Expr; sp: SpanAt };
        name: string;
        ns: SpanAt;
        annot: Option<TypeExpr>;
        sp: SpanAt;
      }) => Ast.ELambda(g.fn.params, readSelf(go(g.fn.body), names), g.fn.sp),
      group,
    );
    const held: Expr = reduce(
      _curry(
        2,
        (
          acc: Expr,
          g: {
            name: string;
            sp: SpanAt;
            fn: { sp: SpanAt; body: Expr; params: LamParam[] };
            ns: SpanAt;
            annot: Option<TypeExpr>;
          },
        ) =>
          Ast.ELetIn(
            `${tempMark}set_${g.name}`,
            synSpan(g.sp, 1),
            None as Option<TypeExpr>,
            Ast.ECall(
              Ast.ERef("prelude:$selfSet", synSpan(g.sp, 2)),
              [Ast.ERef(selfName(g.name), synSpan(g.sp, 3)), Ast.ERef(g.name, g.fn.sp)],
              None as Option<string>,
              synSpan(g.sp, 4),
            ),
            acc,
            g.sp,
          ),
      ),
      go(rest),
      own,
    );
    return reduce(
      _curry(
        2,
        (
          acc: Expr,
          g: {
            name: string;
            sp: SpanAt;
            fn: { sp: SpanAt; body: Expr; params: LamParam[] };
            ns: SpanAt;
            annot: Option<TypeExpr>;
          },
        ) =>
          Ast.ELetIn(
            selfName(g.name),
            synSpan(g.sp, 5),
            None as Option<TypeExpr>,
            Ast.ECall(
              Ast.ERef("prelude:$selfNew", synSpan(g.sp, 6)),
              [Ast.ENum(1, "1", synSpan(g.sp, 7))],
              None as Option<string>,
              synSpan(g.sp, 8),
            ),
            acc,
            g.sp,
          ),
      ),
      withGroup(group, lambdas, held),
      own,
    );
  }
  return mapChildren(e, go);
};
/**
 * `e` with one closure for a local function that uses its own name as a value, as a
 * listener that removes itself does. A lifted lambda has its captures and not its
 * closure, so the name would make a new one, and JS would not find the listener. An
 * array of one element, made before the lambda, holds the closure. Only a function of
 * a type in `given` needs this: no other one goes to an extern. Each local name in
 * `e` is unique.
 */
export const holdSelves: _Curry<[e: Expr, tyAt: Map<number, Ty>, given: Ty[]], Expr> = _curry(
  3,
  holdSelves$,
);
const selfTys$ = (e: Expr, tyAt: Map<number, Ty>, given: Ty[]): TypeAt[] => {
  const mine = ((_v) =>
    typeof _v === "object" &&
    _v._tag === "ELetIn" &&
    typeof _v.value === "object" &&
    _v.value._tag === "ELambda"
      ? (([group, ,]: [
          {
            name: string;
            ns: SpanAt;
            annot: Option<TypeExpr>;
            fn: { params: LamParam[]; body: Expr; sp: SpanAt };
            sp: SpanAt;
          }[],
          Expr,
        ]) => {
          const own: [
            {
              fn: { sp: SpanAt; body: Expr; params: LamParam[] };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            },
            Ty,
          ][] = ownValues(group, tyAt, given);
          const refs: [string, SpanAt][] = _Array_flatMap(
            (g: {
              fn: { body: Expr; params: LamParam[]; sp: SpanAt };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }) => valueRefs(g.fn.body),
            group,
          );
          return _Array_flatMap(
            (
              gt: [
                {
                  sp: SpanAt;
                  name: string;
                  fn: { sp: SpanAt; body: Expr; params: LamParam[] };
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                },
                Ty,
              ],
            ) => {
              const [g, ty] = gt;
              const arr: Ty = Types.TyCon("Array", [ty]);
              const num: Ty = Types.tPrim("number");
              return concat(
                [
                  { span: synSpan(g.sp, 2), ty: Types.TyFn(arr, Types.TyFn(ty, arr)), sym: None },
                  { span: synSpan(g.sp, 3), ty: arr, sym: None },
                  { span: synSpan(g.sp, 4), ty: arr, sym: None },
                  { span: synSpan(g.sp, 6), ty: Types.TyFn(num, arr), sym: None },
                  { span: synSpan(g.sp, 7), ty: num, sym: None },
                  { span: synSpan(g.sp, 8), ty: arr, sym: None },
                ],
                _Array_flatMap((r: [string, SpanAt]) => {
                  const [n, sp] = r;
                  return n === g.name
                    ? [
                        { span: synSpan(sp, 1), ty: Types.TyFn(arr, ty), sym: None },
                        { span: synSpan(sp, 2), ty: arr, sym: None },
                      ]
                    : ([] as TypeAt[]);
                }, refs),
              );
            },
            own,
          );
        })(localGroup(e))
      : ([] as TypeAt[]))(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => selfTys$(c, tyAt, given) as TypeAt[], children(e)),
  );
};
/**
 * The types of the nodes that `holdSelves` makes for `e`.
 */
export const selfTys: _Curry<[e: Expr, tyAt: Map<number, Ty>, given: Ty[]], TypeAt[]> = _curry(
  3,
  selfTys$,
);

const externFn: (n: string) => string = (n: string) => `${n}$fn`;
const renameExterns = (e: Expr, arities: Map<string, number>, free: Set<string>): Expr => {
  const go: (a: Expr) => Expr = (x: Expr) => renameExterns(x, arities, free);
  const at: (a: string, b: SpanAt, c: number) => Expr = (n: string, sp: SpanAt, count: number) =>
    _Option_exists(
      (k: number) => k !== count && _Set_has(refKey(n, sp), free),
      _Map_get(n, arities),
    )
      ? Ast.ERef(externFn(n), sp)
      : Ast.ERef(n, sp);
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: n, span: sp } = $match;
    return at(n, sp, 0);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: n, span: nsp },
      args,
      origin,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return Ast.ECall(at(n, nsp, length(args)), map(go, args), origin, sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ERef"
  ) {
    const {
      left,
      right: { name: n, span: nsp },
      fast,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
    };
    return Ast.EPipe(go(left), at(n, nsp, 1), fast, sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall" &&
    typeof $match.right.fn === "object" &&
    $match.right.fn._tag === "ERef"
  ) {
    const {
      left,
      right: {
        fn: { name: n, span: nsp },
        args,
        origin,
        span: csp,
      },
      fast,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
        fn: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
          { _tag: "ERef" }
        >;
      };
    };
    return Ast.EPipe(
      go(left),
      Ast.ECall(at(n, nsp, length(args) + 1), map(go, args), origin, csp),
      fast,
      sp,
    );
  }
  return mapChildren(e, go);
};
const externRefs$ = (e: Expr, arities: Map<string, number>): Expr => {
  const free: Set<string> = _Set_fromArray(
    map(
      (r: [string, SpanAt]) => {
        const [n, sp] = r;
        return refKey(n, sp);
      },
      freeRefs(e, new Set<string>()),
    ),
  );
  return renameExterns(e, arities, free);
};
/**
 * `e` with a reference to a top-level function for each extern that it uses as a value or
 * calls with too few arguments: an import has no closure. `arities` holds the externs
 * that take arguments.
 */
export const externRefs: _Curry<[e: Expr, arities: Map<string, number>], Expr> = _curry(
  2,
  externRefs$,
);
const externFns$ = (
  stmts: Stmt[],
  values: Expr[],
  arities: Map<string, number>,
  env: Map<string, Scheme>,
): ExternFn[] => {
  const used: Set<string> = _Set_fromArray(
    map(
      (r: [string, SpanAt]) => {
        const [n, ,] = r;
        return n;
      },
      _Array_flatMap((v: Expr) => freeRefs(v, new Set<string>()), values),
    ),
  );
  return _Array_flatMap((s: Stmt) => {
    const $match = s;
    if (typeof $match === "object" && $match._tag === "SExtern") {
      const { name: n, span: sp } = $match;
      if (_Map_has(n, arities) && _Set_has(externFn(n), used)) {
        const $match$ = _Map_get(n, env);
        switch ($match$._tag) {
          case "Some": {
            const { value: sc } = $match$;
            return [externFnOf(n, sc, sp)];
          }
          case "None": {
            return [] as ExternFn[];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
    return [] as ExternFn[];
  }, stmts);
};
/**
 * The function of each extern that `values`, results of `externRefs`, refer to:
 * `(a, b) => extern(a, b)`, with its scheme and the types of its nodes.
 */
export const externFns: _Curry<
  [stmts: Stmt[], values: Expr[], arities: Map<string, number>, env: Map<string, Scheme>],
  ExternFn[]
> = _curry(4, externFns$);
const externFnOf = (n: string, sc: Scheme, sp: SpanAt): ExternFn => {
  const params: [number, Ty][] = indexed(paramsOfTy(sc.ty));
  const name: (a: number) => string = (i) => `${tempMark}a${show(i)}`;
  const at: (a: number) => SpanAt = (k: number) => synSpan(sp, k);
  return {
    name: externFn(n),
    scheme: sc,
    stmt: Ast.SLet(
      externFn(n),
      sp,
      None as Option<TypeExpr>,
      Ast.ELambda(
        map((ip: [number, Ty]) => {
          const [i, ,] = ip;
          return Ast.LPName(name(i), None as Option<TypeExpr>);
        }, params),
        Ast.ECall(
          Ast.ERef(n, at(1)),
          map((ip: [number, Ty]) => {
            const [i, ,] = ip;
            return Ast.ERef(name(i), at(3 + i));
          }, params),
          None as Option<string>,
          at(2),
        ),
        at(0),
      ),
      false,
      None as Option<string>,
      sp,
    ),
    tys: concat(
      [
        { span: at(0), ty: sc.ty, sym: None as Option<BinderSym> },
        { span: at(1), ty: sc.ty, sym: None as Option<BinderSym> },
        { span: at(2), ty: resultOf(sc.ty), sym: None as Option<BinderSym> },
      ],
      map((ip: [number, Ty]) => {
        const [i, ty] = ip;
        return { span: at(3 + i), ty: ty, sym: None as Option<BinderSym> };
      }, params),
    ),
  };
};
