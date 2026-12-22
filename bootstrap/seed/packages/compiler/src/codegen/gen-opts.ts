import type { Ctor, CtorField, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";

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
 * A lambda's generic head plus one annotation per collapsed param (`None` =
 * leave it bare, i.e. generic or JS mode).
 */
export type ParamAnnots = { generics: string; params: Option<string>[] };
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
  annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
  annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
  annotateEmpty: Option<(a: Expr) => Option<string>>;
  annotateLetin: Option<(a: Expr) => Option<string>>;
  annotateCall: Option<(a: Expr) => Option<string>>;
  guardBaseType: Option<(a: Expr) => Option<string>>;
  flattenPipe: boolean;
  tupleHelper: boolean;
  preserveInfix: boolean;
  preserveJsx: boolean;
  primOperand: Option<(a: Expr) => boolean>;
  fnResult: Option<(a: SpanAt) => boolean>;
  moduleExt: string;
  docs: boolean;
};

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Map_fromEntries,
  _Option_isNone,
  _Set_fromArray,
  _Set_has,
  _curry,
  _keyOf,
  _setAdd,
  _tuple,
  eq,
  filter,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { TyCon, TyFn, TyOneOf, TySingleton } from "../infer/types";

/**
 * The JS backend's knobs: no annotation, no rewriting, `.js` siblings.
 * Annotated so the emitted TS keeps the hook types instead of widening the
 * bare `None`s to `Option<unknown>` (ADR 0044).
 */
export const jsGenOpts: GenOpts = {
  annotateLet: None as Option<(a: string, b: Expr) => Option<string>>,
  annotateRaw: None as Option<(a: string, b: Expr) => Option<string>>,
  annotateCtor: None as Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>,
  annotateParams: None as Option<(a: SpanAt, b: number) => ParamAnnots>,
  annotateEmpty: None as Option<(a: Expr) => Option<string>>,
  annotateLetin: None as Option<(a: Expr) => Option<string>>,
  annotateCall: None as Option<(a: Expr) => Option<string>>,
  guardBaseType: None as Option<(a: Expr) => Option<string>>,
  flattenPipe: false,
  tupleHelper: false,
  preserveInfix: false,
  preserveJsx: false,
  primOperand: None as Option<(a: Expr) => boolean>,
  fnResult: None as Option<(a: SpanAt) => boolean>,
  moduleExt: ".js",
  docs: true,
};
/**
 * Later records win when two nodes share a span — `zonkRecorded` already put
 * them in source order, and `Map.fromEntries` keeps the last value per key.
 */
export const typeAtTable: <A, B>(types: ({ span: SpanAt; ty: A } & B)[]) => Map<string, A> = <A, B>(
  types: ({ span: SpanAt; ty: A } & B)[],
) =>
  _Map_fromEntries(map((r: { span: SpanAt; ty: A } & B) => _tuple(spanKey(r.span), r.ty), types));
/**
 * A string, number or bool type, or a union of their literals.
 */
export const isPrimTy: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? true
      : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
        ? true
        : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
          ? true
          : _v._tag === "TySingleton"
            ? true
            : _v._tag === "TyOneOf"
              ? (({ members }) => _Option_isNone(_Array_find((m: Ty) => !isPrimTy(m), members)))(_v)
              : false)(t);
/**
 * `isPrimTy` without `bool`. TypeScript narrows a `bool` operand to `true`
 * or `false` inside a branch, and `===` on two disjoint literal types fails
 * strict `tsc` (TS2367), so the TS backend keeps `eq` for bools.
 */
export const isTsPrimTy: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
      ? false
      : _v._tag === "TySingleton" && _v.base === "bool"
        ? false
        : _v._tag === "TyOneOf"
          ? (({ members }) => _Option_isNone(_Array_find((m: Ty) => !isTsPrimTy(m), members)))(_v)
          : isPrimTy(t))(t);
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
    const prims: Set<string> = keysWhere(prim);
    const others: Set<string> = keysWhere((t: A) => !prim(t));
    return Some((e: Expr) => {
      const key: string = spanKey(exprSpan(e));
      return _Set_has(key, prims) && !_Set_has(key, others);
    }) as Option<(a: Expr) => boolean>;
  },
);
/**
 * The `fnResult` hook (ADR 0200): does inference type the lambda at this
 * span as a function whose result is a function? Such a lambda with one JS
 * parameter is wrapped in `_curry(1, …)`, so a call with more arguments
 * applies the result to the rest.
 */
export const fnResultAt: <A>(
  types: ({ ty: Ty; span: SpanAt } & A)[],
) => Option<(a: SpanAt) => boolean> = <A>(types: ({ ty: Ty; span: SpanAt } & A)[]) => {
  const keys: Set<string> = _Set_fromArray(
    map(
      (r: { span: SpanAt; ty: Ty } & A) => spanKey(r.span),
      filter(
        (r: { ty: Ty; span: SpanAt } & A) =>
          ((_v) => (_v._tag === "TyFn" && _v.to._tag === "TyFn" ? true : false))(r.ty),
        types,
      ),
    ),
  );
  return Some((sp: SpanAt) => _Set_has(spanKey(sp), keys)) as Option<(a: SpanAt) => boolean>;
};
/**
 * The JS backend's options, with `==` on proven strings, numbers and bools
 * lowered to `===` from the module's inferred `types` (ADR 0171).
 */
export const typedJsGenOpts: <A>(types: ({ ty: Ty; span: SpanAt } & A)[]) => GenOpts = <A>(
  types: ({ ty: Ty; span: SpanAt } & A)[],
) => ({ ...jsGenOpts, primOperand: primOperandAt(isPrimTy, types), fnResult: fnResultAt(types) });
