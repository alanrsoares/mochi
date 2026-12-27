/**
 * `DLine` is a space when its group prints flat and a newline+indent when it
 * breaks; `soft` prints nothing when flat; `hard` always breaks. `DGroup` asks
 * "does the flat rendering fit the rest of this line?" and picks a mode.
 * `DBreakParent` is zero-width but forces every enclosing group to break — used
 * after a trailing `//` comment so what follows lands on a fresh line (else it
 * would be commented out) without emitting a newline of its own.
 */
export type Doc =
  | { _tag: "DText"; s: string }
  | { _tag: "DVerbatim"; s: string }
  | { _tag: "DLine"; hard: boolean; soft: boolean }
  | { _tag: "DWrap"; soft: boolean }
  | { _tag: "DCat"; parts: Doc[] }
  | { _tag: "DIndent"; doc: Doc }
  | { _tag: "DGroup"; doc: Doc; breaks: boolean }
  | { _tag: "DLineSuffix"; doc: Doc }
  | { _tag: "DBreakParent" }
  | { _tag: "DMark"; mark: Mark };
/**
 * A named stretch of the source.
 */
export type Mark = { kind: string; start: number; end: number };
export type Item = { i: number; m: string; d: Doc };
export type Work = { _tag: "WNil" } | { _tag: "WCons"; head: Item; tail: Work };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Option_unwrapOr,
  _Str_length,
  _Str_split,
  _curry,
  _push,
  length,
  reduce,
} from "@mochi-lang/compiler/runtime";

/**
 * The columns of formatted code.
 */
export const WIDTH = 80;
export const DText = (s: string): Doc => ({ _tag: "DText", s });
export const DVerbatim = (s: string): Doc => ({ _tag: "DVerbatim", s });
export const DLine = _curry(2, (hard, soft) => ({ _tag: "DLine", hard, soft })) as (
  hard: boolean,
  soft: boolean,
) => Doc;
export const DWrap = (soft: boolean): Doc => ({ _tag: "DWrap", soft });
export const DCat = (parts: Doc[]): Doc => ({ _tag: "DCat", parts });
export const DIndent = (doc: Doc): Doc => ({ _tag: "DIndent", doc });
export const DGroup = _curry(2, (doc, breaks) => ({ _tag: "DGroup", doc, breaks })) as (
  doc: Doc,
  breaks: boolean,
) => Doc;
export const DLineSuffix = (doc: Doc): Doc => ({ _tag: "DLineSuffix", doc });
export const DBreakParent: Doc = { _tag: "DBreakParent" };
export const DMark = (mark: Mark): Doc => ({ _tag: "DMark", mark });

const INDENT: number = 2;
export const txt: (s: string) => Doc = (s: string) => DText(s);
export const verbatim: (s: string) => Doc = (s: string) => DVerbatim(s);
export const cat: (parts: Doc[]) => Doc = (parts: Doc[]) => DCat(parts);
export const line = DLine(false, false);
export const softline = DLine(false, true);
export const hardline: Doc = DLine(true, false);
export const wrap = DWrap(false);
export const softWrap = DWrap(true);
export const breakParent = DBreakParent as Doc;
export const indent: (doc: Doc) => Doc = (doc: Doc) => DIndent(doc);
export const group: (doc: Doc) => Doc = (doc: Doc) => DGroup(doc, forcesBreak(doc));
export const lineSuffix: (doc: Doc) => Doc = (doc: Doc) => DLineSuffix(doc);
export const mark: (m: Mark) => Doc = (m: Mark) => DMark(m);
/**
 * The marks in a document, in print order.
 */
export const marksIn: (d: Doc) => Mark[] = (d: Doc) => {
  while (true) {
    {
      const $loopMatch = d;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DMark") {
        const { mark: m } = $loopMatch;
        return [m];
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DCat") {
        const { parts } = $loopMatch;
        return _Array_flatMap(marksIn, parts);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DIndent") {
        const { doc: inner } = $loopMatch;
        d = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DGroup") {
        const { doc: inner } = $loopMatch;
        d = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DLineSuffix") {
        const { doc: inner } = $loopMatch;
        d = inner;
        continue;
      }
      return [] as Mark[];
    }
  }
};
const joinFrom: <A>(sep: A, parts: A[], i: number, acc: A[]) => A[] = _curry(
  4,
  <A>(sep: A, parts: A[], i: number, acc: A[]) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < parts.length) {
        {
          const $loopMatch = parts[i];
          {
            const p = $loopMatch;
            const $recur0 = sep;
            const $recur1 = parts;
            const $recur2 = i + 1;
            const $recur3 = i === 0 ? _push(acc, p) : _push(_push(acc, sep), p);
            sep = $recur0;
            parts = $recur1;
            i = $recur2;
            acc = $recur3;
            continue;
          }
        }
      } else {
        return acc;
      }
    }
  },
);
const join$ = (sep: Doc, parts: Doc[]): Doc => DCat(joinFrom(sep, parts, 0, [] as Doc[]));
export const join: _Curry<[sep: Doc, parts: Doc[]], Doc> = _curry(2, join$);

