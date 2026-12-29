import type { AliasField, Ctor, CtorField, Expr, LamParam, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/cursor";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  _Array_append,
  _Array_contains,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Map_get,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Str_contains,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_toLower,
  _Str_toUpper,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls, checkErr, primTypeNames, keysOf } from "../ast/ctors";
import { annotOf, children, stmtExprs, strayTypeVars, typeChildren } from "../ast/walk";
import { closestType, upperStart } from "../errors/suggest";
const isLetter: <A>(stray: { name: string } & A) => boolean = <A>(stray: { name: string } & A) =>
  _Str_length(stray.name) === 1;
const fieldVarErrs = (name: string, params: string[], ctor: Ctor): PErr[] =>
  _Array_flatMap((f: CtorField) => {
    const $match = _Array_find(isLetter, strayTypeVars(params, f.fieldType));
    switch ($match._tag) {
      case "Some": {
        const { value: stray } = $match;
        return [
          checkErr(
            `unknown type parameter '${stray.name}' in constructor '${ctor.name}' — declare it: type ${name}<${_Str_join(", ", _Array_append(stray.name, params))}> = ...`,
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
const paramAnnots: (e: Expr) => TypeExpr[] = (e: Expr) => [
  ..._Array_flatMap(
    (p: LamParam) => _Option_mapOr([] as TypeExpr[], (te: TypeExpr) => [te], annotOf(p)),
    ((_v) =>
      _v._tag === "ELambda"
        ? (({ params }) => params)(_v)
        : _v._tag === "ELetBind"
          ? (({ param }) => [param])(_v)
          : ([] as LamParam[]))(e),
  ),
  ..._Array_flatMap(paramAnnots, children(e)),
];
const unknownTypes$ = (params: string[], declared: string[], te: TypeExpr): PErr[] =>
  map(
    (stray: { name: string; sp: SpanAt }) =>
      checkErr(
        _Option_match(
          closestType(stray.name, [...primTypeNames, ...params], declared),
          () =>
            `unknown type '${stray.name}': a type variable has one letter, or the declaration names it`,
          (hint) => `unknown type '${stray.name}': did you mean '${hint}'?`,
        ),
        stray.sp,
      ),
    filter(
      (stray: { name: string; sp: SpanAt }) =>
        !isLetter(stray) && !_Array_contains(stray.name, declared),
      strayTypeVars(params, te),
    ),
  );
const unknownTypes: _Curry<[params: string[], declared: string[], te: TypeExpr], PErr[]> = _curry(
  3,
  unknownTypes$,
);
const unknownTypeErrs: (stmts: Stmt[]) => PErr[] = (stmts: Stmt[]) => {
  const declared: string[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name } = $match;
        return [name];
      }
      case "SImport": {
        const { names } = $match;
        return map((n: Name) => n.name, names);
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
  return _Array_flatMap((s: Stmt) => {
    const params: string[] = ((_v) =>
      _v._tag === "SType"
        ? (({ params: names }) => names)(_v)
        : _v._tag === "SExtern"
          ? (({ params: names }) => names)(_v)
          : ([] as string[]))(s);
    return _Array_flatMap(unknownTypes(params, declared), [
      ...writtenTypeExprs([s]),
      ..._Array_flatMap(paramAnnots, stmtExprs([s])),
    ]);
  }, stmts);
};
const lowerNameErrs: <C>(name: string, sp: { end: number; start: number } & C) => PErr[] = _curry(
  2,
  <C>(name: string, sp: { end: number; start: number } & C) =>
    upperStart(name)
      ? ([] as PErr[])
      : [checkErr(`the name of a type starts with a capital letter: '${name}'`, sp)],
);
/**
 * Every invalid type declaration and name of no type.
 */
export const typeErrs: <A>(
  stmts: Stmt[],
  quals: Map<string, { types: Set<string> } & A>,
) => PErr[] = _curry(2, <A>(stmts: Stmt[], quals: Map<string, { types: Set<string> } & A>) => [
  ...unknownTypeErrs(stmts),
  ..._Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name, nameSpan: sp, params, ctors } = $match;
        return concat(
          lowerNameErrs(name, sp),
          _Array_flatMap((c: Ctor) => fieldVarErrs(name, params, c), ctors),
        );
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
