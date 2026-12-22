import type { AliasField, Ctor, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "./format-api";
import type { Anchor } from "./comments";

export type StmtDoc = { doc: Doc; consumed: number };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_get,
  _Array_prepend,
  _Option_match,
  _Str_get,
  _Str_join,
  _Str_slice,
  _Str_startsWith,
  _curry,
  _keyOf,
  _tuple,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { showTypeExpr } from "../ast/show-type-expr";
import { cat, group, hardline, indent, join, txt, verbatim } from "../doc/doc";
import * as Comments from "./comments";
import { atKey, commentKey, CTOR, exprAnchors, STMT, withComments } from "./comments";
import { exprD } from "./print-expr";
import { braced, ctorText, externStmt, generics, strLit, tagLine } from "./text";
const aliasFieldText: (f: AliasField) => string = (f: AliasField) =>
  f.spread
    ? `...${showTypeExpr(f.fieldType)}`
    : `${f.name}${f.optional ? "?" : ""}: ${showTypeExpr(f.fieldType)}`;
const ctorArms = (
  cts: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  ctors: Ctor[],
  i: number,
): Doc[] =>
  _Option_match(
    _Array_get(i, ctors),
    () => [] as Doc[],
    (c) =>
      _Array_prepend(
        cat([hardline, withComments(cts, CTOR, c.span, txt(`| ${ctorText(c)}`))]),
        ctorArms(cts, ctors, i + 1),
      ),
  );
const typeStmtD$ = (
  cts: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  name: string,
  params: string[],
  ctors: Ctor[],
  alias: Option<AliasField[]>,
  aliasType: Option<TypeExpr>,
): Doc => {
  const head: string = `type ${name}${generics(params)}`;
  return _Option_match(
    alias,
    () =>
      _Option_match(
        aliasType,
        () =>
          length(ctors) === 0
            ? txt(`extern ${head}`)
            : cat([txt(`${head} =`), indent(cat(ctorArms(cts, ctors, 0)))]),
        (te) => txt(`${head} = ${showTypeExpr(te)}`),
      ),
    (fields) =>
      cat([
        txt(`${head} = `),
        braced(
          "{",
          "}",
          map((f: AliasField) => txt(aliasFieldText(f)), fields),
        ),
      ]),
  );
};
/**
 * A Doc rather than a flat string: a record alias with many or long fields must
 * break one per line like a record literal does, and a comment between
 * constructors needs a slot to print a leading line into.
 */
export const typeStmtD: _Curry<
  [
    cts: {
      leading: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      trailing: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      flatArity: Map<string, number>;
      shadowed: Set<string>;
      etaSkip: boolean;
      formatHooks: ((a: Expr) => Option<Expr>)[];
      formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
      commentStarts: number[];
      src: string;
    },
    name: string,
    params: string[],
    ctors: Ctor[],
    alias: Option<AliasField[]>,
    aliasType: Option<TypeExpr>,
  ],
  Doc
> = _curry(6, typeStmtD$);
export const importStmtD: <A>(names: ({ name: string } & A)[], from: string) => Doc = _curry(
  2,
  <A>(names: ({ name: string } & A)[], from: string) =>
    group(
      cat([
        txt("import "),
        braced(
          "{",
          "}",
          map((n: { name: string } & A) => txt(n.name), names),
        ),
        txt(` from ${strLit(from)}`),
      ]),
    ),
);
const importNsStmtD$ = (alias: string, from: string): Doc =>
  txt(`import * as ${alias} from ${strLit(from)}`);
export const importNsStmtD: _Curry<[alias: string, from: string], Doc> = _curry(2, importNsStmtD$);
const expPrefix: (exported: boolean) => string = (exported: boolean) => (exported ? "export " : "");
/**
 * A field access `<tmp>.<name>` reading the given destructuring temp.
 */
const fieldOf = (e: Expr, tmp: string): Option<string> =>
  ((_v) =>
    _v._tag === "EField" && _v.target._tag === "ERef"
      ? (({ target: { name: target }, name }) =>
          target === tmp ? (Some(name) as Option<string>) : (None as Option<string>))(
          _v as Extract<Expr, { _tag: "EField" }> & {
            target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
          },
        )
      : (None as Option<string>))(e);
/**
 * How many of the `$d` temp's shorthand field-access lets follow it, so the
 * group re-folds into a single `let { x, y } = e`.
 */
const destructureFieldsFrom = (stmts: Stmt[], j: number, tmp: string, acc: string[]): string[] =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "SLet"
      ? (({ value: { name, value } }) =>
          _Option_match(
            fieldOf(value, tmp),
            () => acc,
            (f) =>
              f === name ? destructureFieldsFrom(stmts, j + 1, tmp, _Array_append(f, acc)) : acc,
          ))(
          _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
          },
        )
      : acc)(_Array_get(j, stmts));

