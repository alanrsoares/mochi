import type { LocTok, Tok } from "../lexer/lexer";
import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  Name,
  Pattern,
  SeqElem,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "./cursor";
import type { OperatorInfo } from "../ast/operators";

/**
 * What can stand between two operands.
 */
export type Infix =
  | { _tag: "IxPipe" }
  | { _tag: "IxFastPipe" }
  | { _tag: "IxCompose" }
  | { _tag: "IxBacktick" }
  | { _tag: "IxOp"; op: OperatorInfo };
/**
 * One slot in `f(…)`: a positional expression, or `~name` / `~name = e`.
 */
export type CallPart =
  | { _tag: "CPPos"; value: Expr }
  | { _tag: "CPLab"; name: string; value: Expr; labelSpan: SpanAt };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Result_flatMap,
  _Result_isOk,
  _Result_map,
  _curry,
  _tuple,
  length,
  lt,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Operators from "../ast/operators";
import {
  BACKTICK_PREC,
  COMPOSE_PREC,
  FAST_PIPE_PREC,
  NEQ,
  operatorOf,
  PIPE_PREC,
} from "../ast/operators";
import { composeName, innerName, paramBinds, sectionName } from "../ast/names";
import { exprSpan, patSpan, restOfBlock } from "../ast/spans";
import { annotOf, labelOf } from "../ast/walk";
import { runParseHooks } from "../extensions/extensions";
import {
  tokName,
  tokAt,
  spanOf,
  spanning,
  toEnd,
  errAt,
  expectTok,
  expectId,
  expectLetName,
  keywordText,
  expectLabel,
  expectWord,
  sepTo,
  listTo,
  hooked,
} from "./cursor";
import { parsePattern } from "./parse-pat";
import { parseAnnot } from "./parse-type";
import {
  TLet,
  TSwitch,
  TLoop,
  TRecur,
  TDo,
  TEq,
  TArrow,
  TTarrow,
  TPipe,
  TConcat,
  TBar,
  TLparen,
  TRparen,
  TLbrace,
  TRbrace,
  TLbracket,
  TRbracket,
  TSpread,
  TPlus,
  TMinus,
  TStar,
  TSlash,
  TPercent,
  TAt,
  THash,
  TTilde,
  TDot,
  TColon,
  TQuestion,
  TEqeq,
  TNeq,
  TLte,
  TGte,
  TLt,
  TGt,
  TAndand,
  TOror,
  TBang,
  TBacktick,
  TComma,
  TSemi,
  TNum,
  TBool,
  TStr,
  TTmplStart,
  TTmplMid,
  TTmplEnd,
  TId,
  TEof,
} from "../lexer/lexer";
/**
 * `(…) =>` needs unbounded lookahead: scan to the matching rparen.
 */
const scanLambdaDepth = (toks: LocTok[], k: number, depth: number): boolean => {
  while (true) {
    {
      const $loopMatch = tokAt(toks, k).tok;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TLparen") {
        const $recur0 = toks;
        const $recur1 = k + 1;
        const $recur2 = depth + 1;
        toks = $recur0;
        k = $recur1;
        depth = $recur2;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TRparen") {
        if (depth === 1) {
          return tokAt(toks, k + 1).tok._tag === "TArrow";
        } else {
          const $recur0 = toks;
          const $recur1 = k + 1;
          const $recur2 = depth - 1;
          toks = $recur0;
          k = $recur1;
          depth = $recur2;
          continue;
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TEof") {
        return false;
      }
      const $recur0 = toks;
      const $recur1 = k + 1;
      const $recur2 = depth;
      toks = $recur0;
      k = $recur1;
      depth = $recur2;
      continue;
    }
  }
};
const looksLikeLambda = (toks: LocTok[], pos: number): boolean => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TId": {
      return tokAt(toks, pos + 1).tok._tag === "TArrow";
    }
    case "TLparen": {
      return scanLambdaDepth(toks, pos, 0);
    }
    default: {
      return false;
    }
  }
};
const parseParam = (
  toks: LocTok[],
  pos: number,
): Result<
  [{ param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] }, number],
  PErr
> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLbrace": {
      return _Result_flatMap(
        ([fields, p]) =>
          _Result_flatMap(
            ([annot, p2]) =>
              Ok(
                _tuple(
                  {
                    param: Ast.LPSpanned(
                      Ast.LPRecord(
                        map((f: Name) => f.name, fields),
                        annot,
                      ),
                      map((f: Name) => f.span, fields),
                    ),
                    inner: [] as { param: LamParam; name: string; span: SpanAt }[],
                  },
                  p2,
                ),
              ) as Result<
                [
                  { param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] },
                  number,
                ],
                PErr
              >,
            parseAnnot(toks, p),
          ),
        listTo(TRbrace as Tok, expectId, toks, pos + 1),
      );
    }
    case "TLparen": {
      return _Result_flatMap(
        ([elems, p]) =>
          _Result_flatMap(
            ([annot, p2]) =>
              ((inner: { param: LamParam; name: string; span: SpanAt }[]) =>
                Ok(
                  ((_v) =>
                    _v.length === 1 && _v[0].inner.length >= 1
                      ? (([
                          {
                            inner: [only, ...rest],
                          },
                        ]) => _tuple({ param: withAnnot(annot, only.param), inner: rest }, p2))(_v)
                      : _v.length === 1
                        ? (([single]) =>
                            _tuple(
                              {
                                param: Ast.LPSpanned(Ast.LPName(single.name, annot), [single.span]),
                                inner: inner,
                              },
                              p2,
                            ))(_v)
                        : ((many) =>
                            _tuple(
                              {
                                param: Ast.LPSpanned(
                                  Ast.LPTuple(
                                    map(
                                      (n: {
                                        name: string;
                                        inner: { param: LamParam; name: string; span: SpanAt }[];
                                        span: SpanAt;
                                      }) => n.name,
                                      many,
                                    ),
                                    annot,
                                  ),
                                  map(
                                    (n: {
                                      span: SpanAt;
                                      inner: { param: LamParam; name: string; span: SpanAt }[];
                                      name: string;
                                    }) => n.span,
                                    many,
                                  ),
                                ),
                                inner: inner,
                              },
                              p2,
                            ))(_v))(elems),
                ) as Result<
                  [
                    { param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] },
                    number,
                  ],
                  PErr
                >)(
                _Array_flatMap(
                  (e: {
                    inner: { param: LamParam; name: string; span: SpanAt }[];
                    name: string;
                    span: SpanAt;
                  }) => e.inner,
                  elems,
                ),
              ),
            parseAnnot(toks, p),
          ),
        sepTo(
          TRparen as Tok,
          parseElem,
          toks,
          pos + 1,
          [] as {
            inner: { param: LamParam; name: string; span: SpanAt }[];
            name: string;
            span: SpanAt;
          }[],
        ),
      );
    }
    default: {
      return _Result_flatMap(
        ([nm, p]) =>
          _Result_flatMap(
            ([annot, p2]) =>
              Ok(
                _tuple(
                  {
                    param: Ast.LPSpanned(Ast.LPName(nm.name, annot), [nm.span]),
                    inner: [] as { param: LamParam; name: string; span: SpanAt }[],
                  },
                  p2,
                ),
              ) as Result<
                [
                  { param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] },
                  number,
                ],
                PErr
              >,
            parseAnnot(toks, p),
          ),
        expectId(toks, pos),
      );
    }
  }
};
const parseElem$ = (
  toks: LocTok[],
  pos: number,
): Result<
  [
    { name: string; span: SpanAt; inner: { name: string; span: SpanAt; param: LamParam }[] },
    number,
  ],
  PErr
