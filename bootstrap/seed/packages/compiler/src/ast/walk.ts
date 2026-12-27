import type {
  AliasField,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  Name,
  SeqElem,
  Span,
  Stmt,
  TypeExpr,
} from "./ast";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_range,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Str_codeAt,
  _Str_startsWith,
  _curry,
  _push,
  _tuple,
  concat,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "./ast";
import { primTypeNames } from "./ctors";
const isOp: (origin: Option<string>) => boolean = (origin: Option<string>) => {
  const $match = origin;
  if (typeof $match === "object" && $match._tag === "Some" && $match.value === "op") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "Some" && $match.value === "swizzle") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "Some" && $match.value === "update") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "Some" && $match.value === "glsl") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: o } = $match;
    return _Str_startsWith("op ", o);
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return false;
  }
  throw new Error("non-exhaustive match");
};
/**
 * The expression of a sequence literal's element or spread.
 */
export const slotExpr: (el: SeqElem) => Expr = (el: SeqElem) => {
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
/**
 * The element and spread expressions of a sequence literal, in order.
 */
export const elemExprs: (elems: SeqElem[]) => Expr[] = (elems: SeqElem[]) => map(slotExpr, elems);
const mapElems$ = (elems: SeqElem[], f: (a: Expr) => Expr): SeqElem[] =>
  map((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: x } = $match;
        return Ast.SEExpr(f(x));
      }
      case "SESpread": {
        const { expr: x } = $match;
        return Ast.SESpread(f(x));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elems);
/**
 * A sequence literal's elements with `f` applied to each expression.
 */
export const mapElems: _Curry<[elems: SeqElem[], f: (a: Expr) => Expr], SeqElem[]> = _curry(
  2,
  mapElems$,
);
/**
 * The expressions of an interpolation's parts, in order.
 */
export const interpExprs: (parts: InterpPart[]) => Expr[] = (parts: InterpPart[]) =>
  _Array_flatMap((p: InterpPart) => {
    const $match = p;
    switch ($match._tag) {
      case "IPExpr": {
        const { expr: x } = $match;
        return [x];
      }
      case "IPLit": {
        return [] as Expr[];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, parts);
/**
 * A labeled parameter's name, whether it is optional, and its default.
 */
export const labelOf: (p: LamParam) => Option<[string, boolean, Option<Expr>]> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
        const { name, optional, defaultValue: dflt } = $loopMatch;
        return Some(_tuple(name, optional, dflt)) as Option<[string, boolean, Option<Expr>]>;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<[string, boolean, Option<Expr>]>;
    }
  }
};
/**
 * The type written on a parameter.
 */
export const annotOf: (p: LamParam) => Option<TypeExpr> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { annot } = $loopMatch;
        return annot;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPRecord") {
        const { annot } = $loopMatch;
        return annot;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPTuple") {
        const { annot } = $loopMatch;
        return annot;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
        const { annot } = $loopMatch;
        return annot;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The defaults of a lambda's labeled parameters, in order.
 */
export const paramDefaults: (params: LamParam[]) => Expr[] = (params: LamParam[]) =>
  _Array_flatMap((p: LamParam) => {
    const $match = labelOf(p);
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value[2] === "object" &&
      $match.value[2]._tag === "Some"
    ) {
      const {
        value: [, , { value: d }],
      } = $match as Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }> & {
        value: [
          Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][0],
          Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][1],
          Extract<
            Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][2],
            { _tag: "Some" }
          >,
        ];
      };
      return [d];
    }
    return [] as Expr[];
  }, params);
