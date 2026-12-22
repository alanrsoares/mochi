import type {
  Expr,
  Field,
  InterpPart,
  LoopParam,
  MapEntry,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { GCtx } from "./gen-ctx";

export type OptionalMatch = { binding: string; present: Expr; absent: Expr };
export type BuiltinMatchPlan = {
  helper: string;
  leftBinding: string;
  left: Expr;
  rightBinding: string;
  right: Expr;
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_get,
  _Map_get,
  _Map_has,
  _Option_exists,
  _Option_isNone,
  _Option_isSome,
  _Option_match,
  _Set_fromArray,
  _Set_has,
  _curry,
  _keyOf,
  _setAdd,
  _tuple,
  eq,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Gen from "./gen-ctx";
import { allOf, patSlot, someOf, splitOrArms } from "./pattern";
import { hook1 } from "./gen-ctx";
/**
 * `new Map<K, V>()` when annotated, `new Map()` otherwise.
 */
const emptyNsCtor = (con: string, ann: Option<string>): string =>
  _Option_match(
    ann,
    () => `new ${con}()`,
    (t) => `new ${t}()`,
  );
/**
 * A 0-field ctor reference (`None`), per this program's ctor-key table.
 */
export const isNullaryCtor: <A, B>(name: A, keys: Map<A, B[]>) => boolean = _curry(
  2,
  <A, B>(name: A, keys: Map<A, B[]>) =>
    _Option_exists((ks: B[]) => length(ks) === 0, _Map_get(name, keys)),
);
export const bindRuntime: (monad: string) => string = (monad: string) =>
  monad === "Option" ? "_Option_flatMap" : monad === "Result" ? "_Result_flatMap" : "_Task_andThen";
export const isPrimLitKey: (k: Expr) => boolean = (k: Expr) => {
  const $match = k;
  switch ($match._tag) {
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
const nsRuntimeId$ = (ctx: GCtx, target: Expr, name: string): Option<string> => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: refName } = $match;
      return _Option_match(
        _Map_get(refName, ctx.ns),
        () => None as Option<string>,
        (members) => _Map_get(name, members),
      );
    }
    default: {
      return None as Option<string>;
    }
  }
};
export const nsRuntimeId: _Curry<[ctx: GCtx, target: Expr, name: string], Option<string>> = _curry(
  3,
  nsRuntimeId$,
);
const emptyNsEmit$ = (target: Expr, name: string, ann: Option<string>): Option<string> => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: refName } = $match;
      return name === "empty"
        ? refName === "Set"
          ? (Some(emptyNsCtor("Set", ann)) as Option<string>)
          : refName === "Map"
            ? (Some(emptyNsCtor("Map", ann)) as Option<string>)
            : refName === "List"
              ? (Some("_list(function* () {})") as Option<string>)
              : (None as Option<string>)
        : (None as Option<string>);
    }
    default: {
      return None as Option<string>;
    }
  }
};
/**
 * `Set.empty` / `Map.empty` / `List.empty` lower to the same runtime as
 * `@{}` / `#{}` (ADR 0080). `ann` is the resolved element typing when the TS
 * backend supplies one — a bare `new Set()` infers `Set<never>` (ADR 0035).
 */
export const emptyNsEmit: _Curry<
  [target: Expr, name: string, ann: Option<string>],
  Option<string>
> = _curry(3, emptyNsEmit$);
/**
 * A string, number or bool literal.
 */
const isPrimLit: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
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
const primOperands$ = (ctx: GCtx, left: Expr, right: Expr): boolean =>
  isPrimLit(left) ||
  isPrimLit(right) ||
  _Option_exists((f: (a: Expr) => boolean) => f(left) && f(right), ctx.primOperand);
/**
 * Operands whose `==` is JavaScript's `===`: a string, number or bool
 * literal on either side, or both nodes typed as one by inference
 * (`primOperand`, ADR 0171). Both, so one stale span cannot turn a
 * structural comparison into `===`. The runtime `eq` returns `x === y`
 * whenever either side is not an object.
 */
