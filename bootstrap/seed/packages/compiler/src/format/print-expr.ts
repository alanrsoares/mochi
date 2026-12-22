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
import type { FormatApi } from "./format-api";
import type { OperatorInfo } from "../ast/operators";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_take,
  _List_concat,
  _Option_isNone,
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _Str_join,
  _Str_slice,
  _Str_startsWith,
  _curry,
  _keyOf,
  _list,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { FAST_PIPE_PREC, NEQ, operatorOf, PIPE_PREC } from "../ast/operators";
import { showTypeExpr } from "../ast/show-type-expr";
import { exprSpan } from "../ast/spans";
import { cat, flat, group, hardline, indent, join, line, softline, txt } from "../doc/doc";
import { runFormatDocHooks, runFormatHooks } from "../extensions/extensions";
import { calleeArity, etaCalleeArity } from "./arity";
import * as Comments from "./comments";
import { EXPR, hasLead, leadingDocs, trailingDocs, withComments } from "./comments";
import { braced, bracketed, commaJoin, escStrBody, pattern, strLit, unspan } from "./text";
const parenIf = (cond: boolean, d: Doc): Doc => (cond ? cat([txt("("), d, txt(")")]) : d);
/**
 * A callee / operand needs parens when dropping them would reparse to a
 * different tree: an open-ended form binds looser than application, and a
 * nested pipe would re-associate.
 */
const loosePrefix = (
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
  e: Expr,
): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "EPipe": {
      return true;
    }
    default: {
      return isOpenEnded(cts, e);
    }
  }
};
/**
 * Values whose evaluation is observationally the same once or per call —
 * lifting one out of a lambda cannot change how often it runs.
 */
const isInert: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        return true;
      }
      if ($loopMatch._tag === "ENum") {
        return true;
      }
      if ($loopMatch._tag === "EBool") {
        return true;
      }
      if ($loopMatch._tag === "EStr") {
        return true;
      }
      if ($loopMatch._tag === "EUnit") {
        return true;
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        e = target;
        continue;
      }
      return false;
    }
  }
};
const mentionsRef = (e: Expr, name: string): boolean => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name: n } = $loopMatch;
        return n === name;
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        const $recur0 = target;
        const $recur1 = name;
        e = $recur0;
        name = $recur1;
        continue;
      }
      return false;
    }
  }
};
const isLambdaExpr: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * False when the lambda prints as a section, which brings its own parens, or
 * eta-contracts to a partial: that prints as a call, which needs none. Keeping
 * this in step with `lambdaD` is what makes the layout a fixpoint (ADR 0091).
 */
const printsAsLambda = (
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
  e: Expr,
): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return (
        _Option_isNone(sectionParts(params, body)) &&
        (cts.etaSkip || _Option_isNone(etaPartial(cts, params, body)))
      );
    }
    default: {
      return false;
    }
  }
};
/**
 * Forced parens for an infix operand: a lambda, a ternary or a `let … in`
 * extends as far right as it can, so it would swallow what follows. A pipe is
 * NOT here — it carries a precedence of its own.
 */
const isOpenEnded = (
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
  e: Expr,
): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ETernary": {
      return true;
    }
    default: {
      return printsAsLet(e) || printsAsLambda(cts, e);
    }
  }
};
const binOpFor = (fn: Expr, args: Expr[]): Option<OperatorInfo> =>
  ((_v) =>
    _v[0]._tag === "ERef" && _v[1].length === 2
      ? (([{ name }]) => operatorOf(name))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
        )
      : (None as Option<OperatorInfo>))(_tuple(fn, args));
const binOpOf: (e: Expr) => Option<OperatorInfo> = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args } = $match;
      return binOpFor(fn, args);
    }
    default: {
      return None as Option<OperatorInfo>;
    }
  }
};
const unaryOpOf: (name: string) => Option<string> = (name: string) =>
  ((_v) =>
    _v === "not"
      ? (Some("!") as Option<string>)
      : _v === "negate"
        ? (Some("-") as Option<string>)
        : (None as Option<string>))(name);
const pipePrecOf: (e: Expr) => Option<number> = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EPipe": {
      const { fast } = $match;
      return Some(fast ? FAST_PIPE_PREC : PIPE_PREC) as Option<number>;
    }
    default: {
      return None as Option<number>;
    }
  }
};
/**
 * `!=` desugars to `not(eq(a, b))`, and an explicit `!(a == b)` desugars to the
 * exact same shape — so folding either back to `!=` is a deliberate (lossy)
 * simplification, in the same spirit as the composition re-fold.
 */
const neqFor = (fn: Expr, args: Expr[]): Option<[Expr, Expr]> =>
  ((_v) =>
    _v[0]._tag === "ERef" &&
    _v[0].name === "not" &&
    _v[1].length === 1 &&
    _v[1][0]._tag === "ECall" &&
    _v[1][0].fn._tag === "ERef" &&
    _v[1][0].fn.name === "eq" &&
    _v[1][0].args.length === 2
      ? (([
          ,
          [
            {
              args: [l, r],
            },
          ],
        ]) => Some(_tuple(l, r)) as Option<[Expr, Expr]>)(
          _v as [
            Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
            [
              Extract<[Expr, Expr[]][1][number], { _tag: "ECall" }> & {
                fn: Extract<
                  Extract<[Expr, Expr[]][1][number], { _tag: "ECall" }>["fn"],
                  { _tag: "ERef" }
                >;
              },
            ],
          ],
        )
      : (None as Option<[Expr, Expr]>))(_tuple(fn, args));
const neqOperands: (e: Expr) => Option<[Expr, Expr]> = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args } = $match;
      return neqFor(fn, args);
    }
    default: {
      return None as Option<[Expr, Expr]>;
    }
  }
};
const infixPrec: (e: Expr) => Option<number> = (e: Expr) =>
  _Option_match(
    pipePrecOf(e),
    () =>
      _Option_match(
        binOpOf(e),
        () =>
          _Option_match(
            neqOperands(e),
            () => None as Option<number>,
            () => Some(NEQ.prec) as Option<number>,
          ),
        (info) => Some(info.prec) as Option<number>,
      ),
    (p) => Some(p) as Option<number>,
  );
