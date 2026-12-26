import type { SpanAt } from "../infer/types";
import type { Doc } from "../doc/doc";

export type Comment = {
  start: number;
  end: number;
  text: string;
  blankAfter: boolean;
  trailing: boolean;
};
/**
 * The comments of each node, by its kind and span.
 */
export type FmtNotes = {
  marking: boolean;
  leading: Map<string, Comment[]>;
  trailing: Map<string, Comment[]>;
};
/**
 * The marks twice over: by start for leading comments, and stably by end for
 * trailing ones. Both lookups bisect.
 */
export type MarkIndex = {
  byStart: { kind: string; start: number; end: number }[];
  byEnd: { kind: string; start: number; end: number }[];
};

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Array_sortBy,
  _Map_get,
  _Map_set,
  _Map_size,
  _Option_contains,
  _Option_exists,
  _Option_mapOr,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Str_codeAt,
  _Str_endsWith,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _tuple,
  compare,
  eq,
  floor,
  length,
  max,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { breakParent, cat, hardline, lineSuffix, mark, txt } from "../doc/doc";
import * as Layout from "../doc/doc";
import { skipLineCommentTo, skipStringLiteral } from "../lexer/str-scan";

export const noNotes: FmtNotes = {
  marking: false,
  leading: new Map<string, Comment[]>(),
  trailing: new Map<string, Comment[]>(),
};
/**
 * Prints a mark for each node, in place of its comments.
 */
export const markingNotes = { ...noNotes, marking: true };
/**
 * The kinds of node that take comments. A statement and its expression can have
 * one span, so the span alone does not tell them apart.
 */
export const STMT = "s";
export const EXPR = "e";
export const CTOR = "c";
const noteKey = (kind: string, sp: SpanAt): string => `${kind}:${show(sp.start)}:${show(sp.end)}`;
const notesAt: <A>(table: Map<string, A[]>, kind: string, sp: SpanAt) => A[] = _curry(
  3,
  <A>(table: Map<string, A[]>, kind: string, sp: SpanAt) =>
    _Map_size(table) === 0
      ? ([] as A[])
      : _Option_unwrapOr([] as A[], _Map_get(noteKey(kind, sp), table)),
);
/**
 * Trailing horizontal whitespace, by CHAR CODE: the seed lexer predates the
 * `\r` escape. Space 32, tab 9, carriage return 13.
 */
