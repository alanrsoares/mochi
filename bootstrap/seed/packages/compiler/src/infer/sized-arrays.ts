import type { AliasField, Name, Stmt } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "./types";
import type { AliasInfo } from "./schemes";
import type { IErr } from "./infer-err";
import type { ModuleImports } from "./initial-env";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Map_get,
  _Map_has,
  _Option_exists,
  _Set_fromArray,
  _Set_has,
  _curry,
  _keyOf,
  _setAdd,
  filter,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { showTypeExpr } from "../ast/show-type-expr";
import { typeSpan } from "../ast/spans";
import { typeErrHelp } from "./infer-err";
import * as Start from "./initial-env";
import { isUpperStart, typeExprToType } from "./schemes";
import * as Schemes from "./schemes";
import { mkSt, RowEmpty, RowExtend, TyCon, TyRecord } from "./types";
const isSized: (f: AliasField) => boolean = (f: AliasField) => {
  const $match = f.fieldType;
  switch ($match._tag) {
    case "TySized": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isShaderValue: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return name === "number" || name === "bool";
    }
    case "TyRecord": {
      const { row } = $match;
      return isShaderRow(row);
    }
    default: {
      return false;
    }
  }
};
const isShaderRow: (row: Row) => boolean = (row: Row) =>
  ((_v) =>
    _v._tag === "RowEmpty"
      ? true
      : _v._tag === "RowExtend" && _v.optional === false
        ? (({ fieldType: t, rest }) => isShaderValue(t) && isShaderRow(rest))(_v)
        : false)(row);
const isUniform: <A>(name: A, t: Ty, unsized: A[]) => boolean = _curry(
  3,
  <A>(name: A, t: Ty, unsized: A[]) =>
    ((_v) =>
      _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1
        ? (({ args: [item] }) => isShaderValue(item) && !_Array_contains(name, unsized))(
            _v as Extract<Ty, { _tag: "TyCon" }>,
          )
        : isShaderValue(t))(t),
);
const badField = (row: Row, unsized: string[]): Option<string> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label: name, fieldType: t, optional, rest } = $loopMatch;
        if (!optional && isUniform(name, t, unsized)) {
          const $recur0 = rest;
          const $recur1 = unsized;
          row = $recur0;
          unsized = $recur1;
          continue;
        } else {
          return Some(name) as Option<string>;
        }
      }
      return None as Option<string>;
    }
  }
};
const recordErrs = (fields: AliasField[], aliases: Map<string, AliasInfo>): IErr[] => {
  const $match = _Array_find(isSized, fields);
  switch ($match._tag) {
    case "None": {
      return [] as IErr[];
    }
    case "Some": {
      const { value: sized } = $match;
      const sp: SpanAt = typeSpan(sized.fieldType);
      return (([t, , ,]: [Ty, Map<string, Ty>, St]) => {
        const unsized: string[] = map(
          (f: AliasField) => f.name,
          filter((f: AliasField) => !f.spread && !isSized(f), fields),
        );
        const bad: Option<string> = ((_v) =>
          _v._tag === "TyRecord"
            ? (({ row }) => badField(row, unsized))(_v)
            : (None as Option<string>))(t);
        const $match$ = bad;
        switch ($match$._tag) {
          case "None": {
            return [] as IErr[];
          }
          case "Some": {
            const { value: name } = $match$;
            return [
              typeErrHelp(
                `'${showTypeExpr(sized.fieldType)}' needs a record that can be the uniforms of a shader, and the field '${name}' cannot be a uniform`,
                sp,
                "a uniform is a number, a bool, a closed record of them, or an array of them with a size",
              ),
            ];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      })(
        typeExprToType(
          Ast.TyFields(fields, sp),
          new Map<string, Ty>(),
          mkSt(0),
          aliases,
          _Set_fromArray([] as string[]),
        ),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const importsKnown = (stmts: Stmt[], imports: ModuleImports): boolean =>
  _Array_every((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SImport": {
        const { names, from } = $match;
        return _Array_every(
          (n: Name) =>
            !isUpperStart(n.name) ||
            _Map_has(n.name, imports.reg.ctors) ||
            _Option_exists(
              (dep: { types: Set<string>; aliases: Map<string, AliasInfo> }) =>
                _Set_has(n.name, dep.types),
              _Map_get(from, imports.named),
            ),
          names,
        );
      }
      case "SImportNs": {
        const { alias } = $match;
        return _Map_has(alias.name, imports.quals);
      }
      default: {
        return true;
      }
    }
  }, stmts);
const sizedArrayErrs$ = (
  stmts: Stmt[],
  imports: ModuleImports,
  aliases: Map<string, AliasInfo>,
): IErr[] =>
  importsKnown(stmts, imports)
    ? _Array_flatMap(
        (s: Stmt) =>
          ((_v) =>
            _v._tag === "SType" && _v.alias._tag === "Some"
              ? (({ alias: { value: fields } }) => recordErrs(fields, aliases))(
                  _v as Extract<Stmt, { _tag: "SType" }> & {
                    alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
                  },
                )
              : ([] as IErr[]))(s),
        stmts,
      )
    : ([] as IErr[]);
/**
 * An error for each record type that has an array with a size and a field that
 * cannot be a uniform.
 */
export const sizedArrayErrs: _Curry<
  [stmts: Stmt[], imports: ModuleImports, aliases: Map<string, AliasInfo>],
  IErr[]
> = _curry(3, sizedArrayErrs$);
