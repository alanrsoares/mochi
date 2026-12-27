import type { AliasField, Ctor, CtorField, Stmt, TypeExpr } from "../ast/ast";
import type { Row, Ty } from "../infer/types";
import type { Doc } from "../doc/doc";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  _Array_prepend,
  _Array_reverse,
  _Option_match,
  _Str_join,
  _curry,
  concat,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import { TUPLE, UNIT } from "../infer/types";
import * as Layout from "../doc/doc";
import { cat, flat, group, indent, join, line, render, softline, txt } from "../doc/doc";
const HOVER_WIDTH: number = 72;
const comma: Doc = cat([txt(","), line]);
const delimited = (open: string, close: string, parts: Doc[]): Doc =>
  length(parts) === 0
    ? txt(concat(open, close))
    : group(cat([txt(open), indent(cat([softline, join(comma, parts)])), softline, txt(close)]));
const recordDoc: (fields: Doc[]) => Doc = (fields: Doc[]) =>
  length(fields) === 0
    ? txt("{}")
    : group(cat([txt("{"), indent(cat([line, join(comma, fields)])), line, txt("}")]));
const appliedDoc = (name: string, args: Doc[]): Doc =>
  length(args) === 0 ? txt(name) : delimited(concat(name, "<"), ">", args);
const arrowDoc = (from: Doc, parenFrom: boolean, to: Doc): Doc =>
  group(cat([parenFrom ? delimited("(", ")", [from]) : from, txt(" ->"), indent(cat([line, to]))]));
