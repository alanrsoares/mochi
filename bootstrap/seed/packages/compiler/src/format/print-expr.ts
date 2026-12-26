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
import type { FmtNames } from "./arity";
import type { FmtNotes } from "./comments";
import type { LetHead, Surface, TernaryArm } from "./surface";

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

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_some,
  _Array_take,
  _List_concat,
  _Option_exists,
  _Option_isNone,
  _Option_match,
  _Option_unwrapOr,
  _Str_join,
  _Str_slice,
  _curry,
  _keyOf,
  _list,
  _tuple,
  concat,
  eq,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { FAST_PIPE_PREC, PIPE_PREC } from "../ast/operators";
import { showTypeExpr } from "../ast/show-type-expr";
import { exprSpan, restOfBlock } from "../ast/spans";
import { cat, flat, group, hardline, indent, join, line, softline, txt } from "../doc/doc";
import { runFormatDocHooks, runFormatHooks } from "../extensions/extensions";
import { escStrBody, strLit } from "../lexer/str-scan";
import * as Arity from "./arity";
import * as Comments from "./comments";
import { EXPR, hasCommentIn, hasLead, hasNotes, withComments } from "./comments";
import * as Fmt from "./format-api";
import * as Forms from "./surface";
import {
  bodySurfaceOf,
  isCompound,
  isLoose,
  isOpenEnded,
  precOf,
  surfaceOf,
  unspan,
} from "./surface";
import { braced, bracketed, commaJoin, pattern } from "./text";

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
const isLed = (ctx: FmtCtx, e: Expr): boolean => hasLead(ctx.notes, EXPR, exprSpan(e));
const anyLed = (ctx: FmtCtx, exprs: Expr[]): boolean =>
  _Array_some((e: Expr) => isLed(ctx, e), exprs);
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
  return parenIf(isOpenEnded(form) || looser, bareD(ctx, e, false));
};
const stageD$ = (ctx: FmtCtx, e: Expr): Doc => {
  const loose: boolean = ((_v) =>
    _v._tag === "SfPipe"
      ? true
      : _v._tag === "SfFastPipe"
        ? true
        : ((form) => isOpenEnded(form))(_v))(formOf(ctx, e));
  return parenIf(loose, bareD(ctx, e, false));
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
  const isRecord: boolean = ((_v) => (_v._tag === "ERecord" ? true : false))(e);
  return parenIf(isRecord || isLoose(formOf(ctx, e)), bareD(ctx, e, false));
};
/**
 * `label`, then the value `e`. Only the value has a span, so a comment above the
 * label belongs to the value, and prints above the label.
 */
const labeledD = (ctx: FmtCtx, label: string, e: Expr): Doc =>
  noted(ctx, e, cat([txt(label), bareD(ctx, e, false)]));
/**
 * `doc`, which prints `e`, after `marker` on the same line. A comment above `e`
 * starts its own line: after the marker it would read as a comment on what the
 * marker follows, and move there on the next format.
 */
const afterD = (ctx: FmtCtx, marker: string, gap: string, e: Expr, doc: Doc): Doc =>
  isLed(ctx, e)
    ? cat([txt(marker), indent(cat([hardline, noted(ctx, e, doc)]))])
    : cat([txt(`${marker}${gap}`), noted(ctx, e, doc)]);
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
        cat([firstD, ...map((e: Expr) => afterD(ctx, ` ${op.symbol}`, " ", e, operand(e)), rest)]),
      );
};
const sectionD = (ctx: FmtCtx, op: OperatorInfo, operand: Expr, opFirst: boolean): Doc => {
  const d: Doc = operandD(ctx, operand, op.prec, opFirst);
  return opFirst
    ? cat([afterD(ctx, `(${op.symbol}`, " ", operand, d), txt(")")])
    : cat([txt("("), noted(ctx, operand, d), txt(` ${op.symbol})`)]);
};
/**
 * `f(~tone="amber")` — a labeled call is lowered to a record argument tagged
 * `origin: "labeled"` (ADR 0098 §2); print the labels back.
 */
const labeledArgD = (ctx: FmtCtx, f: Field): Doc => {
  const $match = f.value;
  if ($match._tag === "ERef") {
    const { name } = $match;
    if (name === f.name) {
      return labeledD(ctx, "~", f.value);
    }
  }
  return labeledD(ctx, `~${f.name}=`, f.value);
};
/**
 * The arguments as written, and whether a comment leads one of them.
 */