export const primOperands: _Curry<[ctx: GCtx, left: Expr, right: Expr], boolean> = _curry(
  3,
  primOperands$,
);
const isFreeNullaryCtor$ = (ctx: GCtx, c: string): boolean =>
  isNullaryCtor(c, ctx.keys) && !_Set_has(c, ctx.localBinders);
/**
 * A nullary ctor that no local binder shadows: `(Off: Flag, x) => x == Off`
 * compares against the parameter, so it keeps the structural `eq`.
 */
export const isFreeNullaryCtor: _Curry<[ctx: GCtx, c: string], boolean> = _curry(
  2,
  isFreeNullaryCtor$,
);
/**
 * Does `eqTest` lower this comparison?
 */
const eqFolds = (ctx: GCtx, left: Expr, right: Expr): boolean =>
  ((_v) =>
    _v[1]._tag === "ERef" &&
    (([, { name: c }]) => isFreeNullaryCtor$(ctx, c))(
      _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
    )
      ? (([, { name: c }]) => true)(
          _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
        )
      : _v[0]._tag === "ERef" &&
          (([{ name: c }]) => isFreeNullaryCtor$(ctx, c))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        ? (([{ name: c }]) => true)(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        : primOperands$(ctx, left, right))(_tuple(left, right));
const isUserCall$ = (ctx: GCtx, fn: Expr): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Set_has(name, ctx.userNames);
    }
    default: {
      return false;
    }
  }
};
/**
 * A call to a name the module binds itself, not the prelude function.
 */
export const isUserCall: _Curry<[ctx: GCtx, fn: Expr], boolean> = _curry(2, isUserCall$);
const numericOps: Set<string> = _Set_fromArray([
  "add",
  "sub",
  "mul",
  "div",
  "lt",
  "lte",
  "gt",
  "gte",
]);
const folds$ = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): boolean =>
  !(!eq(origin, Some("op") as Option<string>) && isUserCall$(ctx, fn)) &&
  ((_v) =>
    _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2
      ? (([, [left, right]]) => eqFolds(ctx, left, right))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
        )
      : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1
        ? true
        : _v[0]._tag === "ERef" && _v[1].length === 2
          ? (([{ name }]) => _Set_has(name, numericOps))(
              _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
            )
          : false)(_tuple(fn, args));
/**
 * Does `nativeInfix` lower this call? Then the call names no prelude helper.
 */
export const folds: _Curry<[ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>], boolean> =
  _curry(4, folds$);
/**
 * Is this call an operator whose JS lowering never names its prelude helper?
 */
export const isShortCircuit: <A>(fn: Expr, args: A[], origin: Option<string>) => boolean = _curry(
  3,
  <A>(fn: Expr, args: A[], origin: Option<string>) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value === "op" &&
      _v[1]._tag === "ERef" &&
      _v[1].name === "and" &&
      _v[2].length === 2
        ? true
        : _v[0]._tag === "Some" &&
            _v[0].value === "op" &&
            _v[1]._tag === "ERef" &&
            _v[1].name === "or" &&
            _v[2].length === 2
          ? true
          : false)(_tuple(origin, fn, args)),
);
const curries$ = (ctx: GCtx, arity: number, sp: SpanAt): boolean =>
  arity >= 2 || (arity <= 1 && _Option_exists((f: (a: SpanAt) => boolean) => f(sp), ctx.fnResult));
/**
 * Does a lambda of this JS arity lower to `_curry(…)`? Arity >= 2 always;
 * arity 0 or 1 when its result is a function, so an over-application through
 * an unknown callee still applies the result (ADR 0200).
 */
export const curries: _Curry<[ctx: GCtx, arity: number, sp: SpanAt], boolean> = _curry(3, curries$);
const isPipeHole: (a: Expr) => boolean = (a: Expr) =>
  ((_v) => (_v._tag === "ERef" && _v.name === "_" ? true : false))(a);
