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
 * The comments of each node, by its kind and span. `src` is empty when there
 * are none.
 */
export type FmtNotes = {
  marking: boolean;
  src: string;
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
  stmts: { kind: string; start: number; end: number }[];
};

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_some,
  _Array_sortBy,
  _Map_get,
  _Map_set,
  _Map_size,
  _Option_contains,
  _Option_exists,
  _Option_flatMap,
  _Option_map,
  _Option_mapOr,
  _Option_orElse,
  _Option_unwrapOr,
  _Str_codeAt,
  _Str_contains,
  _Str_endsWith,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _Str_trim,
  _curry,
  _done,
  _recur,
  _tuple,
  eq,
  filter,
  floor,
  length,
  max,
  min,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { breakParent, cat, hardline, lineSuffix, mark, txt } from "../doc/doc";
import * as Layout from "../doc/doc";
import { findHoleEnd, skipLineCommentTo, skipStringLiteral } from "../lexer/str-scan";

export const noNotes: FmtNotes = {
  marking: false,
  src: "",
  leading: new Map<string, Comment[]>(),
  trailing: new Map<string, Comment[]>(),
};
/**
 * Prints a mark for each node, in place of its comments.
 */
export const markingNotes: (src: string) => FmtNotes = (src: string) => ({
  ...noNotes,
  marking: true,
  src: src,
});
/**
 * The kinds of node that take comments. A statement and its expression can have
 * one span, so the span alone does not tell them apart.
 */
export const STMT: string = "s";
export const EXPR: string = "e";
export const CTOR = "c";
/**
 * A part of a type, a parameter or an imported name.
 */
export const ITEM: string = "i";
/**
 * A place that takes only the comments above it: the arm of a `switch`, a type
 * after `:`, or a closing bracket. A comment after it on its line goes on to
 * the next node.
 */
export const FRONT: string = "f";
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
const holeTexts$ = (src: string, sp: SpanAt): string[] => {
  let i: number = sp.start + 1;
  let acc: string[] = [] as string[];
  while (true) {
    if (i >= sp.end || !eq(_Str_get(sp.start, src), Some('"') as Option<string>)) {
      return acc;
    } else {
      const _step = ((_v) =>
        _v[0]._tag === "Some" && _v[0].value === "\\"
          ? _recur(i + 2, acc)
          : _v[0]._tag === "Some" &&
              _v[0].value === "$" &&
              _v[1]._tag === "Some" &&
              _v[1].value === "{"
            ? ((end: number) => _recur(end, _Array_append(_Str_slice(i + 2, end - 1, src), acc)))(
                _Option_unwrapOr(sp.end, findHoleEnd(src, i + 2)),
              )
            : _recur(i + 1, acc))(_tuple(_Str_get(i, src), _Str_get(i + 1, src)));
      [i, acc] = _step.args;
      continue;
    }
  }
};
/**
 * The source text of each `${…}` hole of the string at `sp`, in order. A node that a
 * codemod made has no string there.
 */
export const holeTexts: _Curry<[src: string, sp: SpanAt], string[]> = _curry(2, holeTexts$);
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
 * Is the comment `c`, which comes after the node `m`, about the code after it?
 * It is when an arrow or the `:` of a type is before it, when a bracket after `m` is
 * still open, or when it is between a function and its arguments. The function in
 * `x->f(` has no mark, so a comment there prints after `x`.
 */
const leadsOn = (
  src: string,
  m: { kind: string; start: number; end: number },
  c: Comment,
): boolean => {
  const gap: string = _Str_trim(_Str_slice(m.end, c.start, src));
  const inFastPipe: boolean = m.kind === EXPR && _Str_startsWith("->", gap);
  return gap === ""
    ? _Option_contains("(", _Str_get(tokenAfter(src, c.start), src))
    : _Str_endsWith("(", gap)
      ? !inFastPipe || leavesOpen(_Str_slice(0, _Str_length(gap) - 1, gap))
      : (m.kind === ITEM && gap === ":") || _Str_endsWith("=>", gap) || leavesOpen(gap);
};
/**
 * Does a bracket start in `gap` and not end there?
 */
const leavesOpen: (gap: string) => boolean = (gap: string) => {
  let i: number = _Str_length(gap) - 1;
  let closed: number = 0;
  while (true) {
    {
      const c: string = _Str_slice(i, i + 1, gap);
      if (i < 0) {
        return false;
      } else {
        if (_Array_contains(c, [")", "]", "}"])) {
          const $recur0: number = i - 1;
          const $recur1: number = closed + 1;
          i = $recur0;
          closed = $recur1;
          continue;
        } else {
          if (!_Array_contains(c, ["(", "[", "{"])) {
            const $recur0: number = i - 1;
            const $recur1: number = closed;
            i = $recur0;
            closed = $recur1;
            continue;
          } else {
            if (closed === 0) {
              return true;
            } else {
              const $recur0: number = i - 1;
              const $recur1: number = closed - 1;
              i = $recur0;
              closed = $recur1;
              continue;
            }
          }
        }
      }
    }
  }
};
/**
 * Where the next token starts, past blanks and comments.
 */