/**
 * An operand of an infix operator. An open-ended form always parenthesizes;
 * otherwise precedence decides, with the right operand also parenthesizing at
 * EQUAL precedence, since every infix operator here is left-associative.
 */
const binOperandD = (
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
  e: Expr,
  parentPrec: number,
  isRight: boolean,
): Doc =>
  isOpenEnded(cts, e)
    ? cat([txt("("), exprD$(cts, e), txt(")")])
    : _Option_match(
        infixPrec(e),
        () => exprD$(cts, e),
        (prec) => parenIf(isRight ? prec <= parentPrec : prec < parentPrec, exprD$(cts, e)),
      );
/**
 * A pipe's left operand parenthesizes when dropping the parens would reparse:
 * a looser infix (`(a ++ b)->f`), a nested pipe, or an open-ended form.
 */
const pipeLeftD = (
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
  e: Expr,
  parentPrec: number,
): Doc =>
  isOpenEnded(cts, e)
    ? cat([txt("("), exprD$(cts, e), txt(")")])
    : _Option_match(
        infixPrec(e),
        () => exprD$(cts, e),
        (prec) => parenIf(prec < parentPrec, exprD$(cts, e)),
      );
/**
 * `++` is left-associative (`concat(concat(a, b), c)`); flatten it like `|>` so
 * a long string build breaks one segment per line instead of overflowing.
 */
const concatSegmentsFrom = (e: Expr, acc: Expr[]): Expr[] =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.fn.name === "concat" && _v.args.length === 2
      ? (({ args: [l, r] }) => concatSegmentsFrom(l, _Array_prepend(r, acc)))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _Array_prepend(e, acc))(e);
