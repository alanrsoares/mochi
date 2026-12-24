import type { GlslValue } from "./glsl-state";

export type GlslInfix = { symbol: string; prec: number };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_findIndex,
  _Array_get,
  _Array_head,
  _Array_mapIndexed,
  _Array_tail,
  _Option_unwrapOr,
  _Str_contains,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
  _curry,
  _keyOf,
  _tuple,
  eq,
  length,
  map,
  max,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import { GlslBad, GlslCode } from "./glsl-state";
import * as Glsl from "./glsl-state";
const pathPrec: number = 20;
const callPrec: number = 19;
const unaryPrec: number = 16;
const pathCode$ = (text: string, reach: number): GlslValue => GlslCode(text, pathPrec, reach);
/**
 * A name, or a field of one: the output can read it again at no cost.
 */
export const pathCode: _Curry<[text: string, reach: number], GlslValue> = _curry(2, pathCode$);
const termCode$ = (text: string, reach: number): GlslValue => GlslCode(text, callPrec, reach);
/**
 * A number, a constructor or a call.
 */
export const termCode: _Curry<[text: string, reach: number], GlslValue> = _curry(2, termCode$);
/**
 * The text of a value. A value with an error has some text, which nobody reads.
 */
export const textOf: (v: GlslValue) => string = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslCode": {
      const { text } = $match;
      return text;
    }
    default: {
      return "0.0";
    }
  }
};
export const isPath: (v: GlslValue) => boolean = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslCode": {
      const { prec } = $match;
      return prec === pathPrec;
    }
    default: {
      return false;
    }
  }
};
const precOf: (v: GlslValue) => number = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslCode": {
      const { prec } = $match;
      return prec;
    }
    default: {
      return callPrec;
    }
  }
};
/**
 * Who can use a value: 0 is a constant, 1 a value of the whole shader, 2 a local one.
 */
export const reachOf: (v: GlslValue) => number = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslCode": {
      const { reach } = $match;
      return reach;
    }
    default: {
      return 0;
    }
  }
};
const widest = (vs: GlslValue[], least: number): number =>
  reduce(
    _curry(2, (reach: number, v: GlslValue) => max(reach, reachOf(v))),
    least,
    vs,
  );
const inside = (v: GlslValue, prec: number): string =>
  precOf(v) < prec ? `(${textOf(v)})` : textOf(v);
/**
 * A GLSL number always has a point or an exponent.
 */
export const numberText: (n: number) => string = (n: number) => {
  const text: string = show(n);
  return _Str_contains(".", text) || _Str_contains("e", text) ? text : `${text}.0`;
};
/**
 * A number. The sign of `-1` is an operator.
 */
export const numberCode: (n: number) => GlslValue = (n: number) =>
  GlslCode(numberText(n), n < 0 ? unaryPrec : callPrec, 0);
const callCode$ = (name: string, args: GlslValue[], least: number): GlslValue =>
  termCode$(`${name}(${_Str_join(", ", map(textOf, args))})`, widest(args, least));
/**
 * A call. `least` is 0 for a constructor or a function of GLSL: with constants, it is
 * a constant.
 */
export const callCode: _Curry<[name: string, args: GlslValue[], least: number], GlslValue> = _curry(
  3,
  callCode$,
);
const fieldCode$ = (target: GlslValue, name: string): GlslValue =>
  isPath(target)
    ? pathCode$(`${textOf(target)}.${name}`, reachOf(target))
    : termCode$(`${inside(target, callPrec)}.${name}`, reachOf(target));
export const fieldCode: _Curry<[target: GlslValue, name: string], GlslValue> = _curry(
  2,
  fieldCode$,
);

const infixOf: (op: string) => Option<GlslInfix> = (op: string) =>
  ((_v) =>
    _v === "mul"
      ? (Some({ symbol: "*", prec: 15 }) as Option<GlslInfix>)
      : _v === "div"
        ? (Some({ symbol: "/", prec: 15 }) as Option<GlslInfix>)
        : _v === "add"
          ? (Some({ symbol: "+", prec: 14 }) as Option<GlslInfix>)
          : _v === "sub"
            ? (Some({ symbol: "-", prec: 14 }) as Option<GlslInfix>)
            : _v === "lt"
              ? (Some({ symbol: "<", prec: 12 }) as Option<GlslInfix>)
              : _v === "lte"
                ? (Some({ symbol: "<=", prec: 12 }) as Option<GlslInfix>)
                : _v === "gt"
                  ? (Some({ symbol: ">", prec: 12 }) as Option<GlslInfix>)
                  : _v === "gte"
                    ? (Some({ symbol: ">=", prec: 12 }) as Option<GlslInfix>)
                    : _v === "eq"
                      ? (Some({ symbol: "==", prec: 11 }) as Option<GlslInfix>)
                      : _v === "neq"
                        ? (Some({ symbol: "!=", prec: 11 }) as Option<GlslInfix>)
                        : _v === "and"
                          ? (Some({ symbol: "&&", prec: 6 }) as Option<GlslInfix>)
                          : _v === "or"
                            ? (Some({ symbol: "||", prec: 4 }) as Option<GlslInfix>)
                            : (None as Option<GlslInfix>))(op);
