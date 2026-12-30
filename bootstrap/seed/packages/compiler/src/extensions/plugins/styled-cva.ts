import type { Expr, Field } from "../../ast/ast";
import type { Row, SpanAt, Ty } from "../../infer/types";
import type { IErr } from "../../infer/infer-err";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_some,
  _Map_has,
  _Option_contains,
  _Option_isSome,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../../ast/ast";
import { exprSpan } from "../../ast/spans";
import { jsStringLit } from "../../codegen/literals";
import { tArrow, tCon, tLit, tRecord, tUnion, rField, freshRowVar } from "../../infer/types";
import { intrinsicElements } from "./jsx-schema.gen";
const twTag: (fn: Expr) => Option<[string, SpanAt]> = (fn: Expr) => {
  const $match = fn;
  if ($match._tag === "EField" && $match.target._tag === "ERef" && $match.target.name === "tw") {
    const { name, span } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    return Some(_tuple(name, span)) as Option<[string, SpanAt]>;
  }
  return None as Option<[string, SpanAt]>;
};
const isTwFactory: (fn: Expr) => boolean = (fn: Expr) => _Option_isSome(twTag(fn));
const variantsOf: (args: Expr[]) => Field[] = (args: Expr[]) => {
  const $match = _Array_get(1, args);
  if ($match._tag === "Some" && $match.value._tag === "ERecord") {
    const {
      value: { fields: config },
    } = $match as Extract<Option<Expr>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ERecord" }>;
    };
    const $match$ = _Array_find((f: Field) => f.name === "variants", config);
    if ($match$._tag === "Some" && $match$.value.value._tag === "ERecord") {
      const {
        value: {
          value: { fields: variants },
        },
      } = $match$ as Extract<Option<Field>, { _tag: "Some" }> & {
        value: Extract<Option<Field>, { _tag: "Some" }>["value"] & {
          value: Extract<
            Extract<Option<Field>, { _tag: "Some" }>["value"]["value"],
            { _tag: "ERecord" }
          >;
        };
      };
      return variants;
    }
    return [] as Field[];
  }
  return [] as Field[];
};
const keysOf: <A>(variant: { value: Expr } & A) => string[] = <A>(variant: { value: Expr } & A) => {
  const $match = variant.value;
  if ($match._tag === "ERecord" && $match.spread._tag === "None") {
    const { fields: keys } = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
    };
    return map((k: Field) => k.name, keys);
  }
  return [] as string[];
};
const inferArgs: <A, B, C, D>(
  args: A[],
  st: B,
  inferExpr: (a: A, b: B) => Result<[C, B], D>,
) => Result<B, D> = _curry(
  3,
  <A, B, C, D>(args: A[], st: B, inferExpr: (a: A, b: B) => Result<[C, B], D>) => {
    const $match = args;
    if ($match.length === 0) {
      return Ok(st) as Result<B, D>;
    }
    if ($match.length >= 1) {
      const [arg, ...rest] = $match;
      return _Result_flatMap(
        ([, st1]: [C, B]) => inferArgs(rest, st1, inferExpr),
        inferExpr(arg, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const isBoolKey: (key: string) => boolean = (key: string) => key === "true" || key === "false";
const isBoolVariant: <A>(variant: { value: Expr } & A) => boolean = <A>(
  variant: { value: Expr } & A,
) => {
  const $match = variant.value;
  if ($match._tag === "EStr") {
    return true;
  }
  if ($match._tag === "EInterp") {
    return true;
  }
  if (
    $match._tag === "ECall" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "concat" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    return true;
  }
  return _Array_some(isBoolKey, keysOf(variant));
};
const namedKeysOf: <A>(variant: { value: Expr } & A) => string[] = <A>(
  variant: { value: Expr } & A,
) => filter((key: string) => !isBoolKey(key), keysOf(variant));
const variantType: <A>(variant: { value: Expr } & A) => Ty = <A>(variant: { value: Expr } & A) => {
  const named: Ty[] = map((k: string) => tLit(k), namedKeysOf(variant));
  return isBoolVariant(variant) ? tUnion([tCon("bool", [] as Ty[]), ...named]) : tUnion(named);
};
/**
 * The `inferCall` hook: a `tw.tag` call is a component of its variants.
 */
export const inferStyledCvaCall: <A, B, E, F>(
  fn: Expr,
  args: Expr[],
  _origin: A,
  st: { next: number } & E,
  api: {
    inferExpr: (a: Expr, b: { next: number } & E) => Result<[B, { next: number } & E], IErr>;
  } & F,
) => Result<Option<[Ty, { next: number } & E]>, IErr> = _curry(
  5,
  <A, B, E, F>(
    fn: Expr,
    args: Expr[],
    _origin: A,
    st: { next: number } & E,
    api: {
      inferExpr: (a: Expr, b: { next: number } & E) => Result<[B, { next: number } & E], IErr>;
    } & F,
  ) => {
    const $match = twTag(fn);
    if ($match._tag === "None") {
      return Ok(None) as Result<Option<[Ty, { next: number } & E]>, IErr>;
    }
    if ($match._tag === "Some") {
      const {
        value: [tag, span],
      } = $match as Extract<Option<[string, SpanAt]>, { _tag: "Some" }>;
      return !_Map_has(tag, intrinsicElements)
        ? (Err({
            message: `tw.${tag}: unknown HTML element '${tag}'`,
            start: span.start,
            end: span.end,
            help: None,
            suggestions: [] as { end: number; replaceWith: string; start: number; title: string }[],
          }) as Result<Option<[Ty, { next: number } & E]>, IErr>)
        : _Result_map(
            (st1: { next: number } & E) => {
              const [open, st2] = freshRowVar(st1);
              const row: Row = reduce(
                _curry(2, (rest: Row, v: Field) => rField(v.name, variantType(v), rest, true)),
                open,
                variantsOf(args),
              );
              return Some(_tuple(tArrow(tRecord(row), tCon("VNode", [] as Ty[])), st2)) as Option<
                [Ty, { next: number } & E]
              >;
            },
            inferArgs(args, st, api.inferExpr),
          );
    }
    throw new Error("non-exhaustive match");
  },
);
const variantProp: <A>(variant: { value: Expr; name: string } & A) => string[] = <A>(
  variant: { value: Expr; name: string } & A,
) => {
  const named: string[] = map(jsStringLit, namedKeysOf(variant));
  const $match = isBoolVariant(variant) ? ["boolean", ...named] : named;
  if ($match.length === 0) {
    return [] as string[];
  }
  {
    const types = $match;
    return [`${variant.name}?: ${_Str_join(" | ", types)}`];
  }
};
/**
 * The `.d.ts` type of a binding whose value is a `tw.tag` call. The rest stays
 * open: Mochi does not model the DOM attributes of the host.
 */
export const styledCvaDts: <A, B, C>(_name: A, value: Expr, _ty: B, _api: C) => Option<string> =
  _curry(4, <A, B, C>(_name: A, value: Expr, _ty: B, _api: C) => {
    const $match = value;
    switch ($match._tag) {
      case "ECall": {
        const { fn, args } = $match;
        if (isTwFactory(fn)) {
          const props: string[] = concat(_Array_flatMap(variantProp, variantsOf(args)), [
            "children?: unknown",
            "className?: string",
          ]);
          return Some(
            `(props: { ${_Str_join("; ", props)} } & Record<string, unknown>) => any`,
          ) as Option<string>;
        } else {
          return None as Option<string>;
        }
      }
      default: {
        return None as Option<string>;
      }
    }
  });
const width: number = 80;
const argCol: number = 2;
const chainCols: number = 2 + 3;
const quotes: number = 2;
const atLeast1: (n: number) => number = (n: number) => (n < 1 ? 1 : n);
const isSpace = (i: number, s: string): boolean => _Option_contains(" ", _Str_get(i, s));
const spaceBefore = (s: string, from: number): number => {
  let i: number = from;
  while (true) {
    if (i < 0 || isSpace(i, s)) {
      return i;
    } else {
      i = i - 1;
      continue;
    }
  }
};
const spaceAfter: (s: string) => number = (s: string) => {
  let i: number = 1;
  while (true) {
    if (i >= _Str_length(s)) {
      return -1;
    } else {
      if (isSpace(i, s)) {
        return i;
      } else {
        i = i + 1;
        continue;
      }
    }
  }
};
const cutOf = (s: string, budget: number): number => {
  const back: number = spaceBefore(s, budget);
  return back > 0 ? back : spaceAfter(s);
};
const fillSegments = (s: string, head: number, rest: number): string[] => {
  const cut: number = _Str_length(s) > head ? cutOf(s, head) : -1;
  return cut <= 0
    ? [s]
    : [_Str_slice(0, cut, s), ...fillSegments(_Str_slice(cut, _Str_length(s), s), rest, rest)];
};
const strLeaves: (e: Expr) => Option<string[]> = (e: Expr) => {
  const $match = e;
  if ($match._tag === "EStr") {
    const { value: s } = $match;
    return Some([s]) as Option<string[]>;
  }
  if (
    $match._tag === "ECall" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "concat" &&
    $match.args.length === 2
  ) {
    const {
      args: [l, r],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    const $match$ = _tuple(strLeaves(l), strLeaves(r));
    if ($match$[0]._tag === "Some" && $match$[1]._tag === "Some") {
      const [{ value: ls }, { value: rs }] = $match$ as [
        Extract<[Option<string[]>, Option<string[]>][0], { _tag: "Some" }>,
        Extract<[Option<string[]>, Option<string[]>][1], { _tag: "Some" }>,
      ];
      return Some(concat(ls, rs)) as Option<string[]>;
    }
    return None as Option<string[]>;
  }
  return None as Option<string[]>;
};
const chainOf = (segs: string[], span: SpanAt): Expr =>
  reduce(
    _curry(2, (l: Expr, s: string) =>
      Ast.ECall(Ast.ERef("concat", span), [l, Ast.EStr(s, span)], None as Option<string>, span),
    ),
    Ast.EStr(_Option_unwrapOr("", _Array_head(segs)), span),
    _Array_drop(1, segs),
  );
const reflowValue = (v: Expr, col: number, label: number): Expr => {
  const $match = strLeaves(v);
  switch ($match._tag) {
    case "None": {
      return v;
    }
    case "Some": {
      const { value: leaves } = $match;
      const room: number = width - col - quotes;
      const segs: string[] = fillSegments(
        _Str_join("", leaves),
        atLeast1(room - label),
        atLeast1(room - chainCols),
      );
      return eq(segs, leaves) ? v : chainOf(segs, exprSpan(v));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const reflowField = (f: Field, col: number): Field => {
  const $match = f.value;
  switch ($match._tag) {
    case "ERecord": {
      return { ...f, value: reflowConfig(f.value, col) };
    }
    default: {
      const v = $match;
      return { ...f, value: reflowValue(v, col, _Str_length(f.name) + 2) };
    }
  }
};
const reflowConfig = (e: Expr, col: number): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      const { fields, spread, span } = $match;
      return Ast.ERecord(
        map((f: Field) => reflowField(f, col + 2), fields),
        spread,
        span,
      );
    }
    default: {
      return e;
    }
  }
};
const reflowArgs: (args: Expr[]) => Expr[] = (args: Expr[]) => {
  const $match = args;
  if ($match.length === 0) {
    return [] as Expr[];
  }
  if ($match.length >= 1) {
    const [base, ...rest] = $match;
    return [reflowValue(base, argCol, 0), ...map((a: Expr) => reflowConfig(a, argCol), rest)];
  }
  throw new Error("non-exhaustive match");
};
/**
 * The `format` hook: a `tw.tag` call with its class strings filled, or None
 * when they already are, so the formatter reaches a fixed point.
 */
export const reflowClassStrings: (e: Expr) => Option<Expr> = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin, span } = $match;
      if (isTwFactory(fn)) {
        const filled: Expr[] = reflowArgs(args);
        return eq(filled, args)
          ? (None as Option<Expr>)
          : (Some(Ast.ECall(fn, filled, origin, span)) as Option<Expr>);
      } else {
        return None as Option<Expr>;
      }
    }
    default: {
      return None as Option<Expr>;
    }
  }
};
export const styledCvaPlugin = {
  name: "styled-cva",
  parse: None,
  inferCall: Some(inferStyledCvaCall),
  format: Some(reflowClassStrings) as Option<(a: Expr) => Option<Expr>>,
  formatDoc: None,
  dtsBinding: Some(styledCvaDts),
  bindingType: None,
  typeNames: [],
};