const concatD = (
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
  prec: number,
  l: Expr,
  r: Expr,
): Doc =>
  ((_v) =>
    _v.length === 0
      ? txt("")
      : _v.length >= 1
        ? (([head, ...rest]) =>
            group(
              cat([
                binOperandD(cts, head, prec, false),
                indent(
                  cat(
                    map(
                      (s: Expr) => cat([line, txt("++ "), binOperandD(cts, s, prec, true)]),
                      rest,
                    ),
                  ),
                ),
              ]),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(concatSegmentsFrom(l, [r]));
const binaryD = (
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
  fn: Expr,
  args: Expr[],
): Option<Doc> =>
  ((_v) =>
    _v._tag === "Some"
      ? (({ value: [l, r] }) =>
          Some(
            group(
              cat([
                binOperandD(cts, l, NEQ.prec, false),
                txt(" != "),
                binOperandD(cts, r, NEQ.prec, true),
              ]),
            ),
          ) as Option<Doc>)(_v as Extract<Option<[Expr, Expr]>, { _tag: "Some" }>)
      : _v._tag === "None"
        ? _Option_match(
            binOpFor(fn, args),
            () => None as Option<Doc>,
            (info) =>
              ((_v) =>
                _v.length === 2
                  ? (([l, r]) =>
                      info.symbol === "++"
                        ? (Some(concatD(cts, info.prec, l, r)) as Option<Doc>)
                        : (Some(
                            group(
                              cat([
                                binOperandD(cts, l, info.prec, false),
                                txt(` ${info.symbol} `),
                                binOperandD(cts, r, info.prec, true),
                              ]),
                            ),
                          ) as Option<Doc>))(_v)
                  : (None as Option<Doc>))(args),
          )
        : (() => {
            throw new Error("non-exhaustive match");
          })())(neqFor(fn, args));
/**
 * `not(x)` → `!x`, `negate(x)` → `-x`. Unary binds tighter than every infix
 * operator (its operand parses at atom level), so an operator-shaped operand
 * always needs parens regardless of precedence.
 */
const unaryD = (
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
  fn: Expr,
  args: Expr[],
): Option<Doc> =>
  ((_v) =>
    _v[0]._tag === "ERef" && _v[1].length === 1
      ? (([{ name }, [operand]]) =>
          _Option_match(
            unaryOpOf(name),
            () => None as Option<Doc>,
            (symbol) => {
              const forced: boolean =
                loosePrefix(cts, operand) ||
                _Option_isSome(binOpOf(operand)) ||
                _Option_isSome(neqOperands(operand));
              return Some(cat([txt(symbol), parenIf(forced, exprD$(cts, operand))])) as Option<Doc>;
            },
          ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]])
      : (None as Option<Doc>))(_tuple(fn, args));
/**
 * `x => f(a, x)` -> `f(a)` when that is a clean refactor (ADR 0091): `f` is a
 * prelude or namespace builtin, the eta argument saturates the last slot, the
 * prefix args are inert (so lifting them out of the lambda cannot change how
 * often they run), and `x` is free in neither `f` nor the prefix. A `$`-prefixed
 * param belongs to sections / compose, and an annotation is load-bearing.
 */
const etaPartial = (
  ctx: {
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
  params: LamParam[],
  body: Expr,
): Option<Expr> =>
  ((_v) =>
    _v.length === 1
      ? (([only]) =>
          ((_v) =>
            _v._tag === "LPName" && _v.annot._tag === "None"
              ? (({ name }) =>
                  _Str_startsWith("$", name)
                    ? (None as Option<Expr>)
                    : ((_v) =>
                        _v._tag === "ECall"
                          ? ((flat: Expr) =>
                              ((_v) =>
                                _v._tag === "ECall" && _v.origin._tag === "None"
                                  ? (({ fn, args, span: sp }) =>
                                      ((n: number) =>
                                        n === 0
                                          ? (None as Option<Expr>)
                                          : ((_v) =>
                                              _v._tag === "Some" && _v.value._tag === "ERef"
                                                ? (({ value: { name: lastName } }) =>
                                                    lastName !== name
                                                      ? (None as Option<Expr>)
                                                      : ((prefix: Expr[]) =>
                                                          isInert(fn) &&
                                                          allInert(prefix) &&
                                                          !mentionsRef(fn, name) &&
                                                          !anyMentions(prefix, name)
                                                            ? _Option_match(
                                                                etaCalleeArity(ctx, fn),
                                                                () => None as Option<Expr>,
                                                                (arity) =>
                                                                  n === arity
                                                                    ? (Some(
                                                                        Ast.ECall(
                                                                          fn,
                                                                          prefix,
                                                                          None as Option<string>,
                                                                          sp,
                                                                        ),
                                                                      ) as Option<Expr>)
                                                                    : (None as Option<Expr>),
                                                              )
                                                            : (None as Option<Expr>))(
                                                          _Array_take(n - 1, args),
                                                        ))(
                                                    _v as Extract<
                                                      Option<Expr>,
                                                      { _tag: "Some" }
                                                    > & {
                                                      value: Extract<
                                                        Extract<
                                                          Option<Expr>,
                                                          { _tag: "Some" }
                                                        >["value"],
                                                        { _tag: "ERef" }
                                                      >;
                                                    },
                                                  )
                                                : (None as Option<Expr>))(_Array_get(n - 1, args)))(
                                        length(args),
                                      ))(
                                      _v as Extract<Expr, { _tag: "ECall" }> & {
                                        origin: Extract<
                                          Extract<Expr, { _tag: "ECall" }>["origin"],
                                          { _tag: "None" }
                                        >;
                                      },
                                    )
                                  : (None as Option<Expr>))(flat))(
                              _Option_match(
                                flattenCallSpine(ctx, body),
                                () => body,
                                (f) => f,
                              ),
                            )
                          : (None as Option<Expr>))(body))(
                  _v as Extract<LamParam, { _tag: "LPName" }> & {
                    annot: Extract<
                      Extract<LamParam, { _tag: "LPName" }>["annot"],
                      { _tag: "None" }
                    >;
                  },
                )
              : (None as Option<Expr>))(unspan(only)))(_v)
      : (None as Option<Expr>))(params);
const allInert: (args: Expr[]) => boolean = (args: Expr[]) =>
  length(filter((a: Expr) => !isInert(a), args)) === 0;
const anyMentions = (args: Expr[], name: string): boolean =>
  length(filter((a: Expr) => mentionsRef(a, name), args)) > 0;
/**
 * `f(a)(b)` -> `f(a, b)` when `f`'s flat arity is known (ADR 0065): both lower
 * to one `_curry`-wrapped flat function, so every grouping of the same
 * arguments is the same call and the flat one is canonical. Purely syntactic.
 *
 * Bails on anything it cannot see through: an unknown callee, a sugar-provenance
 * call, a nullary group (`f()(x)` passes `unit`, which merging would drop), and
 * over-application past the known arity, where the extra groups apply the RESULT.
 */
const spineGroups = (e: Expr, acc: Expr[][]): Option<[Expr, Expr[][]]> =>
  ((_v) =>
    _v._tag === "ECall" && _v.origin._tag === "Some"
      ? (None as Option<[Expr, Expr[][]]>)
      : _v._tag === "ECall" && _v.origin._tag === "None"
        ? (({ fn, args }) => spineGroups(fn, _Array_prepend(args, acc)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
        : (Some(_tuple(e, acc)) as Option<[Expr, Expr[][]]>))(e);
const flattenCallSpine = (
  ctx: {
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
  e: Expr,
): Option<Expr> =>
  ((_v) =>
    _v._tag === "None"
      ? (None as Option<Expr>)
      : _v._tag === "Some"
        ? (({ value: [head, groups] }) =>
            (([callee, allGroups]: [Expr, Expr[][]]) =>
              length(allGroups) < 2 || anyEmptyGroup(allGroups)
                ? (None as Option<Expr>)
                : _Option_match(
                    calleeArity(ctx, callee),
                    () => None as Option<Expr>,
                    (arity) => {
                      const args: Expr[] = _Array_flatMap((g: Expr[]) => g, allGroups);
                      return length(args) > arity || anyUnit(args)
                        ? (None as Option<Expr>)
                        : (Some(
                            Ast.ECall(callee, args, None as Option<string>, exprSpan(e)),
                          ) as Option<Expr>);
                    },
                  ))(
              ((_v) =>
                _v._tag === "ELambda"
                  ? (({ params, body: lbody }) =>
                      ((_v) =>
                        _v._tag === "Some" && _v.value._tag === "ECall"
                          ? (({ value: { fn: efn, args: eargs } }) =>
                              _tuple(efn, _Array_prepend(eargs, groups)))(
                              _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                                value: Extract<
                                  Extract<Option<Expr>, { _tag: "Some" }>["value"],
                                  { _tag: "ECall" }
                                >;
                              },
                            )
                          : _tuple(head, groups))(etaPartial(ctx, params, lbody)))(_v)
                  : _tuple(head, groups))(head),
            ))(_v as Extract<Option<[Expr, Expr[][]]>, { _tag: "Some" }>)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(spineGroups(e, [] as Expr[][]));
const anyEmptyGroup: <A>(groups: A[][]) => boolean = <A>(groups: A[][]) =>
  length(filter((g: A[]) => length(g) === 0, groups)) > 0;
const anyUnit: (args: Expr[]) => boolean = (args: Expr[]) =>
  length(
    filter((a: Expr) => {
      const $match = a;
      switch ($match._tag) {
        case "EUnit": {
          return true;
        }
        default: {
          return false;
        }
      }
    }, args),
  ) > 0;
/**
 * `($s) => op($s, y)` → `(op y)` (right section); `($s) => op(x, $s)` →
 * `(x op)` (left section) — mirrors parser.mochi's section productions.
 */
const isSectionParam: (p: LamParam) => boolean = (p: LamParam) =>
  ((_v) => (_v._tag === "LPName" && _v.name === "$s" ? true : false))(unspan(p));
const isRef = (e: Expr, name: string): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n } = $match;
      return n === name;
    }
    default: {
      return false;
    }
  }
};
const sectionInfix: (body: Expr) => Option<[OperatorInfo, Expr, Expr]> = (body: Expr) =>
  ((_v) =>
    _v._tag === "Some"
      ? (({ value: [l, r] }) => Some(_tuple(NEQ, l, r)) as Option<[OperatorInfo, Expr, Expr]>)(
          _v as Extract<Option<[Expr, Expr]>, { _tag: "Some" }>,
        )
      : _v._tag === "None"
        ? _Option_match(
            binOpOf(body),
            () => None as Option<[OperatorInfo, Expr, Expr]>,
            (info) =>
              ((_v) =>
                _v._tag === "ECall" && _v.args.length === 2
                  ? (({ args: [l, r] }) =>
                      Some(_tuple(info, l, r)) as Option<[OperatorInfo, Expr, Expr]>)(
                      _v as Extract<Expr, { _tag: "ECall" }>,
                    )
                  : (None as Option<[OperatorInfo, Expr, Expr]>))(body),
          )
        : (() => {
            throw new Error("non-exhaustive match");
          })())(neqOperands(body));
const sectionParts = (params: LamParam[], body: Expr): Option<[OperatorInfo, Expr, Expr]> =>
  ((_v) =>
    _v.length === 1
      ? (([only]) =>
          isSectionParam(only)
            ? ((_v) =>
                _v._tag === "Some" &&
                (({ value: [, l, r] }) => eq(isRef(l, "$s"), isRef(r, "$s")))(
                  _v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>,
                )
                  ? (({ value: [, l, r] }) => None as Option<[OperatorInfo, Expr, Expr]>)(
                      _v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>,
                    )
                  : ((parts) => parts)(_v))(sectionInfix(body))
            : (None as Option<[OperatorInfo, Expr, Expr]>))(_v)
      : (None as Option<[OperatorInfo, Expr, Expr]>))(params);
const sectionOf = (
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
  params: LamParam[],
  body: Expr,
): Option<Doc> =>
  ((_v) =>
    _v._tag === "None"
      ? (None as Option<Doc>)
      : _v._tag === "Some"
        ? (({ value: [info, l, r] }) =>
            isRef(l, "$s")
              ? (Some(
                  cat([txt(`(${info.symbol} `), binOperandD(cts, r, info.prec, true), txt(")")]),
                ) as Option<Doc>)
              : (Some(
                  cat([txt("("), binOperandD(cts, l, info.prec, false), txt(` ${info.symbol})`)]),
                ) as Option<Doc>))(
            _v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>,
          )
        : (() => {
            throw new Error("non-exhaustive match");
          })())(sectionParts(params, body));
/**
 * `($x) => g(f($x))` — the shape `>>` desugars to.
 */
const composeParts = (params: LamParam[], body: Expr): Option<[Expr, Expr]> =>
  ((_v) =>
    _v[0].length === 1 &&
    _v[1]._tag === "ECall" &&
    _v[1].args.length === 1 &&
    _v[1].args[0]._tag === "ECall" &&
    _v[1].args[0].args.length === 1
      ? (([
          [p],
          {
            fn: right,
            args: [
              {
                fn: left,
                args: [inner],
              },
            ],
          },
        ]) =>
          ((_v) =>
            _v._tag === "LPName" && _v.name === "$x"
              ? isRef(inner, "$x")
                ? (Some(_tuple(left, right)) as Option<[Expr, Expr]>)
                : (None as Option<[Expr, Expr]>)
              : (None as Option<[Expr, Expr]>))(unspan(p)))(
          _v as [
            [LamParam[], Expr][0],
            Extract<[LamParam[], Expr][1], { _tag: "ECall" }> & {
              args: [
                Extract<
                  Extract<[LamParam[], Expr][1], { _tag: "ECall" }>["args"][number],
                  { _tag: "ECall" }
                >,
              ];
            },
          ],
        )
      : (None as Option<[Expr, Expr]>))(_tuple(params, body));
/**
 * `>>` is left-associative, so `a >> b >> c` nests to the left; flatten it.
 */
const composeSegmentsFrom = (e: Expr, acc: Expr[]): Expr[] => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return ((_v) =>
        _v._tag === "Some"
          ? (({ value: [left, right] }) => composeSegmentsFrom(left, _Array_prepend(right, acc)))(
              _v as Extract<Option<[Expr, Expr]>, { _tag: "Some" }>,
            )
          : _v._tag === "None"
            ? _Array_prepend(e, acc)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(composeParts(params, body));
    }
    default: {
      return _Array_prepend(e, acc);
    }
  }
};
/**
 * A destructuring `let (a, b) = e in body` reaches the printer as the IIFE the
 * parser desugared it to; fold it back. Kept in step with `printsAsLet`.
 */
