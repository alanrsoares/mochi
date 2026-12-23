import type { Expr, LamParam, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { OperatorInfo } from "../ast/operators";
import type { FmtNames } from "./arity";

/**
 * What comes between `let` and `=`.
 */
export type LetHead =
  | { _tag: "LhName"; _0: string; _1: Option<TypeExpr> }
  | { _tag: "LhPattern"; _0: LamParam }
  | { _tag: "LhBind"; _0: string; _1: LamParam };
export type TernaryArm = { cond: Expr; thenE: Expr };
export type Surface =
  | { _tag: "SfInfix"; _0: OperatorInfo; _1: Expr; _2: Expr[] }
  | { _tag: "SfPrefix"; _0: string; _1: Expr }
  | { _tag: "SfSection"; _0: OperatorInfo; _1: Expr; _2: boolean }
  | { _tag: "SfCompose"; _0: Expr; _1: Expr[] }
  | { _tag: "SfPipe"; _0: Expr; _1: Expr[] }
  | { _tag: "SfFastPipe"; _0: Expr; _1: Expr; _2: Expr[]; _3: Option<string> }
  | { _tag: "SfLet"; _0: LetHead; _1: Expr; _2: Expr }
  | { _tag: "SfDo"; _0: Expr[] }
  | { _tag: "SfTernary"; _0: TernaryArm; _1: TernaryArm[]; _2: Expr }
  | { _tag: "SfLambda"; _0: LamParam[]; _1: Expr }
  | { _tag: "SfCall"; _0: Expr; _1: Expr[]; _2: Option<string> }
  | { _tag: "SfNode" };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_take,
  _Option_exists,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _Option_unwrapOr,
  _Str_startsWith,
  _curry,
  _keyOf,
  _tuple,
  eq,
  length,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { FAST_PIPE_PREC, NEQ, operatorOf, PIPE_PREC, prefixSymbolOf } from "../ast/operators";
import * as Operators from "../ast/operators";
import { exprSpan, restOfBlock } from "../ast/spans";
import { calleeArity, isPrelude, preludeArity } from "./arity";
import * as Arity from "./arity";
export const LhName = _curry(2, (_0, _1) => ({ _tag: "LhName", _0, _1 })) as (
  _0: string,
  _1: Option<TypeExpr>,
) => LetHead;
export const LhPattern = (_0: LamParam): LetHead => ({ _tag: "LhPattern", _0 });
export const LhBind = _curry(2, (_0, _1) => ({ _tag: "LhBind", _0, _1 })) as (
  _0: string,
  _1: LamParam,
) => LetHead;

export const SfInfix = _curry(3, (_0, _1, _2) => ({ _tag: "SfInfix", _0, _1, _2 })) as (
  _0: OperatorInfo,
  _1: Expr,
  _2: Expr[],
) => Surface;
export const SfPrefix = _curry(2, (_0, _1) => ({ _tag: "SfPrefix", _0, _1 })) as (
  _0: string,
  _1: Expr,
) => Surface;
export const SfSection = _curry(3, (_0, _1, _2) => ({ _tag: "SfSection", _0, _1, _2 })) as (
  _0: OperatorInfo,
  _1: Expr,
  _2: boolean,
) => Surface;
export const SfCompose = _curry(2, (_0, _1) => ({ _tag: "SfCompose", _0, _1 })) as (
  _0: Expr,
  _1: Expr[],
) => Surface;
export const SfPipe = _curry(2, (_0, _1) => ({ _tag: "SfPipe", _0, _1 })) as (
  _0: Expr,
  _1: Expr[],
) => Surface;
export const SfFastPipe = _curry(4, (_0, _1, _2, _3) => ({
  _tag: "SfFastPipe",
  _0,
  _1,
  _2,
  _3,
})) as (_0: Expr, _1: Expr, _2: Expr[], _3: Option<string>) => Surface;
export const SfLet = _curry(3, (_0, _1, _2) => ({ _tag: "SfLet", _0, _1, _2 })) as (
  _0: LetHead,
  _1: Expr,
  _2: Expr,
) => Surface;
export const SfDo = (_0: Expr[]): Surface => ({ _tag: "SfDo", _0 });
export const SfTernary = _curry(3, (_0, _1, _2) => ({ _tag: "SfTernary", _0, _1, _2 })) as (
  _0: TernaryArm,
  _1: TernaryArm[],
  _2: Expr,
) => Surface;
export const SfLambda = _curry(2, (_0, _1) => ({ _tag: "SfLambda", _0, _1 })) as (
  _0: LamParam[],
  _1: Expr,
) => Surface;
export const SfCall = _curry(3, (_0, _1, _2) => ({ _tag: "SfCall", _0, _1, _2 })) as (
  _0: Expr,
  _1: Expr[],
  _2: Option<string>,
) => Surface;
export const SfNode: Surface = { _tag: "SfNode" };
/**
 * `LPSpanned` carries binder spans for the IDE; the printer wants the shape.
 */
export const unspan: (p: LamParam) => LamParam = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return p;
    }
  }
};
/**
 * May a call to `name` print as its operator? A written operator always may. A
 * written call may when the name is the prelude's and both forms evaluate the
 * same operands.
 */
