import type { Prologue } from "../lexer/str-scan";
import type { LocTok } from "../lexer/lexer";
import type { Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { FormatHooks } from "./format-api";
import type { FmtCtx } from "./print-expr";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Option_isSome,
  _Option_mapOr,
  _Result_unwrapOr,
  _Str_contains,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_trim,
  _curry,
  filter,
  lt,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { render } from "../doc/doc";
import { formatHooksFor } from "../extensions/extensions";
import { lex, TJsxText } from "../lexer/lexer";
import { scanPrologue } from "../lexer/str-scan";
import { namesOf } from "./arity";
import * as Comments from "./comments";
import { collectComments, noNotes, trimEnd } from "./comments";
import * as Fmt from "./format-api";
import { programDoc } from "./print-stmt";
const WIDTH: number = 80;
/**
 * A comment inside an unparsable region is part of the bytes `SError` re-emits
 * verbatim; attaching it too would print it twice.
 */
const inErrorSpan = (
  stmts: Stmt[],
  c: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean },
): boolean =>
  _Option_isSome(
    _Array_find((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SError": {
          const { span: sp } = $match;
          return c.start >= sp.start && c.start < sp.end;
        }
        default: {
          return false;
        }
      }
    }, stmts),
  );
/**
 * Directives (`"use open"`, `"use client"`, …) are not statements — the
 * parser skips them (ADR 0160) — so the printer restores the prologue's source
 * text, comments among it included, above the body.
 */
const prologueOf = (stmts: Stmt[], src: string): Prologue =>
  scanPrologue(
    src,
    _Option_mapOr(_Str_length(src), (s: Stmt) => Ast.stmtSpan(s).start, _Array_get(0, stmts)),
  );
const prologueText = (src: string, stop: number): string =>
  _Str_join(
    "\n",
    map((line: string) => trimEnd(line), _Str_split("\n", _Str_trim(_Str_slice(0, stop, src)))),
  );
/**
 * The spans of the JSX text in `src`. Only an element with a closing tag has
 * text, so most sources need no second lex.
 */
const jsxTexts: (src: string) => SpanAt[] = (src: string) =>
  _Str_contains("</", src)
    ? _Array_flatMap(
        (lt: LocTok) => {
          const $match = lt.tok;
          switch ($match._tag) {
            case "TJsxText": {
              return [{ start: lt.start, end: lt.end }];
            }
            default: {
              return [] as SpanAt[];
            }
          }
        },
        _Result_unwrapOr([] as LocTok[], lex(src)),
      )
    : ([] as SpanAt[]);
const formatProgram$ = (stmts: Stmt[], src: string): string => {
  const hooks: FormatHooks = formatHooksFor(None);
  return formatProgramWith$(stmts, src, hooks);
};
/**
 * Print an already-parsed program with comment and blank-line fidelity to `src`.
 */
export const formatProgram: _Curry<[stmts: Stmt[], src: string], string> = _curry(
  2,
  formatProgram$,
);
const formatProgramWith$ = (stmts: Stmt[], src: string, hooks: FormatHooks): string => {
  const prologue: Prologue = prologueOf(stmts, src);
  const comments: {
    start: number;
    end: number;
    text: string;
    blankAfter: boolean;
    trailing: boolean;
  }[] = filter(
    (c: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }) =>
      c.start >= prologue.end && !inErrorSpan(stmts, c),
    collectComments(src, jsxTexts(src)),
  );
  const ctx: FmtCtx = {
    names: namesOf(stmts),
    notes: noNotes,
    hooks: hooks,
    comments: comments,
    src: src,
  };
  const body: string = render(programDoc(ctx, stmts, comments), WIDTH);
  return ((_v) =>
    _v.length === 0
      ? body
      : `${prologueText(src, prologue.end)}

${body}`)(prologue.directives);
};
/**
 * `formatProgram` with a plugin list's format hooks (`formatHooksFor`).
 */
export const formatProgramWith: _Curry<[stmts: Stmt[], src: string, hooks: FormatHooks], string> =
  _curry(3, formatProgramWith$);
