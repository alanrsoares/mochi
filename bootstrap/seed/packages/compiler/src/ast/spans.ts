import type { Expr, Pattern, Span, TypeExpr } from "./ast";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_get,
  _Option_exists,
  _Option_flatMap,
  _Option_map,
  _curry,
  length,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "./ast";
export const exprSpan: (e: Expr) => Span = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const endsAt = (es: Expr[], sp: Span): boolean =>
  _Option_exists((e: Expr) => exprSpan(e).end === sp.end, _Array_get(length(es) - 1, es));
/**
 * What a `let` binds a name in: its body, for each form of `let`.
 */
const letBody: (e: Expr) => Option<Expr> = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    const { body } = $match;
    return Some(body) as Option<Expr>;
  }
  if (typeof $match === "object" && $match._tag === "ELetBind") {
    const { body } = $match;
    return Some(body) as Option<Expr>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ELambda" &&
    $match.fn.params.length === 1 &&
    $match.args.length === 1 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: { body },
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return Some(body) as Option<Expr>;
  }
  return None as Option<Expr>;
};
/**
 * The statements after `let x = v;`, where `e` is the body of that `let`
 * (ADR 0272); `None` when the source has `in`. The parser keeps them in a
 * block that has no `}` of its own, so it ends where its last expression ends.
 * A `let` that comes next needs no such block.
 */
export const restOfBlock: (e: Expr) => Option<Expr[]> = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EDo": {
      const { exprs: es, span: sp } = $match;
      return endsAt(es, sp) ? (Some(es) as Option<Expr[]>) : (None as Option<Expr[]>);
    }
    default: {
      return _Option_map((_: Expr[]) => [e], _Option_flatMap(restOfBlock, letBody(e)));
    }
  }
};
export const patSpan: (p: Pattern) => Span = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const typeSpan: (t: TypeExpr) => Span = (t: TypeExpr) => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyArrow": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyApp": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyList": {
      const { span: sp } = $match;
      return sp;
    }
    case "TySized": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyQual": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyUnion": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyFields": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * One number for both ends: a table with numbers as keys is several times faster than
 * one with text. It is exact for a source of less than 2^26 characters (64 MiB).
 */
export const spanKey: (sp: Span) => number = (sp: Span) => sp.start * 67108864 + sp.end;
const synSpan$ = (sp: Span, k: number): Span => ({ start: sp.start, end: sp.start - 1 - k });
/**
 * The span of the `k`th node that a wasm lowering makes for the node at `sp`
 * (ADR 0212). It ends before it starts, so no source node has it, and every
 * span that holds `sp` holds it.
 */
export const synSpan: _Curry<[sp: Span, k: number], Span> = _curry(2, synSpan$);
/**
 * The span under which inference keeps the type of the place that a pattern reads. The
 * pattern itself has the type of what it matches. No source node has this span.
 */
export const placeSpan: (sp: Span) => Span = (sp: Span) => ({ start: sp.start, end: -1 - sp.end });