const trimEndFrom = (s: string, n: number): string => {
  while (true) {
    if (n === 0) {
      return "";
    } else {
      {
        const $loopMatch = _Str_codeAt(n - 1, s);
        if ($loopMatch._tag === "Some" && $loopMatch.value === 32) {
          const $recur0 = s;
          const $recur1 = n - 1;
          s = $recur0;
          n = $recur1;
          continue;
        }
        if ($loopMatch._tag === "Some" && $loopMatch.value === 9) {
          const $recur0 = s;
          const $recur1 = n - 1;
          s = $recur0;
          n = $recur1;
          continue;
        }
        if ($loopMatch._tag === "Some" && $loopMatch.value === 13) {
          const $recur0 = s;
          const $recur1 = n - 1;
          s = $recur0;
          n = $recur1;
          continue;
        }
        return _Str_slice(0, n, s);
      }
    }
  }
};
export const trimEnd: (s: string) => string = (s: string) => trimEndFrom(s, _Str_length(s));
const noComments: Comment[] = [] as Comment[];
const commentAt = (src: string, i: number, lineStart: number): Comment => {
  const end: number = skipLineCommentTo(src, i);
  const lineEnd: number = skipLineCommentTo(src, end + 1);
  return {
    start: i,
    end: end,
    text: trimEnd(_Str_slice(i, end, src)),
    blankAfter: _Str_trim(_Str_slice(end + 1, lineEnd, src)) === "",
    trailing: _Str_trim(_Str_slice(lineStart, i, src)) !== "",
  };
};
const collectComments$ = (src: string, texts: SpanAt[]): Comment[] => {
  let $i: number = 0;
  let $lineStart: number = 0;
  let $k: number = 0;
  let $textAt: number = startOfText(texts, 0);
  let $acc: Comment[] = noComments;
  while (true) {
    const i = $i,
      lineStart = $lineStart,
      k = $k,
      textAt = $textAt,
      acc = $acc;
    if (i >= textAt) {
      {
        const end: number = _Option_mapOr(i, (t: SpanAt) => max(i, t.end), _Array_get(k, texts));
        const $recur0: number = end;
        const $recur1: number = lineStartFrom(src, end, i, lineStart);
        const $recur2: number = k + 1;
        const $recur3: number = startOfText(texts, k + 1);
        const $recur4: Comment[] = acc;
        $i = $recur0;
        $lineStart = $recur1;
        $k = $recur2;
        $textAt = $recur3;
        $acc = $recur4;
        continue;
      }
    } else {
      {
        const $loopMatch = Number.isInteger(i) && i >= 0 && i < src.length ? src.charAt(i) : "";
        if ($loopMatch === "") {
          return acc;
        }
        if ($loopMatch === "\n") {
          const $recur0: number = i + 1;
          const $recur1: number = i + 1;
          const $recur2: number = k;
          const $recur3: number = textAt;
          const $recur4: Comment[] = acc;
          $i = $recur0;
          $lineStart = $recur1;
          $k = $recur2;
          $textAt = $recur3;
          $acc = $recur4;
          continue;
        }
        if ($loopMatch === '"') {
          const $recur0: number = _Option_unwrapOr(i + 1, skipStringLiteral(src, i));
          const $recur1: number = lineStart;
          const $recur2: number = k;
          const $recur3: number = textAt;
          const $recur4: Comment[] = acc;
          $i = $recur0;
          $lineStart = $recur1;
          $k = $recur2;
          $textAt = $recur3;
          $acc = $recur4;
          continue;
        }
        if ($loopMatch === "/") {
          if (_Option_contains("/", _Str_get(i + 1, src))) {
            const $recur0: number = skipLineCommentTo(src, i);
            const $recur1: number = lineStart;
            const $recur2: number = k;
            const $recur3: number = textAt;
            const $recur4: Comment[] = _Array_append(commentAt(src, i, lineStart), acc);
            $i = $recur0;
            $lineStart = $recur1;
            $k = $recur2;
            $textAt = $recur3;
            $acc = $recur4;
            continue;
          }
        }
        const $recur0: number = i + 1;
        const $recur1: number = lineStart;
        const $recur2: number = k;
        const $recur3: number = textAt;
        const $recur4: Comment[] = acc;
        $i = $recur0;
        $lineStart = $recur1;
        $k = $recur2;
        $textAt = $recur3;
        $acc = $recur4;
        continue;
      }
    }
  }
};
/**
 * Every comment in the source, in order. String-aware: a `//` inside a string
 * literal is not a comment. It uses the lexer's own scanners, so the two agree on
 * where a literal ends. `texts` are the spans of the JSX text in the source, in
 * order: a `//` or a quote there is text (ADR 0268).
 */
export const collectComments: _Curry<[src: string, texts: SpanAt[]], Comment[]> = _curry(
  2,
  collectComments$,
);
const startOfText = (texts: SpanAt[], k: number): number =>
  _Option_mapOr(1 / 0, (t: SpanAt) => t.start, _Array_get(k, texts));
/**
 * The first index in `[lo, hi)` whose item has `key(x) >= target`, for a `key`
 * that `xs` is sorted by; `hi` when there is none.
 */
const lowerBound: <A>(
  xs: A[],
  key: (a: A) => number,
  target: number,
  lo: number,
  hi: number,
) => number = _curry(
  5,
  <A>(xs: A[], key: (a: A) => number, target: number, lo: number, hi: number) => {
    while (true) {
      if (lo >= hi) {
        return lo;
      } else {
        {
          const mid: number = floor((lo + hi) / 2);
          {
            if (Number.isInteger(mid) && mid >= 0 && mid < xs.length) {
              const $loopMatch = xs[mid];
              {
                const x = $loopMatch;
                if (key(x) < target) {
                  const $recur0 = xs;
                  const $recur1 = key;
                  const $recur2 = target;
                  const $recur3 = mid + 1;
                  const $recur4 = hi;
                  xs = $recur0;
                  key = $recur1;
                  target = $recur2;
                  lo = $recur3;
                  hi = $recur4;
                  continue;
                }
              }
            }
            const $recur0 = xs;
            const $recur1 = key;
            const $recur2 = target;
            const $recur3 = lo;
            const $recur4 = mid;
            xs = $recur0;
            key = $recur1;
            target = $recur2;
            lo = $recur3;
            hi = $recur4;
            continue;
          }
        }
      }
    }
  },
);
const commentStart: (c: Comment) => number = (c: Comment) => c.start;
const hasCommentIn$ = (comments: Comment[], sp: SpanAt): boolean => {
  const n: number = length(comments);
  return (
    n > 0 &&
    _Option_exists(
      (c: Comment) => c.start < sp.end,
      _Array_get(lowerBound(comments, commentStart, sp.start + 1, 0, n), comments),
    )
  );
};
/**
 * Whether a comment starts inside `sp`. `comments` is in source order.
 */
