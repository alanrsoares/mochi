import type { Ctor, CtorField, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";

/**
 * What a typed ctor factory carries (TS's `CtorFactoryTs`).
 */
export type CtorFactoryTs = {
  generics: string;
  paramTypes: string[];
  ret: string;
  retMono: string;
};
/**
 * A lambda's generic head, one annotation per collapsed param (`None` =
 * leave it bare, i.e. generic or JS mode), and its result, if it needs one. `hidden` is
 * the result that it needs where `tsc` does not see the type that the code expects.
 */
export type ParamAnnots = {
  generics: string;
  params: Option<string>[];
  result: Option<string>;
  hidden: Option<string>;
};
/**
 * One field of a closed record that `==` compares. `prim`: by `===`, not `eq`.
 */
export type EqField = { label: string; prim: boolean };
/**
 * Structural stand-ins for a ctor and its fields. NOT `Ast.Ctor`: naming the
 * imported alias makes the record nominal across the module boundary, and the
 * frozen stage-1 seed cannot expand a cross-module record alias against an
 * open row (ADR 0046 landed after it was frozen). Declared here, these expand
 * locally and still unify structurally with the real AST values.
 */
export type CtorFieldLike = { name: Option<string>; fieldType: TypeExpr };
export type CtorLike = {
  name: string;
  fields: CtorField[];
  tagKey: string;
  tagLit: string;
  span: SpanAt;
};
export type GenOpts = {
  annotateLet: Option<(a: string, b: Expr) => Option<string>>;
  annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
  annotateExtern: Option<(a: string) => Option<string>>;
  annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
  annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
  annotateEmpty: Option<(a: Expr) => Option<string>>;
  annotateLetin: Option<(a: SpanAt) => Option<string>>;
  annotateBind: Option<(a: SpanAt) => Option<string>>;
  annotateUnion: Option<(a: SpanAt, b: Expr) => Option<string>>;
  annotateCall: Option<(a: Expr) => Option<string>>;
  annotatePartial: Option<(a: Expr) => Option<string>>;
  annotateArgs: Option<(a: Expr) => Option<string>>;
  guardBaseType: Option<(a: Expr) => Option<string>>;
  hiddenTags: Option<(a: Expr) => Option<string>>;
  listBuffer: Option<(a: Expr) => Option<string>>;
  flattenPipe: boolean;
  tupleHelper: boolean;
  preserveInfix: boolean;
  preserveJsx: boolean;
  primOperand: Option<(a: Expr) => boolean>;
  unionOperand: Option<(a: Expr) => boolean>;
  boolOperand: Option<(a: Expr) => boolean>;
  recordOperand: Option<(a: Expr) => Option<EqField[]>>;
  nativeKeys: Option<(a: Expr) => Option<string>>;
  places: [string, string[]][];
  fnResult: Option<(a: SpanAt) => boolean>;
  moduleExt: string;
  docs: boolean;
};

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_every,
  _Array_flatMap,
  _Array_prepend,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _curry,
  _tuple,
  concat,
  filter,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { placeKey } from "./pattern";
import { hasTags } from "../infer/schemes";
import {
  isUnit,
  RowEmpty,
  RowExtend,
  RowVar,
  TyCon,
  TyFn,
  TyOneOf,
  TyRecord,
  TySingleton,
} from "../infer/types";

/**
 * The JS backend's knobs: no annotation, no rewriting, `.js` siblings.
 * Annotated so the emitted TS keeps the hook types instead of widening the
 * bare `None`s to `Option<unknown>` (ADR 0044).
 */
export const jsGenOpts: GenOpts = {
  annotateLet: None as Option<(a: string, b: Expr) => Option<string>>,
  annotateRaw: None as Option<(a: string, b: Expr) => Option<string>>,
  annotateExtern: None as Option<(a: string) => Option<string>>,
  annotateCtor: None as Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>,
  annotateParams: None as Option<(a: SpanAt, b: number) => ParamAnnots>,
  annotateEmpty: None as Option<(a: Expr) => Option<string>>,
  annotateLetin: None as Option<(a: SpanAt) => Option<string>>,
  annotateBind: None as Option<(a: SpanAt) => Option<string>>,
  annotateUnion: None as Option<(a: SpanAt, b: Expr) => Option<string>>,
  annotateCall: None as Option<(a: Expr) => Option<string>>,
  annotatePartial: None as Option<(a: Expr) => Option<string>>,
  annotateArgs: None as Option<(a: Expr) => Option<string>>,
  guardBaseType: None as Option<(a: Expr) => Option<string>>,
  hiddenTags: None as Option<(a: Expr) => Option<string>>,
  listBuffer: None as Option<(a: Expr) => Option<string>>,
  flattenPipe: false,
  tupleHelper: false,
  preserveInfix: false,
  preserveJsx: false,
  primOperand: None as Option<(a: Expr) => boolean>,
  unionOperand: None as Option<(a: Expr) => boolean>,
  boolOperand: None as Option<(a: Expr) => boolean>,
  recordOperand: None as Option<(a: Expr) => Option<EqField[]>>,
  nativeKeys: None as Option<(a: Expr) => Option<string>>,
  fnResult: None as Option<(a: SpanAt) => boolean>,
  places: [] as [string, string[]][],
  moduleExt: ".js",
  docs: true,
};
/**
 * Later records win when two nodes share a span — `zonkRecorded` already put
 * them in source order, and `Map.fromEntries` keeps the last value per key.
 */
export const typeAtTable: <A, B>(types: ({ span: SpanAt; ty: A } & B)[]) => Map<number, A> = <A, B>(
  types: ({ span: SpanAt; ty: A } & B)[],
) =>
  _Map_fromEntries(map((r: { span: SpanAt; ty: A } & B) => _tuple(spanKey(r.span), r.ty), types));
/**
 * A string, number or bool type, or a union of their literals.
 */
export const isPrimTy: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.name === "number" && $match.args.length === 0) {
    return true;
  }
  if ($match._tag === "TyCon" && $match.name === "string" && $match.args.length === 0) {
    return true;
  }
  if ($match._tag === "TyCon" && $match.name === "bool" && $match.args.length === 0) {
    return true;
  }
  if ($match._tag === "TySingleton") {
    return true;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return _Array_every((m: Ty) => isPrimTy(m), members);
  }
  return false;
};
/**
 * A bool, and no union with another type.
 */