const isOperatorCall = (names: FmtNames, name: string, origin: Option<string>): boolean =>
  eq(origin, Some("op") as Option<string>) ||
  (origin._tag === "None" && name !== "and" && name !== "or" && isPrelude(names, name));
/**
 * A call as an infix operator and its two operands. `!=` stands for
 * `not(eq(a, b))`, and an explicit `!(a == b)` folds to it too.
 */
const infixOf = (
  names: FmtNames,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
): Option<[OperatorInfo, Expr, Expr]> =>
  ((_v) =>
    _v[0]._tag === "ERef" &&
    _v[0].name === "not" &&
    _v[1].length === 1 &&
    _v[1][0]._tag === "ECall" &&
    _v[1][0].fn._tag === "ERef" &&
    _v[1][0].fn.name === "eq" &&
    _v[1][0].args.length === 2
      ? (([
          ,
          [
            {
              args: [l, r],
              origin: eqOrigin,
            },
          ],
        ]) =>
          isOperatorCall(names, "not", origin) && isOperatorCall(names, "eq", eqOrigin)
            ? (Some(_tuple(NEQ, l, r)) as Option<[OperatorInfo, Expr, Expr]>)
            : (None as Option<[OperatorInfo, Expr, Expr]>))(
          _v as [
            Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
            [
              Extract<[Expr, Expr[]][1][number], { _tag: "ECall" }> & {
                fn: Extract<
                  Extract<[Expr, Expr[]][1][number], { _tag: "ECall" }>["fn"],
                  { _tag: "ERef" }
                >;
              },
            ],
          ],
        )
      : _v[0]._tag === "ERef" && _v[1].length === 2
        ? (([{ name }, [l, r]]) =>
            isOperatorCall(names, name, origin)
              ? _Option_map((op: OperatorInfo) => _tuple(op, l, r), operatorOf(name))
              : (None as Option<[OperatorInfo, Expr, Expr]>))(
            _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
          )
        : (None as Option<[OperatorInfo, Expr, Expr]>))(_tuple(fn, args));
const prefixOf = (
  names: FmtNames,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
): Option<[string, Expr]> =>
  ((_v) =>
    _v[0]._tag === "ERef" && _v[1].length === 1
      ? (([{ name }, [operand]]) =>
          isOperatorCall(names, name, origin)
            ? _Option_map((symbol: string) => _tuple(symbol, operand), prefixSymbolOf(name))
            : (None as Option<[string, Expr]>))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
        )
      : (None as Option<[string, Expr]>))(_tuple(fn, args));
/**
 * `++` groups to the left. The chain is flat, so a long one breaks at each
 * operand.
 */
const concatOperands = (names: FmtNames, e: Expr, acc: Expr[]): [Expr, Expr[]] => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return ((_v) =>
        _v._tag === "Some" &&
        (({ value: [op, l, r] }) => op.symbol === "++")(
          _v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>,
        )
          ? (({ value: [op, l, r] }) => concatOperands(names, l, _Array_prepend(r, acc)))(
              _v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>,
            )
          : _tuple(e, acc))(infixOf(names, fn, args, origin));
    }
    default: {
      return _tuple(e, acc);
    }
  }
};
const isRef = (e: Expr, name: string): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n } = $match;
      return n === name;
    }
    default: {
      return false;
    }
  }
};
/**
 * `($s) => op($s, y)` is `(op y)`, and `($s) => op(x, $s)` is `(x op)`.
 */
