import type { AliasField, Ctor, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FmtNotes } from "./comments";
import type { FmtCtx } from "./print-expr";

/**
 * A statement that prints. `fields` has the names of `let { x, y } = e`, which
 * the parser writes as a `$` temporary and then a `let` for each field. The
 * temporary has the span of the whole statement.
 */
export type StmtUnit = { stmt: Stmt; fields: string[]; span: SpanAt };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Array_some,
  _Array_take,
  _Option_isNone,
  _Option_mapOr,
  _Option_match,
  _Str_join,
  _Str_length,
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
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { showAliasField, showTypeExpr } from "../ast/show-type-expr";
import { cat, group, hardline, indent, join, marksIn, txt, verbatim, WIDTH } from "../doc/doc";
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
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        {
          const stmt = $loopMatch;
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
      }
    } else {
      return units;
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
/**
 * The members of a union. A union in parentheses gives its own members.
 */
const membersOf: (te: TypeExpr) => TypeExpr[] = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyUnion": {
      const { members } = $match;
      return _Array_flatMap(membersOf, members);
    }
    default: {
      return [te];
    }
  }
};
/**
 * What follows `type Name`. A Doc rather than a flat string: a long record
 * alias breaks one field per line, and a comment can print above a constructor.
 * `head` is the text before it. A union that is too long has one member on each line.
 */
const typeBodyD = (
  ctx: FmtCtx,
  head: string,
  ctors: Ctor[],
  alias: Option<AliasField[]>,
  aliasType: Option<TypeExpr>,
): Doc => {
  const $match = _tuple(alias, aliasType);
  if ($match[0]._tag === "Some") {
    const [{ value: fields }] = $match as [
      Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "Some" }>,
      [Option<AliasField[]>, Option<TypeExpr>][1],
    ];
    return cat([
      txt(" = "),
      braced(
        "{",
        "}",
        map((f: AliasField) => txt(showAliasField(f)), fields),
      ),
    ]);
  }
  if ($match[0]._tag === "None" && $match[1]._tag === "Some") {
    const [, { value: te }] = $match as [
      Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "None" }>,
      Extract<[Option<AliasField[]>, Option<TypeExpr>][1], { _tag: "Some" }>,
    ];
    const flat: string = ` = ${showTypeExpr(te)}`;
    const $match$ = te;
    if ($match$._tag === "TyUnion") {
      const { span: sp } = $match$;
      if (_Str_length(head) + _Str_length(flat) > WIDTH) {
        return cat([
          txt(" ="),
          indent(
            cat(
              _Array_flatMap(
                (m: TypeExpr) => [hardline, txt(`| ${showTypeExpr(Ast.TyUnion([m], sp))}`)],
                membersOf(te),
              ),
            ),
          ),
        ]);
      }
    }
    return txt(flat);
  }
  if ($match[0]._tag === "None" && $match[1]._tag === "None") {
    const arms: Doc[] = map(
      (c: Ctor) => cat([hardline, withComments(ctx.notes, CTOR, c.span, txt(`| ${ctorText(c)}`))]),
      ctors,
    );
    return cat([txt(" ="), indent(cat(arms))]);
  }
  throw new Error("non-exhaustive match");
};
const exported: (isExported: boolean) => string = (isExported: boolean) =>
  isExported ? "export " : "";
const stmtD = (ctx: FmtCtx, unit: StmtUnit): Doc => {
  const $match = unit.stmt;
  if ($match._tag === "SImport" && $match.names.length === 0) {
    const { from } = $match as Extract<Stmt, { _tag: "SImport" }>;
    return txt(`import ${strLit(from)}`);
  }
  if ($match._tag === "SImport") {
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
  if ($match._tag === "SImportNs") {
    const { alias, from } = $match;
    return txt(`import * as ${alias.name} from ${strLit(from)}`);
  }
  if ($match._tag === "SType") {
    const { name, params, ctors, alias, aliasType, exported: isExported } = $match;
    const opaque: boolean =
      length(ctors) === 0 && _Option_isNone(alias) && _Option_isNone(aliasType);
    const head: string = `${exported(isExported)}${opaque ? "extern " : ""}${typeHeadText(name, params)}`;
    return cat([
      ..._Option_mapOr([] as Doc[], (tag: string) => [txt(tag), hardline], tagText(ctors)),
      txt(head),
      opaque ? txt("") : typeBodyD(ctx, head, ctors, alias, aliasType),
    ]);
  }
  if ($match._tag === "SExtern") {
    const {
      name,
      params,
      typeExpr: te,
      module,
      imported,
      hostWords: words,
      exported: isExported,
    } = $match;
    return txt(`${exported(isExported)}${externText(name, params, te, module, imported, words)}`);
  }
  if ($match._tag === "SError") {
    const { span: sp } = $match;
    return verbatim(_Str_slice(sp.start, sp.end, ctx.src));
  }
  if ($match._tag === "SExpr") {
    const { value } = $match;
    return exprD(ctx, value);
  }
  if ($match._tag === "SLet") {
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
  throw new Error("non-exhaustive match");
};
/**
 * Whether two newlines in `gap` have only blanks between them. Any run of blank
 * lines collapses to one; a doc comment is not blank, so `let a\n/// d\nlet b`
 * reads as adjacent.
 */
const hasBlankLine: (gap: string) => boolean = (gap: string) => {
  const $match = _Str_split("\n", gap);
  if ($match.length >= 1) {
    const [, ...rest] = $match;
    return _Array_some((l: string) => _Str_trim(l) === "", _Array_take(length(rest) - 1, rest));
  }
  return false;
};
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
): { kind: string; start: number; end: number }[] => [
  { kind: STMT, start: unit.span.start, end: unit.span.end },
  ...(hasCommentIn(comments, unit.span)
    ? marksIn(stmtD({ ...ctx, notes: markingNotes }, unit))
    : ([] as { kind: string; start: number; end: number }[])),
];
const programDoc$ = (
  ctx: FmtCtx,
  stmts: Stmt[],
  comments: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[],
): Doc => {
  const units: StmtUnit[] = unitsOf(stmts);
  const marks: { kind: string; start: number; end: number }[] = _Array_flatMap(
    (u: StmtUnit) => unitMarks(ctx, comments, u),
    units,
  );
  const [notes, tail] = attachComments(comments, marks, ctx.src);
  return (([parts, lastEnd]: [Doc[], Option<number>]) => {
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
        if (Number.isInteger(i) && i >= 0 && i < units.length) {
          {
            const $loopMatch = units[i];
            {
              const unit = $loopMatch;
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
          }
        } else {
          return _tuple(parts, prevEnd);
        }
      }
    })(),
  );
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
