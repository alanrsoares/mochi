import type { TypeExpr } from "./ast";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_find,
  _Array_get,
  _Option_map,
  _Option_unwrapOr,
  _Str_contains,
  _Str_endsWith,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _keyOf,
  _tuple,
  length,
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
 * Whether `import "<from>"` names a file that is not Mochi, such as
 * `"./index.css"`: it has an extension that is not `.mochi`.
 */
export const isHostFile: (from: string) => boolean = (from: string) => {
  const parts: string[] = _Str_split("/", from);
  const file: string = _Option_unwrapOr(from, _Array_get(length(parts) - 1, parts));
  return _Str_contains(".", file) && !_Str_endsWith(".mochi", file);
};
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
/**
 * Whether a function type takes `()`: a call of it passes no argument.
 */
export const takesUnit: (te: TypeExpr) => boolean = (te: TypeExpr) =>
  ((_v) =>
    _v._tag === "TyArrow" && _v.from._tag === "TyName" && _v.from.name === "unit" ? true : false)(
    te,
  );
/**
 * The parameters of the first call. No JS host takes a `()`, so a `()` is a
 * call of its own: `a -> b -> () -> c` is `(a, b) => () => c` (ADR 0267).
 */
const callArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return takesUnit(te) || takesUnit(to) ? 1 : 1 + callArity(to);
    }
    default: {
      return 0;
    }
  }
};
const hostArity$ = (modName: string, te: TypeExpr): number =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[0].value.word === "get"
      ? 1
      : _v[0]._tag === "Some" && _v[0].value.word === "set"
        ? 2
        : _v[0]._tag === "Some" && _v[0].value.word === "send" && _v[1]._tag === "TyArrow"
          ? (([, { to }]) => 1 + callArity(to))(
              _v as [
                Extract<[Option<{ word: string; target: string }>, TypeExpr][0], { _tag: "Some" }>,
                Extract<
                  [Option<{ word: string; target: string }>, TypeExpr][1],
                  { _tag: "TyArrow" }
                >,
              ],
            )
          : callArity(te))(_tuple(conventionOf(modName), te));
/**
 * The number of arguments in the call that reaches the host. It is less than
 * `arrowArity` when the host returns a function.
 */
export const hostArity: _Curry<[modName: string, te: TypeExpr], number> = _curry(2, hostArity$);
