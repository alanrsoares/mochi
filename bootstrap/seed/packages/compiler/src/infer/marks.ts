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
  _Option_isSome,
  _Option_match,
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
} from "@mochi/compiler/runtime";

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
const withMarks = (marks: Map<string, string>, e: Expr): Expr =>
  ((_v) =>
    _v._tag === "ELetBind"
      ? (({ param, paramSpan: psp, monad, value, body, span: sp }) =>
          Ast.ELetBind(
            param,
            psp,
            _Option_unwrapOr(monad, _Map_get(spanKey(sp), marks)),
            value,
            body,
            sp,
          ))(_v)
      : _v._tag === "EField"
        ? (({ target, name, optional, span: sp }) =>
            ((_v) =>
              _v._tag === "Some" && _v.value === "swizzle"
                ? swizzleCall(target, name, sp)
                : ((found) => Ast.EField(target, name, optional || _Option_isSome(found), sp))(_v))(
              _Map_get(spanKey(sp), marks),
            ))(_v)
        : _v._tag === "ERecord" && _v.spread._tag === "Some"
          ? ((record) =>
              (({ span: sp }) => (_Map_has(spanKey(sp), marks) ? updateCall(record, sp) : record))(
                record,
              ))(
              _v as Extract<Expr, { _tag: "ERecord" }> & {
                spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "Some" }>;
              },
            )
          : _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "op"
            ? (({ fn, args, span: sp }) =>
                Ast.ECall(
                  fn,
                  args,
                  Some(_Option_unwrapOr("op", _Map_get(spanKey(sp), marks))) as Option<string>,
                  sp,
                ))(
                _v as Extract<Expr, { _tag: "ECall" }> & {
                  origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
                },
              )
            : _v._tag === "ECall" && _v.origin._tag === "None"
              ? (({ fn, args, span: sp }) => Ast.ECall(fn, args, _Map_get(spanKey(sp), marks), sp))(
                  _v as Extract<Expr, { _tag: "ECall" }> & {
                    origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
                  },
                )
              : _v._tag === "EPipe"
                ? ((pipe) =>
                    (({ left, right, fast, span: sp }) =>
                      _Option_match(
                        _Map_get(spanKey(sp), marks),
                        () => pipe,
                        (origin) => markedPipe(pipeAsCall(left, right, fast, sp), origin),
                      ))(pipe))(_v)
                : ((other) => other)(_v))(mapChildren(e, (x: Expr) => withMarks(marks, x)));
const applyMarks$ = (stmts: Stmt[], marks: Map<string, string>): Stmt[] =>
  _Map_size(marks) === 0 ? stmts : mapStmtExprs((e: Expr) => withMarks(marks, e), stmts);
export const applyMarks: _Curry<[stmts: Stmt[], marks: Map<string, string>], Stmt[]> = _curry(
  2,
  applyMarks$,
);
