import type {
  Expr,
  LamParam,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
  TypeExpr,
} from "../ast/ast";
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
      _tag: "CfWalk";
      _0: string;
      _1: LamParam[];
      _2: Expr;
      _3: SpanAt;
      _4: Expr[];
      _5: Expr;
      _6: Option<[string, string]>;
    }
  | { _tag: "CfChar"; _0: string; _1: string; _2: Expr; _3: Expr }
  | { _tag: "CfHas"; _0: Expr; _1: Expr }
  | { _tag: "CfBool"; _0: Expr }
  | { _tag: "CfAt"; _0: Expr; _1: Expr }
  | { _tag: "CfNew"; _0: string; _1: Expr }
  | { _tag: "CfHelper"; _0: string; _1: string }
  | { _tag: "CfPlain" };
/**
 * A local function in scope: the span of its lambda, and its JS arity.
 */
export type LocalFn = { key: number; arity: number };
/**
 * What a walk over the local functions finds (ADR 0300), by span. `bound`: the
 * lambdas that a `let … in` binds. `curried`: the lambdas that a caller can give
 * some of the arguments. `calls`: the callees of the pipes that are complete calls.
 */
export type LocalUses = { bound: Set<number>; curried: Set<number>; calls: Set<number> };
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
  | { _tag: "FfRuntime"; _0: string; _1: [string, string] }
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
/**
 * How a match at the end of a function or a `let` prints: statements with
 * direct returns, and no closure for an arm (ADR 0285).
 */
export type TailForm =
  | { _tag: "TfSwitch"; _0: MatchArm[] }
  | { _tag: "TfOptional"; _0: FusedMatch }
  | { _tag: "TfIf"; _0: MatchArm[] };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_mapIndexed,
  _Map_delete,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_set,
  _Map_size,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_add,
  _Set_diff,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
  _curry,
  _tuple,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { groupLambda, localGroup, patternLet, scopedChildren } from "../ast/names";
import { hasPipeHole, pipeAsCall } from "../ast/pipe";
import { spanKey } from "../ast/spans";
import { callbackArities, hostArity } from "../ast/externs";
import { children, stmtExprs, unblocked } from "../ast/walk";
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import { collapseLambda } from "./lam-params";
import { foldsNative } from "./loops";
import { allOf, patSlot, readsUnion, someOf, splitOrArms } from "./pattern";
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
const isPath = (ctx: GCtx, e: Expr): boolean => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "EField" && $match.optional === false) {
    const { target, name } = $match;
    const $match$ = fieldForm$(ctx, target, name);
    switch ($match$._tag) {
      case "FfMember": {
        return isPath(ctx, target);
      }
      default: {
        return false;
      }
    }
  }
  return false;
};
/**
 * The fields to compare for `==` on two paths that inference types as the
 * same closed record (ADR 0252).
 */