const sectionOf = (names: FmtNames, params: LamParam[], body: Expr): Option<Surface> =>
  ((_v) =>
    _v.length === 1 && _v[0]._tag === "LPName" && _v[0].name === "$s"
      ? ((_v) =>
          _v._tag === "ECall"
            ? (({ fn, args, origin }) =>
                ((_v) =>
                  _v._tag === "None"
                    ? (None as Option<Surface>)
                    : _v._tag === "Some"
                      ? (({ value: [op, l, r] }) =>
                          isRef(l, "$s")
                            ? (Some(SfSection(op, r, true)) as Option<Surface>)
                            : (Some(SfSection(op, l, false)) as Option<Surface>))(
                          _v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>,
                        )
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(infixOf(names, fn, args, origin)))(_v)
            : (None as Option<Surface>))(body)
      : (None as Option<Surface>))(params);
/**
 * `($x) => g(f($x))` is `f >> g`, which groups to the left.
 */
const composeStages = (e: Expr, acc: Expr[]): [Expr, Expr[]] =>
  ((_v) =>
    _v._tag === "ELambda" &&
    _v.params.length === 1 &&
    _v.body._tag === "ECall" &&
    _v.body.args.length === 1 &&
    _v.body.args[0]._tag === "ECall" &&
    _v.body.args[0].args.length === 1
      ? (({
          params: [p],
          body: {
            fn: right,
            args: [
              {
                fn: left,
                args: [inner],
              },
            ],
          },
        }) =>
          ((_v) =>
            _v._tag === "LPName" && _v.name === "$x" && isRef(inner, "$x")
              ? composeStages(left, _Array_prepend(right, acc))
              : _tuple(e, acc))(unspan(p)))(
          _v as Extract<Expr, { _tag: "ELambda" }> & {
            body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
              args: [
                Extract<
                  Extract<
                    Extract<Expr, { _tag: "ELambda" }>["body"],
                    { _tag: "ECall" }
                  >["args"][number],
                  { _tag: "ECall" }
                >,
              ];
            };
          },
        )
      : _tuple(e, acc))(e);
const pipeStages = (e: Expr, acc: Expr[]): [Expr, Expr[]] => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "EPipe" && $loopMatch.fast === false) {
        const { left, right } = $loopMatch;
        const $recur0 = left;
        const $recur1 = _Array_prepend(right, acc);
        e = $recur0;
        acc = $recur1;
        continue;
      }
      return _tuple(e, acc);
    }
  }
};
/**
 * Values that evaluate to the same thing once or per call, so a lift out of a
 * lambda changes nothing.
 */
const isInert: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        return true;
      }
      if ($loopMatch._tag === "ENum") {
        return true;
      }
      if ($loopMatch._tag === "EBool") {
        return true;
      }
      if ($loopMatch._tag === "EStr") {
        return true;
      }
      if ($loopMatch._tag === "EUnit") {
        return true;
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        e = target;
        continue;
      }
      return false;
    }
  }
};
const mentions = (name: string, e: Expr): boolean => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name: n } = $loopMatch;
        return n === name;
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        const $recur0 = name;
        const $recur1 = target;
        name = $recur0;
        e = $recur1;
        continue;
      }
      return false;
    }
  }
};
/**
 * `x => f(a, x)` as `f(a)` (ADR 0091): `f` is a prelude function, `x` is its
 * last argument, and the rest is inert and does not mention `x`. A
 * same-file function does not contract: its TS has no partial overloads.
 */
