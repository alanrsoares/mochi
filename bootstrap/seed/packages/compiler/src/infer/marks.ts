import type { Expr, Stmt } from "../ast/ast";
import type { St } from "./types";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Map_get,
  _Map_has,
  _Map_set,
  _Map_size,
  _Option_isSome,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOf,
  _pOrder,
  _pPut,
  _pRead,
  _pSame,
  _pTrieOf,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan, spanKey } from "../ast/spans";
import { mapChildren, mapStmtExprs } from "../ast/walk";
import * as Types from "./types";
import { swizzleCall, updateCall } from "./vectors";
const mark$ = (e: Expr, value: string, st: St): St => ({
  ...st,
  marks: _Map_set(spanKey(exprSpan(e)), value, st.marks),
});
export const mark: _Curry<[e: Expr, value: string, st: St], St> = _curry(3, mark$);
const markedPipe = (call: Expr, origin: string): Expr => {
  const $match = call;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, span: sp } = $match;
      return Ast.ECall(fn, args, Some(origin) as Option<string>, sp);
    }
    case "ELetIn": {
      const { name, nameSpan: nsp, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, nsp, annot, value, markedPipe(body, origin), sp);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const withMarks = (marks: Map<string, string>, e: Expr): Expr => {
  const $match = mapChildren(e, (x: Expr) => withMarks(marks, x));
  if ($match._tag === "ELetBind") {
    const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
    return Ast.ELetBind(
      param,
      psp,
      _Option_unwrapOr(monad, _Map_get(spanKey(sp), marks)),
      value,
      body,
      sp,
    );
  }
  if ($match._tag === "EField") {
    const { target, name, optional, span: sp } = $match;
    const $match$ = _Map_get(spanKey(sp), marks);
    if ($match$._tag === "Some" && $match$.value === "swizzle") {
      return swizzleCall(target, name, sp);
    }
    {
      const found = $match$;
      return Ast.EField(target, name, optional || _Option_isSome(found), sp);
    }
  }
  if ($match._tag === "ERecord" && $match.spread._tag === "Some") {
    const { span: sp } = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "Some" }>;
    };
    const record = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "Some" }>;
    };
    return _Map_has(spanKey(sp), marks) ? updateCall(record, sp) : record;
  }
  if ($match._tag === "ECall" && $match.origin._tag === "Some" && $match.origin.value === "op") {
    const {
      fn,
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return Ast.ECall(
      fn,
      args,
      Some(_Option_unwrapOr("op", _Map_get(spanKey(sp), marks))) as Option<string>,
      sp,
    );
  }
  if ($match._tag === "ECall" && $match.origin._tag === "None") {
    const {
      fn,
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return Ast.ECall(fn, args, _Map_get(spanKey(sp), marks), sp);
  }
  if ($match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    const pipe = $match;
    const $match$ = _Map_get(spanKey(sp), marks);
    switch ($match$._tag) {
      case "Some": {
        const { value: origin } = $match$;
        return markedPipe(pipeAsCall(left, right, fast, sp), origin);
      }
      case "None": {
        return pipe;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  {
    const other = $match;
    return other;
  }
};
const applyMarks$ = (stmts: Stmt[], marks: Map<string, string>): Stmt[] =>
  _Map_size(marks) === 0 ? stmts : mapStmtExprs((e: Expr) => withMarks(marks, e), stmts);
export const applyMarks: _Curry<[stmts: Stmt[], marks: Map<string, string>], Stmt[]> = _curry(
  2,
  applyMarks$,
);
