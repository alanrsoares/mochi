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
import type { BuiltinMatchPlan, CallForm, FusedMatch } from "./forms";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_range,
  _Array_some,
  _Array_take,
  _List_concat,
  _Map_get,
  _Option_contains,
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
  _Set_toArray,
  _Set_union,
  _Str_chars,
  _Str_codeAt,
  _Str_join,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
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
  concat,
  eq,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { paramDefaults, unblocked } from "../ast/walk";
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import * as Forms from "./forms";
import { allOf, patConds, patReads, patSlot, patTarget, someOf } from "./pattern";
import { jsStringLit, litValue } from "./literals";
import { ctorKeyOf, tagOf } from "../ast/ctors";
import { hook1, hostName, tempName, throwError } from "./gen-ctx";
import { collapseLambda, fillNames, genParam, paramNameSet } from "./lam-params";
import {
  GrowAll,
  GrowPush,
  growOf,
  hasRecur,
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
  CfFold,
  CfHas,
  CfHelper,
  CfInfix,
  CfNot,
  CfPlain,
  CfRecord,
  CfTagTest,
  curries,
  FfEmpty,
  FfMember,
  FfRuntime,
  fieldForm,
  fusedMatch,
  isCatchAll,
  isFlatSub,
  isListArm,
  isNullaryCtor,
  isShallowArm,
  mapHelper,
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
  tailSwitch,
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
const bareParamAnnots: ParamAnnots = { generics: "", params: [] as Option<string>[] };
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
 * A call in the form that `callForm` chose. An applied parametric ctor
 * (`Ok("")`), or a helper returning one, leaves a type param its arguments do not determine free, so tsc widens it
 * to `unknown`. Cast the call to its resolved type (ADR 0043 / 0164). Gated
 * on a bare-ref callee; the hook decides which callees need it.
 */
const genCall = (ctx: GCtx, e: Expr, fn: Expr, args: Expr[], origin: Option<string>): string => {
  const applied: (a: string) => string = (callee: string) =>
    castOr(
      `${callee}(${_Str_join(
        ", ",
        map((a: Expr) => genExpr$(ctx, a), args),
      )})`,
      isRefCallee(fn) ? hook1(ctx.annotateCall, e) : (None as Option<string>),
    );
  return ((_v) =>
    _v._tag === "CfInfix"
      ? (({ _0: op, _1: left, _2: right }) =>
          `(${genExpr$(ctx, left)} ${op} ${genExpr$(ctx, right)})`)(_v)
      : _v._tag === "CfTagTest"
        ? (({ _0: op, _1: value, _2: ctor }) =>
            (([key, lit]: [string, string]) =>
              `(${genMember(ctx, value)}.${key} ${op} ${jsStringLit(lit)})`)(
              tagOf(ctx.keys, ctor),
            ))(_v)
        : _v._tag === "CfRecord"
          ? (({ _0: op, _1: left, _2: right, _3: fields, _4: [eqName] }) =>
              recordEq(op, genExpr$(ctx, left), genExpr$(ctx, right), fields, eqName))(
              _v as Extract<CallForm, { _tag: "CfRecord" }>,
            )
          : _v._tag === "CfNot"
            ? (({ _0: operand }) => `!(${genExpr$(ctx, operand)})`)(_v)
            : _v._tag === "CfFold"
              ? (({ _0: ps, _1: body, _2: sp, _3: init, _4: xs, _5: built }) =>
                  (([arrow, ,]: [string, number]) => {
                    const fold: string = `${genMember(ctx, xs)}.reduce(${arrow}, ${genExpr$(ctx, init)})`;
                    return _Option_mapOr(
                      fold,
                      (b: [string, string]) =>
                        (([name, ,]: [string, string]) => `${name}(${fold})`)(b),
                      built,
                    );
                  })(genArrow$(ctx, ps, body, sp, "")))(_v)
              : _v._tag === "CfChar"
                ? (({ _0: method, _1: absent, _2: index, _3: text }) =>
                    ((i: string) =>
                      ((s: string) =>
                        `(${genInBounds(ctx, i, s)} ? ${s}.${method}(${i}) : ${absent})`)(
                        genMember(ctx, text),
                      ))(genExpr$(ctx, index)))(_v)
                : _v._tag === "CfHas"
                  ? (({ _0: index, _1: xs }) =>
                      genInBounds(ctx, genExpr$(ctx, index), genMember(ctx, xs)))(_v)
                  : _v._tag === "CfAt"
                    ? (({ _0: index, _1: xs }) => `${genMember(ctx, xs)}[${genExpr$(ctx, index)}]`)(
                        _v,
                      )
                    : _v._tag === "CfHelper"
                      ? (({ _0: callee }) => applied(callee))(_v)
                      : _v._tag === "CfPlain"
                        ? _Option_match(
                            overApplied(ctx, fn, args, origin),
                            () => applied(genCalleeFor(ctx, fn, length(args))),
                            (split) => split,
                          )
                        : (() => {
                            throw new Error("non-exhaustive match");
                          })())(callForm(ctx, fn, args, origin));
};
const genInBounds = (ctx: GCtx, i: string, xs: string): string =>
  `${hostName(ctx, "Number")}.isInteger(${i}) && ${i} >= 0 && ${i} < ${xs}.length`;
const jsxHasSpread: (children: SeqElem[]) => boolean = (children: SeqElem[]) =>
  ((_v) =>
    _v.length === 0
      ? false
      : _v.length >= 1 && _v[0]._tag === "SESpread"
        ? true
        : _v.length >= 1
          ? (([, ...rest]) => jsxHasSpread(rest))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(children);
const jsxAttrs = (ctx: GCtx, fields: Field[], spread: Option<Expr>): string => {
  const head: string = _Option_match(
    spread,
    () => "",
    (value) => ` {...${genExpr$(ctx, value)}}`,
  );
  return `${head}${_Str_join(
    "",
    map(
      (f: Field) =>
        ((_v) =>
          _v._tag === "EBool" && _v.value === true
            ? ` ${f.name}`
            : ((value) => ` ${f.name}={${genExpr$(ctx, value)}}`)(_v))(f.value),
      fields,
    ),
  )}`;
};
/**
 * Re-fold only the parser's provenance-tagged `h(tag, props, children)`.
 * A source-written `h(...)` remains a call, and child spreads retain that
 * call form because JSX has no equivalent spread-child syntax.
 */
const tsxArgs = (ctx: GCtx, args: Expr[]): Option<string> =>
  ((_v) =>
    _v.length === 3 && _v[1]._tag === "ERecord" && _v[2]._tag === "EArr"
      ? (([tag, { fields, spread }, { elements: children }]) =>
          jsxHasSpread(children)
            ? (None as Option<string>)
            : ((fragment: boolean) =>
                ((name: string) =>
                  ((attrs: string) =>
                    length(children) === 0 && !fragment
                      ? (Some(`<${name}${attrs} />`) as Option<string>)
                      : ((body: string) =>
                          fragment
                            ? (Some(`<>${body}</>`) as Option<string>)
                            : (Some(`<${name}${attrs}>${body}</${name}>`) as Option<string>))(
                          _Str_join(
                            "",
                            map((child: SeqElem) => {
                              const $match = child;
                              switch ($match._tag) {
                                case "SEExpr": {
                                  const { expr: value } = $match;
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
                          ),
                        ))(jsxAttrs(ctx, fields, spread)))(
                  fragment
                    ? ""
                    : ((_v) =>
                        _v._tag === "EStr" ? (({ value }) => value)(_v) : genMember(ctx, tag))(tag),
                ))(((_v) => (_v._tag === "EStr" && _v.value === "Fragment" ? true : false))(tag)))(
          _v as [
            Expr[][number],
            Extract<Expr[][number], { _tag: "ERecord" }>,
            Extract<Expr[][number], { _tag: "EArr" }>,
          ],
        )
      : (None as Option<string>))(args);
const tsxCall = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  !ctx.preserveJsx
    ? (None as Option<string>)
    : ((_v) =>
        _v._tag === "Some" && _v.value === "jsx"
          ? ((_v) =>
              _v._tag === "ERef" && _v.name === "h"
                ? tsxArgs(ctx, args)
                : (None as Option<string>))(fn)
          : (None as Option<string>))(origin);
const genArrow$ = (
  ctx: GCtx,
  params: LamParam[],
  body: Expr,
  sp: SpanAt,
  ret: string,
): [string, number] =>
  (([cparams, cbody, fills]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) => {
    const bound: Set<string> = fillNames(fills, paramNameSet(cparams, new Set<string>()));
    const annots: ParamAnnots = paramAnnotsFor(ctx.annotateParams, sp, length(cparams));
    const bodyJs: string = hoistsDefaults(ctx, fills, cbody)
      ? genHoistedBody(ctx, fills, cbody, bound, "")
      : genLambdaBodyIn(ctx, cbody, bound, genFillDecls(ctx, fills));
    return _tuple(
      `${annots.generics}(${_Str_join(", ", annotatedParams(cparams, annots.params, 0))})${ret} => ${bodyJs}`,
      length(cparams),
    );
  })(collapseLambda(params, body));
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
 * A call with more arguments than its top-level callee takes (ADR 0200):
 * the callee gets its own arguments, and each one left applies the result,
 * one at a time, so a result of any arity sees all of them.
 */
const overApplied = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  ((_v) =>
    _v[0]._tag === "ERef" && _v[1]._tag === "None"
      ? (([{ name }]) =>
          ((_v) =>
            _v._tag === "Some" && (({ value: n }) => length(args) > n)(_v)
              ? (({ value: n }) =>
                  ((own: string) =>
                    ((first: string) =>
                      Some(
                        reduce(
                          _curry(2, (acc: string, a: Expr) => `${acc}(${genExpr$(ctx, a)})`),
                          first,
                          _Array_drop(n, args),
                        ),
                      ) as Option<string>)(`${genCalleeFor(ctx, fn, n)}(${own})`))(
                    nullaryUnit(_Map_get(name, ctx.arity), args)
                      ? ""
                      : _Str_join(
                          ", ",
                          map((a: Expr) => genExpr$(ctx, a), _Array_take(n, args)),
                        ),
                  ))(_v)
              : (None as Option<string>))(_Option_map(callLevel, _Map_get(name, ctx.arity))))(
          _v as [
            Extract<[Expr, Option<string>][0], { _tag: "ERef" }>,
            Extract<[Expr, Option<string>][1], { _tag: "None" }>,
          ],
        )
      : (None as Option<string>))(_tuple(fn, origin));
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
const genExpr$ = (ctx: GCtx, e: Expr): string =>
  ((_v) =>
    _v._tag === "ENum"
      ? (({ raw }) => raw)(_v)
      : _v._tag === "EUnit"
        ? "undefined"
        : _v._tag === "EBool"
          ? (({ value }) => (value ? "true" : "false"))(_v)
          : _v._tag === "EStr"
            ? (({ value }) => jsStringLit(value))(_v)
            : _v._tag === "ERef"
              ? (({ name }) =>
                  castOr(
                    name,
                    isNullaryCtor(name, ctx.keys)
                      ? hook1(ctx.annotateEmpty, e)
                      : (None as Option<string>),
                  ))(_v)
              : _v._tag === "ECall" &&
                  _v.args.length === 1 &&
                  _v.origin._tag === "Some" &&
                  _v.origin.value === "glsl"
                ? (({ args: [text] }) =>
                    castOr(
                      genExpr$(ctx, text),
                      _Option_map((ts: string) => `unknown as ${ts}`, hook1(ctx.annotateCall, e)),
                    ))(
                    _v as Extract<Expr, { _tag: "ECall" }> & {
                      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
                    },
                  )
                : _v._tag === "ECall"
                  ? (({ fn, args, origin }) =>
                      _Option_match(
                        tsxCall(ctx, fn, args, origin),
                        () => genCall(ctx, e, fn, args, origin),
                        (jsx) => jsx,
                      ))(_v)
                  : _v._tag === "ELambda"
                    ? (({ params, body, span: sp }) =>
                        (([arrow, arity]: [string, number]) =>
                          curries(ctx, arity, sp)
                            ? `_curry(${show(callLevel(arity))}, ${arrow})`
                            : arrow)(genArrow$(ctx, params, body, sp, "")))(_v)
                    : _v._tag === "ELetIn" &&
                        _v.value._tag === "ELambda" &&
                        groupNamesItself(ctx, e)
                      ? `(() => ${genLambdaBodyIn(ctx, e, _Set_fromArray([] as string[]), "")})()`
                      : _v._tag === "ELetIn"
                        ? (({ name, value, body }) =>
                            ((param: string) =>
                              `((${param}) => ${genLetBody(ctx, body)})(${genExpr$(ctx, value)})`)(
                              suffixOr(name, hook1(ctx.annotateLetin, value)),
                            ))(_v)
                        : _v._tag === "ELetBind"
                          ? (({ param, monad, value, body }) =>
                              ((rt: string) =>
                                ((f: string) =>
                                  ((v: string) => {
                                    const $match = bindTwin(ctx, monad);
                                    switch ($match._tag) {
                                      case "Some": {
                                        const { value: raw } = $match;
                                        return `${raw}(${f}, ${v})`;
                                      }
                                      case "None": {
                                        return ctx.flattenPipe
                                          ? `${rt}(${f}, ${v})`
                                          : `${rt}(${f})(${v})`;
                                      }
                                      default: {
                                        throw new Error("non-exhaustive match");
                                      }
                                    }
                                  })(genExpr$(ctx, value)))(
                                  `(${genParam(param)}) => ${genLambdaBody(ctx, body)}`,
                                ))(bindRuntime(monad)))(_v)
                          : _v._tag === "EPipe"
                            ? (({ left, right, fast, span: sp }) =>
                                ((_v) =>
                                  _v._tag === "PfCall"
                                    ? (({ _0: call }) => genExpr$(ctx, call))(_v)
                                    : _v._tag === "PfFlat"
                                      ? (({ _0: fn, _1: args }) =>
                                          `${genCalleeFor(ctx, fn, length(args))}(${_Str_join(
                                            ", ",
                                            map((a: Expr) => genExpr$(ctx, a), args),
                                          )})`)(_v)
                                      : _v._tag === "PfApply"
                                        ? `${genCallee(ctx, right)}(${genExpr$(ctx, left)})`
                                        : (() => {
                                            throw new Error("non-exhaustive match");
                                          })())(pipeForm(ctx, left, right, fast, sp)))(_v)
                            : _v._tag === "EDo" && _v.exprs.length === 1
                              ? (({ exprs: [only] }) => genMember(ctx, unblocked(only)))(
                                  _v as Extract<Expr, { _tag: "EDo" }>,
                                )
                              : _v._tag === "EDo"
                                ? (({ exprs }) => genDo(ctx, exprs))(_v)
                                : _v._tag === "ETernary"
                                  ? (({ cond, thenE, elseE }) =>
                                      `(${genExpr$(ctx, cond)} ? ${genExpr$(ctx, thenE)} : ${genExpr$(ctx, elseE)})`)(
                                      _v,
                                    )
                                  : _v._tag === "EMatch"
                                    ? (({ scrutinee, arms }) => genMatch(ctx, scrutinee, arms))(_v)
                                    : _v._tag === "ELoop"
                                      ? (({ params, body }) =>
                                          `(() => { ${genLoopBlock(ctx, params, body)} })()`)(_v)
                                      : _v._tag === "ERecur"
                                        ? (({ args }) =>
                                            `_recur(${_Str_join(
                                              ", ",
                                              map((a: Expr) => genExpr$(ctx, a), args),
                                            )})`)(_v)
                                        : _v._tag === "ERecord"
                                          ? (({ fields, spread }) =>
                                              ((fieldStrs: string) => {
                                                const $match = spread;
                                                switch ($match._tag) {
                                                  case "None": {
                                                    return length(fields) === 0
                                                      ? "{}"
                                                      : `{ ${fieldStrs} }`;
                                                  }
                                                  case "Some": {
                                                    const { value: s } = $match;
                                                    const spreadStr: string = `...${genExpr$(ctx, s)}`;
                                                    return length(fields) === 0
                                                      ? `{ ${spreadStr} }`
                                                      : `{ ${spreadStr}, ${fieldStrs} }`;
                                                  }
                                                  default: {
                                                    throw new Error("non-exhaustive match");
                                                  }
                                                }
                                              })(
                                                _Str_join(
                                                  ", ",
                                                  map(
                                                    (f: Field) =>
                                                      `${isJsIdent(f.name) ? f.name : jsStringLit(f.name)}: ${genExpr$(ctx, f.value)}`,
                                                    fields,
                                                  ),
                                                ),
                                              ))(_v)
                                          : _v._tag === "EField"
                                            ? (({ target, name, optional }) =>
                                                ((_v) =>
                                                  _v._tag === "FfEmpty" && _v._0 === "List"
                                                    ? "_list(function* () {})"
                                                    : _v._tag === "FfEmpty"
                                                      ? (({ _0: ns }) =>
                                                          `new ${_Option_unwrapOr(ns, hook1(ctx.annotateEmpty, e))}()`)(
                                                          _v,
                                                        )
                                                      : _v._tag === "FfRuntime"
                                                        ? (({ _0: rt }) => rt)(_v)
                                                        : _v._tag === "FfMember"
                                                          ? ((member: string) =>
                                                              optional
                                                                ? `_opt(${member})`
                                                                : member)(
                                                              `${genMember(ctx, target)}.${name}`,
                                                            )
                                                          : (() => {
                                                              throw new Error(
                                                                "non-exhaustive match",
                                                              );
                                                            })())(fieldForm(ctx, target, name)))(_v)
                                            : _v._tag === "ETuple"
                                              ? (({ elements }) =>
                                                  ((elems: string) =>
                                                    ctx.tupleHelper
                                                      ? `_tuple(${elems})`
                                                      : `[${elems}]`)(
                                                    _Str_join(
                                                      ", ",
                                                      map(
                                                        (el: Expr) => genExpr$(ctx, el),
                                                        elements,
                                                      ),
                                                    ),
                                                  ))(_v)
                                              : _v._tag === "EArr"
                                                ? (({ elements }) =>
                                                    ((body: string) =>
                                                      castOr(
                                                        body,
                                                        length(elements) === 0
                                                          ? hook1(ctx.annotateEmpty, e)
                                                          : (None as Option<string>),
                                                      ))(
                                                      `[${_Str_join(
                                                        ", ",
                                                        map(
                                                          (el: SeqElem) => genSeqSlot(ctx, el),
                                                          elements,
                                                        ),
                                                      )}]`,
                                                    ))(_v)
                                                : _v._tag === "EList"
                                                  ? (({ elements }) => genList(ctx, elements))(_v)
                                                  : _v._tag === "ESet"
                                                    ? (({ elements }) =>
                                                        ((items: string) =>
                                                          ((_v) =>
                                                            _v._tag === "None"
                                                              ? `new Set([${items}])`
                                                              : _v._tag === "Some"
                                                                ? (({ value: [callee] }) =>
                                                                    `${callee}([${items}])`)(
                                                                    _v as Extract<
                                                                      Option<[string, string]>,
                                                                      { _tag: "Some" }
                                                                    >,
                                                                  )
                                                                : (() => {
                                                                    throw new Error(
                                                                      "non-exhaustive match",
                                                                    );
                                                                  })())(setHelper(ctx, elements)))(
                                                          _Str_join(
                                                            ", ",
                                                            map(
                                                              (el: SeqElem) => genSeqSlot(ctx, el),
                                                              elements,
                                                            ),
                                                          ),
                                                        ))(_v)
                                                    : _v._tag === "EMap"
                                                      ? (({ entries }) =>
                                                          _Option_match(
                                                            length(entries) === 0
                                                              ? hook1(ctx.annotateEmpty, e)
                                                              : (None as Option<string>),
                                                            () => {
                                                              const helper: Option<
                                                                [string, string]
                                                              > = mapHelper(ctx, entries);
                                                              const pairs: string = _Str_join(
                                                                ", ",
                                                                map((en: MapEntry) => {
                                                                  const kv: string = `${genExpr$(ctx, en.key)}, ${genExpr$(ctx, en.value)}`;
                                                                  return ctx.tupleHelper &&
                                                                    _Option_isSome(helper)
                                                                    ? `_tuple(${kv})`
                                                                    : `[${kv}]`;
                                                                }, entries),
                                                              );
                                                              return ((_v) =>
                                                                _v._tag === "None"
                                                                  ? `new Map([${pairs}])`
                                                                  : _v._tag === "Some"
                                                                    ? (({ value: [callee] }) =>
                                                                        `${callee}([${pairs}])`)(
                                                                        _v as Extract<
                                                                          Option<[string, string]>,
                                                                          { _tag: "Some" }
                                                                        >,
                                                                      )
                                                                    : (() => {
                                                                        throw new Error(
                                                                          "non-exhaustive match",
                                                                        );
                                                                      })())(helper);
                                                            },
                                                            (t) => `new ${t}()`,
                                                          ))(_v)
                                                      : _v._tag === "EInterp"
                                                        ? (({ parts }) =>
                                                            ((body: string) => `\`${body}\``)(
                                                              _Str_join(
                                                                "",
                                                                map((p: InterpPart) => {
                                                                  const $match = p;
                                                                  switch ($match._tag) {
                                                                    case "IPLit": {
                                                                      const { value } = $match;
                                                                      return escapeTemplateLiteral(
                                                                        value,
                                                                      );
                                                                    }
                                                                    case "IPExpr": {
                                                                      const { expr: ex } = $match;
                                                                      return `\${${genExpr$(ctx, ex)}}`;
                                                                    }
                                                                    default: {
                                                                      throw new Error(
                                                                        "non-exhaustive match",
                                                                      );
                                                                    }
                                                                  }
                                                                }, parts),
                                                              ),
                                                            ))(_v)
                                                        : (() => {
                                                            throw new Error("non-exhaustive match");
                                                          })())(e);
export const genExpr: _Curry<[ctx: GCtx, e: Expr], string> = _curry(2, genExpr$);
const genDo = (ctx: GCtx, exprs: Expr[]): string => `(() => { ${genDoSteps(ctx, exprs)} })()`;
const genDoSteps = (ctx: GCtx, exprs: Expr[]): string =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => `return ${genExpr$(ctx, last)};`)(_v)
      : _v.length >= 1
        ? (([first, ...rest]) => `${genExpr$(ctx, first)}; ${genDoSteps(ctx, rest)}`)(_v)
        : _v.length === 0
          ? throwError(ctx, "empty do block")
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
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
const genLoopMatchArms = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
  root: string,
  params: LoopParam[],
  end: string,
): string => {
  const $match = _Array_get(i, arms);
  switch ($match._tag) {
    case "None": {
      return end;
    }
    case "Some": {
      const { value: a } = $match;
      const bind: string = bindTo(patSlot(ctx.keys, a.pattern), root);
      const tail: string = genLoopTail(ctx, a.body, params);
      const run: string = _Option_match(
        a.guard,
        () => tail,
        (g) => `if (${genExpr$(ctx, g)}) { ${tail} }`,
      );
      const body: string = `{ ${bind}${run} }`;
      const catches: boolean = isCatchAll(a.pattern);
      return catches && _Option_isNone(a.guard)
        ? bind === ""
          ? tail
          : body
        : ((test: string) =>
            `${test}${body} ${genLoopMatchArms(ctx, arms, i + 1, root, params, end)}`)(
            catches ? "" : `if (${_Str_join(" && ", patConds(ctx.keys, a.pattern, root))}) `,
          );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genLoopMatch = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  params: LoopParam[],
): string => {
  const root: string = tempName(ctx, "$loopMatch");
  const read: string = `const ${root} = ${genExpr$(ctx, scrutinee)};`;
  return ((_v) =>
    _v[0]._tag === "Some"
      ? (([{ value: fused }]) =>
          ((value: string) =>
            `{ const ${value} = ${genMember(ctx, fused.target)}.${fused.field}; if (${value} != null) { ${bindTo(fused.binding, value)}${genLoopTail(ctx, fused.present, params)} } else { ${genLoopTail(ctx, fused.absent, params)} } }`)(
            tempName(ctx, "$optional"),
          ))(
          _v as [
            Extract<[Option<FusedMatch>, Option<[Expr, Expr]>][0], { _tag: "Some" }>,
            [Option<FusedMatch>, Option<[Expr, Expr]>][1],
          ],
        )
      : _v[1]._tag === "Some"
        ? (([
            ,
            {
              value: [i, xs],
            },
          ]) =>
            ((last: number) =>
              ((inBounds: string) =>
                ((some: string) =>
                  ((rest: string) => `{ if (${inBounds}) { ${read} ${some}} ${rest} }`)(
                    genLoopMatchArms(ctx, _Array_drop(last, arms), 0, root, params, ""),
                  ))(genLoopMatchArms(ctx, _Array_take(last, arms), 0, root, params, "")))(
                genInBounds(ctx, genExpr$(ctx, i), genMember(ctx, xs)),
              ))(length(arms) - 1))(
            _v as [
              [Option<FusedMatch>, Option<[Expr, Expr]>][0],
              Extract<[Option<FusedMatch>, Option<[Expr, Expr]>][1], { _tag: "Some" }>,
            ],
          )
        : ((end: string) => `{ ${read} ${genLoopMatchArms(ctx, arms, 0, root, params, end)} }`)(
            throwError(ctx, "non-exhaustive match"),
          ))(_tuple(fusedMatch(ctx, scrutinee, arms), sharedScan(scrutinee)));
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
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genRecurTemps = (ctx: GCtx, args: Expr[], params: LoopParam[], i: number): string =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some"
      ? (([{ value: a }, { value: p }]) =>
          ((step: string) => `${step} ${genRecurTemps(ctx, args, params, i + 1)}`)(
            _Option_match(
              growOf(a),
              () => {
                const name: string = tempName(ctx, `$recur${show(i)}`);
                return `const ${suffixOr(name, hook1(ctx.annotateLetin, p.init))} = ${genExpr$(ctx, a)};`;
              },
              (grow) => genGrow(ctx, p.name, grow),
            ),
          ))(
          _v as [
            Extract<[Option<Expr>, Option<LoopParam>][0], { _tag: "Some" }>,
            Extract<[Option<Expr>, Option<LoopParam>][1], { _tag: "Some" }>,
          ],
        )
      : "")(_tuple(_Array_get(i, args), _Array_get(i, params)));
const genRecurAssignments: <A>(
  ctx: GCtx,
  args: Expr[],
  params: ({ name: string } & A)[],
  i: number,
) => string = _curry(4, <A>(ctx: GCtx, args: Expr[], params: ({ name: string } & A)[], i: number) =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some"
      ? (([{ value: a }, { value: p }]) =>
          ((rest: string) =>
            _Option_isSome(growOf(a))
              ? rest
              : `${p.name} = ${tempName(ctx, `$recur${show(i)}`)}; ${rest}`)(
            genRecurAssignments(ctx, args, params, i + 1),
          ))(
          _v as [
            Extract<[Option<Expr>, Option<{ name: string } & A>][0], { _tag: "Some" }>,
            Extract<[Option<Expr>, Option<{ name: string } & A>][1], { _tag: "Some" }>,
          ],
        )
      : "")(_tuple(_Array_get(i, args), _Array_get(i, params))),
);
const genLoopTail = (ctx: GCtx, e: Expr, params: LoopParam[]): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      const { args } = $match;
      return ((_v) =>
        _v[0].length === 1 && _v[1].length === 1
          ? (([[p], [a]]) =>
              _Option_match(
                growOf(a),
                () => `${p.name} = ${genExpr$(ctx, a)}; continue;`,
                (grow) => `${genGrow(ctx, p.name, grow)} continue;`,
              ))(_v)
          : `${genRecurTemps(ctx, args, params, 0)}${genRecurAssignments(ctx, args, params, 0)}continue;`)(
        _tuple(params, args),
      );
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return hasRecur(e)
        ? `if (${genExpr$(ctx, cond)}) { ${genLoopTail(ctx, thenE, params)} } else { ${genLoopTail(ctx, elseE, params)} }`
        : `return ${genExpr$(ctx, e)};`;
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return hasRecur(e)
        ? genLetBlock(ctx, name, value, genLoopTail(ctx, body, params))
        : `return ${genExpr$(ctx, e)};`;
    }
    case "EDo": {
      const { exprs } = $match;
      return hasRecur(e)
        ? `{ ${genDoLoopTail(ctx, exprs, params)} }`
        : `return ${genExpr$(ctx, e)};`;
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return hasRecur(e)
        ? _Option_match(
            loopStep(e, arms, sp, params),
            () => genLoopMatch(ctx, scrutinee, arms, params),
            (step) => {
              const rebind: string = ((_v) =>
                _v.length === 1
                  ? (([p]) => `${p.name} = _step.args[0];`)(_v)
                  : `[${loopParamNames(params)}] = _step.args;`)(params);
              const head: string = `const _step = ${genExpr$(ctx, step.body)};`;
              return step.always
                ? `${head} ${rebind} continue;`
                : `${head} if (_step._tag === ${jsStringLit("recur")}) { ${rebind} continue; } return _step.value;`;
            },
          )
        : `return ${genExpr$(ctx, e)};`;
    }
    default: {
      return `return ${genExpr$(ctx, e)};`;
    }
  }
};
const genLetBlock = (ctx: GCtx, name: string, value: Expr, rest: string): string => {
  const hides: boolean =
    !isLambdaExpr(value) && _Set_has(name, exprRefs(ctx, value, _Set_fromArray([] as string[])));
  const first: string = hides ? tempName(ctx, "$let") : name;
  const inner: string = hides ? `{ const ${name} = ${first}; ${rest} }` : rest;
  return `{ const ${suffixOr(first, hook1(ctx.annotateLetin, value))} = ${genExpr$(ctx, value)}; ${inner} }`;
};
const genDoLoopTail = (ctx: GCtx, exprs: Expr[], params: LoopParam[]): string =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => genLoopTail(ctx, last, params))(_v)
      : _v.length >= 1
        ? (([first, ...rest]) => `${genExpr$(ctx, first)}; ${genDoLoopTail(ctx, rest, params)}`)(_v)
        : _v.length === 0
          ? "return undefined;"
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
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
    kind.identity ? p.name : suffixOr(p.name, hook1(ctx.annotateLetin, p.init));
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
const genLambdaBody = (ctx: GCtx, e: Expr): string =>
  ((_v) =>
    _v._tag === "ERecord"
      ? ((record) => `(${genExpr$(ctx, record)})`)(_v)
      : ((body) => genExpr$(ctx, body))(_v))(unblocked(e));
/**
 * The body of a `let` that binds by a function call. `tailRefs` relies on a
 * match here being the same statements as at the end of a block.
 */
const genLetBody = (ctx: GCtx, e: Expr): string =>
  ((_v) =>
    _v._tag === "EMatch" && (({ scrutinee, arms }) => tailSwitch(scrutinee, arms))(_v)
      ? (({ scrutinee, arms }) => `{ ${genSwitch(ctx, scrutinee, arms)} }`)(_v)
      : genLambdaBody(ctx, e))(unblocked(e));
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
const genFillDecls = (ctx: GCtx, fills: { labVar: string; labs: LamParam[] }[]): string =>
  ((_v) =>
    _v.length === 0
      ? ""
      : `${_Str_join(
          " ",
          map(
            (g: { labVar: string; labs: LamParam[] }) =>
              _Str_join(
                " ",
                map((lab: LamParam) => genLabeledFill(ctx, g.labVar, false, lab), g.labs),
              ),
            fills,
          ),
        )} `)(fills);
const genHoistedDefault = (ctx: GCtx, labVar: string, lab: LamParam): string =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => genHoistedDefault(ctx, labVar, inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
        ? (({ name, defaultValue: { value: d } }) =>
            ((access: string) =>
              `const ${tempName(ctx, `${labVar}_${name}`)} = ${access} ?? (${genExpr$(ctx, d)});`)(
              `(${labVar} ?? {}).${name}`,
            ))(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "Some" }
              >;
            },
          )
        : "")(lab);