export const hasPipeHole: (right: Expr) => boolean = (right: Expr) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { args: rargs } = $match;
      return someOf(isPipeHole, rargs);
    }
    default: {
      return false;
    }
  }
};
const isPipeAtom: (e: Expr) => boolean = (e: Expr) => {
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
const fillPipeHole$ = (left: Expr, right: Expr, sp: SpanAt): Expr => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn: rfn, args: rargs, origin } = $match;
      const v: Expr = isPipeAtom(left) ? left : Ast.ERef("$pipe", sp);
      const call: Expr = Ast.ECall(
        rfn,
        map((a: Expr) => (isPipeHole(a) ? v : a), rargs),
        origin,
        sp,
      );
      return isPipeAtom(left)
        ? call
        : Ast.ELetIn("$pipe", sp, None as Option<TypeExpr>, left, call, sp);
    }
    default: {
      return right;
    }
  }
};
export const fillPipeHole: _Curry<[left: Expr, right: Expr, sp: SpanAt], Expr> = _curry(
  3,
  fillPipeHole$,
);
const primMembers$ = (ctx: GCtx, elements: SeqElem[]): boolean =>
  allOf((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: ex } = $match;
        return (
          isPrimLitKey(ex) || _Option_exists((f: (a: Expr) => boolean) => f(ex), ctx.primOperand)
        );
      }
      case "SESpread": {
        return false;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elements);
export const primMembers: _Curry<[ctx: GCtx, elements: SeqElem[]], boolean> = _curry(
  2,
  primMembers$,
);
export const isCatchAll: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PWild") {
        return true;
      }
      if ($loopMatch._tag === "PUnit") {
        return true;
      }
      if ($loopMatch._tag === "PBind") {
        return true;
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return allOf((f: PatField) => isCatchAll(f.pat), fields);
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return allOf(isCatchAll, elems);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      return false;
    }
  }
};
export const isPList: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return true;
    }
    default: {
      return false;
    }
  }
};
export const isListMatch: <A>(arms: ({ pattern: Pattern } & A)[]) => boolean = <A>(
  arms: ({ pattern: Pattern } & A)[],
) => someOf((a: { pattern: Pattern } & A) => isPList(a.pattern) && !isCatchAll(a.pattern), arms);
const isShallowArm$ = (ctx: GCtx, p: Pattern): boolean => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return isShallowPat(pat);
    }
    default: {
      return isShallowPat(p) || patSlot(ctx.keys, p) === "";
    }
  }
};
/**
 * Does TypeScript's own narrowing on `_v` type this arm's bindings? A
 * discriminant or literal test on `_v` itself does; a test on a nested field
 * narrows only that field, so a destructuring that reaches past it needs the
 * arm's `patTarget` (ADR 0031).
 */
export const isShallowArm: _Curry<[ctx: GCtx, p: Pattern], boolean> = _curry(2, isShallowArm$);
const isShallowPat: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return allOf(isFlatSub, args);
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf((f: PatField) => isFlatSub(f.pat), fields);
    }
    case "PLit": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PStr": {
      return true;
    }
    default: {
      return isCatchAll(p);
    }
  }
};
/**
 * A match lowers to a ternary chain over `_v` (ADR 0113), except where the
 * TypeScript backend could not type an arm's bindings: a nested pattern on a
 * scrutinee whose type it cannot name keeps the `match()` form.
 */
export const ternaryTypes: <A, B>(
  ctx: GCtx,
  arms: ({ pattern: Pattern } & B)[],
  base: Option<A>,
) => boolean = _curry(
  3,
  <A, B>(ctx: GCtx, arms: ({ pattern: Pattern } & B)[], base: Option<A>) =>
    _Option_isNone(ctx.guardBaseType) ||
    _Option_isSome(base) ||
    allOf((a: { pattern: Pattern } & B) => isShallowArm$(ctx, a.pattern), arms),
);

const isOptionalNone: (pattern: Pattern) => boolean = (pattern: Pattern) =>
  ((_v) =>
    _v._tag === "PCtor" && _v.ctor === "None"
      ? (({ args, ns }) => length(args) === 0 && _Option_isNone(ns))(_v)
      : false)(pattern);
