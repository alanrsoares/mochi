import type {
  Ctor,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  SeqElem,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "./format-api";

export type Comment = {
  start: number;
  end: number;
  text: string;
  blankAfter: boolean;
  trailing: boolean;
};
/**
 * A plugin list's two kinds of format hook (`formatHooksFor`, ADR 0112).
 */
export type FormatHooks = {
  rewrite: ((a: Expr) => Option<Expr>)[];
  layout: ((a: Expr, b: FormatApi) => Option<Doc>)[];
};
export type Ctx = {
  leading: Map<string, Comment[]>;
  trailing: Map<string, Comment[]>;
  flatArity: Map<string, number>;
  shadowed: Set<string>;
  etaSkip: boolean;
  formatHooks: ((a: Expr) => Option<Expr>)[];
  formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
  commentStarts: number[];
  src: string;
};
export type Anchor = { kind: string; sp: SpanAt };
/**
 * The anchors twice over: by start (`sortAnchors`) for leading comments, and
 * stably by end for trailing ones. Both lookups bisect. The linear scans they
 * replace also sliced the source once per anchor, and were most of the
 * printer's time on a large file.
 */
export type AnchorIndex = { byStart: Anchor[]; byEnd: Anchor[] };
export type Attached = { table: Ctx; tail: Comment[] };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Array_sortBy,
  _Map_get,
  _Map_set,
  _Option_contains,
  _Option_match,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Str_codeAt,
  _Str_get,
  _Str_length,
  _Str_slice,
  _Str_trim,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  compare,
  eq,
  floor,
  length,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan } from "../ast/spans";
import { slotExpr } from "../ast/walk";
import { breakParent, cat, hardline, lineSuffix, txt } from "../doc/doc";
import * as Layout from "../doc/doc";
import { skipStringLiteral } from "../lexer/str-scan";
import * as Fmt from "./format-api";
import { unspan } from "./text";

export const noComments: Ctx = {
  leading: new Map<string, Comment[]>(),
  trailing: new Map<string, Comment[]>(),
  flatArity: new Map<string, number>(),
  shadowed: _Set_fromArray([] as string[]),
  etaSkip: false,
  formatHooks: [] as ((a: Expr) => Option<Expr>)[],
  formatDocHooks: [] as ((a: Expr, b: FormatApi) => Option<Doc>)[],
  commentStarts: [] as number[],
  src: "",
};
const commentKey$ = (kind: string, sp: SpanAt): string =>
  `${kind}:${show(sp.start)}:${show(sp.end)}`;
/**
 * A statement and its expression can carry the SAME span (`test(…)` as an
 * expression statement), and TypeScript tells them apart by node identity.
 * The kind tag restores that: without it the comment attaches once but prints
 * twice, at the statement and again at the expression.
 */
export const commentKey: _Curry<[kind: string, sp: SpanAt], string> = _curry(2, commentKey$);
export const STMT = "s";
export const EXPR: string = "e";
export const CTOR = "c";
export const atKey: <A, B>(table: Map<A, B[]>, key: A) => B[] = _curry(
  2,
  <A, B>(table: Map<A, B[]>, key: A) =>
    _Option_match(
      _Map_get(key, table),
      () => [] as B[],
      (cs) => cs,
    ),
);
const pushAt: <A, B>(key: A, c: B, table: Map<A, B[]>) => Map<A, B[]> = _curry(
  3,
  <A, B>(key: A, c: B, table: Map<A, B[]>) =>
    _Map_set(key, _Array_append(c, atKey(table, key)), table),
);
/**
 * Scan every `//` / `///` comment, string-aware: a `//` inside a string
 * literal (or a `${…}` hole) is not a comment. Uses the lexer's own string
 * skipper, so the two agree exactly on where a literal ends.
 * Index of the next newline at or after `i`, or the end of source.
 */
const lineEndFrom = (src: string, i: number): number =>
  ((_v) =>
    _v._tag === "None"
      ? i
      : _v._tag === "Some" && _v.value === "\n"
        ? i
        : _v._tag === "Some"
          ? lineEndFrom(src, i + 1)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Str_get(i, src));