const orBar: Doc = cat([line, txt("| ")]);
const unionDoc: (members: Doc[]) => Doc = (members: Doc[]) => {
  const $match = members;
  if ($match.length === 0) {
    return txt("never");
  }
  if ($match.length === 1) {
    const [only] = $match;
    return only;
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return group(cat([first, indent(cat([orBar, join(orBar, rest)]))]));
  }
  throw new Error("non-exhaustive match");
};
const fieldHead = (name: string, optional: boolean): string => `${name}${optional ? "?" : ""}: `;
const rowFields: (row: Row) => Doc[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return _Array_prepend(
        cat([txt(fieldHead(label, optional)), typeDoc(fieldType)]),
        rowFields(rest),
      );
    }
    case "RowVar": {
      const { id } = $match;
      return [txt(`| 'r${show(id)}`)];
    }
    case "RowEmpty": {
      return [] as Doc[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const typeDoc: (t: Ty) => Doc = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return txt(`'t${show(id)}`);
    }
    case "TySingleton": {
      const { base, value } = $match;
      return txt(base === "string" ? show(value) : value);
    }
    case "TyCon": {
      const { name, args } = $match;
      const $match$ = args;
      if ($match$.length === 1) {
        const [elem] = $match$;
        if (name === "Array") {
          return cat([txt("["), typeDoc(elem), txt("]")]);
        }
      }
      if ($match$.length === 0) {
        if (name === UNIT) {
          return txt("()");
        }
      }
      return name === TUPLE
        ? delimited("(", ")", map(typeDoc, args))
        : appliedDoc(name, map(typeDoc, args));
    }
    case "TyFn": {
      const { from, to } = $match;
      const parens: boolean = ((_v) =>
        typeof _v === "object" && _v._tag === "TyFn" ? true : false)(from);
      return arrowDoc(typeDoc(from), parens, typeDoc(to));
    }
    case "TyRecord": {
      const { row } = $match;
      return recordDoc(rowFields(row));
    }
    case "TyOneOf": {
      const { members } = $match;
      return unionDoc(map(typeDoc, members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const typeExprDoc: (t: TypeExpr) => Doc = (t: TypeExpr) => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { name } = $match;
      return txt(name === "unit" ? "()" : name);
    }
    case "TyApp": {
      const { ctor, args } = $match;
      return appliedDoc(ctor, map(typeExprDoc, args));
    }
    case "TyTuple": {
      const { elems } = $match;
      return delimited("(", ")", map(typeExprDoc, elems));
    }
    case "TyList": {
      const { elem } = $match;
      return cat([txt("["), typeExprDoc(elem), txt("]")]);
    }
    case "TySized": {
      const { elem, size } = $match;
      return cat([txt("["), typeExprDoc(elem), txt(`; ${show(size)}]`)]);
    }
    case "TyQual": {
      const { alias, name, args } = $match;
      return appliedDoc(`${alias}.${name}`, map(typeExprDoc, args));
    }
    case "TyLit": {
      const { value } = $match;
      return txt(show(value));
    }
    case "TyFields": {
      const { fields } = $match;
      return recordDoc(map(aliasFieldDoc, fields));
    }
    case "TyUnion": {
      const { members } = $match;
      return unionDoc(map(typeExprDoc, members));
    }
    case "TyArrow": {
      const { from, to } = $match;
      const parens: boolean = ((_v) =>
        typeof _v === "object" && _v._tag === "TyArrow" ? true : false)(from);
      return arrowDoc(typeExprDoc(from), parens, typeExprDoc(to));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const ctorDoc: (c: Ctor) => Doc = (c: Ctor) =>
  length(c.fields) === 0
    ? txt(c.name)
    : delimited(
        concat(c.name, "("),
        ")",
        map((f: CtorField) => {
          const $match = f.name;
          switch ($match._tag) {
            case "None": {
              return typeExprDoc(f.fieldType);
            }
            case "Some": {
              const { value: n } = $match;
              return cat([txt(concat(n, ": ")), typeExprDoc(f.fieldType)]);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, c.fields),
      );
const aliasFieldDoc: (f: AliasField) => Doc = (f: AliasField) =>
  cat([txt(f.spread ? "..." : fieldHead(f.name, f.optional)), typeExprDoc(f.fieldType)]);
/**
 * A type on one line, whatever its width (import schemes).
 */
export const showHoverType: (t: Ty) => string = (t: Ty) => flat(typeDoc(t));
const renderHoverType$ = (t: Ty, prefix: string): string =>
  render(cat([txt(prefix), typeDoc(t)]), HOVER_WIDTH);
/**
 * A type as a hover signature, after `prefix`.
 */
export const renderHoverType: _Curry<[t: Ty, prefix: string], string> = _curry(2, renderHoverType$);
const renderHoverTypeExpr$ = (t: TypeExpr, prefix: string): string =>
  render(cat([txt(prefix), typeExprDoc(t)]), HOVER_WIDTH);
/**
 * Parsed type syntax in the same layout, after `prefix`.
 */
export const renderHoverTypeExpr: _Curry<[t: TypeExpr, prefix: string], string> = _curry(
  2,
  renderHoverTypeExpr$,
);
/**
 * A type declaration, laid out by structure when it is long. Empty for any
 * other statement.
 */
export const renderHoverTypeDecl: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, params, ctors, alias, aliasType } = $match;
      const ps: string = length(params) === 0 ? "" : `<${_Str_join(", ", params)}>`;
      const body: Doc = _Option_match(
        alias,
        () => {
          const $match$ = aliasType;
          switch ($match$._tag) {
            case "Some": {
              const { value: t } = $match$;
              return typeExprDoc(t);
            }
            case "None": {
              return length(ctors) === 0 ? txt("never") : join(orBar, map(ctorDoc, ctors));
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        (fields) => recordDoc(map(aliasFieldDoc, fields)),
      );
      return render(
        group(cat([txt(`type ${name}${ps} =`), indent(cat([line, body]))])),
        HOVER_WIDTH,
      );
    }
    default: {
      return "";
    }
  }
};
const renderHoverCtorScheme$ = (owner: string, params: string[], c: Ctor): string => {
  const result: Doc = appliedDoc(
    owner,
    map((p: string) => txt(p), params),
  );
  const t: Doc = reduce(
    _curry(2, (to: Doc, f: CtorField) => arrowDoc(typeExprDoc(f.fieldType), false, to)),
    result,
    _Array_reverse(c.fields),
  );
  return render(cat([txt(`constructor ${c.name}: `), t]), HOVER_WIDTH);
};
/**
 * A ctor's curried function type, from the fields it was declared with.
 */
export const renderHoverCtorScheme: _Curry<[owner: string, params: string[], c: Ctor], string> =
  _curry(3, renderHoverCtorScheme$);