const tokenAfter = (src: string, from: number): number => {
  let i: number = from;
  while (true) {
    {
      const $loopMatch = Number.isInteger(i) && i >= 0 && i < src.length ? src.charAt(i) : "";
      if ($loopMatch === "/") {
        if (_Option_contains("/", _Str_get(i + 1, src))) {
          i = skipLineCommentTo(src, i);
          continue;
        }
      }
      {
        const c = $loopMatch;
        if (c > "" && _Str_trim(c) === "") {
          i = i + 1;
          continue;
        }
      }
      return i;
    }
  }
};
/**
 * The node a trailing comment most tightly follows ON ITS OWN LINE: the
 * largest `end` at or before the comment's start, with no newline between.
 * Among marks sharing that end, the outermost wins. No node when the
 * comment leads what follows: in `f(n => // why` it leads the body.
 */
const trailedBy = (
  idx: MarkIndex,
  c: Comment,
  src: string,
): Option<{ kind: string; start: number; end: number }> =>
  _Option_map(
    (m: { kind: string; start: number; end: number }) =>
      m.kind === EXPR && isStep(src, skipParens(src, c.start, ")"))
        ? _Option_unwrapOr(
            m,
            _Option_flatMap(
              (end: number) => endingAt(idx, { ...c, start: end, end: end }, src),
              chainEnd(idx, m.start, m.end, src),
            ),
          )
        : m,
    endingAt(idx, c, src),
  );
/**
 * Does a field or a fast pipe start at `at`?
 */
const isStep = (src: string, at: number): boolean =>
  eq(_Str_get(at, src), Some(".") as Option<string>) || _Str_slice(at, at + 2, src) === "->";
/**
 * Does `gap` have a comment on a line of its own, or after a `)` there? It goes to
 * the node after it, so a comment before it must not go past that node.
 */
const hasOwnLine: (gap: string) => boolean = (gap: string) =>
  _Array_some(
    (l: string) => _Str_startsWith("//", _Str_trim(_Str_join("", _Str_split(")", l)))),
    _Array_drop(1, _Str_split("\n", gap)),
  );
/**
 * Where the fields, fast pipes and calls after the node at `start` to `end` stop. They
 * print on its line, before a comment that stands between them, and without the
 * parentheses of the source. `None` when one of them needs more than one line, or when
 * a comment before it goes inside it: the comment then stays at the start of the chain.
 */
const chainEnd = (idx: MarkIndex, start: number, end: number, src: string): Option<number> => {
  while (true) {
    {
      const at: number = skipParens(src, end, ")");
      {
        const gap: string = _Str_slice(end, at, src);
        {
          const isCall: boolean = eq(_Str_get(at, src), Some("(") as Option<string>);
          if (!(isStep(src, at) || isCall)) {
            return Some(end) as Option<number>;
          } else {
            if (hasOwnLine(gap) || (isCall && _Str_contains("//", gap))) {
              return None as Option<number>;
            } else {
              {
                const $loopMatch = nextLink(idx, start, end, src);
                if ($loopMatch._tag === "Some") {
                  const { value: link } = $loopMatch;
                  if (
                    link.end - at > Layout.WIDTH ||
                    _Str_contains("\n", _Str_slice(at, link.end, src))
                  ) {
                    return None as Option<number>;
                  }
                }
                if ($loopMatch._tag === "Some") {
                  const { value: link } = $loopMatch;
                  {
                    const outer: Option<{ kind: string; start: number; end: number }> = _Array_get(
                      lowerBound(idx.byEnd, endOf, link.end, 0, length(idx.byEnd)),
                      idx.byEnd,
                    );
                    const $recur0 = idx;
                    const $recur1 = _Option_mapOr(
                      link.start,
                      (m: { start: number; kind: string; end: number }) => m.start,
                      outer,
                    );
                    const $recur2 = link.end;
                    const $recur3 = src;
                    idx = $recur0;
                    start = $recur1;
                    end = $recur2;
                    src = $recur3;
                    continue;
                  }
                }
                if ($loopMatch._tag === "None") {
                  return Some(end) as Option<number>;
                }
                throw new Error("non-exhaustive match");
              }
            }
          }
        }
      }
    }
  }
};
/**
 * The smallest node around `start` to `end` with only parentheses before `start`. No
 * such node can end after a node that has more there.
 */