export const isBoolTy: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.name === "bool" && $match.args.length === 0) {
    return true;
  }
  if ($match._tag === "TySingleton" && $match.base === "bool") {
    return true;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return _Array_every((m: Ty) => isBoolTy(m), members);
  }
  return false;
};
/**
 * `isPrimTy` without `bool`. TypeScript narrows a `bool` operand to `true`
 * or `false` inside a branch, and `===` on two disjoint literal types fails
 * strict `tsc` (TS2367), so the TS backend keeps `eq` for bools.
 */
export const isTsPrimTy: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.name === "bool" && $match.args.length === 0) {
    return false;
  }
  if ($match._tag === "TySingleton" && $match.base === "bool") {
    return false;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return _Array_every((m: Ty) => isTsPrimTy(m), members);
  }
  return isPrimTy(t);
};
/**
 * The `primOperand` hook (ADR 0171): does inference type the node at this
 * expression's span as `prim`? Every record at the span must agree, so two
 * nodes that share a span (a plugin may build them) keep the structural `eq`.
 * Two key sets, not a `Map.set` fold: `Map.set` copies the map, which made
 * the fold quadratic in a module's records.
 */
export const primOperandAt: <A, B>(
  prim: (a: A) => boolean,
  types: ({ ty: A; span: SpanAt } & B)[],
) => Option<(a: Expr) => boolean> = _curry(
  2,
  <A, B>(prim: (a: A) => boolean, types: ({ ty: A; span: SpanAt } & B)[]) => {
    const keysWhere = (p: (a: A) => boolean) =>
      _Set_fromArray(
        map(
          (r: { span: SpanAt; ty: A } & B) => spanKey(r.span),
          filter((r: { ty: A; span: SpanAt } & B) => p(r.ty), types),
        ),
      );
    const prims: Set<number> = keysWhere(prim);
    const others: Set<number> = keysWhere((t: A) => !prim(t));
    return Some((e: Expr) => {
      const key: number = spanKey(exprSpan(e));
      return _Set_has(key, prims) && !_Set_has(key, others);
    }) as Option<(a: Expr) => boolean>;
  },
);
/**
 * The `unionOperand` hook: can the node at this expression's span have no tag? A union
 * can have a member such as `()` or `number`, so `==` with a constructor calls `eq`.
 */
export const unionOperandAt: <A>(
  types: ({ ty: Ty; span: SpanAt } & A)[],
) => Option<(a: Expr) => boolean> = <A>(types: ({ ty: Ty; span: SpanAt } & A)[]) => {
  const keys: Set<number> = _Set_fromArray(
    map(
      (r: { span: SpanAt; ty: Ty } & A) => spanKey(r.span),
      filter((r: { ty: Ty; span: SpanAt } & A) => {
        const $match = r.ty;
        switch ($match._tag) {
          case "TyOneOf": {
            return true;
          }
          default: {
            return false;
          }
        }
      }, types),
    ),
  );
  return Some((e: Expr) => _Set_has(spanKey(exprSpan(e)), keys)) as Option<(a: Expr) => boolean>;
};
/**
 * The fields of a closed row. `None`: the row is open, or has an optional
 * field, which may be absent or `undefined` and only `eq` tells them apart.
 */
