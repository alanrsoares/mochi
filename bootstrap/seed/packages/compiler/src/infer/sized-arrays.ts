import type { AliasField, Name, Stmt } from "../ast/ast";
import type { Row, SpanAt, Ty } from "./types";
import type { AliasInfo } from "./schemes";
import type { IErr } from "./infer-err";
import type { ModuleImports } from "./initial-env";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_some,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Set_fromArray,
  _curry,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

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
/**
 * A number, a `bool`, or a closed record of them.
 */
export const isShaderValue: (t: Ty) => boolean = (t: Ty) => {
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
const isShaderRow: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  if (typeof $match === "object" && $match._tag === "RowEmpty") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "RowExtend" && $match.optional === false) {
    const { fieldType: t, rest } = $match;
    return isShaderValue(t) && isShaderRow(rest);
  }
  return false;
};
const isUniform: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "[;]" &&
    $match.args.length === 1
  ) {
    const {
      args: [item],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return isShaderValue(item);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Texture" &&
    $match.args.length === 0
  ) {
    return true;
  }
  return isShaderValue(t);
};
const badField: (row: Row) => Option<string> = (row: Row) => {
  while (true) {
    {
      const $loopMatch = row;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
        const { label: name, fieldType: t, optional, rest } = $loopMatch;
        if (!optional && isUniform(t)) {
          row = rest;
          continue;
        } else {
          return Some(name) as Option<string>;
        }
      }
      return None as Option<string>;
    }
  }
};
const marked: (fields: AliasField[]) => AliasField[] = (fields: AliasField[]) =>
  map((f: AliasField) => {
    const $match = f.fieldType;
    switch ($match._tag) {
      case "TySized": {
        const { elem, span: sp } = $match;
        return { ...f, fieldType: Ast.TyApp("[;]", [elem], sp) };
      }
      default: {
        return f;
      }
    }
  }, fields);
const markedAliases: (aliases: Map<string, AliasInfo>) => Map<string, AliasInfo> = (
  aliases: Map<string, AliasInfo>,
) =>
  reduce(
    _curry(2, (acc: Map<string, AliasInfo>, name: string) => {
      const $match = _Map_get(name, acc);
      switch ($match._tag) {
        case "Some": {
          const { value: info } = $match;
          return _Map_set(name, { ...info, fields: marked(info.fields) }, acc);
        }
        case "None": {
          return acc;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }),
    aliases,
    _Map_keys(aliases),
  );
const recordErrs = (fields: AliasField[], aliases: Map<string, AliasInfo>): IErr[] => {
  const $match = _Array_find(isSized, fields);
  switch ($match._tag) {
    case "None": {
      return [] as IErr[];
    }
    case "Some": {
      const { value: sized } = $match;
      const sp: SpanAt = typeSpan(sized.fieldType);
      const [t, , ,] = typeExprToType(
        Ast.TyFields(marked(fields), sp),
        new Map<string, Ty>(),
        mkSt(0),
        markedAliases(aliases),
        _Set_fromArray([] as string[]),
      );
      const bad: Option<string> = ((_v) =>
        typeof _v === "object" && _v._tag === "TyRecord"
          ? (({ row }) => badField(row))(_v)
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
              "a uniform is a number, a bool, a texture, a closed record of numbers and bools, or an array of them with a size",
            ),
          ];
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
};
const importsKnown = (stmts: Stmt[], imports: ModuleImports): boolean =>
  _Array_every((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SImport": {
        const { names, from } = $match;
        return (
          _Map_has(from, imports.named) || !_Array_some((n: Name) => isUpperStart(n.name), names)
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
    ? _Array_flatMap((s: Stmt) => {
        const $match = s;
        if (
          typeof $match === "object" &&
          $match._tag === "SType" &&
          typeof $match.alias === "object" &&
          $match.alias._tag === "Some"
        ) {
          const {
            alias: { value: fields },
          } = $match as Extract<Stmt, { _tag: "SType" }> & {
            alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
          };
          return recordErrs(fields, aliases);
        }
        return [] as IErr[];
      }, stmts)
    : ([] as IErr[]);
/**
 * An error for each record type that has an array with a size and a field that
 * cannot be a uniform.
 */
export const sizedArrayErrs: _Curry<
  [stmts: Stmt[], imports: ModuleImports, aliases: Map<string, AliasInfo>],
  IErr[]
> = _curry(3, sizedArrayErrs$);
