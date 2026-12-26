import type { LocTok, Tok } from "../lexer/lexer";
import type { Expr, Stmt } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { PErr } from "./cursor";
import type { IErr } from "../infer/infer-err";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_get,
  _Str_contains,
  _Str_fromCode,
  _curry,
  _done,
  _keyOf,
  _recur,
  length,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { parseHooksOf, resolvePluginsDefault } from "../extensions/extensions";
import { tokName, tokAt } from "./cursor";
import { parseStmt } from "./parse-stmt";
import {
  TLet,
  TType,
  TExtern,
  TSwitch,
  TLoop,
  TDo,
  TImport,
  TExport,
  TLparen,
  TRparen,
  TLbrace,
  TRbrace,
  TLbracket,
  TRbracket,
  TAt,
  THash,
  TBang,
  TNum,
  TBool,
  TStr,
  TTmplStart,
  TId,
  TEof,
} from "../lexer/lexer";
/**
 * Core sync set for panic-mode recovery: the language's own declaration keywords.
 * TEof always terminates. Plugin recovery anchors retired in ADR 0130;
 * the shipped parser carries the core set only.
 */
const isSyncTok: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return true;
    }
    case "TType": {
      return true;
    }
    case "TExtern": {
      return true;
    }
    case "TImport": {
      return true;
    }
    case "TExport": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isOpener: (t: Tok) => boolean = (t: Tok) =>
  t._tag === "TLparen" || t._tag === "TLbrace" || t._tag === "TLbracket";
const isCloser: (t: Tok) => boolean = (t: Tok) =>
  t._tag === "TRparen" || t._tag === "TRbrace" || t._tag === "TRbracket";
/**
 * Hard stop on pathological input, so one keystroke cannot publish a novel of
 * diagnostics (ADR 0045 decision 5).
 */
const maxParseErrors: number = 100;
/**
 * The first token at-or-after byte offset `at`, scanning forward from `pos`.
 * Recovering *by span* is what makes the rule mirrorable here: a `Result`
 * failure leaves no cursor behind, but the error record carries the offending
 * token's offsets, so TS and bootstrap resume on the same token.
 */
const resumeAt = (toks: LocTok[], pos: number, at: number): number =>
  pos + 1 < length(toks) && tokAt(toks, pos).start < at ? resumeAt(toks, pos + 1, at) : pos;
/**
 * Panic-mode skip: stop at the first sync token whose bracket depth relative to
 * the resume point is 0 — never inside a half-open record, argument list or
 * `switch` block, where a `let` is a `let … in`.
 */
const skipToSync = (toks: LocTok[], pos: number, depth: number): number => {
  const t: Tok = tokAt(toks, pos).tok;
  return t._tag === "TEof" || (depth === 0 && isSyncTok(t))
    ? pos
    : skipToSync(
        toks,
        pos + 1,
        isOpener(t) ? depth + 1 : isCloser(t) && depth > 0 ? depth - 1 : depth,
      );
};
/**
 * The skipped region as an `SError`, plus the position to resume parsing from.
 * Forward progress: when the offending token *is* the statement's own first
 * token there is nothing to rewind to, so consume one unconditionally.
 */
const recoverFrom: <B>(
  toks: LocTok[],
  before: number,
  failedAt: { start: number } & B,
  at: number,
) => { node: Stmt; pos: number } = _curry(
  4,
  <B>(toks: LocTok[], before: number, failedAt: { start: number } & B, at: number) => {
    const resume: number = resumeAt(toks, before, at);
    const start: number = resume === before ? before + 1 : resume;
    const final: number = skipToSync(toks, start, 0);
    return {
      node: Ast.SError({ start: failedAt.start, end: tokAt(toks, final - 1).end }),
      pos: final,
    };
  },
);
/**
 * The recovering statement loop: always yields statements (unparsable regions
 * become `SError`) plus every parse diagnostic in source order.
 */