const recordFields = (ctx: GCtx, left: Expr, right: Expr): Option<EqField[]> => {
  if (!(isPath(ctx, left) && isPath(ctx, right))) {
    return None as Option<EqField[]>;
  } else {
    const $match = _tuple(hook1(ctx.recordOperand, left), hook1(ctx.recordOperand, right));
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "Some"
    ) {
      const [{ value: fs }, { value: gs }] = $match as [
        Extract<[Option<EqField[]>, Option<EqField[]>][0], { _tag: "Some" }>,
        Extract<[Option<EqField[]>, Option<EqField[]>][1], { _tag: "Some" }>,
      ];
      if (eq(fs, gs)) {
        return Some(fs) as Option<EqField[]>;
      }
    }
    return None as Option<EqField[]>;
  }
};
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
export const CfWalk = _curry(7, (_0, _1, _2, _3, _4, _5, _6) => ({
  _tag: "CfWalk",
  _0,
  _1,
  _2,
  _3,
  _4,
  _5,
  _6,
})) as (
  _0: string,
  _1: LamParam[],
  _2: Expr,
  _3: SpanAt,
  _4: Expr[],
  _5: Expr,
  _6: Option<[string, string]>,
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
export const CfBool = (_0: Expr): CallForm => ({ _tag: "CfBool", _0 });
export const CfAt = _curry(2, (_0, _1) => ({ _tag: "CfAt", _0, _1 })) as (
  _0: Expr,
  _1: Expr,
) => CallForm;
export const CfNew = _curry(2, (_0, _1) => ({ _tag: "CfNew", _0, _1 })) as (
  _0: string,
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
const eqForm = (ctx: GCtx, left: Expr, right: Expr, op: string): Option<CallForm> => {
  const $match = _tuple(left, right);
  if (typeof $match[1] === "object" && $match[1]._tag === "ERef") {
    const [, { name: c }] = $match as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>];
    if (isFreeNullaryCtor(ctx, c)) {
      return Some(CfTagTest(op, left, c)) as Option<CallForm>;
    }
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "ERef") {
    const [{ name: c }] = $match as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]];
    if (isFreeNullaryCtor(ctx, c)) {
      return Some(CfTagTest(op, right, c)) as Option<CallForm>;
    }
  }
  return primOperands(ctx, left, right)
    ? (Some(CfInfix(op, left, right)) as Option<CallForm>)
    : _Option_map(
        (fs: EqField[]) => CfRecord(op, left, right, fs, helperCall(ctx, "eq", 2)),
        recordFields(ctx, left, right),
      );
};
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
    typeof _v[0] === "object" &&
    _v[0]._tag === "Some" &&
    _v[0].value === "op" &&
    typeof _v[1] === "object" &&
    _v[1]._tag === "ERef"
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
  if (!isPreludeCall(ctx, fn, origin)) {
    return CfPlain as CallForm;
  } else {
    const $match = _tuple(fn, args);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@fold" &&
      $match[1].length === 3 &&
      typeof $match[1][0] === "object" &&
      $match[1][0]._tag === "ELambda"
    ) {
      const [, [{ params: ps, body, span: sp }, init, xs]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [
          Extract<[Expr, Expr[]][1][number], { _tag: "ELambda" }>,
          [Expr, Expr[]][1][number],
          [Expr, Expr[]][1][number],
        ],
      ];
      return CfWalk(
        "reduce",
        ps,
        body,
        sp,
        [init],
        xs,
        ((_v) =>
          typeof _v === "object" && _v._tag === "EArr"
            ? (None as Option<[string, string]>)
            : typeof _v === "object" && _v._tag === "ERecord"
              ? (None as Option<[string, string]>)
              : typeof _v === "object" && _v._tag === "ETuple"
                ? (None as Option<[string, string]>)
                : (Some(helperUse(ctx, "_built")) as Option<[string, string]>))(init),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@append"
    ) {
      const [callee, ref] = helperUse(ctx, "_push");
      return CfHelper(callee, ref);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@extend"
    ) {
      const [callee, ref] = helperUse(ctx, "_pushAll");
      return CfHelper(callee, ref);
    }
    if (typeof $match[0] === "object" && $match[0]._tag === "ERef" && $match[0].name === "@built") {
      const [callee, ref] = helperUse(ctx, "_built");
      return CfHelper(callee, ref);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@codeAt" &&
      $match[1].length === 2
    ) {
      const [, [i, s]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return CfChar("charCodeAt", "-1", i, s);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@charAt" &&
      $match[1].length === 2
    ) {
      const [, [i, s]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return CfChar("charAt", '""', i, s);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@has" &&
      $match[1].length === 2
    ) {
      const [, [i, xs]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return CfHas(i, xs);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@bool" &&
      $match[1].length === 1
    ) {
      const [, [c]] = $match as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]];
      return CfBool(c);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@is" &&
      $match[1].length === 2
    ) {
      const [, [c, lit]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return CfInfix("===", c, lit);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@at" &&
      $match[1].length === 2
    ) {
      const [, [i, xs]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return CfAt(i, xs);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "@scan" &&
      $match[1].length === 2
    ) {
      const [, [i, xs]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return CfAt(i, xs);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "and" &&
      $match[1].length === 2
    ) {
      const [, [left, right]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      if (eq(origin, Some("op") as Option<string>)) {
        return CfInfix("&&", left, right);
      }
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "or" &&
      $match[1].length === 2
    ) {
      const [, [left, right]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      if (eq(origin, Some("op") as Option<string>)) {
        return CfInfix("||", left, right);
      }
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "eq" &&
      $match[1].length === 2
    ) {
      const [, [left, right]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Option_unwrapOr(helper, eqForm(ctx, left, right, "==="));
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "not" &&
      $match[1].length === 1
    ) {
      const [, [operand]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      const $match$ = operand;
      if (
        typeof $match$ === "object" &&
        $match$._tag === "ECall" &&
        typeof $match$.fn === "object" &&
        $match$.fn._tag === "ERef" &&
        $match$.fn.name === "eq" &&
        $match$.args.length === 2
      ) {
        const {
          fn: { span: esp },
          args: [left, right],
          origin: eqOrigin,
        } = $match$ as Extract<Expr, { _tag: "ECall" }> & {
          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        };
        if (isPreludeCall(ctx, Ast.ERef("eq", esp), eqOrigin)) {
          return _Option_unwrapOr(CfNot(operand), eqForm(ctx, left, right, "!=="));
        }
      }
      return CfNot(operand);
    }
    if (typeof $match[0] === "object" && $match[0]._tag === "ERef" && $match[1].length === 2) {
      const [{ name }, [left, right]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      const $match$ = _Map_get(name, infixOps);
      switch ($match$._tag) {
        case "Some": {
          const { value: op } = $match$;
          return CfInfix(op, left, right);
        }
        case "None": {
          return helper;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    return _Option_unwrapOr(helper, nativeForm(ctx, fn, args));
  }
};
export const callForm: _Curry<
  [ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>],
  CallForm
> = _curry(4, callForm$);
/**
 * The prelude helper that `fn` names, when the output carries its own helpers.
 */
const ownHelper = (ctx: GCtx, fn: Expr): Option<string> =>
  ((name: Option<string>) => {
    const $match = name;
    if (typeof $match === "object" && $match._tag === "Some") {
      const { value: n } = $match;
      if (_Map_has(n, ctx.helperDefs)) {
        return Some(n) as Option<string>;
      }
    }
    return None as Option<string>;
  })(
    ((_v) =>
      typeof _v === "object" && _v._tag === "ERef"
        ? (({ name }) =>
            _Set_has(name, ctx.userNames)
              ? (None as Option<string>)
              : (Some(name) as Option<string>))(_v)
        : typeof _v === "object" && _v._tag === "EField"
          ? (({ target, name }) =>
              ((_v) =>
                typeof _v === "object" && _v._tag === "FfRuntime"
                  ? (({ _0: rt }) => Some(rt) as Option<string>)(_v)
                  : (None as Option<string>))(fieldForm$(ctx, target, name)))(_v)
          : (None as Option<string>))(fn),
  );
/**
 * The raw twin of the prelude helper that `fn` names.
 */
export const calleeTwin: <A>(ctx: GCtx, fn: Expr, argc: A) => Option<string> = _curry(
  3,
  <A>(ctx: GCtx, fn: Expr, argc: A) =>
    _Option_flatMap((name: string) => helperTwin(ctx, name, argc), ownHelper(ctx, fn)),
);
/**
 * Does the lambda take exactly two arguments? `collapseLambda` joins `a => x => …`.
 */
const takesTwo = (params: LamParam[], body: Expr): boolean => {
  const [cparams, , fills] = collapseLambda(params, body);
  return length(cparams) === 2 && length(fills) === 0;
};
/**
 * A call of a prelude helper that JavaScript has a form for. `Set.fromArray` and
 * `Map.fromEntries` need no helper for keys that JavaScript compares itself.
 * `Array.reduce` and `Array.mapIndexed` of a lambda with two parameters, as the
 * native method. The helper calls `f(acc)(x)`, so it needs `_curry`, and the native
 * method does not. TypeScript output calls the helper (ADR 0287).
 */
const nativeForm = (ctx: GCtx, fn: Expr, args: Expr[]): Option<CallForm> => {
  const $match = args;
  if ($match.length >= 1 && typeof $match[0] === "object" && $match[0]._tag === "ELambda") {
    const [{ params: ps, body, span: sp }, ...rest] = $match as [
      Extract<Expr[][number], { _tag: "ELambda" }>,
      ...Expr[],
    ];
    const $match$ = _tuple(ownHelper(ctx, fn), rest);
    if (
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "Some" &&
      $match$[0].value === "reduce" &&
      $match$[1].length === 2
    ) {
      const [, [init, xs]] = $match$ as [
        Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
        [Option<string>, Expr[]][1],
      ];
      if (
        foldsNative(
          { ns: ctx.ns, prim: ctx.primOperand, bool: None as Option<(a: Expr) => boolean> },
          init,
          xs,
        ) &&
        takesTwo(ps, body)
      ) {
        return Some(
          CfWalk("reduce", ps, body, sp, [init], xs, None as Option<[string, string]>),
        ) as Option<CallForm>;
      }
    }
    if (
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "Some" &&
      $match$[0].value === "_Array_mapIndexed" &&
      $match$[1].length === 1
    ) {
      const [, [xs]] = $match$ as [
        Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
        [Option<string>, Expr[]][1],
      ];
      if (takesTwo(ps, body)) {
        return Some(
          CfWalk("map", ps, body, sp, [] as Expr[], xs, None as Option<[string, string]>),
        ) as Option<CallForm>;
      }
    }
    return None as Option<CallForm>;
  }
  if ($match.length === 1) {
    const [xs] = $match;
    const $match$ = ownHelper(ctx, fn);
    if (
      typeof $match$ === "object" &&
      $match$._tag === "Some" &&
      $match$.value === "_Set_fromArray"
    ) {
      if (eq(hook1(ctx.nativeKeys, xs), Some("Set") as Option<string>)) {
        return Some(CfNew("Set", xs)) as Option<CallForm>;
      }
    }
    if (
      typeof $match$ === "object" &&
      $match$._tag === "Some" &&
      $match$.value === "_Map_fromEntries"
    ) {
      if (eq(hook1(ctx.nativeKeys, xs), Some("Map") as Option<string>)) {
        return Some(CfNew("Map", xs)) as Option<CallForm>;
      }
    }
    return None as Option<CallForm>;
  }
  return None as Option<CallForm>;
};
const twinName$ = (ctx: GCtx, fn: Expr, argc: number): Option<string> => {
  const $match = fn;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    if (_Map_has(name, ctx.rawArity)) {
      return eq(_Map_get(name, ctx.rawArity), Some(argc) as Option<number>)
        ? _Map_get(name, ctx.rawNames)
        : (None as Option<string>);
    }
  }
  return calleeTwin(ctx, fn, argc);
};
/**
 * The raw twin that a call with `argc` arguments names: the callee is a
 * top-level function (ADR 0149) or a prelude helper of exactly that arity.
 */
export const twinName: _Curry<[ctx: GCtx, fn: Expr, argc: number], Option<string>> = _curry(
  3,
  twinName$,
);
const curries$ = (ctx: GCtx, arity: number, sp: SpanAt): boolean =>
  (arity >= 2 ||
    (arity <= 1 && _Option_exists((f: (a: SpanAt) => boolean) => f(sp), ctx.fnResult))) &&
  !(_Set_has(spanKey(sp), ctx.bareFns) && typesLet(ctx, sp));
/**
 * Does a lambda of this JS arity lower to `_curry(…)`? Arity >= 2 always;
 * arity 0 or 1 when its result is a function, so an over-application through
 * an unknown callee still applies the result (ADR 0200). A local function whose
 * uses are all complete calls needs none (ADR 0300).
 */
export const curries: _Curry<[ctx: GCtx, arity: number, sp: SpanAt], boolean> = _curry(3, curries$);
/**
 * Does a `let` of the lambda at `sp` get a type? Without one, a plain arrow can fail
 * `tsc --strict`: a parameter is an implicit `any` (TS7006), and so is the result of a
 * function that calls itself (TS7023). `_curry(…)` hides both.
 */
const typesLet = (ctx: GCtx, sp: SpanAt): boolean =>
  _Option_mapOr(
    true,
    (hook: (a: SpanAt) => Option<string>) => _Option_isSome(hook(sp)),
    ctx.annotateLetin,
  );

/**
 * The local function that `fn` names, when `argc` arguments are all it takes.
 */
const completeCall = (scope: Map<string, LocalFn>, fn: Expr, argc: number): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_exists((f: LocalFn) => f.arity === argc, _Map_get(name, scope));
    }
    default: {
      return false;
    }
  }
};
/**
 * A lambda as a local function. One with labels keeps its wrapper, so no number of
 * arguments is a complete call of it.
 */
const localFn = (params: LamParam[], body: Expr, sp: SpanAt): LocalFn => {
  const [cparams, , fills] = collapseLambda(params, body);
  const f: LocalFn = { key: spanKey(sp), arity: length(fills) === 0 ? length(cparams) : -1 };
  return f;
};
const usesIn = (scope: Map<string, LocalFn>, es: Expr[], acc: LocalUses): LocalUses =>
  reduce(
    _curry(2, (a: LocalUses, e: Expr) => localUses(scope, e, a)),
    acc,
    es,
  );
/**
 * `usesIn` for the children of `e`, each in its own scope.
 */
const usesBelow = (scope: Map<string, LocalFn>, e: Expr, acc: LocalUses): LocalUses =>
  _Map_size(scope) === 0
    ? usesIn(scope, children(e), acc)
    : reduce(
        _curry(2, (a: LocalUses, c: { names: string[]; expr: Expr }) =>
          localUses(
            reduce(
              _curry(2, (m: Map<string, LocalFn>, n: string) => _Map_delete(n, m)),
              scope,
              c.names,
            ),
            c.expr,
            a,
          ),
        ),
        acc,
        scopedChildren(e),
      );
const localUses = (scope: Map<string, LocalFn>, e: Expr, acc: LocalUses): LocalUses => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    const $match$ = _Map_get(name, scope);
    switch ($match$._tag) {
      case "Some": {
        const { value: f } = $match$;
        return { ...acc, curried: _Set_add(f.key, acc.curried) };
      }
      case "None": {
        return acc;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ELetIn" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ELambda"
  ) {
    const [group, rest] = localGroup(e);
    const inner: Map<string, LocalFn> = reduce(
      _curry(
        2,
        (
          m: Map<string, LocalFn>,
          g: {
            name: string;
            fn: { params: LamParam[]; body: Expr; sp: SpanAt };
            ns: SpanAt;
            annot: Option<TypeExpr>;
            sp: SpanAt;
          },
        ) => _Map_set(g.name, localFn(g.fn.params, g.fn.body, g.fn.sp), m),
      ),
      scope,
      group,
    );
    const bound: LocalUses = {
      ...acc,
      bound: reduce(
        _curry(
          2,
          (
            s: Set<number>,
            g: {
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            },
          ) => _Set_add(spanKey(g.fn.sp), s),
        ),
        acc.bound,
        group,
      ),
    };
    return localUses(
      inner,
      rest,
      reduce(
        _curry(
          2,
          (
            a: LocalUses,
            g: {
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            },
          ) => usesBelow(inner, groupLambda(g), a),
        ),
        bound,
        group,
      ),
    );
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { span: sp } = $match;
    return usesBelow(scope, e, { ...acc, curried: _Set_add(spanKey(sp), acc.curried) });
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const { fn, args } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    if (completeCall(scope, fn, length(args))) {
      return usesIn(scope, args, acc);
    }
  }
  if (typeof $match === "object" && $match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    if (fast || hasPipeHole(right)) {
      return localUses(scope, pipeAsCall(left, right, fast, sp), acc);
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall" &&
    typeof $match.right.fn === "object" &&
    $match.right.fn._tag === "ERef" &&
    typeof $match.right.origin === "object" &&
    $match.right.origin._tag === "None"
  ) {
    const {
      left,
      right: {
        fn: { name, span: rsp },
        args,
      },
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
        fn: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
          { _tag: "ERef" }
        >;
        origin: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["origin"],
          { _tag: "None" }
        >;
      };
    };
    if (length(args) > 0 && completeCall(scope, Ast.ERef(name, rsp), length(args) + 1)) {
      return usesIn(scope, _Array_append(left, args), {
        ...acc,
        calls: _Set_add(spanKey(rsp), acc.calls),
      });
    }
  }
  return usesBelow(scope, e, acc);
};
/**
 * The local functions that need no `_curry`, because each use is a call with all the
 * arguments, and the callees of the pipes that are such calls (ADR 0300). A span
 * that two lambdas share is in `curried` when one of them needs the wrapper.
 */
export const bareLocals: (stmts: Stmt[]) => [Set<number>, Set<number>] = (stmts: Stmt[]) => {
  const uses: LocalUses = usesIn(
    new Map<string, LocalFn>(),
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return [value];
        }
        case "SExpr": {
          const { value } = $match;
          return [value];
        }
        default: {
          return [] as Expr[];
        }
      }
    }, stmts),
    { bound: new Set<number>(), curried: new Set<number>(), calls: new Set<number>() },
  );
  return _tuple(_Set_diff(uses.bound, uses.curried), uses.calls);
};
const hostLambdas$ = (stmts: Stmt[], locals: Set<string>): Set<number> => {
  const hosts: Map<string, number[]> = _Map_fromEntries(
    filter(
      ([, arities]: [string, number[]]) => someOf((n: number) => n > 0, arities),
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        if (typeof $match === "object" && $match._tag === "SExtern") {
          const { name, typeExpr: te, module: modName, hostWords: words } = $match;
          if (!_Set_has(name, locals) && !_Array_contains("curried", words)) {
            return [_tuple(name, callbackArities(te, hostArity(modName, te)))];
          }
        }
        return [] as [string, number[]][];
      }, stmts),
    ),
  );
  return _Map_size(hosts) === 0
    ? new Set<number>()
    : reduce(
        _curry(2, (acc: Set<number>, e: Expr) => lambdasTo(hosts, e, acc)),
        new Set<number>(),
        stmtExprs(stmts),
      );
};
/**
 * The lambdas that a call gives to a host, by span. The host gives each one all its
 * arguments, so it needs no `_curry` (ADR 0305). `locals`: names that a local binding
 * can take from an extern.
 */
export const hostLambdas: _Curry<[stmts: Stmt[], locals: Set<string>], Set<number>> = _curry(
  2,
  hostLambdas$,
);
const lambdasTo = (hosts: Map<string, number[]>, e: Expr, acc: Set<number>): Set<number> => {
  const found: number[] = ((_v) =>
    typeof _v === "object" &&
    _v._tag === "EPipe" &&
    (({ left, right, fast, span: sp }) => fast || hasPipeHole(right))(_v)
      ? (({ left, right, fast, span: sp }) =>
          hostArgSpans(hosts, pipeAsCall(left, right, fast, sp)))(_v)
      : hostArgSpans(hosts, e))(e);
  return reduce(
    _curry(2, (a: Set<number>, c: Expr) => lambdasTo(hosts, c, a)),
    reduce(
      _curry(2, (a: Set<number>, key: number) => _Set_add(key, a)),
      acc,
      found,
    ),
    children(e),
  );
};
const hostArgSpans = (hosts: Map<string, number[]>, e: Expr): number[] => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: { name },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return _Option_mapOr(
      [] as number[],
      (arities: number[]) =>
        _Array_flatMap(
          (x: number[]) => x,
          _Array_mapIndexed(
            _curry(2, (arg: Expr, i: number) => {
              const $match$ = _tuple(arg, _Array_get(i, arities));
              if (
                typeof $match$[0] === "object" &&
                $match$[0]._tag === "ELambda" &&
                typeof $match$[1] === "object" &&
                $match$[1]._tag === "Some"
              ) {
                const [{ params, body, span: sp }, { value: n }] = $match$ as [
                  Extract<[Expr, Option<number>][0], { _tag: "ELambda" }>,
                  Extract<[Expr, Option<number>][1], { _tag: "Some" }>,
                ];
                if (n > 0 && localFn(params, body, sp).arity === n) {
                  return [spanKey(sp)];
                }
              }
              return [] as number[];
            }),
            args,
          ),
        ),
      _Map_get(name, hosts),
    );
  }
  return [] as number[];
};
export const PfCall = (_0: Expr): PipeForm => ({ _tag: "PfCall", _0 });
export const PfFlat = _curry(2, (_0, _1) => ({ _tag: "PfFlat", _0, _1 })) as (
  _0: Expr,
  _1: Expr[],
) => PipeForm;
export const PfApply: PipeForm = { _tag: "PfApply" };
/**
 * Is `fn` a local function that a pipe gives all its arguments (ADR 0300)?
 */