const opCode$ = (op: string, args: GlslValue[]): GlslValue =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1].length === 2
      ? (([{ value: infix }, [a, b]]) =>
          GlslCode(
            `${inside(a, infix.prec)} ${infix.symbol} ${inside(b, infix.prec + 1)}`,
            infix.prec,
            widest(args, 0),
          ))(
          _v as [
            Extract<[Option<GlslInfix>, GlslValue[]][0], { _tag: "Some" }>,
            [Option<GlslInfix>, GlslValue[]][1],
          ],
        )
      : _v[1].length === 1
        ? (([, [a]]) =>
            GlslCode(
              `${op === "not" ? "!" : "-"}${inside(a, unaryPrec + 1)}`,
              unaryPrec,
              reachOf(a),
            ))(_v)
        : (GlslBad as GlslValue))(_tuple(infixOf(op), args));
/**
 * An operator of the prelude, by the name of its function. The right side gets
 * parentheses at the same level: `a - (b - c)`.
 */
export const opCode: _Curry<[op: string, args: GlslValue[]], GlslValue> = _curry(2, opCode$);
const choiceCode$ = (cond: GlslValue, yes: GlslValue, no: GlslValue): GlslValue =>
  GlslCode(
    `${inside(cond, 4)} ? ${inside(yes, 3)} : ${inside(no, 3)}`,
    3,
    widest([cond, yes, no], 0),
  );
export const choiceCode: _Curry<[cond: GlslValue, yes: GlslValue, no: GlslValue], GlslValue> =
  _curry(3, choiceCode$);
/**
 * All of `conds`, or `None` when there are none.
 */
export const allOf: (conds: GlslValue[]) => Option<GlslValue> = (conds: GlslValue[]) =>
  ((_v) =>
    _v.length === 0
      ? (None as Option<GlslValue>)
      : _v.length >= 1
        ? (([first, ...rest]) =>
            Some(
              reduce(
                _curry(2, (acc: GlslValue, c: GlslValue) => opCode$("and", [acc, c])),
                first,
                rest,
              ),
            ) as Option<GlslValue>)(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(conds);
/**
 * How a builtin function gets a number where its other arguments are vectors.
 * GLSL has some of these forms: `min(v, 0.0)`, `mix(a, b, 0.5)`.
 */
const takesNumbers = (name: string, operands: string): boolean =>
  ((_v) =>
    _v === "min"
      ? operands === "vn"
      : _v === "max"
        ? operands === "vn"
        : _v === "mod"
          ? operands === "vn"
          : _v === "clamp"
            ? operands === "vnn"
            : _v === "mix"
              ? operands === "vvn"
              : _v === "step"
                ? operands === "nv"
                : _v === "smoothstep"
                  ? operands === "nnv"
                  : false)(name);
const fieldsCall$ = (
  name: string,
  fields: string,
  operands: string,
  args: GlslValue[],
): GlslValue => {
  const vec: string = `vec${show(_Str_length(fields))}`;
  const whole: GlslValue[] = takesNumbers(name, operands)
    ? args
    : _Array_mapIndexed(
        _curry(2, (arg: GlslValue, i: number) =>
          _Str_slice(i, i + 1, operands) === "n" ? callCode$(vec, [arg], 0) : arg,
        ),
        args,
      );
  return callCode$(name, whole, 0);
};
/**
 * A function on numbers, called once for each field of its vectors (ADR 0283). The mark
 * `fn xyz vvn` of inference says which arguments are vectors.
 */
export const fieldsCall: _Curry<
  [name: string, fields: string, operands: string, args: GlslValue[]],
  GlslValue
> = _curry(4, fieldsCall$);
const ifLines$ = (cond: string, yes: string[], no: string[]): string[] => {
  const start: string[] = [`if (${cond}) {`, ...Glsl.indented(yes)];
  return eq(no, [] as string[])
    ? [...start, "}"]
    : leaves(yes)
      ? [...start, "}", ...no]
      : isOneIf(no)
        ? [...start, `} else ${_Option_unwrapOr("", _Array_head(no))}`, ..._Array_tail(no)]
        : [...start, "} else {", ...Glsl.indented(no), "}"];
};
/**
 * The lines of an `if`. When the first block leaves the function or the loop, the other
 * one needs no `else`.
 */
export const ifLines: _Curry<[cond: string, yes: string[], no: string[]], string[]> = _curry(
  3,
  ifLines$,
);
const leaves: (lines: string[]) => boolean = (lines: string[]) => {
  const $match = _Array_get(length(lines) - 1, lines);
  switch ($match._tag) {
    case "Some": {
      const { value: last } = $match;
      return last === "break;" || _Str_startsWith("return ", last);
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isOneIf: (lines: string[]) => boolean = (lines: string[]) =>
  ((_v) =>
    _v.length >= 1
      ? (([first, ...rest]) =>
          _Str_startsWith("if (", first) &&
          eq(
            _Array_findIndex((line: string) => line === "}", rest),
            Some(length(rest) - 1) as Option<number>,
          ))(_v)
      : _v.length === 0
        ? false
        : (() => {
            throw new Error("non-exhaustive match");
          })())(lines);
