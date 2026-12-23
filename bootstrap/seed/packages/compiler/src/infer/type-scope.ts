import type { AliasField, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, St } from "./types";
import type { AliasInfo } from "./schemes";

/**
 * The type names that a module publishes. An importer reads them as `Alias.T`:
 * `types` has every exported name, and `aliases` what each record alias stands
 * for, so `D.Pair<number>` still expands (aliases are structural, ADR 0005).
 */
export type QualScope = { types: Set<string>; aliases: Map<string, AliasInfo> };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_map,
  _Option_match,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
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
  _setAdd,
  _tuple,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { declaredTypeNames } from "../ast/names";
import * as Schemes from "./schemes";

/**
 * The scopes of a module without namespace imports. Pinned, so the emitted
 * TypeScript is not a `Map<string, unknown>` (ADR 0044).
 */
export const noQuals = new Map<string, QualScope>();
const aliasMapFrom = (stmts: Stmt[], acc: Map<string, AliasInfo>): Map<string, AliasInfo> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SType" && _v.alias._tag === "Some"
                ? (({ name, params, alias: { value: fields } }) =>
                    aliasMapFrom(
                      rest,
                      _Map_set(
                        name,
                        { params: params, fields: fields, expr: None as Option<TypeExpr> },
                        acc,
                      ),
                    ))(
                    _v as Extract<Stmt, { _tag: "SType" }> & {
                      alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
                    },
                  )
                : _v._tag === "SType" && _v.aliasType._tag === "Some"
                  ? (({ name, params, aliasType: { value: te } }) =>
                      aliasMapFrom(
                        rest,
                        _Map_set(
                          name,
                          {
                            params: params,
                            fields: [] as AliasField[],
                            expr: Some(te) as Option<TypeExpr>,
                          },
                          acc,
                        ),
                      ))(
                      _v as Extract<Stmt, { _tag: "SType" }> & {
                        aliasType: Extract<
                          Extract<Stmt, { _tag: "SType" }>["aliasType"],
                          { _tag: "Some" }
                        >;
                      },
                    )
                  : aliasMapFrom(rest, acc))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
/**
 * A dep's type expression as its importer reads it. A field in the dep names a
 * sibling alias bare (`letSpans: Map<string, SpanAt>`), and that name means
 * nothing in the importer, so `SpanAt` would lower nominally and not unify with
 * the row it stands for. Qualifying the name here means that no later pass needs
 * the dep's scope.
 *
 * Only names the dep declares as ALIASES move: a variant crosses under its
 * bare name already, and a type PARAM is lowercase and never an alias key.
 */
const qualifyTe: <A>(te: TypeExpr, alias: string, from: Map<string, A>) => TypeExpr = _curry(
  3,
  <A>(te: TypeExpr, alias: string, from: Map<string, A>) => {
    const $match = te;
    switch ($match._tag) {
      case "TyName": {
        const { name, span: sp } = $match;
        return _Map_has(name, from) ? Ast.TyQual(alias, name, sp, [] as TypeExpr[], sp) : te;
      }
      case "TyApp": {
        const { ctor, args, span: sp } = $match;
        const args1: TypeExpr[] = map((a: TypeExpr) => qualifyTe(a, alias, from), args);
        return _Map_has(ctor, from)
          ? Ast.TyQual(alias, ctor, sp, args1, sp)
          : Ast.TyApp(ctor, args1, sp);
      }
      case "TyArrow": {
        const { from: fromTe, to: toTe, span: sp } = $match;
        return Ast.TyArrow(qualifyTe(fromTe, alias, from), qualifyTe(toTe, alias, from), sp);
      }
      case "TyTuple": {
        const { elems, span: sp } = $match;
        return Ast.TyTuple(
          map((e: TypeExpr) => qualifyTe(e, alias, from), elems),
          sp,
        );
      }
      case "TyList": {
        const { elem, span: sp } = $match;
        return Ast.TyList(qualifyTe(elem, alias, from), sp);
      }
      case "TyUnion": {
        const { members, span: sp } = $match;
        return Ast.TyUnion(
          map((m: TypeExpr) => qualifyTe(m, alias, from), members),
          sp,
        );
      }
      case "TyQual": {
        const { alias: inner, name, nameSpan: nsp, args, span: sp } = $match;
        const args1: TypeExpr[] = map((a: TypeExpr) => qualifyTe(a, alias, from), args);
        return _Map_has(`${inner}.${name}`, from)
          ? Ast.TyQual(alias, `${inner}.${name}`, nsp, args1, sp)
          : Ast.TyQual(inner, name, nsp, args1, sp);
      }
      default: {
        return te;
      }
    }
  },
);
const qualifyField: <A, B>(
  fld: { fieldType: TypeExpr } & B,
  alias: string,
  from: Map<string, A>,
) => { fieldType: TypeExpr } & B = _curry(
  3,
  <A, B>(fld: { fieldType: TypeExpr } & B, alias: string, from: Map<string, A>) => ({
    ...fld,
    fieldType: qualifyTe(fld.fieldType, alias, from),
  }),
);
const qualifyInfo: <A, B, C, D>(
  info: { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & C)[]; params: A } & D,
  alias: string,
  from: Map<string, B>,
) => { params: A; fields: ({ fieldType: TypeExpr } & C)[]; expr: Option<TypeExpr> } = _curry(
  3,
  <A, B, C, D>(
    info: { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & C)[]; params: A } & D,
    alias: string,
    from: Map<string, B>,
  ) => ({
    params: info.params,
    fields: map((f: { fieldType: TypeExpr } & C) => qualifyField(f, alias, from), info.fields),
    expr: _Option_map((te: TypeExpr) => qualifyTe(te, alias, from), info.expr),
  }),
);
const qualAliasSeedFrom: <A, B, C>(
  names: string[],
  alias: string,
  from: Map<
    string,
    { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & B)[]; params: A } & C
  >,
  acc: Map<string, { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }>,
) => Map<string, { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }> =
  _curry(
    4,
    <A, B, C>(
      names: string[],
      alias: string,
      from: Map<
        string,
        { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & B)[]; params: A } & C
      >,
      acc: Map<
        string,
        { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }
      >,
    ) =>
      ((_v) =>
        _v.length === 0
          ? acc
          : _v.length >= 1
            ? (([n, ...rest]) =>
                qualAliasSeedFrom(
                  rest,
                  alias,
                  from,
                  _Option_match(
                    _Map_get(n, from),
                    () => acc,
                    (info) => _Map_set(`${alias}.${n}`, qualifyInfo(info, alias, from), acc),
                  ),
                ))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(names),
  );