/**
 * Trailing horizontal whitespace, by CHAR CODE: the seed lexer predates the
 * `\r` escape. Space 32, tab 9, carriage return 13.
 */
const trimEndFrom = (s: string, n: number): string =>
  n === 0
    ? ""
    : ((_v) =>
        _v._tag === "Some" && _v.value === 32
          ? trimEndFrom(s, n - 1)
          : _v._tag === "Some" && _v.value === 9
            ? trimEndFrom(s, n - 1)
            : _v._tag === "Some" && _v.value === 13
              ? trimEndFrom(s, n - 1)
              : _Str_slice(0, n, s))(_Str_codeAt(n - 1, s));
export const trimEnd: (s: string) => string = (s: string) => trimEndFrom(s, _Str_length(s));
const commentAt = (src: string, i: number, end: number): Comment => {
  const lineEnd: number = lineEndFrom(src, end + 1);
  return {
    start: i,
    end: end,
    text: trimEnd(_Str_slice(i, end, src)),
    blankAfter: _Str_trim(_Str_slice(end + 1, lineEnd, src)) === "",
    trailing: false,
  };
};
const scanComments = (src: string, i: number, lineHasToken: boolean, acc: Comment[]): Comment[] =>
  ((_v) =>
    _v._tag === "None"
      ? acc
      : _v._tag === "Some" && _v.value === "\n"
        ? scanComments(src, i + 1, false, acc)
        : _v._tag === "Some" && _v.value === " "
          ? scanComments(src, i + 1, lineHasToken, acc)
          : _v._tag === "Some" && _v.value === "\t"
            ? scanComments(src, i + 1, lineHasToken, acc)
            : _v._tag === "Some" && eq(_Str_codeAt(i, src), Some(13) as Option<number>)
              ? scanComments(src, i + 1, lineHasToken, acc)
              : _v._tag === "Some" && _v.value === '"'
                ? _Option_match(
                    skipStringLiteral(src, i),
                    () => scanComments(src, i + 1, true, acc),
                    (end) => scanComments(src, end, true, acc),
                  )
                : _v._tag === "Some" && _v.value === "/"
                  ? eq(_Str_get(i + 1, src), Some("/") as Option<string>)
                    ? ((end: number) =>
                        ((c: Comment) =>
                          scanComments(
                            src,
                            end,
                            lineHasToken,
                            _Array_append({ ...c, trailing: lineHasToken }, acc),
                          ))(commentAt(src, i, end)))(lineEndFrom(src, i))
                    : scanComments(src, i + 1, true, acc)
                  : _v._tag === "Some"
                    ? scanComments(src, i + 1, true, acc)
                    : (() => {
                        throw new Error("non-exhaustive match");
                      })())(_Str_get(i, src));
export const collectComments: (src: string) => Comment[] = (src: string) =>
  scanComments(src, 0, false, [] as Comment[]);
/**
 * Every span-carrying node a comment may attach to: each statement, every
 * expression under it, and — for a `type` decl — nothing more, since the
 * bootstrap `Ctor` record carries no span (the TS AST anchors those too, so a
 * comment between constructors migrates to the next statement here).
 */
