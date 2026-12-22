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

/**
 * One slot in `f(…)`: a positional expression, or `~name` / `~name = e`.
 */
export type CallPart =
  | { _tag: "CPPos"; value: Expr }
  | { _tag: "CPLab"; name: string; value: Expr; labelSpan: SpanAt };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Array_prepend,
  _Option_isSome,
  _Result_flatMap,
  _Result_map,
  _curry,
  _keyOf,
  _tuple,
  eq,
  length,
  lt,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, patSpan } from "../ast/spans";
import { labelOf } from "../ast/walk";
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
  keywordText,
  expectLabel,
  expectIn,
  sepBy,
  sepByH,
  listUntil,
  listUntilH,
} from "./cursor";
import { parsePattern } from "./parse-pat";
import { parseTypeExpr } from "./parse-type";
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
      if ($loopMatch._tag === "TLparen") {
        const $recur0 = toks;
        const $recur1 = k + 1;
        const $recur2 = depth + 1;
        toks = $recur0;
        k = $recur1;
        depth = $recur2;
        continue;
      }
      if ($loopMatch._tag === "TRparen") {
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
      if ($loopMatch._tag === "TEof") {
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
const parseParam = (toks: LocTok[], pos: number): Result<[LamParam, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TLbrace": {
      return _Result_flatMap(
        ([fields, p]) =>
          _Result_flatMap(
            (p2) =>
              Ok(
                _tuple(
                  Ast.LPSpanned(
                    Ast.LPRecord(map((f: Name) => f.name, fields)),
                    map((f: Name) => f.span, fields),
                  ),
                  p2,
                ),
              ) as Result<[LamParam, number], PErr>,
            expectTok(TRbrace as Tok, toks, p),
          ),
        listUntil(TRbrace as Tok, expectId, toks, pos + 1),
      );
    }
    case "TLparen": {
      return _Result_flatMap(
        ([names, p]) =>
          _Result_flatMap(
            (p2) =>
              Ok(
                ((_v) =>
                  _v.length === 1
                    ? (([single]) =>
                        _tuple(
                          Ast.LPSpanned(Ast.LPName(single.name, None as Option<TypeExpr>), [
                            single.span,
                          ]),
                          p2,
                        ))(_v)
                    : ((many) =>
                        _tuple(
                          Ast.LPSpanned(
                            Ast.LPTuple(map((n: Name) => n.name, many)),
                            map((n: Name) => n.span, many),
                          ),
                          p2,
                        ))(_v))(names),
              ) as Result<[LamParam, number], PErr>,
            expectTok(TRparen as Tok, toks, p),
          ),
        sepBy(expectId, toks, pos + 1, [] as Name[]),
      );
    }
    default: {
      return _Result_flatMap(
        ([nm, p]) =>
          tokAt(toks, p).tok._tag === "TColon"
            ? _Result_map(
                ([annot, p2]: [TypeExpr, number]) =>
                  _tuple(
                    Ast.LPSpanned(Ast.LPName(nm.name, Some(annot) as Option<TypeExpr>), [nm.span]),
                    p2,
                  ),
                parseTypeExpr(toks, p + 1),
              )
            : (Ok(
                _tuple(Ast.LPSpanned(Ast.LPName(nm.name, None as Option<TypeExpr>), [nm.span]), p),
              ) as Result<[LamParam, number], PErr>),
        expectId(toks, pos),
      );
    }
  }
};
/**
 * `~name`, `~name?`, `~name: T`, `~name = e`, `~name: T = e` (ADR 0098 §2).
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
): Result<[LamParam, number], PErr> =>
  _Result_flatMap(
    (p0) =>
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
                            Ast.LPSpanned(
                              Ast.LPLabeled(nm.name, annot, optional, Some(d) as Option<Expr>),
                              [nm.span],
                            ),
                            k,
                          ),
                        parseExpr$(toks, p3 + 1, hooks),
                      )
                    : (Ok(
                        _tuple(
                          Ast.LPSpanned(
                            Ast.LPLabeled(nm.name, annot, optional, None as Option<Expr>),
                            [nm.span],
                          ),
                          p3,
                        ),
                      ) as Result<[LamParam, number], PErr>),
                tokAt(toks, p2).tok._tag === "TColon"
                  ? _Result_map(
                      ([t, k]: [TypeExpr, number]) => _tuple(Some(t) as Option<TypeExpr>, k),
                      parseTypeExpr(toks, p2 + 1),
                    )
                  : (Ok(_tuple(None as Option<TypeExpr>, p2)) as Result<
                      [Option<TypeExpr>, number],
                      PErr
                    >),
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
): Result<[LamParam, number], PErr> =>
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
  Result<[LamParam, number], PErr>
> = _curry(3, parseLamParam$);
/**
 * True when every labeled parameter (if any) sits after every positional one.
 */