const argDocs = (ctx: FmtCtx, args: Expr[], origin: Option<string>): [Doc[], boolean] => {
  const plain: (a: Expr[]) => Doc[] = (xs: Expr[]) => map((x: Expr) => exprD$(ctx, x), xs);
  const $match = _tuple(origin, _Array_get(length(args) - 1, args));
  if (
    $match[0]._tag === "Some" &&
    $match[0].value === "labeled" &&
    $match[1]._tag === "Some" &&
    $match[1].value._tag === "ERecord" &&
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
      anyLed(
        ctx,
        _Array_concat(
          positional,
          map((f: Field) => f.value, fields),
        ),
      ),
    );
  }
  return _tuple(plain(args), anyLed(ctx, args));
};
const LaLambda = (_0: boolean): LastArg => ({ _tag: "LaLambda", _0 });
const LaOther: LastArg = { _tag: "LaOther" };
/**
 * A lambda that contracts to a partial call prints as a call, so it is not one.
 */
const lastArgOf = (ctx: FmtCtx, args: Expr[]): LastArg => {
  const $match = _Array_get(length(args) - 1, args);
  switch ($match._tag) {
    case "Some": {
      const { value: last } = $match;
      const $match$ = last;
      switch ($match$._tag) {
        case "ELambda": {
          const { body } = $match$;
          const $match$$ = formOf(ctx, last);
          switch ($match$$._tag) {
            case "SfCall": {
              return LaOther as LastArg;
            }
            default: {
              return LaLambda(hasBraces(ctx, body));
            }
          }
        }
        default: {
          return LaOther as LastArg;
        }
      }
    }
    case "None": {
      return LaOther as LastArg;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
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
): Doc => {
  const [docs, led] = argDocs(ctx, args, origin);
  const ownLines: () => Doc = () => cat([fnD, bracketed("(", ")", docs)]);
  if (led) {
    return ownLines();
  } else {
    const $match = args;
    if ($match.length === 1 && $match[0]._tag === "ETuple") {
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
  if ($match._tag === "SfCall") {
    const { _0: fn, _1: args, _2: origin } = $match;
    if (origin._tag === "None" || eq(origin, Some("labeled") as Option<string>)) {
      return callD(ctx, noted(ctx, fn, calleeD(ctx, fn)), args, origin, true);
    }
  }
  return targetD(ctx, e);
};
const annotText = (sep: string, annot: Option<TypeExpr>): string => {
  const $match = annot;
  switch ($match._tag) {
    case "Some": {
      const { value: te } = $match;
      return `${sep}${showTypeExpr(te)}`;
    }
    case "None": {
      return "";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const paramText = (ctx: FmtCtx, p: LamParam): string => paramTextWith(ctx, ": ", p);
const paramTextWith = (ctx: FmtCtx, sep: string, p: LamParam): string => {
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name, annot } = $match;
      return `${name}${annotText(sep, annot)}`;
    }
    case "LPTuple": {
      const { names, annot } = $match;
      return `(${_Str_join(", ", names)})${annotText(sep, annot)}`;
    }
    case "LPRecord": {
      const { fields, annot } = $match;
      return `{ ${_Str_join(", ", fields)} }${annotText(sep, annot)}`;
    }
    case "LPLabeled": {
      const { name, annot, optional, defaultValue: dflt } = $match;
      const value: string = _Option_match(
        dflt,
        () => "",
        (d) => ` = ${flat(exprD$(ctx, d))}`,
      );
      return `~${name}${optional ? "?" : ""}${annotText(sep, annot)}${value}`;
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramTextWith(ctx, sep, inner);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A lone un-annotated name drops its parens (`x => …`); annotations and every
 * other shape keep them (`(x: number) => …`, `(a, b) => …`, `({ x }) => …`).
 */
const paramsText = (ctx: FmtCtx, ps: LamParam[]): string => {
  const $match = map(unspan, ps);
  if ($match.length === 1 && $match[0]._tag === "LPName" && $match[0].annot._tag === "None") {
    const [{ name }] = $match as [
      Extract<LamParam[][number], { _tag: "LPName" }> & {
        annot: Extract<Extract<LamParam[][number], { _tag: "LPName" }>["annot"], { _tag: "None" }>;
      },
    ];
    return name;
  }
  {
    const shapes = $match;
    return `(${commaJoin((p: LamParam) => paramText(ctx, p), shapes)})`;
  }
};
const letHeadText = (ctx: FmtCtx, head: LetHead): string => {
  const $match = head;
  switch ($match._tag) {
    case "LhName": {
      const { _0: name, _1: annot } = $match;
      return `let ${name}${annotText(" : ", annot)}`;
    }
    case "LhPattern": {
      const { _0: p } = $match;
      return `let ${paramTextWith(ctx, " : ", p)}`;
    }
    case "LhBind": {
      const { _0: monad, _1: p } = $match;
      return `let${monad === "Task" ? "!" : "?"} ${paramText(ctx, p)}`;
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
  const valueD: Doc = cat([bareD(ctx, value, false), txt(end)]);
  return afterD(ctx, `${letHeadText(ctx, head)} =`, " ", value, valueD);
};
/**
 * `let x = v in body`; when it overflows, `in` stays at the end of the value
 * line. A chain of `let … in let … in …` stays left-aligned, but a terminal
 * non-let body indents under `in` so a ternary branch's payload looks bound.
 */
const letD = (ctx: FmtCtx, head: LetHead, value: Expr, body: Expr): Doc => {
  const rest: Doc = cat([line, exprD$(ctx, body)]);
  const chained: boolean = ((_v) => (_v._tag === "SfLet" ? true : false))(formOf(ctx, body));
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
const doBlockD = (ctx: FmtCtx, exprs: Expr[]): Doc =>
  cat([txt("{"), indent(cat([hardline, stmtsD(ctx, exprs)])), hardline, txt("}")]);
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
  const head: string = `${paramsText(ctx, params)} =>`;
  const sp: SpanAt = exprSpan(body);
  const commented: (a: Doc) => Doc = (doc: Doc) => withComments(ctx.notes, EXPR, sp, doc);
  const below: () => Doc = () =>
    group(cat([txt(head), indent(cat([line, commented(bareD(ctx, body, true))]))]));
  if (hasLead(ctx.notes, EXPR, sp)) {
    return below();
  } else {
    const $match = body;
    switch ($match._tag) {
      case "EMatch": {
        return cat([txt(`${head} `), exprD$(ctx, body)]);
      }
      default: {
        const $match$ = formOf(ctx, body);
        switch ($match$._tag) {
          case "SfDo": {
            const { _0: exprs } = $match$;
            return cat([
              txt(needsDo(exprs) ? `${head} do ` : `${head} `),
              commented(doBlockD(ctx, exprs)),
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
const interpText = (ctx: FmtCtx, parts: InterpPart[]): string => {
  const texts: string[] = map((p: InterpPart) => {
    const $match = p;
    switch ($match._tag) {
      case "IPLit": {
        const { value } = $match;
        return escStrBody(value);
      }
      case "IPExpr": {
        const { expr: x } = $match;
        return concat(concat(concat("$", "{"), flat(exprD$(ctx, x))), "}");
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, parts);
  return concat(concat('"', _Str_join("", texts)), '"');
};
/**
 * A ternary's condition, without its comments.
 */
const condD = (ctx: FmtCtx, c: Expr): Doc => {
  const loose: boolean = ((_v) =>
    _v._tag === "SfTernary" ? true : _v._tag === "SfLet" ? true : false)(formOf(ctx, c));
  return parenIf(loose, bareD(ctx, c, false));
};
/**
 * Inline when it fits; else `cond` / `? then` / `: cond` / `? then` / `: else`
 * at one indent — a flat chain, not a nested pyramid.
 */
const ternaryD = (ctx: FmtCtx, first: TernaryArm, rest: TernaryArm[], otherwise: Expr): Doc => {
  const branch: (a: string, b: Expr) => Doc[] = (marker: string, e: Expr) => [
    line,
    afterD(ctx, marker, " ", e, bareD(ctx, e, false)),
  ];
  const arms: Doc[] = _Array_flatMap(
    (a: TernaryArm) => [
      line,
      afterD(ctx, ":", " ", a.cond, condD(ctx, a.cond)),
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
  return cat([txt(`| ${pattern(a.pattern)}${guard} =>`), indent(cat([gap, exprD$(ctx, a.body)]))]);
};
/**
 * Inline `switch s { | A => x | _ => y }` when it fits, else one arm per line.
 * A multi-line arm body nests one level past the arm's `|`, so its own lines
 * never align with the parent's arms.
 */
const matchD = (ctx: FmtCtx, scrutinee: Expr, arms: MatchArm[]): Doc =>
  group(
    cat([
      txt(`switch ${flat(exprD$(ctx, scrutinee))} {`),
      indent(cat(map((a: MatchArm) => cat([line, matchArmD(ctx, a)]), arms))),
      line,
      txt("}"),
    ]),
  );
/**
 * `loop (acc = 0, i = 0) { body }` (ADR 0056) — inline when it fits, else the
 * body indents on its own lines, brace layout matching `switch`.
 */
const loopD = (ctx: FmtCtx, params: LoopParam[], body: Expr): Doc => {
  const inits: Doc[] = map((p: LoopParam) => labeledD(ctx, `${p.name} = `, p.init), params);
  const header: Doc = anyLed(
    ctx,
    map((p: LoopParam) => p.init, params),
  )
    ? bracketed("loop (", ") {", inits)
    : cat([txt("loop ("), join(txt(", "), inits), txt(") {")]);
  return group(cat([header, indent(cat([line, exprD$(ctx, body)])), line, txt("}")]));
};
/**
 * `{ x }` when the value is a same-name ref, else `{ x: e }` (ADR 0068).
 */
const recordFieldD = (ctx: FmtCtx, f: Field): Doc => {
  const $match = f.value;
  if ($match._tag === "ERef") {
    const { name } = $match;
    if (name === f.name) {
      return exprD$(ctx, f.value);
    }
  }
  return labeledD(ctx, `${f.name}: `, f.value);
};
const spreadD = (ctx: FmtCtx, e: Expr): Doc => cat([txt("..."), exprD$(ctx, e)]);
const recordD = (ctx: FmtCtx, fields: Field[], spread: Option<Expr>): Doc => {
  const fieldDocs: Doc[] = map((f: Field) => recordFieldD(ctx, f), fields);
  return braced(
    "{",
    "}",
    _Option_match(
      spread,
      () => fieldDocs,
      (s) => _Array_prepend(spreadD(ctx, s), fieldDocs),
    ),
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
  cat([exprD$(ctx, x.key), afterD(ctx, ":", " ", x.value, bareD(ctx, x.value, false))]);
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
      const { parts } = $match;
      return txt(interpText(ctx, parts));
    }
    case "ERef": {
      const { name } = $match;
      return txt(name);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return recordD(ctx, fields, spread);
    }
    case "EField": {
      const { target, name } = $match;
      return cat([noted(ctx, target, targetD(ctx, target)), txt(`.${name}`)]);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return matchD(ctx, scrutinee, arms);
    }
    case "ELoop": {
      const { params, body } = $match;
      return loopD(ctx, params, body);
    }
    case "ERecur": {
      const { args } = $match;
      return cat([
        txt("recur"),
        bracketed(
          "(",
          ")",
          map((x: Expr) => exprD$(ctx, x), args),
        ),
      ]);
    }
    case "ETuple": {
      const { elements } = $match;
      return bracketed(
        "(",
        ")",
        map((x: Expr) => exprD$(ctx, x), elements),
      );
    }
    case "EArr": {
      const { elements } = $match;
      return bracketed("[", "]", elemsD(ctx, elements));
    }
    case "EList": {
      const { elements } = $match;
      return bracketed("@{", "}", elemsD(ctx, elements));
    }
    case "ESet": {
      const { elements } = $match;
      return bracketed("#{", "}", elemsD(ctx, elements));
    }
    case "EMap": {
      const { entries } = $match;
      return braced(
        "#{",
        "}",
        map((x: MapEntry) => entryD(ctx, x), entries),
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
      const d: Doc = parenIf(isCompound(formOf(ctx, operand)), bareD(ctx, operand, false));
      return afterD(ctx, symbol, "", operand, d);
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
      return cat([leftD, txt("->"), callD(ctx, calleeD(ctx, fn), args, origin, false)]);
    }
    case "SfLet": {
      const { _0: head, _1: value, _2: body } = $match;
      return letD(ctx, head, value, body);
    }
    case "SfDo": {
      const { _0: exprs } = $match;
      return cat([txt("do "), doBlockD(ctx, exprs)]);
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
      return callD(ctx, noted(ctx, fn, calleeD(ctx, fn)), args, origin, false);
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
  commented: (e: Expr) => hasNotes(ctx.notes, EXPR, exprSpan(e)),
});
/**
 * An expression without its own comments. Every path sees the hooks; a
 * `formatDoc` hook sees the node after any `format` rewrite.
 */
const bareD = (ctx: FmtCtx, e: Expr, isBody: boolean): Doc => {
  const node: Expr = hooked(ctx, e);
  const $match =
    length(ctx.hooks.layout) === 0
      ? (None as Option<Doc>)
      : runFormatDocHooks(ctx.hooks.layout, node, formatApi(ctx));
  switch ($match._tag) {
    case "Some": {
      const { value: doc } = $match;
      return doc;
    }
    case "None": {
      return formD(ctx, node, isBody ? bodySurfaceOf(ctx.names, node) : surfaceOf(ctx.names, node));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const exprD$ = (ctx: FmtCtx, e: Expr): Doc =>
  withComments(ctx.notes, EXPR, exprSpan(e), bareD(ctx, e, false));
/**
 * An expression and its comments.
 */
export const exprD: _Curry<[ctx: FmtCtx, e: Expr], Doc> = _curry(2, exprD$);
const assignD$ = (ctx: FmtCtx, head: string, e: Expr): Doc =>
  afterD(ctx, head, " ", e, bareD(ctx, e, false));
/**
 * `head`, then the value `e` on the same line, or below a comment above `e`.
 */
export const assignD: _Curry<[ctx: FmtCtx, head: string, e: Expr], Doc> = _curry(3, assignD$);
