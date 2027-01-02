import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
} from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { EqField, ParamAnnots } from "./gen-opts";
import type { GCtx } from "./gen-ctx";
import type { Grow, LoopState } from "./loops";
import type { BuiltinMatchPlan, CallForm, FieldForm, FusedMatch, TailForm } from "./forms";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_drop,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_range,
  _Array_some,
  _Array_take,
  _Map_get,
  _Map_has,
  _Option_contains,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_orElse,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_chars,
  _Str_codeAt,
  _Str_join,
  _built,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan } from "../ast/spans";
import { annotOf, hasRecur, paramDefaults, unblocked } from "../ast/walk";
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import * as Forms from "./forms";
import { paramBinds, patBinds, patternLet, splitAs } from "../ast/names";
import { allOf, listTest, patConds, patReads, patSlot, patTarget, someOf } from "./pattern";
import { jsStringLit, litValue } from "./literals";
import { ctorKeyOf, tagOf } from "../ast/ctors";
import { hook1, hook2, hostName, newOf, tempName, throwError } from "./gen-ctx";
import { collapseLambda, fillNames, genParam, paramNameSet } from "./lam-params";
import {
  GrowAll,
  GrowPush,
  GrowWrite,
  growOf,
  isRawRead,
  loopFitsBlock,
  loopState,
  loopStep,
  onlyGrows,
  sharedScan,
} from "./loops";
import {
  bindRuntime,
  bindTwin,
  callForm,
  CfAt,
  CfChar,
  CfHas,
  CfBool,
  CfHelper,
  CfInfix,
  CfNew,
  CfNot,
  CfPlain,
  CfRecord,
  CfTagTest,
  CfWalk,
  curries,
  needsStatements,
  FfEmpty,
  FfMember,
  FfRuntime,
  fieldForm,
  fusedMatch,
  isFlatSub,
  isListArm,
  isNullaryCtor,
  isShallowArm,
  mapHelper,
  matchesAll,
  matchForm,
  MfBuiltin,
  MfChain,
  MfFused,
  MfList,
  MfTernary,
  PfApply,
  PfCall,
  PfFlat,
  pipeForm,
  tailForm,
  TfIf,
  TfOptional,
  TfSwitch,
  setHelper,
  twinName,
} from "./forms";
import { exprRefs } from "./refs";
/**
 * Uppercase-initial name — a constructor, not an ordinary binding.
 * A record field name emits BARE only when it is a valid JS identifier;
 * anything else (`data-testid`, `aria-label`) must be quoted or the object
 * literal is a syntax error. Mirrors JavaScript's identifier shape.
 */
const isIdentStart: (c: number) => boolean = (c: number) =>
  (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
const isIdentPart: (c: number) => boolean = (c: number) => isIdentStart(c) || (c >= 48 && c <= 57);
const identPartsFrom = (s: string, i: number): boolean => {
  const $match = _Str_codeAt(i, s);
  switch ($match._tag) {
    case "None": {
      return true;
    }
    case "Some": {
      const { value: c } = $match;
      return isIdentPart(c) && identPartsFrom(s, i + 1);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isJsIdent: (s: string) => boolean = (s: string) => {
  const $match = _Str_codeAt(0, s);
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: c } = $match;
      return isIdentStart(c) && identPartsFrom(s, 1);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Callee that is a bare ref — gates the call cast; the hook picks which refs.
 */
const isRefCallee: (fn: Expr) => boolean = (fn: Expr) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isCtorRef = (ctx: GCtx, fn: Expr): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Map_has(name, ctx.keys);
    }
    default: {
      return false;
    }
  }
};
/**
 * `name: T` when annotated, bare name otherwise.
 */
const suffixOr = (name: string, ann: Option<string>): string => {
  const $match = ann;
  switch ($match._tag) {
    case "None": {
      return name;
    }
    case "Some": {
      const { value: t } = $match;
      return `${name}: ${t}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * No annotations at all — the JS backend's shape for every lambda.
 */
const bareParamAnnots: ParamAnnots = {
  generics: "",
  params: [] as Option<string>[],
  result: None as Option<string>,
  hidden: None as Option<string>,
};
const paramAnnotsFor: <A, B>(
  h: Option<(a: A, b: B) => ParamAnnots>,
  sp: A,
  arity: B,
) => ParamAnnots = _curry(3, <A, B>(h: Option<(a: A, b: B) => ParamAnnots>, sp: A, arity: B) => {
  const $match = h;
  switch ($match._tag) {
    case "None": {
      return bareParamAnnots;
    }
    case "Some": {
      const { value: f } = $match;
      return f(sp, arity);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
/**
 * Zip collapsed params with their annotations; a missing or `None` entry
 * leaves the param bare (generic position, or JS mode).
 */
const annotatedParams = (cparams: LamParam[], annots: Option<string>[], i: number): string[] => {
  const $match = _Array_get(i, cparams);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: p } = $match;
      return _Array_prepend(
        suffixOr(genParam(p), _Option_unwrapOr(None as Option<string>, _Array_get(i, annots))),
        annotatedParams(cparams, annots, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `expr as T` when annotated, bare otherwise.
 */
const castOr = (js: string, ann: Option<string>): string => {
  const $match = ann;
  switch ($match._tag) {
    case "None": {
      return js;
    }
    case "Some": {
      const { value: t } = $match;
      return `(${js} as ${t})`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const escTemplateLoop = (chars: string[], i0: number, acc0: string): string => {
  let i: number = i0;
  let acc: string = acc0;
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < chars.length) {
      {
        const $loopMatch = chars[i];
        if ($loopMatch === "\\") {
          const $recur0: number = i + 1;
          const $recur1: string = `${acc}\\\\`;
          i = $recur0;
          acc = $recur1;
          continue;
        }
        if ($loopMatch === "`") {
          const $recur0: number = i + 1;
          const $recur1: string = `${acc}\\\``;
          i = $recur0;
          acc = $recur1;
          continue;
        }
        if ($loopMatch === "$") {
          if (_Option_contains("{", _Array_get(i + 1, chars))) {
            const $recur0: number = i + 2;
            const $recur1: string = `${acc}\\\${`;
            i = $recur0;
            acc = $recur1;
            continue;
          }
        }
        {
          const c = $loopMatch;
          const $recur0: number = i + 1;
          const $recur1: string = `${acc}${c}`;
          i = $recur0;
          acc = $recur1;
          continue;
        }
      }
    } else {
      return acc;
    }
  }
};
const escapeTemplateLiteral: (s: string) => string = (s: string) =>
  escTemplateLoop(_Str_chars(s), 0, "");
