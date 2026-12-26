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
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_some,
  _Array_take,
  _Map_get,
  _Map_set,
  _Map_size,
  _Option_exists,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Str_join,
  _Str_startsWith,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _tuple,
  eq,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { FAST_PIPE_PREC, NEQ, operatorOf, PIPE_PREC, prefixSymbolOf } from "../ast/operators";
import { patternLet } from "../ast/names";
import * as Operators from "../ast/operators";
import { exprSpan, restOfBlock } from "../ast/spans";
import { showTypeExpr } from "../ast/show-type-expr";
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
 * The parser takes a pattern in a tuple apart in the body (ADR 0309). This puts each
 * one back in its place, as text, and gives the body as it was written.
 */
const rejoin = (params: LamParam[], body: Expr): [LamParam[], Expr] => {
  const [inner, rest] = innerPatterns(body, new Map<string, LamParam>());
  return _Map_size(inner) === 0
    ? _tuple(params, body)
    : _tuple(
        map((p: LamParam) => inPlace(inner, p), params),
        rest,
      );
};
const innerPatterns = (body: Expr, found: Map<string, LamParam>): [Map<string, LamParam>, Expr] => {
  const $match = patternLet(body);
  if ($match._tag === "Some" && $match.value[1]._tag === "ERef") {
    const {
      value: [p, { name }, rest],
    } = $match as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }> & {
      value: [
        Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>["value"][0],
        Extract<
          Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>["value"][1],
          { _tag: "ERef" }
        >,
        Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>["value"][2],
      ];
    };
    if (_Str_startsWith("$", name)) {
      return innerPatterns(rest, _Map_set(name, p, found));
    }
  }
  return _tuple(found, body);
};
const inPlace = (inner: Map<string, LamParam>, p: LamParam): LamParam => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: shape, nameSpans: spans } = $match;
      return Ast.LPSpanned(inPlace(inner, shape), spans);
    }
    case "LPTuple": {
      const { names, annot } = $match;
      return Ast.LPTuple(
        map((n: string) => nameText(inner, n), names),
        annot,
      );
    }
    default: {
      return p;
    }
  }
};
const nameText = (inner: Map<string, LamParam>, name: string): string => {
  const $match = _Map_get(name, inner);
  switch ($match._tag) {
    case "Some": {
      const { value: p } = $match;
      return patternText(inPlace(inner, p));
    }
    case "None": {
      return name;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const patternText: (p: LamParam) => string = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: shape } = $loopMatch;
        p = shape;
        continue;
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names, annot } = $loopMatch;
        return `(${_Str_join(", ", names)})${typeText(annot)}`;
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields: names, annot } = $loopMatch;
        return `{ ${_Str_join(", ", names)} }${typeText(annot)}`;
      }
      if ($loopMatch._tag === "LPName") {
        const { name, annot } = $loopMatch;
        return `${name}${typeText(annot)}`;
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return name;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const typeText: (annot: Option<TypeExpr>) => string = (annot: Option<TypeExpr>) => {
  const $match = annot;
  switch ($match._tag) {
    case "Some": {
      const { value: te } = $match;
      return `: ${showTypeExpr(te)}`;
    }
    case "None": {
      return "";
    }
    default: {
      throw new Error("non-exhaustive match");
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
): Option<[OperatorInfo, Expr, Expr]> => {
  const $match = _tuple(fn, args);
  if (
    $match[0]._tag === "ERef" &&
    $match[0].name === "not" &&
    $match[1].length === 1 &&
    $match[1][0]._tag === "ECall" &&
    $match[1][0].fn._tag === "ERef" &&
    $match[1][0].fn.name === "eq" &&
    $match[1][0].args.length === 2
  ) {
    const [
      ,
      [
        {
          args: [l, r],
          origin: eqOrigin,
        },
      ],
    ] = $match as [
      Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
      [
        Extract<[Expr, Expr[]][1][number], { _tag: "ECall" }> & {
          fn: Extract<
            Extract<[Expr, Expr[]][1][number], { _tag: "ECall" }>["fn"],
            { _tag: "ERef" }
          >;
        },
      ],
    ];
    return isOperatorCall(names, "not", origin) && isOperatorCall(names, "eq", eqOrigin)
      ? (Some(_tuple(NEQ, l, r)) as Option<[OperatorInfo, Expr, Expr]>)
      : (None as Option<[OperatorInfo, Expr, Expr]>);
  }
  if ($match[0]._tag === "ERef" && $match[1].length === 2) {
    const [{ name }, [l, r]] = $match as [
      Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
      [Expr, Expr[]][1],
    ];
    return isOperatorCall(names, name, origin)
      ? _Option_map((op: OperatorInfo) => _tuple(op, l, r), operatorOf(name))
      : (None as Option<[OperatorInfo, Expr, Expr]>);
  }
  return None as Option<[OperatorInfo, Expr, Expr]>;
};
const prefixOf = (
  names: FmtNames,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
): Option<[string, Expr]> => {
  const $match = _tuple(fn, args);
  if ($match[0]._tag === "ERef" && $match[1].length === 1) {
    const [{ name }, [operand]] = $match as [
      Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
      [Expr, Expr[]][1],
    ];
    return isOperatorCall(names, name, origin)
      ? _Option_map((symbol: string) => _tuple(symbol, operand), prefixSymbolOf(name))
      : (None as Option<[string, Expr]>);
  }
  return None as Option<[string, Expr]>;
};
/**
 * `++` groups to the left. The chain is flat, so a long one breaks at each
 * operand.
 */
const concatOperands = (names: FmtNames, e: Expr, acc: Expr[]): [Expr, Expr[]] => {
  const $match = e;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      const $match$ = infixOf(names, fn, args, origin);
      if ($match$._tag === "Some") {
        const {
          value: [op, l, r],
        } = $match$ as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>;
        if (op.symbol === "++") {
          return concatOperands(names, l, _Array_prepend(r, acc));
        }
      }
      return _tuple(e, acc);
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
const sectionOf = (names: FmtNames, params: LamParam[], body: Expr): Option<Surface> => {
  const $match = params;
  if ($match.length === 1 && $match[0]._tag === "LPName" && $match[0].name === "$s") {
    const $match$ = body;
    switch ($match$._tag) {
      case "ECall": {
        const { fn, args, origin } = $match$;
        const $match$$ = infixOf(names, fn, args, origin);
        if ($match$$._tag === "None") {
          return None as Option<Surface>;
        }
        if ($match$$._tag === "Some") {
          const {
            value: [op, l, r],
          } = $match$$ as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>;
          return isRef(l, "$s")
            ? (Some(SfSection(op, r, true)) as Option<Surface>)
            : (Some(SfSection(op, l, false)) as Option<Surface>);
        }
        throw new Error("non-exhaustive match");
      }
      default: {
        return None as Option<Surface>;
      }
    }
  }
  return None as Option<Surface>;
};
/**
 * `($x) => g(f($x))` is `f >> g`, which groups to the left.
 */
const composeStages = (e: Expr, acc: Expr[]): [Expr, Expr[]] => {
  const $match = e;
  if (
    $match._tag === "ELambda" &&
    $match.params.length === 1 &&
    $match.body._tag === "ECall" &&
    $match.body.args.length === 1 &&
    $match.body.args[0]._tag === "ECall" &&
    $match.body.args[0].args.length === 1
  ) {
    const {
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
    } = $match as Extract<Expr, { _tag: "ELambda" }> & {
      body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
        args: [
          Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["args"][number],
            { _tag: "ECall" }
          >,
        ];
      };
    };
    const $match$ = unspan(p);
    if ($match$._tag === "LPName" && $match$.name === "$x") {
      if (isRef(inner, "$x")) {
        return composeStages(left, _Array_prepend(right, acc));
      }
    }
    return _tuple(e, acc);
  }
  return _tuple(e, acc);
};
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
const etaPartial = (names: FmtNames, params: LamParam[], body: Expr): Option<Expr> => {
  const $match = params;
  if ($match.length === 1) {
    const [only] = $match;
    const $match$ = unspan(only);
    if ($match$._tag === "LPName" && $match$.annot._tag === "None") {
      const { name } = $match$ as Extract<LamParam, { _tag: "LPName" }> & {
        annot: Extract<Extract<LamParam, { _tag: "LPName" }>["annot"], { _tag: "None" }>;
      };
      if (!_Str_startsWith("$", name)) {
        const $match$$ = _Option_unwrapOr(body, flatCall(names, body));
        if ($match$$._tag === "ECall" && $match$$.origin._tag === "None") {
          const {
            fn,
            args,
            span: sp,
          } = $match$$ as Extract<Expr, { _tag: "ECall" }> & {
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
          };
          const n: number = length(args);
          const kept: Expr[] = _Array_take(n - 1, args);
          const endsInParam: boolean = _Option_exists(
            (last: Expr) => isRef(last, name),
            _Array_get(n - 1, args),
          );
          const fixed: boolean = !_Array_some(
            (e: Expr) => !isInert(e) || mentions(name, e),
            _Array_prepend(fn, kept),
          );
          return eq(preludeArity(names, fn), Some(n) as Option<number>) && endsInParam && fixed
            ? (Some(Ast.ECall(fn, kept, None as Option<string>, sp)) as Option<Expr>)
            : (None as Option<Expr>);
        }
        return None as Option<Expr>;
      }
    }
    return None as Option<Expr>;
  }
  return None as Option<Expr>;
};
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
const spineGroups = (e: Expr, acc: Expr[][]): Option<[Expr, Expr[][]]> => {
  const $match = e;
  if ($match._tag === "ECall" && $match.origin._tag === "Some") {
    return None as Option<[Expr, Expr[][]]>;
  }
  if ($match._tag === "ECall" && $match.origin._tag === "None") {
    const { fn, args } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return spineGroups(fn, _Array_prepend(args, acc));
  }
  return Some(_tuple(e, acc)) as Option<[Expr, Expr[][]]>;
};
/**
 * `f(a)(b)` as `f(a, b)` when `f`'s flat arity is known (ADR 0065). An empty
 * group passes `unit`, which a merge would drop, and arguments past the arity
 * apply the result, so those calls stay as written.
 */
const flatCall = (names: FmtNames, e: Expr): Option<Expr> => {
  const $match = spineGroups(e, [] as Expr[][]);
  if ($match._tag === "None") {
    return None as Option<Expr>;
  }
  if ($match._tag === "Some") {
    const {
      value: [head, written],
    } = $match as Extract<Option<[Expr, Expr[][]]>, { _tag: "Some" }>;
    const [callee, groups] = ((_v) =>
      _v._tag === "ELambda"
        ? (({ params, body }) =>
            ((_v) =>
              _v._tag === "Some" && _v.value._tag === "ECall"
                ? (({ value: { fn, args } }) => _tuple(fn, _Array_prepend(args, written)))(
                    _v as Extract<Option<Expr>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<Expr>, { _tag: "Some" }>["value"],
                        { _tag: "ECall" }
                      >;
                    },
                  )
                : _tuple(head, written))(etaPartial(names, params, body)))(_v)
        : _tuple(head, written))(head);
    return ((args: Expr[]) =>
      ((dropsUnit: boolean) => {
        if (length(groups) < 2 || dropsUnit) {
          return None as Option<Expr>;
        } else {
          const $match$ = calleeArity(names, callee);
          if ($match$._tag === "Some") {
            const { value: arity } = $match$;
            if (length(args) <= arity) {
              return Some(
                Ast.ECall(callee, args, None as Option<string>, exprSpan(e)),
              ) as Option<Expr>;
            }
          }
          return None as Option<Expr>;
        }
      })(_Array_some((g: Expr[]) => length(g) === 0, groups) || _Array_some(isUnit, args)))(
      _Array_flatMap((g: Expr[]) => g, groups),
    );
  }
  throw new Error("non-exhaustive match");
};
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
const callSurface = (
  names: FmtNames,
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  sp: SpanAt,
): Surface => {
  const $match = patternLet(Ast.ECall(fn, args, origin, sp));
  if ($match._tag === "Some") {
    const {
      value: [param, value, body],
    } = $match as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>;
    const [params, rest] = rejoin([param], body);
    return SfLet(LhPattern(_Option_unwrapOr(param, _Array_head(params))), value, rest);
  }
  if ($match._tag === "None") {
    const $match$ = infixOf(names, fn, args, origin);
    if ($match$._tag === "Some") {
      const {
        value: [op, l, r],
      } = $match$ as Extract<Option<[OperatorInfo, Expr, Expr]>, { _tag: "Some" }>;
      const [first, rest] = op.symbol === "++" ? concatOperands(names, l, [r]) : _tuple(l, [r]);
      return SfInfix(op, first, rest);
    }
    if ($match$._tag === "None") {
      const $match$$ = prefixOf(names, fn, args, origin);
      if ($match$$._tag === "Some") {
        const {
          value: [symbol, operand],
        } = $match$$ as Extract<Option<[string, Expr]>, { _tag: "Some" }>;
        return SfPrefix(symbol, operand);
      }
      if ($match$$._tag === "None") {
        const $match$$$ = flatCall(names, Ast.ECall(fn, args, origin, sp));
        if ($match$$$._tag === "Some" && $match$$$.value._tag === "ECall") {
          const {
            value: { fn: flatFn, args: flatArgs, origin: flatOrigin },
          } = $match$$$ as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>;
          };
          return callSurface(names, flatFn, flatArgs, flatOrigin, sp);
        }
        return SfCall(fn, args, origin);
      }
      throw new Error("non-exhaustive match");
    }
    throw new Error("non-exhaustive match");
  }
  throw new Error("non-exhaustive match");
};
const lambdaSurface = (names: FmtNames, e: Expr, params: LamParam[], body: Expr): Surface => {
  const $match = sectionOf(names, params, body);
  switch ($match._tag) {
    case "Some": {
      const { value: form } = $match;
      return form;
    }
    case "None": {
      const $match$ = composeStages(e, [] as Expr[]);
      if ($match$[1].length === 0) {
        const [shown, rest] = rejoin(params, body);
        return SfLambda(shown, rest);
      }
      {
        const [first, rest] = $match$;
        return SfCompose(first, rest);
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const surfaceOf$ = (names: FmtNames, e: Expr): Surface => {
  const $match = e;
  if ($match._tag === "ECall") {
    const { fn, args, origin, span: sp } = $match;
    return callSurface(names, fn, args, origin, sp);
  }
  if ($match._tag === "ELambda") {
    const { params, body } = $match;
    const $match$ = etaPartial(names, params, body);
    switch ($match$._tag) {
      case "Some": {
        const { value: partial } = $match$;
        return surfaceOf$(names, partial);
      }
      case "None": {
        return lambdaSurface(names, e, params, body);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "EPipe" && $match.right._tag === "ECall" && $match.fast === true) {
    const {
      left,
      right: { fn, args, origin },
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
    };
    return SfFastPipe(left, fn, args, origin);
  }
  if ($match._tag === "EPipe") {
    const { left, right } = $match;
    const [first, stages] = pipeStages(left, [right]);
    return SfPipe(first, stages);
  }
  if ($match._tag === "EDo") {
    const { exprs } = $match;
    return SfDo(exprs);
  }
  if ($match._tag === "ELetIn" && $match.name === "_") {
    const { body } = $match;
    if (_Option_isNone(restOfBlock(body))) {
      return SfDo(sequence(e, [] as Expr[]));
    }
  }
  if ($match._tag === "ELetIn") {
    const { name, annot, value, body } = $match;
    return SfLet(LhName(name, annot), value, body);
  }
  if ($match._tag === "ELetBind") {
    const { param, monad, value, body } = $match;
    const [params, rest] = rejoin([param], body);
    return SfLet(LhBind(monad, _Option_unwrapOr(param, _Array_head(params))), value, rest);
  }
  if ($match._tag === "ETernary") {
    const { cond, thenE, elseE } = $match;
    const [rest, otherwise] = ternaryArms(elseE, [] as TernaryArm[]);
    return SfTernary({ cond: cond, thenE: thenE }, rest, otherwise);
  }
  return SfNode as Surface;
};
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