> => {
  const $match = tokAt(toks, pos).tok;
  if (
    (typeof $match === "object" && $match._tag === "TLparen") ||
    (typeof $match === "object" && $match._tag === "TLbrace")
  ) {
    return _Result_flatMap(
      ([found, p]) =>
        ((span: SpanAt) =>
          ((name: string) =>
            _Option_isSome(annotOf(found.param))
              ? (errAt("write the type after the whole pattern", tokAt(toks, pos)) as Result<
                  [
                    {
                      name: string;
                      span: SpanAt;
                      inner: { name: string; span: SpanAt; param: LamParam }[];
                    },
                    number,
                  ],
                  PErr
                >)
              : (Ok(
                  _tuple(
                    {
                      name: name,
                      span: span,
                      inner: _Array_concat(
                        [{ name: name, span: span, param: found.param }],
                        found.inner,
                      ),
                    },
                    p,
                  ),
                ) as Result<
                  [
                    {
                      name: string;
                      span: SpanAt;
                      inner: { name: string; span: SpanAt; param: LamParam }[];
                    },
                    number,
                  ],
                  PErr
                >))(innerName(paramBinds(found.param), span.start)))(
          toEnd(spanOf(tokAt(toks, pos)), toks, p),
        ),
      parseParam(toks, pos),
    );
  }
  return _Result_map(
    ([nm, p]: [Name, number]) =>
      _tuple(
        {
          name: nm.name,
          span: nm.span,
          inner: [] as { name: string; span: SpanAt; param: LamParam }[],
        },
        p,
      ),
    expectId(toks, pos),
  );
};
const parseElem: _Curry<
  [toks: LocTok[], pos: number],
  Result<
    [
      { name: string; span: SpanAt; inner: { name: string; span: SpanAt; param: LamParam }[] },
      number,
    ],
    PErr
  >
> = _curry(2, parseElem$);
const withAnnot = (annot: Option<TypeExpr>, p: LamParam): LamParam => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: shape, nameSpans: spans } = $match;
      return Ast.LPSpanned(withAnnot(annot, shape), spans);
    }
    case "LPTuple": {
      const { names } = $match;
      return Ast.LPTuple(names, annot);
    }
    case "LPRecord": {
      const { fields: names } = $match;
      return Ast.LPRecord(names, annot);
    }
    default: {
      return p;
    }
  }
};
const withInner: <A>(
  inner: ({ span: SpanAt; param: LamParam; name: string } & A)[],
  body: Expr,
) => Expr = _curry(
  2,
  <A>(inner: ({ span: SpanAt; param: LamParam; name: string } & A)[], body: Expr) => {
    const $match = inner;
    if ($match.length === 0) {
      return body;
    }
    if ($match.length >= 1) {
      const [first, ...rest] = $match;
      const span: SpanAt = spanning(first.span, exprSpan(body));
      const fn: Expr = Ast.ELambda([first.param], withInner(rest, body), {
        ...span,
        start: first.span.end - 1,
      });
      return Ast.ECall(fn, [Ast.ERef(first.name, first.span)], None as Option<string>, span);
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * A labeled parameter is sugar: `inferLambda` folds a trailing labeled group
 * into ONE record parameter, so there is no second calling convention.
 */
const parseLabeledParam = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<
  [{ param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] }, number],
  PErr
> =>
  _Result_flatMap(
    (p0: number) =>
      _Result_flatMap(
        ([nm, p1]) =>
          ((optional: boolean) =>
            ((p2: number) =>
              _Result_flatMap(
                ([annot, p3]) =>
                  tokAt(toks, p3).tok._tag === "TEq"
                    ? _Result_map(
                        ([d, k]: [Expr, number]) =>
                          _tuple(
                            {
                              param: Ast.LPSpanned(
                                Ast.LPLabeled(nm.name, annot, optional, Some(d) as Option<Expr>),
                                [nm.span],
                              ),
                              inner: [] as { param: LamParam; name: string; span: SpanAt }[],
                            },
                            k,
                          ),
                        parseExpr$(toks, p3 + 1, hooks),
                      )
                    : (Ok(
                        _tuple(
                          {
                            param: Ast.LPSpanned(
                              Ast.LPLabeled(nm.name, annot, optional, None as Option<Expr>),
                              [nm.span],
                            ),
                            inner: [] as { param: LamParam; name: string; span: SpanAt }[],
                          },
                          p3,
                        ),
                      ) as Result<
                        [
                          {
                            param: LamParam;
                            inner: { param: LamParam; name: string; span: SpanAt }[];
                          },
                          number,
                        ],
                        PErr
                      >),
                parseAnnot(toks, p2),
              ))(optional ? p1 + 1 : p1))(tokAt(toks, p1).tok._tag === "TQuestion"),
        expectLabel(toks, p0),
      ),
    expectTok(TTilde as Tok, toks, pos),
  );
const parseLamParam$ = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<
  [{ param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] }, number],
  PErr
> =>
  tokAt(toks, pos).tok._tag === "TTilde"
    ? parseLabeledParam(toks, pos, hooks)
    : parseParam(toks, pos);
const parseLamParam: _Curry<
  [
    toks: LocTok[],
    pos: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<
    [{ param: LamParam; inner: { param: LamParam; name: string; span: SpanAt }[] }, number],
    PErr
  >
> = _curry(3, parseLamParam$);
/**
 * True when every labeled parameter (if any) sits after every positional one.
 */
const labeledTrailing = (params: LamParam[], seen: boolean): boolean => {
  const $match = params;
  if ($match.length === 0) {
    return true;
  }
  if ($match.length >= 1) {
    const [p, ...rest] = $match;
    return _Option_isSome(labelOf(p))
      ? labeledTrailing(rest, true)
      : !seen && labeledTrailing(rest, false);
  }
  throw new Error("non-exhaustive match");
};
const parseLambda = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return _Result_flatMap(
        (p: number) =>
          _Result_flatMap(
            ([body, p2]) =>
              Ok(
                _tuple(
                  Ast.ELambda(
                    [
                      Ast.LPSpanned(Ast.LPName(name, None as Option<TypeExpr>), [
                        spanOf(tokAt(toks, pos)),
                      ]),
                    ],
                    body,
                    toEnd(start, toks, p2),
                  ),
                  p2,
                ),
              ) as Result<[Expr, number], PErr>,
            parseLambdaBody(toks, p, hooks),
          ),
        expectTok(TArrow as Tok, toks, pos + 1),
      );
    }
    default: {
      return _Result_flatMap(
        (p: number) =>
          _Result_flatMap(
            ([found, p3]) =>
              ((params: LamParam[]) =>
                labeledTrailing(params, false)
                  ? _Result_flatMap(
                      (p4: number) =>
                        _Result_flatMap(
                          ([body, p5]) =>
                            Ok(
                              _tuple(
                                Ast.ELambda(
                                  params,
                                  withInner(
                                    _Array_flatMap(
                                      (f: {
                                        inner: { span: SpanAt; param: LamParam; name: string }[];
                                        param: LamParam;
                                      }) => f.inner,
                                      found,
                                    ),
                                    body,
                                  ),
                                  toEnd(start, toks, p5),
                                ),
                                p5,
                              ),
                            ) as Result<[Expr, number], PErr>,
                          parseLambdaBody(toks, p4, hooks),
                        ),
                      expectTok(TArrow as Tok, toks, p3),
                    )
                  : (errAt("labeled parameters must be a trailing group", tokAt(toks, p)) as Result<
                      [Expr, number],
                      PErr
                    >))(
                map(
                  (f: {
                    param: LamParam;
                    inner: { span: SpanAt; param: LamParam; name: string }[];
                  }) => f.param,
                  found,
                ),
              ),
            listTo(
              TRparen as Tok,
              (
                hooked as unknown as _Curry<
                  [
                    (
                      a: LocTok[],
                      b: number,
                      c: ((
                        a: LocTok[],
                        b: number,
                        c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                      ) => Result<Option<[Expr, number]>, PErr>)[],
                    ) => Result<
                      [
                        {
                          param: LamParam;
                          inner: { span: SpanAt; param: LamParam; name: string }[];
                        },
                        number,
                      ],
                      PErr
                    >,
                    ((
                      a: LocTok[],
                      b: number,
                      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                    ) => Result<Option<[Expr, number]>, PErr>)[],
                    LocTok[],
                    number,
                  ],
                  Result<
                    [
                      { param: LamParam; inner: { span: SpanAt; param: LamParam; name: string }[] },
                      number,
                    ],
                    PErr
                  >
                >
              )(parseLamParam, hooks),
              toks,
              p,
            ),
          ),
        expectTok(TLparen as Tok, toks, pos),
      );
    }
  }
};
const parseLambdaBody = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TLbrace" &&
  (!startsRecord(toks, pos + 1) || arrowBodyIsDoBlock(toks, pos, 0))
    ? parseDoBlock(toks, pos, hooks)
    : parseExpr$(toks, pos, hooks);