const mapDefault = (p: LamParam, f: (a: Expr) => Expr): LamParam => {
  const $match = p;
  if (
    typeof $match === "object" &&
    $match._tag === "LPLabeled" &&
    typeof $match.defaultValue === "object" &&
    $match.defaultValue._tag === "Some"
  ) {
    const {
      name,
      annot,
      optional,
      defaultValue: { value: d },
    } = $match as Extract<LamParam, { _tag: "LPLabeled" }> & {
      defaultValue: Extract<
        Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
        { _tag: "Some" }
      >;
    };
    return Ast.LPLabeled(name, annot, optional, Some(f(d)) as Option<Expr>);
  }
  if (typeof $match === "object" && $match._tag === "LPSpanned") {
    const { param: inner, nameSpans: sps } = $match;
    return Ast.LPSpanned(mapDefault(inner, f), sps);
  }
  return p;
};
/**
 * The direct subexpressions of an expression. An operator's callee is the
 * prelude's, so it is not one.
 */
export const children: (e: Expr) => Expr[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return [] as Expr[];
    }
    case "ENum": {
      return [] as Expr[];
    }
    case "EUnit": {
      return [] as Expr[];
    }
    case "EBool": {
      return [] as Expr[];
    }
    case "EStr": {
      return [] as Expr[];
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return concat(isOp(origin) ? ([] as Expr[]) : [fn], args);
    }
    case "ELambda": {
      const { params, body } = $match;
      return concat(paramDefaults(params), [body]);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return [value, body];
    }
    case "ELetBind": {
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
    case "EArr": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "EList": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "ESet": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "EMap": {
      const { entries } = $match;
      return _Array_flatMap((x: MapEntry) => [x.key, x.value], entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return interpExprs(parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A block of one expression is that expression.
 */
export const unblocked: (e: Expr) => Expr = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "EDo" && $match.exprs.length === 1) {
    const {
      exprs: [only],
    } = $match as Extract<Expr, { _tag: "EDo" }>;
    return unblocked(only);
  }
  return e;
};
const mapChildren$ = (e: Expr, f: (a: Expr) => Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return e;
    }
    case "ENum": {
      return e;
    }
    case "EUnit": {
      return e;
    }
    case "EBool": {
      return e;
    }
    case "EStr": {
      return e;
    }
    case "ECall": {
      const { fn, args, origin, span: sp } = $match;
      return Ast.ECall(isOp(origin) ? fn : f(fn), map(f, args), origin, sp);
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return Ast.ELambda(
        map((p: LamParam) => mapDefault(p, f), params),
        f(body),
        sp,
      );
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, ns, annot, f(value), f(body), sp);
    }
    case "ELetBind": {
      const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
      return Ast.ELetBind(param, psp, monad, f(value), f(body), sp);
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return Ast.EPipe(f(left), f(right), fast, sp);
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: x, span: sp } = $match;
      return Ast.ETernary(f(c), f(t), f(x), sp);
    }
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return Ast.EMatch(
        f(scrut),
        map((a: MatchArm) => ({ ...a, guard: _Option_map(f, a.guard), body: f(a.body) }), arms),
        sp,
      );
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return Ast.ERecord(
        map((x: Field) => ({ ...x, value: f(x.value) }), fields),
        _Option_map(f, spread),
        sp,
      );
    }
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return Ast.EField(f(target), name, optional, sp);
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(
        map((p: LoopParam) => ({ ...p, init: f(p.init) }), params),
        f(body),
        sp,
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return Ast.ERecur(map(f, args), sp);
    }
    case "ETuple": {
      const { elements: es, span: sp } = $match;
      return Ast.ETuple(map(f, es), sp);
    }
    case "EDo": {
      const { exprs: es, span: sp } = $match;
      return Ast.EDo(map(f, es), sp);
    }
    case "EArr": {
      const { elements: elems, span: sp } = $match;
      return Ast.EArr(mapElems$(elems, f), sp);
    }
    case "EList": {
      const { elements: elems, span: sp } = $match;
      return Ast.EList(mapElems$(elems, f), sp);
    }
    case "ESet": {
      const { elements: elems, span: sp } = $match;
      return Ast.ESet(mapElems$(elems, f), sp);
    }
    case "EMap": {
      const { entries, span: sp } = $match;
      return Ast.EMap(
        map((x: MapEntry) => ({ key: f(x.key), value: f(x.value) }), entries),
        sp,
      );
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return Ast.EInterp(
        map((p: InterpPart) => {
          const $match$ = p;
          switch ($match$._tag) {
            case "IPExpr": {
              const { expr: x } = $match$;
              return Ast.IPExpr(f(x));
            }
            default: {
              const lit = $match$;
              return lit;
            }
          }
        }, parts),
        sp,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * An expression with `f` applied to each of its `children`.
 */
export const mapChildren: _Curry<[e: Expr, f: (a: Expr) => Expr], Expr> = _curry(2, mapChildren$);
const refill: <A, B, C>(
  items: A[],
  xs: B[],
  size: (a: A) => number,
  put: (a: A, b: B[]) => C,
) => C[] = _curry(
  4,
  <A, B, C>(items: A[], xs: B[], size: (a: A) => number, put: (a: A, b: B[]) => C) => {
    const [out, ,] = items.reduce(
      (acc: [C[], B[]], it: A) => {
        const [done, rest] = acc;
        return _tuple(_push(done, put(it, rest)), _Array_drop(size(it), rest));
      },
      _tuple([] as C[], xs),
    );
    return out;
  },
);
const refillEach: <A, B, C>(items: A[], xs: B[], put: (a: A, b: B) => C) => C[] = _curry(
  3,
  <A, B, C>(items: A[], xs: B[], put: (a: A, b: B) => C) =>
    _Array_flatMap(
      (i: number) => {
        const $match = _tuple(_Array_get(i, items), _Array_get(i, xs));
        if (
          typeof $match[0] === "object" &&
          $match[0]._tag === "Some" &&
          typeof $match[1] === "object" &&
          $match[1]._tag === "Some"
        ) {
          const [{ value: it }, { value: x }] = $match as [
            Extract<[Option<A>, Option<B>][0], { _tag: "Some" }>,
            Extract<[Option<A>, Option<B>][1], { _tag: "Some" }>,
          ];
          return [put(it, x)];
        }
        return [] as C[];
      },
      _Array_range(0, length(items)),
    ),
);
const refillElems = (elems: SeqElem[], xs: Expr[]): SeqElem[] =>
  refillEach(
    elems,
    xs,
    _curry(2, (el: SeqElem, x: Expr) => {
      const $match = el;
      switch ($match._tag) {
        case "SEExpr": {
          return Ast.SEExpr(x);
        }
        case "SESpread": {
          return Ast.SESpread(x);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }),
  );
const withChildren$ = (e: Expr, xs: Expr[]): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return e;
    }
    case "ENum": {
      return e;
    }
    case "EUnit": {
      return e;
    }
    case "EBool": {
      return e;
    }
    case "EStr": {
      return e;
    }
    case "ECall": {
      const { fn, origin, span: sp } = $match;
      if (isOp(origin)) {
        return Ast.ECall(fn, xs, origin, sp);
      } else {
        const $match$ = xs;
        if ($match$.length >= 1) {
          const [fn2, ...args2] = $match$;
          return Ast.ECall(fn2, args2, origin, sp);
        }
        return e;
      }
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      const n: number = length(paramDefaults(params));
      return Ast.ELambda(
        refill(
          params,
          xs,
          (p: LamParam) => length(paramDefaults([p])),
          _curry(2, (p: LamParam, own: Expr[]) =>
            mapDefault(p, (d: Expr) => _Option_unwrapOr(d, _Array_head(own))),
          ),
        ),
        _Option_unwrapOr(body, _Array_get(n, xs)),
        sp,
      );
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, span: sp } = $match;
      const $match$ = xs;
      if ($match$.length === 2) {
        const [value, body] = $match$;
        return Ast.ELetIn(name, ns, annot, value, body, sp);
      }
      return e;
    }
    case "ELetBind": {
      const { param, paramSpan: psp, monad, span: sp } = $match;
      const $match$ = xs;
      if ($match$.length === 2) {
        const [value, body] = $match$;
        return Ast.ELetBind(param, psp, monad, value, body, sp);
      }
      return e;
    }
    case "EPipe": {
      const { fast, span: sp } = $match;
      const $match$ = xs;
      if ($match$.length === 2) {
        const [left, right] = $match$;
        return Ast.EPipe(left, right, fast, sp);
      }
      return e;
    }
    case "ETernary": {
      const { span: sp } = $match;
      const $match$ = xs;
      if ($match$.length === 3) {
        const [c, t, f] = $match$;
        return Ast.ETernary(c, t, f, sp);
      }
      return e;
    }
    case "EMatch": {
      const { arms, span: sp } = $match;
      const $match$ = xs;
      if ($match$.length >= 1) {
        const [scrut, ...rest] = $match$;
        return Ast.EMatch(
          scrut,
          refill(
            arms,
            rest,
            (a: MatchArm) => (_Option_isSome(a.guard) ? 2 : 1),
            _curry(2, (a: MatchArm, own: Expr[]) => {
              const $match$$ = _tuple(a.guard, own);
              if (
                typeof $match$$[0] === "object" &&
                $match$$[0]._tag === "Some" &&
                $match$$[1].length >= 2
              ) {
                const [, [guard, body]] = $match$$ as [
                  Extract<[Option<Expr>, Expr[]][0], { _tag: "Some" }>,
                  [Option<Expr>, Expr[]][1],
                ];
                return { ...a, guard: Some(guard) as Option<Expr>, body: body };
              }
              if (
                typeof $match$$[0] === "object" &&
                $match$$[0]._tag === "None" &&
                $match$$[1].length >= 1
              ) {
                const [, [body]] = $match$$ as [
                  Extract<[Option<Expr>, Expr[]][0], { _tag: "None" }>,
                  [Option<Expr>, Expr[]][1],
                ];
                return { ...a, body: body };
              }
              return a;
            }),
          ),
          sp,
        );
      }
      return e;
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return Ast.ERecord(
        refillEach(
          fields,
          xs,
          _curry(2, (f: Field, value: Expr) => ({ ...f, value: value })),
        ),
        _Option_map((s: Expr) => _Option_unwrapOr(s, _Array_get(length(fields), xs)), spread),
        sp,
      );
    }
    case "EField": {
      const { name, optional, span: sp } = $match;
      const $match$ = xs;
      if ($match$.length === 1) {
        const [target] = $match$;
        return Ast.EField(target, name, optional, sp);
      }
      return e;
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(
        refillEach(
          params,
          xs,
          _curry(2, (p: LoopParam, init: Expr) => ({ ...p, init: init })),
        ),
        _Option_unwrapOr(body, _Array_get(length(params), xs)),
        sp,
      );
    }
    case "ERecur": {
      const { span: sp } = $match;
      return Ast.ERecur(xs, sp);
    }
    case "ETuple": {
      const { span: sp } = $match;
      return Ast.ETuple(xs, sp);
    }
    case "EDo": {
      const { span: sp } = $match;
      return Ast.EDo(xs, sp);
    }
    case "EArr": {
      const { elements: elems, span: sp } = $match;
      return Ast.EArr(refillElems(elems, xs), sp);
    }
    case "EList": {
      const { elements: elems, span: sp } = $match;
      return Ast.EList(refillElems(elems, xs), sp);
    }
    case "ESet": {
      const { elements: elems, span: sp } = $match;
      return Ast.ESet(refillElems(elems, xs), sp);
    }
    case "EMap": {
      const { entries, span: sp } = $match;
      return Ast.EMap(
        _Array_flatMap(
          (i: number) => {
            const $match$ = _tuple(_Array_get(2 * i, xs), _Array_get(2 * i + 1, xs));
            if (
              typeof $match$[0] === "object" &&
              $match$[0]._tag === "Some" &&
              typeof $match$[1] === "object" &&
              $match$[1]._tag === "Some"
            ) {
              const [{ value: key }, { value }] = $match$ as [
                Extract<[Option<Expr>, Option<Expr>][0], { _tag: "Some" }>,
                Extract<[Option<Expr>, Option<Expr>][1], { _tag: "Some" }>,
              ];
              return [{ key: key, value: value }];
            }
            return [] as MapEntry[];
          },
          _Array_range(0, length(entries)),
        ),
        sp,
      );
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return Ast.EInterp(
        refill(
          parts,
          xs,
          (p: InterpPart) => length(interpExprs([p])),
          _curry(2, (p: InterpPart, own: Expr[]) => {
            const $match$ = _tuple(p, own);
            if (
              typeof $match$[0] === "object" &&
              $match$[0]._tag === "IPExpr" &&
              $match$[1].length >= 1
            ) {
              const [, [x]] = $match$ as [
                Extract<[InterpPart, Expr[]][0], { _tag: "IPExpr" }>,
                [InterpPart, Expr[]][1],
              ];
              return Ast.IPExpr(x);
            }
            return p;
          }),
        ),
        sp,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * An expression with its `children` replaced by `xs`, in the same order. It
 * is for a pass that carries state from one child to the next; `mapChildren` is
 * faster for the others. An expression that `xs` does not fit stays as it is.
 */
export const withChildren: _Curry<[e: Expr, xs: Expr[]], Expr> = _curry(2, withChildren$);
/**
 * The top-level expressions of a program, in order.
 */
export const stmtExprs: (stmts: Stmt[]) => Expr[] = (stmts: Stmt[]) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return [value];
      }
      case "SExpr": {
        const { value } = $match;
        return [value];
      }
      default: {
        return [] as Expr[];
      }
    }
  }, stmts);