const blockNames = (e: Expr, acc: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = unblocked(e);
      if ($loopMatch._tag === "ELetIn") {
        const { name, body } = $loopMatch;
        const $recur0 = body;
        const $recur1 = _Set_add(name, acc);
        e = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "ELoop") {
        const { params } = $loopMatch;
        return reduce(
          _curry(2, (s: Set<string>, p: LoopParam) => _Set_add(p.name, s)),
          acc,
          params,
        );
      }
      return acc;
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
): string =>
  ((_v) =>
    _v.length === 0
      ? genLambdaBodyIn(ctx, body, bound, prefix)
      : _v.length >= 1
        ? (([g, ...rest]) =>
            ((defaults: string) =>
              ((labels: string) =>
                `{ ${prefix}${defaults} ${genHoistedBody(ctx, rest, body, bound, `${labels} `)} }`)(
                _Str_join(
                  " ",
                  map((lab: LamParam) => genLabeledFill(ctx, g.labVar, true, lab), g.labs),
                ),
              ))(
              _Str_join(
                " ",
                map((lab: LamParam) => genHoistedDefault(ctx, g.labVar, lab), g.labs),
              ),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fills);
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
      return ((refs: Set<string>) => _Array_some((n: string) => _Set_has(n, refs), names))(
        reduce(
          _curry(2, (acc: Set<string>, v: Expr) => exprRefs(ctx, v, acc)),
          _Set_fromArray([] as string[]),
          values,
        ),
      );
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
      const { name, value, body } = $match;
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
              `const ${suffixOr(name, hook1(ctx.annotateLetin, value))} = ${genExpr$(ctx, value)};`,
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
      return _tuple(decls, rest, seen);
    }
  }
};
const genLambdaBodyIn = (ctx: GCtx, e: Expr, bound: Set<string>, prefix: string): string =>
  (([decls, rest, seen]: [string[], Expr, Set<string>]) => {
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
  })(letBlockLoop(ctx, e, bound, [] as string[]));