const closedFields = (prim: (a: Ty) => boolean, row: Row): Option<EqField[]> => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return Some([] as EqField[]) as Option<EqField[]>;
    }
    case "RowVar": {
      return None;
    }
    case "RowExtend": {
      const { label, fieldType: ty, optional, rest } = $match;
      return optional
        ? None
        : _Option_map(
            (fs: EqField[]) => _Array_prepend({ label: label, prim: prim(ty) }, fs),
            closedFields(prim, rest),
          );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const eqFields$ = (prim: (a: Ty) => boolean, t: Ty): Option<EqField[]> => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      const $match$ = closedFields(prim, row);
      if ($match$._tag === "Some") {
        const { value: fs } = $match$;
        if (length(fs) > 0 && length(fs) <= 8) {
          return Some(fs) as Option<EqField[]>;
        }
      }
      return None;
    }
    default: {
      return None;
    }
  }
};
/**
 * The fields that `==` compares on a type (ADR 0252). `None`: call `eq`. A
 * record of more than eight fields calls it too, to keep the output short.
 */
export const eqFields: _Curry<[prim: (a: Ty) => boolean, t: Ty], Option<EqField[]>> = _curry(
  2,
  eqFields$,
);
/**
 * The `recordOperand` hook (ADR 0252): the fields of the closed record that
 * inference types the node at this expression's span as. Every type at the
 * span must be such a record, as in `primOperandAt`.
 */
export const recordOperandAt: <B>(
  prim: (a: Ty) => boolean,
  types: ({ ty: Ty; span: SpanAt } & B)[],
) => Option<(a: Expr) => Option<EqField[]>> = _curry(
  2,
  <B>(prim: (a: Ty) => boolean, types: ({ ty: Ty; span: SpanAt } & B)[]) => {
    const isRecord: (a: Ty) => boolean = (t: Ty) => _Option_isSome(eqFields$(prim, t));
    const records: Map<number, Ty> = typeAtTable(
      filter((r: { ty: Ty; span: SpanAt } & B) => isRecord(r.ty), types),
    );
    const others: Set<number> = _Set_fromArray(
      map(
        (r: { span: SpanAt; ty: Ty } & B) => spanKey(r.span),
        filter(
          (r: { ty: Ty; span: SpanAt } & B) =>
            !isRecord(r.ty) && _Map_has(spanKey(r.span), records),
          types,
        ),
      ),
    );
    return Some((e: Expr) => {
      const key: number = spanKey(exprSpan(e));
      return _Set_has(key, others)
        ? None
        : _Option_flatMap((t: Ty) => eqFields$(prim, t), _Map_get(key, records));
    }) as Option<(a: Expr) => Option<EqField[]>>;
  },
);
/**
 * The native collection that an array of this type fills without `==`: a `Set` of
 * strings, numbers and bools, or a `Map` with such keys.
 */
