import type { Ctor, CtorField, PatField, Pattern, TypeExpr } from "../ast/ast";
import type { Doc } from "../doc/doc";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_get,
  _Option_match,
  _Str_join,
  _curry,
  _keyOf,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { conventionOf } from "../ast/externs";
import { showTypeExpr } from "../ast/show-type-expr";
import { cat, group, indent, join, line, softline, txt } from "../doc/doc";
import { strLit } from "../lexer/str-scan";
export const commaJoin: <A>(f: (a: A) => string, xs: A[]) => string = _curry(
  2,
  <A>(f: (a: A) => string, xs: A[]) => _Str_join(", ", map(f, xs)),
);
/**
 * `{ x }` when the field puns to its own name, else `{ label: pat }`.
 */
const patField: (f: PatField) => string = (f: PatField) => {
  const $match = f.pat;
  if ($match._tag === "PBind") {
    const { name } = $match;
    if (name === f.label) {
      return f.label;
    }
  }
  return `${f.label}: ${pattern(f.pat)}`;
};
const restOf: (rest: Option<Pattern>) => string[] = (rest: Option<Pattern>) => {
  const $match = rest;
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: p } = $match;
      return [`...${pattern(p)}`];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const pattern: (p: Pattern) => string = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat: inner, name } = $match;
      return `${pattern(inner)} as ${name}`;
    }
    case "PWild": {
      return "_";
    }
    case "PUnit": {
      return "()";
    }
    case "PBind": {
      const { name } = $match;
      return name;
    }
    case "PLit": {
      const { raw } = $match;
      return raw;
    }
    case "PBool": {
      const { value } = $match;
      return show(value);
    }
    case "PStr": {
      const { value } = $match;
      return strLit(value);
    }
    case "PRecord": {
      const { fields } = $match;
      return `{ ${commaJoin(patField, fields)} }`;
    }
    case "PTuple": {
      const { elems } = $match;
      return `(${commaJoin(pattern, elems)})`;
    }
    case "PCtor": {
      const { ctor: ctorName, args, ns } = $match;
      const head: string = _Option_match(
        ns,
        () => ctorName,
        (alias) => `${alias}.${ctorName}`,
      );
      return length(args) === 0 ? head : `${head}(${commaJoin(pattern, args)})`;
    }
    case "PArr": {
      const { elems, rest } = $match;
      return `[${_Str_join(", ", _Array_concat(map(pattern, elems), restOf(rest)))}]`;
    }
    case "PList": {
      const { elems, rest } = $match;
      return `@{${_Str_join(", ", _Array_concat(map(pattern, elems), restOf(rest)))}}`;
    }
    case "POr": {
      const { alts } = $match;
      return _Str_join(" | ", map(pattern, alts));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const ctorField: (f: CtorField) => string = (f: CtorField) => {
  const $match = f.name;
  switch ($match._tag) {
    case "None": {
      return showTypeExpr(f.fieldType);
    }
    case "Some": {
      const { value: name } = $match;
      return `${name}: ${showTypeExpr(f.fieldType)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const ctorText: (c: Ctor) => string = (c: Ctor) => {
  const attr: string = c.tagLit === c.name ? "" : `@as(${strLit(c.tagLit)}) `;
  return length(c.fields) === 0
    ? `${attr}${c.name}`
    : `${attr}${c.name}(${commaJoin(ctorField, c.fields)})`;
};
/**
 * `@tag("k")`, the line above a variant whose discriminant key is custom (ADR
 * 0156). The parser stamps the key on every ctor, so the first decides.
 */
export const tagText: <A>(ctors: ({ tagKey: string } & A)[]) => Option<string> = <A>(
  ctors: ({ tagKey: string } & A)[],
) => {
  const $match = _Array_get(0, ctors);
  if ($match._tag === "Some") {
    const { value: c } = $match;
    if (c.tagKey !== "_tag") {
      return Some(`@tag(${strLit(c.tagKey)})`) as Option<string>;
    }
  }
  return None as Option<string>;
};
const generics: (params: string[]) => string = (params: string[]) =>
  length(params) === 0 ? "" : `<${_Str_join(", ", params)}>`;
const typeHeadText$ = (name: string, params: string[]): string => `type ${name}${generics(params)}`;
export const typeHeadText: _Curry<[name: string, params: string[]], string> = _curry(
  2,
  typeHeadText$,
);
const externText$ = (
  name: string,
  params: string[],
  typeExpr: TypeExpr,
  module: string,
  imported: string,
  words: string[],
): string => {
  const before: string = _Str_join(
    "",
    map((w: string) => `${w} `, words),
  );
  const head: string = `extern ${name}${generics(params)} : ${showTypeExpr(typeExpr)} = ${before}`;
  const $match = conventionOf(module);
  if ($match._tag === "None") {
    return `${head}${strLit(module)} ${strLit(imported)}`;
  }
  if ($match._tag === "Some" && $match.value.word === "get_index") {
    return `${head}get_index`;
  }
  if ($match._tag === "Some" && $match.value.word === "set_index") {
    return `${head}set_index`;
  }
  if ($match._tag === "Some") {
    const {
      value: { word, target },
    } = $match as Extract<Option<{ word: string; target: string }>, { _tag: "Some" }>;
    const second: string = imported === "" ? "" : ` ${strLit(imported)}`;
    return `${head}${word} ${strLit(target)}${second}`;
  }
  throw new Error("non-exhaustive match");
};
/**
 * `extern x : T = "mod" "name"`, or a JS convention, which prints without the
 * module string.
 */
export const externText: _Curry<
  [
    name: string,
    params: string[],
    typeExpr: TypeExpr,
    module: string,
    imported: string,
    words: string[],
  ],
  string
> = _curry(6, externText$);
const sepLine: Doc = cat([txt(","), line]);
const bracketed$ = (open: string, close: string, items: Doc[]): Doc =>
  length(items) === 0
    ? txt(`${open}${close}`)
    : group(cat([txt(open), indent(cat([softline, join(sepLine, items)])), softline, txt(close)]));
/**
 * `[a, b]` / `(a, b)` — tight brackets; breaks one item per line.
 */
export const bracketed: _Curry<[open: string, close: string, items: Doc[]], Doc> = _curry(
  3,
  bracketed$,
);
const braced$ = (open: string, close: string, items: Doc[]): Doc =>
  length(items) === 0
    ? txt(`${open}${close}`)
    : group(cat([txt(open), indent(cat([line, join(sepLine, items)])), line, txt(close)]));
/**
 * `{ a: 1, b: 2 }` / `#{ k: v }` — padded braces; breaks one entry per line.
 */
export const braced: _Curry<[open: string, close: string, items: Doc[]], Doc> = _curry(3, braced$);