const genBlockTail = (ctx: GCtx, e: Expr, bound: Set<string>): Option<string> =>
  ((_v) =>
    _v._tag === "ELoop"
      ? (({ params, body }) =>
          loopFitsBlock(params, bound)
            ? (Some(genLoopBlock(ctx, params, body)) as Option<string>)
            : (None as Option<string>))(_v)
      : _v._tag === "EMatch" && (({ scrutinee, arms }) => tailSwitch(scrutinee, arms))(_v)
        ? (({ scrutinee, arms }) => Some(genSwitch(ctx, scrutinee, arms)) as Option<string>)(_v)
        : (None as Option<string>))(e);
const functionPatternNames: (pattern: Pattern) => string[] = (pattern: Pattern) => {
  const $match = pattern;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap((p: Pattern) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "PBind": {
            const { name } = $match$;
            return [name];
          }
          default: {
            return [] as string[];
          }
        }
      }, args);
    }
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    default: {
      return [] as string[];
    }
  }
};
const genFunctionTail = (ctx: GCtx, e: Expr, bound: Set<string>): string =>
  (([decls, rest, seen]: [string[], Expr, Set<string>]) => {
    const tail: string = _Option_match(
      genBlockTail(ctx, rest, seen),
      () => `return ${genExpr$(ctx, rest)};`,
      (block) => block,
    );
    return `${_Str_join(" ", decls)} ${tail}`;
  })(letBlockLoop(ctx, e, bound, [] as string[]));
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
      const bound: Set<string> = _Set_fromArray(functionPatternNames(a.pattern));
      return `${label} { ${bind}${genFunctionTail(ctx, a.body, bound)} }`;
    }, arms),
  );