export const exprAnchors: (e: Expr) => Anchor[] = (e: Expr) =>
  _Array_append(
    { kind: EXPR, sp: exprSpan(e) },
    ((_v) =>
      _v._tag === "ECall"
        ? (({ fn, args }) => _Array_concat(exprAnchors(fn), _Array_flatMap(exprAnchors, args)))(_v)
        : _v._tag === "ELambda"
          ? (({ params, body }) =>
              _Array_concat(
                exprAnchors(body),
                _Array_flatMap(
                  (p: LamParam) =>
                    ((_v) =>
                      _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
                        ? (({ defaultValue: { value: d } }) => exprAnchors(d))(
                            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
                              defaultValue: Extract<
                                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                                { _tag: "Some" }
                              >;
                            },
                          )
                        : ([] as Anchor[]))(unspan(p)),
                  params,
                ),
              ))(_v)
          : _v._tag === "ELetIn"
            ? (({ value, body }) => _Array_concat(exprAnchors(value), exprAnchors(body)))(_v)
            : _v._tag === "ELetBind"
              ? (({ value, body }) => _Array_concat(exprAnchors(value), exprAnchors(body)))(_v)
              : _v._tag === "EPipe"
                ? (({ left, right }) => _Array_concat(exprAnchors(left), exprAnchors(right)))(_v)
                : _v._tag === "EDo"
                  ? (({ exprs }) => _Array_flatMap(exprAnchors, exprs))(_v)
                  : _v._tag === "ETernary"
                    ? (({ cond, thenE, elseE }) =>
                        _Array_concat(
                          exprAnchors(cond),
                          _Array_concat(exprAnchors(thenE), exprAnchors(elseE)),
                        ))(_v)
                    : _v._tag === "EMatch"
                      ? (({ scrutinee, arms }) =>
                          _Array_concat(
                            exprAnchors(scrutinee),
                            _Array_flatMap(
                              (a: MatchArm) =>
                                _Array_concat(
                                  _Option_match(
                                    a.guard,
                                    () => [] as Anchor[],
                                    (g) => exprAnchors(g),
                                  ),
                                  exprAnchors(a.body),
                                ),
                              arms,
                            ),
                          ))(_v)
                      : _v._tag === "ERecord"
                        ? (({ fields, spread }) =>
                            _Array_concat(
                              _Option_match(
                                spread,
                                () => [] as Anchor[],
                                (sp) => exprAnchors(sp),
                              ),
                              _Array_flatMap((f: Field) => exprAnchors(f.value), fields),
                            ))(_v)
                        : _v._tag === "EField"
                          ? (({ target }) => exprAnchors(target))(_v)
                          : _v._tag === "ELoop"
                            ? (({ params, body }) =>
                                _Array_concat(
                                  _Array_flatMap((prm: LoopParam) => exprAnchors(prm.init), params),
                                  exprAnchors(body),
                                ))(_v)
                            : _v._tag === "ERecur"
                              ? (({ args }) => _Array_flatMap(exprAnchors, args))(_v)
                              : _v._tag === "ETuple"
                                ? (({ elements }) => _Array_flatMap(exprAnchors, elements))(_v)
                                : _v._tag === "EArr"
                                  ? (({ elements }) =>
                                      _Array_flatMap(
                                        (el: SeqElem) => exprAnchors(slotExpr(el)),
                                        elements,
                                      ))(_v)
                                  : _v._tag === "EList"
                                    ? (({ elements }) =>
                                        _Array_flatMap(
                                          (el: SeqElem) => exprAnchors(slotExpr(el)),
                                          elements,
                                        ))(_v)
                                    : _v._tag === "ESet"
                                      ? (({ elements }) =>
                                          _Array_flatMap(
                                            (el: SeqElem) => exprAnchors(slotExpr(el)),
                                            elements,
                                          ))(_v)
                                      : _v._tag === "EMap"
                                        ? (({ entries }) =>
                                            _Array_flatMap(
                                              (en: MapEntry) =>
                                                _Array_concat(
                                                  exprAnchors(en.key),
                                                  exprAnchors(en.value),
                                                ),
                                              entries,
                                            ))(_v)
                                        : _v._tag === "EInterp"
                                          ? (({ parts }) =>
                                              _Array_flatMap((prt: InterpPart) => {
                                                const $match = prt;
                                                switch ($match._tag) {
                                                  case "IPLit": {
                                                    return [] as Anchor[];
                                                  }
                                                  case "IPExpr": {
                                                    const { expr: ex } = $match;
                                                    return exprAnchors(ex);
                                                  }
                                                  default: {
                                                    throw new Error("non-exhaustive match");
                                                  }
                                                }
                                              }, parts))(_v)
                                          : ([] as Anchor[]))(e),
  );