const WNil: Work = { _tag: "WNil" };
const WCons = _curry(2, (head, tail) => ({ _tag: "WCons", head, tail })) as (
  head: Item,
  tail: Work,
) => Work;
/**
 * Prepend a cat's parts so `parts[0]` ends up at the head, processed first.
 */
const consParts = (parts: Doc[], i: number, m: string, tail: Work): Work => {
  let k: number = length(parts) - 1;
  let w: Work = tail;
  while (true) {
    if (k < 0) {
      return w;
    } else {
      if (Number.isInteger(k) && k >= 0 && k < parts.length) {
        {
          const $loopMatch = parts[k];
          {
            const d = $loopMatch;
            const $recur0: number = k - 1;
            const $recur1: Work = WCons({ i: i, m: m, d: d }, w);
            k = $recur0;
            w = $recur1;
            continue;
          }
        }
      } else {
        return w;
      }
    }
  }
};
/**
 * Would the documents on `work` (head-first, groups forced flat) stay within
 * `width` columns before the line ends? A break-mode line or a hardline ends
 * the line, so success is reported there.
 */
const fits = (width: number, start: Work): boolean => {
  let rem: number = width;
  let work: Work = start;
  while (true) {
    if (rem < 0) {
      return false;
    } else {
      {
        const $loopMatch = work;
        if (typeof $loopMatch === "object" && $loopMatch._tag === "WNil") {
          return true;
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "WCons") {
          const { head: it, tail } = $loopMatch;
          {
            const $loopMatch = it.d;
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DText") {
              const { s } = $loopMatch;
              const $recur0: number = rem - _Str_length(s);
              const $recur1: Work = tail;
              rem = $recur0;
              work = $recur1;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DVerbatim") {
              return true;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DCat") {
              const { parts } = $loopMatch;
              const $recur0: number = rem;
              const $recur1: Work = consParts(parts, it.i, it.m, tail);
              rem = $recur0;
              work = $recur1;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DIndent") {
              const { doc: inner } = $loopMatch;
              const $recur0: number = rem;
              const $recur1: Work = WCons({ i: it.i + INDENT, m: it.m, d: inner }, tail);
              rem = $recur0;
              work = $recur1;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DGroup") {
              const { doc: inner } = $loopMatch;
              const $recur0: number = rem;
              const $recur1: Work = WCons({ i: it.i, m: "flat", d: inner }, tail);
              rem = $recur0;
              work = $recur1;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DLine") {
              const { hard, soft } = $loopMatch;
              if (hard || it.m === "break") {
                return true;
              } else {
                const $recur0: number = rem - (soft ? 0 : 1);
                const $recur1: Work = tail;
                rem = $recur0;
                work = $recur1;
                continue;
              }
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DWrap") {
              const { soft } = $loopMatch;
              if (it.m === "break") {
                return true;
              } else {
                const $recur0: number = rem - (soft ? 0 : 1);
                const $recur1: Work = tail;
                rem = $recur0;
                work = $recur1;
                continue;
              }
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DLineSuffix") {
              const { doc: inner } = $loopMatch;
              const $recur0: number = rem;
              const $recur1: Work = WCons({ i: it.i, m: it.m, d: inner }, tail);
              rem = $recur0;
              work = $recur1;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DBreakParent") {
              const $recur0: number = rem;
              const $recur1: Work = tail;
              rem = $recur0;
              work = $recur1;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "DMark") {
              const $recur0: number = rem;
              const $recur1: Work = tail;
              rem = $recur0;
              work = $recur1;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  }
};
const anyForcesBreak = (parts: Doc[], i: number): boolean => {
  const $match = _Array_get(i, parts);
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: p } = $match;
      return forcesBreak(p) || anyForcesBreak(parts, i + 1);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Does this document contain a hardline anywhere in its subtree? If so every
 * enclosing group must break — a group can never print flat across a forced
 * newline. Comments introduce hardlines, so a commented node breaks its parents.
 * A nested group already knows its own answer, so the walk stops there.
 */
export const forcesBreak: (d: Doc) => boolean = (d: Doc) => {
  while (true) {
    {
      const $loopMatch = d;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DBreakParent") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DVerbatim") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DLine") {
        const { hard } = $loopMatch;
        return hard;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DCat") {
        const { parts } = $loopMatch;
        return anyForcesBreak(parts, 0);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DIndent") {
        const { doc: inner } = $loopMatch;
        d = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DGroup") {
        const { breaks } = $loopMatch;
        return breaks;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DLineSuffix") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DWrap") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DText") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DMark") {
        return false;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Does a `lineSuffix` still wait for the next newline where `d` ends? What comes
 * after `d` on its line then prints before that suffix.
 */
export const endsInSuffix: (d: Doc) => boolean = (d: Doc) => waitsAfter$(false, d);
const waitsAfter$ = (waits: boolean, d: Doc): boolean => {
  while (true) {
    {
      const $loopMatch = d;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DLineSuffix") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DLine") {
        return false;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DCat") {
        const { parts } = $loopMatch;
        return reduce(waitsAfter, waits, parts);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DIndent") {
        const { doc: inner } = $loopMatch;
        const $recur0 = waits;
        const $recur1 = inner;
        waits = $recur0;
        d = $recur1;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "DGroup") {
        const { doc: inner, breaks } = $loopMatch;
        if (breaks) {
          const $recur0 = waits;
          const $recur1 = inner;
          waits = $recur0;
          d = $recur1;
          continue;
        } else {
          return waits;
        }
      }
      return waits;
    }
  }
};
const waitsAfter: _Curry<[waits: boolean, d: Doc], boolean> = _curry(2, waitsAfter$);
const spaces: (n: number) => string = (n: number) => {
  let k: number = n;
  let acc: string = "";
  while (true) {
    if (k <= 0) {
      return acc;
    } else {
      const $recur0: number = k - 1;
      const $recur1: string = `${acc} `;
      k = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
/**
 * Column of the end of `s`, which may itself contain newlines.
 */
const posAfter = (pos: number, s: string): number => {
  const parts: string[] = _Str_split("\n", s);
  return length(parts) === 1
    ? pos + _Str_length(s)
    : _Str_length(_Option_unwrapOr("", _Array_get(length(parts) - 1, parts)));
};
/**
 * Prepend deferred suffix items so the first one is processed first.
 */
const consItems = (items: Item[], tail: Work): Work => {
  let k: number = length(items) - 1;
  let w: Work = tail;
  while (true) {
    if (k < 0) {
      return w;
    } else {
      if (Number.isInteger(k) && k >= 0 && k < items.length) {
        {
          const $loopMatch = items[k];
          {
            const it = $loopMatch;
            const $recur0: number = k - 1;
            const $recur1: Work = WCons(it, w);
            k = $recur0;
            w = $recur1;
            continue;
          }
        }
      } else {
        return w;
      }
    }
  }
};
const render$ = (root: Doc, width: number): string => {
  let out: string = "";
  let pos: number = 0;
  let work: Work = WCons({ i: 0, m: "break", d: root }, WNil as Work);
  let sfx: Item[] = [] as Item[];
  while (true) {
    {
      const $loopMatch = work;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "WNil") {
        if (length(sfx) === 0) {
          return out;
        } else {
          const $recur0: string = out;
          const $recur1: number = pos;
          const $recur2: Work = consItems(sfx, WNil as Work);
          const $recur3: Item[] = [] as Item[];
          out = $recur0;
          pos = $recur1;
          work = $recur2;
          sfx = $recur3;
          continue;
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "WCons") {
        const { head: it, tail } = $loopMatch;
        {
          const $loopMatch = it.d;
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DText") {
            const { s } = $loopMatch;
            const $recur0: string = `${out}${s}`;
            const $recur1: number = pos + _Str_length(s);
            const $recur2: Work = tail;
            const $recur3: Item[] = sfx;
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DVerbatim") {
            const { s } = $loopMatch;
            const $recur0: string = `${out}${s}`;
            const $recur1: number = posAfter(pos, s);
            const $recur2: Work = tail;
            const $recur3: Item[] = sfx;
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DCat") {
            const { parts } = $loopMatch;
            const $recur0: string = out;
            const $recur1: number = pos;
            const $recur2: Work = consParts(parts, it.i, it.m, tail);
            const $recur3: Item[] = sfx;
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DIndent") {
            const { doc: inner } = $loopMatch;
            const $recur0: string = out;
            const $recur1: number = pos;
            const $recur2: Work = WCons({ i: it.i + INDENT, m: it.m, d: inner }, tail);
            const $recur3: Item[] = sfx;
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DLine") {
            const { hard, soft } = $loopMatch;
            if (it.m === "flat" && !hard) {
              {
                const s: string = soft ? "" : " ";
                const $recur0: string = `${out}${s}`;
                const $recur1: number = pos + _Str_length(s);
                const $recur2: Work = tail;
                const $recur3: Item[] = sfx;
                out = $recur0;
                pos = $recur1;
                work = $recur2;
                sfx = $recur3;
                continue;
              }
            } else {
              if (length(sfx) === 0) {
                const $recur0: string = `${out}
${spaces(it.i)}`;
                const $recur1: number = it.i;
                const $recur2: Work = tail;
                const $recur3: Item[] = [] as Item[];
                out = $recur0;
                pos = $recur1;
                work = $recur2;
                sfx = $recur3;
                continue;
              } else {
                const $recur0: string = out;
                const $recur1: number = pos;
                const $recur2: Work = consItems(sfx, WCons(it, tail));
                const $recur3: Item[] = [] as Item[];
                out = $recur0;
                pos = $recur1;
                work = $recur2;
                sfx = $recur3;
                continue;
              }
            }
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DWrap") {
            const { soft } = $loopMatch;
            {
              const s: string = soft ? "" : " ";
              if (it.m === "flat" || fits(width - pos - _Str_length(s), tail)) {
                const $recur0: string = `${out}${s}`;
                const $recur1: number = pos + _Str_length(s);
                const $recur2: Work = tail;
                const $recur3: Item[] = sfx;
                out = $recur0;
                pos = $recur1;
                work = $recur2;
                sfx = $recur3;
                continue;
              } else {
                const $recur0: string = out;
                const $recur1: number = pos;
                const $recur2: Work = WCons({ i: it.i, m: it.m, d: hardline }, tail);
                const $recur3: Item[] = sfx;
                out = $recur0;
                pos = $recur1;
                work = $recur2;
                sfx = $recur3;
                continue;
              }
            }
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DGroup") {
            const { doc: inner, breaks } = $loopMatch;
            if (it.m === "flat") {
              const $recur0: string = out;
              const $recur1: number = pos;
              const $recur2: Work = WCons({ i: it.i, m: it.m, d: inner }, tail);
              const $recur3: Item[] = sfx;
              out = $recur0;
              pos = $recur1;
              work = $recur2;
              sfx = $recur3;
              continue;
            } else {
              if (breaks) {
                const $recur0: string = out;
                const $recur1: number = pos;
                const $recur2: Work = WCons({ i: it.i, m: "break", d: inner }, tail);
                const $recur3: Item[] = sfx;
                out = $recur0;
                pos = $recur1;
                work = $recur2;
                sfx = $recur3;
                continue;
              } else {
                {
                  const cand: Work = WCons({ i: it.i, m: "flat", d: inner }, tail);
                  if (fits(width - pos, cand)) {
                    const $recur0: string = out;
                    const $recur1: number = pos;
                    const $recur2: Work = cand;
                    const $recur3: Item[] = sfx;
                    out = $recur0;
                    pos = $recur1;
                    work = $recur2;
                    sfx = $recur3;
                    continue;
                  } else {
                    const $recur0: string = out;
                    const $recur1: number = pos;
                    const $recur2: Work = WCons({ i: it.i, m: "break", d: inner }, tail);
                    const $recur3: Item[] = sfx;
                    out = $recur0;
                    pos = $recur1;
                    work = $recur2;
                    sfx = $recur3;
                    continue;
                  }
                }
              }
            }
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DLineSuffix") {
            const { doc: inner } = $loopMatch;
            const $recur0: string = out;
            const $recur1: number = pos;
            const $recur2: Work = tail;
            const $recur3: Item[] = _Array_append({ i: it.i, m: it.m, d: inner }, sfx);
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DBreakParent") {
            const $recur0: string = out;
            const $recur1: number = pos;
            const $recur2: Work = tail;
            const $recur3: Item[] = sfx;
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "DMark") {
            const $recur0: string = out;
            const $recur1: number = pos;
            const $recur2: Work = tail;
            const $recur3: Item[] = sfx;
            out = $recur0;
            pos = $recur1;
            work = $recur2;
            sfx = $recur3;
            continue;
          }
          throw new Error("non-exhaustive match");
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const render: _Curry<[root: Doc, width: number], string> = _curry(2, render$);
/**
 * Render on a single line (every group flat) — for contexts that never wrap:
 * interpolation holes, `switch` scrutinees, and `when` guards.
 */
export const flat: (d: Doc) => string = (d: Doc) => render$(d, 1000000000);