/**
 * The discriminant key a ctor `switch` reads: every arm names a ctor of one
 * type (ADR 0156), so the first ctor arm decides.
 */
const switchKey: <A>(ctx: GCtx, arms: ({ pattern: Pattern } & A)[]) => string = _curry(
  2,
  <A>(ctx: GCtx, arms: ({ pattern: Pattern } & A)[]) =>
    ((_v) =>
      _v.length === 0
        ? "_tag"
        : _v.length >= 1
          ? (([a, ...rest]) =>
              ((_v) =>
                _v._tag === "PCtor"
                  ? (({ ctor: name, ns }) =>
                      (([key, ,]: [string, string]) => key)(tagOf(ctx.keys, ctorKeyOf(name, ns))))(
                      _v,
                    )
                  : switchKey(ctx, rest))(a.pattern))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(arms),
);
/**
 * A match at the end of a block, as statements.
 */
const genSwitch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const root: string = tempName(ctx, "$match");
  const nestedCtx: GCtx = { ...ctx, userNames: _Set_add(root, ctx.userNames) };
  const fallback: string = someOf((a: MatchArm) => isCatchAll(a.pattern), arms)
    ? ""
    : `default: { ${throwError(ctx, "non-exhaustive match")} }`;
  return `const ${root} = ${genExpr$(ctx, scrutinee)}; switch (${root}.${switchKey(ctx, arms)}) { ${genFunctionCases(nestedCtx, arms, root)} ${fallback} }`;
};
const catchAllParam = (ctx: GCtx, p: Pattern): string => {
  const $match = p;
  switch ($match._tag) {
    case "PArr": {
      const { rest } = $match;
      return ((_v) =>
        _v._tag === "Some" && _v.value._tag === "PBind"
          ? (({ value: { name } }) => `(${name})`)(
              _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                  { _tag: "PBind" }
                >;
              },
            )
          : "()")(rest);
    }
    case "PList": {
      const { rest } = $match;
      return ((_v) =>
        _v._tag === "Some" && _v.value._tag === "PBind"
          ? (({ value: { name } }) => `(${name})`)(
              _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                  { _tag: "PBind" }
                >;
              },
            )
          : "()")(rest);
    }
    default: {
      const slot: string = patSlot(ctx.keys, p);
      return slot === "" ? "()" : `(${slot})`;
    }
  }
};
const listTail: <A>(from: A) => string = <A>(from: A) =>
  concat(
    concat(
      concat("_list(function* () { for (let _i = ", show(from)),
      "; _i < _b.length; _i++) yield _b[_i]; ",
    ),
    "if (!_done) { let _s; while (!(_s = _it.next()).done) yield _s.value; } })",
  );