const keyAt = (ctx: GCtx, ctor: string, i: number): string => {
  const $match = _Map_get(ctor, ctx.keys);
  switch ($match._tag) {
    case "Some": {
      const { value: ks } = $match;
      return _Option_unwrapOr(`_${show(i)}`, _Array_get(i, ks));
    }
    case "None": {
      return `_${show(i)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `==` on two closed records, field by field (ADR 0252). The identity test
 * comes first: a record that holds `NaN` is equal to itself.
 */
const recordEq = (
  op: string,
  left: string,
  right: string,
  fields: EqField[],
  eqName: string,
): string => {
  const tests: string[] = map((f: EqField) => {
    const at: string = isJsIdent(f.label) ? `.${f.label}` : `[${jsStringLit(f.label)}]`;
    return f.prim ? `${left}${at} === ${right}${at}` : `${eqName}(${left}${at}, ${right}${at})`;
  }, fields);
  const same: string = `(${left} === ${right} || (${_Str_join(" && ", tests)}))`;
  return op === "===" ? same : `!${same}`;
};
/**
 * The type arguments that `e` needs, or nothing.
 */
const typeArgsOf = (ctx: GCtx, e: Expr): string => _Option_unwrapOr("", hook1(ctx.annotateArgs, e));
const isBoolLit: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * `side` of a comparison with `other`. `tsc` refuses `b === true` where a test before it
 * narrowed `b` to `false` (TS2367), so `b` has its whole type again. A test cannot narrow
 * the call of a function.
 */
const boolSide = (ctx: GCtx, side: Expr, other: Expr): string => {
  const text: string = genExpr$(ctx, side);
  const isCall: boolean = ((_v) =>
    _v._tag === "ECall" ? (({ origin }) => !eq(origin, Some("op") as Option<string>))(_v) : false)(
    side,
  );
  return isBoolLit(other) && !isBoolLit(side) && !isCall && _Option_isSome(baseType(ctx, side))
    ? `(${text} as boolean)`
    : text;
};
/**
 * A call in the form that `callForm` chose. An applied parametric ctor
 * (`Ok("")`), or a helper returning one, leaves a type param its arguments do not determine free, so tsc widens it
 * to `unknown`. Cast the call to its resolved type (ADR 0043 / 0164). Gated
 * on a bare-ref callee; the hook decides which callees need it.
 */
const genCall = (ctx: GCtx, e: Expr, fn: Expr, args: Expr[], origin: Option<string>): string => {
  const applied: (a: string) => string = (callee: string) => {
    const given: string = `(${_Str_join(
      ", ",
      map((a: Expr) => genExpr$(ctx, a), args),
    )})`;
    const $match = isCtorRef(ctx, fn) ? hook1(ctx.annotateArgs, e) : (None as Option<string>);
    switch ($match._tag) {
      case "Some": {
        const { value: typeArgs } = $match;
        return `${callee}${typeArgs}${given}`;
      }
      case "None": {
        return castOr(
          _Option_match(
            hook1(ctx.annotatePartial, e),
            () => `${callee}${given}`,
            (t) => `(${callee} as unknown as ${t})${given}`,
          ),
          isRefCallee(fn) ? hook1(ctx.annotateCall, e) : (None as Option<string>),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  };
  const $match = callForm(ctx, fn, args, origin);
  if ($match._tag === "CfInfix") {
    const { _0: op, _1: left, _2: right } = $match;
    return `(${boolSide(ctx, left, right)} ${op} ${boolSide(ctx, right, left)})`;
  }
  if ($match._tag === "CfTagTest") {
    const { _0: op, _1: value, _2: ctor } = $match;
    const [key, lit] = tagOf(ctx.keys, ctor);
    return `(${genMember(ctx, value)}.${key} ${op} ${jsStringLit(lit)})`;
  }
  if ($match._tag === "CfRecord") {
    const {
      _0: op,
      _1: left,
      _2: right,
      _3: fields,
      _4: [eqName],
    } = $match as Extract<CallForm, { _tag: "CfRecord" }>;
    return recordEq(op, genExpr$(ctx, left), genExpr$(ctx, right), fields, eqName);
  }
  if ($match._tag === "CfNot") {
    const { _0: operand } = $match;
    return `!(${genExpr$(ctx, operand)})`;
  }
  if ($match._tag === "CfWalk") {
    const { _0: method, _1: ps, _2: body, _3: sp, _4: rest, _5: xs, _6: built } = $match;
    const [arrow, ,] = genArrow$(ctx, ps, body, sp, "");
    const given: string[] = [arrow, ...map((a: Expr) => genExpr$(ctx, a), rest)];
    const walk: string = `${genMember(ctx, xs)}.${method}(${_Str_join(", ", given)})`;
    return _Option_mapOr(
      walk,
      (b: [string, string]) => {
        const [name, ,] = b;
        return `${name}(${walk})`;
      },
      built,
    );
  }
  if ($match._tag === "CfChar") {
    const { _0: method, _1: absent, _2: index, _3: text } = $match;
    const i: string = genExpr$(ctx, index);
    const s: string = genMember(ctx, text);
    return `(${genInBounds(ctx, i, s)} ? ${s}.${method}(${i}) : ${absent})`;
  }
  if ($match._tag === "CfBool") {
    const { _0: cond } = $match;
    return concat(genExpr$(ctx, cond), _Option_isSome(baseType(ctx, cond)) ? " as boolean" : "");
  }
  if ($match._tag === "CfHas") {
    const { _0: index, _1: xs } = $match;
    return genInBounds(ctx, genExpr$(ctx, index), genMember(ctx, xs));
  }
  if ($match._tag === "CfAt") {
    const { _0: index, _1: xs } = $match;
    return `${genMember(ctx, xs)}[${genExpr$(ctx, index)}]`;
  }
  if ($match._tag === "CfNew") {
    const { _0: name, _1: xs } = $match;
    return `${newOf(ctx, name)}(${genExpr$(ctx, xs)})`;
  }
  if ($match._tag === "CfHelper") {
    const { _0: callee } = $match;
    return applied(callee);
  }
  if ($match._tag === "CfPlain") {
    const $match$ = _tuple(origin, ctx.jsxAlias);
    if ($match$[0]._tag === "Some" && $match$[0].value === "jsx" && $match$[1]._tag === "Some") {
      const [, { value: alias }] = $match$ as [
        Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
        Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
      ];
      return applied(alias);
    }
    const $match$$ = overApplied(ctx, fn, args, origin);
    switch ($match$$._tag) {
      case "Some": {
        const { value: split } = $match$$;
        return split;
      }
      case "None": {
        return applied(genCalleeFor(ctx, fn, length(args)));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const genInBounds = (ctx: GCtx, i: string, xs: string): string =>
  `${hostName(ctx, "Number")}.isInteger(${i}) && ${i} >= 0 && ${i} < ${xs}.length`;
const jsxHasSpread: (children: SeqElem[]) => boolean = (children: SeqElem[]) => {
  const $match = children;
  if ($match.length === 0) {
    return false;
  }
  if ($match.length >= 1 && $match[0]._tag === "SESpread") {
    return true;
  }
  if ($match.length >= 1) {
    const [, ...rest] = $match;
    return jsxHasSpread(rest);
  }
  throw new Error("non-exhaustive match");
};
const jsxAttrs = (ctx: GCtx, fields: Field[], spread: Option<Expr>): string => {
  const head: string = _Option_match(
    spread,
    () => "",
    (value) => ` {...${genExpr$(ctx, value)}}`,
  );
  return `${head}${_Str_join(
    "",
    map((f: Field) => {
      const $match = f.value;
      if ($match._tag === "EBool" && $match.value === true) {
        return ` ${f.name}`;
      }
      {
        const value = $match;
        return ` ${f.name}={${genExpr$(ctx, value)}}`;
      }
    }, fields),
  )}`;
};
/**
 * Re-fold only the parser's provenance-tagged `h(tag, props, children)`.
 * A source-written `h(...)` remains a call, and child spreads retain that
 * call form because JSX has no equivalent spread-child syntax.
 */
const tsxArgs = (ctx: GCtx, args: Expr[]): Option<string> => {
  const $match = args;
  if ($match.length === 3 && $match[1]._tag === "ERecord" && $match[2]._tag === "EArr") {
    const [tag, { fields, spread }, { elements: children }] = $match as [
      Expr[][number],
      Extract<Expr[][number], { _tag: "ERecord" }>,
      Extract<Expr[][number], { _tag: "EArr" }>,
    ];
    if (jsxHasSpread(children)) {
      return None as Option<string>;
    } else {
      const fragment: boolean = ((_v) =>
        _v._tag === "EStr" && _v.value === "Fragment" ? true : false)(tag);
      const name: string = fragment
        ? ""
        : ((_v) => (_v._tag === "EStr" ? (({ value }) => value)(_v) : genMember(ctx, tag)))(tag);
      const attrs: string = jsxAttrs(ctx, fields, spread);
      if (length(children) === 0 && !fragment) {
        return Some(`<${name}${attrs} />`) as Option<string>;
      } else {
        const body: string = _Str_join(
          "",
          map((child: SeqElem) => {
            const $match$ = child;
            switch ($match$._tag) {
              case "SEExpr": {
                const { expr: value } = $match$;
                return `{${genExpr$(ctx, value)}}`;
              }
              case "SESpread": {
                return "";
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }, children),
        );
        return fragment
          ? (Some(`<>${body}</>`) as Option<string>)
          : (Some(`<${name}${attrs}>${body}</${name}>`) as Option<string>);
      }
    }
  }
  return None as Option<string>;
};
const tsxCall = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> => {
  if (!ctx.preserveJsx) {
    return None as Option<string>;
  } else {
    const $match = origin;
    if ($match._tag === "Some" && $match.value === "jsx") {
      const $match$ = fn;
      if ($match$._tag === "ERef" && $match$.name === "h") {
        return tsxArgs(ctx, args);
      }
      return None as Option<string>;
    }
    return None as Option<string>;
  }
};
/**
 * The key of a field in a record literal. `__proto__: v` sets the prototype in
 * JavaScript, and a computed key makes a field (ADR 0321).
 */
const recordKey: (name: string) => string = (name: string) =>
  name === "__proto__" ? '["__proto__"]' : isJsIdent(name) ? name : jsStringLit(name);
const genArrow$ = (
  ctx: GCtx,
  params: LamParam[],
  body: Expr,
  sp: SpanAt,
  ret: string,
): [string, number] => {
  const [cparams, cbody, fills] = collapseLambda(params, body);
  const bound: Set<string> = fillNames(fills, paramNameSet(cparams, new Set<string>()));
  const annots: ParamAnnots = paramAnnotsFor(ctx.annotateParams, sp, length(cparams));
  const bodyJs: string = hoistsDefaults(ctx, fills, cbody)
    ? genHoistedBody(ctx, fills, cbody, bound, "")
    : genLambdaBodyIn(ctx, cbody, bound, genFillDecls(ctx, fills));
  return _tuple(
    `${annots.generics}(${_Str_join(", ", annotatedParams(cparams, annots.params, 0))})${ret === "" ? suffixOr("", annots.result) : ret} => ${bodyJs}`,
    length(cparams),
  );
};
/**
 * The arrow for a lambda, collapsed over its curried spine, and its collapsed
 * arity. Shared by the `_curry`-wrapped expression form and a top-level raw
 * twin (ADR 0149).
 */
export const genArrow: _Curry<
  [ctx: GCtx, params: LamParam[], body: Expr, sp: SpanAt, ret: string],
  [string, number]
> = _curry(5, genArrow$);
/**
 * The context for code where `tsc` does not see the type that a call expects. A parameter
 * that has no name for its type gets `any`, because it is an error without a type (TS7006).
 */
const withHiddenTypes: (ctx: GCtx) => GCtx = (ctx: GCtx) => ({
  ...ctx,
  annotateParams: _Option_map(
    _curry(3, (hook: (a: SpanAt, b: number) => ParamAnnots, sp: SpanAt, n: number) => {
      const found: ParamAnnots = hook(sp, n);
      const named: (a: number) => Option<string> = (i: number) =>
        _Option_flatMap((t: Option<string>) => t, _Array_get(i, found.params));
      return {
        ...found,
        result: _Option_orElse(found.hidden, found.result),
        params: map(
          (i: number) => Some(_Option_unwrapOr("any", named(i))) as Option<string>,
          _Array_range(0, n),
        ),
      };
    }),
    ctx.annotateParams,
  ),
});
/**
 * The arguments one call level of a function takes: a nullary function takes
 * the unit argument.
 */
const callLevel: (arity: number) => number = (arity: number) => (arity < 1 ? 1 : arity);
/**
 * Whether a nullary callee's call level gets the `()` literal: it passes
 * none, since TS types the callee `() => …`. Any other unit argument still
 * evaluates.
 */
const nullaryUnit = (arity: Option<number>, args: Expr[]): boolean =>
  eq(arity, Some(0) as Option<number>) &&
  ((_v) => (_v._tag === "Some" && _v.value._tag === "EUnit" ? true : false))(_Array_head(args));
/**
 * Whether an argument has no effect, so that the body of a call can run before it.
 */
const isSettled: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if (
    $match._tag === "ENum" ||
    $match._tag === "EStr" ||
    $match._tag === "EBool" ||
    $match._tag === "ERef" ||
    $match._tag === "ELambda"
  ) {
    return true;
  }
  return false;
};
/**
 * How many arguments a partial call of a top-level function still takes, if the function
 * gives a function of one parameter. Else one more argument can be a part of a larger call.
 */
const argsLeft = (ctx: GCtx, fn: Expr): Option<number> => {
  const $match = fn;
  if ($match._tag === "ERef") {
    const { name } = $match;
    if (_Set_has(name, ctx.givesUnary)) {
      return _Map_get(name, ctx.arity);
    }
  }
  if ($match._tag === "ECall" && $match.origin._tag === "None") {
    const { fn: inner, args: given } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return _Option_flatMap(
      (n: number) =>
        n > length(given) ? (Some(n - length(given)) as Option<number>) : (None as Option<number>),
      argsLeft(ctx, inner),
    );
  }
  return None as Option<number>;
};
/**
 * A call with more arguments than its callee takes (ADR 0200): the callee gets its own
 * arguments, and each one left applies the result, one at a time, so a result of any arity
 * sees all of them. A partial call splits for one more argument only: `tsc` refuses
 * `f(1)("x", true)`, because the type of `f(1)` takes one. The body of `f` then runs before
 * that argument, so an argument with an effect keeps the call whole.
 */
const overApplied = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> => {
  const $match = _tuple(fn, origin);
  if ($match[0]._tag === "ERef" && $match[1]._tag === "None") {
    const [{ name }] = $match as [
      Extract<[Expr, Option<string>][0], { _tag: "ERef" }>,
      Extract<[Expr, Option<string>][1], { _tag: "None" }>,
    ];
    const $match$ = _Option_map(callLevel, _Map_get(name, ctx.arity));
    if ($match$._tag === "Some") {
      const { value: n } = $match$;
      if (length(args) > n) {
        const own: string = nullaryUnit(_Map_get(name, ctx.arity), args)
          ? ""
          : _Str_join(
              ", ",
              map((a: Expr) => genExpr$(ctx, a), _Array_take(n, args)),
            );
        const first: string = `${genCalleeFor(ctx, fn, n)}(${own})`;
        return Some(
          reduce(
            _curry(2, (acc: string, a: Expr) => `${acc}(${genExpr$(ctx, a)})`),
            first,
            _Array_drop(n, args),
          ),
        ) as Option<string>;
      }
    }
    return None as Option<string>;
  }
  if ($match[0]._tag === "ECall" && $match[0].origin._tag === "None" && $match[1]._tag === "None") {
    const $match$ = argsLeft(ctx, fn);
    if ($match$._tag === "Some") {
      const { value: n } = $match$;
      if (length(args) === n + 1 && _Array_every(isSettled, _Array_drop(n, args))) {
        const texts: string[] = map((a: Expr) => genExpr$(ctx, a), args);
        return Some(
          `${genExpr$(ctx, fn)}(${_Str_join(", ", _Array_take(n, texts))})(${_Str_join("", _Array_drop(n, texts))})`,
        ) as Option<string>;
      }
    }
    return None as Option<string>;
  }
  return None as Option<string>;
};
/**
 * The callee text for a call with `argc` arguments: the raw twin when the
 * callee is a top-level function of exactly that arity (ADR 0149), else the
 * ordinary callee.
 */
const genCalleeFor = (ctx: GCtx, fn: Expr, argc: number): string => {
  const $match = twinName(ctx, fn, argc);
  switch ($match._tag) {
    case "Some": {
      const { value: raw } = $match;
      return raw;
    }
    case "None": {
      return genCallee(ctx, fn);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genExpr$ = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  if ($match._tag === "ENum") {
    const { raw } = $match;
    return raw;
  }
  if ($match._tag === "EUnit") {
    return "undefined";
  }
  if ($match._tag === "EBool") {
    const { value } = $match;
    return value ? "true" : "false";
  }
  if ($match._tag === "EStr") {
    const { value } = $match;
    return jsStringLit(value);
  }
  if ($match._tag === "ERef") {
    const { name } = $match;
    return castOr(
      name,
      isNullaryCtor(name, ctx.keys) ? hook1(ctx.annotateEmpty, e) : (None as Option<string>),
    );
  }
  if (
    $match._tag === "ECall" &&
    $match.args.length === 1 &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "glsl"
  ) {
    const {
      args: [text],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return castOr(
      genExpr$(ctx, text),
      _Option_map((ts: string) => `unknown as ${ts}`, hook1(ctx.annotateCall, e)),
    );
  }
  if ($match._tag === "ECall") {
    const { fn, args, origin } = $match;
    const $match$ = tsxCall(ctx, fn, args, origin);
    switch ($match$._tag) {
      case "Some": {
        const { value: jsx } = $match$;
        return jsx;
      }
      case "None": {
        return genCall(ctx, e, fn, args, origin);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "ELambda") {
    const { params, body, span: sp } = $match;
    const [own, , ,] = collapseLambda(params, body);
    const hidden: boolean = length(own) <= 1 && curries(ctx, 1, sp);
    const [arrow, arity] = genArrow$(hidden ? withHiddenTypes(ctx) : ctx, params, body, sp, "");
    return curries(ctx, arity, sp) ? `_curry(${show(callLevel(arity))}, ${arrow})` : arrow;
  }
  if ($match._tag === "ELetIn" && $match.value._tag === "ELambda") {
    if (groupNamesItself(ctx, e)) {
      return `(() => ${genLambdaBodyIn(ctx, e, _Set_fromArray([] as string[]), "")})()`;
    }
  }
  if ($match._tag === "ELetIn") {
    const { name, nameSpan, annot, value, body } = $match;
    const param: string = suffixOr(name, letTypeText(ctx, nameSpan, annot, value));
    return `((${param}) => ${genLetBody(ctx, body)})(${genExpr$(ctx, value)})`;
  }
  if ($match._tag === "ELetBind") {
    const { param, paramSpan, monad, value, body } = $match;
    const rt: string = bindRuntime(monad);
    const ann: Option<string> = hook1(ctx.annotateBind, paramSpan);
    const f: string = `(${suffixOr(genParam(param), ann)}) => ${genLetBody(ctx, body)}`;
    const v: string = genExpr$(ctx, value);
    const $match$ = bindTwin(ctx, monad);
    switch ($match$._tag) {
      case "Some": {
        const { value: raw } = $match$;
        return `${raw}(${f}, ${v})`;
      }
      case "None": {
        return ctx.flattenPipe ? `${rt}(${f}, ${v})` : `${rt}(${f})(${v})`;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    const $match$ = pipeForm(ctx, left, right, fast, sp);
    switch ($match$._tag) {
      case "PfCall": {
        const { _0: call } = $match$;
        return genExpr$(ctx, call);
      }
      case "PfFlat": {
        const { _0: fn, _1: args } = $match$;
        return `${genCalleeFor(ctx, fn, length(args))}(${_Str_join(
          ", ",
          map((a: Expr) => genExpr$(ctx, a), args),
        )})`;
      }
      case "PfApply": {
        return `${genCallee(ctx, right)}(${genExpr$(ctx, left)})`;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "EDo" && $match.exprs.length === 1) {
    const {
      exprs: [only],
    } = $match as Extract<Expr, { _tag: "EDo" }>;
    return genMember(ctx, unblocked(only));
  }
  if ($match._tag === "EDo") {
    const { exprs } = $match;
    return genDo(ctx, exprs);
  }
  if ($match._tag === "ETernary") {
    const { cond, thenE, elseE } = $match;
    return `(${genExpr$(ctx, cond)} ? ${genExpr$(ctx, thenE)} : ${genExpr$(ctx, elseE)})`;
  }
  if ($match._tag === "EMatch") {
    const { scrutinee, arms } = $match;
    return genMatch(ctx, scrutinee, arms);
  }
  if ($match._tag === "ELoop") {
    const { params, body } = $match;
    return `(() => { ${genLoopBlock(ctx, params, body)} })()`;
  }
  if ($match._tag === "ERecur") {
    const { args } = $match;
    return `_recur(${_Str_join(
      ", ",
      map((a: Expr) => genExpr$(ctx, a), args),
    )})`;
  }
  if ($match._tag === "ERecord") {
    const { fields, spread } = $match;
    const fieldStrs: string = _Str_join(
      ", ",
      map((f: Field) => `${recordKey(f.name)}: ${genExpr$(ctx, f.value)}`, fields),
    );
    const $match$ = spread;
    switch ($match$._tag) {
      case "None": {
        return length(fields) === 0 ? "{}" : `{ ${fieldStrs} }`;
      }
      case "Some": {
        const { value: s } = $match$;
        const spreadStr: string = `...${genExpr$(ctx, s)}`;
        return length(fields) === 0 ? `{ ${spreadStr} }` : `{ ${spreadStr}, ${fieldStrs} }`;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "EField") {
    const { target, name, optional } = $match;
    const $match$ = fieldForm(ctx, target, name);
    if ($match$._tag === "FfEmpty" && $match$._0 === "List") {
      return "_list(function* () {})";
    }
    if ($match$._tag === "FfEmpty") {
      const { _0: ns } = $match$;
      return `${newOf(ctx, _Option_unwrapOr(ns, hook1(ctx.annotateEmpty, e)))}()`;
    }
    if ($match$._tag === "FfRuntime") {
      const {
        _1: [text],
      } = $match$ as Extract<FieldForm, { _tag: "FfRuntime" }>;
      return text;
    }
    if ($match$._tag === "FfMember") {
      const member: string = `${genMember(ctx, target)}.${name}`;
      return optional ? `_opt(${member})` : member;
    }
    throw new Error("non-exhaustive match");
  }
  if ($match._tag === "ETuple") {
    const { elements } = $match;
    const elems: string = _Str_join(
      ", ",
      map((el: Expr) => genExpr$(ctx, el), elements),
    );
    return ctx.tupleHelper ? `_tuple(${elems})` : `[${elems}]`;
  }
  if ($match._tag === "EArr") {
    const { elements } = $match;
    const body: string = `[${_Str_join(
      ", ",
      map((el: SeqElem) => genSeqSlot(ctx, el), elements),
    )}]`;
    return castOr(
      body,
      length(elements) === 0 ? hook1(ctx.annotateEmpty, e) : (None as Option<string>),
    );
  }
  if ($match._tag === "EList") {
    const { elements } = $match;
    return genList(ctx, elements);
  }
  if ($match._tag === "ESet") {
    const { elements } = $match;
    const items: string = _Str_join(
      ", ",
      map((el: SeqElem) => genSeqSlot(ctx, el), elements),
    );
    const typeArgs: string = typeArgsOf(ctx, e);
    const $match$ = setHelper(ctx, elements);
    if ($match$._tag === "None") {
      return `${newOf(ctx, "Set")}${typeArgs}([${items}])`;
    }
    if ($match$._tag === "Some") {
      const {
        value: [callee],
      } = $match$ as Extract<Option<[string, string]>, { _tag: "Some" }>;
      return `${callee}${typeArgs}([${items}])`;
    }
    throw new Error("non-exhaustive match");
  }
  if ($match._tag === "EMap") {
    const { entries } = $match;
    const $match$ = length(entries) === 0 ? hook1(ctx.annotateEmpty, e) : (None as Option<string>);
    switch ($match$._tag) {
      case "Some": {
        const { value: t } = $match$;
        return `${newOf(ctx, t)}()`;
      }
      case "None": {
        const helper: Option<[string, string]> = mapHelper(ctx, entries);
        const pairs: string = _Str_join(
          ", ",
          map((en: MapEntry) => {
            const kv: string = `${genExpr$(ctx, en.key)}, ${genExpr$(ctx, en.value)}`;
            return ctx.tupleHelper && _Option_isSome(helper) ? `_tuple(${kv})` : `[${kv}]`;
          }, entries),
        );
        const typeArgs: string = typeArgsOf(ctx, e);
        const $match$$ = helper;
        if ($match$$._tag === "None") {
          return `${newOf(ctx, "Map")}${typeArgs}([${pairs}])`;
        }
        if ($match$$._tag === "Some") {
          const {
            value: [callee],
          } = $match$$ as Extract<Option<[string, string]>, { _tag: "Some" }>;
          return `${callee}${typeArgs}([${pairs}])`;
        }
        throw new Error("non-exhaustive match");
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "EInterp") {
    const { parts } = $match;
    const body: string = _Str_join(
      "",
      map((p: InterpPart) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            const { value } = $match$;
            return escapeTemplateLiteral(value);
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return `\${${genExpr$(ctx, ex)}}`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts),
    );
    return `\`${body}\``;
  }
  throw new Error("non-exhaustive match");
};
export const genExpr: _Curry<[ctx: GCtx, e: Expr], string> = _curry(2, genExpr$);
const genDo = (ctx: GCtx, exprs: Expr[]): string => `(() => { ${genDoSteps(ctx, exprs)} })()`;
const genDoSteps = (ctx: GCtx, exprs: Expr[]): string => {
  const $match = exprs;
  if ($match.length === 1) {
    const [last] = $match;
    return genLeave(ctx, last);
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return `${genExpr$(ctx, first)}; ${genDoSteps(ctx, rest)}`;
  }
  if ($match.length === 0) {
    return throwError(ctx, "empty do block");
  }
  throw new Error("non-exhaustive match");
};
const genSeqSlot = (ctx: GCtx, el: SeqElem): string => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: ex } = $match;
      return genExpr$(ctx, ex);
    }
    case "SESpread": {
      const { expr: ex } = $match;
      return `...${genExpr$(ctx, ex)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genList = (ctx: GCtx, elements: SeqElem[]): string => {
  const yields: string = _Str_join(
    " ",
    map((el: SeqElem) => {
      const $match = el;
      switch ($match._tag) {
        case "SEExpr": {
          const { expr: ex } = $match;
          return `yield (${genExpr$(ctx, ex)});`;
        }
        case "SESpread": {
          const { expr: ex } = $match;
          return `yield* (${genExpr$(ctx, ex)});`;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, elements),
  );
  return `_list(function* () {${yields === "" ? "" : ` ${yields} `}})`;
};
const genCallee = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return `(${genExpr$(ctx, e)})`;
    }
    default: {
      return genExpr$(ctx, e);
    }
  }
};
const genMember = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      return `(${genExpr$(ctx, e)})`;
    }
    case "ELambda": {
      return `(${genExpr$(ctx, e)})`;
    }
    default: {
      return genExpr$(ctx, e);
    }
  }
};
/**
 * `const slot = root; `, or nothing for a pattern that binds nothing.
 */
const bindTo = (slot: string, root: string): string =>
  slot === "" ? "" : `const ${slot} = ${root}; `;
/**
 * One `const` for each destructuring that binds `p`, read from `view`.
 * `[...all]` binds the whole value, not a copy.
 */
const bindPattern = (ctx: GCtx, p: Pattern, view: string): string => {
  const reads: string[] = ((_v) =>
    _v._tag === "PArr" &&
    _v.elems.length === 0 &&
    _v.rest._tag === "Some" &&
    _v.rest.value._tag === "PBind"
      ? (({
          rest: {
            value: { name },
          },
        }) => [name])(
          _v as Extract<Pattern, { _tag: "PArr" }> & {
            rest: Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }> & {
              value: Extract<
                Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }>["value"],
                { _tag: "PBind" }
              >;
            };
          },
        )
      : patReads(ctx.keys, p))(p);
  return _Str_join(
    "",
    map((slot: string) => bindTo(slot, view), reads),
  );
};
/**
 * The arms of a match as one `if` each. `leave` prints the end of an arm, which
 * always leaves the match, so a guard that fails falls through to the next arm,
 * and past the last one to `end`.
 */
const genArms = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
  root: string,
  base: Option<string>,
  leave: (a: MatchArm) => string,
  end: string,
): string => {
  const $match = _Array_get(i, arms);
  switch ($match._tag) {
    case "None": {
      return end;
    }
    case "Some": {
      const { value: a } = $match;
      const bind: string = bindPattern(ctx, a.pattern, armView(ctx, a.pattern, root, base));
      const tail: string = leave(a);
      const run: string = _Option_match(
        a.guard,
        () => tail,
        (g) => `if (${genExpr$(ctx, g)}) { ${tail} }`,
      );
      const body: string = `{ ${bind}${run} }`;
      if (matchesAll(ctx, a.pattern) && _Option_isNone(a.guard)) {
        return bind === "" && !declares(a.body) ? tail : body;
      } else {
        const conds: string[] = patConds(ctx.keys, a.pattern, root);
        const test: string = eq(conds, [] as string[]) ? "" : `if (${_Str_join(" && ", conds)}) `;
        return `${test}${body} ${genArms(ctx, arms, i + 1, root, base, leave, end)}`;
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Does the tail `e` start with a `const` or a `let` of a source name? Such a name
 * would hide the outer one from the whole block.
 */
const declares: (e: Expr) => boolean = (e: Expr) => {
  const $match = unblocked(e);
  switch ($match._tag) {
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
 * A free name for a temporary, and the context for the code under it. An arm
 * reads the temporary in the block where its body may declare the next one.
 */
const withTemp = (ctx: GCtx, name: string): [string, GCtx] => {
  const temp: string = tempName(ctx, name);
  return _tuple(temp, { ...ctx, userNames: _Set_add(temp, ctx.userNames) });
};
/**
 * A match on an optional field: no `Option`, and `leave` prints the end of an arm.
 * V8 is slower on `!= null` in an `if` (ADR 0285).
 */
const genOptional = (
  ctx: GCtx,
  fused: FusedMatch,
  leave: (a: GCtx, b: Expr, c: string[]) => string,
): string => {
  const [value, nested] = withTemp(ctx, "$optional");
  const present: string = leave(nested, fused.present, [fused.binding]);
  const absent: string = leave(nested, fused.absent, [] as string[]);
  return `const ${value} = ${genMember(ctx, fused.target)}.${fused.field}; if (${value} !== undefined && ${value} !== null) { ${bindTo(fused.binding, value)}${present} } else { ${absent} }`;
};
/**
 * The value of the temporary that the arms test. TypeScript gives a `const` the
 * narrow type that it knows for the value: `false` for `let debug = false`. A test
 * for another literal is then an error, so a cast to the full type goes around it.
 */
const genMatched = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const value: string = genScrutinee(ctx, scrutinee);
  const literals: boolean = someOf((a: MatchArm) => testsLiteral(a.pattern), arms);
  const $match = baseType(ctx, scrutinee);
  if ($match._tag === "Some") {
    const { value: t } = $match;
    if (mayNarrow(scrutinee, t, literals)) {
      return `(${value} as ${t})`;
    }
  }
  return value;
};
/**
 * The value that a match reads. The name of a record type hides the literal that tells
 * it from another member of a union, so a cast shows that literal to `tsc`.
 */
const genScrutinee = (ctx: GCtx, scrutinee: Expr): string => {
  const value: string = genExpr$(ctx, scrutinee);
  return hidesTags(ctx, scrutinee)
    ? _Option_mapOr(value, (t: string) => `((${value}) as ${t})`, baseType(ctx, scrutinee))
    : value;
};
const hidesTags = (ctx: GCtx, e: Expr): boolean =>
  _Option_exists((isHidden: (a: Expr) => boolean) => isHidden(e), ctx.hiddenTags);
const testsLiteral: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PLit") {
        return true;
      }
      if ($loopMatch._tag === "PBool") {
        return true;
      }
      if ($loopMatch._tag === "PStr") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return someOf(testsLiteral, alts);
      }
      return false;
    }
  }
};
/**
 * Can TypeScript know less than all values of `t` for `e`? It narrows a name or a
 * field only when `t` is a union.
 */
const mayNarrow = (e: Expr, t: string, literals: boolean): boolean => {
  const $match = e;
  if ($match._tag === "ERef") {
    return literals && t !== "number" && t !== "string";
  }
  if ($match._tag === "EField") {
    return literals && t !== "number" && t !== "string";
  }
  if ($match._tag === "ENum") {
    return literals;
  }
  if ($match._tag === "EStr") {
    return literals;
  }
  if ($match._tag === "EBool") {
    return literals;
  }
  if ($match._tag === "ETernary") {
    return literals;
  }
  if ($match._tag === "EArr" && $match.elements.length === 0) {
    return true;
  }
  return false;
};
const genLoopMatch = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  params: LoopParam[],
): string => {
  const root: string = tempName(ctx, "$loopMatch");
  const read: string = `const ${root} = ${genMatched(ctx, scrutinee, arms)};`;
  const leave: (a: MatchArm) => string = (a: MatchArm) => genLoopTail(ctx, a.body, params);
  const $match = _tuple(fusedMatch(ctx, scrutinee, arms), sharedScan(scrutinee));
  if ($match[0]._tag === "Some") {
    const [{ value: fused }] = $match as [
      Extract<[Option<FusedMatch>, Option<[Expr, Expr]>][0], { _tag: "Some" }>,
      [Option<FusedMatch>, Option<[Expr, Expr]>][1],
    ];
    return `{ ${genOptional(
      ctx,
      fused,
      _curry(3, (c: GCtx, e: Expr, _: string[]) => genLoopTail(c, e, params)),
    )} }`;
  }
  if ($match[1]._tag === "Some") {
    const [
      ,
      {
        value: [i, xs],
      },
    ] = $match as [
      [Option<FusedMatch>, Option<[Expr, Expr]>][0],
      Extract<[Option<FusedMatch>, Option<[Expr, Expr]>][1], { _tag: "Some" }>,
    ];
    const last: number = length(arms) - 1;
    const inBounds: string = genInBounds(ctx, genExpr$(ctx, i), genMember(ctx, xs));
    const some: string = genArms(
      ctx,
      _Array_take(last, arms),
      0,
      root,
      None as Option<string>,
      leave,
      "",
    );
    const rest: string = genArms(
      ctx,
      _Array_drop(last, arms),
      0,
      root,
      None as Option<string>,
      leave,
      "",
    );
    return `{ if (${inBounds}) { ${read} ${some}} ${rest} }`;
  }
  {
    const end: string = throwError(ctx, "non-exhaustive match");
    return `{ ${read} ${genArms(ctx, arms, 0, root, None as Option<string>, leave, end)} }`;
  }
};
const loopParamNames: <A>(params: ({ name: string } & A)[]) => string = <A>(
  params: ({ name: string } & A)[],
) =>
  _Str_join(
    ", ",
    map((p: { name: string } & A) => p.name, params),
  );
const genGrow = (ctx: GCtx, name: string, grow: Grow): string => {
  const $match = grow;
  switch ($match._tag) {
    case "GrowPush": {
      const { _0: xs } = $match;
      return `${name}.push(${_Str_join(
        ", ",
        map((x: Expr) => genExpr$(ctx, x), xs),
      )});`;
    }
    case "GrowAll": {
      const { _0: xs } = $match;
      const item: string = tempName(ctx, "$item");
      return `for (const ${item} of ${genExpr$(ctx, xs)}) ${name}.push(${item});`;
    }
    case "GrowWrite": {
      const { _0: method, _1: xs } = $match;
      return `${name}.${method}(${_Str_join(
        ", ",
        map((x: Expr) => genExpr$(ctx, x), xs),
      )});`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genRecurTemps = (ctx: GCtx, args: Expr[], params: LoopParam[], i: number): string => {
  const $match = _tuple(_Array_get(i, args), _Array_get(i, params));
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: a }, { value: p }] = $match as [
      Extract<[Option<Expr>, Option<LoopParam>][0], { _tag: "Some" }>,
      Extract<[Option<Expr>, Option<LoopParam>][1], { _tag: "Some" }>,
    ];
    const step: string = _Option_match(
      growOf(a),
      () => {
        const name: string = tempName(ctx, `$recur${show(i)}`);
        return `const ${suffixOr(name, hook1(ctx.annotateLetin, exprSpan(p.init)))} = ${genExpr$(ctx, a)};`;
      },
      (grow) => genGrow(ctx, p.name, grow),
    );
    return `${step} ${genRecurTemps(ctx, args, params, i + 1)}`;
  }
  return "";
};
const genRecurAssignments: <A>(
  ctx: GCtx,
  args: Expr[],
  params: ({ name: string } & A)[],
  i: number,
) => string = _curry(
  4,
  <A>(ctx: GCtx, args: Expr[], params: ({ name: string } & A)[], i: number) => {
    const $match = _tuple(_Array_get(i, args), _Array_get(i, params));
    if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
      const [{ value: a }, { value: p }] = $match as [
        Extract<[Option<Expr>, Option<{ name: string } & A>][0], { _tag: "Some" }>,
        Extract<[Option<Expr>, Option<{ name: string } & A>][1], { _tag: "Some" }>,
      ];
      const rest: string = genRecurAssignments(ctx, args, params, i + 1);
      return _Option_isSome(growOf(a))
        ? rest
        : `${p.name} = ${tempName(ctx, `$recur${show(i)}`)}; ${rest}`;
    }
    return "";
  },
);
const genLoopTail = (ctx: GCtx, e: Expr, params: LoopParam[]): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      const { args } = $match;
      const $match$ = _tuple(params, args);
      if ($match$[0].length === 1 && $match$[1].length === 1) {
        const [[p], [a]] = $match$;
        const $match$$ = growOf(a);
        switch ($match$$._tag) {
          case "Some": {
            const { value: grow } = $match$$;
            return `${genGrow(ctx, p.name, grow)} continue;`;
          }
          case "None": {
            return `${p.name} = ${genExpr$(ctx, a)}; continue;`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      return `${genRecurTemps(ctx, args, params, 0)}${genRecurAssignments(ctx, args, params, 0)}continue;`;
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return hasRecur(e)
        ? `if (${genExpr$(ctx, cond)}) { ${genLoopTail(ctx, thenE, params)} } else { ${genLoopTail(ctx, elseE, params)} }`
        : genLeave(ctx, e);
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body } = $match;
      return hasRecur(e)
        ? genLetBlock(
            ctx,
            name,
            nameSpan,
            letTypeText(ctx, nameSpan, annot, value),
            value,
            genLoopTail(ctx, body, params),
          )
        : genLeave(ctx, e);
    }
    case "EDo": {
      const { exprs } = $match;
      return hasRecur(e) ? `{ ${genDoLoopTail(ctx, exprs, params)} }` : genLeave(ctx, e);
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      if (hasRecur(e)) {
        const $match$ = loopStep(e, arms, sp, params);
        switch ($match$._tag) {
          case "None": {
            return genLoopMatch(ctx, scrutinee, arms, params);
          }
          case "Some": {
            const { value: step } = $match$;
            const name: string = tempName(ctx, "_step");
            const rebind: string = ((_v) =>
              _v.length === 1
                ? (([p]) => `${p.name} = ${name}.args[0];`)(_v)
                : `[${loopParamNames(params)}] = ${name}.args;`)(params);
            const head: string = `const ${name} = ${genExpr$(ctx, step.body)};`;
            return step.always
              ? `${head} ${rebind} continue;`
              : `${head} if (${name}._tag === ${jsStringLit("recur")}) { ${rebind} continue; } return ${name}.value;`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      } else {
        return genLeave(ctx, e);
      }
    }
    default: {
      return genLeave(ctx, e);
    }
  }
};
const genLetBlock = (
  ctx: GCtx,
  name: string,
  nameSpan: SpanAt,
  ann: Option<string>,
  value: Expr,
  rest: string,
): string => {
  const hides: boolean =
    !isLambdaExpr(value) && _Set_has(name, exprRefs(ctx, value, _Set_fromArray([] as string[])));
  const first: string = hides ? tempName(ctx, "$let") : name;
  const inner: string = hides ? `{ const ${name} = ${first}; ${rest} }` : rest;
  return `{ ${genConst(first, ann, genLetValue$(ctx, nameSpan, value))} ${inner} }`;
};
const genDoLoopTail = (ctx: GCtx, exprs: Expr[], params: LoopParam[]): string => {
  const $match = exprs;
  if ($match.length === 1) {
    const [last] = $match;
    return genLoopTail(ctx, last, params);
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return `${genExpr$(ctx, first)}; ${genDoLoopTail(ctx, rest, params)}`;
  }
  if ($match.length === 0) {
    return "return undefined;";
  }
  throw new Error("non-exhaustive match");
};
const genLoopBlock = (ctx: GCtx, params: LoopParam[], body: Expr): string => {
  const kind: LoopState = loopState(params, body);
  const state: LoopParam[] = kind.snapshot
    ? map((p: LoopParam) => ({ ...p, name: tempName(ctx, `$${p.name}`) }), params)
    : params;
  const tailCtx: GCtx = kind.snapshot
    ? {
        ...ctx,
        userNames: _Set_union(ctx.userNames, _Set_fromArray(map((p: LoopParam) => p.name, state))),
      }
    : ctx;
  const typed: (a: LoopParam) => string = (p) =>
    kind.identity ? p.name : suffixOr(p.name, hook1(ctx.annotateLetin, exprSpan(p.init)));
  const decls: string =
    kind.identity && !kind.snapshot
      ? ""
      : _Str_join(
          " ",
          _Array_flatMap(
            (k: number) => {
              const $match = _Array_get(k, state);
              switch ($match._tag) {
                case "Some": {
                  const { value: p } = $match;
                  return [
                    `${onlyGrows(body, k) ? "const" : "let"} ${typed(p)} = ${genExpr$(ctx, p.init)};`,
                  ];
                }
                case "None": {
                  return [] as string[];
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            },
            _Array_range(0, length(state)),
          ),
        );
  const binds: string = kind.snapshot
    ? `const ${_Str_join(
        ", ",
        map((p: LoopParam) => `${p.name} = ${tempName(ctx, `$${p.name}`)}`, params),
      )}; `
    : "";
  const run: string = `while (true) { ${binds}${genLoopTail(tailCtx, body, state)} }`;
  return kind.outer
    ? `return ((${_Str_join(", ", map(typed, state))}) => { ${run} })(${_Str_join(
        ", ",
        map((p: LoopParam) => genExpr$(ctx, p.init), state),
      )});`
    : `${decls} ${run}`;
};
const genLambdaBody = (ctx: GCtx, e: Expr): string => {
  const $match = unblocked(e);
  if ($match._tag === "ERecord") {
    const record = $match;
    return `(${genExpr$(ctx, record)})`;
  }
  {
    const body = $match;
    return genExpr$(ctx, body);
  }
};
/**
 * The body of a `let` that binds by a function call. `tailRefs` relies on a
 * match here being the same statements as at the end of a block.
 */
const genLetBody = (ctx: GCtx, e: Expr): string => {
  const $match = genTailMatch(ctx, e);
  switch ($match._tag) {
    case "Some": {
      const { value: tail } = $match;
      return `{ ${tail} }`;
    }
    case "None": {
      return genLambdaBody(ctx, e);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `e` as the last statement of a function, in a block of its own when it is a
 * match.
 */
const genLeave = (ctx: GCtx, e: Expr): string => {
  const $match = genTailMatch(ctx, e);
  switch ($match._tag) {
    case "Some": {
      const { value: tail } = $match;
      return `{ ${tail} }`;
    }
    case "None": {
      return `return ${genExpr$(ctx, e)};`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genLabeledFill = (ctx: GCtx, labVar: string, hoist: boolean, lab: LamParam): string => {
  const $match = lab;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return genLabeledFill(ctx, labVar, hoist, inner);
    }
    case "LPLabeled": {
      const { name, optional, defaultValue } = $match;
      const access: string = `(${labVar} ?? {}).${name}`;
      const $match$ = defaultValue;
      switch ($match$._tag) {
        case "Some": {
          const { value: d } = $match$;
          return hoist
            ? `const ${name} = ${tempName(ctx, `${labVar}_${name}`)};`
            : `const ${name} = ${access} ?? (${genExpr$(ctx, d)});`;
        }
        case "None": {
          return optional ? `const ${name} = _opt(${access});` : `const ${name} = ${access};`;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return "";
    }
  }
};
const genFillDecls = (ctx: GCtx, fills: { labVar: string; labs: LamParam[] }[]): string => {
  const $match = fills;
  if ($match.length === 0) {
    return "";
  }
  return `${_Str_join(
    " ",
    map(
      (g: { labVar: string; labs: LamParam[] }) =>
        _Str_join(
          " ",
          map((lab: LamParam) => genLabeledFill(ctx, g.labVar, false, lab), g.labs),
        ),
      fills,
    ),
  )} `;
};
const genHoistedDefault = (ctx: GCtx, labVar: string, lab: LamParam): string => {
  const $match = lab;
  if ($match._tag === "LPSpanned") {
    const { param: inner } = $match;
    return genHoistedDefault(ctx, labVar, inner);
  }
  if ($match._tag === "LPLabeled" && $match.defaultValue._tag === "Some") {
    const {
      name,
      defaultValue: { value: d },
    } = $match as Extract<LamParam, { _tag: "LPLabeled" }> & {
      defaultValue: Extract<
        Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
        { _tag: "Some" }
      >;
    };
    const access: string = `(${labVar} ?? {}).${name}`;
    return `const ${tempName(ctx, `${labVar}_${name}`)} = ${access} ?? (${genExpr$(ctx, d)});`;
  }
  return "";
};
const blockNames = (e: Expr, acc: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = unblocked(e);
      if ($loopMatch._tag === "ELetIn") {
        const { name, body } = $loopMatch;
        const $recur0 = body;
        acc.add(name);
        e = $recur0;
        continue;
      }
      if ($loopMatch._tag === "ELoop") {
        const { params } = $loopMatch;
        return reduce(
          _curry(2, (s: Set<string>, p: LoopParam) => _Set_add(p.name, s)),
          _built(acc),
          params,
        );
      }
      return _built(acc);
    }
  }
};
const hoistsDefaults: <A>(ctx: GCtx, fills: ({ labs: LamParam[] } & A)[], body: Expr) => boolean =
  _curry(3, <A>(ctx: GCtx, fills: ({ labs: LamParam[] } & A)[], body: Expr) => {
    const declared: Set<string> = fillNames(
      fills,
      blockNames(body, _Set_fromArray([] as string[])),
    );
    const refs: Set<string> = reduce(
      _curry(2, (s: Set<string>, d: Expr) => exprRefs(ctx, d, s)),
      _Set_fromArray([] as string[]),
      _Array_flatMap((g: { labs: LamParam[] } & A) => paramDefaults(g.labs), fills),
    );
    return someOf((n: string) => _Set_has(n, declared), _Set_toArray(refs));
  });
const genHoistedBody = (
  ctx: GCtx,
  fills: { labVar: string; labs: LamParam[] }[],
  body: Expr,
  bound: Set<string>,
  prefix: string,
): string => {
  const $match = fills;
  if ($match.length === 0) {
    return genLambdaBodyIn(ctx, body, bound, prefix);
  }
  if ($match.length >= 1) {
    const [g, ...rest] = $match;
    const defaults: string = _Str_join(
      " ",
      map((lab: LamParam) => genHoistedDefault(ctx, g.labVar, lab), g.labs),
    );
    const labels: string = _Str_join(
      " ",
      map((lab: LamParam) => genLabeledFill(ctx, g.labVar, true, lab), g.labs),
    );
    return `{ ${prefix}${defaults} ${genHoistedBody(ctx, rest, body, bound, `${labels} `)} }`;
  }
  throw new Error("non-exhaustive match");
};
const isLambdaExpr: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const groupNamesItself = (ctx: GCtx, e: Expr): boolean => {
  let cur: Expr = e;
  const names: string[] = [] as string[];
  const values: Expr[] = [] as Expr[];
  while (true) {
    {
      const $loopMatch = cur;
      if ($loopMatch._tag === "ELetIn") {
        const { name, value, body: rest } = $loopMatch;
        if (isLambdaExpr(value) && !_Array_contains(name, names)) {
          const $recur0: Expr = rest;
          names.push(name);
          values.push(value);
          cur = $recur0;
          continue;
        }
      }
      {
        return ((refs: Set<string>) => _Array_some((n: string) => _Set_has(n, refs), names))(
          reduce(
            _curry(2, (acc: Set<string>, v: Expr) => exprRefs(ctx, v, acc)),
            _Set_fromArray([] as string[]),
            values,
          ),
        );
      }
    }
  }
};
const letBlockLoop = (
  ctx: GCtx,
  e: Expr,
  seen: Set<string>,
  decls: string[],
): [string[], Expr, Set<string>] =>
  letBlockGo(
    ctx,
    e,
    seen,
    decls,
    _Set_fromArray([] as string[]),
    _Set_fromArray([] as string[]),
    false,
  );
const letBlockGo = (
  ctx: GCtx,
  e: Expr,
  seen: Set<string>,
  decls: string[],
  outer: Set<string>,
  group: Set<string>,
  inGroup: boolean,
): [string[], Expr, Set<string>] => {
  const $match = unblocked(e);
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan, annot, value, body } = $match;
      const isLam: boolean = ((_v) => (_v._tag === "ELambda" ? true : false))(value);
      const joins: boolean = isLam && inGroup;
      const refs: Set<string> = exprRefs(ctx, value, _Set_fromArray([] as string[]));
      return _Set_has(name, seen) ||
        _Set_has(name, outer) ||
        (!joins && _Set_has(name, group)) ||
        (!isLam && _Set_has(name, refs))
        ? _tuple(decls, e, seen)
        : letBlockGo(
            ctx,
            body,
            _Set_add(name, seen),
            _Array_append(
              genConst(
                name,
                letTypeText(ctx, nameSpan, annot, value),
                genLetValue$(ctx, nameSpan, value),
              ),
              decls,
            ),
            joins
              ? outer
              : isLam
                ? _Set_union(outer, group)
                : _Set_union(_Set_union(outer, group), refs),
            joins ? _Set_union(group, refs) : isLam ? refs : _Set_fromArray([] as string[]),
            isLam,
          );
    }
    default: {
      const rest = $match;
      const $match$ = patternLet(rest);
      if ($match$._tag === "None") {
        return _tuple(decls, rest, seen);
      }
      if ($match$._tag === "Some") {
        const {
          value: [param, value, body],
        } = $match$ as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>;
        const names: Set<string> = _Set_fromArray(
          filter((n: string) => n !== "_", paramBinds(param)),
        );
        const before: Set<string> = _Set_union(
          _Set_union(outer, group),
          exprRefs(ctx, value, _Set_fromArray([] as string[])),
        );
        return someOf((n: string) => _Set_has(n, seen) || _Set_has(n, before), _Set_toArray(names))
          ? _tuple(decls, e, seen)
          : letBlockGo(
              ctx,
              body,
              _Set_union(seen, names),
              _Array_append(
                genConst(
                  genParam(param),
                  hook1(ctx.annotateLetin, exprSpan(value)),
                  genExpr$(ctx, value),
                ),
                decls,
              ),
              before,
              _Set_fromArray([] as string[]),
              false,
            );
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const letTypeText: <A>(
  ctx: GCtx,
  nameSpan: SpanAt,
  annot: Option<A>,
  value: Expr,
) => Option<string> = _curry(4, <A>(ctx: GCtx, nameSpan: SpanAt, annot: Option<A>, value: Expr) => {
  const $match = hook1(ctx.annotateLetin, exprSpan(value));
  switch ($match._tag) {
    case "Some": {
      const { value: ts } = $match;
      return Some(ts) as Option<string>;
    }
    case "None": {
      return _Option_isSome(annot) && !isLambdaExpr(value)
        ? hook1(ctx.annotateBind, nameSpan)
        : (None as Option<string>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
const genConst = (target: string, ann: Option<string>, valueJs: string): string =>
  `const ${suffixOr(target, ann)} = ${valueJs};`;
const genLetValue$ = (ctx: GCtx, nameSpan: SpanAt, value: Expr): string => {
  const js: string = genExpr$(ctx, value);
  const cast: Option<string> = hook2(ctx.annotateUnion, nameSpan, value);
  return castOr(_Option_isSome(cast) && isLambdaExpr(value) ? `(${js})` : js, cast);
};
/**
 * The value of a `let` whose name is at `nameSpan`. Without the parentheses, `as`
 * would go to the body of an arrow.
 */
export const genLetValue: _Curry<[ctx: GCtx, nameSpan: SpanAt, value: Expr], string> = _curry(
  3,
  genLetValue$,
);
const genLambdaBodyIn = (ctx: GCtx, e: Expr, bound: Set<string>, prefix: string): string => {
  const [decls, rest, seen] = letBlockLoop(ctx, e, bound, [] as string[]);
  const block: string = `${prefix}${_Str_join(" ", decls)}${length(decls) === 0 ? "" : " "}`;
  const $match = genBlockTail(ctx, rest, seen);
  switch ($match._tag) {
    case "Some": {
      const { value: tail } = $match;
      return `{ ${block}${tail} }`;
    }
    case "None": {
      return block === ""
        ? genLambdaBody(ctx, e)
        : `{ ${block}return ${length(decls) === 0 ? genLambdaBody(ctx, e) : genExpr$(ctx, rest)}; }`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genBlockTail = (ctx: GCtx, e: Expr, bound: Set<string>): Option<string> => {
  const $match = e;
  switch ($match._tag) {
    case "ELoop": {
      const { params, body } = $match;
      return loopFitsBlock(params, bound)
        ? (Some(genLoopBlock(ctx, params, body)) as Option<string>)
        : (None as Option<string>);
    }
    default: {
      return genTailMatch(ctx, e);
    }
  }
};
/**
 * The statements for a match that ends a function (`tailForm`), or for a ternary
 * around one. Its names are in blocks of their own, except the temporary.
 */
const genTailMatch = (ctx: GCtx, e: Expr): Option<string> => {
  const $match = unblocked(e);
  switch ($match._tag) {
    case "EMatch": {
      const { scrutinee, arms } = $match;
      const $match$ = tailForm(ctx, scrutinee, arms);
      if ($match$._tag === "Some" && $match$.value._tag === "TfSwitch") {
        const {
          value: { _0: cases },
        } = $match$ as Extract<Option<TailForm>, { _tag: "Some" }> & {
          value: Extract<
            Extract<Option<TailForm>, { _tag: "Some" }>["value"],
            { _tag: "TfSwitch" }
          >;
        };
        return Some(genSwitch(ctx, scrutinee, cases)) as Option<string>;
      }
      if ($match$._tag === "Some" && $match$.value._tag === "TfOptional") {
        const {
          value: { _0: fused },
        } = $match$ as Extract<Option<TailForm>, { _tag: "Some" }> & {
          value: Extract<
            Extract<Option<TailForm>, { _tag: "Some" }>["value"],
            { _tag: "TfOptional" }
          >;
        };
        return Some(
          genOptional(
            ctx,
            fused,
            _curry(3, (c: GCtx, e: Expr, names: string[]) =>
              genFunctionTail(c, e, _Set_fromArray(names)),
            ),
          ),
        ) as Option<string>;
      }
      if ($match$._tag === "Some" && $match$.value._tag === "TfIf") {
        const {
          value: { _0: split },
        } = $match$ as Extract<Option<TailForm>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<TailForm>, { _tag: "Some" }>["value"], { _tag: "TfIf" }>;
        };
        return Some(genIfs(ctx, scrutinee, split)) as Option<string>;
      }
      if ($match$._tag === "None") {
        return None as Option<string>;
      }
      throw new Error("non-exhaustive match");
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      if (needsStatements(ctx, thenE) || needsStatements(ctx, elseE)) {
        const none: Set<string> = _Set_fromArray([]);
        return Some(
          `if (${genExpr$(ctx, cond)}) { ${genFunctionTail(ctx, thenE, none)} } else { ${genFunctionTail(ctx, elseE, none)} }`,
        ) as Option<string>;
      } else {
        return None as Option<string>;
      }
    }
    default: {
      return None as Option<string>;
    }
  }
};
const armNames: (a: MatchArm) => Set<string> = (a: MatchArm) => _Set_fromArray(patBinds(a.pattern));
const genFunctionTail = (ctx: GCtx, e: Expr, bound: Set<string>): string => {
  const [decls, rest, seen] = letBlockLoop(ctx, e, bound, [] as string[]);
  const tail: string = _Option_match(
    genBlockTail(ctx, rest, seen),
    () => `return ${genExpr$(ctx, rest)};`,
    (block) => block,
  );
  return `${_Str_join(" ", decls)} ${tail}`;
};
const genFunctionCases = (ctx: GCtx, arms: MatchArm[], root: string): string =>
  _Str_join(
    " ",
    map((a: MatchArm) => {
      const label: string = ((_v) =>
        _v._tag === "PCtor"
          ? (({ ctor: name, ns }) =>
              (([, lit]: [string, string]) => `case ${jsStringLit(lit)}:`)(
                tagOf(ctx.keys, ctorKeyOf(name, ns)),
              ))(_v)
          : "default:")(a.pattern);
      const slot: string = patSlot(ctx.keys, a.pattern);
      const bind: string = bindTo(slot, root);
      return `${label} { ${bind}${genFunctionTail(ctx, a.body, armNames(a))} }`;
    }, arms),
  );
/**
 * The discriminant key a ctor `switch` reads: every arm names a ctor of one
 * type (ADR 0156), so the first ctor arm decides.
 */
const switchKey: <A>(ctx: GCtx, arms: ({ pattern: Pattern } & A)[]) => string = _curry(
  2,
  <A>(ctx: GCtx, arms: ({ pattern: Pattern } & A)[]) => {
    const $match = arms;
    if ($match.length === 0) {
      return "_tag";
    }
    if ($match.length >= 1) {
      const [a, ...rest] = $match;
      const $match$ = a.pattern;
      switch ($match$._tag) {
        case "PCtor": {
          const { ctor: name, ns } = $match$;
          const [key, ,] = tagOf(ctx.keys, ctorKeyOf(name, ns));
          return key;
        }
        default: {
          return switchKey(ctx, rest);
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * A match at the end of a block, as one `if` for each arm.
 */
const genIfs = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const [root, nested] = withTemp(ctx, "$match");
  const leave: (a: MatchArm) => string = (a: MatchArm) =>
    genFunctionTail(nested, a.body, armNames(a));
  const end: string = throwError(ctx, "non-exhaustive match");
  return `const ${root} = ${genMatched(ctx, scrutinee, arms)}; ${genArms(nested, arms, 0, root, baseType(ctx, scrutinee), leave, end)}`;
};
/**
 * A match at the end of a block, as a constructor `switch`.
 */
const genSwitch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const [root, nested] = withTemp(ctx, "$match");
  const fallback: string = someOf((a: MatchArm) => matchesAll(ctx, a.pattern), arms)
    ? ""
    : `default: { ${throwError(ctx, "non-exhaustive match")} }`;
  return `const ${root} = ${genExpr$(ctx, scrutinee)}; switch (${root}.${switchKey(ctx, arms)}) { ${genFunctionCases(nested, arms, root)} ${fallback} }`;
};
const catchAllParam = (ctx: GCtx, p: Pattern): string => {
  const $match = p;
  switch ($match._tag) {
    case "PArr": {
      const { rest } = $match;
      const $match$ = rest;
      if ($match$._tag === "Some" && $match$.value._tag === "PBind") {
        const {
          value: { name },
        } = $match$ as Extract<Option<Pattern>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Pattern>, { _tag: "Some" }>["value"], { _tag: "PBind" }>;
        };
        return `(${name})`;
      }
      return "()";
    }
    default: {
      const slot: string = patSlot(ctx.keys, p);
      return slot === "" ? "()" : `(${slot})`;
    }
  }
};
/**
 * The names that a lazy-List switch declares around the bodies of its arms.
 */
const listTemps: (ctx: GCtx) => {
  it: string;
  buf: string;
  ended: string;
  pull: string;
  whole: string;
  isList: string;
} = (ctx: GCtx) => ({
  it: tempName(ctx, "_it"),
  buf: tempName(ctx, "_b"),
  ended: tempName(ctx, "_ended"),
  pull: tempName(ctx, "_pull"),
  whole: tempName(ctx, "_l"),
  isList: tempName(ctx, "_isList"),
});
const listTail: <A>(ctx: GCtx, from: A) => string = _curry(2, <A>(ctx: GCtx, from: A) => {
  const { it, buf, ended } = listTemps(ctx);
  return `_list(function* () { for (let _i = ${show(from)}; ; _i++) { if (_i === ${buf}.length) { if (${ended}) return; const _s = ${it}.next(); if (_s.done) { ${ended} = true; return; } ${buf}.push(_s.value); } yield ${buf}[_i]; } })`;
});
const listArmGuards = (ctx: GCtx, elems: Pattern[], i: number): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      return _Array_concat(
        patConds(ctx.keys, el, `${listTemps(ctx).buf}[${show(i)}]`),
        listArmGuards(ctx, elems, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const listArmBinds = (
  ctx: GCtx,
  elems: Pattern[],
  i: number,
  base: Option<string>,
): [string[], string[]] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return _tuple([] as string[], [] as string[]);
    }
    case "Some": {
      const { value: el } = $match;
      const [restParams, restArgs] = listArmBinds(ctx, elems, i + 1, base);
      const [pat, aliases] = splitAs(el);
      const slot: string = `${listTemps(ctx).buf}[${show(i)}]`;
      const reads: string[] = patReads(ctx.keys, pat);
      const view: string = armView(ctx, pat, slot, base);
      return _tuple(
        concat(
          concat(
            reads,
            map((a: { name: string; nameSpan: SpanAt }) => a.name, aliases),
          ),
          restParams,
        ),
        concat(
          concat(
            map((_: string) => view, reads),
            map((_: { name: string; nameSpan: SpanAt }) => slot, aliases),
          ),
          restArgs,
        ),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genListArm = (
  ctx: GCtx,
  p: Pattern,
  names: string[],
  body: Expr,
  isUnion: boolean,
  base: Option<string>,
): string => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      const { elems, rest } = $match;
      const n: number = length(elems);
      const { buf, pull, isList } = listTemps(ctx);
      const guards: string[] = listArmGuards(ctx, elems, 0);
      const head: string = _Option_isSome(rest)
        ? `${pull}(${show(n)})`
        : `!${pull}(${show(n + 1)}) && ${buf}.length === ${show(n)}`;
      const tests: string[] = _Array_prepend(head, guards);
      const cond: string = _Str_join(" && ", isUnion ? _Array_prepend(isList, tests) : tests);
      const [params0, args0] = listArmBinds(ctx, elems, 0, base);
      const [params1, args1] = ((_v) =>
        _v._tag === "Some" && _v.value._tag === "PBind"
          ? (({ value: { name } }) =>
              _tuple(_Array_append(name, params0), _Array_append(listTail(ctx, n), args0)))(
              _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                  { _tag: "PBind" }
                >;
              },
            )
          : _tuple(params0, args0))(rest);
      const params: string[] = concat(params1, names);
      const args: string[] = concat(
        args1,
        map((_: string) => listTail(ctx, 0), names),
      );
      return `  if (${cond}) return ((${_Str_join(", ", params)}) => ${genLambdaBody(ctx, body)})(${_Str_join(", ", args)});`;
    }
    default: {
      return "";
    }
  }
};
const isList: (p: Pattern) => boolean = (p: Pattern) => {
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
const listMatchLoop = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
  isUnion: boolean,
  base: Option<string>,
): [string[], string] => {
  const $match = _Array_get(i, arms);
  switch ($match._tag) {
    case "None": {
      return _tuple(
        [] as string[],
        `(() => { ${throwError(ctx, "non-exhaustive lazy-list switch")} })()`,
      );
    }
    case "Some": {
      const { value: a } = $match;
      const [pat, aliases] = splitAs(a.pattern);
      const names: string[] = map((x: { name: string; nameSpan: SpanAt }) => x.name, aliases);
      if ((isListArm(pat) || isUnion) && isList(pat)) {
        const [restLines, fallback] = listMatchLoop(ctx, arms, i + 1, isUnion, base);
        return _tuple(
          _Array_prepend(genListArm(ctx, pat, names, a.body, isUnion, base), restLines),
          fallback,
        );
      } else {
        if (matchesAll(ctx, pat)) {
          const whole: string[] = patReads(ctx.keys, a.pattern);
          const temps: {
            it: string;
            buf: string;
            ended: string;
            pull: string;
            whole: string;
            isList: string;
          } = listTemps(ctx);
          const value: string = isUnion
            ? `${temps.isList} ? ${listTail(ctx, 0)} : ${temps.whole}`
            : listTail(ctx, 0);
          const args: string[] = map((_: string) => value, whole);
          return _tuple(
            [] as string[],
            length(whole) === 0
              ? genExpr$(ctx, a.body)
              : `((${_Str_join(", ", whole)}) => ${genLambdaBody(ctx, a.body)})(${_Str_join(", ", args)})`,
          );
        } else {
          return listMatchLoop(ctx, arms, i + 1, isUnion, base);
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genListMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const { it, buf, ended, pull, whole, isList } = listTemps(ctx);
  const test: Option<string> = _Option_flatMap(
    (a: MatchArm) => {
      const [pat, ,] = splitAs(a.pattern);
      return listTest(ctx.keys, pat, whole);
    },
    _Array_find((a: MatchArm) => isListArm(a.pattern), arms),
  );
  const bufferType: Option<string> = hook1(ctx.listBuffer, scrutinee);
  const base: Option<string> = _Option_map((_: string) => `(typeof ${buf})[number]`, bufferType);
  const [armLines, fallback] = listMatchLoop(ctx, arms, 0, _Option_isSome(test), base);
  const [items, count] = _Option_mapOr(
    _tuple("", ""),
    (ts: string) => _tuple(`: ${ts}`, ": number"),
    bufferType,
  );
  const item: string = ((_v) =>
    _v._tag === "Some" && (({ value: t }) => hidesTags(ctx, scrutinee))(_v)
      ? (({ value: t }) => `_s.value as ${t}`)(_v)
      : "_s.value")(base);
  const value: string = genExpr$(ctx, scrutinee);
  const [param, start, arg] = _Option_match(
    test,
    () => _tuple(it, "", `${value}[Symbol.iterator]()`),
    (cond) =>
      _tuple(
        whole,
        `const ${isList} = ${cond}; const ${it} = (${isList} ? ${whole} : [])[Symbol.iterator](); `,
        value,
      ),
  );
  return concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  `((${param}) => { ${start}const ${buf}${items} = []; let ${ended} = false; `,
                  `const ${pull} = (_n${count}) => { while (${buf}.length < _n && !${ended}) { const _s = ${it}.next(); `,
                ),
                `if (_s.done) ${ended} = true; else ${buf}.push(${item}); } return ${buf}.length >= _n; };
`,
              ),
              _Str_join("\n", armLines),
            ),
            "\n  return ",
          ),
          fallback,
        ),
        ";\n})(",
      ),
      arg,
    ),
    ")",
  );
};
const matchArmsLoop = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
): [string[], Option<[Pattern, Expr]>] => {
  const $match = _Array_get(i, arms);
  switch ($match._tag) {
    case "None": {
      return _tuple([] as string[], None as Option<[Pattern, Expr]>);
    }
    case "Some": {
      const { value: a } = $match;
      const [restLines, restCatch] = matchArmsLoop(ctx, arms, i + 1);
      return _Option_isNone(a.guard) && matchesAll(ctx, a.pattern)
        ? _tuple(restLines, Some(_tuple(a.pattern, a.body)) as Option<[Pattern, Expr]>)
        : _tuple(
            _Array_prepend(
              `  ${_Option_isSome(a.guard) ? genGuardArm(ctx, a.pattern, a.body, a.guard) : genWithArm(ctx, a.pattern, a.body)}`,
              restLines,
            ),
            restCatch,
          );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Any eager-array arm? Decides the ADR 0038 close-out below.
 */
const hasArrArm: <A>(arms: ({ pattern: Pattern } & A)[]) => boolean = <A>(
  arms: ({ pattern: Pattern } & A)[],
) =>
  someOf((a: { pattern: Pattern } & A) => {
    const $match = a.pattern;
    switch ($match._tag) {
      case "PArr": {
        return true;
      }
      default: {
        return false;
      }
    }
  }, arms);
/**
 * The matched value `root` as an arm's bindings see it: cast to the arm's
 * narrowed type when the tests do not narrow it themselves and that type refines
 * the base. The tests just proved the cast, as they prove the `_v is T` predicate
 * of the `match()` form.
 */
const armView = (ctx: GCtx, p: Pattern, root: string, base: Option<string>): string => {
  const $match = base;
  if ($match._tag === "Some") {
    const { value: b } = $match;
    if (!isShallowArm(ctx, p)) {
      const target: string = patTarget(ctx.keys, p, b);
      return target === b ? root : `(${root} as ${target})`;
    }
  }
  return root;
};
/**
 * Run `body` under the pattern's bindings, destructured from `view`.
 */
const underBinds = (ctx: GCtx, p: Pattern, view: string, body: string): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      const slot: string = patSlot(ctx.keys, pat);
      return slot === ""
        ? `((${name}) => ${body})(${view})`
        : `((${name}) => ((${slot}) => ${body})(${name}))(${view})`;
    }
    default: {
      const slot: string = patSlot(ctx.keys, p);
      return slot === "" ? body : `((${slot}) => ${body})(${view})`;
    }
  }
};
const ternArmTest = (
  ctx: GCtx,
  p: Pattern,
  guardOpt: Option<Expr>,
  base: Option<string>,
): string => {
  const value: string = tempName(ctx, "_v");
  const conds: string[] = patConds(ctx.keys, p, value);
  const all: string[] = _Option_match(
    guardOpt,
    () => conds,
    (g) =>
      _Array_append(
        underBinds(ctx, p, armView(ctx, p, value, base), `(${genExpr$(ctx, g)})`),
        conds,
      ),
  );
  return length(all) === 0 ? "true" : _Str_join(" && ", all);
};
const ternArms = (ctx: GCtx, arms: MatchArm[], i: number, base: Option<string>): string => {
  const $match = _Array_get(i, arms);
  switch ($match._tag) {
    case "None": {
      return `(() => { ${throwError(ctx, "non-exhaustive match")} })()`;
    }
    case "Some": {
      const { value: a } = $match;
      const body: string = `(${genLambdaBody(ctx, a.body)})`;
      if (_Option_isNone(a.guard) && matchesAll(ctx, a.pattern)) {
        const $match$ = catchAllParam(ctx, a.pattern);
        if ($match$ === "()") {
          return body;
        }
        {
          const param = $match$;
          return `(${param} => ${body})(${tempName(ctx, "_v")})`;
        }
      } else {
        return `${ternArmTest(ctx, a.pattern, a.guard, base)}
    ? ${underBinds(ctx, a.pattern, armView(ctx, a.pattern, tempName(ctx, "_v"), base), body)}
    : ${ternArms(ctx, arms, i + 1, base)}`;
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genFusedMatch = (ctx: GCtx, fused: FusedMatch): string => {
  const value: string = tempName(ctx, "$optional");
  return `((${value}) => { if (${value} != null) { ${bindTo(fused.binding, value)}return ${genExpr$(ctx, fused.present)}; } return ${genExpr$(ctx, fused.absent)}; })(${genMember(ctx, fused.target)}.${fused.field})`;
};
const baseType = (ctx: GCtx, scrutinee: Expr): Option<string> =>
  _Option_map(
    (t: string) => (isRawRead(scrutinee) ? `Extract<${t}, { _tag: "Some" }>["value"]` : t),
    hook1(ctx.guardBaseType, scrutinee),
  );
const genMatch = (ctx: GCtx, scrutinee: Expr, arms0: MatchArm[]): string => {
  const $match = matchForm(ctx, scrutinee, arms0);
  switch ($match._tag) {
    case "MfFused": {
      const { _0: fused } = $match;
      return genFusedMatch(ctx, fused);
    }
    case "MfBuiltin": {
      const { _0: plan } = $match;
      return genBuiltinMatch(ctx, scrutinee, plan);
    }
    case "MfList": {
      const { _0: arms } = $match;
      return genListMatch(ctx, scrutinee, arms);
    }
    case "MfTernary": {
      const { _0: arms } = $match;
      return `((${tempName(ctx, "_v")}) => ${ternArms(ctx, arms, 0, baseType(ctx, scrutinee))})(${genScrutinee(ctx, scrutinee)})`;
    }
    case "MfChain": {
      const { _0: arms } = $match;
      return genMatchChain(ctx, scrutinee, arms);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genBuiltinHandler = (ctx: GCtx, binding: string, body: Expr): string => {
  const bound: Set<string> =
    binding === "" ? _Set_fromArray([] as string[]) : _Set_fromArray([binding]);
  return `(${binding}) => ${genLambdaBodyIn(ctx, body, bound, "")}`;
};
const genBuiltinMatch = (ctx: GCtx, scrutinee: Expr, plan: BuiltinMatchPlan): string =>
  `${plan.helper}(${genExpr$(ctx, scrutinee)}, ${genBuiltinHandler(ctx, plan.leftBinding, plan.left)}, ${genBuiltinHandler(ctx, plan.rightBinding, plan.right)})`;
/**
 * The `@onrails/pattern` chain.
 */
const genMatchChain = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const [armLines, catchAll] = matchArmsLoop(ctx, arms, 0);
  const tail: string = ((_v) =>
    _v._tag === "Some"
      ? (({ value: [p, body] }) =>
          `  .otherwise(${catchAllParam(ctx, p)} => ${genLambdaBody(ctx, body)})`)(
          _v as Extract<Option<[Pattern, Expr]>, { _tag: "Some" }>,
        )
      : _v._tag === "None"
        ? hasArrArm(arms)
          ? `  .otherwise(() => { ${throwError(ctx, "non-exhaustive match")} })`
          : "  .exhaustive()"
        : (() => {
            throw new Error("non-exhaustive match");
          })())(catchAll);
  return _Str_join(
    "\n",
    _Array_concat(_Array_prepend(`match(${genScrutinee(ctx, scrutinee)})`, armLines), [tail]),
  );
};
const genGuardArm = (ctx: GCtx, p: Pattern, body: Expr, guardOpt: Option<Expr>): string => {
  const value: string = tempName(ctx, "_v");
  const conds0: string[] = patConds(ctx.keys, p, value);
  const slot: string = ((_v) =>
    _v._tag === "PAs" ? (({ pat }) => patSlot(ctx.keys, pat))(_v) : patSlot(ctx.keys, p))(p);
  const conds: string[] = _Option_match(
    guardOpt,
    () => conds0,
    (g) => {
      const $match = p;
      switch ($match._tag) {
        case "PAs": {
          const { name } = $match;
          return _Array_append(
            slot === ""
              ? `((${name}) => ${genExpr$(ctx, g)})(${value})`
              : `((${name}) => ((${slot}) => ${genExpr$(ctx, g)})(${name}))(${value})`,
            conds0,
          );
        }
        default: {
          return _Array_append(
            slot === "" ? `(${genExpr$(ctx, g)})` : `((${slot}) => ${genExpr$(ctx, g)})(${value})`,
            conds0,
          );
        }
      }
    },
  );
  const test: string = length(conds) === 0 ? "true" : _Str_join(" && ", conds);
  const handler: string = ((_v) =>
    _v._tag === "PAs"
      ? (({ name }) =>
          `(${name}) => ${slot === "" ? genLambdaBody(ctx, body) : `((${slot}) => ${genLambdaBody(ctx, body)})(${name})`}`)(
          _v,
        )
      : `${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)}`)(p);
  return `.with((${value}) => ${test}, ${handler})`;
};
const recordLits: <A>(fields: ({ pat: Pattern; label: string } & A)[], i: number) => string[] =
  _curry(2, <A>(fields: ({ pat: Pattern; label: string } & A)[], i: number) => {
    const $match = _Array_get(i, fields);
    switch ($match._tag) {
      case "None": {
        return [] as string[];
      }
      case "Some": {
        const { value: f } = $match;
        const rest: string[] = recordLits(fields, i + 1);
        const $match$ = f.pat;
        switch ($match$._tag) {
          case "PLit": {
            return _Array_prepend(`${f.label}: ${litValue(f.pat)}`, rest);
          }
          case "PBool": {
            return _Array_prepend(`${f.label}: ${litValue(f.pat)}`, rest);
          }
          case "PStr": {
            return _Array_prepend(`${f.label}: ${litValue(f.pat)}`, rest);
          }
          default: {
            return rest;
          }
        }
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
const ctorArgParts = (
  ctx: GCtx,
  ctor: string,
  args: Pattern[],
  i: number,
): [string[], string[]] => {
  const $match = _Array_get(i, args);
  switch ($match._tag) {
    case "None": {
      return _tuple([] as string[], [] as string[]);
    }
    case "Some": {
      const { value: a } = $match;
      const [restBinds, restLits] = ctorArgParts(ctx, ctor, args, i + 1);
      const key: string = keyAt(ctx, ctor, i);
      const $match$ = a;
      switch ($match$._tag) {
        case "PBind": {
          const { name } = $match$;
          return _tuple(
            _Array_prepend(key === name ? key : `${key}: ${name}`, restBinds),
            restLits,
          );
        }
        case "PLit": {
          return _tuple(restBinds, _Array_prepend(`${key}: ${litValue(a)}`, restLits));
        }
        case "PBool": {
          return _tuple(restBinds, _Array_prepend(`${key}: ${litValue(a)}`, restLits));
        }
        case "PStr": {
          return _tuple(restBinds, _Array_prepend(`${key}: ${litValue(a)}`, restLits));
        }
        default: {
          return _tuple(restBinds, restLits);
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genWithArm = (ctx: GCtx, p: Pattern, body: Expr): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return genGuardArm(ctx, p, body, None as Option<Expr>);
    }
    case "PArr": {
      return genGuardArm(ctx, p, body, None as Option<Expr>);
    }
    case "PTuple": {
      return genGuardArm(ctx, p, body, None as Option<Expr>);
    }
    case "POr": {
      return genGuardArm(ctx, p, body, None as Option<Expr>);
    }
    case "PLit": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PBool": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PStr": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PRecord": {
      const { fields } = $match;
      if (allOf((f: PatField) => isFlatSub(f.pat), fields)) {
        const lits: string[] = recordLits(fields, 0);
        const slot: string = patSlot(ctx.keys, p);
        return `.with({ ${_Str_join(", ", lits)} }, ${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)})`;
      } else {
        return genGuardArm(ctx, p, body, None as Option<Expr>);
      }
    }
    case "PCtor": {
      const { ctor: ctor0, args, ns } = $match;
      if (allOf(isFlatSub, args)) {
        const ctor: string = ctorKeyOf(ctor0, ns);
        const [binds, litFields] = ctorArgParts(ctx, ctor, args, 0);
        const [key, lit] = tagOf(ctx.keys, ctor);
        const patObj: string = _Str_join(
          ", ",
          _Array_prepend(`${key}: ${jsStringLit(lit)}`, litFields),
        );
        const param: string = length(binds) === 0 ? "()" : `({ ${_Str_join(", ", binds)} })`;
        return `.with({ ${patObj} }, ${param} => ${genLambdaBody(ctx, body)})`;
      } else {
        return genGuardArm(ctx, p, body, None as Option<Expr>);
      }
    }
    default: {
      return genGuardArm(ctx, p, body, None as Option<Expr>);
    }
  }
};
