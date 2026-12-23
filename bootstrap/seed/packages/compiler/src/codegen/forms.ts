import type { Expr, LamParam, MatchArm, PatField, Pattern, SeqElem } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { EqField } from "./gen-opts";
import type { GCtx } from "./gen-ctx";

/**
 * How a call prints. General `eq` is structural and `mod` is true modulo, so
 * neither has an infix form. A written `and(a, b)` evaluates both sides,
 * unlike `&&`, so only the operator does (ADR 0161, 0171).
 */
export type CallForm =
  | { _tag: "CfInfix"; _0: string; _1: Expr; _2: Expr }
  | { _tag: "CfTagTest"; _0: string; _1: Expr; _2: string }
  | { _tag: "CfRecord"; _0: string; _1: Expr; _2: Expr; _3: EqField[]; _4: [string, string] }
  | { _tag: "CfNot"; _0: Expr }
  | {
      _tag: "CfFold";
      _0: LamParam[];
      _1: Expr;
      _2: SpanAt;
      _3: Expr;
      _4: Expr;
      _5: Option<[string, string]>;
    }
  | { _tag: "CfChar"; _0: string; _1: string; _2: Expr; _3: Expr }
  | { _tag: "CfHas"; _0: Expr; _1: Expr }
  | { _tag: "CfAt"; _0: Expr; _1: Expr }
  | { _tag: "CfHelper"; _0: string; _1: string }
  | { _tag: "CfPlain" };
/**
 * How a pipe prints.
 */
export type PipeForm =
  | { _tag: "PfCall"; _0: Expr }
  | { _tag: "PfFlat"; _0: Expr; _1: Expr[] }
  | { _tag: "PfApply" };
/**
 * How a field access prints.
 */
export type FieldForm =
  | { _tag: "FfEmpty"; _0: string }
  | { _tag: "FfRuntime"; _0: string }
  | { _tag: "FfMember" };
/**
 * `switch rec.field { | Some(x) => … | None => … }` over an optional field:
 * the arms test the member itself, so no Option is built. Constructor layout
 * and namespace checks keep local and imported variants on the normal path.
 */
export type FusedMatch = {
  target: Expr;
  field: string;
  binding: string;
  present: Expr;
  absent: Expr;
};
/**
 * `switch r { | Ok(x) => … | Err(e) => … }`, or the Option pair, as one call
 * of the runtime's own dispatch.
 */
export type BuiltinMatchPlan = {
  helper: string;
  leftBinding: string;
  left: Expr;
  rightBinding: string;
  right: Expr;
};
/**
 * How a match prints. An arm list is after the or-pattern split.
 */
export type MatchForm =
  | { _tag: "MfFused"; _0: FusedMatch }
  | { _tag: "MfBuiltin"; _0: BuiltinMatchPlan }
  | { _tag: "MfList"; _0: MatchArm[] }
  | { _tag: "MfTernary"; _0: MatchArm[] }
  | { _tag: "MfChain"; _0: MatchArm[] };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_get,
  _Map_get,
  _Map_has,
  _Option_exists,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Str_length,
  _Str_slice,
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
  _setAdd,
  _tuple,
  add,
  eq,
  filter,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { hasPipeHole, pipeAsCall } from "../ast/pipe";
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import { allOf, patSlot, someOf, splitOrArms } from "./pattern";
import { hook1 } from "./gen-ctx";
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
const bindTwin$ = (ctx: GCtx, monad: string): Option<string> =>
  helperTwin(ctx, bindRuntime(monad), 2);
/**
 * `let? p = v in b` as one call of the bind's raw twin, when it has one.
 */
export const bindTwin: _Curry<[ctx: GCtx, monad: string], Option<string>> = _curry(2, bindTwin$);
/**
 * Marks a use of an aliased helper in the reference set. Not an identifier,
 * so it cannot be mistaken for a source name.
 */
const aliasMark: string = "@op:";
/**
 * A prelude helper that an operator or a literal calls: the text that calls
 * it, and the name it adds to the reference set. When the module binds the
 * same name at any scope, the helper goes by a generated alias (ADR 0161).
 */