const listArmGuards = (ctx: GCtx, elems: Pattern[], i: number): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      return _Array_concat(
        patConds(ctx.keys, el, `_b[${show(i)}]`),
        listArmGuards(ctx, elems, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const listArmBinds = (ctx: GCtx, elems: Pattern[], i: number): [string[], string[]] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return _tuple([] as string[], [] as string[]);
    }
    case "Some": {
      const { value: el } = $match;
      return (([restParams, restArgs]: [string[], string[]]) => {
        const reads: string[] = patReads(ctx.keys, el);
        return _tuple(
          concat(reads, restParams),
          concat(
            map((_: string) => `_b[${show(i)}]`, reads),
            restArgs,
          ),
        );
      })(listArmBinds(ctx, elems, i + 1));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genListArm = (ctx: GCtx, p: Pattern, body: Expr): string => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      const { elems, rest } = $match;
      const n: number = length(elems);
      const guards: string[] = listArmGuards(ctx, elems, 0);
      const head: string = _Option_isSome(rest)
        ? `_pull(${show(n)})`
        : `!_pull(${show(n + 1)}) && _b.length === ${show(n)}`;
      const cond: string = _Str_join(" && ", _Array_prepend(head, guards));
      return (([params0, args0]: [string[], string[]]) =>
        (([params, args]: [string[], string[]]) =>
          `  if (${cond}) return ((${_Str_join(", ", params)}) => ${genLambdaBody(ctx, body)})(${_Str_join(", ", args)});`)(
          ((_v) =>
            _v._tag === "Some" && _v.value._tag === "PBind"
              ? (({ value: { name } }) =>
                  _tuple(_Array_append(name, params0), _Array_append(listTail(n), args0)))(
                  _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                      { _tag: "PBind" }
                    >;
                  },
                )
              : _tuple(params0, args0))(rest),
        ))(listArmBinds(ctx, elems, 0));
    }
    default: {
      return "";
    }
  }
};
const listMatchLoop = (ctx: GCtx, arms: MatchArm[], i: number): [string[], string] => {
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
      return isListArm(a.pattern)
        ? (([restLines, fallback]: [string[], string]) =>
            _tuple(_Array_prepend(genListArm(ctx, a.pattern, a.body), restLines), fallback))(
            listMatchLoop(ctx, arms, i + 1),
          )
        : isCatchAll(a.pattern)
          ? ((restName: Option<string>) =>
              ((fallback: string) => _tuple([] as string[], fallback))(
                _Option_match(
                  restName,
                  () => genExpr$(ctx, a.body),
                  (name) => `((${name}) => ${genLambdaBody(ctx, a.body)})(${listTail(0)})`,
                ),
              ))(
              ((_v) =>
                _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
                  ? (({
                      rest: {
                        value: { name },
                      },
                    }) => Some(name) as Option<string>)(
                      _v as Extract<Pattern, { _tag: "PList" }> & {
                        rest: Extract<
                          Extract<Pattern, { _tag: "PList" }>["rest"],
                          { _tag: "Some" }
                        > & {
                          value: Extract<
                            Extract<
                              Extract<Pattern, { _tag: "PList" }>["rest"],
                              { _tag: "Some" }
                            >["value"],
                            { _tag: "PBind" }
                          >;
                        };
                      },
                    )
                  : _v._tag === "PBind"
                    ? (({ name }) => Some(name) as Option<string>)(_v)
                    : (None as Option<string>))(a.pattern),
            )
          : listMatchLoop(ctx, arms, i + 1);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genListMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string =>
  (([armLines, fallback]: [string[], string]) =>
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    "((_it) => { const _b = []; let _done = false; ",
                    "const _pull = (_n) => { while (_b.length < _n && !_done) { const _s = _it.next(); ",
                  ),
                  "if (_s.done) _done = true; else _b.push(_s.value); } return _b.length >= _n; };\n",
                ),
                _Str_join("\n", armLines),
              ),
              "\n  return ",
            ),
            fallback,
          ),
          ";\n})(",
        ),
        genExpr$(ctx, scrutinee),
      ),
      "[Symbol.iterator]())",
    ))(listMatchLoop(ctx, arms, 0));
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
      return (([restLines, restCatch]: [string[], Option<[Pattern, Expr]>]) =>
        _Option_isNone(a.guard) && isCatchAll(a.pattern)
          ? _tuple(restLines, Some(_tuple(a.pattern, a.body)) as Option<[Pattern, Expr]>)
          : _tuple(
              _Array_prepend(
                `  ${_Option_isSome(a.guard) ? genGuardArm(ctx, a.pattern, a.body, a.guard) : genWithArm(ctx, a.pattern, a.body)}`,
                restLines,
              ),
              restCatch,
            ))(matchArmsLoop(ctx, arms, i + 1));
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
 * `_v` as an arm's bindings see it: cast to the arm's narrowed type when the
 * tests do not narrow it themselves and that type refines the base. The tests just proved the cast, as they
 * prove the `_v is T` predicate of the `match()` form.
 */
