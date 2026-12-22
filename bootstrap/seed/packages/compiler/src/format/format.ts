import type { Prologue } from "../lexer/str-scan";
import type { Expr, Stmt } from "../ast/ast";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "./format-api";
import type { Attached, FormatHooks } from "./comments";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_get,
  _Option_match,
  _Set_fromArray,
  _Set_union,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_trim,
  _curry,
  _keyOf,
  _setAdd,
  filter,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { render } from "../doc/doc";
import { formatHooksFor } from "../extensions/extensions";
import { scanPrologue } from "../lexer/str-scan";
import { buildFlatArity, stmtInnerNames, topLevelNames } from "./arity";
import * as Comments from "./comments";
import {
  anchorIndex,
  attachFrom,
  collectComments,
  noComments,
  sortAnchors,
  trimEnd,
} from "./comments";
import { programDoc, stmtAnchors } from "./print-stmt";
const WIDTH: number = 80;
/**
 * A comment inside an unparsable region is part of the bytes `SError` re-emits
 * verbatim; attaching it too would print it twice.
 */
const inErrorSpanFrom = (
  stmts: Stmt[],
  i: number,
  c: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean },
): boolean =>
  ((_v) =>
    _v._tag === "None"
      ? false
      : _v._tag === "Some" && _v.value._tag === "SError"
        ? (({ value: { span: sp } }) =>
            (c.start >= sp.start && c.start < sp.end) || inErrorSpanFrom(stmts, i + 1, c))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SError" }>;
            },
          )
        : _v._tag === "Some"
          ? inErrorSpanFrom(stmts, i + 1, c)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Array_get(i, stmts));
const inErrorSpan = (
  stmts: Stmt[],
  c: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean },
): boolean => inErrorSpanFrom(stmts, 0, c);
/**
 * Directives (`"use open"`, `"use client"`, …) are not statements — the
 * parser skips them (ADR 0160) — so the printer restores the prologue's source
 * text, comments among it included, above the body.
 */
const prologueOf = (stmts: Stmt[], src: string): Prologue =>
  scanPrologue(
    src,
    _Option_match(
      _Array_get(0, stmts),
      () => _Str_length(src),
      (s) => Ast.stmtSpan(s).start,
    ),
  );
const prologueText = (src: string, stop: number): string =>
  _Str_join(
    "\n",
    map((line: string) => trimEnd(line), _Str_split("\n", _Str_trim(_Str_slice(0, stop, src)))),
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
  const innerBound: Set<string> = _Set_fromArray(_Array_flatMap(stmtInnerNames, stmts));
  const shadowed: Set<string> = _Set_union(innerBound, _Set_fromArray(topLevelNames(stmts)));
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
    collectComments(src),
  );
  const base: {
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
  } = {
    ...noComments,
    flatArity: buildFlatArity(stmts, innerBound),
    shadowed: shadowed,
    formatHooks: hooks.rewrite,
    formatDocHooks: hooks.layout,
    commentStarts: map(
      (c: { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }) =>
        c.start,
      comments,
    ),
    src: src,
  };
  const attached: Attached = attachFrom(
    comments,
    0,
    anchorIndex(sortAnchors(_Array_flatMap(stmtAnchors, stmts))),
    src,
    {
      table: base,
      tail: [] as {
        start: number;
        end: number;
        text: string;
        blankAfter: boolean;
        trailing: boolean;
      }[],
    },
  );
  const body: string = render(programDoc(attached.table, stmts, src, attached.tail), WIDTH);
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
