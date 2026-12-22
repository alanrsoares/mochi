import type { TypeExpr } from "./ast";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_find,
  _Option_map,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
  _curry,
  _keyOf,
} from "@mochi/compiler/runtime";

import * as Ast from "./ast";
const words: string[] = [
  "global",
  "send",
  "get",
  "set",
  "new",
  "variadic",
  "get_index",
  "set_index",
];
/**
 * Whether a word after `=` in an `extern` names a JS convention.
 */
export const isConvention: (word: string) => boolean = (word: string) =>
  _Array_contains(word, words);
const conventionModule$ = (word: string, target: string): string => `mochi:${word}:${target}`;
/**
 * The module field of a convention. `target` is the property or global it uses.
 */
export const conventionModule: _Curry<[word: string, target: string], string> = _curry(
  2,
  conventionModule$,
);
/**
 * The convention that a module field holds, or `None` for a real module.
 */
export const conventionOf: (modName: string) => Option<{ word: string; target: string }> = (
  modName: string,
) =>
  _Str_startsWith("mochi:", modName)
    ? _Option_map(
        (word: string) => ({
          word: word,
          target: _Str_slice(
            _Str_length(conventionModule$(word, "")),
            _Str_length(modName),
            modName,
          ),
        }),
        _Array_find((w: string) => _Str_startsWith(conventionModule$(w, ""), modName), words),
      )
    : (None as Option<{ word: string; target: string }>);
/**
 * The number of arrows in a signature (`a -> b -> c` has 2).
 */
export const arrowArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + arrowArity(to);
    }
    default: {
      return 0;
    }
  }
};