const startsRecord = (toks: LocTok[], pos: number): boolean => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TSpread": {
      return true;
    }
    case "TRbrace": {
      return true;
    }
    case "TEof": {
      return true;
    }
    default: {
      return (
        _Result_isOk(expectLabel(toks, pos)) &&
        ((_v) =>
          typeof _v === "object" && _v._tag === "TColon"
            ? true
            : typeof _v === "object" && _v._tag === "TComma"
              ? true
              : typeof _v === "object" && _v._tag === "TRbrace"
                ? true
                : false)(tokAt(toks, pos + 1).tok)
      );
    }
  }
};
const arrowBodyIsDoBlock = (toks: LocTok[], pos: number, depth: number): boolean => {
  while (true) {
    {
      const $loopMatch = tokAt(toks, pos).tok;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TLbrace") {
        const $recur0 = toks;
        const $recur1 = pos + 1;
        const $recur2 = depth + 1;
        toks = $recur0;
        pos = $recur1;
        depth = $recur2;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TRbrace") {
        if (depth === 1) {
          return false;
        } else {
          const $recur0 = toks;
          const $recur1 = pos + 1;
          const $recur2 = depth - 1;
          toks = $recur0;
          pos = $recur1;
          depth = $recur2;
          continue;
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TSemi") {
        return depth === 1 || arrowBodyIsDoBlock(toks, pos + 1, depth);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TEof") {
        return false;
      }
      const $recur0 = toks;
      const $recur1 = pos + 1;
      const $recur2 = depth;
      toks = $recur0;
      pos = $recur1;
      depth = $recur2;
      continue;
    }
  }
};
/**
 * `= value in body`, the rest of every local binding. For a statement of a
 * block it can be `= value;`, and the statements after it are the body.
 */
const bindingRest = (
  toks: LocTok[],
  pos: number,
  inBlock: boolean,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, Expr, number], PErr> =>
  _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        ([value, p1]) => {
          const $match = tokAt(toks, p1).tok;
          if (typeof $match === "object" && $match._tag === "TSemi") {
            if ((inBlock as boolean) === true) {
              return _Result_flatMap(
                ([body, p2]) => Ok(_tuple(value, body, p2)) as Result<[Expr, Expr, number], PErr>,
                blockRest(toks, p1, hooks),
              );
            }
          }
          if (typeof $match === "object" && $match._tag === "TRbrace") {
            if ((inBlock as boolean) === true) {
              return errAt("do block needs a final expression", tokAt(toks, p1)) as Result<
                [Expr, Expr, number],
                PErr
              >;
            }
          }
          return _Result_flatMap(
            (p2: number) =>
              _Result_flatMap(
                ([body, p3]) => Ok(_tuple(value, body, p3)) as Result<[Expr, Expr, number], PErr>,
                parseExpr$(toks, p2, hooks),
              ),
            expectWord("in", "after let binding", toks, p1),
          );
        },
        parseExpr$(toks, p, hooks),
      ),
    expectTok(TEq as Tok, toks, pos),
  );
/**
 * The statements after the `;` at `pos`, as the body of the `let` before them.
 * `restOfBlock` tells this body from one after `in`.
 */
const blockRest = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> =>
  _Result_flatMap(
    ([rest, p]) =>
      ((start: SpanAt) =>
        ((last: SpanAt) =>
          Ok(
            ((_v) =>
              _v.length === 1 && (([only]) => _Option_isSome(restOfBlock(only)))(_v)
                ? (([only]) => _tuple(only, p))(_v)
                : _tuple(Ast.EDo(rest, spanning(start, last)), p))(rest),
          ) as Result<[Expr, number], PErr>)(
          _Option_mapOr(start, exprSpan, _Array_get(length(rest) - 1, rest)),
        ))(spanOf(tokAt(toks, pos + 1))),
    nextDoExprs(toks, pos, [] as Expr[], hooks),
  );
/**
 * `let? param = …` or `let! param = …`, from the parameter on: the Option|Result
 * or Task bind (ADR 0005, ADR 0079). `let?` is tagged as Result; infer may
 * rewrite it to Option.
 */
const parseLetBind = (
  toks: LocTok[],
  start: SpanAt,
  monad: string,
  pos: number,
  inBlock: boolean,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const paramSpan: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    ([found, p]) =>
      _Result_flatMap(
        ([value, body, p1]) =>
          Ok(
            _tuple(
              Ast.ELetBind(
                found.param,
                paramSpan,
                monad,
                value,
                withInner(found.inner, body),
                toEnd(start, toks, p1),
              ),
              p1,
            ),
          ) as Result<[Expr, number], PErr>,
        bindingRest(toks, p, inBlock, hooks),
      ),
    parseParam(toks, pos),
  );
};
const parseLetIn = (
  toks: LocTok[],
  pos: number,
  inBlock: boolean,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) => {
      const $match = tokAt(toks, p).tok;
      if (typeof $match === "object" && $match._tag === "TQuestion") {
        return parseLetBind(toks, start, "Result", p + 1, inBlock, hooks);
      }
      if (typeof $match === "object" && $match._tag === "TBang") {
        return parseLetBind(toks, start, "Task", p + 1, inBlock, hooks);
      }
      if (
        (typeof $match === "object" && $match._tag === "TLparen") ||
        (typeof $match === "object" && $match._tag === "TLbrace")
      ) {
        const paramStart: SpanAt = spanOf(tokAt(toks, p));
        return _Result_flatMap(
          ([found, p1]) =>
            _Result_flatMap(
              ([value, body, p2]) =>
                ((fn: Expr) =>
                  Ok(
                    _tuple(
                      Ast.ECall(fn, [value], None as Option<string>, toEnd(start, toks, p2)),
                      p2,
                    ),
                  ) as Result<[Expr, number], PErr>)(
                  Ast.ELambda(
                    [found.param],
                    withInner(found.inner, body),
                    toEnd(paramStart, toks, p2),
                  ),
                ),
              bindingRest(toks, p1, inBlock, hooks),
            ),
          parseParam(toks, p),
        );
      }
      return _Result_flatMap(
        ([nm, p1]) =>
          _Result_flatMap(
            ([annot, p2]) =>
              _Result_flatMap(
                ([value, body, p3]) =>
                  Ok(
                    _tuple(
                      Ast.ELetIn(nm.name, nm.span, annot, value, body, toEnd(start, toks, p3)),
                      p3,
                    ),
                  ) as Result<[Expr, number], PErr>,
                bindingRest(toks, p2, inBlock, hooks),
              ),
            parseAnnot(toks, p1),
          ),
        expectLetName(toks, p),
      );
    },
    expectTok(TLet as Tok, toks, pos),
  );
};
/**
 * `>>` lexes as two `>` so nested type arguments close one at a time
 * (`Map<string, Map<string, a>>`). In an expression, two touching `>` are the
 * composition operator.
 */
const composeAt = (toks: LocTok[], pos: number): boolean => {
  const a = tokAt(toks, pos);
  const b = tokAt(toks, pos + 1);
  return a.tok._tag === "TGt" && b.tok._tag === "TGt" && a.end === b.start;
};
const IxPipe: Infix = { _tag: "IxPipe" };
const IxFastPipe: Infix = { _tag: "IxFastPipe" };
const IxCompose: Infix = { _tag: "IxCompose" };
const IxBacktick: Infix = { _tag: "IxBacktick" };
const IxOp = (op: OperatorInfo): Infix => ({ _tag: "IxOp", op });
const operator: (fnName: string) => Option<[Infix, number]> = (fnName: string) =>
  _Option_map((op: OperatorInfo) => _tuple(IxOp(op), op.prec), operatorOf(fnName));
const PIPE: Option<[Infix, number]> = Some(_tuple(IxPipe as Infix, PIPE_PREC)) as Option<
  [Infix, number]
>;
const FAST_PIPE: Option<[Infix, number]> = Some(
  _tuple(IxFastPipe as Infix, FAST_PIPE_PREC),
) as Option<[Infix, number]>;
const BACKTICK: Option<[Infix, number]> = Some(
  _tuple(IxBacktick as Infix, BACKTICK_PREC),
) as Option<[Infix, number]>;
const COMPOSE: Option<[Infix, number]> = Some(_tuple(IxCompose as Infix, COMPOSE_PREC)) as Option<
  [Infix, number]
