import type { Name, Stmt } from "../ast/ast";
import type { Row, Ty } from "../infer/types";
import type { DocSym } from "./outline";
import type { AttrTrigger } from "./trigger";

/**
 * `kind` is "value", "member", "field", "method", "literal", "type" or "ctor".
 */
export type CompletionItem = { label: string; kind: string; detail?: string };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_prepend,
  _Map_get,
  _Map_keys,
  _Option_flatMap,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _curry,
  _keyOf,
  _tuple,
  filter,
  identity,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { attrKindType } from "../extensions/plugins/jsx";
import { intrinsicElements } from "../extensions/plugins/jsx-schema.gen";
import * as Types from "../infer/types";
import { builtins, namespaces } from "../prelude/prelude.gen";
import { outlineOf } from "./outline";
import * as Trigger from "./trigger";

const item$ = (kind: string, detail: string, label: string): CompletionItem => ({
  label: label,
  kind: kind,
  detail: detail,
});
const item: _Curry<[kind: string, detail: string, label: string], CompletionItem> = _curry(
  3,
  item$,
);
const bareItem = (kind: string, label: string): CompletionItem => ({ label: label, kind: kind });
const itemsOf = (kind: string, detail: string, labels: string[]): CompletionItem[] =>
  map(item(kind, detail), labels);
const memberItems$ = (receiver: string, labels: string[]): CompletionItem[] =>
  map((label: string) => item$("member", `${receiver}.${label}`, label), labels);
/**
 * The members `labels` of the namespace that `receiver` names.
 */
export const memberItems: _Curry<[receiver: string, labels: string[]], CompletionItem[]> = _curry(
  2,
  memberItems$,
);
/**
 * The members of a prelude namespace; `None` when `receiver` is not one.
 */
export const preludeMemberItems: (receiver: string) => Option<CompletionItem[]> = (
  receiver: string,
) =>
  _Option_map(
    (members: Map<string, Ty>) => memberItems$(receiver, _Map_keys(members)),
    _Map_get(receiver, namespaces),
  );
const rowFields: (row: Row) => [string, Ty][] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, rest } = $match;
      return _Array_prepend(_tuple(label, fieldType), rowFields(rest));
    }
    default: {
      return [] as [string, Ty][];
    }
  }
};
const fieldItem: (_0: [string, Ty]) => CompletionItem = ([label, ty]: [string, Ty]) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      return item$("method", "method", label);
    }
    default: {
      return bareItem("field", label);
    }
  }
};
/**
 * The fields of a record type; none for any other type.
 */
export const fieldItems: (ty: Ty) => CompletionItem[] = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return map(fieldItem, rowFields(row));
    }
    default: {
      return [] as CompletionItem[];
    }
  }
};
const stringLits: (ty: Ty) => string[] = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TySingleton" && _v.base === "string"
      ? (({ value }) => [value])(_v)
      : _v._tag === "TyOneOf"
        ? (({ members }) => _Array_flatMap(stringLits, members))(_v)
        : ([] as string[]))(ty);
/**
 * The attributes of an intrinsic tag, or the values that one accepts
 * (ADR 0097); `None` when the tag is not in the HTML schema.
 */
export const intrinsicItems: (trigger: AttrTrigger) => Option<CompletionItem[]> = (
  trigger: AttrTrigger,
) => {
  const $match = trigger;
  switch ($match._tag) {
    case "AttrName": {
      const { tag } = $match;
      return _Option_map(
        (attrs: Map<string, string>) => itemsOf("field", "prop", _Map_keys(attrs)),
        _Map_get(tag, intrinsicElements),
      );
    }
    case "AttrValue": {
      const { tag, attr } = $match;
      return _Option_map(
        (attrs: Map<string, string>) =>
          itemsOf(
            "literal",
            attr,
            _Option_mapOr(
              [] as string[],
              stringLits,
              _Option_flatMap(attrKindType, _Map_get(attr, attrs)),
            ),
          ),
        _Map_get(tag, intrinsicElements),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const componentItems$ = (trigger: AttrTrigger, ty: Ty): Option<CompletionItem[]> =>
  ((_v) =>
    _v._tag === "TyFn" && _v.from._tag === "TyRecord"
      ? (({ from: { row } }) =>
          ((fields: [string, Ty][]) => {
            const $match = trigger;
            switch ($match._tag) {
              case "AttrName": {
                return Some(
                  itemsOf(
                    "field",
                    "prop",
                    map(([label, ,]: [string, Ty]) => label, fields),
                  ),
                ) as Option<CompletionItem[]>;
              }
              case "AttrValue": {
                const { attr } = $match;
                return Some(
                  itemsOf(
                    "literal",
                    attr,
                    _Option_mapOr(
                      [] as string[],
                      ([, propType]: [string, Ty]) => stringLits(propType),
                      _Array_find(([label, ,]: [string, Ty]) => label === attr, fields),
                    ),
                  ),
                ) as Option<CompletionItem[]>;
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(rowFields(row)))(
          _v as Extract<Ty, { _tag: "TyFn" }> & {
            from: Extract<Extract<Ty, { _tag: "TyFn" }>["from"], { _tag: "TyRecord" }>;
          },
        )
      : (None as Option<CompletionItem[]>))(ty);
/**
 * The props of a component of type `ty`, or the string literals that one
 * accepts; `None` when `ty` is not a function of a record.
 */
export const componentItems: _Curry<
  [trigger: AttrTrigger, ty: Ty],
  Option<CompletionItem[]>
> = _curry(2, componentItems$);
const importItems: (s: Stmt) => CompletionItem[] = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SImportNs": {
      const { alias } = $match;
      return itemsOf("value", "import *", [alias.name]);
    }
    case "SImport": {
      const { names } = $match;
      return itemsOf(
        "value",
        "import",
        map((n: Name) => n.name, names),
      );
    }
    default: {
      return [] as CompletionItem[];
    }
  }
};
const declItems: (stmts: Stmt[]) => CompletionItem[] = (stmts: Stmt[]) =>
  map(
    (s: DocSym) => item$(s.kind, _Option_unwrapOr(s.kind, s.detail), s.name),
    filter((s: DocSym) => s.kind === "type" || s.kind === "ctor", outlineOf(stmts)),
  );
const valueItems$ = (stmts: Stmt[], locals: string[]): CompletionItem[] =>
  _Array_flatMap(identity, [
    itemsOf("value", "prelude", _Map_keys(builtins)),
    itemsOf("value", "namespace", _Map_keys(namespaces)),
    declItems(stmts),
    _Array_flatMap(importItems, stmts),
    itemsOf("value", "local", locals),
  ]);
/**
 * Every value and type name in reach: the prelude, the file's types and
 * imports, then `locals`. The first item of a label is the one to keep, so an
 * imported name is an import and not a local.
 */
export const valueItems: _Curry<[stmts: Stmt[], locals: string[]], CompletionItem[]> = _curry(
  2,
  valueItems$,
);
