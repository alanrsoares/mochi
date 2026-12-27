import type { LocTok } from "../lexer/lexer";
import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  SeqElem,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi, FormatHooks } from "./format-api";
import type { OperatorInfo } from "../ast/operators";
import type { StageErr } from "../compile/compile";
import type { FmtNames } from "./arity";
import type { FmtNotes } from "./comments";
import type { LetHead, Surface, TernaryArm } from "./surface";
import type { ListPart } from "./text";

/**
 * What the printers read. `comments` has every comment of the source, and
 * `notes` has the ones that print with each node.
 */
export type FmtCtx = {
  names: FmtNames;
  notes: FmtNotes;
  hooks: FormatHooks;
  comments: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[];
  src: string;
};
/**
 * How the last argument shapes the call.
 */
export type LastArg = { _tag: "LaLambda"; _0: boolean } | { _tag: "LaOther" };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_some,
  _Array_take,
  _Map_size,
  _Option_exists,
  _Option_isNone,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Str_join,
  _Str_slice,
  _curry,
  _push,
  _tuple,
  concat,
  eq,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isPatternParam } from "../ast/names";
import { FAST_PIPE_PREC, PIPE_PREC } from "../ast/operators";
import { exprSpan, patSpan, restOfBlock, typeSpan } from "../ast/spans";
import { annotOf } from "../ast/walk";
import {
  cat,
  endsInSuffix,
  flat,
  forcesBreak,
  group,
  hardline,
  indent,
  join,
  line,
  softline,
  txt,
} from "../doc/doc";
import { runFormatDocHooks, runFormatHooks } from "../extensions/extensions";
import { lex } from "../lexer/lexer";
import { escStrBody, strLit } from "../lexer/str-scan";
import * as Arity from "./arity";
import * as Comments from "./comments";
import {
  bracketAfter,
  bracketBefore,
  closingDocs,
  EXPR,
  FRONT,
  hasCommentIn,
  holeTexts,
  hasLead,
  hasNotes,
  parensAfter,
  withComments,
} from "./comments";
import * as Fmt from "./format-api";
import * as Forms from "./surface";
import { isCompound, isLoose, isOpenEnded, precOf, surfaceOf, unspan } from "./surface";
import {
  braced,
  bracedPartsD,
  bracketed,
  namePart,
  partsD,
  pattern,
  typeAfterD,
  typeD,
} from "./text";

const parenIf = (cond: boolean, d: Doc): Doc => (cond ? cat([txt("("), d, txt(")")]) : d);
/**
 * Plugin `format` hooks may rewrite a node before layout (ADR 0109), except
 * when a comment sits inside it: the rewrite would drop or duplicate it.
 */
const hooked = (ctx: FmtCtx, e: Expr): Expr =>
  length(ctx.hooks.rewrite) === 0 || hasCommentIn(ctx.comments, exprSpan(e))
    ? e
    : _Option_unwrapOr(e, runFormatHooks(ctx.hooks.rewrite, e));
const formOf = (ctx: FmtCtx, e: Expr): Surface => surfaceOf(ctx.names, hooked(ctx, e));
/**
 * `doc`, which prints `e`, with the comments of `e` around it.
 */
const noted = (ctx: FmtCtx, e: Expr, doc: Doc): Doc =>
  withComments(ctx.notes, EXPR, exprSpan(e), doc);
/**
 * Does `e` print with a comment above it? The source of `!(a == b)` starts before
 * `a`, so a comment above `a` is not one above the whole.
 */
const isLed = (ctx: FmtCtx, e: Expr): boolean => {
  const isFirstLed: () => boolean = () => {
    const $match = formOf(ctx, e);
    switch ($match._tag) {
      case "SfInfix": {
        const { _1: first } = $match;
        return isLed(ctx, first);
      }
      default: {
        return false;
      }
    }
  };
  return (
    hasLead(ctx.notes, EXPR, exprSpan(e)) || (_Map_size(ctx.notes.leading) > 0 && isFirstLed())
  );
};
const anyNoted = (ctx: FmtCtx, exprs: Expr[]): boolean =>
  _Array_some((e: Expr) => hasNotes(ctx.notes, EXPR, exprSpan(e)), exprs);
/**
 * The comments above the bracket `close`, the last one of `e`.
 */
const footD = (ctx: FmtCtx, close: string, e: Expr): Doc[] =>
  closingDocs(ctx.notes, close, exprSpan(e).end);
/**
 * An operand of an infix form, without its comments. An open-ended operand
 * always takes parentheses. Else precedence decides, and on the right EQUAL
 * precedence takes them too: every infix form here groups to the left.
 */