/**
 * Print one statement, re-folding a `$d` destructuring temp plus its
 * field-access lets back into one `let { … } = e`. Reports how many
 * statements it consumed.
 */
const stmtDoc = (
  cts: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  stmts: Stmt[],
  i: number,
  src: string,
): StmtDoc =>
  _Option_match(
    _Array_get(i, stmts),
    () => ({ doc: txt(""), consumed: 1 }),
    (s) => {
      const $match = s;
      switch ($match._tag) {
        case "SImport": {
          const { names, from } = $match;
          return { doc: importStmtD(names, from), consumed: 1 };
        }
        case "SImportNs": {
          const { alias, from } = $match;
          return { doc: importNsStmtD$(alias.name, from), consumed: 1 };
        }
        case "SType": {
          const { name, params, ctors, alias, aliasType, exported } = $match;
          return {
            doc: cat(
              _Array_concat(tagLine(ctors), [
                txt(expPrefix(exported)),
                typeStmtD$(cts, name, params, ctors, alias, aliasType),
              ]),
            ),
            consumed: 1,
          };
        }
        case "SExtern": {
          const { name, params, typeExpr: te, module, imported, curried, exported } = $match;
          return {
            doc: txt(
              `${expPrefix(exported)}${externStmt(name, params, te, module, imported, curried)}`,
            ),
            consumed: 1,
          };
        }
        case "SError": {
          const { span: sp } = $match;
          return { doc: verbatim(_Str_slice(sp.start, sp.end, src)), consumed: 1 };
        }
        case "SExpr": {
          const { value } = $match;
          return { doc: exprD(cts, value), consumed: 1 };
        }
        case "SLet": {
          const { name, annot, value, exported } = $match;
          return _Str_startsWith("$", name)
            ? ((fields: string[]) => ({
                doc: cat([
                  txt(`${expPrefix(exported)}let { ${_Str_join(", ", fields)} } = `),
                  exprD(cts, value),
                ]),
                consumed: length(fields) + 1,
              }))(destructureFieldsFrom(stmts, i + 1, name, [] as string[]))
            : ((ann: string) => ({
                doc: cat([txt(`${expPrefix(exported)}let ${name}${ann} = `), exprD(cts, value)]),
                consumed: 1,
              }))(
                _Option_match(
                  annot,
                  () => "",
                  (te) => ` : ${showTypeExpr(te)}`,
                ),
              );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    },
  );
/**
 * A blank separator between two statements: a newline, only whitespace, then
 * another newline somewhere in the source gap. Any run of blank lines
 * collapses to one; a doc comment is not whitespace, so `let a\n/// d\nlet b`
 * reads as adjacent.
 */
const blankBetweenFrom = (s: string, i: number, seenNl: boolean): boolean =>
  ((_v) =>
    _v._tag === "None"
      ? false
      : _v._tag === "Some" && _v.value === "\n"
        ? seenNl || blankBetweenFrom(s, i + 1, true)
        : _v._tag === "Some" && _v.value === " "
          ? blankBetweenFrom(s, i + 1, seenNl)
          : _v._tag === "Some" && _v.value === "\t"
            ? blankBetweenFrom(s, i + 1, seenNl)
            : _v._tag === "Some" && _v.value === "r"
              ? blankBetweenFrom(s, i + 1, seenNl)
              : _v._tag === "Some"
                ? blankBetweenFrom(s, i + 1, false)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(_Str_get(i, s));
const blankBetween: (gap: string) => boolean = (gap: string) => blankBetweenFrom(gap, 0, false);
/**
 * Where a statement's rendering begins in source: its first leading comment
 * when it has one, else its own token — so a kept blank line lands before the
 * comment block rather than inside it.
 */
const anchorStart = (
  cts: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  s: Stmt,
): number => {
  const sp: SpanAt = Ast.stmtSpan(s);
  return _Option_match(
    _Array_get(0, atKey(cts.leading, commentKey(STMT, sp))),
    () => sp.start,
    (c) => c.start,
  );
};
const stmtParts = (
  cts: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  stmts: Stmt[],
  i: number,
  src: string,
  prevEnd: Option<number>,
  acc: Doc[],
): [Doc[], Option<number>] =>
  _Option_match(
    _Array_get(i, stmts),
    () => _tuple(acc, prevEnd),
    (cur) => {
      const sep: Doc[] = _Option_match(
        prevEnd,
        () => [] as Doc[],
        (pe) =>
          blankBetween(_Str_slice(pe, anchorStart(cts, cur), src))
            ? [hardline, hardline]
            : [hardline],
      );
      const printed: StmtDoc = stmtDoc(cts, stmts, i, src);
      const lastIdx: number = i + printed.consumed - 1;
      const end: number = _Option_match(
        _Array_get(lastIdx, stmts),
        () => 0,
        (last) => Ast.stmtSpan(last).end,
      );
      return stmtParts(
        cts,
        stmts,
        i + printed.consumed,
        src,
        Some(end) as Option<number>,
        _Array_concat(
          acc,
          _Array_append(withComments(cts, STMT, Ast.stmtSpan(cur), printed.doc), sep),
        ),
      );
    },
  );
/**
 * Comments after the last statement have no node to attach to; they print
 * after it, keeping a blank line if the source had one.
 */
const tailParts = (
  tail: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
  src: string,
  prevEnd: Option<number>,
): Doc[] =>
  _Option_match(
    _Array_get(0, tail),
    () => [] as Doc[],
    (first) => {
      const sep: Doc[] = _Option_match(
        prevEnd,
        () => [] as Doc[],
        (pe) =>
          blankBetween(_Str_slice(pe, first.start, src)) ? [hardline, hardline] : [hardline],
      );
      return _Array_append(
        join(
          hardline,
          map(
            (c: {
              start: number;
              end: number;
              text: string;
              blankAfter: boolean;
              trailing: boolean;
            }) => txt(c.text),
            tail,
          ),
        ),
        sep,
      );
    },
  );
const programDoc$ = (
  cts: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  stmts: Stmt[],
  src: string,
  tail: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
): Doc =>
  (([parts, prevEnd]: [Doc[], Option<number>]) =>
    cat(_Array_concat(_Array_concat(parts, tailParts(tail, src, prevEnd)), [hardline])))(
    stmtParts(cts, stmts, 0, src, None as Option<number>, [] as Doc[]),
  );
export const programDoc: _Curry<
  [
    cts: {
      leading: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      trailing: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      flatArity: Map<string, number>;
      shadowed: Set<string>;
      etaSkip: boolean;
      formatHooks: ((a: Expr) => Option<Expr>)[];
      formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
      commentStarts: number[];
      src: string;
    },
    stmts: Stmt[],
    src: string,
    tail: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
  ],
  Doc
> = _curry(4, programDoc$);
/**
 * Every anchor in a program: each statement span plus every expression under
 * it, so a comment binds to the tightest node that follows (or precedes) it.
 */
export const stmtAnchors: (s: Stmt) => Anchor[] = (s: Stmt) =>
  _Array_append(
    { kind: STMT, sp: Ast.stmtSpan(s) },
    ((_v) =>
      _v._tag === "SLet"
        ? (({ value }) => exprAnchors(value))(_v)
        : _v._tag === "SExpr"
          ? (({ value }) => exprAnchors(value))(_v)
          : _v._tag === "SType"
            ? (({ ctors }) => map((c: Ctor) => ({ kind: CTOR, sp: c.span }), ctors))(_v)
            : ([] as Anchor[]))(s),
  );
