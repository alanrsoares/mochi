import type {
  AliasField,
  Ctor,
  CtorField,
  Expr,
  Field,
  LamParam,
  LoopParam,
  MatchArm,
  Name,
  PatField,
  Pattern,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/cursor";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Map_get,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _curry,
  _push,
  filter,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { checkErr } from "../ast/ctors";
import { innerParams, innerPattern, paramBinds } from "../ast/names";
import { typeSpan } from "../ast/spans";
import { annotOf, children, stmtExprs, typeChildren } from "../ast/walk";
import { writtenTypeExprs } from "./type-rules";
const reservedNames: string[] = [
  "Array",
  "List",
  "Set",
  "Map",
  "Dict",
  "Option",
  "Result",
  "Task",
  "Str",
  "Regex",
];
const redeclarableTypes: string[] = ["Option", "Result"];
const namespaceErrs: <C>(
  name: string,
  sp: { end: number; start: number } & C,
  verb: string,
) => PErr[] = _curry(3, <C>(name: string, sp: { end: number; start: number } & C, verb: string) =>
  _Array_contains(name, reservedNames)
    ? [checkErr(`'${name}' is a reserved collection namespace and cannot be ${verb}`, sp)]
    : ([] as PErr[]),
);
/**
 * `HostError` is what `try` and `Task.fromPromise` give, so a module cannot give
 * the name another meaning (ADR 0278).
 */
const hostErrorErr: <C>(sp: { end: number; start: number } & C) => PErr = <C>(
  sp: { end: number; start: number } & C,
) =>
  checkErr(
    "'HostError' is a type of the prelude, { name: string, message: string } — give this type another name",
    sp,
  );
const stmtNamespaceErrs: (s: Stmt) => PErr[] = (s: Stmt) => {
  const $match = s;
  if (typeof $match === "object" && $match._tag === "SType" && $match.name === "HostError") {
    const { nameSpan } = $match;
    return [hostErrorErr(nameSpan)];
  }
  if (typeof $match === "object" && $match._tag === "SExtern") {
    const { params, span: sp } = $match;
    if (_Array_contains("HostError", params)) {
      return [hostErrorErr(sp)];
    }
  }
  if (typeof $match === "object" && $match._tag === "SType") {
    const { name, span: sp } = $match;
    return _Array_contains(name, redeclarableTypes)
      ? ([] as PErr[])
      : namespaceErrs(name, sp, "bound");
  }
  if (typeof $match === "object" && $match._tag === "SLet") {
    const { name, span: sp } = $match;
    return namespaceErrs(name, sp, "bound");
  }
  if (typeof $match === "object" && $match._tag === "SExtern") {
    const { name, span: sp } = $match;
    return namespaceErrs(name, sp, "bound");
  }
  if (typeof $match === "object" && $match._tag === "SImport") {
    const { names } = $match;
    return _Array_flatMap((n: Name) => namespaceErrs(n.name, n.span, "imported"), names);
  }
  if (typeof $match === "object" && $match._tag === "SImportNs") {
    const { alias } = $match;
    return namespaceErrs(alias.name, alias.span, "imported");
  }
  return [] as PErr[];
};
const jsReserved: string[] = [
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
  "let",
  "static",
  "implements",
  "interface",
  "package",
  "private",
  "protected",
  "public",
  "await",
  "eval",
  "arguments",
  "globalThis",
];
const helperNames: string[] = [
  "_curry",
  "_opt",
  "_list",
  "_host",
  "_try",
  "_recur",
  "_done",
  "_Task_fromPromise",
];
const reservedWord: <C>(name: string, sp: { end: number; start: number } & C) => PErr[] = _curry(
  2,
  <C>(name: string, sp: { end: number; start: number } & C) =>
    _Array_contains(name, helperNames)
      ? [checkErr(`the emitted code uses the name '${name}'; choose another one`, sp)]
      : _Array_contains(name, jsReserved)
        ? [
            checkErr(
              `'${name}' is a JavaScript reserved word and can't be used as a binding name; rename it`,
              sp,
            ),
          ]
        : ([] as PErr[]),
);
const reservedInPattern: (pat: Pattern) => PErr[] = (pat: Pattern) => {
  const $match = pat;
  switch ($match._tag) {
    case "PAs": {
      const { pat: inner, name, nameSpan: nameSp } = $match;
      return [...reservedInPattern(inner), ...reservedWord(name, nameSp)];
    }
    case "PBind": {
      const { name, span: sp } = $match;
      return reservedWord(name, sp);
    }
    case "PTuple": {
      const { elems } = $match;
      return _Array_flatMap(reservedInPattern, elems);
    }
    case "PRecord": {
      const { fields } = $match;
      return _Array_flatMap((field: PatField) => reservedInPattern(field.pat), fields);
    }
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap(reservedInPattern, args);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return [
        ..._Array_flatMap(reservedInPattern, elems),
        ..._Option_match(
          rest,
          () => [] as PErr[],
          (value) => reservedInPattern(value),
        ),
      ];
    }
    case "PList": {
      const { elems, rest } = $match;
      return [
        ..._Array_flatMap(reservedInPattern, elems),
        ..._Option_match(
          rest,
          () => [] as PErr[],
          (value) => reservedInPattern(value),
        ),
      ];
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap(reservedInPattern, alts);
    }
    default: {
      return [] as PErr[];
    }
  }
};
const reservedInParams: <C>(params: LamParam[], sp: { end: number; start: number } & C) => PErr[] =
  _curry(2, <C>(params: LamParam[], sp: { end: number; start: number } & C) =>
    _Array_flatMap((name: string) => reservedWord(name, sp), _Array_flatMap(paramBinds, params)),
  );
