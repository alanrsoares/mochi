import type { Prologue } from "../lexer/str-scan";
import type { LocTok } from "../lexer/lexer";
import type { Expr, Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { FormatHooks } from "./format-api";
import type { FmtCtx } from "./print-expr";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_some,
  _Array_sortBy,
  _Option_isSome,
  _Option_mapOr,
  _Result_unwrapOr,
  _Str_contains,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_trim,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareKinds,
  _compareListError,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _isLazyList,
  compare,
  filter,
  lt,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { children, stmtExprs } from "../ast/walk";
import { render, WIDTH } from "../doc/doc";
import { formatHooksFor } from "../extensions/extensions";
import { lex, TJsxText } from "../lexer/lexer";
import { scanPrologue } from "../lexer/str-scan";
import { namesOf } from "./arity";
import * as Comments from "./comments";
import { collectComments, noNotes, trimEnd } from "./comments";
import * as Fmt from "./format-api";
import { programDoc } from "./print-stmt";
/**
 * A comment inside an unparsable region is part of the bytes `SError` re-emits
 * verbatim; attaching it too would print it twice.
 */
const inErrorSpan = (
  stmts: Stmt[],
  c: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean },
): boolean =>
  _Array_some((s: Stmt) => {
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
  }, stmts);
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
const isJsxText = (src: string, sp: SpanAt): boolean => {
  const $match = _Str_get(sp.start - 1, src);
  if ($match._tag === "Some" && $match.value === ">") {
    return true;
  }
  if ($match._tag === "Some" && $match.value === "}") {
    return true;
  }
  return false;
};
const addTexts = (src: string, acc: SpanAt[], e: Expr): SpanAt[] => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      const { span: sp } = $match;
      return isJsxText(src, sp) ? _Array_append(sp, acc) : acc;
    }
    default: {
      return reduce(
        _curry(2, (found: SpanAt[], c: Expr) => addTexts(src, found, c)),
        acc,
        children(e),
      );
    }
  }
};
const isError: (s: Stmt) => boolean = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SError": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * The spans of the JSX text in `src`, in order. Only an element with a closing
 * tag has text. The tree has every text that matters, except in a region that
 * did not parse: then the lexer finds them.
 */
const jsxTexts = (stmts: Stmt[], src: string): SpanAt[] =>
  !_Str_contains("</", src)
    ? ([] as SpanAt[])
    : _Option_isSome(_Array_find(isError, stmts))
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
      : _Array_sortBy(
          (sp: SpanAt) => sp.start,
          reduce(
            _curry(2, (acc: SpanAt[], e: Expr) => addTexts(src, acc, e)),
            [] as SpanAt[],
            stmtExprs(stmts),
          ),
        );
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
    collectComments(src, jsxTexts(stmts, src)),
  );
  const ctx: FmtCtx = {
    names: namesOf(stmts),
    notes: noNotes,
    hooks: hooks,
    comments: comments,
    src: src,
  };
  const body: string = render(programDoc(ctx, stmts, comments), WIDTH);
  const $match = prologue.directives;
  if ($match.length === 0) {
    return body;
  }
  return `${prologueText(src, prologue.end)}

${body}`;
};
/**
 * `formatProgram` with a plugin list's format hooks (`formatHooksFor`).
 */
export const formatProgramWith: _Curry<[stmts: Stmt[], src: string, hooks: FormatHooks], string> =
  _curry(3, formatProgramWith$);
