import type { AliasField, Ctor, CtorField, Stmt, TypeExpr } from "../ast/ast";
import type { Row, St, Ty } from "../infer/types";
import type { AliasInfo } from "../infer/schemes";
import type { CtorFactoryTs } from "./gen-opts";
import type { TsEnv } from "../dts/ts-types";

/**
 * What one declaration reads and prints its field types with. Parameters are
 * bound by position: parameter `i` is variable `i`, and prints as letter `i`.
 * `head` is `<A, B>`, or `""`.
 */
export type DeclScope = {
  vars: Map<string, Ty>;
  head: string;
  aliases: Map<string, AliasInfo>;
  env: TsEnv;
};
/**
 * The text of a record alias from one field to its last. `labels` are all the
 * labels in this part, and `spreadIn` are those that a spread brings in.
 */
export type AliasParts = { spreads: string[]; own: string[]; labels: string[]; spreadIn: string[] };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_mapIndexed,
  _Array_prepend,
  _List_concat,
  _Map_set,
  _Map_size,
  _Map_values,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _built,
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
  concat,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls, keysOf } from "../ast/ctors";
import * as TsTypes from "../dts/ts-types";
import { letterAt, tsEnv, tsOf } from "../dts/ts-types";
import * as Schemes from "../infer/schemes";
import { typeExprToType } from "../infer/schemes";
import * as Types from "../infer/types";
import { mkSt, RowExtend, tVar, TyRecord } from "../infer/types";
import { jsDoc } from "./decls";
import { jsStringLit } from "./literals";
import { withoutOwnShape } from "./ts-aliases";

const declScope = (
  params: string[],
  aliases: Map<string, AliasInfo>,
  recs: Map<string, string>,
): DeclScope => {
  const vars = reduce(
    _curry(2, (acc: Map<string, Ty>, p: string) => _Map_set(p, tVar(_Map_size(acc)), acc)),
    new Map<string, Ty>(),
    params,
  );
  const names: Map<number, string> = _built(
    params.reduce(
      (acc: Map<number, string>, _p: string) => acc.set(_Map_size(acc), letterAt(_Map_size(acc))),
      new Map<number, string>(),
    ),
  );
  return {
    vars: vars,
    head: length(params) === 0 ? "" : `<${_Str_join(", ", _Map_values(names))}>`,
    aliases: aliases,
    env: tsEnv(names, recs),
  };
};
const fieldType = (te: TypeExpr, scope: DeclScope): Ty =>
  (([t, _vars, _st]: [Ty, Map<string, Ty>, St]) => t)(
    typeExprToType(
      te,
      scope.vars,
      mkSt(_Map_size(scope.vars)),
      scope.aliases,
      _Set_fromArray([] as string[]),
    ),
  );
/**
 * A written type goes through `tsOf`, so TypeScript syntax has one printer.
 */
const fieldTs = (te: TypeExpr, scope: DeclScope): string => tsOf(fieldType(te, scope), scope.env);
/**
 * One constructor's runtime shape: its discriminant (ADR 0156), then its fields
 * under the keys that the runtime uses.
 */
const ctorShape = (c: Ctor, scope: DeclScope): string => {
  const keys: string[] = keysOf(c.fields);
  const fields: string[] = c.fields.reduce((acc: string[], f: CtorField) => {
    const i: number = length(acc);
    return _push(
      acc,
      `${_Option_unwrapOr(`_${show(i)}`, _Array_get(i, keys))}: ${fieldTs(f.fieldType, scope)}`,
    );
  }, [] as string[]);
  const tag: string = `${c.tagKey}: ${jsStringLit(c.tagLit)}`;
  return `{ ${_Str_join("; ", _Array_prepend(tag, fields))} }`;
};
const unionTs = (ctors: Ctor[], scope: DeclScope): string => `
${_Str_join(
  "\n",
  map((c: Ctor) => `  | ${ctorShape(c, scope)}`, ctors),
)}`;
const rowLabels: (row: Row) => string[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, rest } = $match;
      return _Array_prepend(label, rowLabels(rest));
    }
    default: {
      return [] as string[];
    }
  }
};
/**
 * The labels that a `...A` spread brings in.
 */
const spreadLabels = (te: TypeExpr, scope: DeclScope): string[] => {
  const $match = fieldType(te, scope);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowLabels(row);
    }
    default: {
      return [] as string[];
    }
  }
};

/**
 * A later field overrides an earlier one (ADR 0154). An intersection does not,
 * so a spread omits the labels written after it, and an own field that a later
 * spread overrides is left out.
 */