const qualAliasSeed = (
  stmts: Stmt[],
  quals: Map<string, QualScope>,
  acc: Map<string, AliasInfo>,
): Map<string, AliasInfo> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([s, ...rest]) =>
            qualAliasSeed(
              rest,
              quals,
              ((_v) =>
                _v._tag === "SImportNs"
                  ? (({ alias }) =>
                      _Option_match(
                        _Map_get(alias.name, quals),
                        () => acc,
                        (dep) =>
                          qualAliasSeedFrom(_Map_keys(dep.aliases), alias.name, dep.aliases, acc),
                      ))(_v)
                  : acc)(s),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
const scopeAliases$ = (
  stmts: Stmt[],
  quals: Map<string, QualScope>,
  named: Map<string, QualScope>,
): Map<string, AliasInfo> =>
  aliasMapFrom(
    stmts,
    namedAliasSeed(stmts, named, qualAliasSeed(stmts, quals, new Map<string, AliasInfo>())),
  );
/**
 * Every record alias a module's own type expressions can name: its
 * declarations, each one it imports by name (`named`, by import path, ADR 0274),
 * plus each namespace import's, qualified (`Types.St`). An
 * importer seeds from THIS map rather than the dep's declarations alone, so a
 * qualified name inside a dep's alias still expands (`Infer.Types.St`).
 */
export const scopeAliases: _Curry<
  [stmts: Stmt[], quals: Map<string, QualScope>, named: Map<string, QualScope>],
  Map<string, AliasInfo>
> = _curry(3, scopeAliases$);
const importedTypes$ = (stmts: Stmt[], named: Map<string, QualScope>): [string, string][] =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SImport": {
        const { names, from } = $match;
        const $match$ = _Map_get(from, named);
        switch ($match$._tag) {
          case "None": {
            return [] as [string, string][];
          }
          case "Some": {
            const { value: dep } = $match$;
            return _Array_flatMap(
              (n: Name) =>
                _Set_has(n.name, dep.types) ? [_tuple(n.name, from)] : ([] as [string, string][]),
              names,
            );
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      default: {
        return [] as [string, string][];
      }
    }
  }, stmts);
/**
 * Each type that a module imports by name, with the path of its import.
 */
export const importedTypes: _Curry<
  [stmts: Stmt[], named: Map<string, QualScope>],
  [string, string][]
> = _curry(2, importedTypes$);
const namedKey: (from: string) => string = (from: string) => `'${from}'`;
const namedAliasSeed = (
  stmts: Stmt[],
  named: Map<string, QualScope>,
  acc: Map<string, AliasInfo>,
): Map<string, AliasInfo> => {
  const local: Set<string> = declaredTypeNames(stmts);
  return reduce(
    _curry(2, (out: Map<string, AliasInfo>, [name, from]: [string, string]) => {
      const dep: QualScope = _Map_getOr(
        { types: new Set<string>(), aliases: new Map<string, AliasInfo>() },
        from,
        named,
      );
      const key: string = namedKey(from);
      return ((_v) =>
        _v._tag === "Some" && (({ value: info }) => !_Set_has(name, local))(_v)
          ? (({ value: info }) =>
              _Map_set(
                name,
                qualifyInfo(info, key, dep.aliases),
                _Map_has(`${key}.${name}`, out)
                  ? out
                  : qualAliasSeedFrom(_Map_keys(dep.aliases), key, dep.aliases, out),
              ))(_v)
          : out)(_Map_get(name, dep.aliases));
    }),
    acc,
    importedTypes$(stmts, named),
  );
};
const exportedTypeNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SType" && _v.exported === true
            ? (({ name }) => [name])(_v)
            : ([] as string[]))(s),
      stmts,
    ),
  );
const typeScope$ = (
  stmts: Stmt[],
  quals: Map<string, QualScope>,
  named: Map<string, QualScope>,
): QualScope => ({ types: exportedTypeNames(stmts), aliases: scopeAliases$(stmts, quals, named) });
/**
 * What a module publishes to an importer of its types. `aliases` includes the
 * ones it imports itself, so resolution stays transitive.
 */
export const typeScope: _Curry<
  [stmts: Stmt[], quals: Map<string, QualScope>, named: Map<string, QualScope>],
  QualScope
> = _curry(3, typeScope$);