const etaPartial = (names: FmtNames, params: LamParam[], body: Expr): Option<Expr> =>
  ((_v) =>
    _v.length === 1
      ? (([only]) =>
          ((_v) =>
            _v._tag === "LPName" &&
            _v.annot._tag === "None" &&
            (({ name }) => !_Str_startsWith("$", name))(
              _v as Extract<LamParam, { _tag: "LPName" }> & {
                annot: Extract<Extract<LamParam, { _tag: "LPName" }>["annot"], { _tag: "None" }>;
              },
            )
              ? (({ name }) =>
                  ((_v) =>
                    _v._tag === "ECall" && _v.origin._tag === "None"
                      ? (({ fn, args, span: sp }) =>
                          ((n: number) =>
                            ((kept: Expr[]) =>
                              ((endsInParam: boolean) =>
                                ((fixed: boolean) =>
                                  eq(preludeArity(names, fn), Some(n) as Option<number>) &&
                                  endsInParam &&
                                  fixed
                                    ? (Some(
                                        Ast.ECall(fn, kept, None as Option<string>, sp),
                                      ) as Option<Expr>)
                                    : (None as Option<Expr>))(
                                  !any(
                                    (e: Expr) => !isInert(e) || mentions(name, e),
                                    _Array_prepend(fn, kept),
                                  ),
                                ))(
                                _Option_exists(
                                  (last: Expr) => isRef(last, name),
                                  _Array_get(n - 1, args),
                                ),
                              ))(_Array_take(n - 1, args)))(length(args)))(
                          _v as Extract<Expr, { _tag: "ECall" }> & {
                            origin: Extract<
                              Extract<Expr, { _tag: "ECall" }>["origin"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      : (None as Option<Expr>))(_Option_unwrapOr(body, flatCall(names, body))))(
                  _v as Extract<LamParam, { _tag: "LPName" }> & {
                    annot: Extract<
                      Extract<LamParam, { _tag: "LPName" }>["annot"],
                      { _tag: "None" }
                    >;
                  },
                )
              : (None as Option<Expr>))(unspan(only)))(_v)
      : (None as Option<Expr>))(params);
const any: <A>(test: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(test: (a: A) => boolean, xs: A[]) => _Option_isSome(_Array_find(test, xs)),
);
const isUnit: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EUnit": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * The callee of a curried call, and its argument groups. `None` when a group is
 * sugar's own.
 */
const spineGroups = (e: Expr, acc: Expr[][]): Option<[Expr, Expr[][]]> =>
  ((_v) =>
    _v._tag === "ECall" && _v.origin._tag === "Some"
      ? (None as Option<[Expr, Expr[][]]>)
      : _v._tag === "ECall" && _v.origin._tag === "None"
        ? (({ fn, args }) => spineGroups(fn, _Array_prepend(args, acc)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
        : (Some(_tuple(e, acc)) as Option<[Expr, Expr[][]]>))(e);
/**
 * `f(a)(b)` as `f(a, b)` when `f`'s flat arity is known (ADR 0065). An empty
 * group passes `unit`, which a merge would drop, and arguments past the arity
 * apply the result, so those calls stay as written.
 */
const flatCall = (names: FmtNames, e: Expr): Option<Expr> =>
  ((_v) =>
    _v._tag === "None"
      ? (None as Option<Expr>)
      : _v._tag === "Some"
        ? (({ value: [head, written] }) =>
            (([callee, groups]: [Expr, Expr[][]]) => {
              const args: Expr[] = _Array_flatMap((g: Expr[]) => g, groups);
              const dropsUnit: boolean =
                any((g: Expr[]) => length(g) === 0, groups) || any(isUnit, args);
              return length(groups) < 2 || dropsUnit
                ? (None as Option<Expr>)
                : ((_v) =>
                    _v._tag === "Some" && (({ value: arity }) => length(args) <= arity)(_v)
                      ? (({ value: arity }) =>
                          Some(
                            Ast.ECall(callee, args, None as Option<string>, exprSpan(e)),
                          ) as Option<Expr>)(_v)
                      : (None as Option<Expr>))(calleeArity(names, callee));
            })(
              ((_v) =>
                _v._tag === "ELambda"
                  ? (({ params, body }) =>
                      ((_v) =>
                        _v._tag === "Some" && _v.value._tag === "ECall"
                          ? (({ value: { fn, args } }) =>
                              _tuple(fn, _Array_prepend(args, written)))(
                              _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                                value: Extract<
                                  Extract<Option<Expr>, { _tag: "Some" }>["value"],
                                  { _tag: "ECall" }
                                >;
                              },
                            )
                          : _tuple(head, written))(etaPartial(names, params, body)))(_v)
                  : _tuple(head, written))(head),
            ))(_v as Extract<Option<[Expr, Expr[][]]>, { _tag: "Some" }>)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(spineGroups(e, [] as Expr[][]));
/**
 * `let _ = a in let _ = b in c` runs `a`, `b` and `c` in order.
 */
const sequence = (e: Expr, acc: Expr[]): Expr[] => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ELetIn" && $loopMatch.name === "_") {
        const { value, body } = $loopMatch;
        const $recur0 = body;
        acc.push(value);
        e = $recur0;
        continue;
      }
      return _Array_append(e, acc);
    }
  }
};
const ternaryArms = (e: Expr, acc: TernaryArm[]): [TernaryArm[], Expr] => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        const $recur0 = elseE;
        acc.push({ cond: cond, thenE: thenE });
        e = $recur0;
        continue;
      }
      return _tuple(acc, e);
    }
  }
};
/**
 * The parser writes `let (a, b) = v in body` as a call of a lambda.
 */