const destructureLetD = (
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
  fn: Expr,
  args: Expr[],
): Option<Doc> =>
  ((_v) =>
    _v[0]._tag === "ELambda" && _v[0].params.length === 1 && _v[1].length === 1
      ? (([
          {
            params: [p],
            body: lbody,
          },
          [value],
        ]) =>
          ((_v) =>
            _v._tag === "LPName"
              ? (None as Option<Doc>)
              : (Some(letLikeD(cts, `let ${paramText(cts, p)}`, value, lbody)) as Option<Doc>))(
            unspan(p),
          ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ELambda" }>, [Expr, Expr[]][1]])
      : (None as Option<Doc>))(_tuple(fn, args));
const refoldCall = (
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
  fn: Expr,
  args: Expr[],
): Option<Doc> =>
  _Option_match(
    destructureLetD(cts, fn, args),
    () =>
      _Option_match(
        binaryD(cts, fn, args),
        () => unaryD(cts, fn, args),
        (d) => Some(d) as Option<Doc>,
      ),
    (d) => Some(d) as Option<Doc>,
  );
/**
 * `f(~tone="amber")` — a labeled call is lowered to a record argument tagged
 * `origin: "labeled"` (ADR 0098 §2); print the labels back.
 */
const labeledFieldD = (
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
  f: Field,
): Doc =>
  ((_v) =>
    _v._tag === "ERef" && (({ name }) => name === f.name)(_v)
      ? (({ name }) => txt(`~${f.name}`))(_v)
      : cat([txt(`~${f.name}=`), exprD$(cts, f.value)]))(f.value);
const callArgDocs = (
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
  args: Expr[],
  origin: Option<string>,
): Doc[] =>
  ((_v) =>
    _v._tag === "Some" && _v.value === "labeled"
      ? ((_v) =>
          _v._tag === "Some" && _v.value._tag === "ERecord" && _v.value.spread._tag === "None"
            ? (({ value: { fields } }) =>
                _Array_concat(
                  map((x: Expr) => exprD$(cts, x), _Array_take(length(args) - 1, args)),
                  map((f: Field) => labeledFieldD(cts, f), fields),
                ))(
                _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                  value: Extract<
                    Extract<Option<Expr>, { _tag: "Some" }>["value"],
                    { _tag: "ERecord" }
                  > & {
                    spread: Extract<
                      Extract<
                        Extract<Option<Expr>, { _tag: "Some" }>["value"],
                        { _tag: "ERecord" }
                      >["spread"],
                      { _tag: "None" }
                    >;
                  };
                },
              )
            : map((x: Expr) => exprD$(cts, x), args))(_Array_get(length(args) - 1, args))
      : map((x: Expr) => exprD$(cts, x), args))(origin);
const labeledParamText = (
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
  annot: Option<TypeExpr>,
  optional: boolean,
  defaultValue: Option<Expr>,
): string => {
  const ann: string = _Option_match(
    annot,
    () => "",
    (te) => `: ${showTypeExpr(te)}`,
  );
  const def: string = _Option_match(
    defaultValue,
    () => "",
    (d) => ` = ${flat(exprD$(cts, d))}`,
  );
  return `~${name}${optional ? "?" : ""}${ann}${def}`;
};
const paramText = (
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
  p: LamParam,
): string => {
  const $match = unspan(p);
  switch ($match._tag) {
    case "LPName": {
      const { name, annot } = $match;
      return _Option_match(
        annot,
        () => name,
        (te) => `${name}: ${showTypeExpr(te)}`,
      );
    }
    case "LPTuple": {
      const { names } = $match;
      return `(${_Str_join(", ", names)})`;
    }
    case "LPRecord": {
      const { fields } = $match;
      return `{ ${_Str_join(", ", fields)} }`;
    }
    case "LPLabeled": {
      const { name, annot, optional, defaultValue } = $match;
      return labeledParamText(cts, name, annot, optional, defaultValue);
    }
    case "LPSpanned": {
      return "";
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
const paramsText = (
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
  ps: LamParam[],
): string =>
  ((_v) =>
    _v.length === 1
      ? (([only]) =>
          ((_v) =>
            _v._tag === "LPName" && _v.annot._tag === "None"
              ? (({ name }) => name)(
                  _v as Extract<LamParam, { _tag: "LPName" }> & {
                    annot: Extract<
                      Extract<LamParam, { _tag: "LPName" }>["annot"],
                      { _tag: "None" }
                    >;
                  },
                )
              : `(${commaJoin((p: LamParam) => paramText(cts, p), ps)})`)(unspan(only)))(_v)
      : `(${commaJoin((p: LamParam) => paramText(cts, p), ps)})`)(ps);
/**
 * `"…${x}…"` (ADR 0023) — round-trip the sugar; holes render flat. The body is
 * escaped per part, so it wraps in quotes directly rather than through `strLit`.
 */
const quoted: (body: string) => string = (body: string) => concat(concat('"', body), '"');
const interpText = (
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
  parts: InterpPart[],
): string => {
  const hole: (a: Expr) => string = (ex: Expr) =>
    concat(concat(concat("$", "{"), flat(exprD$(cts, ex))), "}");
  return quoted(
    _Str_join(
      "",
      map((p: InterpPart) => {
        const $match = p;
        switch ($match._tag) {
          case "IPLit": {
            const { value } = $match;
            return escStrBody(value);
          }
          case "IPExpr": {
            const { expr: ex } = $match;
            return hole(ex);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts),
    ),
  );
};
/**
 * `let _ = a in let _ = b in result` is sequencing, not value binding — it
 * prints as `do { … }`, so the chain collapses to its expression list.
 */
const discardedFrom = (e: Expr, acc: Expr[]): Option<Expr[]> =>
  ((_v) =>
    _v._tag === "ELetIn" && _v.name === "_"
      ? (({ value, body }) => discardedFrom(body, _Array_append(value, acc)))(_v)
      : length(acc) === 0
        ? (None as Option<Expr[]>)
        : (Some(_Array_append(e, acc)) as Option<Expr[]>))(e);
const discardedLetExprs: (e: Expr) => Option<Expr[]> = (e: Expr) => discardedFrom(e, [] as Expr[]);
const doBlockD = (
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
  exprs: Expr[],
): Doc =>
  cat([
    txt("{"),
    indent(
      cat([
        hardline,
        join(
          cat([txt(";"), hardline]),
          map((x: Expr) => exprD$(cts, x), exprs),
        ),
      ]),
    ),
    hardline,
    txt("}"),
  ]);
const doD = (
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
  exprs: Expr[],
): Doc => cat([txt("do "), doBlockD(cts, exprs)]);
const lambdaD = (
  cts: {
    etaSkip: boolean;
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
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  params: LamParam[],
  body: Expr,
): Doc =>
  _Option_match(
    sectionOf(cts, params, body),
    () =>
      _Option_match(
        cts.etaSkip ? (None as Option<Expr>) : etaPartial(cts, params, body),
        () =>
          _Option_match(
            composeParts(params, body),
            () => plainLambdaD({ ...cts, etaSkip: isLambdaExpr(body) }, params, body),
            () =>
              ((_v) =>
                _v.length === 0
                  ? txt("")
                  : _v.length >= 1
                    ? (([head, ...rest]) =>
                        group(
                          cat([
                            operandD(cts, head),
                            indent(
                              cat(
                                map((s: Expr) => cat([line, txt(">> "), operandD(cts, s)]), rest),
                              ),
                            ),
                          ]),
                        ))(_v)
                    : (() => {
                        throw new Error("non-exhaustive match");
                      })())(
                composeSegmentsFrom(Ast.ELambda(params, body, { start: 0, end: 0 }), [] as Expr[]),
              ),
          ),
        (eta) => exprD$(cts, eta),
      ),
    (section) => section,
  );
const plainLambdaD = (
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
  params: LamParam[],
  body: Expr,
): Doc => {
  const head: Doc = txt(`${paramsText(cts, params)} =>`);
  const $match = body;
  switch ($match._tag) {
    case "EDo": {
      const { exprs } = $match;
      return cat([head, txt(" "), doBlockD(cts, exprs)]);
    }
    default: {
      return _Option_match(
        discardedLetExprs(body),
        () =>
          ((_v) =>
            _v._tag === "EMatch" && !hasLead(cts, EXPR, exprSpan(body))
              ? cat([head, txt(" "), exprD$(cts, body)])
              : group(cat([head, indent(cat([line, exprD$(cts, body)]))])))(body),
        (exprs) => cat([head, txt(" "), doBlockD(cts, exprs)]),
      );
    }
  }
};
const condD = (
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
  c: Expr,
): Doc => {
  const $match = c;
  switch ($match._tag) {
    case "ETernary": {
      return cat([txt("("), exprD$(cts, c), txt(")")]);
    }
    default: {
      return parenIf(printsAsLet(c), exprD$(cts, c));
    }
  }
};
/**
 * A commented branch drops to its own indented line, so the comment stays
 * own-line and the layout stays idempotent.
 */
const branchD = (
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
  marker: string,
  e: Expr,
): Doc =>
  hasLead(cts, EXPR, exprSpan(e))
    ? cat([txt(marker), indent(cat([hardline, exprD$(cts, e)]))])
    : cat([txt(`${marker} `), exprD$(cts, e)]);
/**
 * Right-nested `a ? b : c ? d : e` flattens to one arm list, so a cascading
 * conditional shares a single indent instead of staircasing.
 */
const ternaryArmsFrom = (
  e: Expr,
  acc: { cond: Expr; thenE: Expr }[],
): [{ cond: Expr; thenE: Expr }[], Expr] => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        const $recur0 = elseE;
        const $recur1 = _Array_append({ cond: cond, thenE: thenE }, acc);
        e = $recur0;
        acc = $recur1;
        continue;
      }
      return _tuple(acc, e);
    }
  }
};
const ternaryRestParts = (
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
  arms: { cond: Expr; thenE: Expr }[],
  i: number,
): Doc[] =>
  _Option_match(
    _Array_get(i, arms),
    () => [] as Doc[],
    (a) => [
      line,
      hasLead(cts, EXPR, exprSpan(a.cond))
        ? cat([txt(":"), indent(cat([hardline, condD(cts, a.cond)]))])
        : cat([txt(": "), condD(cts, a.cond)]),
      line,
      branchD(cts, "?", a.thenE),
      ...ternaryRestParts(cts, arms, i + 1),
    ],
  );
/**
 * Inline when it fits; else `cond` / `? then` / `: cond` / `? then` / `: else`
 * at one indent — a flat chain, not a nested pyramid.
 */
const ternaryD = (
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
  e: Expr,
): Doc =>
  (([arms, elseE]: [{ cond: Expr; thenE: Expr }[], Expr]) =>
    _Option_match(
      _Array_get(0, arms),
      () => txt(""),
      (first) =>
        group(
          cat([
            condD(cts, first.cond),
            indent(
              cat([
                line,
                branchD(cts, "?", first.thenE),
                ...ternaryRestParts(cts, arms, 1),
                line,
                branchD(cts, ":", elseE),
              ]),
            ),
          ]),
        ),
    ))(ternaryArmsFrom(e, [] as { cond: Expr; thenE: Expr }[]));
/**
 * Does this expression PRINT as `let … in …`? A destructuring
 * `let (a, b) = v in body` reaches the formatter as the IIFE the parser
 * desugared it to, and the chain rule has to see through that or every
 * destructure in a chain adds an indent step.
 */
const printsAsLet: (e: Expr) => boolean = (e: Expr) =>
  ((_v) =>
    _v._tag === "ELetIn"
      ? _Option_isNone(discardedLetExprs(e))
      : _v._tag === "ELetBind"
        ? true
        : _v._tag === "ECall" &&
            _v.fn._tag === "ELambda" &&
            _v.fn.params.length === 1 &&
            _v.args.length === 1
          ? (({
              fn: {
                params: [p],
              },
            }) => ((_v) => (_v._tag === "LPName" ? false : true))(unspan(p)))(
              _v as Extract<Expr, { _tag: "ECall" }> & {
                fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
              },
            )
          : false)(e);
/**
 * `let x = v in body`; when it overflows, `in` stays at the end of the value
 * line. A chain of `let … in let … in …` stays left-aligned, but a terminal
 * non-let body indents under `in` so a ternary branch's payload looks bound.
 */
const letLikeD = (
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
  head: string,
  value: Expr,
  body: Expr,
): Doc => {
  const cont: Doc = printsAsLet(body)
    ? cat([line, exprD$(cts, body)])
    : indent(cat([line, exprD$(cts, body)]));
  return group(
    cat([
      txt(`${head} = `),
      ...leadingDocs(cts, EXPR, exprSpan(value)),
      exprRaw(cts, value),
      txt(" in"),
      ...trailingDocs(cts, EXPR, exprSpan(value)),
      cont,
    ]),
  );
};
/**
 * `{ x }` when the value is a same-name ref, else `{ x: e }` (ADR 0068).
 */
const recordFieldD = (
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
  f: Field,
): Doc =>
  ((_v) =>
    _v._tag === "ERef" && (({ name }) => name === f.name)(_v)
      ? (({ name }) => exprD$(cts, f.value))(_v)
      : cat([txt(`${f.name}: `), exprD$(cts, f.value)]))(f.value);
const recordD = (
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
  fields: Field[],
  spread: Option<Expr>,
): Doc => {
  const fieldDocs: Doc[] = map((f: Field) => recordFieldD(cts, f), fields);
  return braced(
    "{",
    "}",
    _Option_match(
      spread,
      () => fieldDocs,
      (s) => _Array_prepend(cat([txt("..."), exprD$(cts, s)]), fieldDocs),
    ),
  );
};
const seqElemD = (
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
  el: SeqElem,
): Doc => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return exprD$(cts, e);
    }
    case "SESpread": {
      const { expr: e } = $match;
      return cat([txt("..."), exprD$(cts, e)]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `|>` is left-associative, so `a |> b |> c` is pipe(pipe(a, b), c); flatten it
 * back to source order. Do NOT walk into `->`: the fast pipe inserts first
 * (ADR 0069) while `|>` is data-last, so flattening a mixed chain would rewrite
 * `val->fn(a, b) |> g(c)` into `val |> fn(a, b) |> g(c)`.
 */
const pipeSegmentsFrom = (e: Expr, acc: Expr[]): Expr[] =>
  ((_v) =>
    _v._tag === "EPipe" && _v.fast === false
      ? (({ left, right }) => pipeSegmentsFrom(left, _Array_prepend(right, acc)))(_v)
      : _Array_prepend(e, acc))(e);
const matchArmD = (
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
  a: MatchArm,
): Doc => {
  const guard: string = _Option_match(
    a.guard,
    () => "",
    (g) => ` when ${flat(exprD$(cts, g))}`,
  );
  const head: Doc = txt(`| ${pattern(a.pattern)}${guard} =>`);
  return hasLead(cts, EXPR, exprSpan(a.body))
    ? cat([head, indent(cat([hardline, exprD$(cts, a.body)]))])
    : cat([head, txt(" "), indent(exprD$(cts, a.body))]);
};
/**
 * Inline `switch s { | A => x | _ => y }` when it fits, else one arm per line.
 * A multi-line arm body nests one level past the arm's `|`, so its own lines
 * never align with the parent's arms.
 */
const matchD = (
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
  scrutinee: Expr,
  arms: MatchArm[],
): Doc =>
  group(
    cat([
      txt(`switch ${flat(exprD$(cts, scrutinee))} {`),
      indent(cat(map((a: MatchArm) => cat([line, matchArmD(cts, a)]), arms))),
      line,
      txt("}"),
    ]),
  );
/**
 * `loop (acc = 0, i = 0) { body }` (ADR 0056) — inline when it fits, else the
 * body indents on its own lines, brace layout matching `switch`.
 */
const loopD = (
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
  params: LoopParam[],
  body: Expr,
): Doc =>
  group(
    cat([
      txt("loop ("),
      join(
        txt(", "),
        map((p: LoopParam) => cat([txt(`${p.name} = `), exprD$(cts, p.init)]), params),
      ),
      txt(") {"),
      indent(cat([line, exprD$(cts, body)])),
      line,
      txt("}"),
    ]),
  );
/**
 * A lambda argument in last position hugs its closing paren, so a `switch` or
 * `do` body ends `})` rather than staircasing a lone closer onto its own line.
 */
const lastArgHugs: (body: Expr) => boolean = (body: Expr) => {
  const $match = body;
  switch ($match._tag) {
    case "EMatch": {
      return true;
    }
    case "ELoop": {
      return true;
    }
    case "EDo": {
      return true;
    }
    default: {
      return _Option_isSome(discardedLetExprs(body));
    }
  }
};
const callArgsD = (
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
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  asCallee: boolean,
): Doc =>
  _Option_match(
    refoldCall(cts, fn, args),
    () =>
      ((_v) =>
        _v._tag === "Some" && _v.value._tag === "ECall"
          ? (({ value: { fn: ffn, args: fargs, origin: forigin } }) =>
              callArgsD(cts, ffn, fargs, forigin, asCallee))(
              _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>;
              },
            )
          : plainCallD(cts, fn, args, origin, asCallee))(
        flattenCallSpine(cts, Ast.ECall(fn, args, origin, { start: 0, end: 0 })),
      ),
    (d) => parenIf(asCallee, d),
  );
const plainCallD = (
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
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  asCallee: boolean,
): Doc => {
  const fnD: Doc = calleeD(cts, fn);
  return ((_v) =>
    _v.length === 0
      ? cat([fnD, txt("()")])
      : _v.length === 1 && _v[0]._tag === "ETuple"
        ? (([{ elements, span: tsp }]) =>
            group(cat([fnD, txt("("), exprD$(cts, Ast.ETuple(elements, tsp)), txt(")")])))(
            _v as [Extract<Expr[][number], { _tag: "ETuple" }>],
          )
        : ((argDocs: Doc[]) =>
            ((_v) =>
              _v._tag === "Some" && _v.value._tag === "ELambda"
                ? (({ value: { body: lbody } }) =>
                    group(
                      cat([
                        fnD,
                        txt("("),
                        join(txt(", "), argDocs),
                        lastArgHugs(lbody) || !asCallee ? txt(")") : cat([softline, txt(")")]),
                      ]),
                    ))(
                    _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<Expr>, { _tag: "Some" }>["value"],
                        { _tag: "ELambda" }
                      >;
                    },
                  )
                : cat([
                    fnD,
                    group(
                      cat([
                        txt("("),
                        indent(cat([softline, join(cat([txt(","), line]), argDocs)])),
                        softline,
                        txt(")"),
                      ]),
                    ),
                  ]))(_Array_get(length(args) - 1, args)))(callArgDocs(cts, args, origin)))(args);
};
const callD = (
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
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
): Doc => callArgsD(cts, fn, args, origin, false);
const calleeD = (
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
  e: Expr,
): Doc => {
  const $match = hooked(cts, e);
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return callArgsD(cts, fn, args, origin, true);
    }
    default: {
      return parenIf(loosePrefix(cts, e), exprD$(cts, e));
    }
  }
};
const operandD = (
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
  e: Expr,
): Doc => parenIf(loosePrefix(cts, e), exprD$(cts, e));
/**
 * Does `refoldCall` print this call? Reads the shape only: a render here would
 * double the work at each level of nesting.
 */
const refolds: (e: Expr) => boolean = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.args.length === 1 &&
    (({ fn: { name } }) => _Option_isSome(unaryOpOf(name)))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name } }) => true)(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : printsAsLet(e) || _Option_isSome(binOpOf(e)) || _Option_isSome(neqOperands(e)))(e);
