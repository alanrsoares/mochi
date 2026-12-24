import type { Expr, Stmt, TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty, TypeAt } from "./types";

export type Mark = { fields: string[]; operands: string[] };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_flatMap,
  _Array_mapIndexed,
  _Array_reverse,
  _Array_sort,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _Set_fromArray,
  _Str_join,
  _Str_split,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _keyOf,
  _setAdd,
  _tuple,
  compare,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, synSpan } from "../ast/spans";
import { children, mapChildren, mapStmtExprs } from "../ast/walk";
import { tNumber } from "./schemes";
import * as Types from "./types";
import { rExtend, RowEmpty, RowExtend, tArrow, tRecord, TyRecord } from "./types";
/**
 * The prelude functions whose operators take vectors.
 */
export const vectorOps = _Set_fromArray(["add", "sub", "mul", "negate"]);
const isNumber: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number"
      ? true
      : _v._tag === "TySingleton"
        ? (({ base }) => base === "number")(_v)
        : false)(t);
const numberLabels: (row: Row) => Option<string[]> = (row: Row) =>
  ((_v) =>
    _v._tag === "RowEmpty"
      ? (Some([] as string[]) as Option<string[]>)
      : _v._tag === "RowExtend" &&
          _v.optional === false &&
          (({ label, fieldType: t, rest }) => isNumber(t))(_v)
        ? (({ label, fieldType: t, rest }) =>
            _Option_map((ls: string[]) => [label, ...ls], numberLabels(rest)))(_v)
        : (None as Option<string[]>))(row);
/**
 * The fields of a vector type, in order: `"xy"`, `"xyz"` or `"xyzw"`. `t` has no
 * solved variables left.
 */
export const vectorFields: (t: Ty) => Option<string> = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return _Option_flatMap(
        (ls: string) =>
          ((_v) =>
            _v === "xy"
              ? (Some("xy") as Option<string>)
              : _v === "xyz"
                ? (Some("xyz") as Option<string>)
                : _v === "wxyz"
                  ? (Some("xyzw") as Option<string>)
                  : (None as Option<string>))(ls),
        _Option_map((ls: string[]) => _Str_join("", _Array_sort(ls)), numberLabels(row)),
      );
    }
    default: {
      return None as Option<string>;
    }
  }
};
/**
 * The type of a vector with these fields.
 */
export const vectorTy: (fields: string) => Ty = (fields: string) =>
  tRecord(
    reduce(
      _curry(2, (row: Row, label: string) => rExtend(label, tNumber, row)),
      RowEmpty as Row,
      _Array_reverse(_Str_split("", fields)),
    ),
  );
const vectorMark$ = (fields: string, operands: boolean[]): string =>
  `op ${fields} ${_Str_join(
    "",
    map((v: boolean) => (v ? "v" : "n"), operands),
  )}`;
export const vectorMark: _Curry<[fields: string, operands: boolean[]], string> = _curry(
  2,
  vectorMark$,
);

const readMark: (origin: Option<string>) => Option<Mark> = (origin: Option<string>) =>
  ((_v) =>
    _v._tag === "Some" && _v.value.length === 3 && _v.value[0] === "op"
      ? (({ value: [, fields, operands] }) =>
          Some({
            fields: _Str_split("", fields),
            operands: _Str_split("", operands),
          }) as Option<Mark>)(_v as Extract<Option<string[]>, { _tag: "Some" }>)
      : (None as Option<Mark>))(_Option_map(_Str_split(" "), origin));
const isAtom: (e: Expr) => boolean = (e: Expr) =>
  ((_v) =>
    _v._tag === "ERef"
      ? true
      : _v._tag === "ENum"
        ? true
        : _v._tag === "EField" && _v.optional === false
          ? (({ target }) => isAtom(target))(_v)
          : _v._tag === "ECall" &&
              _v.fn._tag === "ERef" &&
              _v.fn.name === "negate" &&
              _v.args.length === 1 &&
              _v.args[0]._tag === "ENum" &&
              _v.origin._tag === "Some" &&
              _v.origin.value === "op"
            ? true
            : false)(e);
const isMarked: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { origin } = $match;
      return _Option_isSome(readMark(origin));
    }
    default: {
      return false;
    }
  }
};
const boundOperands: (e: Expr) => Expr[] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" && (({ args }) => isMarked(e))(_v)
      ? (({ args }) => _Array_flatMap(boundOperands, args))(_v)
      : isAtom(e)
        ? ([] as Expr[])
        : [e])(e);