const patternLet = (fn: Expr, args: Expr[]): Option<Surface> =>
  ((_v) =>
    _v[0]._tag === "ELambda" && _v[0].params.length === 1 && _v[1].length === 1
      ? (([
          {
            params: [p],
            body,
          },
          [value],
        ]) =>
          ((_v) =>
            _v._tag === "LPTuple"
              ? (Some(SfLet(LhPattern(p), value, body)) as Option<Surface>)
              : _v._tag === "LPRecord"
                ? (Some(SfLet(LhPattern(p), value, body)) as Option<Surface>)
                : (None as Option<Surface>))(unspan(p)))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ELambda" }>, [Expr, Expr[]][1]],
        )
      : (None as Option<Surface>))(_tuple(fn, args));
const callSurface = (
  names: FmtNames,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  sp: SpanAt,
): Surface => {
  const $match = patternLet(fn, args);
  switch ($match._tag) {
    case "Some": {
      const { value: form } = $match;
      return form;
    }
    case "None": {
      return ((_v) =>
        _v._tag === "Some"
          ? (({ value: [op, l, r] }) =>
              (([first, rest]: [Expr, Expr[]]) => SfInfix(op, first, rest))(
                op.symbol === "++" ? concatOperands(names, l, [r]) : _tuple(l, [r]),
              ))(_v as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>)
          : _v._tag === "None"
            ? ((_v) =>
                _v._tag === "Some"
                  ? (({ value: [symbol, operand] }) => SfPrefix(symbol, operand))(
                      _v as Extract<Option<[string, Expr]>, { _tag: "Some" }>,
                    )
                  : _v._tag === "None"
                    ? ((_v) =>
                        _v._tag === "Some" && _v.value._tag === "ECall"
                          ? (({ value: { fn: flatFn, args: flatArgs, origin: flatOrigin } }) =>
                              callSurface(names, flatFn, flatArgs, flatOrigin, sp))(
                              _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                                value: Extract<
                                  Extract<Option<Expr>, { _tag: "Some" }>["value"],
                                  { _tag: "ECall" }
                                >;
                              },
                            )
                          : SfCall(fn, args, origin))(
                        flatCall(names, Ast.ECall(fn, args, origin, sp)),
                      )
                    : (() => {
                        throw new Error("non-exhaustive match");
                      })())(prefixOf(names, fn, args, origin))
            : (() => {
                throw new Error("non-exhaustive match");
              })())(infixOf(names, fn, args, origin));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const lambdaSurface = (names: FmtNames, e: Expr, params: LamParam[], body: Expr): Surface => {
  const $match = sectionOf(names, params, body);
  switch ($match._tag) {
    case "Some": {
      const { value: form } = $match;
      return form;
    }
    case "None": {
      return ((_v) =>
        _v[1].length === 0
          ? SfLambda(params, body)
          : (([first, rest]) => SfCompose(first, rest))(_v))(composeStages(e, [] as Expr[]));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const surfaceOf$ = (names: FmtNames, e: Expr): Surface =>
  ((_v) =>
    _v._tag === "ECall"
      ? (({ fn, args, origin, span: sp }) => callSurface(names, fn, args, origin, sp))(_v)
      : _v._tag === "ELambda"
        ? (({ params, body }) =>
            _Option_match(
              etaPartial(names, params, body),
              () => lambdaSurface(names, e, params, body),
              (partial) => surfaceOf$(names, partial),
            ))(_v)
        : _v._tag === "EPipe" && _v.right._tag === "ECall" && _v.fast === true
          ? (({ left, right: { fn, args, origin } }) => SfFastPipe(left, fn, args, origin))(
              _v as Extract<Expr, { _tag: "EPipe" }> & {
                right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
              },
            )
          : _v._tag === "EPipe"
            ? (({ left, right }) =>
                (([first, stages]: [Expr, Expr[]]) => SfPipe(first, stages))(
                  pipeStages(left, [right]),
                ))(_v)
            : _v._tag === "EDo"
              ? (({ exprs }) => SfDo(exprs))(_v)
              : _v._tag === "ELetIn" &&
                  _v.name === "_" &&
                  (({ body }) => _Option_isNone(restOfBlock(body)))(_v)
                ? (({ body }) => SfDo(sequence(e, [] as Expr[])))(_v)
                : _v._tag === "ELetIn"
                  ? (({ name, annot, value, body }) => SfLet(LhName(name, annot), value, body))(_v)
                  : _v._tag === "ELetBind"
                    ? (({ param, monad, value, body }) => SfLet(LhBind(monad, param), value, body))(
                        _v,
                      )
                    : _v._tag === "ETernary"
                      ? (({ cond, thenE, elseE }) =>
                          (([rest, otherwise]: [TernaryArm[], Expr]) =>
                            SfTernary({ cond: cond, thenE: thenE }, rest, otherwise))(
                            ternaryArms(elseE, [] as TernaryArm[]),
                          ))(_v)
                      : (SfNode as Surface))(e);
export const surfaceOf: _Curry<[names: FmtNames, e: Expr], Surface> = _curry(2, surfaceOf$);
const bodySurfaceOf$ = (names: FmtNames, e: Expr): Surface => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return lambdaSurface(names, e, params, body);
    }
    default: {
      return surfaceOf$(names, e);
    }
  }
};
/**
 * The form of a lambda's body. A lambda there does not contract:
 * `a => b => f(a, b)` takes two arguments, and `a => f(a)` takes one.
 */
export const bodySurfaceOf: _Curry<[names: FmtNames, e: Expr], Surface> = _curry(2, bodySurfaceOf$);
/**
 * How tightly an infix form binds.
 */
export const precOf: (form: Surface) => Option<number> = (form: Surface) => {
  const $match = form;
  switch ($match._tag) {
    case "SfInfix": {
      const { _0: op } = $match;
      return Some(op.prec) as Option<number>;
    }
    case "SfPipe": {
      return Some(PIPE_PREC) as Option<number>;
    }
    case "SfFastPipe": {
      return Some(FAST_PIPE_PREC) as Option<number>;
    }
    default: {
      return None as Option<number>;
    }
  }
};
/**
 * Does the form reach as far right as it can, and take what follows it?
 */
export const isOpenEnded: (form: Surface) => boolean = (form: Surface) => {
  const $match = form;
  switch ($match._tag) {
    case "SfTernary": {
      return true;
    }
    case "SfLet": {
      return true;
    }
    case "SfLambda": {
      return true;
    }
    case "SfCompose": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * Does the form need parentheses after a prefix operator?
 */
export const isCompound: (form: Surface) => boolean = (form: Surface) =>
  isOpenEnded(form) || _Option_isSome(precOf(form));
/**
 * Does the form need parentheses before a call's `(` or a field's `.`?
 */
export const isLoose: (form: Surface) => boolean = (form: Surface) => {
  const $match = form;
  switch ($match._tag) {
    case "SfPrefix": {
      return true;
    }
    default: {
      return isCompound(form);
    }
  }
};