/**
 * A record in member position is ambiguous with a block, so it parenthesizes
 * where a callee would not. A refolded operator or `let` ends in an operand
 * that would take the field for itself.
 */
const memberD = (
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
  e: Expr,
): Doc => {
  const opens: boolean = ((_v) =>
    _v._tag === "ERecord" ? true : _v._tag === "ECall" ? refolds(e) : loosePrefix(cts, e))(e);
  return parenIf(opens, exprD$(cts, e));
};
/**
 * Inline when it fits, else one `|> stage` per line indented under the head.
 */
const pipeD = (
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
  e: Expr,
): Doc =>
  ((_v) =>
    _v._tag === "EPipe" && _v.right._tag === "ECall" && _v.fast === true
      ? (({ left, right: { fn: rfn, args: rargs, origin: rorigin } }) =>
          cat([pipeLeftD(cts, left, FAST_PIPE_PREC), txt("->"), callD(cts, rfn, rargs, rorigin)]))(
          _v as Extract<Expr, { _tag: "EPipe" }> & {
            right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
          },
        )
      : ((segments: Expr[]) =>
          ((_v) =>
            _v.length === 0
              ? txt("")
              : _v.length >= 1
                ? (([head, ...rest]) =>
                    group(
                      cat([
                        pipeLeftD(cts, head, PIPE_PREC),
                        indent(
                          cat(map((s: Expr) => cat([line, txt("|> "), operandD(cts, s)]), rest)),
                        ),
                      ]),
                    ))(_v)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(segments))(pipeSegmentsFrom(e, [] as Expr[])))(e);
const letBindHead = (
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
  monad: string,
  param: LamParam,
): string => `let${monad === "Task" ? "!" : "?"} ${paramText(cts, param)}`;
/**
 * Plugin `format` hooks may rewrite a node before layout (ADR 0109), except
 * when a comment sits inside it: the rewrite would drop or duplicate it.
 */
const hooked = (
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
  e: Expr,
): Expr =>
  length(cts.formatHooks) === 0
    ? e
    : ((sp: SpanAt) =>
        _Option_isSome(_Array_find((s: number) => s > sp.start && s < sp.end, cts.commentStarts))
          ? e
          : _Option_unwrapOr(e, runFormatHooks(cts.formatHooks, e)))(exprSpan(e));
/**
 * What a `formatDoc` hook is handed: the printers below, bound to `cts`.
 */
const formatApi: (cts: {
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
}) => FormatApi = (cts: {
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
}) => ({
  exprD: (e: Expr) => exprD$(cts, e),
  memberD: (e: Expr) => memberD(cts, e),
  flat: flat,
  strLit: strLit,
  sourceText: _curry(2, (start: number, end: number) => _Str_slice(start, end, cts.src)),
});
/**
 * Every expression prints through here, so every path sees the hooks. A
 * `formatDoc` hook sees the node after any `format` rewrite.
 */
const exprRaw = (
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
  e: Expr,
): Doc => {
  const node: Expr = hooked(cts, e);
  return length(cts.formatDocHooks) === 0
    ? exprRawOf(cts, node)
    : _Option_match(
        runFormatDocHooks(cts.formatDocHooks, node, formatApi(cts)),
        () => exprRawOf(cts, node),
        (doc) => doc,
      );
};
const exprRawOf = (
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
  e: Expr,
): Doc => {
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
      return txt(interpText(cts, parts));
    }
    case "ERef": {
      const { name } = $match;
      return txt(name);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return callD(cts, fn, args, origin);
    }
    case "ELambda": {
      const { params, body } = $match;
      return lambdaD(cts, params, body);
    }
    case "EPipe": {
      return pipeD(cts, e);
    }
    case "EDo": {
      const { exprs } = $match;
      return doD(cts, exprs);
    }
    case "ETernary": {
      return ternaryD(cts, e);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return recordD(cts, fields, spread);
    }
    case "EField": {
      const { target, name } = $match;
      return cat([memberD(cts, target), txt(`.${name}`)]);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return matchD(cts, scrutinee, arms);
    }
    case "ELetIn": {
      const { name, annot, value, body } = $match;
      return _Option_match(
        discardedLetExprs(e),
        () => {
          const ann: string = _Option_match(
            annot,
            () => "",
            (te) => ` : ${showTypeExpr(te)}`,
          );
          return letLikeD(cts, `let ${name}${ann}`, value, body);
        },
        (exprs) => doD(cts, exprs),
      );
    }
    case "ELetBind": {
      const { param, monad, value, body } = $match;
      return letLikeD(cts, letBindHead(cts, monad, param), value, body);
    }
    case "ELoop": {
      const { params, body } = $match;
      return loopD(cts, params, body);
    }
    case "ERecur": {
      const { args } = $match;
      return cat([
        txt("recur"),
        bracketed(
          "(",
          ")",
          map((x: Expr) => exprD$(cts, x), args),
        ),
      ]);
    }
    case "ETuple": {
      const { elements } = $match;
      return bracketed(
        "(",
        ")",
        map((x: Expr) => exprD$(cts, x), elements),
      );
    }
    case "EArr": {
      const { elements } = $match;
      return bracketed(
        "[",
        "]",
        map((el: SeqElem) => seqElemD(cts, el), elements),
      );
    }
    case "EList": {
      const { elements } = $match;
      return bracketed(
        "@{",
        "}",
        map((el: SeqElem) => seqElemD(cts, el), elements),
      );
    }
    case "ESet": {
      const { elements } = $match;
      return bracketed(
        "#{",
        "}",
        map((el: SeqElem) => seqElemD(cts, el), elements),
      );
    }
    case "EMap": {
      const { entries } = $match;
      return braced(
        "#{",
        "}",
        map(
          (en: MapEntry) => cat([exprD$(cts, en.key), txt(": "), exprD$(cts, en.value)]),
          entries,
        ),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const exprD$ = (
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
  e: Expr,
): Doc => withComments(cts, EXPR, exprSpan(e), exprRaw(cts, e));
/**
 * Leading comments print above the node, trailing ones inline after it.
 */
export const exprD: _Curry<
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
    e: Expr,
  ],
  Doc
> = _curry(2, exprD$);