>;
const ADD: Option<[Infix, number]> = operator("add");
const SUB: Option<[Infix, number]> = operator("sub");
const MUL: Option<[Infix, number]> = operator("mul");
const DIV: Option<[Infix, number]> = operator("div");
const MOD: Option<[Infix, number]> = operator("mod");
const AND: Option<[Infix, number]> = operator("and");
const OR: Option<[Infix, number]> = operator("or");
const CONCAT: Option<[Infix, number]> = operator("concat");
const EQ: Option<[Infix, number]> = operator("eq");
const NOT_EQ: Option<[Infix, number]> = Some(_tuple(IxOp(NEQ), NEQ.prec)) as Option<
  [Infix, number]
>;
const LT: Option<[Infix, number]> = operator("lt");
const LTE: Option<[Infix, number]> = operator("lte");
const GT: Option<[Infix, number]> = operator("gt");
const GTE: Option<[Infix, number]> = operator("gte");
/**
 * The infix form at `pos`, with how tightly it binds.
 */
const infixAt = (toks: LocTok[], pos: number): Option<[Infix, number]> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TPipe": {
      return PIPE;
    }
    case "TTarrow": {
      return FAST_PIPE;
    }
    case "TBacktick": {
      return BACKTICK;
    }
    case "TPlus": {
      return ADD;
    }
    case "TMinus": {
      return SUB;
    }
    case "TStar": {
      return MUL;
    }
    case "TSlash": {
      return DIV;
    }
    case "TPercent": {
      return MOD;
    }
    case "TAndand": {
      return AND;
    }
    case "TOror": {
      return OR;
    }
    case "TConcat": {
      return CONCAT;
    }
    case "TEqeq": {
      return EQ;
    }
    case "TNeq": {
      return NOT_EQ;
    }
    case "TLt": {
      return LT;
    }
    case "TLte": {
      return LTE;
    }
    case "TGt": {
      return composeAt(toks, pos) ? COMPOSE : GT;
    }
    case "TGte": {
      return GTE;
    }
    default: {
      return None as Option<[Infix, number]>;
    }
  }
};
const opCall = (op: OperatorInfo, opSpan: SpanAt, left: Expr, right: Expr): Expr => {
  const whole: SpanAt = spanning(exprSpan(left), exprSpan(right));
  const call: (a: string, b: Expr[]) => Expr = (fnName: string, args: Expr[]) =>
    Ast.ECall(Ast.ERef(fnName, opSpan), args, Some("op") as Option<string>, whole);
  return op.fnName === NEQ.fnName
    ? call("not", [call("eq", [left, right])])
    : call(op.fnName, [left, right]);
};
const section = (bodyOf: (a: Expr) => Expr, opSpan: SpanAt, whole: SpanAt): Expr =>
  Ast.ELambda(
    [Ast.LPName(sectionName, None as Option<TypeExpr>)],
    bodyOf(Ast.ERef(sectionName, opSpan)),
    whole,
  );