/**
 * Sorted so the tightest enclosing anchor wins: by start ascending, then by
 * end DESCENDING, which puts the outermost node first among equal starts.
 * Sorted by start ascending, then end DESCENDING so the outermost node comes
 * first among anchors that share a start. One numeric key encodes both, which
 * lets the native sort do the work: hand-rolled sorts here were quadratic
 * (`Array.append` copies), and cost 12 seconds on a 1k-line file.
 */
const SPAN_SCALE: number = 10000000;
const anchorKey: <A, B>(a: { sp: { start: number; end: number } & A } & B) => number = <A, B>(
  a: { sp: { start: number; end: number } & A } & B,
) => a.sp.start * SPAN_SCALE - a.sp.end;
/**
 * `sortBy` is stable, so a statement and its own expression — same span, and
 * therefore the same key — keep collection order, statement first. That order
 * is what decides which of the two a leading comment attaches to.
 */
export const sortAnchors: (a: Anchor[]) => Anchor[] = _Array_sortBy(anchorKey);

export const anchorIndex: (sorted: Anchor[]) => AnchorIndex = (sorted: Anchor[]) => ({
  byStart: sorted,
  byEnd: _Array_sortBy((a: Anchor) => a.sp.end, sorted),
});
/**
 * The first index in `[lo, hi)` whose anchor has `key(a) >= target`, for a
 * `key` that `anchors` is sorted by; `hi` when there is none.
 */
const lowerBound = (
  anchors: Anchor[],
  key: (a: Anchor) => number,
  target: number,
  lo: number,
  hi: number,
): number =>
  lo >= hi
    ? lo
    : ((mid: number) =>
        ((_v) =>
          _v._tag === "Some" && (({ value: a }) => key(a) < target)(_v)
            ? (({ value: a }) => lowerBound(anchors, key, target, mid + 1, hi))(_v)
            : lowerBound(anchors, key, target, lo, mid))(_Array_get(mid, anchors)))(
        floor((lo + hi) / 2),
      );
const startOf: (a: Anchor) => number = (a: Anchor) => a.sp.start;
const endOf: (a: Anchor) => number = (a: Anchor) => a.sp.end;
/**
 * Where the line holding offset `i` starts.
 */
const lineStartOf = (src: string, i: number): number => {
  while (true) {
    if (i <= 0) {
      return 0;
    } else {
      if (_Option_contains("\n", _Str_get(i - 1, src))) {
        return i;
      } else {
        const $recur0 = src;
        const $recur1 = i - 1;
        src = $recur0;
        i = $recur1;
        continue;
      }
    }
  }
};
/**
 * The node a trailing comment most tightly follows ON ITS OWN LINE: the
 * largest `end` at or before the comment's start, with no newline between.
 * Among anchors sharing that end, the first in `byStart` order wins; the
 * stable sort keeps that order within `byEnd`.
 */
const trailedBy = (idx: AnchorIndex, c: Comment, src: string): Option<Anchor> => {
  const n: number = length(idx.byEnd);
  const past: number = lowerBound(idx.byEnd, endOf, c.start + 1, 0, n);
  return ((_v) =>
    _v._tag === "Some" && (({ value: last }) => last.sp.end >= lineStartOf(src, c.start))(_v)
      ? (({ value: last }) =>
          _Array_get(lowerBound(idx.byEnd, endOf, last.sp.end, 0, n), idx.byEnd))(_v)
      : (None as Option<Anchor>))(_Array_get(past - 1, idx.byEnd));
};
/**
 * The node an own-line comment most tightly precedes: the first anchor
 * starting at or after the comment ends (the sort puts outermost first).
 */
const leadTarget = (idx: AnchorIndex, c: Comment): Option<Anchor> =>
  _Array_get(lowerBound(idx.byStart, startOf, c.end, 0, length(idx.byStart)), idx.byStart);

/**
 * `None` when the comment has no anchor at all (it sits past the last node) —
 * the program printer emits those after the final statement.
 */
