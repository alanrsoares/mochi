import type { Expr, Field, Stmt, TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty, TypeAt } from "./types";

export type Mark = { origin: Option<string>; fields: string[]; operands: string[] };
export type Pad = { fields: string[]; toVector: boolean };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_every,
  _Array_flatMap,
  _Array_mapIndexed,
  _Array_reverse,
  _Array_sort,
  _List_concat,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Set_fromArray,
  _Str_contains,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _keyOf,
  _list,
  _setAdd,
  _tuple,
  compare,
  concat,
  filter,
  length,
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
export const vectorOps = _Set_fromArray(["add", "sub", "mul", "div", "negate"]);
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
const allIn = (letters: string, name: string): boolean =>
  _Array_every((letter: string) => _Str_contains(letter, letters), _Str_split("", name));
/**
 * Can `name` be a swizzle: two to four of the letters `xyzw`?
 */
export const isSwizzle: (name: string) => boolean = (name: string) => {
  const count: number = _Str_length(name);
  return count > 1 && count < 5 && allIn("xyzw", name);
};
const swizzleTy$ = (fields: string, name: string): Option<Ty> =>
  isSwizzle(name) && allIn(fields, name)
    ? (Some(vectorTy(_Str_slice(0, _Str_length(name), "xyzw"))) as Option<Ty>)
    : (None as Option<Ty>);
/**
 * The type of the swizzle `name` on a vector with these fields.
 */
export const swizzleTy: _Curry<[fields: string, name: string], Option<Ty>> = _curry(2, swizzleTy$);
const swizzleCall$ = (target: Expr, name: string, sp: SpanAt): Expr =>
  Ast.ECall(Ast.ERef(name, sp), [target], Some("swizzle") as Option<string>, sp);
/**
 * `q.xz` as a marked call.
 */
export const swizzleCall: _Curry<[target: Expr, name: string, sp: SpanAt], Expr> = _curry(
  3,
  swizzleCall$,
);
const updateCall$ = (record: Expr, sp: SpanAt): Expr =>
  Ast.ECall(Ast.ERef("update", sp), [record], Some("update") as Option<string>, sp);
/**
 * `{ ...q, xz: v }` as a marked call.
 */
export const updateCall: _Curry<[record: Expr, sp: SpanAt], Expr> = _curry(2, updateCall$);
const vectorMark$ = (word: string, fields: string, operands: boolean[]): string =>
  `${word} ${fields} ${_Str_join(
    "",
    map((v: boolean) => (v ? "v" : "n"), operands),
  )}`;
export const vectorMark: _Curry<[word: string, fields: string, operands: boolean[]], string> =
  _curry(3, vectorMark$);
const padMark$ = (fields: string, toVector: boolean): string =>
  vectorMark$("pad", fields, [toVector]);
/**
 * The mark of a call that takes each vector as a `Vec4`. `toVector` says that it
 * gives a vector, and not a number.
 */
export const padMark: _Curry<[fields: string, toVector: boolean], string> = _curry(2, padMark$);

const readMark: (origin: Option<string>) => Option<Mark> = (origin: Option<string>) =>
  ((_v) =>
    _v._tag === "Some" &&
    _v.value.length === 3 &&
    (({ value: [word, fields, operands] }) => word === "op" || word === "fn")(
      _v as Extract<Option<string[]>, { _tag: "Some" }>,
    )
      ? (({ value: [word, fields, operands] }) =>
          Some({
            origin: word === "op" ? (Some("op") as Option<string>) : (None as Option<string>),
            fields: _Str_split("", fields),
            operands: _Str_split("", operands),
          }) as Option<Mark>)(_v as Extract<Option<string[]>, { _tag: "Some" }>)
      : (None as Option<Mark>))(_Option_map(_Str_split(" "), origin));

const readPad: (origin: Option<string>) => Option<Pad> = (origin: Option<string>) =>
  ((_v) =>
    _v._tag === "Some" && _v.value.length === 3 && _v.value[0] === "pad"
      ? (({ value: [, fields, result] }) =>
          Some({ fields: _Str_split("", fields), toVector: result === "v" }) as Option<Pad>)(
          _v as Extract<Option<string[]>, { _tag: "Some" }>,
        )
      : (None as Option<Pad>))(_Option_map(_Str_split(" "), origin));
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
const isMarked: (e: Expr) => boolean = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "swizzle"
      ? true
      : _v._tag === "ECall"
        ? (({ origin }) => _Option_isSome(readMark(origin)))(_v)
        : false)(e);