const armView = (ctx: GCtx, p: Pattern, base: Option<string>): string =>
  ((_v) =>
    _v._tag === "Some" && (({ value: b }) => !isShallowArm(ctx, p))(_v)
      ? (({ value: b }) =>
          ((target: string) => (target === b ? "_v" : `(_v as ${target})`))(
            patTarget(ctx.keys, p, b),
          ))(_v)
      : "_v")(base);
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
  const conds: string[] = patConds(ctx.keys, p, "_v");
  const all: string[] = _Option_match(
    guardOpt,
    () => conds,
    (g) => _Array_append(underBinds(ctx, p, armView(ctx, p, base), `(${genExpr$(ctx, g)})`), conds),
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
      return _Option_isNone(a.guard) && isCatchAll(a.pattern)
        ? ((_v) => (_v === "()" ? body : ((param) => `(${param} => ${body})(_v)`)(_v)))(
            catchAllParam(ctx, a.pattern),
          )
        : `${ternArmTest(ctx, a.pattern, a.guard, base)}
    ? ${underBinds(ctx, a.pattern, armView(ctx, a.pattern, base), body)}
    : ${ternArms(ctx, arms, i + 1, base)}`;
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
      return `((_v) => ${ternArms(ctx, arms, 0, baseType(ctx, scrutinee))})(${genExpr$(ctx, scrutinee)})`;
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
const genMatchChain = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string =>
  (([armLines, catchAll]: [string[], Option<[Pattern, Expr]>]) => {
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
      _Array_concat(_Array_prepend(`match(${genExpr$(ctx, scrutinee)})`, armLines), [tail]),
    );
  })(matchArmsLoop(ctx, arms, 0));
