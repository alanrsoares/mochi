import type { LocTok } from "../lexer/lexer";
import type { AliasField, Ctor, CtorField, Expr, LamParam, Name, Stmt, TypeExpr } from "../ast/ast";
import type { Row, St, Ty, TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { IErr } from "../infer/infer-err";
import type { InferApi, TsApi } from "../extensions/plugin";
import type { StageErr, Stamped } from "../compile/compile";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Array_prepend,
  _Array_range,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_exists,
  _Option_isSome,
  _Option_mapOr,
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
  _Set_union,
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
  _list,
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
  _push,
  _setAdd,
  _tuple,
  add,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { localAliasNames } from "../codegen/ts-aliases";
import { bindingTsType, tsApiFor } from "../codegen/ts-bindings";
import { builtinDeclsTs, typeDeclsTs } from "../codegen/ts-decls";
import { conventionOf, firstCallArity, packageSpec, takesUnit } from "../ast/externs";
import { declaredTypeNames } from "../ast/names";
import { typeChildren } from "../ast/walk";
import { builtinTypesUsed } from "../codegen/ts-names";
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
import { genericNames, paramLetter } from "./ts-types";
import * as Schemes from "../infer/schemes";
import { importedTypes } from "../infer/type-scope";
import * as TypeScope from "../infer/type-scope";
import {
  singleFileErrors,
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
): Map<string, string> =>
  writtenQualsInAll(
    typeChildren(te),
    local,
    ((_v) =>
      _v._tag === "TyQual" &&
      (({ alias, name }) => !_Set_has(name, local) && !_Map_has(name, acc))(_v)
        ? (({ alias, name }) => _Map_set(name, `${alias}.${name}`, acc))(_v)
        : acc)(te),
    0,
  );
const writtenQualsInAll = (
  tes: TypeExpr[],
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
): Map<string, string> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < tes.length) {
      {
        const $loopMatch = tes[i];
        {
          const te = $loopMatch;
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
      }
    } else {
      return acc;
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
    if (Number.isInteger(i) && i >= 0 && i < ctors.length) {
      {
        const $loopMatch = ctors[i];
        {
          const c = $loopMatch;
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
      }
    } else {
      return acc;
    }
  }
};
const writtenQualsFrom = (
  stmts: Stmt[],
  local: Set<string>,
  acc: Map<string, string>,
  i: number,
): Map<string, string> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        if ($loopMatch._tag === "SExtern") {
          const { typeExpr: te } = $loopMatch;
          const $recur0 = stmts;
          const $recur1 = local;
          const $recur2 = writtenQualsIn(te, local, acc);
          const $recur3 = i + 1;
          stmts = $recur0;
          local = $recur1;
          acc = $recur2;
          i = $recur3;
          continue;
        }
        if ($loopMatch._tag === "SLet") {
          const { annot } = $loopMatch;
          const $recur0 = stmts;
          const $recur1 = local;
          const $recur2 = _Option_match(
            annot,
            () => acc,
            (te) => writtenQualsIn(te, local, acc),
          );
          const $recur3 = i + 1;
          stmts = $recur0;
          local = $recur1;
          acc = $recur2;
          i = $recur3;
          continue;
        }
        if ($loopMatch._tag === "SType") {
          const { ctors, alias, aliasType } = $loopMatch;
          {
            const acc1: Map<string, string> = ctorQualsFrom(ctors, local, acc, 0);
            {
              const acc2: Map<string, string> = _Option_match(
                alias,
                () => acc1,
                (fields) =>
                  writtenQualsInAll(
                    map((f: AliasField) => f.fieldType, fields),
                    local,
                    acc1,
                    0,
                  ),
              );
              {
                const acc3: Map<string, string> = _Option_match(
                  aliasType,
                  () => acc2,
                  (te) => writtenQualsIn(te, local, acc2),
                );
                const $recur0 = stmts;
                const $recur1 = local;
                const $recur2 = acc3;
                const $recur3 = i + 1;
                stmts = $recur0;
                local = $recur1;
                acc = $recur2;
                i = $recur3;
                continue;
              }
            }
          }
        }
        const $recur0 = stmts;
        const $recur1 = local;
        const $recur2 = acc;
        const $recur3 = i + 1;
        stmts = $recur0;
        local = $recur1;
        acc = $recur2;
        i = $recur3;
        continue;
      }
    } else {
      return acc;
    }
  }
};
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
    case "TySized": {
      const { elem, size, sizeSpan, span } = $match;
      return Ast.TySized(qualifyTe(elem, qualify), size, sizeSpan, span);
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
    case "TyFields": {
      const { fields, span } = $match;
      return Ast.TyFields(
        map((f: AliasField) => ({ ...f, fieldType: qualifyTe(f.fieldType, qualify) }), fields),
        span,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The file's own aliases (record and expression forms), in declaration order
 * — the order `foldAliasesAt` tries them, as src/dts/dts.ts folds with the
 * inference result's local alias list.
 */
const localAliasKeys = (stmts: Stmt[], i: number, acc: string[]): string[] => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        if ($loopMatch._tag === "SType") {
          const { name, alias, aliasType } = $loopMatch;
          const $recur0 = stmts;
          const $recur1 = i + 1;
          const $recur2 =
            _Option_isSome(alias) || _Option_isSome(aliasType) ? _push(acc, name) : acc;
          stmts = $recur0;
          i = $recur1;
          acc = $recur2;
          continue;
        }
        const $recur0 = stmts;
        const $recur1 = i + 1;
        const $recur2 = acc;
        stmts = $recur0;
        i = $recur1;
        acc = $recur2;
        continue;
      }
    } else {
      return acc;
    }
  }
};
const obligParts: <A>(ids: A[], word: string, names: Map<A, string>, acc: string[]) => string[] =
  _curry(4, <A>(ids: A[], word: string, names: Map<A, string>, acc: string[]) => {
    const $match = ids;
    if ($match.length === 0) {
      return acc;
    }
    if ($match.length >= 1) {
      const [id, ...rest] = $match;
      const $match$ = _Map_get(id, names);
      switch ($match$._tag) {
        case "Some": {
          const { value: letter } = $match$;
          return obligParts(rest, word, names, _Array_append(`${word} <${letter}>`, acc));
        }
        case "None": {
          return obligParts(rest, word, names, acc);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  });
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
 * Whether an extern is a default import with no wrapper. Its host takes all of its
 * arguments in one call (ADR 0009).
 */
const isRawDefault: <A>(modName: string, imported: string, words: A[]) => boolean = _curry(
  3,
  <A>(modName: string, imported: string, words: A[]) =>
    imported === "default" && conventionOf(modName)._tag === "None" && eq(words, [] as A[]),
);
/**
 * An exported extern as a `let` with the same first call, so that both print one
 * way. A host that takes `()` gives a lambda with no parameters, and a host value
 * gives a name. A name also prints without `_Curry`, which a raw default import
 * needs. A generic one has no `_Curry`, so it keeps the lambda that binds its types.
 */
const externAsLet = (s: Stmt, env: Map<string, Scheme>): Stmt => {
  const $match = s;
  if ($match._tag === "SExtern" && $match.exported === true) {
    const {
      name,
      nameSpan,
      typeExpr: te,
      module: modName,
      imported,
      hostWords: words,
      doc,
      span: sp,
    } = $match;
    const host: Expr = Ast.ERef(name, sp);
    const params: LamParam[] = map(
      (i: number) => Ast.LPName(paramLetter(i), None as Option<TypeExpr>),
      _Array_range(0, firstCallArity(modName, te)),
    );
    const concrete: boolean = _Option_exists(
      (sc: Scheme) => eq(sc.vars, [] as number[]),
      _Map_get(name, env),
    );
    const flat: boolean = length(params) > 1 && concrete && isRawDefault(modName, imported, words);
    const value: Expr =
      eq(params, [] as LamParam[]) || flat
        ? host
        : Ast.ELambda(takesUnit(te) ? ([] as LamParam[]) : params, host, sp);
    return Ast.SLet(name, nameSpan, Some(te) as Option<TypeExpr>, value, true, doc, sp);
  }
  return s;
};
/**
 * `ty` with `fold` on each parameter and on the result. The arrows of the written
 * lambdas stay, because an alias of a function type would hide a call.
 */
const foldCalls = (ty: Ty, value: Expr, fold: (a: Ty) => Ty): Ty => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return foldParams(ty, eq(params, [] as LamParam[]) ? 1 : length(params), body, fold);
    }
    default: {
      return fold(ty);
    }
  }
};
const foldParams = (ty: Ty, n: number, body: Expr, fold: (a: Ty) => Ty): Ty => {
  const $match = ty;
  if ($match._tag === "TyFn") {
    const { from, to } = $match;
    if (n > 0) {
      return TyFn(fold(from), foldParams(to, n - 1, body, fold));
    }
  }
  return foldCalls(ty, body, fold);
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
  ) => {
    let $stmts = stmts;
    let $env = env;
    let $aliases = aliases;
    let $keys = keys;
    let $recs = recs;
    let $qualify = qualify;
    let $docs = docs;
    let $dtsHooks = dtsHooks;
    let $bindingHooks = bindingHooks;
    let $i = i;
    while (true) {
      const stmts = $stmts,
        env = $env,
        aliases = $aliases,
        keys = $keys,
        recs = $recs,
        qualify = $qualify,
        docs = $docs,
        dtsHooks = $dtsHooks,
        bindingHooks = $bindingHooks,
        i = $i;
      if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
        {
          const $loopMatch = stmts[i];
          if ($loopMatch._tag === "SLet") {
            const { name, annot, value, doc } = $loopMatch;
            return ((rest: string[]) =>
              ((decl) => {
                if (_Str_startsWith("$", name)) {
                  return rest;
                } else {
                  const $match = _Map_get(name, env);
                  switch ($match._tag) {
                    case "None": {
                      return rest;
                    }
                    case "Some": {
                      const { value: sc } = $match;
                      const ty: Ty = qualifyTy(sc.ty, qualify);
                      return _Array_prepend(
                        decl(
                          _Option_unwrapOr(
                            bindingTsType(
                              {
                                vars: sc.vars,
                                rvars: sc.rvars,
                                ty: foldCalls(ty, value, (t: Ty) =>
                                  foldAliasesAt(t, keys, aliases),
                                ),
                              },
                              annot,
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
                    }
                    default: {
                      throw new Error("non-exhaustive match");
                    }
                  }
                }
              })(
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
            );
          }
          const $recur0 = stmts;
          const $recur1 = env;
          const $recur2 = aliases;
          const $recur3 = keys;
          const $recur4 = recs;
          const $recur5 = qualify;
          const $recur6 = docs;
          const $recur7 = dtsHooks;
          const $recur8 = bindingHooks;
          const $recur9 = i + 1;
          $stmts = $recur0;
          $env = $recur1;
          $aliases = $recur2;
          $keys = $recur3;
          $recs = $recur4;
          $qualify = $recur5;
          $docs = $recur6;
          $dtsHooks = $recur7;
          $bindingHooks = $recur8;
          $i = $recur9;
          continue;
        }
      } else {
        return [] as string[];
      }
    }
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
  return _Str_startsWith("./", bare) || _Str_startsWith("../", bare)
    ? `${bare}.mochi`
    : packageSpec(from);
};
/**
 * `import type * as D from "./shapes.mochi"` for each namespace alias the body names.
 */
const nsTypeImportsFrom = (stmts: Stmt[], body: string, seen: Set<string>, i: number): string[] => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        if ($loopMatch._tag === "SImportNs") {
          const { alias, from } = $loopMatch;
          if (_Set_has(alias.name, seen) || !_Str_contains(`${alias.name}.`, body)) {
            const $recur0 = stmts;
            const $recur1 = body;
            const $recur2 = seen;
            const $recur3 = i + 1;
            stmts = $recur0;
            body = $recur1;
            seen = $recur2;
            i = $recur3;
            continue;
          } else {
            return _Array_prepend(
              `import type * as ${alias.name} from "${mochiDtsSpec(from)}";`,
              nsTypeImportsFrom(stmts, body, _Set_add(alias.name, seen), i + 1),
            );
          }
        }
        const $recur0 = stmts;
        const $recur1 = body;
        const $recur2 = seen;
        const $recur3 = i + 1;
        stmts = $recur0;
        body = $recur1;
        seen = $recur2;
        i = $recur3;
        continue;
      }
    } else {
      return [] as string[];
    }
  }
};
/**
 * `import type { Shape } from "./shapes.mochi"` for the types that the body names.
 * `quals` spells a type that is imported by name as itself (ADR 0274).
 */