const stmtsLoop = (
  toks: LocTok[],
  pos0: number,
  tmp0: number,
  acc0: Stmt[],
  diags0: PErr[],
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): { stmts: Stmt[]; diagnostics: PErr[] } => {
  let pos: number = pos0;
  let tmp: number = tmp0;
  let acc: Stmt[] = acc0;
  let diags: PErr[] = diags0;
  while (true) {
    if (tokAt(toks, pos).tok._tag === "TEof") {
      return { stmts: acc, diagnostics: diags };
    } else {
      {
        const failedAt: LocTok = tokAt(toks, pos);
        const _step = ((_v) =>
          _v._tag === "Ok"
            ? (({ value: [stmts, p, tmp2] }) =>
                p === pos
                  ? ((r: { node: Stmt; pos: number }) =>
                      _recur(
                        r.pos,
                        tmp,
                        _Array_append(r.node, acc),
                        _Array_append(
                          {
                            message: `unexpected token ${tokName(failedAt.tok)}`,
                            start: failedAt.start,
                            end: failedAt.end,
                          },
                          diags,
                        ),
                      ))(recoverFrom(toks, pos, failedAt, failedAt.start))
                  : _recur(p, tmp2, _Array_concat(acc, stmts), diags))(
                _v as Extract<Result<[Stmt[], number, number], PErr>, { _tag: "Ok" }>,
              )
            : _v._tag === "Err"
              ? (({ error: d }) =>
                  ((ds: PErr[]) => {
                    if (length(ds) >= maxParseErrors) {
                      return _done({
                        stmts: _Array_append(
                          Ast.SError({
                            start: failedAt.start,
                            end: tokAt(toks, length(toks) - 1).end,
                          }),
                          acc,
                        ),
                        diagnostics: _Array_append(
                          {
                            message: "too many parse errors; stopping",
                            start: failedAt.start,
                            end: failedAt.end,
                          },
                          ds,
                        ),
                      });
                    } else {
                      const r: { node: Stmt; pos: number } = recoverFrom(
                        toks,
                        pos,
                        failedAt,
                        d.start,
                      );
                      return _recur(r.pos, tmp, _Array_append(r.node, acc), ds);
                    }
                  })(_Array_append(d, diags)))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(parseStmt(toks, pos, tmp, hooks));
        if (_step._tag === "recur") {
          [pos, tmp, acc, diags] = _step.args;
          continue;
        }
        return _step.value;
      }
    }
  }
};
const opensStmt: (tok: Tok) => boolean = (tok: Tok) => {
  const $match = tok;
  switch ($match._tag) {
    case "TStr": {
      return true;
    }
    case "TTmplStart": {
      return true;
    }
    case "TId": {
      return true;
    }
    case "TNum": {
      return true;
    }
    case "TBool": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    case "TLbrace": {
      return true;
    }
    case "TAt": {
      return true;
    }
    case "THash": {
      return true;
    }
    case "TBang": {
      return true;
    }
    case "TLet": {
      return true;
    }
    case "TType": {
      return true;
    }
    case "TExtern": {
      return true;
    }
    case "TImport": {
      return true;
    }
    case "TExport": {
      return true;
    }
    case "TSwitch": {
      return true;
    }
    case "TLoop": {
      return true;
    }
    case "TDo": {
      return true;
    }
    case "TEof": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isOneLine: (v: string) => boolean = (v: string) =>
  !_Str_contains("\n", v) && !_Str_contains(_Str_fromCode(13), v);
/**
 * The directive prologue (ADR 0160): how many leading string literals stand
 * alone as statements. A bare string statement can never type as `()`, so
 * reading it as a directive changes no valid program. `"use open"` is one.
 * A directive is one line: a string with a line break stays a statement, so
 * its raw text never has to survive emit or formatting.
 */
const directiveCount: (toks: LocTok[]) => number = (toks: LocTok[]) => {
  let i: number = 0;
  while (true) {
    {
      const $loopMatch = tokAt(toks, i).tok;
      if ($loopMatch._tag === "TStr") {
        const { value: v } = $loopMatch;
        if (isOneLine(v)) {
          if (opensStmt(tokAt(toks, i + 1).tok)) {
            i = i + 1;
            continue;
          } else {
            return i;
          }
        }
      }
      return i;
    }
  }
};
/**
 * The recovering parse (ADR 0045). `parse` is the hard-fail wrapper over this;
 * tooling that wants the partial tree calls this and says so.
 */
export const parseRecovering: <A, B, C, D, E>(
  toks: LocTok[],
  pluginsOpt: Option<
    {
      name: string;
      parse: Option<
        (
          a: LocTok[],
          b: number,
          c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
        ) => Result<Option<[Expr, number]>, PErr>
      >;
      inferCall: Option<
        (
          a: A,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & D,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<B>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<C>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & E,
        ) => Option<string>
      >;
    }[]
  >,
) => { stmts: Stmt[]; diagnostics: PErr[] } = _curry(
  2,
  <A, B, C, D, E>(
    toks: LocTok[],
    pluginsOpt: Option<
      {
        name: string;
        parse: Option<
          (
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
          ) => Result<Option<[Expr, number]>, PErr>
        >;
        inferCall: Option<
          (
            a: A,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: {
              passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
              inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
              unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
              inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
            } & D,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<B>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<C>;
        bindingType: Option<
          (
            a: Expr,
            b: Ty,
            c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & E,
          ) => Option<string>
        >;
      }[]
    >,
  ) => {
    const hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[] = parseHooksOf(resolvePluginsDefault(pluginsOpt));
    return stmtsLoop(toks, directiveCount(toks), 0, [] as Stmt[], [] as PErr[], hooks);
  },
);
export const parse: (toks: LocTok[]) => Result<Stmt[], PErr> = (toks: LocTok[]) =>
  parseWith(toks, None);
/**
 * Hard-fail railway entry: the bootstrap railway carries one error record, so
 * this reports the first diagnostic in source order.
 * `pluginsOpt`: None = default builtins (JSX on); Some([]) = hard opt-out.
 */
export const parseWith: <A, B, C, D, E>(
  toks: LocTok[],
  pluginsOpt: Option<
    {
      name: string;
      parse: Option<
        (
          a: LocTok[],
          b: number,
          c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
        ) => Result<Option<[Expr, number]>, PErr>
      >;
      inferCall: Option<
        (
          a: A,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & D,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<B>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<C>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & E,
        ) => Option<string>
      >;
    }[]
  >,
) => Result<Stmt[], PErr> = _curry(
  2,
  <A, B, C, D, E>(
    toks: LocTok[],
    pluginsOpt: Option<
      {
        name: string;
        parse: Option<
          (
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
          ) => Result<Option<[Expr, number]>, PErr>
        >;
        inferCall: Option<
          (
            a: A,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: {
              passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
              inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
              unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
              inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
            } & D,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<B>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<C>;
        bindingType: Option<
          (
            a: Expr,
            b: Ty,
            c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & E,
          ) => Option<string>
        >;
      }[]
    >,
  ) => {
    const r: { stmts: Stmt[]; diagnostics: PErr[] } = parseRecovering(toks, pluginsOpt);
    const $match = _Array_get(0, r.diagnostics);
    switch ($match._tag) {
      case "Some": {
        const { value: d } = $match;
        return Err(d) as Result<Stmt[], PErr>;
      }
      case "None": {
        return Ok(r.stmts) as Result<Stmt[], PErr>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
