import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  SeqElem,
  Stmt,
  TypeExpr,
} from "./ast";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _List_concat,
  _Option_map,
  _Option_mapOr,
  _curry,
  _list,
  _tuple,
  concat,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "./ast";
const isOp: (origin: Option<string>) => boolean = (origin: Option<string>) =>
  ((_v) => (_v._tag === "Some" && _v.value === "op" ? true : false))(origin);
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
      if ($loopMatch._tag === "LPLabeled") {
        const { name, optional, defaultValue: dflt } = $loopMatch;
        return Some(_tuple(name, optional, dflt)) as Option<[string, boolean, Option<Expr>]>;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<[string, boolean, Option<Expr>]>;
    }
  }
};
/**
 * The defaults of a lambda's labeled parameters, in order.
 */
export const paramDefaults: (params: LamParam[]) => Expr[] = (params: LamParam[]) =>
  _Array_flatMap(
    (p: LamParam) =>
      ((_v) =>
        _v._tag === "Some" && _v.value[2]._tag === "Some"
          ? (({ value: [, , { value: d }] }) => [d])(
              _v as Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }> & {
                value: [
                  Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][0],
                  Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][1],
                  Extract<
                    Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][2],
                    { _tag: "Some" }
                  >,
                ];
              },
            )
          : ([] as Expr[]))(labelOf(p)),
    params,
  );
const mapDefault$ = (p: LamParam, f: (a: Expr) => Expr): LamParam =>
  ((_v) =>
    _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
      ? (({ name, annot, optional, defaultValue: { value: d } }) =>
          Ast.LPLabeled(name, annot, optional, Some(f(d)) as Option<Expr>))(
          _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
            defaultValue: Extract<
              Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
              { _tag: "Some" }
            >;
          },
        )
      : _v._tag === "LPSpanned"
        ? (({ param: inner, nameSpans: sps }) => Ast.LPSpanned(mapDefault$(inner, f), sps))(_v)
        : p)(p);
/**
 * A parameter with `f` applied to its default.
 */
export const mapDefault: _Curry<[p: LamParam, f: (a: Expr) => Expr], LamParam> = _curry(
  2,
  mapDefault$,
);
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
        map((p: LamParam) => mapDefault$(p, f), params),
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
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