const parseRightSection = (
  toks: LocTok[],
  op: OperatorInfo,
  lparenSpan: SpanAt,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const opSpan: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    ([y, p1]) =>
      _Result_flatMap(
        (p2: number) =>
          Ok(
            _tuple(
              section((x: Expr) => opCall(op, opSpan, x, y), opSpan, toEnd(lparenSpan, toks, p2)),
              p2,
            ),
          ) as Result<[Expr, number], PErr>,
        expectTok(TRparen as Tok, toks, p1),
      ),
    parseExpr$(toks, pos + 1, hooks),
  );
};
const parseInfix = (
  toks: LocTok[],
  infix: Infix,
  left: Expr,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const lt = tokAt(toks, pos);
  const $match = infix;
  switch ($match._tag) {
    case "IxPipe": {
      return _Result_flatMap(
        ([right, p]) =>
          Ok(
            _tuple(Ast.EPipe(left, right, false, spanning(exprSpan(left), exprSpan(right))), p),
          ) as Result<[Expr, number], PErr>,
        parseAtomOrCall(toks, pos + 1, hooks),
      );
    }
    case "IxFastPipe": {
      return _Result_flatMap(
        ([right, p]) => {
          const $match$ = right;
          switch ($match$._tag) {
            case "ECall": {
              const { span: rightSpan } = $match$;
              return Ok(
                _tuple(Ast.EPipe(left, right, true, spanning(exprSpan(left), rightSpan)), p),
              ) as Result<[Expr, number], PErr>;
            }
            default: {
              return errAt(
                "fast pipe needs a call on the right, like `a -> f(b)`; use `|>` for a bare function or operator section, like `a |> f` or `a |> (+ 3)`",
                lt,
              ) as Result<[Expr, number], PErr>;
            }
          }
        },
        parseAtomOrCall(toks, pos + 1, hooks),
      );
    }
    case "IxCompose": {
      return _Result_flatMap(
        ([right, p]) =>
          ((opSpan: SpanAt) =>
            ((whole: SpanAt) =>
              ((innerCall: Expr) =>
                Ok(
                  _tuple(
                    Ast.ELambda(
                      [Ast.LPName(composeName, None as Option<TypeExpr>)],
                      Ast.ECall(right, [innerCall], None as Option<string>, whole),
                      whole,
                    ),
                    p,
                  ),
                ) as Result<[Expr, number], PErr>)(
                Ast.ECall(
                  left,
                  [Ast.ERef(composeName, opSpan)],
                  None as Option<string>,
                  spanning(exprSpan(left), opSpan),
                ),
              ))(spanning(exprSpan(left), exprSpan(right))))({
            start: lt.start,
            end: lt.start + 2,
          }),
        parseExprBp(toks, COMPOSE_PREC + 1, pos + 2, hooks),
      );
    }
    case "IxBacktick": {
      return _Result_flatMap(
        ([fnExpr, p1]) =>
          _Result_flatMap(
            (p2: number) =>
              _Result_flatMap(
                ([right, p3]) =>
                  Ok(
                    _tuple(
                      Ast.ECall(
                        fnExpr,
                        [left, right],
                        None as Option<string>,
                        spanning(exprSpan(left), exprSpan(right)),
                      ),
                      p3,
                    ),
                  ) as Result<[Expr, number], PErr>,
                parseExprBp(toks, BACKTICK_PREC + 1, p2, hooks),
              ),
            expectTok(TBacktick as Tok, toks, p1),
          ),
        parseAtomOrCall(toks, pos + 1, hooks),
      );
    }
    case "IxOp": {
      const { op } = $match;
      const opSpan: SpanAt = spanOf(lt);
      return tokAt(toks, pos + 1).tok._tag === "TRparen"
        ? (Ok(
            _tuple(
              section(
                (y: Expr) => opCall(op, opSpan, left, y),
                opSpan,
                spanning(exprSpan(left), opSpan),
              ),
              pos + 1,
            ),
          ) as Result<[Expr, number], PErr>)
        : _Result_flatMap(
            ([right, p]) =>
              Ok(_tuple(opCall(op, opSpan, left, right), p)) as Result<[Expr, number], PErr>,
            parseExprBp(toks, op.prec + 1, pos + 1, hooks),
          );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const infixLoop = (
  toks: LocTok[],
  minBp: number,
  left: Expr,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const $match = infixAt(toks, pos);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [infix, prec],
    } = $match as Extract<Option<[Infix, number]>, { _tag: "Some" }>;
    if (prec >= minBp) {
      return _Result_flatMap(
        ([next, p]) => infixLoop(toks, minBp, next, p, hooks),
        parseInfix(toks, infix, left, pos, hooks),
      );
    }
  }
  return Ok(_tuple(left, pos)) as Result<[Expr, number], PErr>;
};
const ternaryTail = (
  toks: LocTok[],
  cond: Expr,
  pos: number,
  inGuard: boolean,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TQuestion"
    ? _Result_flatMap(
        ([thenE, p1]) =>
          _Result_flatMap(
            (p2: number) =>
              _Result_flatMap(
                ([elseE, p3]) =>
                  Ok(
                    _tuple(
                      Ast.ETernary(cond, thenE, elseE, spanning(exprSpan(cond), exprSpan(elseE))),
                      p3,
                    ),
                  ) as Result<[Expr, number], PErr>,
                inGuard ? parseGuardExpr(toks, p2, hooks) : parseExpr$(toks, p2, hooks),
              ),
            expectTok(TColon as Tok, toks, p1),
          ),
        parseExpr$(toks, pos + 1, hooks),
      )
    : (Ok(_tuple(cond, pos)) as Result<[Expr, number], PErr>);
const parseExprBp = (
  toks: LocTok[],
  minBp: number,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLet": {
      return parseLetIn(toks, pos, false, hooks);
    }
    default: {
      return minBp === 0 && looksLikeLambda(toks, pos)
        ? parseLambda(toks, pos, hooks)
        : _Result_flatMap(
            ([left, p]) =>
              _Result_flatMap(
                ([left2, p2]) =>
                  minBp === 0
                    ? ternaryTail(toks, left2, p2, false, hooks)
                    : (Ok(_tuple(left2, p2)) as Result<[Expr, number], PErr>),
                infixLoop(toks, minBp, left, p, hooks),
              ),
            parseAtomOrCall(toks, pos, hooks),
          );
    }
  }
};
const parseExpr$ = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => parseExprBp(toks, 0, pos, hooks);
export const parseExpr: _Curry<
  [
    toks: LocTok[],
    pos: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[Expr, number], PErr>
> = _curry(3, parseExpr$);
const CPPos = (value: Expr): CallPart => ({ _tag: "CPPos", value });
const CPLab = _curry(3, (name, value, labelSpan) => ({
  _tag: "CPLab",
  name,
  value,
  labelSpan,
})) as (name: string, value: Expr, labelSpan: SpanAt) => CallPart;
const parseCallPart$ = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[CallPart, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TTilde"
    ? _Result_flatMap(
        ([nm, p]) =>
          tokAt(toks, p).tok._tag === "TEq"
            ? _Result_map(
                ([v, k]: [Expr, number]) => _tuple(CPLab(nm.name, v, nm.span), k),
                parseExpr$(toks, p + 1, hooks),
              )
            : (Ok(_tuple(CPLab(nm.name, Ast.ERef(nm.name, nm.span), nm.span), p)) as Result<
                [CallPart, number],
                PErr
              >),
        expectLabel(toks, pos + 1),
      )
    : _Result_map(([v, k]: [Expr, number]) => _tuple(CPPos(v), k), parseExpr$(toks, pos, hooks));
/**
 * `~name` alone is punning — it means `~name = name` (ADR 0098 §2).
 */
const parseCallPart: _Curry<
  [
    toks: LocTok[],
    pos: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[CallPart, number], PErr>
> = _curry(3, parseCallPart$);
const callPartSpan: (p: CallPart) => SpanAt = (p: CallPart) => {
  const $match = p;
  switch ($match._tag) {
    case "CPPos": {
      const { value } = $match;
      return exprSpan(value);
    }
    case "CPLab": {
      const { value, labelSpan } = $match;
      return spanning(labelSpan, exprSpan(value));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Positionals first, then a single trailing labeled group; a positional after
 * a label is an error, so the record argument is always last.
 */
const splitCallParts = (
  parts: CallPart[],
  positional: Expr[],
  labeled: CallPart[],
): Result<[Expr[], CallPart[]], PErr> => {
  const $match = parts;
  if ($match.length === 0) {
    return Ok(_tuple(positional, labeled)) as Result<[Expr[], CallPart[]], PErr>;
  }
  if ($match.length >= 1) {
    const [p, ...rest] = $match;
    const $match$ = p;
    switch ($match$._tag) {
      case "CPLab": {
        return splitCallParts(rest, positional, _Array_append(p, labeled));
      }
      case "CPPos": {
        const { value } = $match$;
        const $match$$ = labeled;
        if ($match$$.length === 0) {
          return splitCallParts(rest, _Array_append(value, positional), labeled);
        }
        return errAt("labeled arguments must be a trailing group", callPartSpan(p)) as Result<
          [Expr[], CallPart[]],
          PErr
        >;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const labeledField: (p: CallPart) => Field = (p: CallPart) => {
  const $match = p;
  switch ($match._tag) {
    case "CPLab": {
      const { name, value, labelSpan } = $match;
      return { name: name, nameSpan: labelSpan, value: value };
    }
    case "CPPos": {
      const { value } = $match;
      return { name: "", nameSpan: exprSpan(value), value: value };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unionSpans = (parts: CallPart[], acc: SpanAt): SpanAt => {
  const $match = parts;
  if ($match.length === 0) {
    return acc;
  }
  if ($match.length >= 1) {
    const [p, ...rest] = $match;
    return unionSpans(rest, spanning(acc, callPartSpan(p)));
  }
  throw new Error("non-exhaustive match");
};
/**
 * A trailing labeled group collapses to one record argument, tagged
 * `origin = Some("labeled")` so the formatter can re-fold the sugar.
 */
const callArgsOf: (parts: CallPart[]) => Result<[Expr[], Option<string>], PErr> = (
  parts: CallPart[],
) =>
  _Result_map(
    ([positional, labeled]: [Expr[], CallPart[]]) => {
      const $match = labeled;
      if ($match.length === 0) {
        return _tuple(positional, None as Option<string>);
      }
      if ($match.length >= 1) {
        const [first, ...rest] = $match;
        return _tuple(
          _Array_append(
            Ast.ERecord(
              map(labeledField, labeled),
              None as Option<Expr>,
              unionSpans(rest, callPartSpan(first)),
            ),
            positional,
          ),
          Some("labeled") as Option<string>,
        );
      }
      throw new Error("non-exhaustive match");
    },
    splitCallParts(parts, [] as Expr[], [] as CallPart[]),
  );
const postfixLoop = (
  toks: LocTok[],
  e: Expr,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLparen": {
      return _Result_flatMap(
        ([parts, p2]) =>
          _Result_flatMap(
            ([args, origin]) =>
              postfixLoop(
                toks,
                Ast.ECall(e, args, origin, toEnd(exprSpan(e), toks, p2)),
                p2,
                hooks,
              ),
            callArgsOf(parts),
          ),
        listTo(
          TRparen as Tok,
          (
            hooked as unknown as _Curry<
              [
                (
                  a: LocTok[],
                  b: number,
                  c: ((
                    a: LocTok[],
                    b: number,
                    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                  ) => Result<Option<[Expr, number]>, PErr>)[],
                ) => Result<[CallPart, number], PErr>,
                ((
                  a: LocTok[],
                  b: number,
                  c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                ) => Result<Option<[Expr, number]>, PErr>)[],
                LocTok[],
                number,
              ],
              Result<[CallPart, number], PErr>
            >
          )(parseCallPart, hooks),
          toks,
          pos + 1,
        ),
      );
    }
    case "TDot": {
      return _Result_flatMap(
        ([id, p]) =>
          postfixLoop(
            toks,
            Ast.EField(e, id.name, false, spanning(exprSpan(e), id.span)),
            p,
            hooks,
          ),
        expectLabel(toks, pos + 1),
      );
    }
    default: {
      return Ok(_tuple(e, pos)) as Result<[Expr, number], PErr>;
    }
  }
};
const parseAtomOrCall = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const lt = tokAt(toks, pos);
  return lt.tok._tag === "TMinus" || lt.tok._tag === "TBang"
    ? _Result_flatMap(
        ([operand, p]) =>
          ((fnName: string) =>
            Ok(
              _tuple(
                Ast.ECall(
                  Ast.ERef(fnName, spanOf(lt)),
                  [operand],
                  Some("op") as Option<string>,
                  spanning(spanOf(lt), exprSpan(operand)),
                ),
                p,
              ),
            ) as Result<[Expr, number], PErr>)(lt.tok._tag === "TMinus" ? "negate" : "not"),
        parseAtomOrCall(toks, pos + 1, hooks),
      )
    : _Result_flatMap(([e, p]) => postfixLoop(toks, e, p, hooks), parseAtom(toks, pos, hooks));
};
const pastMembers = (toks: LocTok[], pos: number): number => {
  while (true) {
    if (tokAt(toks, pos).tok._tag === "TDot") {
      const $recur0 = toks;
      const $recur1 = pos + 2;
      toks = $recur0;
      pos = $recur1;
      continue;
    } else {
      return pos;
    }
  }
};
const tagAt = (toks: LocTok[], pos: number): boolean => {
  const lt = tokAt(toks, pos);
  const name = tokAt(toks, pos + 1);
  return (
    lt.tok._tag === "TLt" &&
    name.start === lt.end &&
    ((_v) =>
      typeof _v === "object" && _v._tag === "TGt"
        ? true
        : typeof _v === "object" && _v._tag === "TId"
          ? ((next: number) => {
              const $match = tokAt(toks, next).tok;
              switch ($match._tag) {
                case "TGt": {
                  return true;
                }
                case "TLbrace": {
                  return true;
                }
                case "TSlash": {
                  return tokAt(toks, next + 1).tok._tag === "TGt";
                }
                default: {
                  return _Result_isOk(expectLabel(toks, next));
                }
              }
            })(pastMembers(toks, pos + 2))
          : false)(name.tok)
  );
};
const parseParen = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const sp: SpanAt = spanOf(tokAt(toks, pos));
  const nxt: Tok = tokAt(toks, pos + 1).tok;
  if (nxt._tag === "TRparen") {
    return Ok(_tuple(Ast.EUnit(toEnd(sp, toks, pos + 2)), pos + 2)) as Result<[Expr, number], PErr>;
  } else {
    const $match = infixAt(toks, pos + 1);
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value[0] === "object" &&
      $match.value[0]._tag === "IxOp"
    ) {
      const {
        value: [{ op }],
      } = $match as Extract<Option<[Infix, number]>, { _tag: "Some" }> & {
        value: [
          Extract<Extract<Option<[Infix, number]>, { _tag: "Some" }>["value"][0], { _tag: "IxOp" }>,
          Extract<Option<[Infix, number]>, { _tag: "Some" }>["value"][1],
        ];
      };
      if (nxt._tag !== "TMinus" && !tagAt(toks, pos + 1)) {
        return parseRightSection(toks, op, sp, pos + 1, hooks);
      }
    }
    return _Result_flatMap(
      ([first, p]) =>
        tokAt(toks, p).tok._tag === "TComma"
          ? _Result_flatMap(
              ([elements, p2]) =>
                Ok(_tuple(Ast.ETuple(elements, toEnd(sp, toks, p2)), p2)) as Result<
                  [Expr, number],
                  PErr
                >,
              sepTo(
                TRparen as Tok,
                (
                  hooked as unknown as _Curry<
                    [
                      (
                        a: LocTok[],
                        b: number,
                        c: ((
                          a: LocTok[],
                          b: number,
                          c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                        ) => Result<Option<[Expr, number]>, PErr>)[],
                      ) => Result<[Expr, number], PErr>,
                      ((
                        a: LocTok[],
                        b: number,
                        c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                      ) => Result<Option<[Expr, number]>, PErr>)[],
                      LocTok[],
                      number,
                    ],
                    Result<[Expr, number], PErr>
                  >
                )(parseExpr, hooks),
                toks,
                p + 1,
                [first],
              ),
            )
          : _Result_map((p2: number) => _tuple(first, p2), expectTok(TRparen as Tok, toks, p)),
      parseExpr$(toks, pos + 1, hooks),
    );
  }
};
const parseAtom = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const lt = tokAt(toks, pos);
  const sp: SpanAt = spanOf(lt);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TSwitch": {
      return parseMatch(toks, pos, hooks);
    }
    case "TDo": {
      return parseDo(toks, pos, hooks);
    }
    case "TLoop": {
      return parseLoop(toks, pos, hooks);
    }
    case "TRecur": {
      return parseRecur(toks, pos, hooks);
    }
    case "TLbrace": {
      return parseRecord(toks, pos, hooks);
    }
    case "TLbracket": {
      return parseArr(toks, pos, hooks);
    }
    case "TAt": {
      return parseList(toks, pos, hooks);
    }
    case "THash": {
      return parseHash(toks, pos, hooks);
    }
    case "TTmplStart": {
      return parseInterp(toks, pos, hooks);
    }
    default: {
      return _Result_flatMap(
        (claimed: Option<[Expr, number]>) => {
          const $match$ = claimed;
          if (typeof $match$ === "object" && $match$._tag === "Some") {
            const {
              value: [e, p],
            } = $match$ as Extract<Option<[Expr, number]>, { _tag: "Some" }>;
            return Ok(_tuple(e, p)) as Result<[Expr, number], PErr>;
          }
          if (typeof $match$ === "object" && $match$._tag === "None") {
            const $match$$ = lt.tok;
            switch ($match$$._tag) {
              case "TNum": {
                const { value, raw } = $match$$;
                return Ok(_tuple(Ast.ENum(value, raw, sp), pos + 1)) as Result<
                  [Expr, number],
                  PErr
                >;
              }
              case "TBool": {
                const { value } = $match$$;
                return Ok(_tuple(Ast.EBool(value, sp), pos + 1)) as Result<[Expr, number], PErr>;
              }
              case "TStr": {
                const { value } = $match$$;
                return Ok(_tuple(Ast.EStr(value, sp), pos + 1)) as Result<[Expr, number], PErr>;
              }
              case "TId": {
                const { value: name } = $match$$;
                return Ok(_tuple(Ast.ERef(name, sp), pos + 1)) as Result<[Expr, number], PErr>;
              }
              case "TLparen": {
                return parseParen(toks, pos, hooks);
              }
              default: {
                const t = $match$$;
                return errAt(`unexpected token ${tokName(t)}`, lt) as Result<[Expr, number], PErr>;
              }
            }
          }
          throw new Error("non-exhaustive match");
        },
        runParseHooks(
          hooks,
          toks,
          pos,
          _curry(2, (t: LocTok[], p: number) => parseExpr$(t, p, hooks)),
        ),
      );
    }
  }
};
const parseInterpLoop = (
  toks: LocTok[],
  pos: number,
  start: SpanAt,
  acc: InterpPart[],
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> =>
  _Result_flatMap(
    ([holeExpr, p]) =>
      ((acc2: InterpPart[]) =>
        ((lt) => {
          const $match = lt.tok;
          switch ($match._tag) {
            case "TTmplMid": {
              const { value } = $match;
              return parseInterpLoop(
                toks,
                p + 1,
                start,
                _Array_append(Ast.IPLit(value), acc2),
                hooks,
              );
            }
            case "TTmplEnd": {
              const { value } = $match;
              return Ok(
                _tuple(
                  Ast.EInterp(_Array_append(Ast.IPLit(value), acc2), toEnd(start, toks, p + 1)),
                  p + 1,
                ),
              ) as Result<[Expr, number], PErr>;
            }
            default: {
              const t = $match;
              return errAt(`expected \${...} to close, got ${tokName(t)}`, lt) as Result<
                [Expr, number],
                PErr
              >;
            }
          }
        })(tokAt(toks, p)))(_Array_append(Ast.IPExpr(holeExpr), acc)),
    parseExpr$(toks, pos, hooks),
  );
const parseInterp = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const lt = tokAt(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TTmplStart": {
      const { value } = $match;
      return parseInterpLoop(toks, pos + 1, spanOf(lt), [Ast.IPLit(value)], hooks);
    }
    default: {
      const t = $match;
      return errAt(`expected tmplstart, got ${tokName(t)}`, lt) as Result<[Expr, number], PErr>;
    }
  }
};
const parseField$ = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Field, number], PErr> => {
  const lt = tokAt(toks, pos);
  return _Result_flatMap(
    ([nm, p]) =>
      tokAt(toks, p).tok._tag === "TColon"
        ? _Result_flatMap(
            ([value, p2]) =>
              Ok(_tuple({ name: nm.name, nameSpan: nm.span, value: value }, p2)) as Result<
                [Field, number],
                PErr
              >,
            parseExpr$(toks, p + 1, hooks),
          )
        : keywordText(lt.tok)._tag !== "None"
          ? (errAt(`'${nm.name}' is a keyword — write '${nm.name}: <expr>'`, lt) as Result<
              [Field, number],
              PErr
            >)
          : (Ok(
              _tuple({ name: nm.name, nameSpan: nm.span, value: Ast.ERef(nm.name, nm.span) }, p),
            ) as Result<[Field, number], PErr>),
    expectLabel(toks, pos),
  );
};
const parseField: _Curry<
  [
    toks: LocTok[],
    pos: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[Field, number], PErr>
> = _curry(3, parseField$);
const fieldsTo = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Field[], number], PErr> =>
  listTo(
    TRbrace as Tok,
    (
      hooked as unknown as _Curry<
        [
          (
            a: LocTok[],
            b: number,
            c: ((
              a: LocTok[],
              b: number,
              c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
            ) => Result<Option<[Expr, number]>, PErr>)[],
          ) => Result<[Field, number], PErr>,
          ((
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
          ) => Result<Option<[Expr, number]>, PErr>)[],
          LocTok[],
          number,
        ],
        Result<[Field, number], PErr>
      >
    )(parseField, hooks),
    toks,
    pos,
  );
const parseRecord = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      tokAt(toks, p).tok._tag === "TSpread"
        ? _Result_flatMap(
            ([spreadExpr, p1]) =>
              _Result_flatMap(
                (p2: number) =>
                  _Result_flatMap(
                    ([fields, p3]) =>
                      Ok(
                        _tuple(
                          Ast.ERecord(
                            fields,
                            Some(spreadExpr) as Option<Expr>,
                            toEnd(start, toks, p3),
                          ),
                          p3,
                        ),
                      ) as Result<[Expr, number], PErr>,
                    fieldsTo(toks, p2, hooks),
                  ),
                tokAt(toks, p1).tok._tag === "TRbrace"
                  ? (Ok(p1) as Result<number, PErr>)
                  : expectTok(TComma as Tok, toks, p1),
              ),
            parseExpr$(toks, p + 1, hooks),
          )
        : _Result_flatMap(
            ([fields, p1]) =>
              Ok(
                _tuple(Ast.ERecord(fields, None as Option<Expr>, toEnd(start, toks, p1)), p1),
              ) as Result<[Expr, number], PErr>,
            fieldsTo(toks, p, hooks),
          ),
    expectTok(TLbrace as Tok, toks, pos),
  );
};
const parseSeqElem$ = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[SeqElem, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TSpread"
    ? _Result_flatMap(
        ([ex, p]) => Ok(_tuple(Ast.SESpread(ex), p)) as Result<[SeqElem, number], PErr>,
        parseExpr$(toks, pos + 1, hooks),
      )
    : _Result_flatMap(
        ([ex, p]) => Ok(_tuple(Ast.SEExpr(ex), p)) as Result<[SeqElem, number], PErr>,
        parseExpr$(toks, pos, hooks),
      );
const parseSeqElem: _Curry<
  [
    toks: LocTok[],
    pos: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[SeqElem, number], PErr>
> = _curry(3, parseSeqElem$);
/**
 * Sequence elements up to and with `close`.
 */
const elemsTo = (
  close: Tok,
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[SeqElem[], number], PErr> =>
  listTo(
    close,
    (
      hooked as unknown as _Curry<
        [
          (
            a: LocTok[],
            b: number,
            c: ((
              a: LocTok[],
              b: number,
              c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
            ) => Result<Option<[Expr, number]>, PErr>)[],
          ) => Result<[SeqElem, number], PErr>,
          ((
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
          ) => Result<Option<[Expr, number]>, PErr>)[],
          LocTok[],
          number,
        ],
        Result<[SeqElem, number], PErr>
      >
    )(parseSeqElem, hooks),
    toks,
    pos,
  );
const parseArr = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        ([elements, p2]) =>
          Ok(_tuple(Ast.EArr(elements, toEnd(start, toks, p2)), p2)) as Result<
            [Expr, number],
            PErr
          >,
        elemsTo(TRbracket as Tok, toks, p, hooks),
      ),
    expectTok(TLbracket as Tok, toks, pos),
  );
};
const parseList = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        (p1: number) =>
          _Result_flatMap(
            ([elements, p2]) =>
              Ok(_tuple(Ast.EList(elements, toEnd(start, toks, p2)), p2)) as Result<
                [Expr, number],
                PErr
              >,
            elemsTo(TRbrace as Tok, toks, p1, hooks),
          ),
        expectTok(TLbrace as Tok, toks, p),
      ),
    expectTok(TAt as Tok, toks, pos),
  );
};
const parseMapEntry$ = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[MapEntry, number], PErr> =>
  _Result_flatMap(
    ([key, p]) =>
      _Result_flatMap(
        (p2: number) =>
          _Result_flatMap(
            ([value, p3]) =>
              Ok(_tuple({ key: key, value: value }, p3)) as Result<[MapEntry, number], PErr>,
            parseExpr$(toks, p2, hooks),
          ),
        expectTok(TColon as Tok, toks, p),
      ),
    parseExpr$(toks, pos, hooks),
  );