const genGuardArm = (ctx: GCtx, p: Pattern, body: Expr, guardOpt: Option<Expr>): string => {
  const conds0: string[] = patConds(ctx.keys, p, "_v");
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
              ? `((${name}) => ${genExpr$(ctx, g)})(_v)`
              : `((${name}) => ((${slot}) => ${genExpr$(ctx, g)})(${name}))(_v)`,
            conds0,
          );
        }
        default: {
          return _Array_append(
            slot === "" ? `(${genExpr$(ctx, g)})` : `((${slot}) => ${genExpr$(ctx, g)})(_v)`,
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
  return `.with((_v) => ${test}, ${handler})`;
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
      return (([restBinds, restLits]: [string[], string[]]) => {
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
      })(ctorArgParts(ctx, ctor, args, i + 1));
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
      return allOf((f: PatField) => isFlatSub(f.pat), fields)
        ? ((lits: string[]) =>
            ((slot: string) =>
              `.with({ ${_Str_join(", ", lits)} }, ${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)})`)(
              patSlot(ctx.keys, p),
            ))(recordLits(fields, 0))
        : genGuardArm(ctx, p, body, None as Option<Expr>);
    }
    case "PCtor": {
      const { ctor: ctor0, args, ns } = $match;
      return allOf(isFlatSub, args)
        ? ((ctor: string) =>
            (([binds, litFields]: [string[], string[]]) =>
              (([key, lit]: [string, string]) => {
                const patObj: string = _Str_join(
                  ", ",
                  _Array_prepend(`${key}: ${jsStringLit(lit)}`, litFields),
                );
                const param: string =
                  length(binds) === 0 ? "()" : `({ ${_Str_join(", ", binds)} })`;
                return `.with({ ${patObj} }, ${param} => ${genLambdaBody(ctx, body)})`;
              })(tagOf(ctx.keys, ctor)))(ctorArgParts(ctx, ctor, args, 0)))(ctorKeyOf(ctor0, ns))
        : genGuardArm(ctx, p, body, None as Option<Expr>);
    }
    default: {
      return genGuardArm(ctx, p, body, None as Option<Expr>);
    }
  }
};