const optionalMatchPair: <A, C, E, F>(
  present: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  absent: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
) => Option<OptionalMatch> = _curry(
  2,
  <A, C, E, F>(
    present: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    absent: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  ) =>
    _Option_isSome(present.guard) || _Option_isSome(absent.guard) || !isOptionalNone(absent.pattern)
      ? None
      : ((_v) =>
          _v._tag === "PCtor" && _v.ctor === "Some"
            ? (({ args, ns }) =>
                length(args) === 1 && _Option_isNone(ns)
                  ? ((_v) =>
                      _v._tag === "Some" && _v.value._tag === "PBind"
                        ? (({ value: { name } }) =>
                            Some({
                              binding: name,
                              present: present.body,
                              absent: absent.body,
                            }) as Option<OptionalMatch>)(
                            _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                              value: Extract<
                                Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                                { _tag: "PBind" }
                              >;
                            },
                          )
                        : _v._tag === "Some" && _v.value._tag === "PWild"
                          ? (Some({
                              binding: "",
                              present: present.body,
                              absent: absent.body,
                            }) as Option<OptionalMatch>)
                          : None)(_Array_get(0, args))
                  : None)(_v)
            : None)(present.pattern),
);
export const optionalMatch: <A, C>(
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<OptionalMatch> = <A, C>(
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) =>
  ((_v) =>
    _v.length === 2
      ? (([a, b]) =>
          _Option_match(
            optionalMatchPair(a, b),
            () => optionalMatchPair(b, a),
            (plan) => Some(plan) as Option<OptionalMatch>,
          ))(_v)
      : None)(arms);
const fusesOptionalMatch$ = (ctx: GCtx, arms: MatchArm[]): boolean =>
  ((_v) =>
    _v[0]._tag === "Some" &&
    _v[0].value.length === 1 &&
    _v[0].value[0] === "value" &&
    _v[1]._tag === "Some" &&
    _v[1].value.length === 0
      ? _Option_isSome(optionalMatch(arms))
      : false)(_tuple(_Map_get("Some", ctx.keys), _Map_get("None", ctx.keys)));
/**
 * Whether an optional-field scrutinee lowers through the fused Some/None path
 * (builtin Option layout, two plain arms), so it never builds an Option.
 */
export const fusesOptionalMatch: _Curry<[ctx: GCtx, arms: MatchArm[]], boolean> = _curry(
  2,
  fusesOptionalMatch$,
);

const builtinPayload = (pattern: Pattern, ctor: string, arity: number): Option<string> =>
  ((_v) =>
    _v._tag === "PCtor" &&
    _v.ns._tag === "None" &&
    (({ ctor: name, args }) => name === ctor)(
      _v as Extract<Pattern, { _tag: "PCtor" }> & {
        ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
      },
    )
      ? (({ ctor: name, args }) =>
          ((_v) =>
            _v[0] === 0 && _v[1].length === 0
              ? (Some("") as Option<string>)
              : _v[0] === 1 && _v[1].length === 1 && _v[1][0]._tag === "PBind"
                ? (([, [{ name }]]) => Some(name) as Option<string>)(
                    _v as [
                      [number, Pattern[]][0],
                      [Extract<[number, Pattern[]][1][number], { _tag: "PBind" }>],
                    ],
                  )
                : _v[0] === 1 && _v[1].length === 1 && _v[1][0]._tag === "PWild"
                  ? (Some("") as Option<string>)
                  : (None as Option<string>))(_tuple(arity, args)))(
          _v as Extract<Pattern, { _tag: "PCtor" }> & {
            ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
          },
        )
      : (None as Option<string>))(pattern);
const builtinPair: <A, C, E, F>(
  ctx: GCtx,
  left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  helper: string,
  leftCtor: string,
  rightCtor: string,
  leftArity: number,
) => Option<BuiltinMatchPlan> = _curry(
  7,
  <A, C, E, F>(
    ctx: GCtx,
    left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
    helper: string,
    leftCtor: string,
    rightCtor: string,
    leftArity: number,
  ) =>
    _Option_isSome(left.guard) ||
    _Option_isSome(right.guard) ||
    _Map_has(leftCtor, ctx.customCtorKeys) ||
    _Map_has(rightCtor, ctx.customCtorKeys) ||
    _Set_has(helper, ctx.userNames)
      ? None
      : ((_v) =>
          _v[0]._tag === "Some" && _v[1]._tag === "Some"
            ? (([{ value: leftBinding }, { value: rightBinding }]) =>
                Some({
                  helper: helper,
                  leftBinding: leftBinding,
                  left: left.body,
                  rightBinding: rightBinding,
                  right: right.body,
                }) as Option<BuiltinMatchPlan>)(
                _v as [
                  Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
                  Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
                ],
              )
            : None)(
          _tuple(
            builtinPayload(left.pattern, leftCtor, leftArity),
            builtinPayload(right.pattern, rightCtor, 1),
          ),
        ),
);
const builtinMatchPair: <A, C, E, F>(
  ctx: GCtx,
  left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
) => Option<BuiltinMatchPlan> = _curry(
  3,
  <A, C, E, F>(
    ctx: GCtx,
    left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  ) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value.length === 1 &&
      _v[0].value[0] === "error" &&
      _v[1]._tag === "Some" &&
      _v[1].value.length === 1 &&
      _v[1].value[0] === "value"
        ? _Option_match(
            builtinPair(ctx, left, right, "_Result_match", "Err", "Ok", 1),
            () => builtinOptionPair(ctx, left, right),
            (plan) => Some(plan) as Option<BuiltinMatchPlan>,
          )
        : builtinOptionPair(ctx, left, right))(
      _tuple(_Map_get("Err", ctx.keys), _Map_get("Ok", ctx.keys)),
    ),
);
const builtinOptionPair: <A, C, E, F>(
  ctx: GCtx,
  left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
) => Option<BuiltinMatchPlan> = _curry(
  3,
  <A, C, E, F>(
    ctx: GCtx,
    left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  ) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value.length === 0 &&
      _v[1]._tag === "Some" &&
      _v[1].value.length === 1 &&
      _v[1].value[0] === "value"
        ? builtinPair(ctx, left, right, "_Option_match", "None", "Some", 0)
        : None)(_tuple(_Map_get("None", ctx.keys), _Map_get("Some", ctx.keys))),
);
export const builtinMatchPlan: <A, C>(
  ctx: GCtx,
  scrutinee: Expr,
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<BuiltinMatchPlan> = _curry(
  3,
  <A, C>(
    ctx: GCtx,
    scrutinee: Expr,
    arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
  ) =>
    ((_v) =>
      _v._tag === "EField" && _v.optional === true && _Option_isSome(optionalMatch(arms))
        ? None
        : ((_v) =>
            _v.length === 2
              ? (([left, right]) =>
                  _Option_match(
                    builtinMatchPair(ctx, left, right),
                    () => builtinMatchPair(ctx, right, left),
                    (plan) => Some(plan) as Option<BuiltinMatchPlan>,
                  ))(_v)
              : None)(arms))(scrutinee),
);
export const isFlatSub: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return false;
    }
    case "PBind": {
      return true;
    }
    case "PWild": {
      return true;
    }
    case "PLit": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PStr": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const usesMatchLibArm = (ctx: GCtx, a: MatchArm): boolean =>
  _Option_match(
    a.guard,
    () => false,
    (g) => usesMatchLib$(ctx, g),
  ) || usesMatchLib$(ctx, a.body);