const reservedInExpr: (e: Expr) => PErr[] = (e: Expr) => [
  ...((_v) =>
    typeof _v === "object" && _v._tag === "ELambda"
      ? (({ params, span: sp }) => reservedInParams(params, sp))(_v)
      : typeof _v === "object" && _v._tag === "ELetIn"
        ? (({ name, nameSpan: nameSp }) => reservedWord(name, nameSp))(_v)
        : typeof _v === "object" && _v._tag === "ELetBind"
          ? (({ param, paramSpan: paramSp }) => reservedInParams([param], paramSp))(_v)
          : typeof _v === "object" && _v._tag === "EMatch"
            ? (({ arms }) =>
                _Array_flatMap((arm: MatchArm) => reservedInPattern(arm.pattern), arms))(_v)
            : typeof _v === "object" && _v._tag === "ELoop"
              ? (({ params }) =>
                  _Array_flatMap((p: LoopParam) => reservedWord(p.name, p.nameSpan), params))(_v)
              : ([] as PErr[]))(e),
  ..._Array_flatMap(reservedInExpr, children(e)),
];
const paramNames = (sp: SpanAt, p: LamParam): Name[] => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      const names: string[] = paramBinds(inner);
      return _Array_flatMap(
        (i: number) => {
          const $match$ = _Array_get(i, names);
          switch ($match$._tag) {
            case "Some": {
              const { value: name } = $match$;
              return [{ name: name, span: _Option_unwrapOr(sp, _Array_get(i, spans)) }];
            }
            case "None": {
              return [] as Name[];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        _Array_range(0, length(names)),
      );
    }
    default: {
      return map((name: string) => ({ name: name, span: sp }), paramBinds(p));
    }
  }
};
const repeatErrs: <C, D>(
  what: string,
  names: ({ name: string; span: { end: number; start: number } & C } & D)[],
) => PErr[] = _curry(
  2,
  <C, D>(
    what: string,
    names: ({ name: string; span: { end: number; start: number } & C } & D)[],
  ) => {
    let i: number = 0;
    let seen: Set<string> = _Set_fromArray([] as string[]);
    let errors = [] as PErr[];
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < names.length) {
        {
          const $loopMatch = names[i];
          {
            const n = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1: Set<string> = _Set_add(n.name, seen);
            const $recur2 =
              n.name !== "_" && _Set_has(n.name, seen)
                ? _push(errors, checkErr(`duplicate ${what} '${n.name}'`, n.span))
                : errors;
            i = $recur0;
            seen = $recur1;
            errors = $recur2;
            continue;
          }
        }
      } else {
        return errors;
      }
    }
  },
);
const repeatsInParams = (params: LamParam[], inner: LamParam[], sp: SpanAt): PErr[] => [
  ...repeatErrs(
    "parameter",
    _Array_flatMap((p: LamParam) => paramNames(sp, p), [...params, ...inner]),
  ),
  ..._Array_flatMap(
    writtenErrs,
    _Array_flatMap(
      (p: LamParam) => _Option_mapOr([] as TypeExpr[], (te: TypeExpr) => [te], annotOf(p)),
      params,
    ),
  ),
];
const repeatsInExpr: (e: Expr) => PErr[] = (e: Expr) => {
  const $match = innerPattern(e);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [, , body],
    } = $match as Extract<Option<[string, LamParam, Expr]>, { _tag: "Some" }>;
    return repeatsInExpr(body);
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return repeatsAt(e);
  }
  throw new Error("non-exhaustive match");
};
const repeatsAt: (e: Expr) => PErr[] = (e: Expr) => [
  ...((_v) =>
    typeof _v === "object" && _v._tag === "ELambda"
      ? (({ params, body, span: sp }) => repeatsInParams(params, innerParams(body), sp))(_v)
      : typeof _v === "object" && _v._tag === "ELetBind"
        ? (({ param, paramSpan: sp, body }) => repeatsInParams([param], innerParams(body), sp))(_v)
        : typeof _v === "object" && _v._tag === "ERecord"
          ? (({ fields }) =>
              repeatErrs(
                "field",
                map((f: Field) => ({ name: f.name, span: f.nameSpan }), fields),
              ))(_v)
          : ([] as PErr[]))(e),
  ..._Array_flatMap(repeatsInExpr, children(e)),
];
const repeatsInFields: (fields: AliasField[]) => PErr[] = (fields: AliasField[]) =>
  repeatErrs(
    "field",
    map(
      (f: AliasField) => ({ name: f.name, span: f.nameSpan }),
      filter((f: AliasField) => !f.spread, fields),
    ),
  );
