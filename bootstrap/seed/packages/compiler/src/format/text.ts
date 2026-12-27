import type { AliasField, Ctor, CtorField, PatField, Pattern, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FmtNotes } from "./comments";

/**
 * An item that has no comments of its own yet. A comment on any of `spans`
 * belongs to it.
 */
export type ListPart = { spans: SpanAt[]; doc: Doc };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_get,
  _Array_prepend,
  _Array_some,
  _Option_mapOr,
  _Option_match,
  _Str_join,
  _Str_length,
  _Str_slice,
  _curry,
  _tuple,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { conventionOf } from "../ast/externs";
import { showTypeExpr } from "../ast/show-type-expr";
import { typeSpan } from "../ast/spans";
import { cat, forcesBreak, group, hardline, indent, join, line, softline, txt } from "../doc/doc";
import * as Layout from "../doc/doc";
import { strLit } from "../lexer/str-scan";
import * as Comments from "./comments";
import { closingDocs, FRONT, hasLead, hasNotes, ITEM, withComments } from "./comments";
export const commaJoin: <A>(f: (a: A) => string, xs: A[]) => string = _curry(
  2,
  <A>(f: (a: A) => string, xs: A[]) => _Str_join(", ", map(f, xs)),
);
/**
 * `{ x }` when the field puns to its own name, else `{ label: pat }`.
 */