const nextLink = (
  idx: MarkIndex,
  start: number,
  end: number,
  src: string,
): Option<{ kind: string; start: number; end: number }> => {
  const n: number = length(idx.byEnd);
  let i: number = lowerBound(idx.byEnd, endOf, end + 1, 0, n);
  let last: number = _Str_length(src);
  while (true) {
    {
      const $loopMatch = _Array_get(i, idx.byEnd);
      if ($loopMatch._tag === "Some") {
        const { value: m } = $loopMatch;
        if (m.end <= last) {
          if (m.start > start) {
            const $recur0: number = i + 1;
            const $recur1: number = last;
            i = $recur0;
            last = $recur1;
            continue;
          } else {
            if (skipParens(src, m.start, "(") >= start) {
              return Some(m) as Option<{ kind: string; start: number; end: number }>;
            } else {
              const $recur0: number = i + 1;
              const $recur1: number = m.end;
              i = $recur0;
              last = $recur1;
              continue;
            }
          }
        }
      }
      return None as Option<{ kind: string; start: number; end: number }>;
    }
  }
};
/**
 * The first token at or after `from` that is not `paren`.
 */
const skipParens = (src: string, from: number, paren: string): number => {
  let i: number = tokenAfter(src, from);
  while (true) {
    if (eq(_Str_get(i, src), Some(paren) as Option<string>)) {
      i = tokenAfter(src, i + 1);
      continue;
    } else {
      return i;
    }
  }
};
const endingAt = (
  idx: MarkIndex,
  c: Comment,
  src: string,
): Option<{ kind: string; start: number; end: number }> => {
  const n: number = length(idx.byEnd);
  const past: number = lowerBound(idx.byEnd, endOf, c.start + 1, 0, n);
  return only(
    (m: { kind: string; start: number; end: number }) => m.kind !== FRONT && !leadsOn(src, m, c),
    _Option_flatMap(
      (last: { end: number; kind: string; start: number }) =>
        _Array_get(lowerBound(idx.byEnd, endOf, last.end, 0, n), idx.byEnd),
      only(
        (last: { end: number; kind: string; start: number }) =>
          last.end >= lineStartOf(src, c.start),
        _Array_get(past - 1, idx.byEnd),
      ),
    ),
  );
};
const only = (
  keep: (a: { kind: string; start: number; end: number }) => boolean,
  m: Option<{ kind: string; start: number; end: number }>,
): Option<{ kind: string; start: number; end: number }> => {
  const $match = m;
  if ($match._tag === "Some") {
    const { value: found } = $match;
    if (keep(found)) {
      return m;
    }
  }
  return None as Option<{ kind: string; start: number; end: number }>;
};
/**
 * The statement that has the comment inside it.
 */
const stmtAround = (
  idx: MarkIndex,
  c: Comment,
): Option<{ kind: string; start: number; end: number }> => {
  const next: number = lowerBound(idx.stmts, startOf, c.start, 0, length(idx.stmts));
  return only(
    (m: { end: number; kind: string; start: number }) => c.start < m.end,
    _Array_get(next - 1, idx.stmts),
  );
};
/**
 * Does a `{` come between `from` and the item `m`? It then starts a record type
 * or an import list, and what is before it is not about the first item.
 */
const entersBraces = (
  src: string,
  from: number,
  m: { kind: string; start: number; end: number },
): boolean => {
  let i: number = tokenAfter(src, from);
  while (true) {
    if (m.kind !== ITEM || i >= m.start) {
      return false;
    } else {
      if (_Option_contains("{", _Str_get(i, src))) {
        return true;
      } else {
        i = tokenAfter(src, i + 1);
        continue;
      }
    }
  }
};
/**
 * The node an own-line comment most tightly precedes: the first mark that
 * starts at or after the comment ends, outermost first. With no such mark in its
 * own statement, the comment goes above that statement: below it, it would read
 * as a comment on the next one.
 */