const helperUse = (ctx: GCtx, name: string): [string, string] => {
  const $match = _Map_get(name, ctx.opAliases);
  switch ($match._tag) {
    case "Some": {
      const { value: alias } = $match;
      return _tuple(alias, `${aliasMark}${name}`);
    }
    case "None": {
      return _tuple(name, name);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The raw twin of prelude helper `name`, for a call with all its `argc`
 * arguments (ADR 0258). The generated definition of the curried binding says if
 * there is one, and its arity.
 */
export const helperTwin: <A>(ctx: GCtx, name: string, argc: A) => Option<string> = _curry(
  3,
  <A>(ctx: GCtx, name: string, argc: A) => {
    const $match = _Map_get(name, ctx.helperDefs);
    switch ($match._tag) {
      case "None": {
        return None as Option<string>;
      }
      case "Some": {
        const { value: def } = $match;
        const raw: string = `${name}$`;
        return def === `const ${name} = _curry(${show(argc)}, ${raw});` &&
          !_Set_has(raw, ctx.userNames)
          ? (Some(raw) as Option<string>)
          : (None as Option<string>);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * `helperUse` for a call with `argc` arguments.
 */
const helperCall: <A>(ctx: GCtx, name: string, argc: A) => [string, string] = _curry(
  3,
  <A>(ctx: GCtx, name: string, argc: A) => {
    const use: [string, string] = helperUse(ctx, name);
    return _Map_has(name, ctx.opAliases)
      ? use
      : _Option_mapOr(use, (raw: string) => _tuple(raw, raw), helperTwin(ctx, name, argc));
  },
);
/**
 * The helpers of `refs` that go by an alias, by their prelude name.
 */
export const aliasedHelpers: (refs: Set<string>) => string[] = (refs: Set<string>) =>
  map(
    (n: string) => _Str_slice(_Str_length(aliasMark), _Str_length(n), n),
    filter(_Str_startsWith(aliasMark), _Set_toArray(refs)),
  );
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
/**
 * Operands whose `==` is JavaScript's `===`: a string, number or bool
 * literal on either side, or both nodes typed as one by inference
 * (`primOperand`, ADR 0171). Both, so one stale span cannot turn a
 * structural comparison into `===`. The runtime `eq` returns `x === y`
 * whenever either side is not an object.
 */
const primOperands = (ctx: GCtx, left: Expr, right: Expr): boolean =>
  isPrimLit(left) ||
  isPrimLit(right) ||
  _Option_exists((f: (a: Expr) => boolean) => f(left) && f(right), ctx.primOperand);
/**
 * A nullary ctor that no local binder shadows: `(Off: Flag, x) => x == Off`
 * compares against the parameter, so it keeps the structural `eq`.
 */
const isFreeNullaryCtor = (ctx: GCtx, c: string): boolean =>
  isNullaryCtor(c, ctx.keys) && !_Set_has(c, ctx.localBinders);
/**
 * A name or a field path: the output may read it once per field.
 */
const isPath = (ctx: GCtx, e: Expr): boolean =>
  ((_v) =>
    _v._tag === "ERef"
      ? true
      : _v._tag === "EField" && _v.optional === false
        ? (({ target, name }) =>
            ((_v) => (_v._tag === "FfMember" ? isPath(ctx, target) : false))(
              fieldForm$(ctx, target, name),
            ))(_v)
        : false)(e);
/**
 * The fields to compare for `==` on two paths that inference types as the
 * same closed record (ADR 0252).
 */
const recordFields = (ctx: GCtx, left: Expr, right: Expr): Option<EqField[]> =>
  !(isPath(ctx, left) && isPath(ctx, right))
    ? (None as Option<EqField[]>)
    : ((_v) =>
        _v[0]._tag === "Some" &&
        _v[1]._tag === "Some" &&
        (([{ value: fs }, { value: gs }]) => eq(fs, gs))(
          _v as [
            Extract<[Option<EqField[]>, Option<EqField[]>][0], { _tag: "Some" }>,
            Extract<[Option<EqField[]>, Option<EqField[]>][1], { _tag: "Some" }>,
          ],
        )
          ? (([{ value: fs }, { value: gs }]) => Some(fs) as Option<EqField[]>)(
              _v as [
                Extract<[Option<EqField[]>, Option<EqField[]>][0], { _tag: "Some" }>,
                Extract<[Option<EqField[]>, Option<EqField[]>][1], { _tag: "Some" }>,
              ],
            )
          : (None as Option<EqField[]>))(
        _tuple(hook1(ctx.recordOperand, left), hook1(ctx.recordOperand, right)),
      );
export const CfInfix = _curry(3, (_0, _1, _2) => ({ _tag: "CfInfix", _0, _1, _2 })) as (
  _0: string,
  _1: Expr,
  _2: Expr,
) => CallForm;
export const CfTagTest = _curry(3, (_0, _1, _2) => ({ _tag: "CfTagTest", _0, _1, _2 })) as (
  _0: string,
  _1: Expr,
  _2: string,
) => CallForm;
export const CfRecord = _curry(5, (_0, _1, _2, _3, _4) => ({
  _tag: "CfRecord",
  _0,
  _1,
  _2,
  _3,
  _4,
})) as (_0: string, _1: Expr, _2: Expr, _3: EqField[], _4: [string, string]) => CallForm;
export const CfNot = (_0: Expr): CallForm => ({ _tag: "CfNot", _0 });
export const CfFold = _curry(6, (_0, _1, _2, _3, _4, _5) => ({
  _tag: "CfFold",
  _0,
  _1,
  _2,
  _3,
  _4,
  _5,
})) as (
  _0: LamParam[],
  _1: Expr,
  _2: SpanAt,
  _3: Expr,
  _4: Expr,
  _5: Option<[string, string]>,
) => CallForm;
export const CfChar = _curry(4, (_0, _1, _2, _3) => ({ _tag: "CfChar", _0, _1, _2, _3 })) as (
  _0: string,
  _1: string,
  _2: Expr,
  _3: Expr,
) => CallForm;
export const CfHas = _curry(2, (_0, _1) => ({ _tag: "CfHas", _0, _1 })) as (
  _0: Expr,
  _1: Expr,
) => CallForm;
export const CfAt = _curry(2, (_0, _1) => ({ _tag: "CfAt", _0, _1 })) as (
  _0: Expr,
  _1: Expr,
) => CallForm;
export const CfHelper = _curry(2, (_0, _1) => ({ _tag: "CfHelper", _0, _1 })) as (
  _0: string,
  _1: string,
) => CallForm;
export const CfPlain: CallForm = { _tag: "CfPlain" };
const infixOps: Map<string, string> = new Map([
  ["add", "+"],
  ["sub", "-"],
  ["mul", "*"],
  ["div", "/"],
  ["lt", "<"],
  ["lte", "<="],
  ["gt", ">"],
  ["gte", ">="],
]);
/**
 * Structural `eq` as a JavaScript comparison, where the two agree exactly
 * (ADR 0115). `op` is `===` or `!==`.
 */
const eqForm = (ctx: GCtx, left: Expr, right: Expr, op: string): Option<CallForm> =>
  ((_v) =>
    _v[1]._tag === "ERef" &&
    (([, { name: c }]) => isFreeNullaryCtor(ctx, c))(
      _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
    )
      ? (([, { name: c }]) => Some(CfTagTest(op, left, c)) as Option<CallForm>)(
          _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
        )
      : _v[0]._tag === "ERef" &&
          (([{ name: c }]) => isFreeNullaryCtor(ctx, c))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        ? (([{ name: c }]) => Some(CfTagTest(op, right, c)) as Option<CallForm>)(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        : primOperands(ctx, left, right)
          ? (Some(CfInfix(op, left, right)) as Option<CallForm>)
          : _Option_map(
              (fs: EqField[]) => CfRecord(op, left, right, fs, helperCall(ctx, "eq", 2)),
              recordFields(ctx, left, right),
            ))(_tuple(left, right));
/**
 * Does a call to `fn` reach the prelude function? Not when the module binds
 * the name, except for an operator (`origin` is `Some("op")`, ADR 0161).
 */
const isPreludeCall = (ctx: GCtx, fn: Expr, origin: Option<string>): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return eq(origin, Some("op") as Option<string>) || !_Set_has(name, ctx.userNames);
    }
    default: {
      return true;
    }
  }
};
const callForm$ = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): CallForm => {
  const helper: CallForm = ((_v) =>
    _v[0]._tag === "Some" && _v[0].value === "op" && _v[1]._tag === "ERef"
      ? (([, { name }]) =>
          (([callee, ref]: [string, string]) => CfHelper(callee, ref))(
            helperCall(ctx, name, length(args)),
          ))(
          _v as [
            Extract<[Option<string>, Expr][0], { _tag: "Some" }>,
            Extract<[Option<string>, Expr][1], { _tag: "ERef" }>,
          ],
        )
      : (CfPlain as CallForm))(_tuple(origin, fn));
  return !isPreludeCall(ctx, fn, origin)
    ? (CfPlain as CallForm)
    : ((_v) =>
        _v[0]._tag === "ERef" &&
        _v[0].name === "@fold" &&
        _v[1].length === 3 &&
        _v[1][0]._tag === "ELambda"
          ? (([, [{ params: ps, body, span: sp }, init, xs]]) =>
              CfFold(
                ps,
                body,
                sp,
                init,
                xs,
                ((_v) =>
                  _v._tag === "EArr"
                    ? (None as Option<[string, string]>)
                    : _v._tag === "ERecord"
                      ? (None as Option<[string, string]>)
                      : _v._tag === "ETuple"
                        ? (None as Option<[string, string]>)
                        : (Some(helperUse(ctx, "_built")) as Option<[string, string]>))(init),
              ))(
              _v as [
                Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                [
                  Extract<[Expr, Expr[]][1][number], { _tag: "ELambda" }>,
                  [Expr, Expr[]][1][number],
                  [Expr, Expr[]][1][number],
                ],
              ],
            )
          : _v[0]._tag === "ERef" && _v[0].name === "@append"
            ? (([callee, ref]: [string, string]) => CfHelper(callee, ref))(helperUse(ctx, "_push"))
            : _v[0]._tag === "ERef" && _v[0].name === "@extend"
              ? (([callee, ref]: [string, string]) => CfHelper(callee, ref))(
                  helperUse(ctx, "_pushAll"),
                )
              : _v[0]._tag === "ERef" && _v[0].name === "@codeAt" && _v[1].length === 2
                ? (([, [i, s]]) => CfChar("charCodeAt", "-1", i, s))(
                    _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                  )
                : _v[0]._tag === "ERef" && _v[0].name === "@charAt" && _v[1].length === 2
                  ? (([, [i, s]]) => CfChar("charAt", '""', i, s))(
                      _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                    )
                  : _v[0]._tag === "ERef" && _v[0].name === "@has" && _v[1].length === 2
                    ? (([, [i, xs]]) => CfHas(i, xs))(
                        _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                      )
                    : _v[0]._tag === "ERef" && _v[0].name === "@at" && _v[1].length === 2
                      ? (([, [i, xs]]) => CfAt(i, xs))(
                          _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                        )
                      : _v[0]._tag === "ERef" && _v[0].name === "@scan" && _v[1].length === 2
                        ? (([, [i, xs]]) => CfAt(i, xs))(
                            _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                          )
                        : _v[0]._tag === "ERef" &&
                            _v[0].name === "and" &&
                            _v[1].length === 2 &&
                            (([, [left, right]]) => eq(origin, Some("op") as Option<string>))(
                              _v as [
                                Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                [Expr, Expr[]][1],
                              ],
                            )
                          ? (([, [left, right]]) => CfInfix("&&", left, right))(
                              _v as [
                                Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                [Expr, Expr[]][1],
                              ],
                            )
                          : _v[0]._tag === "ERef" &&
                              _v[0].name === "or" &&
                              _v[1].length === 2 &&
                              (([, [left, right]]) => eq(origin, Some("op") as Option<string>))(
                                _v as [
                                  Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                  [Expr, Expr[]][1],
                                ],
                              )
                            ? (([, [left, right]]) => CfInfix("||", left, right))(
                                _v as [
                                  Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                  [Expr, Expr[]][1],
                                ],
                              )
                            : _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2
                              ? (([, [left, right]]) =>
                                  _Option_unwrapOr(helper, eqForm(ctx, left, right, "===")))(
                                  _v as [
                                    Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                    [Expr, Expr[]][1],
                                  ],
                                )
                              : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1
                                ? (([, [operand]]) =>
                                    ((_v) =>
                                      _v._tag === "ECall" &&
                                      _v.fn._tag === "ERef" &&
                                      _v.fn.name === "eq" &&
                                      _v.args.length === 2 &&
                                      (({
                                        fn: { span: esp },
                                        args: [left, right],
                                        origin: eqOrigin,
                                      }) => isPreludeCall(ctx, Ast.ERef("eq", esp), eqOrigin))(
                                        _v as Extract<Expr, { _tag: "ECall" }> & {
                                          fn: Extract<
                                            Extract<Expr, { _tag: "ECall" }>["fn"],
                                            { _tag: "ERef" }
                                          >;
                                        },
                                      )
                                        ? (({
                                            fn: { span: esp },
                                            args: [left, right],
                                            origin: eqOrigin,
                                          }) =>
                                            _Option_unwrapOr(
                                              CfNot(operand),
                                              eqForm(ctx, left, right, "!=="),
                                            ))(
                                            _v as Extract<Expr, { _tag: "ECall" }> & {
                                              fn: Extract<
                                                Extract<Expr, { _tag: "ECall" }>["fn"],
                                                { _tag: "ERef" }
                                              >;
                                            },
                                          )
                                        : CfNot(operand))(operand))(
                                    _v as [
                                      Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                      [Expr, Expr[]][1],
                                    ],
                                  )
                                : _v[0]._tag === "ERef" && _v[1].length === 2
                                  ? (([{ name }, [left, right]]) =>
                                      _Option_match(
                                        _Map_get(name, infixOps),
                                        () => helper,
                                        (op) => CfInfix(op, left, right),
                                      ))(
                                      _v as [
                                        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
                                        [Expr, Expr[]][1],
                                      ],
                                    )
                                  : helper)(_tuple(fn, args));
};
export const callForm: _Curry<
  [ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>],
  CallForm
> = _curry(4, callForm$);
/**
 * The raw twin of the prelude helper that `fn` names.
 */
export const calleeTwin: <A>(ctx: GCtx, fn: Expr, argc: A) => Option<string> = _curry(
  3,
  <A>(ctx: GCtx, fn: Expr, argc: A) => {
    const $match = fn;
    switch ($match._tag) {
      case "ERef": {
        const { name } = $match;
        return _Set_has(name, ctx.userNames)
          ? (None as Option<string>)
          : helperTwin(ctx, name, argc);
      }
      case "EField": {
        const { target, name } = $match;
        const $match$ = fieldForm$(ctx, target, name);
        switch ($match$._tag) {
          case "FfRuntime": {
            const { _0: rt } = $match$;
            return helperTwin(ctx, rt, argc);
          }
          default: {
            return None as Option<string>;
          }
        }
      }
      default: {
        return None as Option<string>;
      }
    }
  },
);
const twinName$ = (ctx: GCtx, fn: Expr, argc: number): Option<string> =>
  ((_v) =>
    _v._tag === "ERef" && (({ name }) => _Map_has(name, ctx.rawArity))(_v)
      ? (({ name }) =>
          eq(_Map_get(name, ctx.rawArity), Some(argc) as Option<number>)
            ? _Map_get(name, ctx.rawNames)
            : (None as Option<string>))(_v)
      : calleeTwin(ctx, fn, argc))(fn);
/**
 * The raw twin that a call with `argc` arguments names: the callee is a
 * top-level function (ADR 0149) or a prelude helper of exactly that arity.
 */
export const twinName: _Curry<[ctx: GCtx, fn: Expr, argc: number], Option<string>> = _curry(
  3,
  twinName$,
);
const curries$ = (ctx: GCtx, arity: number, sp: SpanAt): boolean =>
  arity >= 2 || (arity <= 1 && _Option_exists((f: (a: SpanAt) => boolean) => f(sp), ctx.fnResult));
/**
 * Does a lambda of this JS arity lower to `_curry(…)`? Arity >= 2 always;
 * arity 0 or 1 when its result is a function, so an over-application through
 * an unknown callee still applies the result (ADR 0200).
 */
export const curries: _Curry<[ctx: GCtx, arity: number, sp: SpanAt], boolean> = _curry(3, curries$);
export const PfCall = (_0: Expr): PipeForm => ({ _tag: "PfCall", _0 });
export const PfFlat = _curry(2, (_0, _1) => ({ _tag: "PfFlat", _0, _1 })) as (
  _0: Expr,
  _1: Expr[],
) => PipeForm;
export const PfApply: PipeForm = { _tag: "PfApply" };
const pipeForm$ = (ctx: GCtx, left: Expr, right: Expr, fast: boolean, sp: SpanAt): PipeForm =>
  fast || hasPipeHole(right)
    ? PfCall(pipeAsCall(left, right, fast, sp))
    : ((_v) =>
        _v._tag === "ECall"
          ? (({ fn, args, origin }) =>
              ctx.flattenPipe ||
              (origin._tag === "None" && _Option_isSome(twinName$(ctx, fn, length(args) + 1)))
                ? PfFlat(fn, _Array_append(left, args))
                : (PfApply as PipeForm))(_v)
          : (PfApply as PipeForm))(right);
export const pipeForm: _Curry<
  [ctx: GCtx, left: Expr, right: Expr, fast: boolean, sp: SpanAt],
  PipeForm
> = _curry(5, pipeForm$);
export const FfEmpty = (_0: string): FieldForm => ({ _tag: "FfEmpty", _0 });
export const FfRuntime = (_0: string): FieldForm => ({ _tag: "FfRuntime", _0 });
export const FfMember: FieldForm = { _tag: "FfMember" };
const fieldForm$ = (ctx: GCtx, target: Expr, name: string): FieldForm => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: ns } = $match;
      return name === "empty" && _Array_contains(ns, ["Set", "Map", "List"])
        ? FfEmpty(ns)
        : _Option_match(
            _Map_get(ns, ctx.ns),
            () => FfMember as FieldForm,
            (members) => {
              const $match$ = _Map_get(name, members);
              switch ($match$._tag) {
                case "Some": {
                  const { value: rt } = $match$;
                  return FfRuntime(rt);
                }
                case "None": {
                  return FfMember as FieldForm;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            },
          );
    }
    default: {
      return FfMember as FieldForm;
    }
  }
};
export const fieldForm: _Curry<[ctx: GCtx, target: Expr, name: string], FieldForm> = _curry(
  3,
  fieldForm$,
);
const primMembers = (ctx: GCtx, elements: SeqElem[]): boolean =>
  allOf((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: ex } = $match;
        return isPrimLit(ex) || _Option_exists((f: (a: Expr) => boolean) => f(ex), ctx.primOperand);
      }
      case "SESpread": {
        return false;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elements);
const setHelper$ = (ctx: GCtx, elements: SeqElem[]): Option<[string, string]> =>
  primMembers(ctx, elements)
    ? (None as Option<[string, string]>)
    : (Some(helperUse(ctx, "_Set_fromArray")) as Option<[string, string]>);
/**
 * The helper that builds a set literal. `None`: native `new Set`, which keeps
 * members by identity, so only primitive members may use it.
 */
export const setHelper: _Curry<[ctx: GCtx, elements: SeqElem[]], Option<[string, string]>> = _curry(
  2,
  setHelper$,
);
/**
 * The helper that builds a map literal, which merges composite keys by `==`
 * (ADR 0221). `None`: native `new Map`.
 */
export const mapHelper: <A>(ctx: GCtx, entries: ({ key: Expr } & A)[]) => Option<[string, string]> =
  _curry(2, <A>(ctx: GCtx, entries: ({ key: Expr } & A)[]) =>
    allOf((en: { key: Expr } & A) => isPrimLit(en.key), entries)
      ? (None as Option<[string, string]>)
      : (Some(helperUse(ctx, "_Map_fromEntries")) as Option<[string, string]>),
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
/**
 * A narrowing `@{}` / `@{h, ...t}` arm (a lone `@{...all}` is a catch-all).
 */
export const isListArm: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return !isCatchAll(p);
    }
    default: {
      return false;
    }
  }
};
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
const ternaryTypes: <A>(ctx: GCtx, scrutinee: Expr, arms: ({ pattern: Pattern } & A)[]) => boolean =
  _curry(
    3,
    <A>(ctx: GCtx, scrutinee: Expr, arms: ({ pattern: Pattern } & A)[]) =>
      _Option_isNone(ctx.guardBaseType) ||
      allOf((a: { pattern: Pattern } & A) => isShallowArm$(ctx, a.pattern), arms) ||
      _Option_isSome(hook1(ctx.guardBaseType, scrutinee)),
  );