const isBareCallee = (ctx: GCtx, fn: Expr): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { span: sp } = $match;
      return _Set_has(spanKey(sp), ctx.bareCallees);
    }
    default: {
      return false;
    }
  }
};
const pipeForm$ = (ctx: GCtx, left: Expr, right: Expr, fast: boolean, sp: SpanAt): PipeForm => {
  if (fast || hasPipeHole(right)) {
    return PfCall(pipeAsCall(left, right, fast, sp));
  } else {
    const $match = right;
    switch ($match._tag) {
      case "ECall": {
        const { fn, args, origin } = $match;
        const all: Expr[] = _Array_append(left, args);
        return _Option_isSome(nativeForm(ctx, fn, all))
          ? PfCall(Ast.ECall(fn, all, origin, sp))
          : (!eq(args, [] as Expr[]) && ctx.flattenPipe) ||
              (origin._tag === "None" &&
                (_Option_isSome(twinName$(ctx, fn, length(all))) || isBareCallee(ctx, fn)))
            ? PfFlat(fn, all)
            : (PfApply as PipeForm);
      }
      default: {
        return _Option_isSome(nativeForm(ctx, right, [left]))
          ? PfCall(Ast.ECall(right, [left], None as Option<string>, sp))
          : (PfApply as PipeForm);
      }
    }
  }
};
export const pipeForm: _Curry<
  [ctx: GCtx, left: Expr, right: Expr, fast: boolean, sp: SpanAt],
  PipeForm