const ledBy = (
  idx: MarkIndex,
  c: Comment,
  src: string,
): Option<{ kind: string; start: number; end: number }> => {
  const at: number = lowerBound(idx.byStart, startOf, c.end, 0, length(idx.byStart));
  const next: Option<{ kind: string; start: number; end: number }> = _Array_get(at, idx.byStart);
  const $match = stmtAround(idx, c);
  switch ($match._tag) {
    case "Some": {
      const { value: own } = $match;
      const isHead: boolean = _Option_exists(
        (m: { kind: string; start: number; end: number }) => m.kind === STMT,
        _Array_get(at - 1, idx.byStart),
      );
      return _Option_orElse(
        Some(own) as Option<{ kind: string; start: number; end: number }>,
        only(
          (m: { start: number; kind: string; end: number }) =>
            m.start < own.end && !(isHead && entersBraces(src, c.end, m)),
          next,
        ),
      );
    }
    case "None": {
      return next;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A comment from inside a statement goes before the ones already above it: a
 * comment between a doc comment and its statement would part the two.
 */
const addNote = (
  table: Map<string, Comment[]>,
  m: { kind: string; start: number; end: number },
  c: Comment,
): Map<string, Comment[]> => {
  const key: string = noteKey(m.kind, { start: m.start, end: m.end });
  const found: Comment[] = _Option_unwrapOr([] as Comment[], _Map_get(key, table));
  const isAbove: (a: Comment) => boolean = (x: Comment) => c.start > m.start && x.start < m.start;
  return _Map_set(
    key,
    [...filter((x: Comment) => !isAbove(x), found), c, ...filter(isAbove, found)],
    table,
  );
};
const attachComments$ = (
  comments: Comment[],
  marks: { kind: string; start: number; end: number }[],
  src: string,
): [FmtNotes, Comment[]] => {
  const byStart: { kind: string; start: number; end: number }[] = _Array_sortBy(outerFirst, marks);
  const idx: MarkIndex = {
    byStart: byStart,
    byEnd: _Array_sortBy(endOf, byStart),
    stmts: filter((m: { kind: string; start: number; end: number }) => m.kind === STMT, byStart),
  };
  let i: number = 0;
  let notes: FmtNotes = { ...noNotes, src: src };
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
                const $loopMatch = ledBy(idx, c, src);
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
const closingDocs$ = (notes: FmtNotes, close: string, end: number): Doc[] => {
  const sp: SpanAt = { start: end - 1, end: end };
  return !_Option_contains(close, _Str_get(sp.start, notes.src))
    ? ([] as Doc[])
    : notes.marking
      ? [mark({ kind: FRONT, start: sp.start, end: end })]
      : ownLines([hardline], notesAt(notes.leading, FRONT, sp));
};
/**
 * The comments above the bracket `close` that ends at `end`, each on its own
 * line after the last item. The source can have something else there: a type
 * without its brackets, or parentheses that do not print.
 */
export const closingDocs: _Curry<[notes: FmtNotes, close: string, end: number], Doc[]> = _curry(
  3,
  closingDocs$,
);
const ownLines = (gap: Doc[], comments: Comment[]): Doc[] => {
  const $match = comments;
  if ($match.length === 0) {
    return [] as Doc[];
  }
  if ($match.length >= 1) {
    const [c, ...rest] = $match;
    return [
      ...gap,
      txt(c.text),
      ...ownLines(c.blankAfter ? [hardline, hardline] : [hardline], rest),
    ];
  }
  throw new Error("non-exhaustive match");
};
const bracketAfter$ = (notes: FmtNotes, from: number): number => tokenAfter(notes.src, from) + 1;
/**
 * Where the bracket after `from` ends. An import or a parameter list has no
 * span to read it from.
 */
export const bracketAfter: _Curry<[notes: FmtNotes, from: number], number> = _curry(
  2,
  bracketAfter$,
);
const parensAfter$ = (notes: FmtNotes, from: number): number => {
  let end: number = from;
  while (true) {
    {
      const next: number = tokenAfter(notes.src, end);
      if (_Option_contains(")", _Str_get(next, notes.src))) {
        end = next + 1;
        continue;
      } else {
        return end;
      }
    }
  }
};
/**
 * Where the last `)` after `from` ends. The first can be one that does not
 * print, as in `(a: (b -> c)) =>`.
 */
export const parensAfter: _Curry<[notes: FmtNotes, from: number], number> = _curry(2, parensAfter$);
const bracketBefore$ = (comments: Comment[], src: string, from: number): number => {
  let i: number = from;
  while (true) {
    {
      const next: number = lowerBound(comments, commentStart, i, 0, length(comments));
      {
        const $loopMatch = _Array_get(next - 1, comments);
        if ($loopMatch._tag === "Some") {
          const { value: c } = $loopMatch;
          if (i <= c.end) {
            i = c.start;
            continue;
          }
        }
        if (_Option_exists((c: string) => _Str_trim(c) === "", _Str_get(i - 1, src))) {
          i = i - 1;
          continue;
        } else {
          return i - 1;
        }
      }
    }
  }
};
/**
 * Where the bracket before `from` starts, past blanks and comments.
 */
export const bracketBefore: _Curry<[comments: Comment[], src: string, from: number], number> =
  _curry(3, bracketBefore$);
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
const startWithLead$ = (notes: FmtNotes, kind: string, sp: SpanAt): number =>
  reduce(
    _curry(2, (start: number, c: Comment) => min(start, c.start)),
    sp.start,
    notesAt(notes.leading, kind, sp),
  );
/**
 * Where a node's text begins in the source, its leading comments included. One
 * of them can come from inside the node.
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