const isOptionalNone: (pattern: Pattern) => boolean = (pattern: Pattern) =>
  ((_v) =>
    _v._tag === "PCtor" && _v.ctor === "None"
      ? (({ args, ns }) => length(args) === 0 && _Option_isNone(ns))(_v)
      : false)(pattern);
const fusedPair: <C, E, G, H>(
  target: Expr,
  field: string,
  present: { guard: Option<C>; pattern: Pattern; body: Expr } & G,
  absent: { guard: Option<E>; pattern: Pattern; body: Expr } & H,
) => Option<FusedMatch> = _curry(
  4,
  <C, E, G, H>(
    target: Expr,
    field: string,
    present: { guard: Option<C>; pattern: Pattern; body: Expr } & G,
    absent: { guard: Option<E>; pattern: Pattern; body: Expr } & H,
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
                              target: target,
                              field: field,
                              binding: name,
                              present: present.body,
                              absent: absent.body,
                            }) as Option<FusedMatch>)(
                            _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                              value: Extract<
                                Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                                { _tag: "PBind" }
                              >;
                            },
                          )
                        : _v._tag === "Some" && _v.value._tag === "PWild"
                          ? (Some({
                              target: target,
                              field: field,
                              binding: "",
                              present: present.body,
                              absent: absent.body,
                            }) as Option<FusedMatch>)
                          : None)(_Array_get(0, args))
                  : None)(_v)
            : None)(present.pattern),
);
export const fusedMatch: <A, C>(
  ctx: GCtx,
  scrutinee: Expr,
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<FusedMatch> = _curry(
  3,
  <A, C>(
    ctx: GCtx,
    scrutinee: Expr,
    arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
  ) =>
    ((_v) =>
      _v[0]._tag === "EField" &&
      _v[0].optional === true &&
      _v[1].length === 2 &&
      _v[2]._tag === "Some" &&
      _v[2].value.length === 1 &&
      _v[2].value[0] === "value" &&
      _v[3]._tag === "Some" &&
      _v[3].value.length === 0
        ? (([{ target, name: field }, [a, b], ,]) =>
            _Option_match(
              fusedPair(target, field, a, b),
              () => fusedPair(target, field, b, a),
              (fused) => Some(fused) as Option<FusedMatch>,
            ))(
            _v as [
              Extract<
                [
                  Expr,
                  ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
                  Option<string[]>,
                  Option<string[]>,
                ][0],
                { _tag: "EField" }
              >,
              [
                Expr,
                ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
                Option<string[]>,
                Option<string[]>,
              ][1],
              Extract<
                [
                  Expr,
                  ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
                  Option<string[]>,
                  Option<string[]>,
                ][2],
                { _tag: "Some" }
              >,
              Extract<
                [
                  Expr,
                  ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
                  Option<string[]>,
                  Option<string[]>,
                ][3],
                { _tag: "Some" }
              >,
            ],
          )
        : None)(_tuple(scrutinee, arms, _Map_get("Some", ctx.keys), _Map_get("None", ctx.keys))),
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
const builtinMatchPlan: <A, C>(
  ctx: GCtx,
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<BuiltinMatchPlan> = _curry(
  2,
  <A, C>(ctx: GCtx, arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[]) =>
    ((_v) =>
      _v.length === 2
        ? (([left, right]) =>
            _Option_match(
              builtinMatchPair(ctx, left, right),
              () => builtinMatchPair(ctx, right, left),
              (plan) => Some(plan) as Option<BuiltinMatchPlan>,
            ))(_v)
        : None)(arms),
);
/**
 * The reference that a `match()` chain adds: the library it imports. Not an
 * identifier, so it cannot be mistaken for a source name.
 */
export const matchLib = "@onrails/pattern";
export const MfFused = (_0: FusedMatch): MatchForm => ({ _tag: "MfFused", _0 });
export const MfBuiltin = (_0: BuiltinMatchPlan): MatchForm => ({ _tag: "MfBuiltin", _0 });
export const MfList = (_0: MatchArm[]): MatchForm => ({ _tag: "MfList", _0 });
export const MfTernary = (_0: MatchArm[]): MatchForm => ({ _tag: "MfTernary", _0 });
export const MfChain = (_0: MatchArm[]): MatchForm => ({ _tag: "MfChain", _0 });
const matchForm$ = (ctx: GCtx, scrutinee: Expr, arms0: MatchArm[]): MatchForm => {
  const arms: MatchArm[] = splitOrArms(ctx.keys, arms0);
  const $match = fusedMatch(ctx, scrutinee, arms);
  switch ($match._tag) {
    case "Some": {
      const { value: fused } = $match;
      return MfFused(fused);
    }
    case "None": {
      const $match$ = builtinMatchPlan(ctx, arms);
      switch ($match$._tag) {
        case "Some": {
          const { value: plan } = $match$;
          return MfBuiltin(plan);
        }
        case "None": {
          return someOf((a: MatchArm) => isListArm(a.pattern), arms)
            ? MfList(arms)
            : ternaryTypes(ctx, scrutinee, arms)
              ? MfTernary(arms)
              : MfChain(arms);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const matchForm: _Curry<[ctx: GCtx, scrutinee: Expr, arms0: MatchArm[]], MatchForm> = _curry(
  3,
  matchForm$,
);
/**
 * Flat, distinct constructor arms can share one discriminant read. Guards,
 * repeated tags and nested patterns retain their ordered expression tests.
 */
const functionMatchArms: <A, B>(
  arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
  tags: Set<string>,
) => boolean = _curry(
  2,
  <A, B>(arms: ({ guard: Option<A>; pattern: Pattern } & B)[], tags: Set<string>) =>
    ((_v) =>
      _v.length === 0
        ? _Set_size(tags) > 0
        : _v.length >= 1
          ? (([a, ...rest]) =>
              _Option_isNone(a.guard) &&
              ((_v) =>
                _v._tag === "PCtor"
                  ? (({ ctor: name, args }) =>
                      !_Set_has(name, tags) &&
                      allOf((p: Pattern) => {
                        const $match = p;
                        switch ($match._tag) {
                          case "PBind": {
                            return true;
                          }
                          case "PWild": {
                            return true;
                          }
                          default: {
                            return false;
                          }
                        }
                      }, args) &&
                      functionMatchArms(rest, _Set_add(name, tags)))(_v)
                  : _v._tag === "PBind"
                    ? length(rest) === 0 && _Set_size(tags) > 0
                    : _v._tag === "PWild"
                      ? length(rest) === 0 && _Set_size(tags) > 0
                      : false)(a.pattern))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(arms),
);
/**
 * Does a match at the end of a function or a `let` print as a constructor
 * `switch` with direct returns (ADR 0147, 0259)? An optional field has a test
 * of its own.
 */
export const tailSwitch: <A, B>(
  scrutinee: Expr,
  arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
) => boolean = _curry(
  2,
  <A, B>(scrutinee: Expr, arms: ({ guard: Option<A>; pattern: Pattern } & B)[]) => {
    const optional: boolean = ((_v) =>
      _v._tag === "EField" ? (({ optional: opt }) => opt)(_v) : false)(scrutinee);
    return !optional && functionMatchArms(arms, _Set_fromArray([] as string[]));
  },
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