const patField: (f: PatField) => string = (f: PatField) => {
  const $match = f.pat;
  if (typeof $match === "object" && $match._tag === "PBind") {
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
const sepLine: Doc = cat([txt(","), line]);
/**
 * `foot` has the comments above the closing bracket.
 */
const bracketsWith = (gap: Doc, open: string, close: string, items: Doc[], foot: Doc[]): Doc => {
  const $match = _tuple(items, foot);
  if ($match[0].length === 0 && $match[1].length === 0) {
    return txt(`${open}${close}`);
  }
  if ($match[0].length === 0) {
    return cat([txt(open), indent(cat(foot)), hardline, txt(close)]);
  }
  return group(
    cat([txt(open), indent(cat([gap, join(sepLine, items), ...foot])), gap, txt(close)]),
  );
};
const bracketed$ = (open: string, close: string, items: Doc[], foot: Doc[]): Doc =>
  bracketsWith(softline, open, close, items, foot);
/**
 * `[a, b]` / `(a, b)` — tight brackets; breaks one item per line.
 */
export const bracketed: _Curry<[open: string, close: string, items: Doc[], foot: Doc[]], Doc> =
  _curry(4, bracketed$);
const braced$ = (open: string, close: string, items: Doc[], foot: Doc[]): Doc =>
  bracketsWith(line, open, close, items, foot);
/**
 * `{ a: 1, b: 2 }` / `#{ k: v }` — padded braces; breaks one entry per line.
 */
export const braced: _Curry<[open: string, close: string, items: Doc[], foot: Doc[]], Doc> = _curry(
  4,
  braced$,
);

const isNoted = (notes: FmtNotes, part: ListPart): boolean =>
  _Array_some((sp: SpanAt) => hasNotes(notes, ITEM, sp), part.spans);
const partD$ = (notes: FmtNotes, part: ListPart): Doc =>
  reduce(
    _curry(2, (doc: Doc, sp: SpanAt) => withComments(notes, ITEM, sp, doc)),
    part.doc,
    part.spans,
  );
export const partD: _Curry<[notes: FmtNotes, part: ListPart], Doc> = _curry(2, partD$);
const partsD$ = (
  notes: FmtNotes,
  open: string,
  close: string,
  parts: ListPart[],
  end: number,
): Doc => {
  const docs: Doc[] = map((p: ListPart) => partD$(notes, p), parts);
  const foot: Doc[] = closingDocs(
    notes,
    _Str_slice(_Str_length(close) - 1, _Str_length(close), close),
    end,
  );
  return length(foot) > 0 || _Array_some((p: ListPart) => isNoted(notes, p), parts)
    ? bracketed$(open, close, docs, foot)
    : cat([txt(open), join(txt(", "), docs), txt(close)]);
};
/**
 * `(a, b)` on one line, whatever its width: only a comment on an item, or one
 * above the closing bracket, puts each item on its own line. `close` ends in
 * that bracket, which ends at `end` in the source.
 */
export const partsD: _Curry<
  [notes: FmtNotes, open: string, close: string, parts: ListPart[], end: number],
  Doc
> = _curry(5, partsD$);
const bracedPartsD$ = (notes: FmtNotes, parts: ListPart[], end: number): Doc => {
  const docs: Doc[] = map((p: ListPart) => partD$(notes, p), parts);
  const foot: Doc[] = closingDocs(notes, "}", end);
  return length(foot) > 0 || _Array_some(forcesBreak, docs)
    ? braced$("{", "}", docs, foot)
    : length(docs) === 0
      ? txt("{}")
      : cat([txt("{ "), join(txt(", "), docs), txt(" }")]);
};
/**
 * The same with padded braces. A break in an item breaks these too.
 */
export const bracedPartsD: _Curry<[notes: FmtNotes, parts: ListPart[], end: number], Doc> = _curry(
  3,
  bracedPartsD$,
);
const namePart$ = (name: string, sp: SpanAt): ListPart => ({ spans: [sp], doc: txt(name) });
export const namePart: _Curry<[name: string, sp: SpanAt], ListPart> = _curry(2, namePart$);
const typePart = (notes: FmtNotes, te: TypeExpr): ListPart => ({
  spans: [typeSpan(te)],
  doc: typeD$(notes, te),
});
const typeD$ = (notes: FmtNotes, te: TypeExpr): Doc => {
  if (notes.src === "") {
    return txt(showTypeExpr(te));
  } else {
    const $match = te;
    if (typeof $match === "object" && $match._tag === "TyApp") {
      const { ctor, args, span: sp } = $match;
      return typeListD(notes, `${ctor}<`, ">", args, sp);
    }
    if (typeof $match === "object" && $match._tag === "TyQual") {
      const { alias, name, args, span: sp } = $match;
      if (length(args) > 0) {
        return typeListD(notes, `${alias}.${name}<`, ">", args, sp);
      }
    }
    if (typeof $match === "object" && $match._tag === "TyTuple") {
      const { elems, span: sp } = $match;
      return typeListD(notes, "(", ")", elems, sp);
    }
    if (typeof $match === "object" && $match._tag === "TyList") {
      const { elem, span: sp } = $match;
      return typeListD(notes, "[", "]", [elem], sp);
    }
    if (typeof $match === "object" && $match._tag === "TySized") {
      const { elem, size, span: sp } = $match;
      return typeListD(notes, "[", `; ${show(size)}]`, [elem], sp);
    }
    if (typeof $match === "object" && $match._tag === "TyFields") {
      const { fields, span: sp } = $match;
      return bracedPartsD$(
        notes,
        map((f: AliasField) => aliasFieldPart$(notes, f), fields),
        sp.end,
      );
    }
    if (
      (typeof $match === "object" && $match._tag === "TyArrow") ||
      (typeof $match === "object" && $match._tag === "TyUnion")
    ) {
      return hasNotedLink(notes, te) ? indent(chainD(notes, te, false)) : chainD(notes, te, false);
    }
    return txt(showTypeExpr(te));
  }
};
/**
 * A type on one line, unless a comment is inside it.
 */
export const typeD: _Curry<[notes: FmtNotes, te: TypeExpr], Doc> = _curry(2, typeD$);
const typeListD = (
  notes: FmtNotes,
  open: string,
  close: string,
  types: TypeExpr[],
  sp: SpanAt,
): Doc =>
  partsD$(
    notes,
    open,
    close,
    map((t: TypeExpr) => typePart(notes, t), types),
    sp.end,
  );
const arrowParts: (te: TypeExpr) => TypeExpr[] = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { from, to } = $match;
      return _Array_prepend(from, arrowParts(to));
    }
    default: {
      return [te];
    }
  }
};
/**
 * The links of `a -> b -> c` or `"a" | "b"`; no links in another type.
 */
