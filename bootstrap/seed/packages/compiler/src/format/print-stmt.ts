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
export type StmtUnit = { stmt: Stmt; fields: Name[]; span: SpanAt };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Array_mapIndexed,
  _Array_some,
  _Array_take,
  _Option_isNone,
  _Option_mapOr,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_trim,
  _curry,
  _done,
  _recur,
  _tuple,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isInner } from "../ast/names";
import { showTypeExpr } from "../ast/show-type-expr";
import { typeSpan } from "../ast/spans";
import { cat, group, hardline, indent, join, marksIn, txt, verbatim, WIDTH } from "../doc/doc";
import { strLit } from "../lexer/str-scan";
import * as Comments from "./comments";
import {
  attachComments,
  bracketAfter,
  closingDocs,
  CTOR,
  hasCommentIn,
  hasNotes,
  ITEM,
  markingNotes,
  noNotes,
  startWithLead,
  STMT,
  withComments,
} from "./comments";
import * as Print from "./print-expr";
import { assignD, endOfLast, exprD, typedD } from "./print-expr";
import {
  aliasFieldPart,
  braced,
  bracedPartsD,
  ctorD,
  externD,
  namePart,
  needsParens,
  parens,
  partD,
  startsBare,
  synonymD,
  tagText,
  typeD,
  typeHeadText,
} from "./text";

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
            const fields: Name[] = ((_v) =>
              typeof _v === "object" && _v._tag === "SLet" && (({ name }) => isInner(name))(_v)
                ? (({ name }) => destructured(stmts, i + 1, name))(_v)
                : ([] as Name[]))(stmt);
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
const destructured = (stmts: Stmt[], from: number, tmp: string): Name[] => {
  let i: number = from;
  let names: Name[] = [] as Name[];
  while (true) {
    const _step = ((_v) =>
      typeof _v === "object" &&
      _v._tag === "Some" &&
      typeof _v.value === "object" &&
      _v.value._tag === "SLet" &&
      typeof _v.value.value === "object" &&
      _v.value.value._tag === "EField" &&
      typeof _v.value.value.target === "object" &&
      _v.value.value.target._tag === "ERef" &&
      (({
        value: {
          name,
          nameSpan: span,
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
              nameSpan: span,
              value: {
                target: { name: target },
                name: field,
              },
            },
          }) => _recur(i + 1, _Array_append({ name: name, span: span }, names)))(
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
 * `head` is the text before it, and `end` is where the statement ends. A union
 * that is too long, or that has a comment, has one member on each line.
 */
const typeBodyD = (
  ctx: FmtCtx,
  head: string,
  ctors: Ctor[],
  alias: Option<AliasField[]>,
  aliasType: Option<TypeExpr>,
  end: number,
): Doc => {
  const $match = _tuple(alias, aliasType);
  if (typeof $match[0] === "object" && $match[0]._tag === "Some") {
    const [{ value: fields }] = $match as [
      Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "Some" }>,
      [Option<AliasField[]>, Option<TypeExpr>][1],
    ];
    return cat([
      txt(`${head} = `),
      braced(
        "{",
        "}",
        map((f: AliasField) => partD(ctx.notes, aliasFieldPart(ctx.notes, f)), fields),
        closingDocs(ctx.notes, "}", end),
      ),
    ]);
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "None" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some"
  ) {
    const [, { value: te }] = $match as [
      Extract<[Option<AliasField[]>, Option<TypeExpr>][0], { _tag: "None" }>,
      Extract<[Option<AliasField[]>, Option<TypeExpr>][1], { _tag: "Some" }>,
    ];
    const $match$ = te;
    if (typeof $match$ === "object" && $match$._tag === "TyUnion") {
      if (breaksUnion(ctx, head, te)) {
        return cat([
          txt(`${head} =`),
          indent(
            cat(
              _Array_mapIndexed(
                _curry(2, (m: TypeExpr, i: number) => cat([hardline, memberD(ctx, m, i === 0)])),
                membersOf(te),
              ),
            ),
          ),
        ]);
      }
    }
    return synonymD(ctx.notes, txt(`${head} =`), te);
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "None" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "None"
  ) {
    const arms: Doc[] = map(
      (c: Ctor) =>
        cat([
          hardline,
          withComments(ctx.notes, CTOR, c.span, cat([txt("| "), ctorD(ctx.notes, c)])),
        ]),
      ctors,
    );
    return cat([txt(`${head} =`), indent(cat(arms))]);
  }
  throw new Error("non-exhaustive match");
};
const breaksUnion = (ctx: FmtCtx, head: string, te: TypeExpr): boolean => {
  const isNoted: (a: TypeExpr) => boolean = (m: TypeExpr) => hasNotes(ctx.notes, ITEM, typeSpan(m));
  return (
    ctx.notes.marking ||
    _Array_some(isNoted, membersOf(te)) ||
    _Str_length(`${head} = ${showTypeExpr(te)}`) + (needsParens(te) ? 2 : 0) > WIDTH
  );
};
/**
 * A member of a union, on a line of its own.
 */
const memberD = (ctx: FmtCtx, te: TypeExpr, isFirst: boolean): Doc => {
  const text: Doc = ((_v) =>
    typeof _v === "object" && _v._tag === "TyArrow"
      ? parens(typeD(ctx.notes, te))
      : isFirst && startsBare(te)
        ? parens(typeD(ctx.notes, te))
        : typeD(ctx.notes, te))(te);
  return partD(ctx.notes, { spans: [typeSpan(te)], doc: cat([txt("| "), text]) });
};
const exported: (isExported: boolean) => string = (isExported: boolean) =>
  isExported ? "export " : "";
const stmtD = (ctx: FmtCtx, unit: StmtUnit): Doc => {
  const $match = unit.stmt;
  if (typeof $match === "object" && $match._tag === "SImport" && $match.names.length === 0) {
    const { from } = $match as Extract<Stmt, { _tag: "SImport" }>;
    return txt(`import ${strLit(from)}`);
  }
  if (typeof $match === "object" && $match._tag === "SImport") {
    const { names, from } = $match;
    return group(
      cat([
        txt("import "),
        braced(
          "{",
          "}",
          map((n: Name) => partD(ctx.notes, namePart(n.name, n.span)), names),
          closingDocs(ctx.notes, "}", afterNames(ctx, names)),
        ),
        txt(` from ${strLit(from)}`),
      ]),
    );
  }
  if (typeof $match === "object" && $match._tag === "SImportNs") {
    const { alias, from } = $match;
    return txt(`import * as ${alias.name} from ${strLit(from)}`);
  }
  if (typeof $match === "object" && $match._tag === "SType") {
    const { name, params, ctors, alias, aliasType, exported: isExported, span: sp } = $match;
    const opaque: boolean =
      length(ctors) === 0 && _Option_isNone(alias) && _Option_isNone(aliasType);
    const head: string = `${exported(isExported)}${opaque ? "extern " : ""}${typeHeadText(name, params)}`;
    return cat([
      ..._Option_mapOr([] as Doc[], (tag: string) => [txt(tag), hardline], tagText(ctors)),
      opaque ? txt(head) : typeBodyD(ctx, head, ctors, alias, aliasType, sp.end),
    ]);
  }
  if (typeof $match === "object" && $match._tag === "SExtern") {
    const {
      name,
      params,
      typeExpr: te,
      module,
      imported,
      hostWords: words,
      exported: isExported,
    } = $match;
    return externD(ctx.notes, exported(isExported), name, params, te, module, imported, words);
  }
  if (typeof $match === "object" && $match._tag === "SError") {
    const { span: sp } = $match;
    return verbatim(_Str_slice(sp.start, sp.end, ctx.src));
  }
  if (typeof $match === "object" && $match._tag === "SExpr") {
    const { value } = $match;
    return exprD(ctx, value);
  }
  if (typeof $match === "object" && $match._tag === "SLet") {
    const { name, annot, value, exported: isExported } = $match;
    const lead: string = `${exported(isExported)}let `;
    const head: Doc = isInner(name)
      ? cat([
          txt(lead),
          bracedPartsD(
            ctx.notes,
            map((f: Name) => namePart(f.name, f.span), unit.fields),
            afterNames(ctx, unit.fields),
          ),
        ])
      : typedD(ctx, txt(`${lead}${name}`), " :", annot);
    return assignD(ctx, cat([head, txt(" =")]), value);
  }
  throw new Error("non-exhaustive match");
};
/**
 * Where the bracket after the last of `names` ends.
 */
const afterNames = (ctx: FmtCtx, names: Name[]): number =>
  bracketAfter(ctx.notes, endOfLast(map((n: Name) => n.span, names)));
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
    ? marksIn(stmtD({ ...ctx, notes: markingNotes(ctx.src) }, unit))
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
