import type { LocTok } from "../lexer/lexer";
import type { AliasField, Span, Stmt } from "../ast/ast";
import type { Row, St, Ty } from "../infer/types";
import type { AliasInfo } from "../infer/schemes";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_get,
  _Array_sort,
  _Map_delete,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Set_union,
  _Str_split,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pDel,
  _pDrop,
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
  _pSame,
  _setAdd,
  _tuple,
  compare,
  filter,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { rowShapeKey } from "../dts/ts-types";
import * as Schemes from "../infer/schemes";
import { rowHasLabel, spreadRowInto, typeExprToType } from "../infer/schemes";
import { mkSt, RowEmpty, RowExtend } from "../infer/types";
/**
 * The row that a use of the alias has after inference. Later fields win.
 */
const aliasRowOf = (fields: AliasField[], aliases: Map<string, AliasInfo>): Row =>
  ((_v) =>
    _v.length === 0
      ? (RowEmpty as Row)
      : _v.length >= 1
        ? (([f, ...later]) =>
            (([t, _vars, _st]: [Ty, Map<string, Ty>, St]) => {
              const rest: Row = aliasRowOf(later, aliases);
              return f.spread
                ? spreadRowInto(t, rest)
                : rowHasLabel(f.name, rest)
                  ? rest
                  : RowExtend(f.name, t, f.optional, rest);
            })(
              typeExprToType(
                f.fieldType,
                new Map<string, Ty>(),
                mkSt(0),
                aliases,
                _Set_fromArray([] as string[]),
              ),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const shapeOf = (fields: AliasField[], aliases: Map<string, AliasInfo>): Option<string> =>
  rowShapeKey(aliasRowOf(fields, aliases), new Map<number, string>());
/**
 * The last segment of a name. `import * as Ast` puts only `Ast.Span` in scope,
 * but a type crosses to another module under its bare name.
 */
const bareName: (name: string) => string = (name: string) => {
  const parts: string[] = _Str_split(".", name);
  return _Option_unwrapOr(name, _Array_get(length(parts) - 1, parts));
};
/**
 * `(shape, bare name)` of each nullary record alias in scope, by sorted key. An
 * alias with parameters matches a row only up to substitution, which
 * `schemeRender` does (ADR 0106).
 */
const namedShapes: (aliases: Map<string, AliasInfo>) => [string, string][] = (
  aliases: Map<string, AliasInfo>,
) =>
  _Array_flatMap(
    (key: string) =>
      ((_v) =>
        _v._tag === "Some" &&
        _v.value.params.length === 0 &&
        _v.value.expr._tag === "None" &&
        (({ value: { fields } }) => length(fields) > 0)(
          _v as Extract<Option<AliasInfo>, { _tag: "Some" }> & {
            value: Extract<Option<AliasInfo>, { _tag: "Some" }>["value"] & {
              expr: Extract<
                Extract<Option<AliasInfo>, { _tag: "Some" }>["value"]["expr"],
                { _tag: "None" }
              >;
            };
          },
        )
          ? (({ value: { fields } }) =>
              _Option_match(
                shapeOf(fields, aliases),
                () => [] as [string, string][],
                (shape) => [_tuple(shape, bareName(key))],
              ))(
              _v as Extract<Option<AliasInfo>, { _tag: "Some" }> & {
                value: Extract<Option<AliasInfo>, { _tag: "Some" }>["value"] & {
                  expr: Extract<
                    Extract<Option<AliasInfo>, { _tag: "Some" }>["value"]["expr"],
                    { _tag: "None" }
                  >;
                };
              },
            )
          : ([] as [string, string][]))(_Map_get(key, aliases)),
    _Array_sort(_Map_keys(aliases)),
  );
/**
 * Bare names that an alias with parameters also has. `LocTok` and `LocTok<t>`
 * share one, and an import of that name can bring the wrong one.
 */
const parameterizedNames: (aliases: Map<string, AliasInfo>) => Set<string> = (
  aliases: Map<string, AliasInfo>,
) =>
  _Set_fromArray(
    map(
      bareName,
      filter((key: string) => {
        const $match = _Map_get(key, aliases);
        switch ($match._tag) {
          case "Some": {
            const { value: info } = $match;
            return length(info.params) > 0;
          }
          case "None": {
            return false;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, _Map_keys(aliases)),
    ),
  );
/**
 * Nullary record aliases that this module declares. A declared name with
 * parameters is not one: it would print bare, which is a TS2314.
 */
const localRecordNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SType" && _v.params.length === 0 && _v.alias._tag === "Some"
            ? (({ name, alias: { value: fields } }) =>
                length(fields) > 0 ? [name] : ([] as string[]))(
                _v as Extract<Stmt, { _tag: "SType" }> & {
                  alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
                },
              )
            : ([] as string[]))(s),
      stmts,
    ),
  );
const aliasNames$ = (stmts: Stmt[], aliases: Map<string, AliasInfo>): Map<string, string> => {
  const shapes: [string, string][] = namedShapes(aliases);
  const ambiguous: Set<string> = parameterizedNames(aliases);
  const local: Set<string> = localRecordNames(stmts);
  const safe: Map<string, string> = _Map_fromEntries(
    filter(([_shape, name]: [string, string]) => !_Set_has(name, ambiguous), shapes),
  );
  return _Map_fromEntries(
    map(
      ([shape, name]: [string, string]) =>
        _tuple(
          shape,
          _Set_has(name, ambiguous) && !_Set_has(name, local) ? _Map_getOr("", shape, safe) : name,
        ),
      shapes,
    ),
  );
};
/**
 * The index for a module that can import the names it prints. An alias of a
 * dependency counts too: the `import type` lines come from the emitted text.
 * Where the name also belongs to an alias with parameters, another alias of the
 * same shape prints, or else the row prints.
 */
export const aliasNames: _Curry<
  [stmts: Stmt[], aliases: Map<string, AliasInfo>],
  Map<string, string>
> = _curry(2, aliasNames$);
const localAliasNames$ = (
  stmts: Stmt[],
  aliases: Map<string, AliasInfo>,
  named: string[],
): Map<string, string> => {
  const local: Set<string> = _Set_union(localRecordNames(stmts), _Set_fromArray(named));
  const names: Map<string, string> = aliasNames$(stmts, aliases);
  return _Map_fromEntries(
    map((shape: string) => {
      const name: string = _Map_getOr("", shape, names);
      return _tuple(shape, _Set_has(name, local) ? name : "");
    }, _Map_keys(names)),
  );
};
/**
 * The index for a file that cannot import a record name (`.d.ts`): only the
 * file's own aliases print by name, and those it imports by name (`named`).
 */
export const localAliasNames: _Curry<
  [stmts: Stmt[], aliases: Map<string, AliasInfo>, named: string[]],
  Map<string, string>
> = _curry(3, localAliasNames$);
/**
 * The index for the declaration of an alias itself, or it would print as
 * `export type Span = Span;`.
 */
export const withoutOwnShape: <A>(
  fields: AliasField[],
  aliases: Map<string, AliasInfo>,
  recs: Map<string, A>,
) => Map<string, A> = _curry(
  3,
  <A>(fields: AliasField[], aliases: Map<string, AliasInfo>, recs: Map<string, A>) => {
    const $match = shapeOf(fields, aliases);
    switch ($match._tag) {
      case "Some": {
        const { value: shape } = $match;
        return _Map_delete(shape, recs);
      }
      case "None": {
        return recs;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