const chainOf: (te: TypeExpr) => TypeExpr[] = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      return arrowParts(te);
    }
    case "TyUnion": {
      const { members } = $match;
      return members;
    }
    default: {
      return [] as TypeExpr[];
    }
  }
};
const isArrow: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * The type of a link: an arrow in a link has parentheses.
 */
const linkPart = (notes: FmtNotes, te: TypeExpr): ListPart => {
  const part: ListPart = typePart(notes, te);
  return isArrow(te) ? { ...part, doc: cat([txt("("), part.doc, txt(")")]) } : part;
};
const hasNotedLink = (notes: FmtNotes, te: TypeExpr): boolean =>
  _Array_some((t: TypeExpr) => hasNotes(notes, ITEM, typeSpan(t)), chainOf(te));
/**
 * Whether the text of a type starts with a name or a `{`. After `type T =` that is a
 * constructor or a record, so a union or a function type needs parentheses there.
 */
export const startsBare: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  if (typeof $match === "object" && $match._tag === "TyName") {
    const { name } = $match;
    return name !== "unit";
  }
  if (typeof $match === "object" && $match._tag === "TyApp") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "TyQual") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "TyFields") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "TyArrow") {
    const { from } = $match;
    return !isArrow(from) && startsBare(from);
  }
  if (typeof $match === "object" && $match._tag === "TyUnion" && $match.members.length >= 1) {
    const {
      members: [first],
    } = $match as Extract<TypeExpr, { _tag: "TyUnion" }>;
    return !isArrow(first) && startsBare(first);
  }
  return false;
};
/**
 * The same for a whole alias, which can be a record.
 */
export const needsParens: (te: TypeExpr) => boolean = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyFields": {
      return false;
    }
    default: {
      return startsBare(te);
    }
  }
};
export const parens: (doc: Doc) => Doc = (doc: Doc) => cat([txt("("), doc, txt(")")]);
const chainD = (notes: FmtNotes, te: TypeExpr, isWrapped: boolean): Doc => {
  const gap: Doc = hasNotedLink(notes, te) ? hardline : txt(" ");
  const sep: Doc[] = isArrow(te) ? [txt(" ->"), gap] : [gap, txt("| ")];
  const link: (a: TypeExpr) => Doc = (t: TypeExpr) => partD$(notes, linkPart(notes, t));
  const $match = chainOf(te);
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    if (isWrapped) {
      return join(cat(sep), [parens(link(first)), ...map(link, rest)]);
    }
  }
  {
    const links = $match;
    return join(cat(sep), map(link, links));
  }
};
const typeAfterD$ = (notes: FmtNotes, marker: Doc, te: TypeExpr): Doc =>
  typeIn(notes, marker, te, false);
/**
 * `marker`, then a space and the whole type. Its links take their own lines when
 * one of them has a comment.
 */
export const typeAfterD: _Curry<[notes: FmtNotes, marker: Doc, te: TypeExpr], Doc> = _curry(
  3,
  typeAfterD$,
);
const synonymD$ = (notes: FmtNotes, marker: Doc, te: TypeExpr): Doc =>
  typeIn(notes, marker, te, needsParens(te));
/**
 * The type of `type T =`: in parentheses when it needs them.
 */