/**
 * The direct parts of a type expression.
 */
export const typeChildren: (te: TypeExpr) => TypeExpr[] = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      return [] as TypeExpr[];
    }
    case "TyArrow": {
      const { from, to } = $match;
      return [from, to];
    }
    case "TyApp": {
      const { args } = $match;
      return args;
    }
    case "TyTuple": {
      const { elems } = $match;
      return elems;
    }
    case "TyList": {
      const { elem } = $match;
      return [elem];
    }
    case "TySized": {
      const { elem } = $match;
      return [elem];
    }
    case "TyQual": {
      const { args } = $match;
      return args;
    }
    case "TyLit": {
      return [] as TypeExpr[];
    }
    case "TyUnion": {
      const { members } = $match;
      return members;
    }
    case "TyFields": {
      const { fields } = $match;
      return map((f: AliasField) => f.fieldType, fields);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isUpperStart: (s: string) => boolean = (s: string) => {
  const $match = _Str_codeAt(0, s);
  switch ($match._tag) {
    case "Some": {
      const { value: c } = $match;
      return c >= 65 && c <= 90;
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const strayTypeVars$ = (params: string[], te: TypeExpr): { name: string; sp: Span }[] => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { name, span: sp } = $match;
      return isUpperStart(name) ||
        _Array_contains(name, primTypeNames) ||
        _Array_contains(name, params)
        ? ([] as { name: string; sp: Span }[])
        : [{ name: name, sp: sp }];
    }
    default: {
      return _Array_flatMap((t: TypeExpr) => strayTypeVars$(params, t), typeChildren(te));
    }
  }
};
/**
 * The type variables in `te` that are not in `params`. `Alias.Name` is always a
 * constructor (ADR 0046), so only its arguments can hide one.
 */
export const strayTypeVars: _Curry<[params: string[], te: TypeExpr], { name: string; sp: Span }[]> =
  _curry(2, strayTypeVars$);
const mapStmtExprs$ = (f: (a: Expr) => Expr, stmts: Stmt[]): Stmt[] =>
  map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan: ns, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(name, ns, annot, f(value), exported, doc, sp);
      }
      case "SExpr": {
        const { value, span: sp } = $match;
        return Ast.SExpr(f(value), sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
/**
 * The program with `f` applied to each `let` value and expression statement.
 */
export const mapStmtExprs: _Curry<[f: (a: Expr) => Expr, stmts: Stmt[]], Stmt[]> = _curry(
  2,
  mapStmtExprs$,
);
