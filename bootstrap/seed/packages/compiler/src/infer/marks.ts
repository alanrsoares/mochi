import type { Expr, Stmt } from "../ast/ast";
import type { St } from "./types";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Map_get,
  _Map_has,
  _Map_set,
  _Map_size,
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
  _pSame,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { mapChildren } from "../ast/walk";
import * as Types from "./types";
const mark$ = (e: Expr, value: string, st: St): St => ({
  ...st,
  marks: _Map_set(spanKey(exprSpan(e)), value, st.marks),
});
export const mark: _Curry<[e: Expr, value: string, st: St], St> = _curry(3, mark$);
const withMarks = (marks: Map<string, string>, e: Expr): Expr => {
  const $match = mapChildren(e, (x: Expr) => withMarks(marks, x));
  switch ($match._tag) {
    case "ELetBind": {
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
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return Ast.EField(target, name, optional || _Map_has(spanKey(sp), marks), sp);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const applyMarks$ = (stmts: Stmt[], marks: Map<string, string>): Stmt[] =>
  _Map_size(marks) === 0
    ? stmts
    : map((st: Stmt) => {
        const $match = st;
        switch ($match._tag) {
          case "SLet": {
            const { name, nameSpan: ns, annot, value, exported, doc, span: sp } = $match;
            return Ast.SLet(name, ns, annot, withMarks(marks, value), exported, doc, sp);
          }
          case "SExpr": {
            const { value, span: sp } = $match;
            return Ast.SExpr(withMarks(marks, value), sp);
          }
          default: {
            const other = $match;
            return other;
          }
        }
      }, stmts);
export const applyMarks: _Curry<[stmts: Stmt[], marks: Map<string, string>], Stmt[]> = _curry(
  2,
  applyMarks$,
);
