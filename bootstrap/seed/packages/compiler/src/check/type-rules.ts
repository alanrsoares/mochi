import type { AliasField, Ctor, CtorField, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/cursor";

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Map_get,
  _Option_match,
  _Option_unwrapOr,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Str_codeAt,
  _Str_contains,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_toLower,
  _Str_toUpper,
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
  add,
  eq,
  filter,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls, checkErr, primTypeNames, keysOf } from "../ast/ctors";
import { children, typeChildren } from "../ast/walk";
const isUpperStart: (s: string) => boolean = (s: string) => {
  const $match = _Str_codeAt(0, s);
  switch ($match._tag) {
    case "Some": {
      const { value: c } = $match;
      return c >= 65 && c <= 90;
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const strayTypeVars = (params: string[], te: TypeExpr): { name: string; sp: SpanAt }[] => {
  const $match = te;
  switch ($match._tag) {
    case "TyName": {
      const { name, span: sp } = $match;
      return isUpperStart(name) ||
        _Array_contains(name, primTypeNames) ||
        _Array_contains(name, params)
        ? ([] as { name: string; sp: SpanAt }[])
        : [{ name: name, sp: sp }];
    }
    default: {
      return _Array_flatMap((t: TypeExpr) => strayTypeVars(params, t), typeChildren(te));
    }
  }
};
const fieldVarErrs = (name: string, params: string[], ctor: Ctor): PErr[] =>
  _Array_flatMap((f: CtorField) => {
    const $match = _Array_head(strayTypeVars(params, f.fieldType));
    switch ($match._tag) {
      case "Some": {
        const { value: stray } = $match;
        return [
          checkErr(
            `unknown type parameter '${stray.name}' in constructor '${ctor.name}' — declare it: type ${name} ${_Str_join(" ", _Array_append(stray.name, params))} = ...`,
            stray.sp,
          ),
        ];
      }
      case "None": {
        return [] as PErr[];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, ctor.fields);
const identChar = (c: string, first: boolean): boolean =>
  c === "_" ||
  c === "$" ||
  _Str_toLower(c) !== _Str_toUpper(c) ||
  (!first && _Str_contains(c, "0123456789"));
const identFrom = (s: string, i: number): boolean =>
  i >= _Str_length(s)
    ? true
    : identChar(_Option_unwrapOr("", _Str_get(i, s)), i === 0) && identFrom(s, i + 1);
const dupTags: <C, D>(
  ctors: ({ tagLit: string; name: string; span: { end: number; start: number } & C } & D)[],
  seen: Set<string>,
) => PErr[] = _curry(
  2,
  <C, D>(
    ctors: ({ tagLit: string; name: string; span: { end: number; start: number } & C } & D)[],
    seen: Set<string>,
  ) => {
    const $match = ctors;
    if ($match.length === 0) {
      return [] as PErr[];
    }
    if ($match.length >= 1) {
      const [c, ...rest] = $match;
      return _Set_has(c.tagLit, seen)
        ? [
            checkErr(
              `duplicate discriminant "${c.tagLit}" — constructor '${c.name}' reuses it`,
              c.span,
            ),
            ...dupTags(rest, seen),
          ]
        : dupTags(rest, _Set_add(c.tagLit, seen));
    }
    throw new Error("non-exhaustive match");
  },
);
const ctorTagErrs: <C, D, E, F>(
  name: string,
  nameSpan: { end: number; start: number } & C,
  ctors: ({
    tagKey: string;
    fields: ({ name: Option<string> } & D)[];
    name: string;
    span: { end: number; start: number } & E;
    tagLit: string;
  } & F)[],
) => PErr[] = _curry(
  3,
  <C, D, E, F>(
    name: string,
    nameSpan: { end: number; start: number } & C,
    ctors: ({
      tagKey: string;
      fields: ({ name: Option<string> } & D)[];
      name: string;
      span: { end: number; start: number } & E;
      tagLit: string;
    } & F)[],
  ) => {
    const $match = _Array_get(0, ctors);
    switch ($match._tag) {
      case "None": {
        return [] as PErr[];
      }
      case "Some": {
        const { value: first } = $match;
        return [
          ...(first.tagKey === "_tag" || identFrom(first.tagKey, 0)
            ? ([] as PErr[])
            : [
                checkErr(
                  `\`@tag("${first.tagKey}")\` on '${name}' is not a valid property name`,
                  nameSpan,
                ),
              ]),
          ..._Array_flatMap(
            (
              c: {
                fields: ({ name: Option<string> } & D)[];
                name: string;
                span: { end: number; start: number } & E;
                tagKey: string;
                tagLit: string;
              } & F,
            ) =>
              _Array_contains(first.tagKey, keysOf(c.fields))
                ? [
                    checkErr(
                      `constructor '${c.name}' has a field named '${first.tagKey}', which is also \`${name}\`'s discriminant`,
                      c.span,
                    ),
                  ]
                : ([] as PErr[]),
            ctors,
          ),
          ...dupTags(ctors, _Set_fromArray([] as string[])),
        ];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const paramAt = (params: string[], f: CtorField, i: number): number => {
  const $match = params;
  if ($match.length === 0) {
    return -1;
  }
  if ($match.length >= 1) {
    const [p, ...rest] = $match;
    const $match$ = f.fieldType;
    if ($match$._tag === "TyName") {
      const { name: n } = $match$;
      if (n === p && !_Array_contains(n, primTypeNames)) {
        return i;
      }
    }
    return paramAt(rest, f, i + 1);
  }
  throw new Error("non-exhaustive match");
};
const sameCtor = (params: string[], builtinParams: string[], b: Ctor, c: Ctor): boolean =>
  c.name === b.name &&
  c.tagKey === b.tagKey &&
  c.tagLit === b.tagLit &&
  ((_v) =>
    _v[0].length === 0 && _v[1].length === 0
      ? true
      : _v[0].length === 1 && _v[1].length === 1
        ? (([[bf], [f]]) =>
            paramAt(params, f, 0) === paramAt(builtinParams, bf, 0) &&
            (f.name._tag === "None" || eq(f.name, bf.name)))(_v)
        : false)(_tuple(b.fields, c.fields));
const builtinShapeErrs: <C>(
  name: string,
  nameSpan: { end: number; start: number } & C,
  params: string[],
  ctors: Ctor[],
) => PErr[] = _curry(
  4,
  <C>(
    name: string,
    nameSpan: { end: number; start: number } & C,
    params: string[],
    ctors: Ctor[],
  ) => {
    const $match = _Array_find(
      (bt: { name: string; params: string[]; ctors: Ctor[] }) => bt.name === name,
      builtinTypeDecls,
    );
    switch ($match._tag) {
      case "None": {
        return [] as PErr[];
      }
      case "Some": {
        const { value: bt } = $match;
        const same: Ctor[] = filter(
          (b: Ctor) =>
            _Array_find((c: Ctor) => sameCtor(params, bt.params, b, c), ctors)._tag !== "None",
          bt.ctors,
        );
        const sizes: [number, number, number] = _tuple(length(params), length(ctors), length(same));
        const n: number = length(bt.ctors);
        return eq(sizes, _tuple(length(bt.params), n, n))
          ? ([] as PErr[])
          : [
              checkErr(
                `type '${name}' does not match the builtin '${name}', which the prelude uses — declare it as '${name === "Option" ? "Option<a> = Some(a) | None" : "Result<a, e> = Ok(a) | Err(e)"}', or give the type another name`,
                nameSpan,
              ),
            ];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const qualRefs: (
  te: TypeExpr,
) => { alias: string; name: string; nameSpan: SpanAt; qualSpan: SpanAt }[] = (te: TypeExpr) => [
  ...((_v) =>
    _v._tag === "TyQual"
      ? (({ alias, name, nameSpan, span: sp }) => [
          { alias: alias, name: name, nameSpan: nameSpan, qualSpan: sp },
        ])(_v)
      : ([] as { alias: string; name: string; nameSpan: SpanAt; qualSpan: SpanAt }[]))(te),
  ..._Array_flatMap(qualRefs, typeChildren(te)),
];
const letAnnots: (e: Expr) => TypeExpr[] = (e: Expr) => [
  ...((_v) =>
    _v._tag === "ELetIn" && _v.annot._tag === "Some"
      ? (({ annot: { value: te } }) => [te])(
          _v as Extract<Expr, { _tag: "ELetIn" }> & {
            annot: Extract<Extract<Expr, { _tag: "ELetIn" }>["annot"], { _tag: "Some" }>;
          },
        )
      : ([] as TypeExpr[]))(e),
  ..._Array_flatMap(letAnnots, children(e)),
];
const sizeAllowed: (f: AliasField) => TypeExpr = (f: AliasField) => {
  const $match = f.fieldType;
  if ($match._tag === "TySized") {
    const { elem } = $match;
    if (!f.spread) {
      return elem;
    }
  }
  {
    const te = $match;
    return te;
  }
};
export const writtenTypeExprs: (stmts: Stmt[]) => TypeExpr[] = (stmts: Stmt[]) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SExtern": {
        const { typeExpr: te } = $match;
        return [te];
      }
      case "SLet": {
        const { annot, value } = $match;
        return [
          ..._Option_match(
            annot,
            () => [] as TypeExpr[],
            (te) => [te],
          ),
          ...letAnnots(value),
        ];
      }
      case "SExpr": {
        const { value } = $match;
        return letAnnots(value);
      }
      case "SType": {
        const { ctors, alias, aliasType } = $match;
        return [
          ..._Array_flatMap((c: Ctor) => map((f: CtorField) => f.fieldType, c.fields), ctors),
          ..._Option_match(
            alias,
            () => [] as TypeExpr[],
            (fields) => map(sizeAllowed, fields),
          ),
          ..._Option_match(
            aliasType,
            () => [] as TypeExpr[],
            (te) => [te],
          ),
        ];
      }
      default: {
        return [] as TypeExpr[];
      }
    }
  }, stmts);
const qualifiedNameErrs: <A>(
  stmts: Stmt[],
  quals: Map<string, { types: Set<string> } & A>,
) => PErr[] = _curry(2, <A>(stmts: Stmt[], quals: Map<string, { types: Set<string> } & A>) => {
  const nsAliases: Set<string> = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImportNs": {
          const { alias } = $match;
          return [alias.name];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
  return _Array_flatMap(
    (q: { alias: string; name: string; nameSpan: SpanAt; qualSpan: SpanAt }) => {
      if (_Set_has(q.alias, nsAliases)) {
        const $match = _Map_get(q.alias, quals);
        switch ($match._tag) {
          case "None": {
            return [] as PErr[];
          }
          case "Some": {
            const { value: dep } = $match;
            return _Set_has(q.name, dep.types)
              ? ([] as PErr[])
              : [
                  checkErr(
                    `module alias '${q.alias}' has no exported type '${q.name}' — export it from the imported module ('export type ${q.name} = …')`,
                    q.nameSpan,
                  ),
                ];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      } else {
        return [
          checkErr(
            `unknown module alias '${q.alias}' in type '${q.alias}.${q.name}' — a qualified type name needs a matching 'import * as ${q.alias} from "…"'`,
            q.qualSpan,
          ),
        ];
      }
    },
    _Array_flatMap(qualRefs, writtenTypeExprs(stmts)),
  );
});
/**
 * Every invalid type declaration and unresolved qualified type name.
 */
export const typeErrs: <A>(
  stmts: Stmt[],
  quals: Map<string, { types: Set<string> } & A>,
) => PErr[] = _curry(2, <A>(stmts: Stmt[], quals: Map<string, { types: Set<string> } & A>) => [
  ..._Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name, params, ctors } = $match;
        return _Array_flatMap((c: Ctor) => fieldVarErrs(name, params, c), ctors);
      }
      default: {
        return [] as PErr[];
      }
    }
  }, stmts),
  ..._Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name, nameSpan, ctors } = $match;
        return ctorTagErrs(name, nameSpan, ctors);
      }
      default: {
        return [] as PErr[];
      }
    }
  }, stmts),
  ..._Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name, nameSpan, params, ctors } = $match;
        return builtinShapeErrs(name, nameSpan, params, ctors);
      }
      default: {
        return [] as PErr[];
      }
    }
  }, stmts),
  ...qualifiedNameErrs(stmts, quals),
]);