const parseMapEntry: _Curry<
  [
    toks: LocTok[],
    pos: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[MapEntry, number], PErr>
> = _curry(3, parseMapEntry$);
const parseHash = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        (p1: number) => {
          const $match = tokAt(toks, p1).tok;
          switch ($match._tag) {
            case "TRbrace": {
              return Ok(
                _tuple(Ast.EMap([] as MapEntry[], toEnd(start, toks, p1 + 1)), p1 + 1),
              ) as Result<[Expr, number], PErr>;
            }
            case "TSpread": {
              return _Result_flatMap(
                ([elements, p2]) =>
                  Ok(_tuple(Ast.ESet(elements, toEnd(start, toks, p2)), p2)) as Result<
                    [Expr, number],
                    PErr
                  >,
                elemsTo(TRbrace as Tok, toks, p1, hooks),
              );
            }
            default: {
              return _Result_flatMap(
                ([first, p2]) =>
                  tokAt(toks, p2).tok._tag === "TColon"
                    ? _Result_flatMap(
                        ([value, p3]) =>
                          _Result_flatMap(
                            ([rest, p4]) =>
                              Ok(
                                _tuple(
                                  Ast.EMap(
                                    _Array_prepend({ key: first, value: value }, rest),
                                    toEnd(start, toks, p4),
                                  ),
                                  p4,
                                ),
                              ) as Result<[Expr, number], PErr>,
                            tokAt(toks, p3).tok._tag === "TComma"
                              ? listTo(
                                  TRbrace as Tok,
                                  (
                                    hooked as unknown as _Curry<
                                      [
                                        (
                                          a: LocTok[],
                                          b: number,
                                          c: ((
                                            a: LocTok[],
                                            b: number,
                                            c: (
                                              a: LocTok[],
                                              b: number,
                                            ) => Result<[Expr, number], PErr>,
                                          ) => Result<Option<[Expr, number]>, PErr>)[],
                                        ) => Result<[MapEntry, number], PErr>,
                                        ((
                                          a: LocTok[],
                                          b: number,
                                          c: (
                                            a: LocTok[],
                                            b: number,
                                          ) => Result<[Expr, number], PErr>,
                                        ) => Result<Option<[Expr, number]>, PErr>)[],
                                        LocTok[],
                                        number,
                                      ],
                                      Result<[MapEntry, number], PErr>
                                    >
                                  )(parseMapEntry, hooks),
                                  toks,
                                  p3 + 1,
                                )
                              : _Result_map(
                                  (k: number) => _tuple([] as MapEntry[], k),
                                  expectTok(TRbrace as Tok, toks, p3),
                                ),
                          ),
                        parseExpr$(toks, p2 + 1, hooks),
                      )
                    : _Result_flatMap(
                        ([rest, p3]) =>
                          Ok(
                            _tuple(
                              Ast.ESet(
                                _Array_prepend(Ast.SEExpr(first), rest),
                                toEnd(start, toks, p3),
                              ),
                              p3,
                            ),
                          ) as Result<[Expr, number], PErr>,
                        tokAt(toks, p2).tok._tag === "TComma"
                          ? elemsTo(TRbrace as Tok, toks, p2 + 1, hooks)
                          : _Result_map(
                              (k: number) => _tuple([] as SeqElem[], k),
                              expectTok(TRbrace as Tok, toks, p2),
                            ),
                      ),
                parseExpr$(toks, p1, hooks),
              );
            }
          }
        },
        expectTok(TLbrace as Tok, toks, p),
      ),
    expectTok(THash as Tok, toks, pos),
  );
};
const parseGuardExpr = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> =>
  _Result_flatMap(
    ([cond, p]) => ternaryTail(toks, cond, p, true, hooks),
    parseExprBp(toks, 1, pos, hooks),
  );