const tempOf: (e: Expr) => string = (e: Expr) => `$v${show(exprSpan(e).start)}`;
const callSpan = (at: SpanAt, i: number): SpanAt => synSpan(at, 4 * i);
const calleeSpan = (at: SpanAt, i: number): SpanAt => synSpan(at, 4 * i + 1);
const operandSpan = (at: SpanAt, i: number, k: number): SpanAt => synSpan(at, 4 * i + 2 + k);
const component = (e: Expr, i: number, field: string): Expr =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef"
      ? (({ fn: { name, span: at }, args, origin }) =>
          _Option_match(
            readMark(origin),
            () => e,
            (mark) =>
              Ast.ECall(
                Ast.ERef(name, calleeSpan(at, i)),
                componentArgs(mark.operands, args, i, field, at, 0),
                Some("op") as Option<string>,
                callSpan(at, i),
              ),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : e)(e);
const componentArgs = (
  operands: string[],
  args: Expr[],
  i: number,
  field: string,
  at: SpanAt,
  k: number,
): Expr[] =>
  ((_v) =>
    _v[0].length >= 1 && _v[1].length >= 1
      ? (([[kind, ...kinds], [arg, ...rest]]) => [
          componentArg(kind, arg, i, field, operandSpan(at, i, k)),
          ...componentArgs(kinds, rest, i, field, at, k + 1),
        ])(_v)
      : ([] as Expr[]))(_tuple(operands, args));
const componentArg = (kind: string, arg: Expr, i: number, field: string, sp: SpanAt): Expr =>
  isMarked(arg)
    ? component(arg, i, field)
    : ((value: Expr) => (kind === "v" ? Ast.EField(value, field, false, sp) : value))(
        isAtom(arg) ? arg : Ast.ERef(tempOf(arg), exprSpan(arg)),
      );
/**
 * `e` with each marked call as a record of number operators. A tree of marked
 * calls makes one record. An operand that is not a name, a field path or a number
 * gets a name first, from left to right, so it runs once:
 *
 * `f(p) * 2 + q` is `let $v0 = f(p) in { x: $v0.x * 2 + q.x, … }`.
 */
export const lowerVectors: (e: Expr) => Expr = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { origin, span: sp } = $match;
      const $match$ = readMark(origin);
      switch ($match$._tag) {
        case "None": {
          return mapChildren(e, lowerVectors);
        }
        case "Some": {
          const { value: mark } = $match$;
          return reduce(
            _curry(2, (body: Expr, operand: Expr) =>
              Ast.ELetIn(
                tempOf(operand),
                exprSpan(operand),
                None as Option<TypeExpr>,
                lowerVectors(operand),
                body,
                sp,
              ),
            ),
            Ast.ERecord(
              _Array_mapIndexed(
                _curry(2, (name: string, i: number) => ({
                  name: name,
                  nameSpan: sp,
                  value: component(e, i, name),
                })),
                mark.fields,
              ),
              None as Option<Expr>,
              sp,
            ),
            _Array_reverse(boundOperands(e)),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return mapChildren(e, lowerVectors);
    }
  }
};
/**
 * The program with every marked call written out.
 */
export const lowerStmtVectors: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) =>
  mapStmtExprs(lowerVectors, stmts);
/**
 * The types of the nodes that `lowerVectors` makes in `e`.
 */
export const vectorTys: (e: Expr) => TypeAt[] = (e: Expr) => {
  const inner = _Array_flatMap(vectorTys, children(e));
  return ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef"
      ? (({ fn: { span: at }, args, origin }) =>
          _Option_match(
            readMark(origin),
            () => inner,
            (mark) =>
              _Array_concat(
                inner,
                _Array_flatMap(
                  (tys: TypeAt[]) => tys,
                  _Array_mapIndexed(
                    _curry(2, (_: string, i: number) => nodeTys(at, i, args) as TypeAt[]),
                    mark.fields,
                  ),
                ),
              ),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : inner)(e);
};
const typeAt = (span: { end: number; start: number }, ty: Ty): TypeAt => ({
  span: span,
  ty: ty,
  sym: None,
});
const nodeTys: <A>(at: SpanAt, i: number, args: A[]) => TypeAt[] = _curry(
  3,
  <A>(at: SpanAt, i: number, args: A[]) => [
    typeAt(callSpan(at, i), tNumber),
    typeAt(
      calleeSpan(at, i),
      reduce(
        _curry(2, (t: Ty, _: A) => tArrow(tNumber, t)),
        tNumber,
        args,
      ),
    ),
    typeAt(operandSpan(at, i, 0), tNumber),
    typeAt(operandSpan(at, i, 1), tNumber),
  ],
);