export const synonymD: _Curry<[notes: FmtNotes, marker: Doc, te: TypeExpr], Doc> = _curry(
  3,
  synonymD$,
);
const typeIn = (notes: FmtNotes, marker: Doc, te: TypeExpr, isWrapped: boolean): Doc => {
  const sp: SpanAt = typeSpan(te);
  const isChain: boolean = hasNotedLink(notes, te);
  const doc: Doc = withComments(
    notes,
    FRONT,
    sp,
    isChain
      ? chainD(notes, te, isWrapped)
      : isWrapped
        ? parens(typeD$(notes, te))
        : typeD$(notes, te),
  );
  return isChain || hasLead(notes, FRONT, sp)
    ? cat([marker, indent(cat([hardline, doc]))])
    : cat([marker, txt(" "), doc]);
};
const aliasFieldPart$ = (notes: FmtNotes, f: AliasField): ListPart => {
  const label: string = f.spread ? "..." : `${f.name}${f.optional ? "?" : ""}: `;
  return { spans: [typeSpan(f.fieldType)], doc: cat([txt(label), typeD$(notes, f.fieldType)]) };
};
/**
 * One field of a record type: `x: T`, `x?: T` or `...T`. Only its type has a
 * comment, which prints above the label.
 */
export const aliasFieldPart: _Curry<[notes: FmtNotes, f: AliasField], ListPart> = _curry(
  2,
  aliasFieldPart$,
);
const ctorFieldPart = (notes: FmtNotes, f: CtorField): ListPart => {
  const label: string = _Option_mapOr("", (name: string) => `${name}: `, f.name);
  return { spans: [typeSpan(f.fieldType)], doc: cat([txt(label), typeD$(notes, f.fieldType)]) };
};
const ctorD$ = (notes: FmtNotes, c: Ctor): Doc => {
  const attr: string = c.tagLit === c.name ? "" : `@as(${strLit(c.tagLit)}) `;
  const head: string = `${attr}${c.name}`;
  return length(c.fields) === 0
    ? txt(head)
    : partsD$(
        notes,
        `${head}(`,
        ")",
        map((f: CtorField) => ctorFieldPart(notes, f), c.fields),
        c.span.end,
      );
};
export const ctorD: _Curry<[notes: FmtNotes, c: Ctor], Doc> = _curry(2, ctorD$);
/**
 * `@tag("k")`, the line above a variant whose discriminant key is custom (ADR
 * 0156). The parser stamps the key on every ctor, so the first decides.
 */
export const tagText: <A>(ctors: ({ tagKey: string } & A)[]) => Option<string> = <A>(
  ctors: ({ tagKey: string } & A)[],
) => {
  const $match = _Array_get(0, ctors);
  if (typeof $match === "object" && $match._tag === "Some") {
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
const externD$ = (
  notes: FmtNotes,
  lead: string,
  name: string,
  params: string[],
  typeExpr: TypeExpr,
  module: string,
  imported: string,
  words: string[],
): Doc => {
  const before: string = _Str_join(
    "",
    map((w: string) => `${w} `, words),
  );
  const host: string = ((_v) =>
    typeof _v === "object" && _v._tag === "None"
      ? `${strLit(module)} ${strLit(imported)}`
      : typeof _v === "object" && _v._tag === "Some" && _v.value.word === "get_index"
        ? "get_index"
        : typeof _v === "object" && _v._tag === "Some" && _v.value.word === "set_index"
          ? "set_index"
          : typeof _v === "object" && _v._tag === "Some"
            ? (({ value: { word, target } }) =>
                ((second: string) => `${word} ${strLit(target)}${second}`)(
                  imported === "" ? "" : ` ${strLit(imported)}`,
                ))(_v as Extract<Option<{ word: string; target: string }>, { _tag: "Some" }>)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(conventionOf(module));
  return cat([
    typeAfterD$(notes, txt(`${lead}extern ${name}${generics(params)} :`), typeExpr),
    txt(` = ${before}${host}`),
  ]);
};
/**
 * `extern x : T = "mod" "name"`, or a JS convention, which prints without the
 * module string.
 */
export const externD: _Curry<
  [
    notes: FmtNotes,
    lead: string,
    name: string,
    params: string[],
    typeExpr: TypeExpr,
    module: string,
    imported: string,
    words: string[],
  ],
  Doc
> = _curry(8, externD$);