const parseGuard = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Option<Expr>, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  if (typeof $match === "object" && $match._tag === "TId" && $match.value === "when") {
    return _Result_map(
      ([g, p]: [Expr, number]) => _tuple(Some(g) as Option<Expr>, p),
      parseGuardExpr(toks, pos + 1, hooks),
    );
  }
  return Ok(_tuple(None as Option<Expr>, pos)) as Result<[Option<Expr>, number], PErr>;
};
const altsLoop = (
  toks: LocTok[],
  pos: number,
  acc: Pattern[],
  lastSpan: SpanAt,
): Result<[Pattern[], number, SpanAt], PErr> =>
  tokAt(toks, pos).tok._tag === "TBar"
    ? _Result_flatMap(
        ([alt, p1]) => altsLoop(toks, p1, _Array_append(alt, acc), patSpan(alt)),
        parsePattern(toks, pos + 1),
      )
    : (Ok(_tuple(acc, pos, lastSpan)) as Result<[Pattern[], number, SpanAt], PErr>);
const armsLoop = (
  toks: LocTok[],
  pos: number,
  acc: MatchArm[],
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[MatchArm[], number], PErr> =>
  tokAt(toks, pos).tok._tag === "TBar"
    ? _Result_flatMap(
        ([first, p1]) =>
          _Result_flatMap(
            ([alts, p2, lastSpan]) =>
              ((pattern: Pattern) =>
                _Result_flatMap(
                  ([guard, p3]) =>
                    _Result_flatMap(
                      (p4: number) =>
                        _Result_flatMap(
                          ([body, p5]) =>
                            armsLoop(
                              toks,
                              p5,
                              _Array_append({ pattern: pattern, guard: guard, body: body }, acc),
                              hooks,
                            ),
                          parseExpr$(toks, p4, hooks),
                        ),
                      expectTok(TArrow as Tok, toks, p3),
                    ),
                  parseGuard(toks, p2, hooks),
                ))(length(alts) === 1 ? first : Ast.POr(alts, spanning(patSpan(first), lastSpan))),
            altsLoop(toks, p1, [first], patSpan(first)),
          ),
        parsePattern(toks, pos + 1),
      )
    : (Ok(_tuple(acc, pos)) as Result<[MatchArm[], number], PErr>);
const parseDo = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) => parseDoBlockFrom(toks, start, p, hooks),
    expectTok(TDo as Tok, toks, pos),
  );
};
const parseDoBlock = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => parseDoBlockFrom(toks, spanOf(tokAt(toks, pos)), pos, hooks);
const parseDoBlockFrom = (
  toks: LocTok[],
  start: SpanAt,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> =>
  _Result_flatMap(
    (p1: number) =>
      tokAt(toks, p1).tok._tag === "TRbrace"
        ? (errAt("do block needs a final expression", tokAt(toks, p1)) as Result<
            [Expr, number],
            PErr
          >)
        : _Result_flatMap(
            ([exprs, p2]) =>
              _Result_flatMap(
                (p3: number) =>
                  Ok(_tuple(Ast.EDo(exprs, toEnd(start, toks, p3)), p3)) as Result<
                    [Expr, number],
                    PErr
                  >,
                expectTok(TRbrace as Tok, toks, p2),
              ),
            parseDoExprs(toks, p1, [] as Expr[], hooks),
          ),
    expectTok(TLbrace as Tok, toks, pos),
  );
const parseDoExprs = (
  toks: LocTok[],
  pos: number,
  acc: Expr[],
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr[], number], PErr> =>
  _Result_flatMap(
    ([expr, p]) =>
      ((next: Expr[]) =>
        tokAt(toks, p).tok._tag === "TSemi"
          ? nextDoExprs(toks, p, next, hooks)
          : (Ok(_tuple(next, p)) as Result<[Expr[], number], PErr>))(_Array_append(expr, acc)),
    tokAt(toks, pos).tok._tag === "TLet"
      ? parseLetIn(toks, pos, true, hooks)
      : parseExpr$(toks, pos, hooks),
  );
const nextDoExprs = (
  toks: LocTok[],
  pos: number,
  acc: Expr[],
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr[], number], PErr> =>
  tokAt(toks, pos + 1).tok._tag === "TRbrace"
    ? (errAt("do block cannot end with a semicolon", tokAt(toks, pos)) as Result<
        [Expr[], number],
        PErr
      >)
    : parseDoExprs(toks, pos + 1, acc, hooks);
const parseLoop = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        (p1: number) =>
          _Result_flatMap(
            ([params, p2]) =>
              _Result_flatMap(
                (p3: number) =>
                  _Result_flatMap(
                    (p4: number) =>
                      _Result_flatMap(
                        ([body, p5]) =>
                          _Result_map(
                            (p6: number) =>
                              _tuple(Ast.ELoop(params, body, toEnd(start, toks, p6)), p6),
                            expectTok(TRbrace as Tok, toks, p5),
                          ),
                        parseExpr$(toks, p4, hooks),
                      ),
                    expectTok(TLbrace as Tok, toks, p3),
                  ),
                expectTok(TRparen as Tok, toks, p2),
              ),
            loopParamsLoop(toks, p1, [] as LoopParam[], hooks),
          ),
        expectTok(TLparen as Tok, toks, p),
      ),
    expectTok(TLoop as Tok, toks, pos),
  );
};
const loopParamsLoop = (
  toks: LocTok[],
  pos: number,
  acc: LoopParam[],
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[LoopParam[], number], PErr> =>
  _Result_flatMap(
    ([id, pid]) =>
      _Result_flatMap(
        (p: number) =>
          _Result_flatMap(
            ([init, p1]) =>
              ((next: LoopParam[]) => {
                const $match = tokAt(toks, p1).tok;
                switch ($match._tag) {
                  case "TComma": {
                    return loopParamsLoop(toks, p1 + 1, next, hooks);
                  }
                  default: {
                    return Ok(_tuple(next, p1)) as Result<[LoopParam[], number], PErr>;
                  }
                }
              })(_Array_append({ name: id.name, nameSpan: id.span, init: init }, acc)),
            parseExpr$(toks, p, hooks),
          ),
        expectTok(TEq as Tok, toks, pid),
      ),
    expectId(toks, pos),
  );
const parseRecur = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        (p1: number) => {
          const $match = tokAt(toks, p1).tok;
          switch ($match._tag) {
            case "TRparen": {
              return Ok(
                _tuple(Ast.ERecur([] as Expr[], toEnd(start, toks, p1 + 1)), p1 + 1),
              ) as Result<[Expr, number], PErr>;
            }
            default: {
              return _Result_flatMap(
                ([args, p2]) =>
                  Ok(_tuple(Ast.ERecur(args, toEnd(start, toks, p2)), p2)) as Result<
                    [Expr, number],
                    PErr
                  >,
                sepTo(
                  TRparen as Tok,
                  (
                    hooked as unknown as _Curry<
                      [
                        (
                          a: LocTok[],
                          b: number,
                          c: ((
                            a: LocTok[],
                            b: number,
                            c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                          ) => Result<Option<[Expr, number]>, PErr>)[],
                        ) => Result<[Expr, number], PErr>,
                        ((
                          a: LocTok[],
                          b: number,
                          c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
                        ) => Result<Option<[Expr, number]>, PErr>)[],
                        LocTok[],
                        number,
                      ],
                      Result<[Expr, number], PErr>
                    >
                  )(parseExpr, hooks),
                  toks,
                  p1,
                  [] as Expr[],
                ),
              );
            }
          }
        },
        expectTok(TLparen as Tok, toks, p),
      ),
    expectTok(TRecur as Tok, toks, pos),
  );
};
const parseMatch = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p: number) =>
      _Result_flatMap(
        ([scrutinee, p1]) =>
          _Result_flatMap(
            (p2: number) =>
              _Result_flatMap(
                ([arms, p3]) => {
                  const $match = length(arms);
                  if ($match === 0) {
                    return errAt("switch needs at least one | arm", tokAt(toks, p3)) as Result<
                      [Expr, number],
                      PErr
                    >;
                  }
                  return _Result_map(
                    (p4: number) => _tuple(Ast.EMatch(scrutinee, arms, toEnd(start, toks, p4)), p4),
                    expectTok(TRbrace as Tok, toks, p3),
                  );
                },
                armsLoop(toks, p2, [] as MatchArm[], hooks),
              ),
            expectTok(TLbrace as Tok, toks, p1),
          ),
        parseExpr$(toks, p, hooks),
      ),
    expectTok(TSwitch as Tok, toks, pos),
  );
};