export const hasCommentIn: _Curry<[comments: Comment[], sp: SpanAt], boolean> = _curry(
  2,
  hasCommentIn$,
);

/**
 * By start, then by end DESCENDING, so the outermost node comes first among
 * equal starts. One number holds both, which lets the native sort do the work.
 * It is stable, so a statement stays before its own expression.
 */
const SPAN_SCALE: number = 10000000;
const outerFirst: (m: { kind: string; start: number; end: number }) => number = (m: {
  kind: string;
  start: number;
  end: number;
}) => m.start * SPAN_SCALE - m.end;
const startOf: (m: { kind: string; start: number; end: number }) => number = (m: {
  kind: string;
  start: number;
  end: number;
}) => m.start;
const endOf: (m: { kind: string; start: number; end: number }) => number = (m: {
  kind: string;
  start: number;
  end: number;
}) => m.end;
/**
 * Where the line holding offset `from` starts.
 */
const lineStartOf = (src: string, from: number): number => lineStartFrom(src, from, 0, 0);
/**
 * The same, when `known` is the start of the line that holds offset `to`: the
 * scan back ends there.
 */
const lineStartFrom = (src: string, from: number, to: number, known: number): number => {
  let i: number = from;
  while (true) {
    if (i <= to) {
      return known;
    } else {
      if (_Option_contains("\n", _Str_get(i - 1, src))) {
        return i;
      } else {
        i = i - 1;
        continue;
      }
    }
  }
};
/**
 * Does `text` end in the arrow of a function or an arm, with or without the
 * brace of a block after it?
 */
const endsInArrow: (text: string) => boolean = (text: string) => {
  const code: string = _Str_trim(text);
  const head: string = _Str_endsWith("{", code)
    ? _Str_trim(_Str_slice(0, _Str_length(code) - 1, code))
    : code;
  return _Str_endsWith("=>", head) || _Str_endsWith("=> do", head);
};
/**
 * The node a trailing comment most tightly follows ON ITS OWN LINE: the
 * largest `end` at or before the comment's start, with no newline between.
 * Among marks sharing that end, the outermost wins. No node when an arrow is
 * between them: a parameter has no mark, so `f(n => // why` would give the comment
 * to `f`, but it leads the body.
 */
const trailedBy = (
  idx: MarkIndex,
  c: Comment,
  src: string,
): Option<{ kind: string; start: number; end: number }> => {
  const n: number = length(idx.byEnd);
  const past: number = lowerBound(idx.byEnd, endOf, c.start + 1, 0, n);
  const $match = _Array_get(past - 1, idx.byEnd);
  if ($match._tag === "Some") {
    const { value: last } = $match;
    if (last.end >= lineStartOf(src, c.start) && !endsInArrow(_Str_slice(last.end, c.start, src))) {
      return _Array_get(lowerBound(idx.byEnd, endOf, last.end, 0, n), idx.byEnd);
    }
  }
  return None as Option<{ kind: string; start: number; end: number }>;
};
/**
 * The node an own-line comment most tightly precedes: the first mark that
 * starts at or after the comment ends, outermost first.
 */
const ledBy = (idx: MarkIndex, c: Comment): Option<{ kind: string; start: number; end: number }> =>
  _Array_get(lowerBound(idx.byStart, startOf, c.end, 0, length(idx.byStart)), idx.byStart);