const attachOne = (idx: AnchorIndex, src: string, c: Comment, tbl: Ctx): Option<Ctx> => {
  const trailed: Option<Anchor> = c.trailing ? trailedBy(idx, c, src) : (None as Option<Anchor>);
  return _Option_match(
    trailed,
    () =>
      _Option_match(
        leadTarget(idx, c),
        () => None as Option<Ctx>,
        (a) =>
          Some({
            ...tbl,
            leading: pushAt(commentKey$(a.kind, a.sp), c, tbl.leading),
          }) as Option<Ctx>,
      ),
    (a) =>
      Some({ ...tbl, trailing: pushAt(commentKey$(a.kind, a.sp), c, tbl.trailing) }) as Option<Ctx>,
  );
};
const attachFrom$ = (
  comments: Comment[],
  i: number,
  idx: AnchorIndex,
  src: string,
  acc: Attached,
): Attached => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, comments);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: c } = $loopMatch;
        const $recur0 = comments;
        const $recur1 = i + 1;
        const $recur2 = idx;
        const $recur3 = src;
        const $recur4 = _Option_match(
          attachOne(idx, src, c, acc.table),
          () => ({ table: acc.table, tail: _Array_append(c, acc.tail) }),
          (table) => ({ table: table, tail: acc.tail }),
        );
        comments = $recur0;
        i = $recur1;
        idx = $recur2;
        src = $recur3;
        acc = $recur4;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const attachFrom: _Curry<
  [comments: Comment[], i: number, idx: AnchorIndex, src: string, acc: Attached],
  Attached
> = _curry(5, attachFrom$);
const commentsForExpr$ = (src: string, e: Expr): Ctx =>
  attachFrom$(collectComments(src), 0, anchorIndex(sortAnchors(exprAnchors(e))), src, {
    table: noComments,
    tail: [] as Comment[],
  }).table;
/**
 * Build the table for one expression: scan the source, anchor every node.
 */
export const commentsForExpr: _Curry<[src: string, e: Expr], Ctx> = _curry(2, commentsForExpr$);
const leadingDocs$ = (cts: Ctx, kind: string, sp: SpanAt): Doc[] =>
  _Array_flatMap(
    (c: Comment) => (c.blankAfter ? [txt(c.text), hardline, hardline] : [txt(c.text), hardline]),
    atKey(cts.leading, commentKey$(kind, sp)),
  );
/**
 * Leading comment lines for a node: each on its own line, with a blank line
 * kept after any comment the source separated from what follows.
 */
export const leadingDocs: _Curry<[cts: Ctx, kind: string, sp: SpanAt], Doc[]> = _curry(
  3,
  leadingDocs$,
);
const trailingDocs$ = (cts: Ctx, kind: string, sp: SpanAt): Doc[] =>
  _Array_flatMap(
    (c: Comment) => [lineSuffix(txt(` ${c.text}`)), breakParent],
    atKey(cts.trailing, commentKey$(kind, sp)),
  );
/**
 * A trailing comment prints ` // text` after the node, then `breakParent` so
 * whatever follows lands on a new line (otherwise it would be commented out)
 * without emitting a newline here — the enclosing group supplies it.
 */
export const trailingDocs: _Curry<[cts: Ctx, kind: string, sp: SpanAt], Doc[]> = _curry(
  3,
  trailingDocs$,
);
const hasLead$ = (cts: Ctx, kind: string, sp: SpanAt): boolean =>
  length(atKey(cts.leading, commentKey$(kind, sp))) > 0;
export const hasLead: _Curry<[cts: Ctx, kind: string, sp: SpanAt], boolean> = _curry(3, hasLead$);
const withComments$ = (cts: Ctx, kind: string, sp: SpanAt, doc: Doc): Doc => {
  const lead: Doc[] = leadingDocs$(cts, kind, sp);
  const trail: Doc[] = trailingDocs$(cts, kind, sp);
  return length(lead) === 0 && length(trail) === 0 ? doc : cat([...lead, doc, ...trail]);
};
export const withComments: _Curry<[cts: Ctx, kind: string, sp: SpanAt, doc: Doc], Doc> = _curry(
  4,
  withComments$,
);