const usesMatchLib$ = (ctx: GCtx, e: Expr): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return false;
    }
    case "EUnit": {
      return false;
    }
    case "EBool": {
      return false;
    }
    case "EStr": {
      return false;
    }
    case "ERef": {
      return false;
    }
    case "ECall": {
      const { fn, args } = $match;
      return usesMatchLib$(ctx, fn) || someOf((x: Expr) => usesMatchLib$(ctx, x), args);
    }
    case "ELambda": {
      const { body } = $match;
      return usesMatchLib$(ctx, body);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return usesMatchLib$(ctx, value) || usesMatchLib$(ctx, body);
    }
    case "ELetBind": {
      const { value, body } = $match;
      return usesMatchLib$(ctx, value) || usesMatchLib$(ctx, body);
    }
    case "EPipe": {
      const { left, right } = $match;
      return usesMatchLib$(ctx, left) || usesMatchLib$(ctx, right);
    }
    case "EDo": {
      const { exprs } = $match;
      return someOf((x: Expr) => usesMatchLib$(ctx, x), exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return usesMatchLib$(ctx, cond) || usesMatchLib$(ctx, thenE) || usesMatchLib$(ctx, elseE);
    }
    case "EMatch": {
      const { scrutinee, arms: arms0 } = $match;
      const arms: MatchArm[] = splitOrArms(ctx.keys, arms0);
      return (
        (!isListMatch(arms) && !ternaryTypes(ctx, arms, hook1(ctx.guardBaseType, scrutinee))) ||
        usesMatchLib$(ctx, scrutinee) ||
        someOf((a: MatchArm) => usesMatchLibArm(ctx, a), arms)
      );
    }
    case "ELoop": {
      const { params, body } = $match;
      return (
        someOf((p: LoopParam) => usesMatchLib$(ctx, p.init), params) || usesMatchLib$(ctx, body)
      );
    }
    case "ERecur": {
      const { args } = $match;
      return someOf((x: Expr) => usesMatchLib$(ctx, x), args);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return (
        _Option_match(
          spread,
          () => false,
          (s) => usesMatchLib$(ctx, s),
        ) || someOf((f: Field) => usesMatchLib$(ctx, f.value), fields)
      );
    }
    case "EField": {
      const { target } = $match;
      return usesMatchLib$(ctx, target);
    }
    case "ETuple": {
      const { elements } = $match;
      return someOf((x: Expr) => usesMatchLib$(ctx, x), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return someOf(
        (el: SeqElem) =>
          usesMatchLib$(
            ctx,
            ((_v) =>
              _v._tag === "SEExpr"
                ? (({ expr: e }) => e)(_v)
                : _v._tag === "SESpread"
                  ? (({ expr: e }) => e)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(el),
          ),
        elements,
      );
    }
    case "EList": {
      const { elements } = $match;
      return someOf(
        (el: SeqElem) =>
          usesMatchLib$(
            ctx,
            ((_v) =>
              _v._tag === "SEExpr"
                ? (({ expr: e }) => e)(_v)
                : _v._tag === "SESpread"
                  ? (({ expr: e }) => e)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(el),
          ),
        elements,
      );
    }
    case "ESet": {
      const { elements } = $match;
      return someOf(
        (el: SeqElem) =>
          usesMatchLib$(
            ctx,
            ((_v) =>
              _v._tag === "SEExpr"
                ? (({ expr: e }) => e)(_v)
                : _v._tag === "SESpread"
                  ? (({ expr: e }) => e)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(el),
          ),
        elements,
      );
    }
    case "EMap": {
      const { entries } = $match;
      return someOf(
        (en: MapEntry) => usesMatchLib$(ctx, en.key) || usesMatchLib$(ctx, en.value),
        entries,
      );
    }
    case "EInterp": {
      const { parts } = $match;
      return someOf((p: InterpPart) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            return false;
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return usesMatchLib$(ctx, ex);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const usesMatchLib: _Curry<[ctx: GCtx, e: Expr], boolean> = _curry(2, usesMatchLib$);
/**
 * A call that lowers to the raw twin (`genCalleeFor`, ADR 0149) and so never
 * names the public binding. JSX calls (`origin`) go through `tsxCall` and do.
 */
export const isTwinCall: <A>(ctx: GCtx, fn: Expr, argc: number, origin: Option<A>) => boolean =
  _curry(4, <A>(ctx: GCtx, fn: Expr, argc: number, origin: Option<A>) => {
    const $match = fn;
    switch ($match._tag) {
      case "ERef": {
        const { name } = $match;
        return _Option_match(
          origin,
          () =>
            _Option_match(
              _Map_get(name, ctx.rawArity),
              () => false,
              (n) => n === argc,
            ),
          () => false,
        );
      }
      default: {
        return false;
      }
    }
  });
