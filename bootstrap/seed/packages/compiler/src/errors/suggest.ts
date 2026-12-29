import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_find,
  _Array_get,
  _Option_orElse,
  _Str_codeAt,
  _Str_get,
  _Str_length,
  _Str_startsWith,
  _Str_toLower,
  _curry,
  _tuple,
  eq,
  floor,
  max,
  min,
} from "@mochi-lang/compiler/runtime";

import { isInner } from "../ast/names";
const at: <A>(xs: A[], i: number, fallback: A) => A = _curry(
  3,
  <A>(xs: A[], i: number, fallback: A) => {
    const $match = _Array_get(i, xs);
    switch ($match._tag) {
      case "Some": {
        const { value: v } = $match;
        return v;
      }
      case "None": {
        return fallback;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const charsEq = (a: string, i: number, b: string, j: number): boolean => {
  const $match = _tuple(_Str_get(i, a), _Str_get(j, b));
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: x }, { value: y }] = $match as [
      Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
      Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
    ];
    return x === y;
  }
  return false;
};
const initRow: (n: number) => number[] = (n: number) => {
  let j: number = 0;
  const row: number[] = [] as number[];
  while (true) {
    if (j > n) {
      return row;
    } else {
      const $recur0: number = j + 1;
      row.push(j);
      j = $recur0;
      continue;
    }
  }
};
const cellAt = (
  a: string,
  b: string,
  i: number,
  j: number,
  older: number[],
  prev: number[],
  cur: number[],
): number => {
  const cost: number = charsEq(a, i - 1, b, j - 1) ? 0 : 1;
  const single: number = min(
    min(at(cur, j - 1, 0) + 1, at(prev, j, 0) + 1),
    at(prev, j - 1, 0) + cost,
  );
  return i > 1 && j > 1 && charsEq(a, i - 1, b, j - 2) && charsEq(a, i - 2, b, j - 1)
    ? min(single, at(older, j - 2, 0) + 1)
    : single;
};
const fillRow = (
  a: string,
  b: string,
  i: number,
  older: number[],
  prev: number[],
  n: number,
): number[] => {
  let j: number = 1;
  let cur: number[] = [i];
  while (true) {
    if (j > n) {
      return cur;
    } else {
      const $recur0: number = j + 1;
      const $recur1: number[] = _Array_append(cellAt(a, b, i, j, older, prev, cur), cur);
      j = $recur0;
      cur = $recur1;
      continue;
    }
  }
};
const levFrom = (a: string, b: string, m: number, n: number): number => {
  let i: number = 1;
  let older: number[] = initRow(n);
  let prev: number[] = initRow(n);
  while (true) {
    if (i > m) {
      return at(prev, n, n);
    } else {
      const $recur0: number = i + 1;
      const $recur1: number[] = prev;
      const $recur2: number[] = fillRow(a, b, i, older, prev, n);
      i = $recur0;
      older = $recur1;
      prev = $recur2;
      continue;
    }
  }
};
const lev = (a: string, b: string): number => {
  const m: number = _Str_length(a);
  const n: number = _Str_length(b);
  return m === 0 ? n : n === 0 ? m : levFrom(a, b, m, n);
};
/**
 * `^[A-Z]` — identifier heads are ASCII. Empty and non-letters are lower.
 * Does a name start with a capital letter?
 */
export const upperStart: (s: string) => boolean = (s: string) => {
  const $match = _Str_codeAt(0, s);
  switch ($match._tag) {
    case "Some": {
      const { value: n } = $match;
      return n >= 65 && n <= 90;
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const sameCaseClass = (a: string, b: string): boolean => eq(upperStart(a), upperStart(b));
const skipName = (want: string, n: string): boolean =>
  n === "" || n === want || isInner(n) || _Str_startsWith("_", n) || !sameCaseClass(want, n);
const consider = (
  want: string,
  budget: number,
  best: Option<string>,
  bestDist: number,
  n: string,
): [Option<string>, number] => {
  if (skipName(want, n)) {
    return _tuple(best, bestDist);
  } else {
    const d: number = lev(want, n);
    return d <= budget && d < bestDist
      ? _tuple(Some(n) as Option<string>, d)
      : _tuple(best, bestDist);
  }
};
const closestFrom = (
  want: string,
  names: string[],
  i: number,
  budget: number,
  best: Option<string>,
  bestDist: number,
): Option<string> => {
  const $match = _Array_get(i, names);
  switch ($match._tag) {
    case "None": {
      return best;
    }
    case "Some": {
      const { value: n } = $match;
      const [next, dist] = consider(want, budget, best, bestDist, n);
      return closestFrom(want, names, i + 1, budget, next, dist);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const closestName$ = (want: string, names: string[]): Option<string> => {
  const budget: number = max(1, floor(_Str_length(want) / 3));
  return _Str_length(want) < 3
    ? _Array_find(
        (n: string) => !skipName(want, n) && _Str_toLower(n) === _Str_toLower(want),
        names,
      )
    : closestFrom(want, names, 0, budget, None as Option<string>, _Str_length(want) + 2);
};
/**
 * Closest candidate within the edit-distance budget, or None. Each name of one or two
 * letters is near each other one, so for such a name only the case of a letter can differ.
 */
export const closestName: _Curry<[want: string, names: string[]], Option<string>> = _curry(
  2,
  closestName$,
);
const closestType$ = (want: string, names: string[], declared: string[]): Option<string> => {
  const near: (a: string) => boolean = (n: string) =>
    _Str_length(want) > 2 && (_Str_startsWith(n, want) || _Str_startsWith(want, n));
  const $match = _Array_find((n: string) => _Str_toLower(n) === want, declared);
  switch ($match._tag) {
    case "Some": {
      const { value: n } = $match;
      return Some(n) as Option<string>;
    }
    case "None": {
      return _Option_orElse(_Array_find(near, names), closestName$(want, names));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The type that a lower-case `want` can mean. `names` are lower-case, and `declared` are the
 * types of the module. A name from another language is often longer or shorter: `boolean`, `str`.
 */
export const closestType: _Curry<
  [want: string, names: string[], declared: string[]],
  Option<string>
> = _curry(3, closestType$);