const aliasParts = (fields: AliasField[], scope: DeclScope): AliasParts =>
  ((_v) =>
    _v.length === 0
      ? {
          spreads: [] as string[],
          own: [] as string[],
          labels: [] as string[],
          spreadIn: [] as string[],
        }
      : _v.length >= 1
        ? (([f, ...rest]) =>
            ((later: AliasParts) =>
              f.spread
                ? ((labels: string[]) =>
                    ((hidden: string[]) =>
                      ((ts: string) => ({
                        spreads: _Array_prepend(
                          length(hidden) === 0
                            ? ts
                            : `Omit<${ts}, ${_Str_join(
                                " | ",
                                map((l: string) => `"${l}"`, hidden),
                              )}>`,
                          later.spreads,
                        ),
                        own: later.own,
                        labels: concat(labels, later.labels),
                        spreadIn: concat(labels, later.spreadIn),
                      }))(fieldTs(f.fieldType, scope)))(
                      filter((l: string) => _Array_contains(l, later.labels), labels),
                    ))(spreadLabels(f.fieldType, scope))
                : {
                    spreads: later.spreads,
                    own: _Array_contains(f.name, later.spreadIn)
                      ? later.own
                      : _Array_prepend(
                          `${f.name}${f.optional ? "?" : ""}: ${fieldTs(f.fieldType, scope)}`,
                          later.own,
                        ),
                    labels: _Array_prepend(f.name, later.labels),
                    spreadIn: later.spreadIn,
                  })(aliasParts(rest, scope)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const recordTs = (fields: AliasField[], scope: DeclScope): string => {
  const parts: AliasParts = aliasParts(fields, scope);
  return length(parts.own) > 0
    ? _Str_join(" & ", _Array_append(`{ ${_Str_join("; ", parts.own)} }`, parts.spreads))
    : length(parts.spreads) > 0
      ? _Str_join(" & ", parts.spreads)
      : "{}";
};
/**
 * The value of an opaque type's brand. It names each parameter on both sides of an
 * arrow, so two types are the same only when their parameters are.
 */
const brandTs: <A>(params: A[]) => string = <A>(params: A[]) => {
  const args: string = _Str_join(
    ", ",
    _Array_mapIndexed(
      _curry(2, (_p: A, i: number) => letterAt(i)),
      params,
    ),
  );
  return args === "" ? "never" : `(_: [${args}]) => [${args}]`;
};
const typeDeclsTs$ = (
  stmts: Stmt[],
  rename: (a: TypeExpr) => TypeExpr,
  docs: boolean,
  aliases: Map<string, AliasInfo>,
  recs: Map<string, string>,
): string[] =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name, params, ctors, alias, aliasType, doc } = $match;
        const scope: DeclScope = declScope(params, aliases, recs);
        const decl: string = `${docs ? jsDoc(doc) : ""}export type ${name}${scope.head} =`;
        return ((_v) =>
          _v[0]._tag === "Some"
            ? (([{ value: fields }]) =>
                ((own: DeclScope) =>
                  ((renamed: AliasField[]) => [`${decl} ${recordTs(renamed, own)};`])(
                    map((f: AliasField) => ({ ...f, fieldType: rename(f.fieldType) }), fields),
                  ))(
                  length(params) === 0
                    ? declScope(params, aliases, withoutOwnShape(fields, aliases, recs))
                    : scope,
                ))(
                _v as [
                  Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "Some" }>,
                  [Option<AliasField[]>, Option<TypeExpr>][1],
                ],
              )
            : _v[0]._tag === "None" && _v[1]._tag === "Some"
              ? (([, { value: te }]) => [`${decl} ${fieldTs(rename(te), scope)};`])(
                  _v as [
                    Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "None" }>,
                    Extract<[Option<AliasField[]>, Option<TypeExpr>][1], { _tag: "Some" }>,
                  ],
                )
              : _v[0]._tag === "None" && _v[1]._tag === "None"
                ? length(ctors) === 0
                  ? [
                      `declare const ${name}: unique symbol;
${decl} { readonly [${name}]: ${brandTs(params)} };`,
                    ]
                  : ((renamed: Ctor[]) => [`${decl}${unionTs(renamed, scope)};`])(
                      map(
                        (c: Ctor) => ({
                          ...c,
                          fields: map(
                            (f: CtorField) => ({ ...f, fieldType: rename(f.fieldType) }),
                            c.fields,
                          ),
                        }),
                        ctors,
                      ),
                    )
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(_tuple(alias, aliasType));
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
/**
 * One exported declaration for each `type` statement, in order. `rename` maps
 * each written field type before it prints: a `.d.ts` qualifies imported names.
 */
export const typeDeclsTs: _Curry<
  [
    stmts: Stmt[],
    rename: (a: TypeExpr) => TypeExpr,
    docs: boolean,
    aliases: Map<string, AliasInfo>,
    recs: Map<string, string>,
  ],
  string[]
> = _curry(5, typeDeclsTs$);
const noAliases: Map<string, AliasInfo> = new Map<string, AliasInfo>();
const noRecs: Map<string, string> = new Map<string, string>();
/**
 * The declarations of the builtin variants in `names`, for a file that has no
 * runtime import to take them from.
 */
export const builtinDeclsTs: (names: Set<string>) => string[] = (names: Set<string>) =>
  map(
    (bt: { params: string[]; name: string; ctors: Ctor[] }) => {
      const scope: DeclScope = declScope(bt.params, noAliases, noRecs);
      return `export type ${bt.name}${scope.head} =${unionTs(bt.ctors, scope)};`;
    },
    filter(
      (bt: { name: string; params: string[]; ctors: Ctor[] }) => _Set_has(bt.name, names),
      builtinTypeDecls,
    ),
  );
const ctorFactoryTs$ = (
  typeName: string,
  params: string[],
  c: Ctor,
  aliases: Map<string, AliasInfo>,
  recs: Map<string, string>,
): CtorFactoryTs => {
  const scope: DeclScope = declScope(params, aliases, recs);
  return {
    generics: scope.head,
    paramTypes: map((f: CtorField) => fieldTs(f.fieldType, scope), c.fields),
    ret: `${typeName}${scope.head}`,
    retMono:
      length(params) === 0
        ? typeName
        : `${typeName}<${_Str_join(
            ", ",
            map((_p: string) => "never", params),
          )}>`,
  };
};
/**
 * The types of one constructor's factory. `retMono` has `never` for each
 * parameter, so the constant of a nullary constructor keeps its literal tag.
 */
export const ctorFactoryTs: _Curry<
  [
    typeName: string,
    params: string[],
    c: Ctor,
    aliases: Map<string, AliasInfo>,
    recs: Map<string, string>,
  ],
  CtorFactoryTs
> = _curry(5, ctorFactoryTs$);