const operandD = (ctx: FmtCtx, e: Expr, prec: number, isRight: boolean): Doc => {
  const form: Surface = formOf(ctx, e);
  const looser: boolean = _Option_exists(
    (p: number) => (isRight ? p <= prec : p < prec),
    precOf(form),
  );
  return parenIf(isOpenEnded(form) || looser, bareD(ctx, e));
};
const stageD$ = (ctx: FmtCtx, e: Expr): Doc => {
  const loose: boolean = ((_v) =>
    typeof _v === "object" && _v._tag === "SfPipe"
      ? true
      : typeof _v === "object" && _v._tag === "SfFastPipe"
        ? true
        : ((form) => isOpenEnded(form))(_v))(formOf(ctx, e));
  return parenIf(loose, bareD(ctx, e));
};
/**
 * A stage of `>>` or `|>`, without its comments. It may be an operator, which
 * binds tighter than the pipe.
 */
const stageD: _Curry<[ctx: FmtCtx, e: Expr], Doc> = _curry(2, stageD$);
/**
 * The value of a call or a field access, without its comments. A record there
 * reads as a block.
 */
const targetD = (ctx: FmtCtx, e: Expr): Doc => {
  const isRecord: boolean = ((_v) =>
    typeof _v === "object" && _v._tag === "ERecord" ? true : false)(e);
  return parenIf(isRecord || isLoose(formOf(ctx, e)), bareD(ctx, e));
};
/**
 * `label`, then the value `e`. Only the value has a span, so a comment above the
 * label belongs to the value, and prints above the label.
 */
const labeledD = (ctx: FmtCtx, label: string, e: Expr): Doc =>
  noted(ctx, e, cat([txt(label), bareD(ctx, e)]));
/**
 * `doc`, which prints `e`, after `marker` on the same line. A comment above `e`
 * starts its own line: after the marker it would read as a comment on what the
 * marker follows, and move there on the next format. A comment that ends the
 * line of `marker` also puts `e` on a new line: the comment would print after the
 * first line of `e`.
 */
const afterD = (ctx: FmtCtx, marker: Doc, gap: string, e: Expr, doc: Doc): Doc =>
  isLed(ctx, e) || (_Map_size(ctx.notes.trailing) > 0 && endsInSuffix(marker))
    ? cat([marker, indent(cat([hardline, noted(ctx, e, doc)]))])
    : cat([marker, txt(gap), noted(ctx, e, doc)]);
/**
 * `firstD`, then each of `rest` after `marker`, on a line each if they overflow.
 * A comment on one of them prints above its marker.
 */
const chainD = (
  ctx: FmtCtx,
  marker: string,
  firstD: Doc,
  rest: Expr[],
  stage: (a: Expr) => Doc,
): Doc => {
  const restD: Doc[] = map(
    (e: Expr) => cat([line, noted(ctx, e, cat([txt(`${marker} `), stage(e)]))]),
    rest,
  );
  return group(cat([firstD, indent(cat(restD))]));
};
const infixD = (ctx: FmtCtx, op: OperatorInfo, first: Expr, rest: Expr[]): Doc => {
  const firstD: Doc = noted(ctx, first, operandD(ctx, first, op.prec, false));
  const operand: (a: Expr) => Doc = (e: Expr) => operandD(ctx, e, op.prec, true);
  return op.symbol === "++"
    ? chainD(ctx, op.symbol, firstD, rest, operand)
    : group(
        reduce(
          _curry(2, (before: Doc, e: Expr) =>
            afterD(ctx, cat([before, txt(` ${op.symbol}`)]), " ", e, operand(e)),
          ),
          firstD,
          rest,
        ),
      );
};
const sectionD = (ctx: FmtCtx, op: OperatorInfo, operand: Expr, opFirst: boolean): Doc => {
  const d: Doc = operandD(ctx, operand, op.prec, opFirst);
  return opFirst
    ? cat([afterD(ctx, txt(`(${op.symbol}`), " ", operand, d), txt(")")])
    : cat([txt("("), noted(ctx, operand, d), txt(` ${op.symbol})`)]);
};
/**
 * `f(~tone="amber")` — a labeled call is lowered to a record argument tagged
 * `origin: "labeled"` (ADR 0098 §2); print the labels back.
 */
const labeledArgD = (ctx: FmtCtx, f: Field): Doc => {
  const $match = f.value;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    if (name === f.name) {
      return labeledD(ctx, "~", f.value);
    }
  }
  return labeledD(ctx, `~${f.name}=`, f.value);
};
/**
 * The arguments as written, and whether one of them has a comment.
 */