const writtenErrs: (te: TypeExpr) => PErr[] = (te: TypeExpr) => [
  ...((_v) =>
    typeof _v === "object" && _v._tag === "TyFields"
      ? (({ fields }) => repeatsInFields(fields))(_v)
      : typeof _v === "object" && _v._tag === "TySized"
        ? (({ span: sp }) => [
            checkErr(
              "an array with a size can only be a field of a declared record type, as in 'type Uniforms = { points: [Vec3; 10] }'",
              sp,
            ),
          ])(_v)
        : ([] as PErr[]))(te),
  ..._Array_flatMap(writtenErrs, typeChildren(te)),
];
const repeatsInType: (stmt: Stmt) => PErr[] = (stmt: Stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SType": {
      const { ctors, alias } = $match;
      return [
        ..._Option_mapOr([] as PErr[], repeatsInFields, alias),
        ..._Array_flatMap(
          (c: Ctor) =>
            repeatErrs(
              "field",
              _Array_flatMap(
                (f: CtorField) =>
                  _Option_mapOr(
                    [] as Name[],
                    (name: string) => [{ name: name, span: typeSpan(f.fieldType) }],
                    f.name,
                  ),
                c.fields,
              ),
            ),
          ctors,
        ),
      ];
    }
    default: {
      return [] as PErr[];
    }
  }
};
const stmtWordErrs: (stmt: Stmt) => PErr[] = (stmt: Stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return reservedInExpr(value);
    }
    case "SExpr": {
      const { value } = $match;
      return reservedInExpr(value);
    }
    case "SType": {
      const { ctors } = $match;
      return _Array_flatMap(
        (field: CtorField) => {
          const $match$ = field.name;
          switch ($match$._tag) {
            case "Some": {
              const { value: name } = $match$;
              return reservedWord(name, typeSpan(field.fieldType));
            }
            case "None": {
              return [] as PErr[];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        _Array_flatMap((c: Ctor) => c.fields, ctors),
      );
    }
    default: {
      return [] as PErr[];
    }
  }
};
const topName: <A, B, C>(name: A, span: B, ctor: C) => { name: A; span: B; ctor: C } = _curry(
  3,
  <A, B, C>(name: A, span: B, ctor: C) => ({ name: name, span: span, ctor: ctor }),
);
const topNames: (stmts: Stmt[]) => { name: string; span: SpanAt; ctor: boolean }[] = (
  stmts: Stmt[],
) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan } = $match;
        return [topName(name, nameSpan, false)];
      }
      case "SExtern": {
        const { name, nameSpan } = $match;
        return [topName(name, nameSpan, false)];
      }
      case "SType": {
        const { ctors } = $match;
        return map((c: Ctor) => topName(c.name, c.span, true), ctors);
      }
      case "SImport": {
        const { names } = $match;
        return map((n: Name) => topName(n.name, n.span, false), names);
      }
      case "SImportNs": {
        const { alias } = $match;
        return [topName(alias.name, alias.span, false)];
      }
      default: {
        return [] as { name: string; span: SpanAt; ctor: boolean }[];
      }
    }
  }, stmts);
const duplicateErrs: (stmts: Stmt[]) => PErr[] = (stmts: Stmt[]) => {
  const names: { name: string; span: SpanAt; ctor: boolean }[] = topNames(stmts);
  let i: number = 0;
  let seen: Map<string, boolean> = new Map<string, boolean>();
  let errors: PErr[] = [] as PErr[];
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < names.length) {
      {
        const $loopMatch = names[i];
        {
          const n = $loopMatch;
          {
            const $loopMatch = _Map_get(n.name, seen);
            if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
              const $recur0: number = i + 1;
              seen.set(n.name, n.ctor);
              const $recur2: PErr[] = errors;
              i = $recur0;
              errors = $recur2;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
              const { value: prevCtor } = $loopMatch;
              const $recur0: number = i + 1;
              const $recur1: Map<string, boolean> = seen;
              const $recur2: PErr[] =
                prevCtor && n.ctor
                  ? errors
                  : _push(errors, checkErr(`duplicate top-level name '${n.name}'`, n.span));
              i = $recur0;
              seen = $recur1;
              errors = $recur2;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return errors;
    }
  }
};
/**
 * Every name in a program that is reserved or declared twice.
 */
export const nameErrs: (stmts: Stmt[]) => PErr[] = (stmts: Stmt[]) => [
  ..._Array_flatMap(stmtNamespaceErrs, stmts),
  ..._Array_flatMap(
    (n: { name: string; span: SpanAt; ctor: boolean }) => reservedWord(n.name, n.span),
    topNames(stmts),
  ),
  ..._Array_flatMap(stmtWordErrs, stmts),
  ...duplicateErrs(stmts),
  ..._Array_flatMap(repeatsInType, stmts),
  ..._Array_flatMap(writtenErrs, writtenTypeExprs(stmts)),
  ..._Array_flatMap(repeatsInExpr, stmtExprs(stmts)),
];