const addNote = (
  table: Map<string, Comment[]>,
  m: { kind: string; start: number; end: number },
  c: Comment,
): Map<string, Comment[]> => {
  const key: string = noteKey(m.kind, { start: m.start, end: m.end });
  return _Map_set(
    key,
    _Array_append(c, _Option_unwrapOr([] as Comment[], _Map_get(key, table))),
    table,
  );
};
const attachComments$ = (
  comments: Comment[],
  marks: { kind: string; start: number; end: number }[],
  src: string,
): [FmtNotes, Comment[]] => {
  const byStart: { kind: string; start: number; end: number }[] = _Array_sortBy(outerFirst, marks);
  const idx: MarkIndex = { byStart: byStart, byEnd: _Array_sortBy(endOf, byStart) };
  let i: number = 0;
  let notes: FmtNotes = noNotes;
  let tail: Comment[] = [] as Comment[];
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < comments.length) {
      {
        const $loopMatch = comments[i];
        {
          const c = $loopMatch;
          {
            const $loopMatch = c.trailing
              ? trailedBy(idx, c, src)
              : (None as Option<{ kind: string; start: number; end: number }>);
            if ($loopMatch._tag === "Some") {
              const { value: m } = $loopMatch;
              const $recur0: number = i + 1;
              const $recur1: FmtNotes = { ...notes, trailing: addNote(notes.trailing, m, c) };
              const $recur2: Comment[] = tail;
              i = $recur0;
              notes = $recur1;
              tail = $recur2;
              continue;
            }
            if ($loopMatch._tag === "None") {
              {
                const $loopMatch = ledBy(idx, c);
                if ($loopMatch._tag === "Some") {
                  const { value: m } = $loopMatch;
                  const $recur0: number = i + 1;
                  const $recur1: FmtNotes = { ...notes, leading: addNote(notes.leading, m, c) };
                  const $recur2: Comment[] = tail;
                  i = $recur0;
                  notes = $recur1;
                  tail = $recur2;
                  continue;
                }
                if ($loopMatch._tag === "None") {
                  const $recur0: number = i + 1;
                  const $recur1: FmtNotes = notes;
                  tail.push(c);
                  i = $recur0;
                  notes = $recur1;
                  continue;
                }
                throw new Error("non-exhaustive match");
              }
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return _tuple(notes, tail);
    }
  }
};
/**
 * The comments of each marked node, and the comments after the last one. Of
 * marks with one span, the first in `marks` takes the comment.
 */
export const attachComments: _Curry<
  [comments: Comment[], marks: { kind: string; start: number; end: number }[], src: string],
  [FmtNotes, Comment[]]
> = _curry(3, attachComments$);
/**
 * Leading comment lines for a node: each on its own line, with a blank line
 * kept after any comment the source separated from what follows.
 */
const leadingDocs = (notes: FmtNotes, kind: string, sp: SpanAt): Doc[] =>
  notes.marking
    ? [mark({ kind: kind, start: sp.start, end: sp.end })]
    : _Array_flatMap(
        (c: Comment) =>
          c.blankAfter ? [txt(c.text), hardline, hardline] : [txt(c.text), hardline],
        notesAt(notes.leading, kind, sp),
      );
/**
 * A trailing comment prints ` // text` after the node, then `breakParent` so
 * whatever follows lands on a new line. `lineSuffix`, not plain text: the
 * comment must print after the separator that the enclosing list adds.
 */
const trailingDocs = (notes: FmtNotes, kind: string, sp: SpanAt): Doc[] =>
  _Array_flatMap(
    (c: Comment) => [lineSuffix(txt(` ${c.text}`)), breakParent],
    notesAt(notes.trailing, kind, sp),
  );
const hasLead$ = (notes: FmtNotes, kind: string, sp: SpanAt): boolean =>
  length(notesAt(notes.leading, kind, sp)) > 0;
export const hasLead: _Curry<[notes: FmtNotes, kind: string, sp: SpanAt], boolean> = _curry(
  3,
  hasLead$,
);
const hasNotes$ = (notes: FmtNotes, kind: string, sp: SpanAt): boolean =>
  hasLead$(notes, kind, sp) || length(notesAt(notes.trailing, kind, sp)) > 0;
export const hasNotes: _Curry<[notes: FmtNotes, kind: string, sp: SpanAt], boolean> = _curry(
  3,
  hasNotes$,
);
const startWithLead$ = (notes: FmtNotes, kind: string, sp: SpanAt): number => {
  const $match = notesAt(notes.leading, kind, sp);
  if ($match.length >= 1) {
    const [first] = $match;
    return first.start;
  }
  if ($match.length === 0) {
    return sp.start;
  }
  throw new Error("non-exhaustive match");
};
/**
 * Where a node's text begins in the source, its leading comments included.
 */
export const startWithLead: _Curry<[notes: FmtNotes, kind: string, sp: SpanAt], number> = _curry(
  3,
  startWithLead$,
);
const withComments$ = (notes: FmtNotes, kind: string, sp: SpanAt, doc: Doc): Doc => {
  const $match = _tuple(leadingDocs(notes, kind, sp), trailingDocs(notes, kind, sp));
  if ($match[0].length === 0 && $match[1].length === 0) {
    return doc;
  }
  {
    const [lead, trail] = $match;
    return cat([...lead, doc, ...trail]);
  }
};
/**
 * Leading comments print above the node, trailing ones inline after it.
 */
export const withComments: _Curry<[notes: FmtNotes, kind: string, sp: SpanAt, doc: Doc], Doc> =
  _curry(4, withComments$);
