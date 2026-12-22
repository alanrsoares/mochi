import type { LocTok } from "../lexer/lexer";
import type { AliasField, Ctor, CtorField, Expr, Span, Stmt, TypeExpr } from "../ast/ast";
import type { Row, St, Ty, TypeAt } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { IErr } from "../infer/infer-err";
import type { InferApi, TsApi } from "../extensions/plugin";
import type { StageErr, Stamped } from "../compile/compile";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_get,
  _Array_prepend,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Str_contains,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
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
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  _tuple,
  add,
  eq,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls } from "../ast/ctors";
import {
  aliasTsDecl,
  bindingTsType,
  builtinTypeNamesFor,
  declaredTypeNames,
  nullaryLocalNames,
  recordAliasIndex,
  referencedCons,
  withoutAmbiguousAlias,
  opaqueTypeDecl,
  recordAliasDecl,
  tsApiFor,
  typeDecl,
  withoutOwnShape,
} from "../codegen/typescript";
import {
  RowEmpty,
  RowExtend,
  RowVar,
  TyCon,
  TyFn,
  TyOneOf,
  TyRecord,
  TySingleton,
  TyVar,
} from "../infer/types";
import { jsDoc } from "../codegen/decls";
import { foldAliasesAt } from "../infer/schemes";
import { genericNames } from "./ts-types";
import * as Schemes from "../infer/schemes";
import {
  callerOpErrors,
  defaultOpts,
  emitJsWith,
  emitTsWith,
  withDirectives,
  typedProgramWith,
} from "../compile/compile";
import { bindingHooksFor, dtsHooksFor, runDtsHooks } from "../extensions/extensions";
/**
 * Fold `D.Shape` written in this file back to a name the emitted `.d.ts` can
 * resolve, without needing the module graph: single-file dts sees the `tqual`
 * nodes even though it cannot see the dependency's exports.
 */
const writtenQualsIn = (
  te: TypeExpr,
  local: Set<string>,
  acc: Map<string, string>,
): Map<string, string> => {
  while (true) {
    {
      const $loopMatch = te;
      if ($loopMatch._tag === "TyName") {
        return acc;
      }
      if ($loopMatch._tag === "TyLit") {
        return acc;
      }
      if ($loopMatch._tag === "TyArrow") {
        const { from, to } = $loopMatch;
        const $recur0 = to;
        const $recur1 = local;
        const $recur2 = writtenQualsIn(from, local, acc);
        te = $recur0;
        local = $recur1;
        acc = $recur2;
        continue;
      }
      if ($loopMatch._tag === "TyApp") {
        const { args } = $loopMatch;
        return writtenQualsInAll(args, local, acc, 0);
      }
      if ($loopMatch._tag === "TyTuple") {
        const { elems } = $loopMatch;
        return writtenQualsInAll(elems, local, acc, 0);
      }
      if ($loopMatch._tag === "TyList") {
        const { elem } = $loopMatch;
        const $recur0 = elem;
        const $recur1 = local;
        const $recur2 = acc;
        te = $recur0;
        local = $recur1;
        acc = $recur2;
        continue;
      }
      if ($loopMatch._tag === "TyUnion") {
        const { members } = $loopMatch;
        return writtenQualsInAll(members, local, acc, 0);
      }
      if ($loopMatch._tag === "TyQual") {
        const { alias, name, args } = $loopMatch;
        return ((acc1: Map<string, string>) => writtenQualsInAll(args, local, acc1, 0))(
          _Set_has(name, local) || _Map_has(name, acc)
            ? acc
            : _Map_set(name, `${alias}.${name}`, acc),
        );
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const writtenQualsInAll = (
  tes: TypeExpr[],
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
): Map<string, string> => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, tes);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: te } = $loopMatch;
        const $recur0 = tes;
        const $recur1 = local;
        const $recur2 = writtenQualsIn(te, local, acc);
        const $recur3 = i + 1;
        tes = $recur0;
        local = $recur1;
        acc = $recur2;
        i = $recur3;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const ctorQualsFrom = (
  ctors: Ctor[],
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
): Map<string, string> => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, ctors);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: c } = $loopMatch;
        const $recur0 = ctors;
        const $recur1 = local;
        const $recur2 = writtenQualsInAll(
          map((f: CtorField) => f.fieldType, c.fields),
          local,
          acc,
          0,
        );
        const $recur3 = i + 1;
        ctors = $recur0;
        local = $recur1;
        acc = $recur2;
        i = $recur3;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const writtenQualsFrom = (
  stmts: Stmt[],
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
): Map<string, string> =>
  ((_v) =>
    _v._tag === "None"
      ? acc
      : _v._tag === "Some" && _v.value._tag === "SExtern"
        ? (({ value: { typeExpr: te } }) =>
            writtenQualsFrom(stmts, local, writtenQualsIn(te, local, acc), i + 1))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SExtern" }>;
            },
          )
        : _v._tag === "Some" && _v.value._tag === "SLet"
          ? (({ value: { annot } }) =>
              writtenQualsFrom(
                stmts,
                local,
                _Option_match(
                  annot,
                  () => acc,
                  (te) => writtenQualsIn(te, local, acc),
                ),
                i + 1,
              ))(
              _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
              },
            )
          : _v._tag === "Some" && _v.value._tag === "SType"
            ? (({ value: { ctors, alias, aliasType } }) =>
                ((acc1: Map<string, string>) =>
                  ((acc2: Map<string, string>) =>
                    ((acc3: Map<string, string>) => writtenQualsFrom(stmts, local, acc3, i + 1))(
                      _Option_match(
                        aliasType,
                        () => acc2,
                        (te) => writtenQualsIn(te, local, acc2),
                      ),
                    ))(
                    _Option_match(
                      alias,
                      () => acc1,
                      (fields) =>
                        writtenQualsInAll(
                          map((f: AliasField) => f.fieldType, fields),
                          local,
                          acc1,
                          0,
                        ),
                    ),
                  ))(ctorQualsFrom(ctors, local, acc, 0)))(
                _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                  value: Extract<
                    Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                    { _tag: "SType" }
                  >;
                },
              )
            : _v._tag === "Some"
              ? writtenQualsFrom(stmts, local, acc, i + 1)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(_Array_get(i, stmts));