const labeledTrailing = (params: LamParam[], seen: boolean): boolean =>
  ((_v) =>
    _v.length === 0
      ? true
      : _v.length >= 1
        ? (([p, ...rest]) =>
            _Option_isSome(labelOf(p))
              ? labeledTrailing(rest, true)
              : !seen && labeledTrailing(rest, false))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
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
        (p) =>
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
        (p) =>
          _Result_flatMap(
            ([params, p2]) =>
              _Result_flatMap(
                (p3) =>
                  labeledTrailing(params, false)
                    ? _Result_flatMap(
                        (p4) =>
                          _Result_flatMap(
                            ([body, p5]) =>
                              Ok(
                                _tuple(Ast.ELambda(params, body, toEnd(start, toks, p5)), p5),
                              ) as Result<[Expr, number], PErr>,
                            parseLambdaBody(toks, p4, hooks),
                          ),
                        expectTok(TArrow as Tok, toks, p3),
                      )
                    : (errAt(
                        "labeled parameters must be a trailing group",
                        tokAt(toks, p),
                      ) as Result<[Expr, number], PErr>),
                expectTok(TRparen as Tok, toks, p2),
              ),
            listUntilH(TRparen as Tok, parseLamParam, toks, p, hooks),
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
  tokAt(toks, pos).tok._tag === "TLbrace" && arrowBodyIsDoBlock(toks, pos, 0)
    ? parseDoBlock(toks, pos, hooks)
    : parseExpr$(toks, pos, hooks);
const arrowBodyIsDoBlock = (toks: LocTok[], pos: number, depth: number): boolean => {
  while (true) {
    {
      const $loopMatch = tokAt(toks, pos).tok;
      if ($loopMatch._tag === "TLbrace") {
        const $recur0 = toks;
        const $recur1 = pos + 1;
        const $recur2 = depth + 1;
        toks = $recur0;
        pos = $recur1;
        depth = $recur2;
        continue;
      }
      if ($loopMatch._tag === "TRbrace") {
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
      if ($loopMatch._tag === "TSemi") {
        return depth === 1 || arrowBodyIsDoBlock(toks, pos + 1, depth);
      }
      if ($loopMatch._tag === "TEof") {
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
const parseLetIn = (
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
    (p) =>
      tokAt(toks, p).tok._tag === "TQuestion" || tokAt(toks, p).tok._tag === "TBang"
        ? ((monad: string) =>
            ((paramSpan: SpanAt) =>
              _Result_flatMap(
                ([param, p1]) =>
                  _Result_flatMap(
                    (p2) =>
                      _Result_flatMap(
                        ([value, p3]) =>
                          _Result_flatMap(
                            (p4) =>
                              _Result_flatMap(
                                ([body, p5]) =>
                                  Ok(
                                    _tuple(
                                      Ast.ELetBind(
                                        param,
                                        paramSpan,
                                        monad,
                                        value,
                                        body,
                                        toEnd(start, toks, p5),
                                      ),
                                      p5,
                                    ),
                                  ) as Result<[Expr, number], PErr>,
                                parseExpr$(toks, p4, hooks),
                              ),
                            expectIn(toks, p3),
                          ),
                        parseExpr$(toks, p2, hooks),
                      ),
                    expectTok(TEq as Tok, toks, p1),
                  ),
                parseParam(toks, p + 1),
              ))(spanOf(tokAt(toks, p + 1))))(
            tokAt(toks, p).tok._tag === "TQuestion" ? "Result" : "Task",
          )
        : tokAt(toks, p).tok._tag === "TLparen"
          ? ((paramStart: SpanAt) =>
              _Result_flatMap(
                ([param, p1]) =>
                  _Result_flatMap(
                    (p2) =>
                      _Result_flatMap(
                        ([value, p3]) =>
                          _Result_flatMap(
                            (p4) =>
                              _Result_flatMap(
                                ([body, p5]) =>
                                  ((fn: Expr) =>
                                    Ok(
                                      _tuple(
                                        Ast.ECall(
                                          fn,
                                          [value],
                                          None as Option<string>,
                                          toEnd(start, toks, p5),
                                        ),
                                        p5,
                                      ),
                                    ) as Result<[Expr, number], PErr>)(
                                    Ast.ELambda([param], body, toEnd(paramStart, toks, p5)),
                                  ),
                                parseExpr$(toks, p4, hooks),
                              ),
                            expectIn(toks, p3),
                          ),
                        parseExpr$(toks, p2, hooks),
                      ),
                    expectTok(TEq as Tok, toks, p1),
                  ),
                parseParam(toks, p),
              ))(spanOf(tokAt(toks, p)))
          : _Result_flatMap(
              ([nm, p1]) =>
                _Result_flatMap(
                  ([annot, pA]) =>
                    _Result_flatMap(
                      (p2) =>
                        _Result_flatMap(
                          ([value, p3]) =>
                            _Result_flatMap(
                              (p4) =>
                                _Result_flatMap(
                                  ([body, p5]) =>
                                    Ok(
                                      _tuple(
                                        Ast.ELetIn(
                                          nm.name,
                                          nm.span,
                                          annot,
                                          value,
                                          body,
                                          toEnd(start, toks, p5),
                                        ),
                                        p5,
                                      ),
                                    ) as Result<[Expr, number], PErr>,
                                  parseExpr$(toks, p4, hooks),
                                ),
                              expectIn(toks, p3),
                            ),
                          parseExpr$(toks, p2, hooks),
                        ),
                      expectTok(TEq as Tok, toks, pA),
                    ),
                  tokAt(toks, p1).tok._tag === "TColon"
                    ? _Result_map(
                        ([ty, k]: [TypeExpr, number]) => _tuple(Some(ty) as Option<TypeExpr>, k),
                        parseTypeExpr(toks, p1 + 1),
                      )
                    : (Ok(_tuple(None as Option<TypeExpr>, p1)) as Result<
                        [Option<TypeExpr>, number],
                        PErr
                      >),
                ),
              expectId(toks, p),
            ),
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
const PIPE_BP: number = 5;
const COMPOSE_BP: number = 6;
const OR_BP: number = 7;
const AND_BP: number = 7;
const CMP_BP: number = 8;
const CONCAT_BP: number = 10;
const ADD_BP: number = 10;
const BACKTICK_BP: number = 15;
const MUL_BP: number = 20;
const FAST_PIPE_BP: number = 21;
const mkBinCall = (fnName: string, opSpan: SpanAt, left: Expr, right: Expr): Expr =>
  Ast.ECall(
    Ast.ERef(fnName, opSpan),
    [left, right],
    Some("op") as Option<string>,
    spanning(exprSpan(left), exprSpan(right)),
  );
const opFnName: (t: Tok) => string = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TPlus": {
      return "add";
    }
    case "TMinus": {
      return "sub";
    }
    case "TStar": {
      return "mul";
    }
    case "TSlash": {
      return "div";
    }
    case "TPercent": {
      return "mod";
    }
    case "TAndand": {
      return "and";
    }
    case "TOror": {
      return "or";
    }
    case "TConcat": {
      return "concat";
    }
    case "TEqeq": {
      return "eq";
    }
    case "TLt": {
      return "lt";
    }
    case "TLte": {
      return "lte";
    }
    case "TGt": {
      return "gt";
    }
    case "TGte": {
      return "gte";
    }
    default: {
      return "eq";
    }
  }
};
const isSectionOp: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TPlus": {
      return true;
    }
    case "TMinus": {
      return true;
    }
    case "TStar": {
      return true;
    }
    case "TSlash": {
      return true;
    }
    case "TPercent": {
      return true;
    }
    case "TAndand": {
      return true;
    }
    case "TOror": {
      return true;
    }
    case "TConcat": {
      return true;
    }
    case "TEqeq": {
      return true;
    }
    case "TNeq": {
      return true;
    }
    case "TLt": {
      return true;
    }
    case "TLte": {
      return true;
    }
    case "TGt": {
      return true;
    }
    case "TGte": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const sectionBody = (opTok: Tok, x: Expr, y: Expr, opSpan: SpanAt): Expr => {
  const full: SpanAt = spanning(exprSpan(x), exprSpan(y));
  return opTok._tag === "TNeq"
    ? Ast.ECall(
        Ast.ERef("not", opSpan),
        [mkBinCall("eq", opSpan, x, y)],
        Some("op") as Option<string>,
        full,
      )
    : mkBinCall(opFnName(opTok), opSpan, x, y);
};
const sectionLeft: <A>(provided: Expr, opLt: { end: number; start: number; tok: Tok } & A) => Expr =
  _curry(2, <A>(provided: Expr, opLt: { end: number; start: number; tok: Tok } & A) => {
    const opSpan: SpanAt = spanOf(opLt);
    const paramRef: Expr = Ast.ERef("$s", opSpan);
    return Ast.ELambda(
      [Ast.LPName("$s", None as Option<TypeExpr>)],
      sectionBody(opLt.tok, provided, paramRef, opSpan),
      spanning(exprSpan(provided), opSpan),
    );
  });
const parseRightSection = (
  toks: LocTok[],
  lparenSpan: SpanAt,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Expr, number], PErr> => {
  const lt = tokAt(toks, pos);
  return _Result_flatMap(
    ([y, p1]) =>
      _Result_flatMap(
        (p2) =>
          ((paramRef: Expr) =>
            Ok(
              _tuple(
                Ast.ELambda(
                  [Ast.LPName("$s", None as Option<TypeExpr>)],
                  sectionBody(lt.tok, paramRef, y, spanOf(lt)),
                  toEnd(lparenSpan, toks, p2),
                ),
                p2,
              ),
            ) as Result<[Expr, number], PErr>)(Ast.ERef("$s", spanOf(lt))),
        expectTok(TRparen as Tok, toks, p1),
      ),
    parseExpr$(toks, pos + 1, hooks),
  );
};
const binCallOrLeftSection = (
  toks: LocTok[],
  left: Expr,
  lt: LocTok,
  pos: number,
  bp: number,
  fnName: string,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<{ left: Expr; p: number; matched: boolean }, PErr> =>
  tokAt(toks, pos + 1).tok._tag === "TRparen"
    ? (Ok({ left: sectionLeft(left, lt), p: pos + 1, matched: true }) as Result<
        { left: Expr; p: number; matched: boolean },
        PErr
      >)
    : _Result_flatMap(
        ([right, p]) =>
          Ok({ left: mkBinCall(fnName, spanOf(lt), left, right), p: p, matched: true }) as Result<
            { left: Expr; p: number; matched: boolean },
            PErr
          >,
        parseExprBp(toks, bp + 1, pos + 1, hooks),
      );
const isCmpTok: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TEqeq": {
      return true;
    }
    case "TNeq": {
      return true;
    }
    case "TLt": {
      return true;
    }
    case "TLte": {
      return true;
    }
    case "TGt": {
      return true;
    }
    case "TGte": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const cmpFnName: (t: Tok) => string = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TLt": {
      return "lt";
    }
    case "TLte": {
      return "lte";
    }
    case "TGt": {
      return "gt";
    }
    case "TGte": {
      return "gte";
    }
    default: {
      return "eq";
    }
  }
};
const parseInfix = (
  toks: LocTok[],
  minBp: number,
  left: Expr,
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<{ left: Expr; p: number; matched: boolean }, PErr> => {
  const lt = tokAt(toks, pos);
  return lt.tok._tag === "TPipe" && PIPE_BP >= minBp
    ? _Result_flatMap(
        ([right, p]) =>
          Ok({
            left: Ast.EPipe(left, right, false, spanning(exprSpan(left), exprSpan(right))),
            p: p,
            matched: true,
          }) as Result<{ left: Expr; p: number; matched: boolean }, PErr>,
        parseAtomOrCall(toks, pos + 1, hooks),
      )
    : lt.tok._tag === "TTarrow" && FAST_PIPE_BP >= minBp
      ? _Result_flatMap(
          ([right, p]) =>
            ((_v) =>
              _v._tag === "ECall"
                ? (({ span: rightSpan }) =>
                    Ok({
                      left: Ast.EPipe(left, right, true, spanning(exprSpan(left), rightSpan)),
                      p: p,
                      matched: true,
                    }) as Result<{ left: Expr; p: number; matched: boolean }, PErr>)(_v)
                : (errAt(
                    "fast pipe needs a call on the right, like `a -> f(b)`; use `|>` for a bare function or operator section, like `a |> f` or `a |> (+ 3)`",
                    lt,
                  ) as Result<{ left: Expr; p: number; matched: boolean }, PErr>))(right),
          parseAtomOrCall(toks, pos + 1, hooks),
        )
      : composeAt(toks, pos) && COMPOSE_BP >= minBp
        ? _Result_flatMap(
            ([right, p]) =>
              ((opSpan: SpanAt) =>
                ((xRef: Expr) =>
                  ((innerCall: Expr) =>
                    ((outerCall: Expr) =>
                      ((fn: Expr) =>
                        Ok({ left: fn, p: p, matched: true }) as Result<
                          { left: Expr; p: number; matched: boolean },
                          PErr
                        >)(
                        Ast.ELambda(
                          [Ast.LPName("$x", None as Option<TypeExpr>)],
                          outerCall,
                          spanning(exprSpan(left), exprSpan(right)),
                        ),
                      ))(
                      Ast.ECall(
                        right,
                        [innerCall],
                        None as Option<string>,
                        spanning(exprSpan(left), exprSpan(right)),
                      ),
                    ))(
                    Ast.ECall(
                      left,
                      [xRef],
                      None as Option<string>,
                      spanning(exprSpan(left), opSpan),
                    ),
                  ))(Ast.ERef("$x", opSpan)))({ start: lt.start, end: lt.start + 2 }),
            parseExprBp(toks, COMPOSE_BP + 1, pos + 2, hooks),
          )
        : isCmpTok(lt.tok) && !composeAt(toks, pos) && CMP_BP >= minBp
          ? tokAt(toks, pos + 1).tok._tag === "TRparen"
            ? (Ok({ left: sectionLeft(left, lt), p: pos + 1, matched: true }) as Result<
                { left: Expr; p: number; matched: boolean },
                PErr
              >)
            : _Result_flatMap(
                ([right, p]) =>
                  ((opSpan: SpanAt) =>
                    ((inner: Expr) =>
                      ((result: Expr) =>
                        Ok({ left: result, p: p, matched: true }) as Result<
                          { left: Expr; p: number; matched: boolean },
                          PErr
                        >)(
                        lt.tok._tag === "TNeq"
                          ? Ast.ECall(
                              Ast.ERef("not", opSpan),
                              [inner],
                              Some("op") as Option<string>,
                              spanning(exprSpan(left), exprSpan(right)),
                            )
                          : inner,
                      ))(mkBinCall(cmpFnName(lt.tok), opSpan, left, right)))(spanOf(lt)),
                parseExprBp(toks, CMP_BP + 1, pos + 1, hooks),
              )
          : (lt.tok._tag === "TAndand" || lt.tok._tag === "TOror") &&
              (lt.tok._tag === "TAndand" ? AND_BP : OR_BP) >= minBp
            ? ((bp: number) =>
                ((fnName: string) => binCallOrLeftSection(toks, left, lt, pos, bp, fnName, hooks))(
                  lt.tok._tag === "TAndand" ? "and" : "or",
                ))(lt.tok._tag === "TAndand" ? AND_BP : OR_BP)
            : lt.tok._tag === "TConcat" && CONCAT_BP >= minBp
              ? binCallOrLeftSection(toks, left, lt, pos, CONCAT_BP, "concat", hooks)
              : lt.tok._tag === "TBacktick" && BACKTICK_BP >= minBp
                ? _Result_flatMap(
                    ([fnExpr, p1]) =>
                      _Result_flatMap(
                        (p2) =>
                          _Result_flatMap(
                            ([right, p3]) =>
                              Ok({
                                left: Ast.ECall(
                                  fnExpr,
                                  [left, right],
                                  None as Option<string>,
                                  spanning(exprSpan(left), exprSpan(right)),
                                ),
                                p: p3,
                                matched: true,
                              }) as Result<{ left: Expr; p: number; matched: boolean }, PErr>,
                            parseExprBp(toks, BACKTICK_BP + 1, p2, hooks),
                          ),
                        expectTok(TBacktick as Tok, toks, p1),
                      ),
                    parseAtomOrCall(toks, pos + 1, hooks),
                  )
                : (lt.tok._tag === "TPlus" || lt.tok._tag === "TMinus") && ADD_BP >= minBp
                  ? ((fnName: string) =>
                      binCallOrLeftSection(toks, left, lt, pos, ADD_BP, fnName, hooks))(
                      lt.tok._tag === "TPlus" ? "add" : "sub",
                    )
                  : (lt.tok._tag === "TStar" ||
                        lt.tok._tag === "TSlash" ||
                        lt.tok._tag === "TPercent") &&
                      MUL_BP >= minBp
                    ? ((fnName: string) =>
                        binCallOrLeftSection(toks, left, lt, pos, MUL_BP, fnName, hooks))(
                        lt.tok._tag === "TStar" ? "mul" : lt.tok._tag === "TSlash" ? "div" : "mod",
                      )
                    : (Ok({ left: left, p: pos, matched: false }) as Result<
                        { left: Expr; p: number; matched: boolean },
                        PErr
                      >);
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
): Result<[Expr, number], PErr> =>
  _Result_flatMap(
    (res) =>
      res.matched
        ? infixLoop(toks, minBp, res.left, res.p, hooks)
        : (Ok(_tuple(res.left, res.p)) as Result<[Expr, number], PErr>),
    parseInfix(toks, minBp, left, pos, hooks),
  );
const ternaryTail = (
  toks: LocTok[],
  cond: Expr,
  pos: number,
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
            (p2) =>
              _Result_flatMap(
                ([elseE, p3]) =>
                  Ok(
                    _tuple(
                      Ast.ETernary(cond, thenE, elseE, spanning(exprSpan(cond), exprSpan(elseE))),
                      p3,
                    ),
                  ) as Result<[Expr, number], PErr>,
                parseExpr$(toks, p2, hooks),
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
      return parseLetIn(toks, pos, hooks);
    }
    default: {
      return minBp === 0 && looksLikeLambda(toks, pos)
        ? parseLambda(toks, pos, hooks)
        : _Result_flatMap(
            ([left, p]) =>
              _Result_flatMap(
                ([left2, p2]) =>
                  minBp === 0
                    ? ternaryTail(toks, left2, p2, hooks)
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
): Result<[Expr[], CallPart[]], PErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(positional, labeled)) as Result<[Expr[], CallPart[]], PErr>)
      : _v.length >= 1
        ? (([p, ...rest]) =>
            ((_v) =>
              _v._tag === "CPLab"
                ? splitCallParts(rest, positional, _Array_append(p, labeled))
                : _v._tag === "CPPos"
                  ? (({ value }) =>
                      ((_v) =>
                        _v.length === 0
                          ? splitCallParts(rest, _Array_append(value, positional), labeled)
                          : (errAt(
                              "labeled arguments must be a trailing group",
                              callPartSpan(p),
                            ) as Result<[Expr[], CallPart[]], PErr>))(labeled))(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(p))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(parts);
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
const unionSpans = (parts: CallPart[], acc: SpanAt): SpanAt =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([p, ...rest]) => unionSpans(rest, spanning(acc, callPartSpan(p))))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(parts);
/**
 * A trailing labeled group collapses to one record argument, tagged
 * `origin = Some("labeled")` so the formatter can re-fold the sugar.
 */
const callArgsOf: (parts: CallPart[]) => Result<[Expr[], Option<string>], PErr> = (
  parts: CallPart[],
) =>
  _Result_map(
    ([positional, labeled]: [Expr[], CallPart[]]) =>
      ((_v) =>
        _v.length === 0
          ? _tuple(positional, None as Option<string>)
          : _v.length >= 1
            ? (([first, ...rest]) =>
                _tuple(
                  _Array_append(
                    Ast.ERecord(
                      map(labeledField, labeled),
                      None as Option<Expr>,
                      unionSpans(rest, callPartSpan(first)),
                    ),
                    positional,
                  ),
                  Some("labeled") as Option<string>,
                ))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(labeled),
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
        ([parts, p]) =>
          _Result_flatMap(
            (p2) =>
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
            expectTok(TRparen as Tok, toks, p),
          ),
        listUntilH(TRparen as Tok, parseCallPart, toks, pos + 1, hooks),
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
        (claimed) =>
          ((_v) =>
            _v._tag === "Some"
              ? (({ value: [e, p] }) => Ok(_tuple(e, p)) as Result<[Expr, number], PErr>)(
                  _v as Extract<Option<[Expr, number]>, { _tag: "Some" }>,
                )
              : _v._tag === "None"
                ? ((_v) =>
                    _v._tag === "TNum"
                      ? (({ value, raw }) =>
                          Ok(_tuple(Ast.ENum(value, raw, sp), pos + 1)) as Result<
                            [Expr, number],
                            PErr
                          >)(_v)
                      : _v._tag === "TBool"
                        ? (({ value }) =>
                            Ok(_tuple(Ast.EBool(value, sp), pos + 1)) as Result<
                              [Expr, number],
                              PErr
                            >)(_v)
                        : _v._tag === "TStr"
                          ? (({ value }) =>
                              Ok(_tuple(Ast.EStr(value, sp), pos + 1)) as Result<
                                [Expr, number],
                                PErr
                              >)(_v)
                          : _v._tag === "TId"
                            ? (({ value: name }) =>
                                Ok(_tuple(Ast.ERef(name, sp), pos + 1)) as Result<
                                  [Expr, number],
                                  PErr
                                >)(_v)
                            : _v._tag === "TLparen"
                              ? ((nxt) =>
                                  nxt.tok._tag === "TRparen"
                                    ? (Ok(
                                        _tuple(Ast.EUnit(toEnd(sp, toks, pos + 2)), pos + 2),
                                      ) as Result<[Expr, number], PErr>)
                                    : isSectionOp(nxt.tok) && nxt.tok._tag !== "TMinus"
                                      ? parseRightSection(toks, sp, pos + 1, hooks)
                                      : _Result_flatMap(
                                          ([first, p]) =>
                                            tokAt(toks, p).tok._tag === "TComma"
                                              ? _Result_flatMap(
                                                  ([elements, p2]) =>
                                                    _Result_flatMap(
                                                      (p3) =>
                                                        Ok(
                                                          _tuple(
                                                            Ast.ETuple(
                                                              elements,
                                                              toEnd(sp, toks, p3),
                                                            ),
                                                            p3,
                                                          ),
                                                        ) as Result<[Expr, number], PErr>,
                                                      expectTok(TRparen as Tok, toks, p2),
                                                    ),
                                                  sepByH(parseExpr, toks, p + 1, [first], hooks),
                                                )
                                              : _Result_map(
                                                  (p2: number) => _tuple(first, p2),
                                                  expectTok(TRparen as Tok, toks, p),
                                                ),
                                          parseExpr$(toks, pos + 1, hooks),
                                        ))(tokAt(toks, pos + 1))
                              : ((t) =>
                                  errAt(`unexpected token ${tokName(t)}`, lt) as Result<
                                    [Expr, number],
                                    PErr
                                  >)(_v))(lt.tok)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(claimed),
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
        ((lt) =>
          ((_v) =>
            _v._tag === "TTmplMid"
              ? (({ value }) =>
                  parseInterpLoop(
                    toks,
                    p + 1,
                    start,
                    _Array_append(Ast.IPLit(value), acc2),
                    hooks,
                  ))(_v)
              : _v._tag === "TTmplEnd"
                ? (({ value }) =>
                    Ok(
                      _tuple(
                        Ast.EInterp(
                          _Array_append(Ast.IPLit(value), acc2),
                          toEnd(start, toks, p + 1),
                        ),
                        p + 1,
                      ),
                    ) as Result<[Expr, number], PErr>)(_v)
                : ((t) =>
                    errAt(`expected \${...} to close, got ${tokName(t)}`, lt) as Result<
                      [Expr, number],
                      PErr
                    >)(_v))(lt.tok))(tokAt(toks, p)))(_Array_append(Ast.IPExpr(holeExpr), acc)),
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
    (p) =>
      tokAt(toks, p).tok._tag === "TSpread"
        ? _Result_flatMap(
            ([spreadExpr, p1]) =>
              _Result_flatMap(
                (p2) =>
                  _Result_flatMap(
                    ([fields, p3]) =>
                      _Result_flatMap(
                        (p4) =>
                          Ok(
                            _tuple(
                              Ast.ERecord(
                                fields,
                                Some(spreadExpr) as Option<Expr>,
                                toEnd(start, toks, p4),
                              ),
                              p4,
                            ),
                          ) as Result<[Expr, number], PErr>,
                        expectTok(TRbrace as Tok, toks, p3),
                      ),
                    listUntilH(TRbrace as Tok, parseField, toks, p2, hooks),
                  ),
                tokAt(toks, p1).tok._tag === "TRbrace"
                  ? (Ok(p1) as Result<number, PErr>)
                  : expectTok(TComma as Tok, toks, p1),
              ),
            parseExpr$(toks, p + 1, hooks),
          )
        : _Result_flatMap(
            ([fields, p1]) =>
              _Result_flatMap(
                (p2) =>
                  Ok(
                    _tuple(Ast.ERecord(fields, None as Option<Expr>, toEnd(start, toks, p2)), p2),
                  ) as Result<[Expr, number], PErr>,
                expectTok(TRbrace as Tok, toks, p1),
              ),
            listUntilH(TRbrace as Tok, parseField, toks, p, hooks),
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
    (p) =>
      _Result_flatMap(
        ([elements, p2]) =>
          _Result_flatMap(
            (p3) =>
              Ok(_tuple(Ast.EArr(elements, toEnd(start, toks, p3)), p3)) as Result<
                [Expr, number],
                PErr
              >,
            expectTok(TRbracket as Tok, toks, p2),
          ),
        listUntilH(TRbracket as Tok, parseSeqElem, toks, p, hooks),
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
    (p) =>
      _Result_flatMap(
        (p1) =>
          _Result_flatMap(
            ([elements, p2]) =>
              _Result_flatMap(
                (p3) =>
                  Ok(_tuple(Ast.EList(elements, toEnd(start, toks, p3)), p3)) as Result<
                    [Expr, number],
                    PErr
                  >,
                expectTok(TRbrace as Tok, toks, p2),
              ),
            listUntilH(TRbrace as Tok, parseSeqElem, toks, p1, hooks),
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
        (p2) =>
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
    (p) =>
      _Result_flatMap(
        (p1) =>
          tokAt(toks, p1).tok._tag === "TRbrace"
            ? _Result_flatMap(
                (p2) =>
                  Ok(_tuple(Ast.EMap([] as MapEntry[], toEnd(start, toks, p2)), p2)) as Result<
                    [Expr, number],
                    PErr
                  >,
                expectTok(TRbrace as Tok, toks, p1),
              )
            : tokAt(toks, p1).tok._tag === "TSpread"
              ? _Result_flatMap(
                  ([elements, p2]) =>
                    _Result_flatMap(
                      (p3) =>
                        Ok(_tuple(Ast.ESet(elements, toEnd(start, toks, p3)), p3)) as Result<
                          [Expr, number],
                          PErr
                        >,
                      expectTok(TRbrace as Tok, toks, p2),
                    ),
                  listUntilH(TRbrace as Tok, parseSeqElem, toks, p1, hooks),
                )
              : _Result_flatMap(
                  ([first, p2]) =>
                    tokAt(toks, p2).tok._tag === "TColon"
                      ? _Result_flatMap(
                          (p3) =>
                            _Result_flatMap(
                              ([value, p4]) =>
                                _Result_flatMap(
                                  ([rest, p5]) =>
                                    _Result_flatMap(
                                      (p6) =>
                                        Ok(
                                          _tuple(
                                            Ast.EMap(
                                              _Array_prepend({ key: first, value: value }, rest),
                                              toEnd(start, toks, p6),
                                            ),
                                            p6,
                                          ),
                                        ) as Result<[Expr, number], PErr>,
                                      expectTok(TRbrace as Tok, toks, p5),
                                    ),
                                  tokAt(toks, p4).tok._tag === "TComma"
                                    ? listUntilH(TRbrace as Tok, parseMapEntry, toks, p4 + 1, hooks)
                                    : (Ok(_tuple([] as MapEntry[], p4)) as Result<
                                        [MapEntry[], number],
                                        PErr
                                      >),
                                ),
                              parseExpr$(toks, p3, hooks),
                            ),
                          expectTok(TColon as Tok, toks, p2),
                        )
                      : _Result_flatMap(
                          ([rest, p3]) =>
                            _Result_flatMap(
                              (p4) =>
                                Ok(
                                  _tuple(
                                    Ast.ESet(
                                      _Array_prepend(Ast.SEExpr(first), rest),
                                      toEnd(start, toks, p4),
                                    ),
                                    p4,
                                  ),
                                ) as Result<[Expr, number], PErr>,
                              expectTok(TRbrace as Tok, toks, p3),
                            ),
                          tokAt(toks, p2).tok._tag === "TComma"
                            ? listUntilH(TRbrace as Tok, parseSeqElem, toks, p2 + 1, hooks)
                            : (Ok(_tuple([] as SeqElem[], p2)) as Result<
                                [SeqElem[], number],
                                PErr
                              >),
                        ),
                  parseExpr$(toks, p1, hooks),
                ),
        expectTok(TLbrace as Tok, toks, p),
      ),
    expectTok(THash as Tok, toks, pos),
  );
};
const parseGuard = (
  toks: LocTok[],
  pos: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Option<Expr>, number], PErr> =>
  ((_v) =>
    _v._tag === "TId" && _v.value === "when"
      ? _Result_map(
          ([g, p]: [Expr, number]) => _tuple(Some(g) as Option<Expr>, p),
          parseExpr$(toks, pos + 1, hooks),
        )
      : (Ok(_tuple(None as Option<Expr>, pos)) as Result<[Option<Expr>, number], PErr>))(
    tokAt(toks, pos).tok,
  );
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
                      (p4) =>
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
    (p) => parseDoBlockFrom(toks, start, p, hooks),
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
    (p1) =>
      tokAt(toks, p1).tok._tag === "TRbrace"
        ? (errAt("do block needs a final expression", tokAt(toks, p1)) as Result<
            [Expr, number],
            PErr
          >)
        : _Result_flatMap(
            ([exprs, p2]) =>
              tokAt(toks, p2).tok._tag === "TSemi"
                ? (errAt("do block cannot end with a semicolon", tokAt(toks, p2)) as Result<
                    [Expr, number],
                    PErr
                  >)
                : _Result_flatMap(
                    (p3) =>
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
          ? parseDoExprs(toks, p + 1, next, hooks)
          : (Ok(_tuple(next, p)) as Result<[Expr[], number], PErr>))(_Array_append(expr, acc)),
    parseExpr$(toks, pos, hooks),
  );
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
    (p) =>
      _Result_flatMap(
        (p1) =>
          _Result_flatMap(
            ([params, p2]) =>
              _Result_flatMap(
                (p3) =>
                  _Result_flatMap(
                    (p4) =>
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
        (p) =>
          _Result_flatMap(
            ([init, p1]) =>
              ((next: LoopParam[]) =>
                ((_v) =>
                  _v._tag === "TComma"
                    ? loopParamsLoop(toks, p1 + 1, next, hooks)
                    : (Ok(_tuple(next, p1)) as Result<[LoopParam[], number], PErr>))(
                  tokAt(toks, p1).tok,
                ))(_Array_append({ name: id.name, nameSpan: id.span, init: init }, acc)),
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
    (p) =>
      _Result_flatMap(
        (p1) =>
          ((_v) =>
            _v._tag === "TRparen"
              ? (Ok(_tuple(Ast.ERecur([] as Expr[], toEnd(start, toks, p1 + 1)), p1 + 1)) as Result<
                  [Expr, number],
                  PErr
                >)
              : _Result_flatMap(
                  ([args, p2]) =>
                    _Result_map(
                      (p3: number) => _tuple(Ast.ERecur(args, toEnd(start, toks, p3)), p3),
                      expectTok(TRparen as Tok, toks, p2),
                    ),
                  sepByH(parseExpr, toks, p1, [] as Expr[], hooks),
                ))(tokAt(toks, p1).tok),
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
    (p) =>
      _Result_flatMap(
        ([scrutinee, p1]) =>
          _Result_flatMap(
            (p2) =>
              _Result_flatMap(
                ([arms, p3]) =>
                  ((_v) =>
                    _v === 0
                      ? (errAt("switch needs at least one | arm", tokAt(toks, p3)) as Result<
                          [Expr, number],
                          PErr
                        >)
                      : _Result_map(
                          (p4: number) =>
                            _tuple(Ast.EMatch(scrutinee, arms, toEnd(start, toks, p4)), p4),
                          expectTok(TRbrace as Tok, toks, p3),
                        ))(length(arms)),
                armsLoop(toks, p2, [] as MatchArm[], hooks),
              ),
            expectTok(TLbrace as Tok, toks, p1),
          ),
        parseExpr$(toks, p, hooks),
      ),
    expectTok(TSwitch as Tok, toks, pos),
  );
};