const boundOperands: (e: Expr) => Expr[] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 1 &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "swizzle"
      ? (({ args: [target] }) => (isAtom(target) ? ([] as Expr[]) : [target]))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _v._tag === "ECall" && (({ args }) => isMarked(e))(_v)
        ? (({ args }) => _Array_flatMap(boundOperands, args))(_v)
        : isAtom(e)
          ? ([] as Expr[])
          : [e])(e);
const tempOf: (e: Expr) => string = (e: Expr) => `$v${show(exprSpan(e).start)}`;
const tokenOf: (fn: Expr) => SpanAt = (fn: Expr) => {
  const sp: SpanAt = exprSpan(fn);
  return { start: sp.end - 1, end: sp.end };
};
const callSpan = (at: SpanAt, i: number): SpanAt => synSpan(at, 5 * i);
const calleeSpan = (at: SpanAt, i: number): SpanAt => synSpan(at, 5 * i + 1);
const operandSpan = (at: SpanAt, i: number, k: number): SpanAt => synSpan(at, 5 * i + 2 + k);
const calleeAt = (fn: Expr, sp: SpanAt): Expr => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return Ast.ERef(name, sp);
    }
    case "EField": {
      const { target, name, optional } = $match;
      return Ast.EField(target, name, optional, sp);
    }
    default: {
      return fn;
    }
  }
};
const letterSpan = (name: string, sp: SpanAt, i: number): SpanAt =>
  synSpan({ start: sp.end - _Str_length(name), end: sp.end }, i);