/**
 * `Shape` -> `D.Shape` for a type an `import * as D` brings into type position
 * (ADR 0046). Applied to inferred types before they print; the printers stay
 * qualification-free so the `.ts` backend is untouched.
 */
const qualifyRow = (row: Row, qualify: Map<string, string>): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return RowEmpty as Row;
    }
    case "RowVar": {
      const { id } = $match;
      return RowVar(id);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return RowExtend(label, qualifyTy(fieldType, qualify), optional, qualifyRow(rest, qualify));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const qualifyTy = (t: Ty, qualify: Map<string, string>): Ty => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return TyVar(id);
    }
    case "TyCon": {
      const { name, args } = $match;
      return TyCon(
        _Map_getOr(name, name, qualify),
        map((a: Ty) => qualifyTy(a, qualify), args),
      );
    }
    case "TyFn": {
      const { from, to } = $match;
      return TyFn(qualifyTy(from, qualify), qualifyTy(to, qualify));
    }
    case "TyRecord": {
      const { row } = $match;
      return TyRecord(qualifyRow(row, qualify));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return TyOneOf(map((m: Ty) => qualifyTy(m, qualify), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The same rename on a written `TypeExpr` — ctor and alias field types print
 * from the AST, not from an inferred `Ty`.
 */
const qualifyTe = (te: TypeExpr, qualify: Map<string, string>): TypeExpr => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { name, span } = $match;
      return Ast.TyName(_Map_getOr(name, name, qualify), span);
    }
    case "TyArrow": {
      const { from, to, span } = $match;
      return Ast.TyArrow(qualifyTe(from, qualify), qualifyTe(to, qualify), span);
    }
    case "TyApp": {
      const { ctor, args, span } = $match;
      return Ast.TyApp(
        _Map_getOr(ctor, ctor, qualify),
        map((a: TypeExpr) => qualifyTe(a, qualify), args),
        span,
      );
    }
    case "TyTuple": {
      const { elems, span } = $match;
      return Ast.TyTuple(
        map((e: TypeExpr) => qualifyTe(e, qualify), elems),
        span,
      );
    }
    case "TyList": {
      const { elem, span } = $match;
      return Ast.TyList(qualifyTe(elem, qualify), span);
    }
    case "TyQual": {
      const { alias, name, nameSpan, args, span } = $match;
      return Ast.TyQual(
        alias,
        name,
        nameSpan,
        map((a: TypeExpr) => qualifyTe(a, qualify), args),
        span,
      );
    }
    case "TyLit": {
      const { value, span } = $match;
      return Ast.TyLit(value, span);
    }
    case "TyUnion": {
      const { members, span } = $match;
      return Ast.TyUnion(
        map((m: TypeExpr) => qualifyTe(m, qualify), members),
        span,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const qualifyField = (f: CtorField, qualify: Map<string, string>): CtorField => ({
  name: f.name,
  fieldType: qualifyTe(f.fieldType, qualify),
});
const qualifyCtor = (c: Ctor, qualify: Map<string, string>): Ctor => ({
  name: c.name,
  fields: map((f: CtorField) => qualifyField(f, qualify), c.fields),
  tagKey: c.tagKey,
  tagLit: c.tagLit,
  span: c.span,
});
const qualifyAliasField = (f: AliasField, qualify: Map<string, string>): AliasField => ({
  name: f.name,
  nameSpan: f.nameSpan,
  fieldType: qualifyTe(f.fieldType, qualify),
  optional: f.optional,
  spread: f.spread,
});
/**
 * One `export`ed declaration per `type` statement. `typescript`'s own walker
 * emits these module-locally for the `.ts` backend; a `.d.ts` exports them, and
 * an opaque `extern type` goes through `opaqueTypeDecl` for the same reason.
 */
const typeDeclsFrom = (
  stmts: Stmt[],
  aliases: Map<string, AliasInfo>,
  recs: Map<string, string>,
  qualify: Map<string, string>,
  docs: boolean,
  i: number,
): string[] =>
  ((_v) =>
    _v._tag === "None"
      ? ([] as string[])
      : _v._tag === "Some" && _v.value._tag === "SType"
        ? (({ value: { name, params, ctors, alias, aliasType, doc } }) =>
            ((rest: string[]) =>
              ((docComment: string) =>
                _Option_match(
                  alias,
                  () =>
                    _Option_match(
                      aliasType,
                      () =>
                        length(ctors) === 0
                          ? _Array_prepend(`${docComment}${opaqueTypeDecl(name)}`, rest)
                          : _Array_prepend(
                              `${docComment}${typeDecl(
                                name,
                                params,
                                map((c: Ctor) => qualifyCtor(c, qualify), ctors),
                                aliases,
                                recs,
                              )}`,
                              rest,
                            ),
                      (te) =>
                        _Array_prepend(
                          `${docComment}${aliasTsDecl(name, params, qualifyTe(te, qualify), aliases, recs)}`,
                          rest,
                        ),
                    ),
                  (fields) =>
                    _Array_prepend(
                      `${docComment}${recordAliasDecl(
                        name,
                        params,
                        map((f: AliasField) => qualifyAliasField(f, qualify), fields),
                        aliases,
                        withoutOwnShape(fields, params, aliases, recs),
                      )}`,
                      rest,
                    ),
                ))(docs ? jsDoc(doc) : ""))(
              typeDeclsFrom(stmts, aliases, recs, qualify, docs, i + 1),
            ))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
            },
          )
        : _v._tag === "Some"
          ? typeDeclsFrom(stmts, aliases, recs, qualify, docs, i + 1)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
/**
 * The file's own aliases (record and expression forms), in declaration order
 * — the order `foldAliasesAt` tries them, as src/dts/dts.ts folds with the
 * inference result's local alias list.
 */
const localAliasKeys = (stmts: Stmt[], i: number, acc: string[]): string[] =>
  ((_v) =>
    _v._tag === "None"
      ? acc
      : _v._tag === "Some" && _v.value._tag === "SType"
        ? (({ value: { name, alias, aliasType } }) =>
            localAliasKeys(
              stmts,
              i + 1,
              _Option_isSome(alias) || _Option_isSome(aliasType) ? _Array_append(name, acc) : acc,
            ))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SType" }>;
            },
          )
        : _v._tag === "Some"
          ? localAliasKeys(stmts, i + 1, acc)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
const obligParts: <A>(ids: A[], word: string, names: Map<A, string>, acc: string[]) => string[] =
  _curry(4, <A>(ids: A[], word: string, names: Map<A, string>, acc: string[]) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([id, ...rest]) =>
              _Option_match(
                _Map_get(id, names),
                () => obligParts(rest, word, names, acc),
                (letter) =>
                  obligParts(rest, word, names, _Array_append(`${word} <${letter}>`, acc)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(ids),
  );
/**
 * `@requires Eq <A>` on an export whose scheme carries an eligibility
 * obligation (ADR 0138). TypeScript generics cannot express it, so the
 * declared type stays unconstrained and the contract is a doc line.
 */
const requiresComment: <A, B>(
  sc: { vars: A[]; rvars: A[]; eqRows: A[]; ordRows: A[]; ord: A[]; eq: A[] } & B,
) => string = <A, B>(
  sc: { vars: A[]; rvars: A[]; eqRows: A[]; ordRows: A[]; ord: A[]; eq: A[] } & B,
) => {
  const names = genericNames(sc);
  const parts: string[] = obligParts(
    sc.eqRows,
    "Eq",
    names,
    obligParts(
      sc.ordRows,
      "Ord",
      names,
      obligParts(sc.ord, "Ord", names, obligParts(sc.eq, "Eq", names, [] as string[])),
    ),
  );
  return length(parts) === 0
    ? ""
    : `/** @requires ${_Str_join(", ", parts)} */
`;
};
/**
 * `export declare const` per top-level binding that has an inferred scheme.
 * `$`-prefixed synthetic binders declare nothing.
 * A plugin `dtsBinding` hook (ADR 0109) may supply the type text instead; it
 * sees the unfolded type. The fallback folds every local alias the type fits
 * (`{ value: number }` -> `Box<number>`), parametric ones included.
 */
const bindingDeclsFrom: <A>(
  stmts: Stmt[],
  env: Map<
    string,
    {
      ty: Ty;
      rvars: number[];
      vars: number[];
      eqRows: number[];
      ordRows: number[];
      ord: number[];
      eq: number[];
    } & A
  >,
  aliases: Map<string, AliasInfo>,
  keys: string[],
  recs: Map<string, string>,
  qualify: Map<string, string>,
  docs: boolean,
  dtsHooks: ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  i: number,
) => string[] = _curry(
  10,
  <A>(
    stmts: Stmt[],
    env: Map<
      string,
      {
        ty: Ty;
        rvars: number[];
        vars: number[];
        eqRows: number[];
        ordRows: number[];
        ord: number[];
        eq: number[];
      } & A
    >,
    aliases: Map<string, AliasInfo>,
    keys: string[],
    recs: Map<string, string>,
    qualify: Map<string, string>,
    docs: boolean,
    dtsHooks: ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
    i: number,
  ) =>
    ((_v) =>
      _v._tag === "None"
        ? ([] as string[])
        : _v._tag === "Some" && _v.value._tag === "SLet"
          ? (({ value: { name, value, doc } }) =>
              ((rest: string[]) =>
                ((decl) =>
                  _Str_startsWith("$", name)
                    ? rest
                    : _Option_match(
                        _Map_get(name, env),
                        () => rest,
                        (sc) => {
                          const ty: Ty = qualifyTy(sc.ty, qualify);
                          return _Array_prepend(
                            decl(
                              _Option_unwrapOr(
                                bindingTsType(
                                  {
                                    vars: sc.vars,
                                    rvars: sc.rvars,
                                    ty: foldAliasesAt(ty, keys, aliases),
                                  },
                                  value,
                                  recs,
                                  bindingHooks,
                                ),
                                runDtsHooks(dtsHooks, name, value, ty, tsApiFor(recs)),
                              ),
                              sc,
                            ),
                            rest,
                          );
                        },
                      ))(
                  _curry(
                    2,
                    (ts: string, sc) =>
                      `${requiresComment(sc)}${docs ? jsDoc(doc) : ""}export declare const ${name}: ${ts};`,
                  ),
                ))(
                bindingDeclsFrom(
                  stmts,
                  env,
                  aliases,
                  keys,
                  recs,
                  qualify,
                  docs,
                  dtsHooks,
                  bindingHooks,
                  i + 1,
                ),
              ))(
              _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
              },
            )
          : _v._tag === "Some"
            ? bindingDeclsFrom(
                stmts,
                env,
                aliases,
                keys,
                recs,
                qualify,
                docs,
                dtsHooks,
                bindingHooks,
                i + 1,
              )
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, stmts)),
);
/**
 * A builtin variant named in an exported type (`Option<number>` from `Map.get`)
 * has to be DECLARED here — unlike the `.ts` backend, which imports it from the
 * runtime instead (ADR 0093).
 */
const builtinDeclsFor = (
  names: string[],
  aliases: Map<string, AliasInfo>,
  recs: Map<string, string>,
  i: number,
): string[] =>
  _Option_match(
    _Array_get(i, builtinTypeDecls),
    () => [] as string[],
    (bt) => {
      const rest: string[] = builtinDeclsFor(names, aliases, recs, i + 1);
      return _Array_contains(bt.name, names)
        ? _Array_prepend(typeDecl(bt.name, bt.params, bt.ctors, aliases, recs), rest)
        : rest;
    },
  );
/**
 * Sidecar imports keep the `.mochi` specifier so `allowArbitraryExtensions`
 * maps `./shapes.mochi` onto `shapes.d.mochi.ts`. Package specs stay untouched.
 */
const mochiDtsSpec: (from: string) => string = (from: string) => {
  const bare: string = _Str_endsWith(".mochi", from)
    ? _Str_slice(0, _Str_length(from) - 6, from)
    : from;
  return _Str_startsWith("./", bare) || _Str_startsWith("../", bare) ? `${bare}.mochi` : from;
};
/**
 * `import type * as D from "./shapes.mochi"` for each namespace alias the body names.
 */
const nsTypeImportsFrom = (stmts: Stmt[], body: string, seen: Set<string>, i: number): string[] =>
  ((_v) =>
    _v._tag === "None"
      ? ([] as string[])
      : _v._tag === "Some" && _v.value._tag === "SImportNs"
        ? (({ value: { alias, from } }) =>
            _Set_has(alias.name, seen) || !_Str_contains(`${alias.name}.`, body)
              ? nsTypeImportsFrom(stmts, body, seen, i + 1)
              : _Array_prepend(
                  `import type * as ${alias.name} from "${mochiDtsSpec(from)}";`,
                  nsTypeImportsFrom(stmts, body, _Set_add(alias.name, seen), i + 1),
                ))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<
                Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                { _tag: "SImportNs" }
              >;
            },
          )
        : _v._tag === "Some"
          ? nsTypeImportsFrom(stmts, body, seen, i + 1)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
/**
 * A `.d.ts` has no named-import pass. `recordAliasIndex` stores `bareName`,
 * so `Ast.Span` is printed as `Span` — a type this file never imports.
 * Blank every printed name the file does not itself declare; the row then
 * prints structurally. A local nullary alias stays, so `export type Span`
 * still names `Span` at use sites in the same file.
 */
const blankNonLocal: <A>(
  keys: A[],
  recs: Map<A, string>,
  locals: Set<string>,
  i: number,
) => Map<A, string> = _curry(
  4,
  <A>(keys: A[], recs: Map<A, string>, locals: Set<string>, i: number) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, keys);
        if ($loopMatch._tag === "None") {
          return recs;
        }
        if ($loopMatch._tag === "Some") {
          const { value: k } = $loopMatch;
          {
            const $loopMatch = _Map_get(k, recs);
            if ($loopMatch._tag === "None") {
              const $recur0 = keys;
              const $recur1 = recs;
              const $recur2 = locals;
              const $recur3 = i + 1;
              keys = $recur0;
              recs = $recur1;
              locals = $recur2;
              i = $recur3;
              continue;
            }
            if ($loopMatch._tag === "Some") {
              const { value: name } = $loopMatch;
              const $recur0 = keys;
              const $recur1 = name !== "" && !_Set_has(name, locals) ? _Map_set(k, "", recs) : recs;
              const $recur2 = locals;
              const $recur3 = i + 1;
              keys = $recur0;
              recs = $recur1;
              locals = $recur2;
              i = $recur3;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const declarationRecs$ = (stmts: Stmt[], aliases: Map<string, AliasInfo>): Map<string, string> => {
  const locals: Set<string> = nullaryLocalNames(stmts, 0, _Set_fromArray([] as string[]));
  const indexed: Map<string, string> = recordAliasIndex(aliases);
  return blankNonLocal(
    _Map_keys(indexed),
    withoutAmbiguousAlias(indexed, aliases, locals),
    locals,
    0,
  );
};
export const declarationRecs: _Curry<
  [stmts: Stmt[], aliases: Map<string, AliasInfo>],
  Map<string, string>
> = _curry(2, declarationRecs$);
/**
 * A recursive non-local alias cannot print structurally: the cycle hole is a
 * bare con (`Node`), and this file never imports that name. Point the hole at
 * the qualified spelling (`Ast.Node`) so the declaration keeps a reference the
 * `import type * as` line can resolve. Inference is unchanged — `aliasRow`
 * still falls back to the bare con.
 */
const qualConRecs: <A, B, C, D, E>(
  keys: A[],
  qualify: Map<A, B>,
  aliases: Map<B, { expr: Option<C>; fields: D[] } & E>,
  recs: Map<A, B>,
  i: number,
) => Map<A, B> = _curry(
  5,
  <A, B, C, D, E>(
    keys: A[],
    qualify: Map<A, B>,
    aliases: Map<B, { expr: Option<C>; fields: D[] } & E>,
    recs: Map<A, B>,
    i: number,
  ) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, keys);
        if ($loopMatch._tag === "None") {
          return recs;
        }
        if ($loopMatch._tag === "Some") {
          const { value: name } = $loopMatch;
          const $recur0 = keys;
          const $recur1 = qualify;
          const $recur2 = aliases;
          const $recur3 = _Option_match(
            _Map_get(name, qualify),
            () => recs,
            (qual) =>
              _Option_match(
                _Map_get(qual, aliases),
                () => recs,
                (info) =>
                  _Option_match(
                    info.expr,
                    () =>
                      length(info.fields) > 0 && !_Map_has(name, recs)
                        ? _Map_set(name, qual, recs)
                        : recs,
                    () => recs,
                  ),
              ),
          );
          const $recur4 = i + 1;
          keys = $recur0;
          qualify = $recur1;
          aliases = $recur2;
          recs = $recur3;
          i = $recur4;
          continue;
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * Host spellings use the same nominal-name index as namespace qualifications.
 * A local declaration or imported type keeps its own meaning.
 */
const hostTypeRecs: <A>(
  names: Map<A, string>,
  local: Set<A>,
  recs: Map<A, string>,
) => Map<A, string> = _curry(3, <A>(names: Map<A, string>, local: Set<A>, recs: Map<A, string>) =>
  reduce(
    _curry(2, (acc: Map<A, string>, name: A) =>
      _Set_has(name, local) || _Map_has(name, acc)
        ? acc
        : _Map_set(name, _Map_getOr("", name, names), acc),
    ),
    recs,
    _Map_keys(names),
  ),
);
/**
 * Emit `.d.ts` text from an already-typed program.
 */
export const emitDtsFromTypedWith: <A>(
  stmts: Stmt[],
  env: Map<
    string,
    {
      ty: Ty;
      rvars: number[];
      vars: number[];
      eqRows: number[];
      ordRows: number[];
      ord: number[];
      eq: number[];
    } & A
  >,
  aliases: Map<string, AliasInfo>,
  qualify: Map<string, string>,
  runtimeImport: string,
  docs: boolean,
  dtsHooks: ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  dtsTypeNames: Map<string, string>,
) => string = _curry(
  9,
  <A>(
    stmts: Stmt[],
    env: Map<
      string,
      {
        ty: Ty;
        rvars: number[];
        vars: number[];
        eqRows: number[];
        ordRows: number[];
        ord: number[];
        eq: number[];
      } & A
    >,
    aliases: Map<string, AliasInfo>,
    qualify: Map<string, string>,
    runtimeImport: string,
    docs: boolean,
    dtsHooks: ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
    dtsTypeNames: Map<string, string>,
  ) => {
    const local: Set<string> = declaredTypeNames(stmts, 0, _Set_fromArray([] as string[]));
    const quals: Map<string, string> = writtenQualsFrom(stmts, local, qualify, 0);
    const recs: Map<string, string> = hostTypeRecs(
      dtsTypeNames,
      local,
      qualConRecs(_Map_keys(quals), quals, aliases, declarationRecs$(stmts, aliases), 0),
    );
    const types: string[] = typeDeclsFrom(stmts, aliases, recs, quals, docs, 0);
    const bindings: string[] = bindingDeclsFrom(
      stmts,
      env,
      aliases,
      localAliasKeys(stmts, 0, [] as string[]),
      recs,
      quals,
      docs,
      dtsHooks,
      bindingHooks,
      0,
    );
    const declared: Set<string> = declaredTypeNames(stmts, 0, _Set_fromArray([] as string[]));
    const wanted: Set<string> = referencedCons(stmts, env, 0, _Set_fromArray([] as string[]));
    const core: string = _Str_join("\n", _Array_concat(types, bindings));
    const builtinNames: string[] = builtinTypeNamesFor(declared, wanted, core, 0);
    const body: string = `${_Str_join("\n", _Array_concat(builtinDeclsFor(builtinNames, aliases, recs, 0), _Array_concat(types, bindings)))}
`;
    const curry: string[] = _Str_contains("_Curry<", body)
      ? [`import type { _Curry } from "${runtimeImport}";`]
      : ([] as string[]);
    const imports: string[] = _Array_concat(
      curry,
      nsTypeImportsFrom(stmts, body, _Set_fromArray([] as string[]), 0),
    );
    return length(imports) === 0
      ? body
      : `${_Str_join("\n", imports)}
${body}`;
  },
);
/**
 * `Shape` -> `D.Shape` for every type an `import * as D` brings into type
 * position (ADR 0046). A name the file declares itself wins — it is already
 * writable bare, and it shadows. First alias wins on a collision.
 */
const addQuals = (
  alias: string,
  names: string[],
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
): Map<string, string> => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, names);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: name } = $loopMatch;
        const $recur0 = alias;
        const $recur1 = names;
        const $recur2 = local;
        const $recur3 =
          _Set_has(name, local) || _Map_has(name, acc)
            ? acc
            : _Map_set(name, `${alias}.${name}`, acc);
        const $recur4 = i + 1;
        alias = $recur0;
        names = $recur1;
        local = $recur2;
        acc = $recur3;
        i = $recur4;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const qualsFromAliases: <A>(
  aliases: string[],
  quals: Map<string, { types: Set<string> } & A>,
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
) => Map<string, string> = _curry(
  5,
  <A>(
    aliases: string[],
    quals: Map<string, { types: Set<string> } & A>,
    local: Set<string>,
    acc: Map<string, string>,
    i: number,
  ) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, aliases);
        if ($loopMatch._tag === "None") {
          return acc;
        }
        if ($loopMatch._tag === "Some") {
          const { value: alias } = $loopMatch;
          {
            const $loopMatch = _Map_get(alias, quals);
            if ($loopMatch._tag === "None") {
              const $recur0 = aliases;
              const $recur1 = quals;
              const $recur2 = local;
              const $recur3 = acc;
              const $recur4 = i + 1;
              aliases = $recur0;
              quals = $recur1;
              local = $recur2;
              acc = $recur3;
              i = $recur4;
              continue;
            }
            if ($loopMatch._tag === "Some") {
              const { value: scope } = $loopMatch;
              const $recur0 = aliases;
              const $recur1 = quals;
              const $recur2 = local;
              const $recur3 = addQuals(alias, _Set_toArray(scope.types), local, acc, 0);
              const $recur4 = i + 1;
              aliases = $recur0;
              quals = $recur1;
              local = $recur2;
              acc = $recur3;
              i = $recur4;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * The graph's contribution to the qualify map: what each namespace alias
 * exports. `emitDtsFromTyped` merges this file's own written quals over it.
 */
export const qualifierMapOf: <A>(
  quals: Map<string, { types: Set<string> } & A>,
  local: Set<string>,
) => Map<string, string> = _curry(
  2,
  <A>(quals: Map<string, { types: Set<string> } & A>, local: Set<string>) =>
    qualsFromAliases(_Map_keys(quals), quals, local, new Map<string, string>(), 0),
);
/**
 * Source -> `.d.ts` text. Infers first; type errors surface as diagnostics.
 */
export const emitDtsFromTyped: <A>(
  stmts: Stmt[],
  env: Map<
    string,
    {
      ty: Ty;
      rvars: number[];
      vars: number[];
      eqRows: number[];
      ordRows: number[];
      ord: number[];
      eq: number[];
    } & A
  >,
  aliases: Map<string, AliasInfo>,
  qualify: Map<string, string>,
  runtimeImport: string,
) => string = _curry(
  5,
  <A>(
    stmts: Stmt[],
    env: Map<
      string,
      {
        ty: Ty;
        rvars: number[];
        vars: number[];
        eqRows: number[];
        ordRows: number[];
        ord: number[];
        eq: number[];
      } & A
    >,
    aliases: Map<string, AliasInfo>,
    qualify: Map<string, string>,
    runtimeImport: string,
  ) =>
    emitDtsFromTypedWith(
      stmts,
      env,
      aliases,
      qualify,
      runtimeImport,
      true,
      [] as ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
      bindingHooksFor(None),
      new Map<string, string>(),
    ),
);
const emitDtsTextWith$ = (
  src: string,
  runtimeImport: string,
  opts: {
    docs: boolean;
    plugins: Option<
      {
        name: string;
        parse: Option<
          (
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], StageErr>,
          ) => Result<Option<[Expr, number]>, StageErr>
        >;
        inferCall: Option<
          (
            a: Expr,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: InferApi,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<(a: Expr) => Option<Expr>>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
        bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
      }[]
    >;
    dtsTypeNames: Map<string, string>;
    open: boolean;
    runtime: boolean;
    moduleExt: string;
    strictEntry: boolean;
  },
): Result<string, Stamped[]> =>
  _Result_map(
    ([stmts, r]: [
      Stmt[],
      {
        env: Map<string, Scheme>;
        aliases: Map<string, AliasInfo>;
        stmts: Stmt[];
        types: TypeAt[];
        letParams: TypeAt[];
        variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
      },
    ]) =>
      emitDtsFromTypedWith(
        stmts,
        r.env,
        r.aliases,
        new Map<string, string>(),
        runtimeImport,
        opts.docs,
        dtsHooksFor(opts.plugins),
        bindingHooksFor(opts.plugins),
        opts.dtsTypeNames,
      ),
    typedProgramWith(src, opts),
  );
/**
 * Source -> `.d.ts` text under caller options. Infers first; type errors
 * surface as diagnostics.
 */
export const emitDtsTextWith: _Curry<
  [
    src: string,
    runtimeImport: string,
    opts: {
      docs: boolean;
      plugins: Option<
        {
          name: string;
          parse: Option<
            (
              a: LocTok[],
              b: number,
              c: (a: LocTok[], b: number) => Result<[Expr, number], StageErr>,
            ) => Result<Option<[Expr, number]>, StageErr>
          >;
          inferCall: Option<
            (
              a: Expr,
              b: Expr[],
              c: Option<string>,
              d: St,
              e: InferApi,
            ) => Result<Option<[Ty, St]>, IErr>
          >;
          format: Option<(a: Expr) => Option<Expr>>;
          formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
          dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
          bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
        }[]
      >;
      dtsTypeNames: Map<string, string>;
      open: boolean;
      runtime: boolean;
      moduleExt: string;
      strictEntry: boolean;
    },
  ],
  Result<string, Stamped[]>
> = _curry(3, emitDtsTextWith$);
const emitDtsText$ = (src: string, runtimeImport: string): Result<string, Stamped[]> =>
  emitDtsTextWith$(src, runtimeImport, defaultOpts);
export const emitDtsText: _Curry<
  [src: string, runtimeImport: string],
  Result<string, Stamped[]>
> = _curry(2, emitDtsText$);
const compileTargetsWith$ = (
  src: string,
  runtimeImport: string,
  opts: {
    docs: boolean;
    plugins: Option<
      {
        name: string;
        parse: Option<
          (
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], StageErr>,
          ) => Result<Option<[Expr, number]>, StageErr>
        >;
        inferCall: Option<
          (
            a: Expr,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: InferApi,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<(a: Expr) => Option<Expr>>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
        bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
      }[]
    >;
    dtsTypeNames: Map<string, string>;
    open: boolean;
    runtime: boolean;
    moduleExt: string;
    strictEntry: boolean;
  },
): Result<{ js: string; ts: string; dts: string }, Stamped[]> =>
  _Result_map(
    ([stmts, r]: [
      Stmt[],
      {
        env: Map<string, Scheme>;
        aliases: Map<string, AliasInfo>;
        types: TypeAt[];
        letParams: TypeAt[];
        stmts: Stmt[];
        variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
      },
    ]) => ({
      js: withDirectives(emitJsWith(stmts, r.types, opts), src, stmts),
      ts: withDirectives(emitTsWith(stmts, r, runtimeImport, opts), src, stmts),
      dts: emitDtsFromTypedWith(
        stmts,
        r.env,
        r.aliases,
        new Map<string, string>(),
        runtimeImport,
        opts.docs,
        dtsHooksFor(opts.plugins),
        bindingHooksFor(opts.plugins),
        opts.dtsTypeNames,
      ),
    }),
    _Result_flatMap(
      ([stmts, r]: [
        Stmt[],
        {
          types: TypeAt[];
          stmts: Stmt[];
          env: Map<string, Scheme>;
          aliases: Map<string, AliasInfo>;
          letParams: TypeAt[];
          variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
        },
      ]) =>
        ((_v) =>
          _v.length === 0
            ? (Ok(_tuple(stmts, r)) as Result<
                [
                  Stmt[],
                  {
                    types: TypeAt[];
                    stmts: Stmt[];
                    env: Map<string, Scheme>;
                    aliases: Map<string, AliasInfo>;
                    letParams: TypeAt[];
                    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  },
                ],
                Stamped[]
              >)
            : ((es) =>
                Err(es) as Result<
                  [
                    Stmt[],
                    {
                      types: TypeAt[];
                      stmts: Stmt[];
                      env: Map<string, Scheme>;
                      aliases: Map<string, AliasInfo>;
                      letParams: TypeAt[];
                      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                    },
                  ],
                  Stamped[]
                >)(_v))(callerOpErrors(stmts, r.types, opts)),
      typedProgramWith(src, opts),
    ),
  );
/**
 * Source -> JS, typed TS and `.d.ts` from one inference, so the three stay in
 * lockstep at a third of the cost (the docs playground shows all of them).
 * Ports src/compile/compile-targets.ts.
 */
export const compileTargetsWith: _Curry<
  [
    src: string,
    runtimeImport: string,
    opts: {
      docs: boolean;
      plugins: Option<
        {
          name: string;
          parse: Option<
            (
              a: LocTok[],
              b: number,
              c: (a: LocTok[], b: number) => Result<[Expr, number], StageErr>,
            ) => Result<Option<[Expr, number]>, StageErr>
          >;
          inferCall: Option<
            (
              a: Expr,
              b: Expr[],
              c: Option<string>,
              d: St,
              e: InferApi,
            ) => Result<Option<[Ty, St]>, IErr>
          >;
          format: Option<(a: Expr) => Option<Expr>>;
          formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
          dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
          bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
        }[]
      >;
      dtsTypeNames: Map<string, string>;
      open: boolean;
      runtime: boolean;
      moduleExt: string;
      strictEntry: boolean;
    },
  ],
  Result<{ js: string; ts: string; dts: string }, Stamped[]>
> = _curry(3, compileTargetsWith$);
