import type { Expr, TypeExpr } from "./ast";
import type { SpanAt } from "../infer/types";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  _Array_prepend,
  _Array_some,
  _curry,
  concat,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "./ast";
import { tempMark } from "./names";
/**
 * A pipe placeholder `_`.
 */
export const isPipeHole: (a: Expr) => boolean = (a: Expr) => {
  const $match = a;
  if (typeof $match === "object" && $match._tag === "ERef" && $match.name === "_") {
    return true;
  }
  return false;
};
/**
 * Whether a piped value may be copied into each placeholder. Any other value
 * is bound once, before the call's arguments.
 */
export const isPipeAtom: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    case "ENum": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * Whether the right side of a pipe has a placeholder.
 */
export const hasPipeHole: (right: Expr) => boolean = (right: Expr) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { args } = $match;
      return _Array_some(isPipeHole, args);
    }
    default: {
      return false;
    }
  }
};
const pipeAsCall$ = (left: Expr, right: Expr, fast: boolean, sp: SpanAt): Expr => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return hasPipeHole(right)
        ? fillPipeHoles(left, fn, args, origin, sp)
        : fast
          ? Ast.ECall(fn, _Array_prepend(left, args), origin, sp)
          : Ast.ECall(right, [left], None as Option<string>, sp);
    }
    default: {
      return Ast.ECall(right, [left], None as Option<string>, sp);
    }
  }
};
/**
 * The call that `left |> right`, or `left -> right` when `fast`, stands for.
 */
export const pipeAsCall: _Curry<[left: Expr, right: Expr, fast: boolean, sp: SpanAt], Expr> =
  _curry(4, pipeAsCall$);
const pipeName: string = concat(tempMark, "pipe");
const fillPipeHoles = (
  left: Expr,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  sp: SpanAt,
): Expr => {
  const atom: boolean = isPipeAtom(left);
  const v: Expr = atom ? left : Ast.ERef(pipeName, sp);
  const call: Expr = Ast.ECall(
    fn,
    map((a: Expr) => (isPipeHole(a) ? v : a), args),
    origin,
    sp,
  );
  return atom ? call : Ast.ELetIn(pipeName, sp, None as Option<TypeExpr>, left, call, sp);
};
