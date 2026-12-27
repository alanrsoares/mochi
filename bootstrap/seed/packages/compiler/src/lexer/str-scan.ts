/**
 * The directive prologue the parser dropped (ADR 0160): the raw text of each
 * `"..."` literal that opens the source before `limit`, with only blanks and
 * `//` comments around them, and the offset just past the last one. The
 * caller passes the first statement's start, so this agrees with the parser
 * without a second lex.
 */
export type Prologue = { directives: string[]; end: number };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Option_contains,
  _Str_chars,
  _Str_fromCode,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_trim,
  _curry,
  concat,
  map,
} from "@mochi-lang/compiler/runtime";

const skipStrLoop = (src: string, j0: number): Option<number> => {
  let j: number = j0;
  while (true) {
    {
      const $loopMatch = Number.isInteger(j) && j >= 0 && j < src.length ? src.charAt(j) : "";
      if ($loopMatch === "") {
        return None as Option<number>;
      }
      if ($loopMatch === '"') {
        return Some(j + 1) as Option<number>;
      }
      if ($loopMatch === "\\") {
        {
          const $loopMatch = _Str_get(j + 1, src);
          if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
            j = j + 2;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
            j = j + 1;
            continue;
          }
          throw new Error("non-exhaustive match");
        }
      }
      if ($loopMatch === "$") {
        if (_Option_contains("{", _Str_get(j + 1, src))) {
          {
            const $loopMatch = findHoleEnd$(src, j + 2);
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
              const { value: hEnd } = $loopMatch;
              j = hEnd;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
              return None as Option<number>;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
      j = j + 1;
      continue;
    }
  }
};
const skipStringLiteral$ = (src: string, i: number): Option<number> => skipStrLoop(src, i + 1);
export const skipStringLiteral: _Curry<[src: string, i: number], Option<number>> = _curry(
  2,
  skipStringLiteral$,
);
const skipLineCommentTo$ = (src: string, j: number): number => {
  while (true) {
    {
      const $loopMatch = Number.isInteger(j) && j >= 0 && j < src.length ? src.charAt(j) : "";
      if ($loopMatch === "") {
        return j;
      }
      if ($loopMatch === "\n") {
        return j;
      }
      const $recur0 = src;
      const $recur1 = j + 1;
      src = $recur0;
      j = $recur1;
      continue;
    }
  }
};
export const skipLineCommentTo: _Curry<[src: string, j: number], number> = _curry(
  2,
  skipLineCommentTo$,
);

const noDirectives: string[] = [] as string[];
const scanPrologue$ = (src: string, limit: number): Prologue => {
  const lead: number = _Str_length(src) + 1 - _Str_length(_Str_trim(concat(src, "x")));
  let i: number = lead;
  let acc: string[] = noDirectives;
  let stop: number = 0;
  while (true) {
    if (i >= limit) {
      return { directives: acc, end: stop };
    } else {
      {
        const $loopMatch = Number.isInteger(i) && i >= 0 && i < src.length ? src.charAt(i) : "";
        if ($loopMatch === "") {
          return { directives: acc, end: stop };
        }
        if ($loopMatch === '"') {
          {
            const $loopMatch = skipStringLiteral$(src, i);
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
              const { value: j } = $loopMatch;
              const $recur0: number = j;
              const $recur1: string[] = _Array_append(_Str_slice(i, j, src), acc);
              const $recur2: number = j;
              i = $recur0;
              acc = $recur1;
              stop = $recur2;
              continue;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
              return { directives: acc, end: stop };
            }
            throw new Error("non-exhaustive match");
          }
        }
        if ($loopMatch === "/") {
          if (_Option_contains("/", _Str_get(i + 1, src))) {
            const $recur0: number = skipLineCommentTo$(src, i);
            const $recur1: string[] = acc;
            const $recur2: number = stop;
            i = $recur0;
            acc = $recur1;
            stop = $recur2;
            continue;
          }
        }
        {
          const c = $loopMatch;
          if (_Str_trim(c) === "") {
            const $recur0: number = i + 1;
            const $recur1: string[] = acc;
            const $recur2: number = stop;
            i = $recur0;
            acc = $recur1;
            stop = $recur2;
            continue;
          } else {
            return { directives: acc, end: stop };
          }
        }
      }
    }
  }
};
export const scanPrologue: _Curry<[src: string, limit: number], Prologue> = _curry(
  2,
  scanPrologue$,
);
const findHoleLoop = (src: string, j0: number, depth0: number): Option<number> => {
  let j: number = j0;
  let depth: number = depth0;
  while (true) {
    {
      const $loopMatch = Number.isInteger(j) && j >= 0 && j < src.length ? src.charAt(j) : "";
      if ($loopMatch === "") {
        return None as Option<number>;
      }
      if ($loopMatch === '"') {
        {
          const $loopMatch = skipStringLiteral$(src, j);
          if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
            const { value: stop } = $loopMatch;
            const $recur0: number = stop;
            const $recur1: number = depth;
            j = $recur0;
            depth = $recur1;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
            return None as Option<number>;
          }
          throw new Error("non-exhaustive match");
        }
      }
      if ($loopMatch === "/") {
        if (_Option_contains("/", _Str_get(j + 1, src))) {
          const $recur0: number = skipLineCommentTo$(src, j);
          const $recur1: number = depth;
          j = $recur0;
          depth = $recur1;
          continue;
        }
      }
      if ($loopMatch === "{") {
        const $recur0: number = j + 1;
        const $recur1: number = depth + 1;
        j = $recur0;
        depth = $recur1;
        continue;
      }
      if ($loopMatch === "}") {
        if (depth === 1) {
          return Some(j + 1) as Option<number>;
        } else {
          const $recur0: number = j + 1;
          const $recur1: number = depth - 1;
          j = $recur0;
          depth = $recur1;
          continue;
        }
      }
      const $recur0: number = j + 1;
      const $recur1: number = depth;
      j = $recur0;
      depth = $recur1;
      continue;
    }
  }
};
const findHoleEnd$ = (src: string, start: number): Option<number> => findHoleLoop(src, start, 1);
export const findHoleEnd: _Curry<[src: string, start: number], Option<number>> = _curry(
  2,
  findHoleEnd$,
);
const cr: string = _Str_fromCode(13);
const escChar: (c: string) => string = (c: string) => {
  const $match = c;
  if ($match === "\\") {
    return "\\\\";
  }
  if ($match === '"') {
    return '\\"';
  }
  if ($match === "\n") {
    return "\\n";
  }
  if ($match === "\t") {
    return "\\t";
  }
  {
    if (c === cr) {
      return "\\r";
    }
  }
  return c;
};
/**
 * The text between the quotes of a literal whose value is `s`. A `${` in the
 * value stays text: unescaped, it would open a hole (ADR 0023).
 */
export const escStrBody: (s: string) => string = (s: string) =>
  _Str_join(
    "\\${",
    map((part: string) => _Str_join("", map(escChar, _Str_chars(part))), _Str_split("${", s)),
  );
/**
 * The source literal whose value is `s`.
 */
export const strLit: (s: string) => string = (s: string) => `"${escStrBody(s)}"`;