const atomOf: (e: Expr) => Expr = (e: Expr) => (isAtom(e) ? e : Ast.ERef(tempOf(e), exprSpan(e)));
const component = (e: Expr, i: number, field: string): Expr =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.args.length === 1 &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "swizzle"
      ? (({ fn: { name }, args: [target], span: sp }) =>
          Ast.EField(atomOf(target), _Str_slice(i, i + 1, name), false, letterSpan(name, sp, i)))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _v._tag === "ECall"
        ? (({ fn, args, origin }) =>
            ((at: SpanAt) => {
              const $match = readMark(origin);
              switch ($match._tag) {
                case "Some": {
                  const { value: mark } = $match;
                  return Ast.ECall(
                    calleeAt(fn, calleeSpan(at, i)),
                    componentArgs(mark.operands, args, i, field, at, 0),
                    mark.origin,
                    callSpan(at, i),
                  );
                }
                case "None": {
                  return e;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            })(tokenOf(fn)))(_v)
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
    : ((value: Expr) => (kind === "v" ? Ast.EField(value, field, false, sp) : value))(atomOf(arg));
const bound = (operands: Expr[], body: Expr, sp: SpanAt): Expr =>
  reduce(
    _curry(2, (inner: Expr, operand: Expr) =>
      Ast.ELetIn(
        tempOf(operand),
        exprSpan(operand),
        None as Option<TypeExpr>,
        lowerVectors(operand),
        inner,
        sp,
      ),
    ),
    body,
    _Array_reverse(operands),
  );
const lowerTree = (e: Expr, fields: string[], sp: SpanAt): Expr =>
  bound(
    boundOperands(e),
    Ast.ERecord(
      _Array_mapIndexed(
        _curry(2, (name: string, i: number) => ({
          name: name,
          nameSpan: sp,
          value: component(e, i, name),
        })),
        fields,
      ),
      None as Option<Expr>,
      sp,
    ),
    sp,
  );
const padSpan = (at: SpanAt, k: number): SpanAt => synSpan(at, 2 + 5 * k);
const padFieldSpan = (at: SpanAt, k: number, i: number): SpanAt => synSpan(at, 3 + 5 * k + i);
const resultSpan: <A>(at: SpanAt, args: A[], i: number) => SpanAt = _curry(
  3,
  <A>(at: SpanAt, args: A[], i: number) => padFieldSpan(at, length(args), i),
);
const padded: <A>(arg: Expr, fields: A[], at: SpanAt, k: number, sp: SpanAt) => Expr = _curry(
  5,
  <A>(arg: Expr, fields: A[], at: SpanAt, k: number, sp: SpanAt) =>
    Ast.ERecord(
      _Array_mapIndexed(
        _curry(2, (name: string, i: number) => ({
          name: name,
          nameSpan: sp,
          value:
            i < length(fields)
              ? componentArg("v", arg, i, name, padFieldSpan(at, k, i))
              : Ast.ENum(0, "0", padFieldSpan(at, k, i)),
        })),
        _Str_split("", "xyzw"),
      ),
      None as Option<Expr>,
      padSpan(at, k),
    ),
);
const lowerPad = (fn: Expr, args: Expr[], pad: Pad, sp: SpanAt): Expr => {
  const at: SpanAt = tokenOf(fn);
  const callAt: SpanAt = pad.toVector ? callSpan(at, 0) : sp;
  const call: Expr = Ast.ECall(
    calleeAt(fn, calleeSpan(at, 0)),
    _Array_mapIndexed(
      _curry(2, (arg: Expr, k: number) => padded(arg, pad.fields, at, k, sp)),
      args,
    ),
    None as Option<string>,
    callAt,
  );
  const temp: string = `$v${show(at.start)}`;
  return bound(
    _Array_flatMap(boundOperands, args),
    pad.toVector
      ? Ast.ELetIn(
          temp,
          callAt,
          None as Option<TypeExpr>,
          call,
          Ast.ERecord(
            _Array_mapIndexed(
              _curry(2, (name: string, i: number) => ({
                name: name,
                nameSpan: sp,
                value: Ast.EField(Ast.ERef(temp, callAt), name, false, resultSpan(at, args, i)),
              })),
              pad.fields,
            ),
            None as Option<Expr>,
            sp,
          ),
          sp,
        )
      : call,
    sp,
  );
};
const writes = (f: Field, value: Expr): Field[] =>
  isSwizzle(f.name)
    ? _Array_mapIndexed(
        _curry(2, (name: string, i: number) => ({
          name: name,
          nameSpan: f.nameSpan,
          value: Ast.EField(value, _Str_slice(i, i + 1, "xyzw"), false, synSpan(f.nameSpan, i)),
        })),
        _Str_split("", f.name),
      )
    : [{ ...f, value: value }];
const lowerUpdate = (fields: Field[], base: Expr, sp: SpanAt): Expr =>
  _Array_every((f: Field) => !isSwizzle(f.name) || isAtom(f.value), fields)
    ? Ast.ERecord(
        _Array_flatMap((f: Field) => writes(f, lowerVectors(f.value)), fields),
        Some(lowerVectors(base)) as Option<Expr>,
        sp,
      )
    : bound(
        filter((e: Expr) => !isAtom(e), [base, ...map((f: Field) => f.value, fields)]),
        Ast.ERecord(
          _Array_flatMap((f: Field) => writes(f, atomOf(f.value)), fields),
          Some(atomOf(base)) as Option<Expr>,
          sp,
        ),
        sp,
      );
/**
 * `e` with each marked call as a record of numbers. A tree of marked
 * calls makes one record. An operand that is not a name, a field path or a number
 * gets a name first, from left to right, so it runs once:
 *
 * `f(p) * 2 + q` is `let $v0 = f(p) in { x: $v0.x * 2 + q.x, … }`.
 */
export const lowerVectors: (e: Expr) => Expr = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 1 &&
    _v.args[0]._tag === "ERecord" &&
    _v.args[0].spread._tag === "Some" &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "update"
      ? (({
          args: [
            {
              fields,
              spread: { value: base },
            },
          ],
          span: sp,
        }) => lowerUpdate(fields, base, sp))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            args: [
              Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERecord" }> & {
                spread: Extract<
                  Extract<
                    Extract<Expr, { _tag: "ECall" }>["args"][number],
                    { _tag: "ERecord" }
                  >["spread"],
                  { _tag: "Some" }
                >;
              },
            ];
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _v._tag === "ECall" &&
          _v.fn._tag === "ERef" &&
          _v.origin._tag === "Some" &&
          _v.origin.value === "swizzle"
        ? (({ fn: { name }, span: sp }) =>
            lowerTree(e, _Str_split("", _Str_slice(0, _Str_length(name), "xyzw")), sp))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
            },
          )
        : _v._tag === "ECall"
          ? (({ fn, args, origin, span: sp }) =>
              ((_v) =>
                _v[0]._tag === "Some"
                  ? (([{ value: mark }]) => lowerTree(e, mark.fields, sp))(
                      _v as [
                        Extract<[Option<Mark>, Option<Pad>][0], { _tag: "Some" }>,
                        [Option<Mark>, Option<Pad>][1],
                      ],
                    )
                  : _v[1]._tag === "Some"
                    ? (([, { value: pad }]) => lowerPad(fn, args, pad, sp))(
                        _v as [
                          [Option<Mark>, Option<Pad>][0],
                          Extract<[Option<Mark>, Option<Pad>][1], { _tag: "Some" }>,
                        ],
                      )
                    : mapChildren(e, lowerVectors))(_tuple(readMark(origin), readPad(origin))))(_v)
          : mapChildren(e, lowerVectors))(e);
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
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "swizzle"
      ? (({ fn: { name }, span: sp }) =>
          concat(letterTys(name, (i: number) => letterSpan(name, sp, i)) as TypeAt[], inner))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _v._tag === "ECall" &&
          _v.args.length === 1 &&
          _v.args[0]._tag === "ERecord" &&
          _v.origin._tag === "Some" &&
          _v.origin.value === "update"
        ? (({ args: [{ fields }] }) =>
            concat(
              _Array_flatMap(
                (f: Field) => letterTys(f.name, (i: number) => synSpan(f.nameSpan, i)) as TypeAt[],
                filter((f: Field) => isSwizzle(f.name), fields),
              ),
              inner,
            ))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              args: [
                Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERecord" }>,
              ];
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
            },
          )
        : _v._tag === "ECall"
          ? (({ fn, args, origin }) =>
              ((at: SpanAt) =>
                ((_v) =>
                  _v[0]._tag === "Some"
                    ? (([{ value: mark }]) =>
                        _Array_concat(
                          inner,
                          _Array_flatMap(
                            (tys: TypeAt[]) => tys,
                            _Array_mapIndexed(
                              _curry(2, (_: string, i: number) => nodeTys(at, i, args) as TypeAt[]),
                              mark.fields,
                            ),
                          ),
                        ))(
                        _v as [
                          Extract<[Option<Mark>, Option<Pad>][0], { _tag: "Some" }>,
                          [Option<Mark>, Option<Pad>][1],
                        ],
                      )
                    : _v[1]._tag === "Some"
                      ? (([, { value: pad }]) => concat(padTys(at, args, pad) as TypeAt[], inner))(
                          _v as [
                            [Option<Mark>, Option<Pad>][0],
                            Extract<[Option<Mark>, Option<Pad>][1], { _tag: "Some" }>,
                          ],
                        )
                      : inner)(_tuple(readMark(origin), readPad(origin))))(tokenOf(fn)))(_v)
          : inner)(e);
};
const typeAt = (span: { end: number; start: number }, ty: Ty): TypeAt => ({
  span: span,
  ty: ty,
  sym: None,
});
const letterTys = (name: string, spanAt: (a: number) => { end: number; start: number }): TypeAt[] =>
  _Array_mapIndexed(
    _curry(2, (_: string, i: number) => typeAt(spanAt(i), tNumber)),
    _Str_split("", name),
  );