const nativeKeysOf: (t: Ty) => Option<string> = (t: Ty) => {
  const $match = t;
  if (
    $match._tag === "TyCon" &&
    $match.name === "Array" &&
    $match.args.length === 1 &&
    $match.args[0]._tag === "TyCon" &&
    $match.args[0].name === "tuple" &&
    $match.args[0].args.length === 2
  ) {
    const {
      args: [
        {
          args: [k],
        },
      ],
    } = $match as Extract<Ty, { _tag: "TyCon" }> & {
      args: [Extract<Extract<Ty, { _tag: "TyCon" }>["args"][number], { _tag: "TyCon" }>];
    };
    if (isPrimTy(k)) {
      return Some("Map") as Option<string>;
    }
  }
  if ($match._tag === "TyCon" && $match.name === "Array" && $match.args.length === 1) {
    const {
      args: [k],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    if (isPrimTy(k)) {
      return Some("Set") as Option<string>;
    }
  }
  return None as Option<string>;
};
/**
 * The `nativeKeys` hook (ADR 0330): `nativeKeysOf` the node at this expression's
 * span. Every type at the span must agree, as in `primOperandAt`.
 */
const nativeKeysAt: <A>(
  types: ({ ty: Ty; span: SpanAt } & A)[],
) => Option<(a: Expr) => Option<string>> = <A>(types: ({ ty: Ty; span: SpanAt } & A)[]) => {
  const fills: Map<number, Ty> = typeAtTable(
    filter((r: { ty: Ty; span: SpanAt } & A) => _Option_isSome(nativeKeysOf(r.ty)), types),
  );
  const others: Set<number> = _Set_fromArray(
    filter(
      (key: number) => _Map_has(key, fills),
      map(
        (r: { span: SpanAt; ty: Ty } & A) => spanKey(r.span),
        filter((r: { ty: Ty; span: SpanAt } & A) => !_Option_isSome(nativeKeysOf(r.ty)), types),
      ),
    ),
  );
  return Some((e: Expr) => {
    const key: number = spanKey(exprSpan(e));
    return _Set_has(key, others)
      ? (None as Option<string>)
      : _Option_flatMap(nativeKeysOf, _Map_get(key, fills));
  }) as Option<(a: Expr) => Option<string>>;
};
/**
 * The `fnResult` hook (ADR 0200): does inference type the lambda at this
 * span as a function whose result is a function? Such a lambda with one JS
 * parameter is wrapped in `_curry(1, …)`, so a call with more arguments
 * applies the result to the rest.
 */
export const fnResultAt: <A>(
  types: ({ ty: Ty; span: SpanAt } & A)[],
) => Option<(a: SpanAt) => boolean> = <A>(types: ({ ty: Ty; span: SpanAt } & A)[]) => {
  const keys: Set<number> = _Set_fromArray(
    map(
      (r: { span: SpanAt; ty: Ty } & A) => spanKey(r.span),
      filter((r: { ty: Ty; span: SpanAt } & A) => {
        const $match = r.ty;
        if ($match._tag === "TyFn" && $match.to._tag === "TyFn") {
          return true;
        }
        return false;
      }, types),
    ),
  );
  return Some((sp: SpanAt) => _Set_has(spanKey(sp), keys)) as Option<(a: SpanAt) => boolean>;
};
const rowLabels: (row: Row) => string[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: name, optional, rest } = $match;
      return [`${name}${optional ? "?" : ""}`, ...rowLabels(rest)];
    }
    default: {
      return [] as string[];
    }
  }
};
const literalLabels: (row: Row) => string[] = (row: Row) => {
  const $match = row;
  if ($match._tag === "RowExtend" && $match.fieldType._tag === "TySingleton") {
    const { label: name, rest } = $match as Extract<Row, { _tag: "RowExtend" }> & {
      fieldType: Extract<Extract<Row, { _tag: "RowExtend" }>["fieldType"], { _tag: "TySingleton" }>;
    };
    return [`=${name}`, ...literalLabels(rest)];
  }
  if ($match._tag === "RowExtend") {
    const { rest } = $match;
    return literalLabels(rest);
  }
  return [] as string[];
};
const kindOf = (t: Ty, isTagged: boolean): string => {
  const $match = t;
  {
    if (isUnit(t)) {
      return "unit";
    }
  }
  if ($match._tag === "TyCon" && $match.name === "Array") {
    return "array";
  }
  if ($match._tag === "TyCon" && $match.name === "tuple") {
    const { args: elems } = $match;
    return `tuple ${show(length(elems))}`;
  }
  if ($match._tag === "TyRecord") {
    const { row } = $match;
    return `record ${_Str_join(" ", concat(rowLabels(row), isTagged ? literalLabels(row) : ([] as string[])))} `;
  }
  if ($match._tag === "TyCon") {
    return isPrimTy(t) ? "value" : "object";
  }
  return "value";
};
/**
 * The members of the union that each pattern reads (ADR 0333), by `placeKey`.
 */
export const placesOf: <A, B>(
  types: ({ ty: Ty; span: { end: number; start: number } & A } & B)[],
) => [string, string[]][] = <A, B>(
  types: ({ ty: Ty; span: { end: number; start: number } & A } & B)[],
) =>
  _Array_flatMap((r: { ty: Ty; span: { end: number; start: number } & A } & B) => {
    const $match = r.ty;
    if ($match._tag === "TyOneOf") {
      const { members } = $match;
      if (r.span.end < 0) {
        return [
          _tuple(
            placeKey({ start: r.span.start, end: -1 - r.span.end }),
            ((isTagged: boolean) => map((m: Ty) => kindOf(m, isTagged), members))(hasTags(members)),
          ),
        ];
      }
    }
    return [] as [string, string[]][];
  }, types);
/**
 * The JS backend's options, with `==` on proven strings, numbers, bools and
 * closed records lowered from the module's inferred `types` (ADR 0171, 0252).
 */
export const typedJsGenOpts: <A>(types: ({ ty: Ty; span: SpanAt } & A)[]) => GenOpts = <A>(
  types: ({ ty: Ty; span: SpanAt } & A)[],
) => ({
  ...jsGenOpts,
  primOperand: primOperandAt(isPrimTy, types),
  unionOperand: unionOperandAt(types),
  boolOperand: primOperandAt(isBoolTy, types),
  recordOperand: recordOperandAt(isPrimTy, types),
  nativeKeys: nativeKeysAt(types),
  fnResult: fnResultAt(types),
  places: placesOf(types),
});