const argDocs = (ctx: FmtCtx, args: Expr[], origin: Option<string>): [Doc[], boolean] => {
  const plain: (a: Expr[]) => Doc[] = (xs: Expr[]) => map((x: Expr) => exprD$(ctx, x), xs);
  const $match = _tuple(origin, _Array_get(length(args) - 1, args));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    $match[0].value === "labeled" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some" &&
    typeof $match[1].value === "object" &&
    $match[1].value._tag === "ERecord" &&
    typeof $match[1].value.spread === "object" &&
    $match[1].value.spread._tag === "None"
  ) {
    const [
      ,
      {
        value: { fields },
      },
    ] = $match as [
      Extract<[Option<string>, Option<Expr>][0], { _tag: "Some" }>,
      Extract<[Option<string>, Option<Expr>][1], { _tag: "Some" }> & {
        value: Extract<
          Extract<[Option<string>, Option<Expr>][1], { _tag: "Some" }>["value"],
          { _tag: "ERecord" }
        > & {
          spread: Extract<
            Extract<
              Extract<[Option<string>, Option<Expr>][1], { _tag: "Some" }>["value"],
              { _tag: "ERecord" }
            >["spread"],
            { _tag: "None" }
          >;
        };
      },
    ];
    const positional: Expr[] = _Array_take(length(args) - 1, args);
    return _tuple(
      _Array_concat(
        plain(positional),
        map((f: Field) => labeledArgD(ctx, f), fields),
      ),
      anyNoted(
        ctx,
        _Array_concat(
          positional,
          map((f: Field) => f.value, fields),
        ),
      ),
    );
  }
  return _tuple(plain(args), anyNoted(ctx, args));
};
const LaLambda = (_0: boolean): LastArg => ({ _tag: "LaLambda", _0 });
const LaOther: LastArg = { _tag: "LaOther" };
const lastArgOf = (ctx: FmtCtx, args: Expr[]): LastArg => {
  const $match = _Array_get(length(args) - 1, args);
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ELambda"
  ) {
    const {
      value: { body },
    } = $match as Extract<Option<Expr>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ELambda" }>;
    };
    return LaLambda(hasBraces(ctx, body));
  }
  return LaOther as LastArg;
};
const hasBraces = (ctx: FmtCtx, body: Expr): boolean => {
  const $match = body;
  switch ($match._tag) {
    case "EMatch": {
      return true;
    }
    case "ELoop": {
      return true;
    }
    default: {
      const $match$ = formOf(ctx, body);
      switch ($match$._tag) {
        case "SfDo": {
          return true;
        }
        default: {
          return false;
        }
      }
    }
  }
};
const callD = (
  ctx: FmtCtx,
  fnD: Doc,
  args: Expr[],
  origin: Option<string>,
  asCallee: boolean,
  foot: Doc[],
): Doc => {
  const [docs, isNoted] = argDocs(ctx, args, origin);
  const ownLines: () => Doc = () => cat([fnD, bracketed("(", ")", docs, foot)]);
  if (isNoted || length(foot) > 0) {
    return ownLines();
  } else {
    const $match = args;
    if ($match.length === 1 && typeof $match[0] === "object" && $match[0]._tag === "ETuple") {
      return group(cat([fnD, txt("("), ...docs, txt(")")]));
    }
    const $match$ = lastArgOf(ctx, args);
    switch ($match$._tag) {
      case "LaOther": {
        return ownLines();
      }
      case "LaLambda": {
        const { _0: braces } = $match$;
        return group(
          cat([
            fnD,
            txt("("),
            join(txt(", "), docs),
            braces || !asCallee ? txt(")") : cat([softline, txt(")")]),
          ]),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};
/**
 * A callee, without its comments. One that is itself a plain call lays out as
 * a call; any other origin is a plugin's, which lays its own calls out.
 */
const calleeD = (ctx: FmtCtx, e: Expr): Doc => {
  const $match = formOf(ctx, e);
  if (typeof $match === "object" && $match._tag === "SfCall") {
    const { _0: fn, _1: args, _2: origin } = $match;
    if (origin._tag === "None" || eq(origin, Some("labeled") as Option<string>)) {
      return callD(ctx, noted(ctx, fn, calleeD(ctx, fn)), args, origin, true, footD(ctx, ")", e));
    }
  }
  {
    const node: Expr = hooked(ctx, e);
    const $match$ = node;
    if (
      typeof $match$ === "object" &&
      $match$._tag === "EField" &&
      typeof $match$.target === "object" &&
      $match$.target._tag === "ERef"
    ) {
      const {
        target: { name: alias },
        name,
      } = $match$ as Extract<Expr, { _tag: "EField" }> & {
        target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
      };
      return _Option_unwrapOr(txt(`${alias}.${name}`), pluginD(ctx, node));
    }
    return targetD(ctx, e);
  }
};
const typedD$ = (ctx: FmtCtx, head: Doc, colon: string, annot: Option<TypeExpr>): Doc => {
  const $match = annot;
  switch ($match._tag) {
    case "Some": {
      const { value: te } = $match;
      return typeAfterD(ctx.notes, cat([head, txt(colon)]), te);
    }
    case "None": {
      return head;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `head` and the type after it, if any. `colon` comes between them.
 */
export const typedD: _Curry<[ctx: FmtCtx, head: Doc, colon: string, annot: Option<TypeExpr>], Doc> =
  _curry(4, typedD$);
const nameParts = (names: string[], spans: SpanAt[]): ListPart[] => {
  const $match = _tuple(names, spans);
  if ($match[0].length >= 1 && $match[1].length >= 1) {
    const [[name, ...rest], [sp, ...after]] = $match;
    return _Array_prepend(namePart(name, sp), nameParts(rest, after));
  }
  return map((name: string) => ({ spans: [] as SpanAt[], doc: txt(name) }), names);
};
/**
 * Where the last of `spans` ends; 0 for a parameter that the compiler made.
 */
export const endOfLast: (spans: SpanAt[]) => number = (spans: SpanAt[]) =>
  _Option_mapOr(0, (sp: SpanAt) => sp.end, _Array_get(length(spans) - 1, spans));
/**
 * What a parameter binds, without its type or its default.
 */
const binderD = (ctx: FmtCtx, p: LamParam, spans: SpanAt[]): Doc => {
  const end: () => number = () => bracketAfter(ctx.notes, endOfLast(spans));
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return txt(name);
    }
    case "LPTuple": {
      const { names } = $match;
      return partsD(ctx.notes, "(", ")", nameParts(names, spans), end());
    }
    case "LPRecord": {
      const { fields: names } = $match;
      return bracedPartsD(ctx.notes, nameParts(names, spans), end());
    }
    case "LPLabeled": {
      const { name, optional } = $match;
      return txt(`~${name}${optional ? "?" : ""}`);
    }
    case "LPSpanned": {
      const { param: inner, nameSpans: own } = $match;
      return binderD(ctx, inner, own);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const defaultOf: (p: LamParam) => Option<Expr> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
        const { defaultValue: value } = $loopMatch;
        return value;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<Expr>;
    }
  }
};
/**
 * The places of a parameter: the whole of it, and its last part, which a
 * comment after the `:` or the `=` comes before.
 */
const paramSpans = (ctx: FmtCtx, p: LamParam): SpanAt[] => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "LPSpanned" && $match.nameSpans.length >= 1) {
    const {
      param: shape,
      nameSpans: [first, ...rest],
    } = $match as Extract<LamParam, { _tag: "LPSpanned" }>;
    const isPattern: boolean = isPatternParam(shape);
    const start: number = isPattern
      ? bracketBefore(ctx.comments, ctx.src, first.start)
      : first.start;
    const last: Option<SpanAt> = ((_v) =>
      typeof _v[0] === "object" && _v[0]._tag === "Some"
        ? (([{ value }]) => Some(exprSpan(value)) as Option<SpanAt>)(
            _v as [
              Extract<[Option<Expr>, Option<TypeExpr>][0], { _tag: "Some" }>,
              [Option<Expr>, Option<TypeExpr>][1],
            ],
          )
        : typeof _v[0] === "object" &&
            _v[0]._tag === "None" &&
            typeof _v[1] === "object" &&
            _v[1]._tag === "Some"
          ? (([, { value: te }]) => Some(typeSpan(te)) as Option<SpanAt>)(
              _v as [
                Extract<[Option<Expr>, Option<TypeExpr>][0], { _tag: "None" }>,
                Extract<[Option<Expr>, Option<TypeExpr>][1], { _tag: "Some" }>,
              ],
            )
          : (None as Option<SpanAt>))(_tuple(defaultOf(shape), annotOf(shape)));
    const $match$ = last;
    switch ($match$._tag) {
      case "Some": {
        const { value: sp } = $match$;
        return [sp, { start: start, end: sp.end }];
      }
      case "None": {
        return [
          {
            start: start,
            end: isPattern ? bracketAfter(ctx.notes, endOfLast([first, ...rest])) : first.end,
          },
        ];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  return [] as SpanAt[];
};
const paramPart = (ctx: FmtCtx, p: LamParam): ListPart => {
  const typeDocs: Doc[] = _Option_match(
    annotOf(p),
    () => [] as Doc[],
    (te) => [txt(": "), typeD(ctx.notes, te)],
  );
  const valueDocs: Doc[] = _Option_match(
    defaultOf(p),
    () => [] as Doc[],
    (value) => [txt(` = ${flat(exprD$(ctx, value))}`)],
  );
  return {
    spans: ctx.notes.src === "" ? ([] as SpanAt[]) : paramSpans(ctx, p),
    doc: cat([binderD(ctx, p, [] as SpanAt[]), ...typeDocs, ...valueDocs]),
  };
};
/**
 * A lone un-annotated name drops its parens (`x => …`); a comment on it,
 * annotations and every other shape keep them (`(x: number) => …`,
 * `(a, b) => …`, `({ x }) => …`).
 */
const paramsD = (ctx: FmtCtx, ps: LamParam[]): Doc => {
  const parts: ListPart[] = map((p: LamParam) => paramPart(ctx, p), ps);
  const last: number = _Option_mapOr(
    0,
    (part: ListPart) => endOfLast(part.spans),
    _Array_get(length(parts) - 1, parts),
  );
  const listed: Doc = partsD(ctx.notes, "(", ")", parts, parensAfter(ctx.notes, last));
  const $match = map(unspan, ps);
  if (
    $match.length === 1 &&
    typeof $match[0] === "object" &&
    $match[0]._tag === "LPName" &&
    typeof $match[0].annot === "object" &&
    $match[0].annot._tag === "None"
  ) {
    const [{ name }] = $match as [
      Extract<LamParam[][number], { _tag: "LPName" }> & {
        annot: Extract<Extract<LamParam[][number], { _tag: "LPName" }>["annot"], { _tag: "None" }>;
      },
    ];
    if (!ctx.notes.marking && !forcesBreak(listed)) {
      return txt(name);
    }
  }
  return listed;
};
const letHeadD = (ctx: FmtCtx, head: LetHead): Doc => {
  const $match = head;
  switch ($match._tag) {
    case "LhName": {
      const { _0: name, _1: annot } = $match;
      return typedD$(ctx, txt(`let ${name}`), " :", annot);
    }
    case "LhPattern": {
      const { _0: p } = $match;
      return typedD$(ctx, cat([txt("let "), binderD(ctx, p, [] as SpanAt[])]), " :", annotOf(p));
    }
    case "LhBind": {
      const { _0: monad, _1: p } = $match;
      return typedD$(
        ctx,
        cat([txt(`let${monad === "Task" ? "!" : "?"} `), binderD(ctx, p, [] as SpanAt[])]),
        ":",
        annotOf(p),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `let x = v` and then `end`, which comes before a comment that ends the
 * value's line.
 */
const bindD = (ctx: FmtCtx, head: LetHead, value: Expr, end: string): Doc => {
  const valueD: Doc = cat([bareD(ctx, value), txt(end)]);
  return afterD(ctx, cat([letHeadD(ctx, head), txt(" =")]), " ", value, valueD);
};
/**
 * `let x = v in body`; when it overflows, `in` stays at the end of the value
 * line. A chain of `let … in let … in …` stays left-aligned, but a terminal
 * non-let body indents under `in` so a ternary branch's payload looks bound.
 */
const letD = (ctx: FmtCtx, head: LetHead, value: Expr, body: Expr): Doc => {
  const rest: Doc = cat([line, exprD$(ctx, body)]);
  const chained: boolean = ((_v) => (typeof _v === "object" && _v._tag === "SfLet" ? true : false))(
    formOf(ctx, body),
  );
  return group(cat([bindD(ctx, head, value, " in"), chained ? rest : indent(rest)]));
};
const stmtsD = (ctx: FmtCtx, exprs: Expr[]): Doc =>
  join(
    cat([txt(";"), hardline]),
    map((x: Expr) => stmtD(ctx, x), exprs),
  );
/**
 * `let x = v;` and the statements that see `x` (ADR 0272), or an expression.
 */
const stmtD = (ctx: FmtCtx, e: Expr): Doc => {
  const $match = formOf(ctx, e);
  switch ($match._tag) {
    case "SfLet": {
      const { _0: head, _1: value, _2: body } = $match;
      const $match$ = restOfBlock(body);
      switch ($match$._tag) {
        case "Some": {
          const { value: rest } = $match$;
          return noted(ctx, e, cat([bindD(ctx, head, value, ";"), hardline, stmtsD(ctx, rest)]));
        }
        case "None": {
          return exprD$(ctx, e);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return exprD$(ctx, e);
    }
  }
};
/**
 * The block `e`, of the statements `exprs`.
 */
const doBlockD = (ctx: FmtCtx, e: Expr, exprs: Expr[]): Doc => {
  const body: Doc[] = [hardline, stmtsD(ctx, exprs), ...footD(ctx, "}", e)];
  return cat([txt("{"), indent(cat(body)), hardline, txt("}")]);
};
/**
 * After `=>`, the parser reads `{` as a block only when it finds a `;` there, so
 * a block with one expression keeps its `do`: `n => { n }` is a record.
 */
const needsDo: (exprs: Expr[]) => boolean = (exprs: Expr[]) => {
  const $match = exprs;
  if ($match.length === 1) {
    const [only] = $match;
    return _Option_isNone(restOfBlock(only));
  }
  return false;
};
const lambdaD = (ctx: FmtCtx, params: LamParam[], body: Expr): Doc => {
  const head: Doc = cat([paramsD(ctx, params), txt(" =>")]);
  const sp: SpanAt = exprSpan(body);
  const commented: (a: Doc) => Doc = (doc: Doc) => withComments(ctx.notes, EXPR, sp, doc);
  const below: () => Doc = () =>
    cat([head, group(indent(cat([line, commented(bareD(ctx, body))])))]);
  if (hasLead(ctx.notes, EXPR, sp)) {
    return below();
  } else {
    const $match = body;
    switch ($match._tag) {
      case "EMatch": {
        return cat([head, txt(" "), exprD$(ctx, body)]);
      }
      default: {
        const $match$ = formOf(ctx, body);
        switch ($match$._tag) {
          case "SfDo": {
            const { _0: exprs } = $match$;
            return cat([
              head,
              txt(needsDo(exprs) ? " do " : " "),
              commented(doBlockD(ctx, body, exprs)),
            ]);
          }
          default: {
            return below();
          }
        }
      }
    }
  }
};
/**
 * `"…${x}…"` (ADR 0023) — holes render flat. The body is escaped per part, so it
 * wraps in quotes directly rather than through `strLit`.
 */
const interpText = (ctx: FmtCtx, parts: InterpPart[], sp: SpanAt): string =>
  (([texts, ,]: [string[], string[]]) => concat(concat('"', _Str_join("", texts)), '"'))(
    parts.reduce(
      ([texts, holes]: [string[], string[]], p: InterpPart) => {
        const $match = p;
        switch ($match._tag) {
          case "IPLit": {
            const { value } = $match;
            return _tuple(_push(texts, escStrBody(value)), holes);
          }
          case "IPExpr": {
            const { expr: x } = $match;
            const hole: string = holeText(
              _Option_unwrapOr("", _Array_get(0, holes)),
              flat(exprD$(ctx, x)),
            );
            return _tuple(
              _push(texts, concat(concat(concat("$", "{"), hole), "}")),
              _Array_drop(1, holes),
            );
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
      _tuple([] as string[], holeTexts(ctx.src, sp)),
    ),
  );
/**
 * Do the two texts have the same tokens? A text that does not lex has none.
 */
const sameTokens = (a: string, b: string): boolean => {
  const $match = _tuple(lex(a), lex(b));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Ok" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Ok"
  ) {
    const [{ value: xs }, { value: ys }] = $match as [
      Extract<[Result<LocTok[], StageErr>, Result<LocTok[], StageErr>][0], { _tag: "Ok" }>,
      Extract<[Result<LocTok[], StageErr>, Result<LocTok[], StageErr>][1], { _tag: "Ok" }>,
    ];
    return eq(
      map((t: LocTok) => t.tok, xs),
      map((t: LocTok) => t.tok, ys),
    );
  }
  return false;
};
/**
 * A hole that prints as `text`. `source` is what it was: a hole is on one line, so one
 * with a comment stays as it was. If a codemod changed the code in it, the comments come
 * first.
 */
const holeText = (source: string, text: string): string => {
  const $match = Comments.collectComments(source, [] as SpanAt[]);
  if ($match.length === 0) {
    return text;
  }
  {
    if (sameTokens(source, text)) {
      return source;
    }
  }
  {
    const notes = $match;
    return _Str_join("\n", [
      ...map(
        (c: { text: string; start: number; end: number; blankAfter: boolean; trailing: boolean }) =>
          c.text,
        notes,
      ),
      text,
    ]);
  }
};
/**
 * A ternary's condition, without its comments.
 */
const condD = (ctx: FmtCtx, c: Expr): Doc => {
  const loose: boolean = ((_v) =>
    typeof _v === "object" && _v._tag === "SfTernary"
      ? true
      : typeof _v === "object" && _v._tag === "SfLet"
        ? true
        : false)(formOf(ctx, c));
  return parenIf(loose, bareD(ctx, c));
};
/**
 * Inline when it fits; else `cond` / `? then` / `: cond` / `? then` / `: else`
 * at one indent — a flat chain, not a nested pyramid.
 */
const ternaryD = (ctx: FmtCtx, first: TernaryArm, rest: TernaryArm[], otherwise: Expr): Doc => {
  const branch: (a: string, b: Expr) => Doc[] = (marker: string, e: Expr) => [
    line,
    afterD(ctx, txt(marker), " ", e, bareD(ctx, e)),
  ];
  const arms: Doc[] = _Array_flatMap(
    (a: TernaryArm) => [
      line,
      afterD(ctx, txt(":"), " ", a.cond, condD(ctx, a.cond)),
      ...branch("?", a.thenE),
    ],
    rest,
  );
  return group(
    cat([
      noted(ctx, first.cond, condD(ctx, first.cond)),
      indent(cat([...branch("?", first.thenE), ...arms, ...branch(":", otherwise)])),
    ]),
  );
};
const endsInLet = (ctx: FmtCtx, e: Expr): boolean => {
  const $match = formOf(ctx, e);
  switch ($match._tag) {
    case "SfLet": {
      return true;
    }
    case "SfTernary": {
      const { _2: last } = $match;
      return endsInLet(ctx, last);
    }
    default: {
      return false;
    }
  }
};
const matchArmD = (ctx: FmtCtx, a: MatchArm): Doc => {
  const guard: string = _Option_match(
    a.guard,
    () => "",
    (g) => ` when ${flat(parenIf(endsInLet(ctx, g), exprD$(ctx, g)))}`,
  );
  const gap: Doc = isLed(ctx, a.body) ? hardline : txt(" ");
  return withComments(
    ctx.notes,
    FRONT,
    patSpan(a.pattern),
    cat([txt(`| ${pattern(a.pattern)}${guard} =>`), indent(cat([gap, exprD$(ctx, a.body)]))]),
  );
};
/**
 * Inline `switch s { | A => x | _ => y }` when it fits, else one arm per line.
 * A multi-line arm body nests one level past the arm's `|`, so its own lines
 * never align with the parent's arms.
 */
const matchD = (ctx: FmtCtx, scrutinee: Expr, arms: MatchArm[], foot: Doc[]): Doc =>
  group(
    cat([
      txt(`switch ${flat(exprD$(ctx, scrutinee))} {`),
      indent(cat([...map((a: MatchArm) => cat([line, matchArmD(ctx, a)]), arms), ...foot])),
      line,
      txt("}"),
    ]),
  );
/**
 * `loop (acc = 0, i = 0) { body }` (ADR 0056) — inline when it fits, else the
 * body indents on its own lines, brace layout matching `switch`.
 */
const loopD = (ctx: FmtCtx, params: LoopParam[], body: Expr, foot: Doc[]): Doc => {
  const inits: Doc[] = map((p: LoopParam) => labeledD(ctx, `${p.name} = `, p.init), params);
  const exprs: Expr[] = map((p: LoopParam) => p.init, params);
  const end: number = parensAfter(ctx.notes, endOfLast(map(exprSpan, exprs)));
  const headFoot: Doc[] = closingDocs(ctx.notes, ")", end);
  const header: Doc =
    anyNoted(ctx, exprs) || length(headFoot) > 0
      ? bracketed("loop (", ") {", inits, headFoot)
      : cat([txt("loop ("), join(txt(", "), inits), txt(") {")]);
  return group(cat([header, indent(cat([line, exprD$(ctx, body), ...foot])), line, txt("}")]));
};
/**
 * `{ x }` when the value is a same-name ref, else `{ x: e }` (ADR 0068).
 */
const recordFieldD = (ctx: FmtCtx, f: Field): Doc => {
  const $match = f.value;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    if (name === f.name) {
      return exprD$(ctx, f.value);
    }
  }
  return labeledD(ctx, `${f.name}: `, f.value);
};
const spreadD = (ctx: FmtCtx, e: Expr): Doc => labeledD(ctx, "...", e);
const recordD = (ctx: FmtCtx, fields: Field[], spread: Option<Expr>, foot: Doc[]): Doc => {
  const fieldDocs: Doc[] = map((f: Field) => recordFieldD(ctx, f), fields);
  return braced(
    "{",
    "}",
    _Option_match(
      spread,
      () => fieldDocs,
      (s) => _Array_prepend(spreadD(ctx, s), fieldDocs),
    ),
    foot,
  );
};
const elemsD = (ctx: FmtCtx, elements: SeqElem[]): Doc[] =>
  map((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: e } = $match;
        return exprD$(ctx, e);
      }
      case "SESpread": {
        const { expr: e } = $match;
        return spreadD(ctx, e);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elements);
const entryD = (ctx: FmtCtx, x: MapEntry): Doc =>
  afterD(ctx, cat([exprD$(ctx, x.key), txt(":")]), " ", x.value, bareD(ctx, x.value));
const nodeD = (ctx: FmtCtx, e: Expr): Doc => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { raw } = $match;
      return txt(raw);
    }
    case "EUnit": {
      return txt("()");
    }
    case "EBool": {
      const { value } = $match;
      return txt(show(value));
    }
    case "EStr": {
      const { value } = $match;
      return txt(strLit(value));
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return txt(interpText(ctx, parts, sp));
    }
    case "ERef": {
      const { name } = $match;
      return txt(name);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return recordD(ctx, fields, spread, footD(ctx, "}", e));
    }
    case "EField": {
      const { target, name } = $match;
      return cat([noted(ctx, target, targetD(ctx, target)), txt(`.${name}`)]);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return matchD(ctx, scrutinee, arms, footD(ctx, "}", e));
    }
    case "ELoop": {
      const { params, body } = $match;
      return loopD(ctx, params, body, footD(ctx, "}", e));
    }
    case "ERecur": {
      const { args } = $match;
      return cat([
        txt("recur"),
        bracketed(
          "(",
          ")",
          map((x: Expr) => exprD$(ctx, x), args),
          footD(ctx, ")", e),
        ),
      ]);
    }
    case "ETuple": {
      const { elements } = $match;
      return bracketed(
        "(",
        ")",
        map((x: Expr) => exprD$(ctx, x), elements),
        footD(ctx, ")", e),
      );
    }
    case "EArr": {
      const { elements } = $match;
      return bracketed("[", "]", elemsD(ctx, elements), footD(ctx, "]", e));
    }
    case "EList": {
      const { elements } = $match;
      return bracketed("@{", "}", elemsD(ctx, elements), footD(ctx, "}", e));
    }
    case "ESet": {
      const { elements } = $match;
      return bracketed("#{", "}", elemsD(ctx, elements), footD(ctx, "}", e));
    }
    case "EMap": {
      const { entries } = $match;
      return braced(
        "#{",
        "}",
        map((x: MapEntry) => entryD(ctx, x), entries),
        footD(ctx, "}", e),
      );
    }
    default: {
      return txt("");
    }
  }
};
const formD = (ctx: FmtCtx, e: Expr, form: Surface): Doc => {
  const $match = form;
  switch ($match._tag) {
    case "SfInfix": {
      const { _0: op, _1: first, _2: rest } = $match;
      return infixD(ctx, op, first, rest);
    }
    case "SfPrefix": {
      const { _0: symbol, _1: operand } = $match;
      const d: Doc = parenIf(isCompound(formOf(ctx, operand)), bareD(ctx, operand));
      return afterD(ctx, txt(symbol), "", operand, d);
    }
    case "SfSection": {
      const { _0: op, _1: operand, _2: opFirst } = $match;
      return sectionD(ctx, op, operand, opFirst);
    }
    case "SfCompose": {
      const { _0: first, _1: rest } = $match;
      const firstD: Doc = noted(ctx, first, stageD$(ctx, first));
      return chainD(ctx, ">>", firstD, rest, stageD(ctx));
    }
    case "SfPipe": {
      const { _0: first, _1: stages } = $match;
      const firstD: Doc = noted(ctx, first, operandD(ctx, first, PIPE_PREC, false));
      return chainD(ctx, "|>", firstD, stages, stageD(ctx));
    }
    case "SfFastPipe": {
      const { _0: left, _1: fn, _2: args, _3: origin } = $match;
      const leftD: Doc = noted(ctx, left, operandD(ctx, left, FAST_PIPE_PREC, false));
      return cat([
        leftD,
        txt("->"),
        callD(ctx, calleeD(ctx, fn), args, origin, false, footD(ctx, ")", e)),
      ]);
    }
    case "SfLet": {
      const { _0: head, _1: value, _2: body } = $match;
      return letD(ctx, head, value, body);
    }
    case "SfDo": {
      const { _0: exprs } = $match;
      return cat([txt("do "), doBlockD(ctx, e, exprs)]);
    }
    case "SfTernary": {
      const { _0: first, _1: rest, _2: otherwise } = $match;
      return ternaryD(ctx, first, rest, otherwise);
    }
    case "SfLambda": {
      const { _0: params, _1: body } = $match;
      return lambdaD(ctx, params, body);
    }
    case "SfCall": {
      const { _0: fn, _1: args, _2: origin } = $match;
      return callD(ctx, noted(ctx, fn, calleeD(ctx, fn)), args, origin, false, footD(ctx, ")", e));
    }
    case "SfNode": {
      return nodeD(ctx, e);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * What a `formatDoc` hook is handed: the printers here, bound to `ctx`.
 */
const formatApi: (ctx: FmtCtx) => FormatApi = (ctx: FmtCtx) => ({
  exprD: (e: Expr) => exprD$(ctx, e),
  memberD: (e: Expr) => noted(ctx, e, targetD(ctx, e)),
  flat: flat,
  strLit: strLit,
  sourceText: _curry(2, (start: number, end: number) => _Str_slice(start, end, ctx.src)),
  commented: (e: Expr) => isLed(ctx, e) || hasNotes(ctx.notes, EXPR, exprSpan(e)),
});
/**
 * How a plugin lays `node` out, if one does.
 */
const pluginD = (ctx: FmtCtx, node: Expr): Option<Doc> =>
  length(ctx.hooks.layout) === 0
    ? (None as Option<Doc>)
    : runFormatDocHooks(ctx.hooks.layout, node, formatApi(ctx));
/**
 * An expression without its own comments. Every path sees the hooks; a
 * `formatDoc` hook sees the node after any `format` rewrite.
 */
const bareD = (ctx: FmtCtx, e: Expr): Doc => {
  const node: Expr = hooked(ctx, e);
  const $match = pluginD(ctx, node);
  switch ($match._tag) {
    case "Some": {
      const { value: doc } = $match;
      return doc;
    }
    case "None": {
      return formD(ctx, node, surfaceOf(ctx.names, node));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const exprD$ = (ctx: FmtCtx, e: Expr): Doc =>
  withComments(ctx.notes, EXPR, exprSpan(e), bareD(ctx, e));
/**
 * An expression and its comments.
 */
export const exprD: _Curry<[ctx: FmtCtx, e: Expr], Doc> = _curry(2, exprD$);
const assignD$ = (ctx: FmtCtx, head: Doc, e: Expr): Doc => afterD(ctx, head, " ", e, bareD(ctx, e));
/**
 * `head`, then the value `e` on the same line, or below a comment above `e`.
 */
export const assignD: _Curry<[ctx: FmtCtx, head: Doc, e: Expr], Doc> = _curry(3, assignD$);
