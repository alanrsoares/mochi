import type { AliasField, Ctor, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Doc, Mark } from "../doc/doc";
import type { FmtNotes } from "./comments";
import type { FmtCtx } from "./print-expr";

/**
 * A statement that prints. `fields` has the names of `let { x, y } = e`, which
 * the parser writes as a `$` temporary and then a `let` for each field. The
 * temporary has the span of the whole statement.
 */
export type StmtUnit = { stmt: Stmt; fields: string[]; span: SpanAt };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_take,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Str_join,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _Str_trim,
  _curry,
  _done,
  _keyOf,
  _recur,
  _tuple,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { showTypeExpr } from "../ast/show-type-expr";
import { cat, group, hardline, indent, join, marksIn, txt, verbatim } from "../doc/doc";
import { strLit } from "../lexer/str-scan";
import * as Comments from "./comments";
import {
  attachComments,
  CTOR,
  hasCommentIn,
  markingNotes,
  noNotes,
  startWithLead,
  STMT,
  withComments,
} from "./comments";
import * as Print from "./print-expr";
import { assignD, exprD } from "./print-expr";
import { braced, ctorText, externText, tagText, typeHeadText } from "./text";

const unitsOf: (stmts: Stmt[]) => StmtUnit[] = (stmts: Stmt[]) => {
  let i: number = 0;
  const units: StmtUnit[] = [] as StmtUnit[];
  while (true) {
    {
      const $loopMatch = _Array_get(i, stmts);
      if ($loopMatch._tag === "None") {
        return units;
      }
      if ($loopMatch._tag === "Some") {
        const { value: stmt } = $loopMatch;
        {
          const fields: string[] = ((_v) =>
            _v._tag === "SLet" && (({ name }) => _Str_startsWith("$", name))(_v)
              ? (({ name }) => destructured(stmts, i + 1, name))(_v)
              : ([] as string[]))(stmt);
          const $recur0: number = i + 1 + length(fields);
          units.push({ stmt: stmt, fields: fields, span: Ast.stmtSpan(stmt) });
          i = $recur0;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The names that `let x = tmp.x` statements read from `tmp`, from `from` on.
 */
const destructured = (stmts: Stmt[], from: number, tmp: string): string[] => {
  let i: number = from;
  let names: string[] = [] as string[];
  while (true) {
    const _step = ((_v) =>
      _v._tag === "Some" &&
      _v.value._tag === "SLet" &&
      _v.value.value._tag === "EField" &&
      _v.value.value.target._tag === "ERef" &&
      (({
        value: {
          name,
          value: {
            target: { name: target },
            name: field,
          },
        },
      }) => target === tmp && field === name)(
        _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }> & {
            value: Extract<
              Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>["value"],
              { _tag: "EField" }
            > & {
              target: Extract<
                Extract<
                  Extract<
                    Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                    { _tag: "SLet" }
                  >["value"],
                  { _tag: "EField" }
                >["target"],
                { _tag: "ERef" }
              >;
            };
          };
        },
      )
        ? (({
            value: {
              name,
              value: {
                target: { name: target },
                name: field,
              },
            },
          }) => _recur(i + 1, _Array_append(name, names)))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }> & {
                value: Extract<
                  Extract<
                    Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                    { _tag: "SLet" }
                  >["value"],
                  { _tag: "EField" }
                > & {
                  target: Extract<
                    Extract<
                      Extract<
                        Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                        { _tag: "SLet" }
                      >["value"],
                      { _tag: "EField" }
                    >["target"],
                    { _tag: "ERef" }
                  >;
                };
              };
            },
          )
        : _done(names))(_Array_get(i, stmts));
    if (_step._tag === "recur") {
      [i, names] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const aliasFieldText: (f: AliasField) => string = (f: AliasField) =>
  f.spread
    ? `...${showTypeExpr(f.fieldType)}`
    : `${f.name}${f.optional ? "?" : ""}: ${showTypeExpr(f.fieldType)}`;
/**
 * What follows `type Name`. A Doc rather than a flat string: a long record
 * alias breaks one field per line, and a comment can print above a constructor.
 */
const typeBodyD = (
  ctx: FmtCtx,
  ctors: Ctor[],
  alias: Option<AliasField[]>,
  aliasType: Option<TypeExpr>,
): Doc =>
  ((_v) =>
    _v[0]._tag === "Some"
      ? (([{ value: fields }]) =>
          cat([
            txt(" = "),
            braced(
              "{",
              "}",
              map((f: AliasField) => txt(aliasFieldText(f)), fields),
            ),
          ]))(
          _v as [
            Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "Some" }>,
            [Option<AliasField[]>, Option<TypeExpr>][1],
          ],
        )
      : _v[0]._tag === "None" && _v[1]._tag === "Some"
        ? (([, { value: te }]) => txt(` = ${showTypeExpr(te)}`))(
            _v as [
              Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "None" }>,
              Extract<[Option<AliasField[]>, Option<TypeExpr>][1], { _tag: "Some" }>,
            ],
          )
        : _v[0]._tag === "None" && _v[1]._tag === "None"
          ? ((arms: Doc[]) => cat([txt(" ="), indent(cat(arms))]))(
              map(
                (c: Ctor) =>
                  cat([hardline, withComments(ctx.notes, CTOR, c.span, txt(`| ${ctorText(c)}`))]),
                ctors,
              ),
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_tuple(alias, aliasType));
const exported: (isExported: boolean) => string = (isExported: boolean) =>
  isExported ? "export " : "";
const stmtD = (ctx: FmtCtx, unit: StmtUnit): Doc => {
  const $match = unit.stmt;
  switch ($match._tag) {
    case "SImport": {
      const { names, from } = $match;
      return group(
        cat([
          txt("import "),
          braced(
            "{",
            "}",
            map((n: Name) => txt(n.name), names),
          ),
          txt(` from ${strLit(from)}`),
        ]),
      );
    }
    case "SImportNs": {
      const { alias, from } = $match;
      return txt(`import * as ${alias.name} from ${strLit(from)}`);
    }
    case "SType": {
      const { name, params, ctors, alias, aliasType, exported: isExported } = $match;
      const opaque: boolean =
        length(ctors) === 0 && _Option_isNone(alias) && _Option_isNone(aliasType);
      const head: string = `${exported(isExported)}${opaque ? "extern " : ""}${typeHeadText(name, params)}`;
      return cat([
        ..._Option_mapOr([] as Doc[], (tag: string) => [txt(tag), hardline], tagText(ctors)),
        txt(head),
        opaque ? txt("") : typeBodyD(ctx, ctors, alias, aliasType),
      ]);
    }
    case "SExtern": {
      const {
        name,
        params,
        typeExpr: te,
        module,
        imported,
        curried,
        exported: isExported,
      } = $match;
      return txt(
        `${exported(isExported)}${externText(name, params, te, module, imported, curried)}`,
      );
    }
    case "SError": {
      const { span: sp } = $match;
      return verbatim(_Str_slice(sp.start, sp.end, ctx.src));
    }
    case "SExpr": {
      const { value } = $match;
      return exprD(ctx, value);
    }
    case "SLet": {
      const { name, annot, value, exported: isExported } = $match;
      const ann: string = _Option_match(
        annot,
        () => "",
        (te) => ` : ${showTypeExpr(te)}`,
      );
      const binder: string = _Str_startsWith("$", name)
        ? `{ ${_Str_join(", ", unit.fields)} }`
        : `${name}${ann}`;
      return assignD(ctx, `${exported(isExported)}let ${binder} =`, value);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Whether two newlines in `gap` have only blanks between them. Any run of blank
 * lines collapses to one; a doc comment is not blank, so `let a\n/// d\nlet b`
 * reads as adjacent.
 */
const hasBlankLine: (gap: string) => boolean = (gap: string) =>
  ((_v) =>
    _v.length >= 1
      ? (([, ...rest]) =>
          _Option_isSome(
            _Array_find((l: string) => _Str_trim(l) === "", _Array_take(length(rest) - 1, rest)),
          ))(_v)
      : false)(_Str_split("\n", gap));
/**
 * The break before what starts at `start`, after what ended at `prevEnd`.
 */
const separator = (src: string, prevEnd: Option<number>, start: number): Doc[] => {
  const $match = prevEnd;
  switch ($match._tag) {
    case "None": {
      return [] as Doc[];
    }
    case "Some": {
      const { value: end } = $match;
      return hasBlankLine(_Str_slice(end, start, src)) ? [hardline, hardline] : [hardline];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The nodes of a statement that print. Only a comment inside the statement can
 * attach to more than the statement itself.
 */
const unitMarks = (
  ctx: FmtCtx,
  comments: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
  unit: StmtUnit,
): Mark[] => [
  { kind: STMT, start: unit.span.start, end: unit.span.end },
  ...(hasCommentIn(comments, unit.span)
    ? marksIn(stmtD({ ...ctx, notes: markingNotes }, unit))
    : ([] as Mark[])),
];
const programDoc$ = (
  ctx: FmtCtx,
  stmts: Stmt[],
  comments: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
): Doc => {
  const units: StmtUnit[] = unitsOf(stmts);
  const marks: Mark[] = _Array_flatMap((u: StmtUnit) => unitMarks(ctx, comments, u), units);
  return (([notes, tail]: [
    FmtNotes,
    { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
  ]) =>
    (([parts, lastEnd]: [Doc[], Option<number>]) => {
      const tailD: Doc[] = ((_v) =>
        _v.length === 0
          ? ([] as Doc[])
          : _v.length >= 1
            ? (([first]) => [
                ...separator(ctx.src, lastEnd, first.start),
                join(
                  hardline,
                  map(
                    (c: {
                      text: string;
                      start: number;
                      end: number;
                      blankAfter: boolean;
                      trailing: boolean;
                    }) => txt(c.text),
                    tail,
                  ),
                ),
              ])(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(tail);
      return cat([...parts, ...tailD, hardline]);
    })(
      (() => {
        let i: number = 0;
        const parts: Doc[] = [] as Doc[];
        let prevEnd: Option<number> = None as Option<number>;
        while (true) {
          {
            const $loopMatch = _Array_get(i, units);
            if ($loopMatch._tag === "None") {
              return _tuple(parts, prevEnd);
            }
            if ($loopMatch._tag === "Some") {
              const { value: unit } = $loopMatch;
              {
                const own: FmtNotes = hasCommentIn(comments, unit.span) ? notes : noNotes;
                {
                  const start: number = startWithLead(notes, STMT, unit.span);
                  {
                    const doc: Doc = withComments(
                      notes,
                      STMT,
                      unit.span,
                      stmtD({ ...ctx, notes: own }, unit),
                    );
                    const $recur0: number = i + 1;
                    for (const $item of [...separator(ctx.src, prevEnd, start), doc])
                      parts.push($item);
                    const $recur2: Option<number> = Some(unit.span.end) as Option<number>;
                    i = $recur0;
                    prevEnd = $recur2;
                    continue;
                  }
                }
              }
            }
            throw new Error("non-exhaustive match");
          }
        }
      })(),
    ))(attachComments(comments, marks, ctx.src));
};
/**
 * Every statement, with its comments and the blank lines that the source had.
 */
export const programDoc: _Curry<
  [
    ctx: FmtCtx,
    stmts: Stmt[],
    comments: {
      start: number;
      end: number;
      text: string;
      blankAfter: boolean;
      trailing: boolean;
    }[],
  ],
  Doc
> = _curry(3, programDoc$);