> = _curry(5, pipeForm$);
export const FfEmpty = (_0: string): FieldForm => ({ _tag: "FfEmpty", _0 });
export const FfRuntime = _curry(2, (_0, _1) => ({ _tag: "FfRuntime", _0, _1 })) as (
  _0: string,
  _1: [string, string],
) => FieldForm;
export const FfMember: FieldForm = { _tag: "FfMember" };
const fieldForm$ = (ctx: GCtx, target: Expr, name: string): FieldForm => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: ns } = $match;
      if (name === "empty" && _Array_contains(ns, ["Set", "Map", "List"])) {
        return FfEmpty(ns);
      } else {
        const $match$ = _Map_get(ns, ctx.ns);
        switch ($match$._tag) {
          case "Some": {
            const { value: members } = $match$;
            const $match$$ = _Map_get(name, members);
            switch ($match$$._tag) {
              case "Some": {
                const { value: rt } = $match$$;
                return FfRuntime(
                  rt,
                  _Set_has(rt, ctx.userNames) ? helperUse(ctx, rt) : _tuple(rt, rt),
                );
              }
              case "None": {
                return FfMember as FieldForm;
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
          case "None": {
            return FfMember as FieldForm;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PWild") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PUnit") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PBind") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return allOf((f: PatField) => isCatchAll(f.pat), fields);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return allOf(isCatchAll, elems);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PList") {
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

const isOptionalNone: (pattern: Pattern) => boolean = (pattern: Pattern) => {
  const $match = pattern;
  if (typeof $match === "object" && $match._tag === "PCtor" && $match.ctor === "None") {
    const { args, ns } = $match;
    return length(args) === 0 && _Option_isNone(ns);
  }
  return false;
};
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
  ) => {
    if (
      _Option_isSome(present.guard) ||
      _Option_isSome(absent.guard) ||
      !isOptionalNone(absent.pattern)
    ) {
      return None;
    } else {
      const $match = present.pattern;
      if (typeof $match === "object" && $match._tag === "PCtor" && $match.ctor === "Some") {
        const { args, ns } = $match;
        if (length(args) === 1 && _Option_isNone(ns)) {
          const $match$ = _Array_get(0, args);
          if (
            typeof $match$ === "object" &&
            $match$._tag === "Some" &&
            typeof $match$.value === "object" &&
            $match$.value._tag === "PBind"
          ) {
            const {
              value: { name },
            } = $match$ as Extract<Option<Pattern>, { _tag: "Some" }> & {
              value: Extract<
                Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                { _tag: "PBind" }
              >;
            };
            return Some({
              target: target,
              field: field,
              binding: name,
              present: present.body,
              absent: absent.body,
            }) as Option<FusedMatch>;
          }
          if (
            typeof $match$ === "object" &&
            $match$._tag === "Some" &&
            typeof $match$.value === "object" &&
            $match$.value._tag === "PWild"
          ) {
            return Some({
              target: target,
              field: field,
              binding: "",
              present: present.body,
              absent: absent.body,
            }) as Option<FusedMatch>;
          }
          return None;
        } else {
          return None;
        }
      }
      return None;
    }
  },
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
  ) => {
    const $match = _tuple(scrutinee, arms, _Map_get("Some", ctx.keys), _Map_get("None", ctx.keys));
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "EField" &&
      $match[0].optional === true &&
      $match[1].length === 2 &&
      typeof $match[2] === "object" &&
      $match[2]._tag === "Some" &&
      $match[2].value.length === 1 &&
      $match[2].value[0] === "value" &&
      typeof $match[3] === "object" &&
      $match[3]._tag === "Some" &&
      $match[3].value.length === 0
    ) {
      const [{ target, name: field }, [a, b], ,] = $match as [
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
      ];
      const $match$ = fusedPair(target, field, a, b);
      switch ($match$._tag) {
        case "Some": {
          const { value: fused } = $match$;
          return Some(fused) as Option<FusedMatch>;
        }
        case "None": {
          return fusedPair(target, field, b, a);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    return None;
  },
);

const builtinPayload = (pattern: Pattern, ctor: string, arity: number): Option<string> => {
  const $match = pattern;
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "None"
  ) {
    const { ctor: name, args } = $match as Extract<Pattern, { _tag: "PCtor" }> & {
      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
    };
    if (name === ctor) {
      const $match$ = _tuple(arity, args);
      if ($match$[0] === 0 && $match$[1].length === 0) {
        return Some("") as Option<string>;
      }
      if (
        $match$[0] === 1 &&
        $match$[1].length === 1 &&
        typeof $match$[1][0] === "object" &&
        $match$[1][0]._tag === "PBind"
      ) {
        const [, [{ name }]] = $match$ as [
          [number, Pattern[]][0],
          [Extract<[number, Pattern[]][1][number], { _tag: "PBind" }>],
        ];
        return Some(name) as Option<string>;
      }
      if (
        $match$[0] === 1 &&
        $match$[1].length === 1 &&
        typeof $match$[1][0] === "object" &&
        $match$[1][0]._tag === "PWild"
      ) {
        return Some("") as Option<string>;
      }
      return None as Option<string>;
    }
  }
  return None as Option<string>;
};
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
  ) => {
    if (
      _Option_isSome(left.guard) ||
      _Option_isSome(right.guard) ||
      _Map_has(leftCtor, ctx.customCtorKeys) ||
      _Map_has(rightCtor, ctx.customCtorKeys) ||
      _Set_has(helper, ctx.userNames)
    ) {
      return None;
    } else {
      const $match = _tuple(
        builtinPayload(left.pattern, leftCtor, leftArity),
        builtinPayload(right.pattern, rightCtor, 1),
      );
      if (
        typeof $match[0] === "object" &&
        $match[0]._tag === "Some" &&
        typeof $match[1] === "object" &&
        $match[1]._tag === "Some"
      ) {
        const [{ value: leftBinding }, { value: rightBinding }] = $match as [
          Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
          Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
        ];
        return Some({
          helper: helper,
          leftBinding: leftBinding,
          left: left.body,
          rightBinding: rightBinding,
          right: right.body,
        }) as Option<BuiltinMatchPlan>;
      }
      return None;
    }
  },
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
  ) => {
    const $match = _tuple(_Map_get("Err", ctx.keys), _Map_get("Ok", ctx.keys));
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value.length === 1 &&
      $match[0].value[0] === "error" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "Some" &&
      $match[1].value.length === 1 &&
      $match[1].value[0] === "value"
    ) {
      const $match$ = builtinPair(ctx, left, right, "_Result_match", "Err", "Ok", 1);
      switch ($match$._tag) {
        case "Some": {
          const { value: plan } = $match$;
          return Some(plan) as Option<BuiltinMatchPlan>;
        }
        case "None": {
          return builtinOptionPair(ctx, left, right);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    return builtinOptionPair(ctx, left, right);
  },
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
  ) => {
    const $match = _tuple(_Map_get("None", ctx.keys), _Map_get("Some", ctx.keys));
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value.length === 0 &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "Some" &&
      $match[1].value.length === 1 &&
      $match[1].value[0] === "value"
    ) {
      return builtinPair(ctx, left, right, "_Option_match", "None", "Some", 0);
    }
    return None;
  },
);
const builtinMatchPlan: <A, C>(
  ctx: GCtx,
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<BuiltinMatchPlan> = _curry(
  2,
  <A, C>(ctx: GCtx, arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[]) => {
    const $match = arms;
    if ($match.length === 2) {
      const [left, right] = $match;
      const $match$ = builtinMatchPair(ctx, left, right);
      switch ($match$._tag) {
        case "Some": {
          const { value: plan } = $match$;
          return Some(plan) as Option<BuiltinMatchPlan>;
        }
        case "None": {
          return builtinMatchPair(ctx, right, left);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    return None;
  },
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
  <A, B>(arms: ({ guard: Option<A>; pattern: Pattern } & B)[], tags: Set<string>) => {
    const $match = arms;
    if ($match.length === 0) {
      return _Set_size(tags) > 0;
    }
    if ($match.length >= 1) {
      const [a, ...rest] = $match;
      return (
        _Option_isNone(a.guard) &&
        ((_v) =>
          typeof _v === "object" && _v._tag === "PCtor"
            ? (({ ctor: name, args }) =>
                !_Set_has(name, tags) &&
                allOf((p: Pattern) => {
                  const $match$ = p;
                  switch ($match$._tag) {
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
            : typeof _v === "object" && _v._tag === "PBind"
              ? length(rest) === 0 && _Set_size(tags) > 0
              : typeof _v === "object" && _v._tag === "PWild"
                ? length(rest) === 0 && _Set_size(tags) > 0
                : false)(a.pattern)
      );
    }
    throw new Error("non-exhaustive match");
  },
);
export const TfSwitch = (_0: MatchArm[]): TailForm => ({ _tag: "TfSwitch", _0 });
export const TfOptional = (_0: FusedMatch): TailForm => ({ _tag: "TfOptional", _0 });
export const TfIf = (_0: MatchArm[]): TailForm => ({ _tag: "TfIf", _0 });
const tailForm$ = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): Option<TailForm> => {
  const optional: boolean = ((_v) =>
    typeof _v === "object" && _v._tag === "EField" ? (({ optional: opt }) => opt)(_v) : false)(
    scrutinee,
  );
  if (
    !optional &&
    !someOf((a: MatchArm) => readsUnion(ctx.keys, a.pattern), arms) &&
    functionMatchArms(arms, _Set_fromArray([] as string[]))
  ) {
    return Some(TfSwitch(arms)) as Option<TailForm>;
  } else {
    const $match = matchForm$(ctx, scrutinee, arms);
    switch ($match._tag) {
      case "MfFused": {
        const { _0: fused } = $match;
        return Some(TfOptional(fused)) as Option<TailForm>;
      }
      case "MfTernary": {
        const { _0: split } = $match;
        return Some(TfIf(split)) as Option<TailForm>;
      }
      default: {
        return None as Option<TailForm>;
      }
    }
  }
};
/**
 * `None`: the match stays an expression.
 */
export const tailForm: _Curry<
  [ctx: GCtx, scrutinee: Expr, arms: MatchArm[]],
  Option<TailForm>
> = _curry(3, tailForm$);
const needsStatements$ = (ctx: GCtx, e: Expr): boolean => {
  const $match = unblocked(e);
  switch ($match._tag) {
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return _Option_isSome(tailForm$(ctx, scrutinee, arms));
    }
    case "ETernary": {
      const { thenE, elseE } = $match;
      return needsStatements$(ctx, thenE) || needsStatements$(ctx, elseE);
    }
    case "ELetIn": {
      return true;
    }
    case "ELoop": {
      return true;
    }
    default: {
      const other = $match;
      return _Option_isSome(patternLet(other));
    }
  }
};
/**
 * Does the tail `e` need statements to print without a closure? Then a ternary
 * around it is an `if` (ADR 0285, 0295).
 */
export const needsStatements: _Curry<[ctx: GCtx, e: Expr], boolean> = _curry(2, needsStatements$);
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