const calleeTy: <A>(args: A[], argT: Ty, resultT: Ty) => Ty = _curry(
  3,
  <A>(args: A[], argT: Ty, resultT: Ty) =>
    reduce(
      _curry(2, (t: Ty, _: A) => tArrow(argT, t)),
      resultT,
      args,
    ),
);
const nodeTys: <A>(at: SpanAt, i: number, args: A[]) => TypeAt[] = _curry(
  3,
  <A>(at: SpanAt, i: number, args: A[]) => [
    typeAt(callSpan(at, i), tNumber),
    typeAt(calleeSpan(at, i), calleeTy(args, tNumber, tNumber)),
    ..._Array_mapIndexed(
      _curry(2, (_: A, k: number) => typeAt(operandSpan(at, i, k), tNumber)),
      args,
    ),
  ],
);
const fourTimes: (spanAt: (a: number) => SpanAt) => TypeAt[] = (spanAt: (a: number) => SpanAt) =>
  map((i: number) => typeAt(spanAt(i), tNumber), [0, 1, 2, 3]);
const padTys: <A>(at: SpanAt, args: A[], pad: Pad) => TypeAt[] = _curry(
  3,
  <A>(at: SpanAt, args: A[], pad: Pad) => {
    const vec4: Ty = vectorTy("xyzw");
    const resultT: Ty = pad.toVector ? vec4 : tNumber;
    return [
      typeAt(callSpan(at, 0), resultT),
      typeAt(calleeSpan(at, 0), calleeTy(args, vec4, resultT)),
      ..._Array_mapIndexed(
        _curry(2, (_: A, k: number) => typeAt(padSpan(at, k), vec4)),
        args,
      ),
      ..._Array_flatMap(
        (tys: TypeAt[]) => tys,
        _Array_mapIndexed(
          _curry(
            2,
            (_: A, k: number) => fourTimes((i: number) => padFieldSpan(at, k, i)) as TypeAt[],
          ),
          args,
        ),
      ),
      ...(fourTimes((i: number) => resultSpan(at, args, i)) as TypeAt[]),
    ];
  },
);