const namedTypeImports = (stmts: Stmt[], body: string, quals: Map<string, string>): string[] =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SImport": {
        const { names, from } = $match;
        const $match$ = filter(
          (n: Name) =>
            eq(_Map_get(n.name, quals), Some(n.name) as Option<string>) &&
            _Str_contains(n.name, body),
          names,
        );
        if ($match$.length === 0) {
          return [] as string[];
        }
        {
          const used = $match$;
          return [
            `import type { ${_Str_join(
              ", ",
              map((n: Name) => n.name, used),
            )} } from "${mochiDtsSpec(from)}";`,
          ];
        }
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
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
      if (Number.isInteger(i) && i >= 0 && i < keys.length) {
        {
          const $loopMatch = keys[i];
          {
            const name = $loopMatch;
            const $recur0 = keys;
            const $recur1 = qualify;
            const $recur2 = aliases;
            const $recur3 = _Option_match(
              _Map_get(name, qualify),
              () => recs,
              (qual) => {
                const $match = _Map_get(qual, aliases);
                switch ($match._tag) {
                  case "None": {
                    return recs;
                  }
                  case "Some": {
                    const { value: info } = $match;
                    const $match$ = info.expr;
                    switch ($match$._tag) {
                      case "Some": {
                        return recs;
                      }
                      case "None": {
                        return length(info.fields) > 0 && !_Map_has(name, recs)
                          ? _Map_set(name, qual, recs)
                          : recs;
                      }
                      default: {
                        throw new Error("non-exhaustive match");
                      }
                    }
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              },
            );
            const $recur4 = i + 1;
            keys = $recur0;
            qualify = $recur1;
            aliases = $recur2;
            recs = $recur3;
            i = $recur4;
            continue;
          }
        }
      } else {
        return recs;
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
const emitDtsFromTypedWith$ = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  aliases: Map<string, AliasInfo>,
  qualify: Map<string, string>,
  runtimeImport: string,
  docs: boolean,
  dtsHooks: ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  dtsTypeNames: Map<string, string>,
): string => {
  const local: Set<string> = declaredTypeNames(stmts);
  const quals: Map<string, string> = writtenQualsFrom(stmts, local, qualify, 0);
  const named: string[] = filter(
    (n: string) => eq(_Map_get(n, quals), Some(n) as Option<string>),
    _Map_keys(quals),
  );
  const recs: Map<string, string> = hostTypeRecs(
    dtsTypeNames,
    local,
    qualConRecs(_Map_keys(quals), quals, aliases, localAliasNames(stmts, aliases, named), 0),
  );
  const types: string[] = typeDeclsTs(
    stmts,
    (te: TypeExpr) => qualifyTe(te, quals),
    docs,
    aliases,
    recs,
  );
  const lets: Stmt[] = map((s: Stmt) => externAsLet(s, env), stmts);
  const bindings: string[] = bindingDeclsFrom(
    lets,
    env,
    aliases,
    concat(localAliasKeys(stmts, 0, [] as string[]), named),
    recs,
    quals,
    docs,
    dtsHooks,
    bindingHooks,
    0,
  );
  const core: string = _Str_join("\n", concat(types, bindings));
  const builtins: Set<string> = _Set_fromArray(builtinTypesUsed(lets, env, "", core));
  const body: string = `${_Str_join("\n", concat(concat(builtinDeclsTs(builtins), types), bindings))}
`;
  const curry: string[] = _Str_contains("_Curry<", body)
    ? [`import type { _Curry } from "${runtimeImport}";`]
    : ([] as string[]);
  const imports: string[] = _Array_concat(
    curry,
    concat(
      nsTypeImportsFrom(stmts, body, _Set_fromArray([] as string[]), 0),
      namedTypeImports(stmts, body, quals),
    ),
  );
  return length(imports) === 0
    ? body
    : `${_Str_join("\n", imports)}
${body}`;
};
/**
 * Emit `.d.ts` text from an already-typed program.
 */
export const emitDtsFromTypedWith: _Curry<
  [
    stmts: Stmt[],
    env: Map<string, Scheme>,
    aliases: Map<string, AliasInfo>,
    qualify: Map<string, string>,
    runtimeImport: string,
    docs: boolean,
    dtsHooks: ((a: string, b: Expr, c: Ty, d: TsApi) => Option<string>)[],
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
    dtsTypeNames: Map<string, string>,
  ],
  string
> = _curry(9, emitDtsFromTypedWith$);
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
    if (Number.isInteger(i) && i >= 0 && i < names.length) {
      {
        const $loopMatch = names[i];
        {
          const name = $loopMatch;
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
      }
    } else {
      return acc;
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
      if (Number.isInteger(i) && i >= 0 && i < aliases.length) {
        {
          const $loopMatch = aliases[i];
          {
            const alias = $loopMatch;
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
        }
      } else {
        return acc;
      }
    }
  },
);
/**
 * The graph's contribution to the qualify map: each type that is imported by name,
 * spelled as itself, and what each namespace alias exports.
 * `emitDtsFromTypedWith` merges this file's own written quals over it.
 */
export const qualifierMapOf: <A>(
  stmts: Stmt[],
  quals: Map<string, { types: Set<string> } & A>,
  named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
) => Map<string, string> = _curry(
  3,
  <A>(
    stmts: Stmt[],
    quals: Map<string, { types: Set<string> } & A>,
    named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
  ) => {
    const local: Set<string> = declaredTypeNames(stmts);
    const imported: [string, string][] = map(
      ([name, ,]: [string, string]) => _tuple(name, name),
      filter(([name, ,]: [string, string]) => !_Set_has(name, local), importedTypes(stmts, named)),
    );
    return qualsFromAliases(_Map_keys(quals), quals, local, _Map_fromEntries(imported), 0);
  },
);
/**
 * `stmts`, where each `import { … }` also names the variants and opaque types of its
 * module that the source cannot spell. An inferred type can have one, as `shader(fragment)`
 * has a `Shader` (ADR 0284). `namedTypeImports` keeps only those that the body has.
 */
export const withInferredTypes: <A>(
  stmts: Stmt[],
  quals: Map<string, { types: Set<string> } & A>,
  named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
) => Stmt[] = _curry(
  3,
  <A>(
    stmts: Stmt[],
    quals: Map<string, { types: Set<string> } & A>,
    named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
  ) => {
    const known: Set<string> = _Set_union(
      declaredTypeNames(stmts),
      _Set_fromArray(_Map_keys(qualifierMapOf(stmts, quals, named))),
    );
    return stmts.reduce(
      (acc: { known: Set<string>; stmts: Stmt[] }, s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SImport": {
            const { names, from, span: sp } = $match;
            const extra: string[] = _Option_mapOr(
              [] as string[],
              (dep: { types: Set<string>; aliases: Map<string, AliasInfo> }) =>
                filter(
                  (n: string) => !_Map_has(n, dep.aliases) && !_Set_has(n, acc.known),
                  _Set_toArray(dep.types),
                ),
              _Map_get(from, named),
            );
            return {
              known: _Set_union(acc.known, _Set_fromArray(extra)),
              stmts: _push(
                acc.stmts,
                Ast.SImport(
                  concat(
                    names,
                    map((name: string) => ({ name: name, span: sp }), extra),
                  ),
                  from,
                  sp,
                ),
              ),
            };
          }
          default: {
            return { ...acc, stmts: _push(acc.stmts, s) };
          }
        }
      },
      { known: known, stmts: [] as Stmt[] },
    ).stmts;
  },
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
        variants: Map<string, VariantInfo>;
      },
    ]) =>
      emitDtsFromTypedWith$(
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
        variants: Map<string, VariantInfo>;
      },
    ]) => ({
      js: withDirectives(emitJsWith(stmts, r.types, opts), src, stmts),
      ts: withDirectives(emitTsWith(stmts, r, runtimeImport, opts), src, stmts),
      dts: emitDtsFromTypedWith$(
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
          variants: Map<string, VariantInfo>;
        },
      ]) => {
        const $match = singleFileErrors(stmts, r.types, opts);
        if ($match.length === 0) {
          return Ok(_tuple(stmts, r)) as Result<
            [
              Stmt[],
              {
                types: TypeAt[];
                stmts: Stmt[];
                env: Map<string, Scheme>;
                aliases: Map<string, AliasInfo>;
                letParams: TypeAt[];
                variants: Map<string, VariantInfo>;
              },
            ],
            Stamped[]
          >;
        }
        {
          const es = $match;
          return Err(es) as Result<
            [
              Stmt[],
              {
                types: TypeAt[];
                stmts: Stmt[];
                env: Map<string, Scheme>;
                aliases: Map<string, AliasInfo>;
                letParams: TypeAt[];
                variants: Map<string, VariantInfo>;
              },
            ],
            Stamped[]
          >;
        }
      },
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
