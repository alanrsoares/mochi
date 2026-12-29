import type { Expr, LamParam, LoopParam, MatchArm, Pattern, Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/cursor";

export type LoopFrame = { arity: number; names: Set<string> };

import type { Option } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_some,
  _Option_mapOr,
  _Option_match,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _curry,
  _push,
  concat,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { checkErr } from "../ast/ctors";
import { paramPattern, patternLet } from "../ast/names";
import { exprSpan } from "../ast/spans";
import {
  children,
  annotOf,
  hasRecur,
  mapChildren,
  mapStmtExprs,
  paramDefaults,
  stmtExprs,
} from "../ast/walk";

const loopParamErrors: <C, D>(
  params: ({ name: string; nameSpan: { end: number; start: number } & C } & D)[],
) => PErr[] = <C, D>(
  params: ({ name: string; nameSpan: { end: number; start: number } & C } & D)[],
) => {
  let i: number = 0;
  let seen: Set<string> = _Set_fromArray([] as string[]);
  let errors = [] as PErr[];
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < params.length) {
      {
        const $loopMatch = params[i];
        {
          const p = $loopMatch;
          const $recur0: number = i + 1;
          const $recur1: Set<string> = _Set_add(p.name, seen);
          const $recur2 = _Set_has(p.name, seen)
            ? _push(errors, checkErr(`duplicate loop param '${p.name}'`, p.nameSpan))
            : errors;
          i = $recur0;
          seen = $recur1;
          errors = $recur2;
          continue;
        }
      }
    } else {
      return errors;
    }
  }
};
const recurErrs: <A, D>(
  args: A[],
  sp: { end: number; start: number } & D,
  frame: Option<LoopFrame>,
  tail: boolean,
) => PErr[] = _curry(
  4,
  <A, D>(
    args: A[],
    sp: { end: number; start: number } & D,
    frame: Option<LoopFrame>,
    tail: boolean,
  ) => {
    const $match = frame;
    switch ($match._tag) {
      case "None": {
        return [checkErr("'recur' is only legal inside a loop body", sp)];
      }
      case "Some": {
        const { value: current } = $match;
        return [
          ...(!tail
            ? [checkErr("'recur' must be in tail position of its enclosing loop", sp)]
            : ([] as PErr[])),
          ...(length(args) !== current.arity
            ? [
                checkErr(
                  `'recur' takes ${show(current.arity)} argument${current.arity === 1 ? "" : "s"} (one per loop param), got ${show(length(args))}`,
                  sp,
                ),
              ]
            : ([] as PErr[])),
        ];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const shadowErrs: <C>(
  name: string,
  sp: { end: number; start: number } & C,
  frame: Option<LoopFrame>,
) => PErr[] = _curry(
  3,
  <C>(name: string, sp: { end: number; start: number } & C, frame: Option<LoopFrame>) => {
    const $match = frame;
    if ($match._tag === "Some") {
      const { value: current } = $match;
      if (_Set_has(name, current.names)) {
        return [checkErr(`'${name}' shadows a loop param inside the loop body; rename it`, sp)];
      }
    }
    return [] as PErr[];
  },
);
const allErrs = (es: Expr[], frame: Option<LoopFrame>): PErr[] =>
  _Array_flatMap((x: Expr) => exprLoopErrs(x, frame, false), es);
const doErrs = (exprs: Expr[], frame: Option<LoopFrame>, tail: boolean): PErr[] => {
  const $match = exprs;
  if ($match.length === 0) {
    return [] as PErr[];
  }
  if ($match.length === 1) {
    const [last] = $match;
    return exprLoopErrs(last, frame, tail);
  }
  if ($match.length >= 1) {
    const [e, ...rest] = $match;
    return concat(exprLoopErrs(e, frame, false), doErrs(rest, frame, tail));
  }
  throw new Error("non-exhaustive match");
};
const exprLoopErrs = (e: Expr, frame: Option<LoopFrame>, tail: boolean): PErr[] => {
  const $match = e;
  switch ($match._tag) {
    case "ELoop": {
      const { params, body } = $match;
      return [
        ...loopParamErrors(params),
        ...allErrs(
          map((p: LoopParam) => p.init, params),
          frame,
        ),
        ...exprLoopErrs(
          body,
          Some({
            arity: length(params),
            names: _Set_fromArray(map((p: LoopParam) => p.name, params)),
          }) as Option<LoopFrame>,
          true,
        ),
      ];
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return [...recurErrs(args, sp, frame, tail), ...allErrs(args, frame)];
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return [
        ...exprLoopErrs(cond, frame, false),
        ...exprLoopErrs(thenE, frame, tail),
        ...exprLoopErrs(elseE, frame, tail),
      ];
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return [
        ...exprLoopErrs(scrutinee, frame, false),
        ..._Array_flatMap(
          (arm: MatchArm) => [
            ..._Option_match(
              arm.guard,
              () => [] as PErr[],
              (guard) => exprLoopErrs(guard, frame, false),
            ),
            ...exprLoopErrs(arm.body, frame, tail),
          ],
          arms,
        ),
      ];
    }
    case "ELetIn": {
      const { name, nameSpan: nameSp, value, body } = $match;
      return [
        ...shadowErrs(name, nameSp, frame),
        ...exprLoopErrs(value, frame, false),
        ...exprLoopErrs(body, frame, tail),
      ];
    }
    case "ELetBind": {
      const { value, body } = $match;
      return [
        ...exprLoopErrs(value, frame, false),
        ...exprLoopErrs(body, None as Option<LoopFrame>, false),
      ];
    }
    case "ELambda": {
      const { params, body } = $match;
      return [
        ...allErrs(paramDefaults(params), None as Option<LoopFrame>),
        ...exprLoopErrs(body, None as Option<LoopFrame>, false),
      ];
    }
    case "EDo": {
      const { exprs } = $match;
      return doErrs(exprs, frame, tail);
    }
    default: {
      const $match$ = patternLet(e);
      if ($match$._tag === "Some") {
        const {
          value: [, value, body],
        } = $match$ as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>;
        return [...exprLoopErrs(value, frame, false), ...exprLoopErrs(body, frame, tail)];
      }
      if ($match$._tag === "None") {
        return allErrs(children(e), frame);
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Every misplaced `recur` and invalid `loop` in a program.
 */
export const loopErrs: (stmts: Stmt[]) => PErr[] = (stmts: Stmt[]) =>
  allErrs(stmtExprs(stmts), None as Option<LoopFrame>);
const unwrapLet: (e: Expr) => Expr = (e: Expr) => {
  const inner: Expr = mapChildren(e, unwrapLet);
  const $match = patternLet(inner);
  if ($match._tag === "Some") {
    const {
      value: [p, value, body],
    } = $match as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>;
    if (hasRecur(body)) {
      const sp: SpanAt = exprSpan(inner);
      const at: SpanAt = exprSpan(value);
      return _Option_mapOr(
        inner,
        (pattern: Pattern) => {
          const matched: (a: Expr) => Expr = (from: Expr) =>
            Ast.EMatch(from, [{ pattern: pattern, guard: None as Option<Expr>, body: body }], sp);
          const $match$ = annotOf(p);
          switch ($match$._tag) {
            case "None": {
              return matched(value);
            }
            default: {
              const annot = $match$;
              const name: string = `$let${show(sp.start)}`;
              const nameSpan: SpanAt = { start: at.start, end: at.start };
              return Ast.ELetIn(name, nameSpan, annot, value, matched(Ast.ERef(name, at)), sp);
            }
          }
        },
        paramPattern(p, at),
      );
    }
  }
  return inner;
};
const hasLoopLet: (e: Expr) => boolean = (e: Expr) => {
  const $match = patternLet(e);
  if ($match._tag === "Some") {
    const {
      value: [, , body],
    } = $match as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>;
    if (hasRecur(body)) {
      return true;
    }
  }
  return _Array_some(hasLoopLet, children(e));
};
/**
 * Each destructuring `let` before a `recur` as a `switch` with one arm. Every pass after
 * this one reads the `recur` as a part of its loop.
 */
export const openLoopLets: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) =>
  _Array_some(hasLoopLet, stmtExprs(stmts)) ? mapStmtExprs(unwrapLet, stmts) : stmts;
