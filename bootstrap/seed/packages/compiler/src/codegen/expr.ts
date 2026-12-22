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
import type { ParamAnnots } from "./gen-opts";
import type { GCtx } from "./gen-ctx";
import type { BuiltinMatchPlan, OptionalMatch } from "./forms";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_take,
  _List_concat,
  _Map_get,
  _Map_getOr,
  _Option_contains,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _Option_unwrapOr,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _Str_chars,
  _Str_codeAt,
  _Str_join,
  _curry,
  _done,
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
  _pOrder,
  _pPut,
  _pSame,
  _recur,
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
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import * as Forms from "./forms";
import { allOf, patConds, patReads, patSlot, patTarget, someOf, splitOrArms } from "./pattern";
import { jsStringLit, litValue } from "./literals";
import { ctorKeyOf, tagOf } from "../ast/ctors";
import { hook1, tempName } from "./gen-ctx";
import { collapseLambda, fillNames, genParam, labelDefaults, paramNameSet } from "./lam-params";
import {
  alwaysRecur,
  canStatementMatch,
  capturesAny,
  hasRecur,
  identityLoop,
  wrapStepTails,
} from "./loops";
import {
  bindRuntime,
  builtinMatchPlan,
  curries,
  emptyNsEmit,
  fillPipeHole,
  hasPipeHole,
  isCatchAll,
  isFlatSub,
  isFreeNullaryCtor,
  isListMatch,
  isNullaryCtor,
  isPList,
  isPrimLitKey,
  isShallowArm,
  isUserCall,
  nsRuntimeId,
  optionalMatch,
  primMembers,
  primOperands,
  ternaryTypes,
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
const identPartsFrom = (s: string, i: number): boolean =>
  _Option_match(
    _Str_codeAt(i, s),
    () => true,
    (c) => isIdentPart(c) && identPartsFrom(s, i + 1),
  );
const isJsIdent: (s: string) => boolean = (s: string) =>
  _Option_match(
    _Str_codeAt(0, s),
    () => false,
    (c) => isIdentStart(c) && identPartsFrom(s, 1),
  );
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
const suffixOr = (name: string, ann: Option<string>): string =>
  _Option_match(
    ann,
    () => name,
    (t) => `${name}: ${t}`,
  );
/**
 * No annotations at all — the JS backend's shape for every lambda.
 */
const bareParamAnnots: ParamAnnots = { generics: "", params: [] as Option<string>[] };
const paramAnnotsFor: <A, B>(
  h: Option<(a: A, b: B) => ParamAnnots>,
  sp: A,
  arity: B,
) => ParamAnnots = _curry(3, <A, B>(h: Option<(a: A, b: B) => ParamAnnots>, sp: A, arity: B) =>
  _Option_match(
    h,
    () => bareParamAnnots,
    (f) => f(sp, arity),
  ),
);
/**
 * Zip collapsed params with their annotations; a missing or `None` entry
 * leaves the param bare (generic position, or JS mode).
 */
const annotatedParams = (cparams: LamParam[], annots: Option<string>[], i: number): string[] =>
  _Option_match(
    _Array_get(i, cparams),
    () => [] as string[],
    (p) =>
      _Array_prepend(
        suffixOr(genParam(p), _Option_unwrapOr(None as Option<string>, _Array_get(i, annots))),
        annotatedParams(cparams, annots, i + 1),
      ),
  );
/**
 * `expr as T` when annotated, bare otherwise.
 */
const castOr = (js: string, ann: Option<string>): string =>
  _Option_match(
    ann,
    () => js,
    (t) => `(${js} as ${t})`,
  );
const escTemplateLoop = (chars: string[], i0: number, acc0: string): string => {
  let i: number = i0;
  let acc: string = acc0;
  while (true) {
    const _step = ((_v) =>
      _v._tag === "None"
        ? _done(acc)
        : _v._tag === "Some" && _v.value === "\\"
          ? _recur(i + 1, `${acc}\\\\`)
          : _v._tag === "Some" && _v.value === "`"
            ? _recur(i + 1, `${acc}\\\``)
            : _v._tag === "Some" &&
                _v.value === "$" &&
                _Option_contains("{", _Array_get(i + 1, chars))
              ? _recur(i + 2, `${acc}\\\${`)
              : _v._tag === "Some"
                ? (({ value: c }) => _recur(i + 1, `${acc}${c}`))(_v)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(_Array_get(i, chars));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const escapeTemplateLiteral: (s: string) => string = (s: string) =>
  escTemplateLoop(_Str_chars(s), 0, "");
const keyAt = (ctx: GCtx, ctor: string, i: number): string =>
  _Option_match(
    _Map_get(ctor, ctx.keys),
    () => `_${show(i)}`,
    (ks) => _Option_unwrapOr(`_${show(i)}`, _Array_get(i, ks)),
  );
/**
 * Structural `eq` as a JavaScript comparison, where the two agree exactly
 * (ADR 0115): against a primitive operand it is `===`, and against a nullary
 * ctor (a bare `{ _tag }`) it is a tag test. `op` is `===` or `!==`.
 */
const eqTest = (ctx: GCtx, left: Expr, right: Expr, op: string): Option<string> =>
  ((_v) =>
    _v[1]._tag === "ERef" &&
    (([, { name: c }]) => isFreeNullaryCtor(ctx, c))(
      _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
    )
      ? (([, { name: c }]) =>
          (([key, lit]: [string, string]) =>
            Some(`(${genMember(ctx, left)}.${key} ${op} ${jsStringLit(lit)})`) as Option<string>)(
            tagOf(ctx.keys, c),
          ))(_v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>])
      : _v[0]._tag === "ERef" &&
          (([{ name: c }]) => isFreeNullaryCtor(ctx, c))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        ? (([{ name: c }]) =>
            (([key, lit]: [string, string]) =>
              Some(
                `(${genMember(ctx, right)}.${key} ${op} ${jsStringLit(lit)})`,
              ) as Option<string>)(tagOf(ctx.keys, c)))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        : primOperands(ctx, left, right)
          ? (Some(`(${genExpr$(ctx, left)} ${op} ${genExpr$(ctx, right)})`) as Option<string>)
          : (None as Option<string>))(_tuple(left, right));
/**
 * The calls whose saturated runtime behavior is exactly JavaScript's infix
 * behavior: the numeric operators, `not`, and the `eq` / `!=` cases of
 * `eqTest`. Both backends emit them as JavaScript's own (ADR 0171). General
 * `eq` is structural and `mod` is true modulo, so neither belongs here.
 * `and` / `or` evaluate both sides, unlike `&&` / `||`; the operators
 * `&&` / `||` are `shortCircuit`'s. An operator call (`origin` is
 * `Some("op")`, ADR 0161) is the prelude function even where the module
 * binds the name, so a user binding does not stop the re-fold.
 */
const nativeInfix = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  !eq(origin, Some("op") as Option<string>) && isUserCall(ctx, fn)
    ? (None as Option<string>)
    : ((_v) =>
        _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2
          ? (([, [left, right]]) => eqTest(ctx, left, right, "==="))(
              _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
            )
          : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1
            ? (([, [operand]]) =>
                ((_v) =>
                  _v._tag === "ECall" &&
                  _v.fn._tag === "ERef" &&
                  _v.fn.name === "eq" &&
                  _v.args.length === 2 &&
                  (({ args: [left, right], origin: eqOrigin }) =>
                    eq(eqOrigin, Some("op") as Option<string>) || !_Set_has("eq", ctx.userNames))(
                    _v as Extract<Expr, { _tag: "ECall" }> & {
                      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                    },
                  )
                    ? (({ args: [left, right], origin: eqOrigin }) =>
                        _Option_match(
                          eqTest(ctx, left, right, "!=="),
                          () => Some(`!(${genExpr$(ctx, operand)})`) as Option<string>,
                          (test) => Some(test) as Option<string>,
                        ))(
                        _v as Extract<Expr, { _tag: "ECall" }> & {
                          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                        },
                      )
                    : (Some(`!(${genExpr$(ctx, operand)})`) as Option<string>))(operand))(
                _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
              )
            : _v[0]._tag === "ERef" && _v[1].length === 2
              ? (([{ name }, [left, right]]) =>
                  ((_v) =>
                    _v === "add"
                      ? (Some(
                          `(${genExpr$(ctx, left)} + ${genExpr$(ctx, right)})`,
                        ) as Option<string>)
                      : _v === "sub"
                        ? (Some(
                            `(${genExpr$(ctx, left)} - ${genExpr$(ctx, right)})`,
                          ) as Option<string>)
                        : _v === "mul"
                          ? (Some(
                              `(${genExpr$(ctx, left)} * ${genExpr$(ctx, right)})`,
                            ) as Option<string>)
                          : _v === "div"
                            ? (Some(
                                `(${genExpr$(ctx, left)} / ${genExpr$(ctx, right)})`,
                              ) as Option<string>)
                            : _v === "lt"
                              ? (Some(
                                  `(${genExpr$(ctx, left)} < ${genExpr$(ctx, right)})`,
                                ) as Option<string>)
                              : _v === "lte"
                                ? (Some(
                                    `(${genExpr$(ctx, left)} <= ${genExpr$(ctx, right)})`,
                                  ) as Option<string>)
                                : _v === "gt"
                                  ? (Some(
                                      `(${genExpr$(ctx, left)} > ${genExpr$(ctx, right)})`,
                                    ) as Option<string>)
                                  : _v === "gte"
                                    ? (Some(
                                        `(${genExpr$(ctx, left)} >= ${genExpr$(ctx, right)})`,
                                      ) as Option<string>)
                                    : (None as Option<string>))(name))(
                  _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                )
              : (None as Option<string>))(_tuple(fn, args));
/**
 * The `&&` / `||` operators, lowered to JavaScript's own so the right operand
 * runs only when the left does not decide (ADR 0161). Only the operator form:
 * a written `and(a, b)` and a bare `and` / `or` value stay the eager curried
 * helpers.
 */
const shortCircuit = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  ((_v) =>
    _v[0]._tag === "Some" &&
    _v[0].value === "op" &&
    _v[1]._tag === "ERef" &&
    _v[1].name === "and" &&
    _v[2].length === 2
      ? (([, , [left, right]]) =>
          Some(`(${genExpr$(ctx, left)} && ${genExpr$(ctx, right)})`) as Option<string>)(
          _v as [
            Extract<[Option<string>, Expr, Expr[]][0], { _tag: "Some" }>,
            Extract<[Option<string>, Expr, Expr[]][1], { _tag: "ERef" }>,
            [Option<string>, Expr, Expr[]][2],
          ],
        )
      : _v[0]._tag === "Some" &&
          _v[0].value === "op" &&
          _v[1]._tag === "ERef" &&
          _v[1].name === "or" &&
          _v[2].length === 2
        ? (([, , [left, right]]) =>
            Some(`(${genExpr$(ctx, left)} || ${genExpr$(ctx, right)})`) as Option<string>)(
            _v as [
              Extract<[Option<string>, Expr, Expr[]][0], { _tag: "Some" }>,
              Extract<[Option<string>, Expr, Expr[]][1], { _tag: "ERef" }>,
              [Option<string>, Expr, Expr[]][2],
            ],
          )
        : (None as Option<string>))(_tuple(origin, fn, args));
/**
 * The prelude helper an operator call names. When the module binds the same
 * name at any scope, the helper goes by a generated alias instead (ADR 0161):
 * the JS preamble defines it self-contained, the TS import line renames it.
 */
const opCallee = (ctx: GCtx, fn: Expr): string => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_unwrapOr(name, _Map_get(name, ctx.opAliases));
    }
    default: {
      return genCallee(ctx, fn);
    }
  }
};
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
    const bound: Set<string> = fillNames(
      fills,
      paramNameSet(cparams, 0, _Set_fromArray([] as string[])),
    );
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
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return ((_v) =>
        _v[0]._tag === "Some" &&
        _v[1]._tag === "Some" &&
        (([{ value: n }, { value: raw }]) => n === argc)(
          _v as [
            Extract<[Option<number>, Option<string>][0], { _tag: "Some" }>,
            Extract<[Option<number>, Option<string>][1], { _tag: "Some" }>,
          ],
        )
          ? (([{ value: n }, { value: raw }]) => raw)(
              _v as [
                Extract<[Option<number>, Option<string>][0], { _tag: "Some" }>,
                Extract<[Option<number>, Option<string>][1], { _tag: "Some" }>,
              ],
            )
          : genCallee(ctx, fn))(_tuple(_Map_get(name, ctx.rawArity), _Map_get(name, ctx.rawNames)));
    }
    default: {
      return genCallee(ctx, fn);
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
              : _v._tag === "ECall"
                ? (({ fn, args, origin }) =>
                    _Option_match(
                      tsxCall(ctx, fn, args, origin),
                      () =>
                        _Option_match(
                          shortCircuit(ctx, fn, args, origin),
                          () =>
                            _Option_match(
                              nativeInfix(ctx, fn, args, origin),
                              () =>
                                _Option_match(
                                  overApplied(ctx, fn, args, origin),
                                  () => {
                                    const callee: string = eq(origin, Some("op") as Option<string>)
                                      ? opCallee(ctx, fn)
                                      : genCalleeFor(ctx, fn, length(args));
                                    const inner: string = `${callee}(${_Str_join(
                                      ", ",
                                      map((a: Expr) => genExpr$(ctx, a), args),
                                    )})`;
                                    return castOr(
                                      inner,
                                      isRefCallee(fn)
                                        ? hook1(ctx.annotateCall, e)
                                        : (None as Option<string>),
                                    );
                                  },
                                  (split) => split,
                                ),
                              (infix) => infix,
                            ),
                          (logic) => logic,
                        ),
                      (jsx) => jsx,
                    ))(_v)
                : _v._tag === "ELambda"
                  ? (({ params, body, span: sp }) =>
                      (([arrow, arity]: [string, number]) =>
                        curries(ctx, arity, sp)
                          ? `_curry(${show(callLevel(arity))}, ${arrow})`
                          : arrow)(genArrow$(ctx, params, body, sp, "")))(_v)
                  : _v._tag === "ELetIn" && _v.value._tag === "ELambda" && groupNamesItself(ctx, e)
                    ? `(() => ${genLambdaBodyIn(ctx, e, _Set_fromArray([] as string[]), "")})()`
                    : _v._tag === "ELetIn"
                      ? (({ name, value, body }) =>
                          ((param: string) =>
                            `((${param}) => ${genLambdaBody(ctx, body)})(${genExpr$(ctx, value)})`)(
                            suffixOr(name, hook1(ctx.annotateLetin, value)),
                          ))(_v)
                      : _v._tag === "ELetBind"
                        ? (({ param, monad, value, body }) =>
                            ((rt: string) =>
                              ((f: string) =>
                                ((v: string) =>
                                  ctx.flattenPipe ? `${rt}(${f}, ${v})` : `${rt}(${f})(${v})`)(
                                  genExpr$(ctx, value),
                                ))(`(${genParam(param)}) => ${genLambdaBody(ctx, body)}`))(
                              bindRuntime(monad),
                            ))(_v)
                        : _v._tag === "EPipe"
                          ? (({ left, right, fast, span: sp }) =>
                              hasPipeHole(right)
                                ? genExpr$(ctx, fillPipeHole(left, right, sp))
                                : fast
                                  ? ((_v) =>
                                      _v._tag === "ECall"
                                        ? (({ fn: rfn, args: rargs, origin }) =>
                                            genExpr$(
                                              ctx,
                                              Ast.ECall(
                                                rfn,
                                                _Array_prepend(left, rargs),
                                                origin,
                                                sp,
                                              ),
                                            ))(_v)
                                        : genExpr$(
                                            ctx,
                                            Ast.ECall(right, [left], None as Option<string>, sp),
                                          ))(right)
                                  : ((_v) =>
                                      _v._tag === "ECall" &&
                                      (({ fn: rfn, args: rargs }) => ctx.flattenPipe)(_v)
                                        ? (({ fn: rfn, args: rargs }) =>
                                            `${genCalleeFor(ctx, rfn, length(rargs) + 1)}(${_Str_join(
                                              ", ",
                                              map(
                                                (a: Expr) => genExpr$(ctx, a),
                                                _Array_append(left, rargs),
                                              ),
                                            )})`)(_v)
                                        : `${genCallee(ctx, right)}(${genExpr$(ctx, left)})`)(
                                      right,
                                    ))(_v)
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
                                          ((fieldStrs: string) =>
                                            _Option_match(
                                              spread,
                                              () =>
                                                length(fields) === 0 ? "{}" : `{ ${fieldStrs} }`,
                                              (s) => {
                                                const spreadStr: string = `...${genExpr$(ctx, s)}`;
                                                return length(fields) === 0
                                                  ? `{ ${spreadStr} }`
                                                  : `{ ${spreadStr}, ${fieldStrs} }`;
                                              },
                                            ))(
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
                                            _Option_match(
                                              emptyNsEmit(
                                                target,
                                                name,
                                                hook1(ctx.annotateEmpty, e),
                                              ),
                                              () =>
                                                _Option_match(
                                                  nsRuntimeId(ctx, target, name),
                                                  () => {
                                                    const member: string = `${genMember(ctx, target)}.${name}`;
                                                    return optional ? `_opt(${member})` : member;
                                                  },
                                                  (rt) => rt,
                                                ),
                                              (js) => js,
                                            ))(_v)
                                        : _v._tag === "ETuple"
                                          ? (({ elements }) =>
                                              ((elems: string) =>
                                                ctx.tupleHelper
                                                  ? `_tuple(${elems})`
                                                  : `[${elems}]`)(
                                                _Str_join(
                                                  ", ",
                                                  map((el: Expr) => genExpr$(ctx, el), elements),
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
                                                      primMembers(ctx, elements)
                                                        ? `new Set([${items}])`
                                                        : `${_Map_getOr("_Set_fromArray", "_Set_fromArray", ctx.opAliases)}([${items}])`)(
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
                                                          const prim: boolean = allOf(
                                                            (en: MapEntry) => isPrimLitKey(en.key),
                                                            entries,
                                                          );
                                                          const pairs: string = _Str_join(
                                                            ", ",
                                                            map((en: MapEntry) => {
                                                              const kv: string = `${genExpr$(ctx, en.key)}, ${genExpr$(ctx, en.value)}`;
                                                              return ctx.tupleHelper && !prim
                                                                ? `_tuple(${kv})`
                                                                : `[${kv}]`;
                                                            }, entries),
                                                          );
                                                          return prim
                                                            ? `new Map([${pairs}])`
                                                            : `${_Map_getOr("_Map_fromEntries", "_Map_fromEntries", ctx.opAliases)}([${pairs}])`;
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
          ? 'throw new Error("empty do block");'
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
const genLoopMatchArms = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
  root: string,
  params: LoopParam[],
): string =>
  _Option_match(
    _Array_get(i, arms),
    () => 'throw new Error("non-exhaustive match");',
    (a) => {
      const slot: string = patSlot(ctx.keys, a.pattern);
      const bind: string = slot === "" ? "" : `const ${slot} = ${root}; `;
      const tail: string = genLoopTail(ctx, a.body, params);
      const body: string = `{ ${bind}${tail} }`;
      return isCatchAll(a.pattern)
        ? bind === ""
          ? tail
          : body
        : ((conds: string[]) =>
            `if (${_Str_join(" && ", conds)}) ${body} ${genLoopMatchArms(ctx, arms, i + 1, root, params)}`)(
            patConds(ctx.keys, a.pattern, root),
          );
    },
  );
const genLoopMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[], params: LoopParam[]): string =>
  _Option_match(
    genOptionalLoopMatch(ctx, scrutinee, arms, params),
    () => {
      const root: string = tempName(ctx, "$loopMatch");
      return `{ const ${root} = ${genExpr$(ctx, scrutinee)}; ${genLoopMatchArms(ctx, arms, 0, root, params)} }`;
    },
    (fused) => fused,
  );
const genOptionalLoopMatch = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  params: LoopParam[],
): Option<string> =>
  ((_v) =>
    _v._tag === "EField" && _v.optional === true
      ? (({ target, name }) =>
          ((_v) =>
            _v[0]._tag === "Some" &&
            _v[0].value.length === 1 &&
            _v[0].value[0] === "value" &&
            _v[1]._tag === "Some" &&
            _v[1].value.length === 0
              ? _Option_match(
                  optionalMatch(arms),
                  () => None as Option<string>,
                  (plan) => {
                    const value: string = tempName(ctx, "$optional");
                    const bind: string =
                      plan.binding === "" ? "" : `const ${plan.binding} = ${value}; `;
                    return Some(
                      `{ const ${value} = ${genMember(ctx, target)}.${name}; if (${value} != null) { ${bind}${genLoopTail(ctx, plan.present, params)} } else { ${genLoopTail(ctx, plan.absent, params)} } }`,
                    ) as Option<string>;
                  },
                )
              : (None as Option<string>))(
            _tuple(_Map_get("Some", ctx.keys), _Map_get("None", ctx.keys)),
          ))(_v)
      : (None as Option<string>))(scrutinee);
const loopParamNames: <A>(params: ({ name: string } & A)[]) => string = <A>(
  params: ({ name: string } & A)[],
) =>
  _Str_join(
    ", ",
    map((p: { name: string } & A) => p.name, params),
  );
const genRecurTemps = (ctx: GCtx, args: Expr[], params: LoopParam[], i: number): string =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some"
      ? (([{ value: a }, { value: p }]) =>
          ((name: string) =>
            `const ${suffixOr(name, hook1(ctx.annotateLetin, p.init))} = ${genExpr$(ctx, a)}; ${genRecurTemps(ctx, args, params, i + 1)}`)(
            tempName(ctx, `$recur${show(i)}`),
          ))(
          _v as [
            Extract<[Option<Expr>, Option<LoopParam>][0], { _tag: "Some" }>,
            Extract<[Option<Expr>, Option<LoopParam>][1], { _tag: "Some" }>,
          ],
        )
      : "")(_tuple(_Array_get(i, args), _Array_get(i, params)));
const genRecurAssignments: <A>(ctx: GCtx, params: ({ name: string } & A)[], i: number) => string =
  _curry(3, <A>(ctx: GCtx, params: ({ name: string } & A)[], i: number) =>
    _Option_match(
      _Array_get(i, params),
      () => "",
      (p) =>
        `${p.name} = ${tempName(ctx, `$recur${show(i)}`)}; ${genRecurAssignments(ctx, params, i + 1)}`,
    ),
  );
const genLoopTail = (ctx: GCtx, e: Expr, params: LoopParam[]): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      const { args } = $match;
      return ((_v) =>
        _v[0].length === 1 && _v[1].length === 1
          ? (([[p], [a]]) => `${p.name} = ${genExpr$(ctx, a)}; continue;`)(_v)
          : `${genRecurTemps(ctx, args, params, 0)}${genRecurAssignments(ctx, params, 0)}continue;`)(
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
        ? `{ const ${suffixOr(name, hook1(ctx.annotateLetin, value))} = ${genExpr$(ctx, value)}; ${genLoopTail(ctx, body, params)} }`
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
        ? canStatementMatch(arms, params)
          ? genLoopMatch(ctx, scrutinee, arms, params)
          : ((step: string) =>
              ((rebind: string) =>
                alwaysRecur(e)
                  ? `const _step = ${step}; ${rebind} continue;`
                  : `const _step = ${step}; if (_step._tag === ${jsStringLit("recur")}) { ${rebind} continue; } return _step.value;`)(
                ((_v) =>
                  _v.length === 1
                    ? (([p]) => `${p.name} = _step.args[0];`)(_v)
                    : `[${loopParamNames(params)}] = _step.args;`)(params),
              ))(genExpr$(ctx, wrapStepTails(e, sp)))
        : `return ${genExpr$(ctx, e)};`;
    }
    default: {
      return `return ${genExpr$(ctx, e)};`;
    }
  }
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
  const snap: boolean = capturesAny(
    map((p: LoopParam) => p.name, params),
    false,
    body,
  );
  const state: LoopParam[] = snap
    ? map((p: LoopParam) => ({ ...p, name: tempName(ctx, `$${p.name}`) }), params)
    : params;
  const tailCtx: GCtx = snap
    ? {
        ...ctx,
        userNames: _Set_union(ctx.userNames, _Set_fromArray(map((p: LoopParam) => p.name, state))),
      }
    : ctx;
  const same: boolean = identityLoop(params);
  const outer: boolean =
    !snap &&
    !same &&
    someOf(
      (p: LoopParam) =>
        capturesAny(
          map((q: LoopParam) => q.name, params),
          true,
          p.init,
        ),
      params,
    );
  const typed: (a: LoopParam) => string = (p) =>
    same ? p.name : suffixOr(p.name, hook1(ctx.annotateLetin, p.init));
  const decls: string =
    same && !snap
      ? ""
      : _Str_join(
          " ",
          map((p: LoopParam) => `let ${typed(p)} = ${genExpr$(ctx, p.init)};`, state),
        );
  const binds: string = snap
    ? `const ${_Str_join(
        ", ",
        map((p: LoopParam) => `${p.name} = ${tempName(ctx, `$${p.name}`)}`, params),
      )}; `
    : "";
  const run: string = `while (true) { ${binds}${genLoopTail(tailCtx, body, state)} }`;
  return outer
    ? `return ((${_Str_join(", ", map(typed, state))}) => { ${run} })(${_Str_join(
        ", ",
        map((p: LoopParam) => genExpr$(ctx, p.init), state),
      )});`
    : `${decls} ${run}`;
};
const loopParamFree: <A, B>(params: ({ name: A } & B)[], i: number, seen: Set<A>) => boolean =
  _curry(3, <A, B>(params: ({ name: A } & B)[], i: number, seen: Set<A>) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, params);
        if ($loopMatch._tag === "None") {
          return true;
        }
        if ($loopMatch._tag === "Some") {
          const { value: p } = $loopMatch;
          if (_Set_has(p.name, seen)) {
            return false;
          } else {
            const $recur0 = params;
            const $recur1 = i + 1;
            const $recur2 = seen;
            params = $recur0;
            i = $recur1;
            seen = $recur2;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  });
const genLambdaBody = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      return `(${genExpr$(ctx, e)})`;
    }
    default: {
      return genExpr$(ctx, e);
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
      return _Option_match(
        defaultValue,
        () =>
          optional
            ? `const ${name} = ${access} != null ? { _tag: "Some", value: ${access} } : { _tag: "None" };`
            : `const ${name} = ${access};`,
        (d) =>
          hoist
            ? `const ${name} = ${tempName(ctx, `${labVar}_${name}`)};`
            : `const ${name} = ${access} != null ? ${access} : ${genExpr$(ctx, d)};`,
      );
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
              `const ${tempName(ctx, `${labVar}_${name}`)} = ${access} != null ? ${access} : ${genExpr$(ctx, d)};`)(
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
      const $loopMatch = e;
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
      _Array_flatMap((g: { labs: LamParam[] } & A) => _Array_flatMap(labelDefaults, g.labs), fills),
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
  let names: string[] = [] as string[];
  let values: Expr[] = [] as Expr[];
  while (true) {
    const _step = ((_v) =>
      _v._tag === "ELetIn" &&
      (({ name, value, body: rest }) => isLambdaExpr(value) && !_Array_contains(name, names))(_v)
        ? (({ name, value, body: rest }) =>
            _recur(rest, concat(names, [name]), concat(values, [value])))(_v)
        : ((refs: Set<string>) =>
            _done(_Option_isSome(_Array_find((n: string) => _Set_has(n, refs), names))))(
            reduce(
              _curry(2, (acc: Set<string>, v: Expr) => exprRefs(ctx, v, acc)),
              _Set_fromArray([] as string[]),
              values,
            ),
          ))(cur);
    if (_step._tag === "recur") {
      [cur, names, values] = _step.args;
      continue;
    }
    return _step.value;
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
  const $match = e;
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
      return _tuple(decls, e, seen);
    }
  }
};
const genLambdaBodyIn = (ctx: GCtx, e: Expr, bound: Set<string>, prefix: string): string =>
  (([decls, rest, seen]: [string[], Expr, Set<string>]) =>
    length(decls) === 0
      ? ((_v) =>
          _v._tag === "ELoop"
            ? (({ params, body }) =>
                loopParamFree(params, 0, bound) || identityLoop(params)
                  ? `{ ${prefix}${genLoopBlock(ctx, params, body)} }`
                  : prefix === ""
                    ? genLambdaBody(ctx, e)
                    : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(_v)
            : _v._tag === "EMatch"
              ? (({ scrutinee, arms }) =>
                  canFunctionMatch(ctx, scrutinee, arms)
                    ? `{ ${prefix}${genFunctionMatch(ctx, scrutinee, arms)} }`
                    : prefix === ""
                      ? genLambdaBody(ctx, e)
                      : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(_v)
              : prefix === ""
                ? genLambdaBody(ctx, e)
                : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(e)
      : ((block: string) =>
          ((_v) =>
            _v._tag === "ELoop"
              ? (({ params, body }) =>
                  loopParamFree(params, 0, seen)
                    ? `{ ${prefix}${block} ${genLoopBlock(ctx, params, body)} }`
                    : `{ ${prefix}${block} return ${genExpr$(ctx, rest)}; }`)(_v)
              : _v._tag === "EMatch"
                ? (({ scrutinee, arms }) =>
                    canFunctionMatch(ctx, scrutinee, arms)
                      ? `{ ${prefix}${block} ${genFunctionMatch(ctx, scrutinee, arms)} }`
                      : `{ ${prefix}${block} return ${genExpr$(ctx, rest)}; }`)(_v)
                : `{ ${prefix}${block} return ${genExpr$(ctx, rest)}; }`)(rest))(
          _Str_join(" ", decls),
        ))(letBlockLoop(ctx, e, bound, [] as string[]));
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
const canFunctionMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): boolean =>
  _Option_isNone(builtinMatchPlan(ctx, scrutinee, arms)) &&
  ((_v) =>
    _v._tag === "EField" && _v.optional === true
      ? false
      : functionMatchArms(arms, _Set_fromArray([] as string[])))(scrutinee);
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
    const prefix: string = _Str_join(" ", decls);
    const $match = rest;
    switch ($match._tag) {
      case "EMatch": {
        const { scrutinee, arms } = $match;
        return canFunctionMatch(ctx, scrutinee, arms)
          ? `${prefix} ${genFunctionMatch(ctx, scrutinee, arms)}`
          : `${prefix} return ${genExpr$(ctx, rest)};`;
      }
      case "ELoop": {
        const { params, body } = $match;
        return loopParamFree(params, 0, seen)
          ? `${prefix} ${genLoopBlock(ctx, params, body)}`
          : `${prefix} return ${genExpr$(ctx, rest)};`;
      }
      default: {
        return `${prefix} return ${genExpr$(ctx, rest)};`;
      }
    }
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
      const bind: string = slot === "" ? "" : `const ${slot} = ${root}; `;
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
const genFunctionMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const root: string = tempName(ctx, "$match");
  const nestedCtx: GCtx = { ...ctx, userNames: _Set_add(root, ctx.userNames) };
  const fallback: string = someOf((a: MatchArm) => isCatchAll(a.pattern), arms)
    ? ""
    : 'default: { throw new Error("non-exhaustive match"); }';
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
const listArmGuards = (ctx: GCtx, elems: Pattern[], i: number): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) =>
      _Array_concat(patConds(ctx.keys, el, `_b[${show(i)}]`), listArmGuards(ctx, elems, i + 1)),
  );
const listArmBinds = (ctx: GCtx, elems: Pattern[], i: number): [string[], string[]] =>
  _Option_match(
    _Array_get(i, elems),
    () => _tuple([] as string[], [] as string[]),
    (el) =>
      (([restParams, restArgs]: [string[], string[]]) => {
        const reads: string[] = patReads(ctx.keys, el);
        return _tuple(
          concat(reads, restParams),
          concat(
            map((_: string) => `_b[${show(i)}]`, reads),
            restArgs,
          ),
        );
      })(listArmBinds(ctx, elems, i + 1)),
  );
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
const listMatchLoop = (ctx: GCtx, arms: MatchArm[], i: number): [string[], string] =>
  _Option_match(
    _Array_get(i, arms),
    () =>
      _tuple([] as string[], '(() => { throw new Error("non-exhaustive lazy-list switch"); })()'),
    (a) =>
      isPList(a.pattern) && !isCatchAll(a.pattern)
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
          : listMatchLoop(ctx, arms, i + 1),
  );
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
  base: Option<string>,
): [string[], Option<[Pattern, Expr]>] =>
  _Option_match(
    _Array_get(i, arms),
    () => _tuple([] as string[], None as Option<[Pattern, Expr]>),
    (a) =>
      (([restLines, restCatch]: [string[], Option<[Pattern, Expr]>]) =>
        _Option_match(
          a.guard,
          () =>
            isCatchAll(a.pattern)
              ? _tuple(restLines, Some(_tuple(a.pattern, a.body)) as Option<[Pattern, Expr]>)
              : _tuple(
                  _Array_prepend(`  ${genWithArm(ctx, a.pattern, a.body, base)}`, restLines),
                  restCatch,
                ),
          (g) =>
            _tuple(
              _Array_prepend(
                `  ${genGuardArm(ctx, a.pattern, a.body, Some(g) as Option<Expr>, base)}`,
                restLines,
              ),
              restCatch,
            ),
        ))(matchArmsLoop(ctx, arms, i + 1, base)),
  );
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
const ternArms = (ctx: GCtx, arms: MatchArm[], i: number, base: Option<string>): string =>
  _Option_match(
    _Array_get(i, arms),
    () => '(() => { throw new Error("non-exhaustive match"); })()',
    (a) => {
      const body: string = `(${genLambdaBody(ctx, a.body)})`;
      return _Option_isNone(a.guard) && isCatchAll(a.pattern)
        ? ((_v) => (_v === "()" ? body : ((param) => `(${param} => ${body})(_v)`)(_v)))(
            catchAllParam(ctx, a.pattern),
          )
        : `${ternArmTest(ctx, a.pattern, a.guard, base)}
    ? ${underBinds(ctx, a.pattern, armView(ctx, a.pattern, base), body)}
    : ${ternArms(ctx, arms, i + 1, base)}`;
    },
  );
const genOptionalMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): Option<string> =>
  ((_v) =>
    _v._tag === "EField" && _v.optional === true
      ? (({ target, name }) =>
          ((_v) =>
            _v[0]._tag === "Some" &&
            _v[0].value.length === 1 &&
            _v[0].value[0] === "value" &&
            _v[1]._tag === "Some" &&
            _v[1].value.length === 0
              ? _Option_match(
                  optionalMatch(arms),
                  () => None as Option<string>,
                  (plan) => Some(genOptionalBranches(ctx, target, name, plan)) as Option<string>,
                )
              : (None as Option<string>))(
            _tuple(_Map_get("Some", ctx.keys), _Map_get("None", ctx.keys)),
          ))(_v)
      : (None as Option<string>))(scrutinee);
const genOptionalBranches = (
  ctx: GCtx,
  target: Expr,
  name: string,
  plan: OptionalMatch,
): string => {
  const value: string = tempName(ctx, "$optional");
  const bind: string = plan.binding === "" ? "" : `const ${plan.binding} = ${value}; `;
  return `((${value}) => { if (${value} != null) { ${bind}return ${genExpr$(ctx, plan.present)}; } return ${genExpr$(ctx, plan.absent)}; })(${genMember(ctx, target)}.${name})`;
};
const genMatch = (ctx: GCtx, scrutinee: Expr, arms0: MatchArm[]): string => {
  const arms: MatchArm[] = splitOrArms(ctx.keys, arms0);
  return _Option_match(
    genOptionalMatch(ctx, scrutinee, arms),
    () => genOrdinaryMatch(ctx, scrutinee, arms),
    (fused) => fused,
  );
};
const genOrdinaryMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string =>
  _Option_match(
    builtinMatchPlan(ctx, scrutinee, arms),
    () =>
      isListMatch(arms)
        ? genListMatch(ctx, scrutinee, arms)
        : ((base: Option<string>) =>
            ternaryTypes(ctx, arms, base)
              ? `((_v) => ${ternArms(ctx, arms, 0, base)})(${genExpr$(ctx, scrutinee)})`
              : genMatchChain(ctx, scrutinee, arms, base))(hook1(ctx.guardBaseType, scrutinee)),
    (plan) => genBuiltinMatch(ctx, scrutinee, plan),
  );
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
const genMatchChain = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  base: Option<string>,
): string =>
  (([armLines, catchAll]: [string[], Option<[Pattern, Expr]>]) => {
    const tail: string = ((_v) =>
      _v._tag === "Some"
        ? (({ value: [p, body] }) =>
            `  .otherwise(${catchAllParam(ctx, p)} => ${genLambdaBody(ctx, body)})`)(
            _v as Extract<Option<[Pattern, Expr]>, { _tag: "Some" }>,
          )
        : _v._tag === "None"
          ? _Option_isSome(ctx.guardBaseType) && hasArrArm(arms)
            ? '  .otherwise(() => { throw new Error("non-exhaustive match"); })'
            : "  .exhaustive()"
          : (() => {
              throw new Error("non-exhaustive match");
            })())(catchAll);
    return _Str_join(
      "\n",
      _Array_concat(_Array_prepend(`match(${genExpr$(ctx, scrutinee)})`, armLines), [tail]),
    );
  })(matchArmsLoop(ctx, arms, 0, base));
const genGuardArm = (
  ctx: GCtx,
  p: Pattern,
  body: Expr,
  guardOpt: Option<Expr>,
  base: Option<string>,
): string => {
  const root: string = _Option_isSome(base) ? "_g" : "_v";
  const conds0: string[] = patConds(ctx.keys, p, root);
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
              ? `((${name}) => ${genExpr$(ctx, g)})(${root})`
              : `((${name}) => ((${slot}) => ${genExpr$(ctx, g)})(${name}))(${root})`,
            conds0,
          );
        }
        default: {
          return _Array_append(
            slot === "" ? `(${genExpr$(ctx, g)})` : `((${slot}) => ${genExpr$(ctx, g)})(${root})`,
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
  return _Option_match(
    base,
    () => `.with((_v) => ${test}, ${handler})`,
    (b) => {
      const target: string = patTarget(ctx.keys, p, b);
      return target === b
        ? `.with((_v) => { const _g: any = _v; return ${test}; }, ${handler})`
        : `.with((_v): _v is ${target} => { const _g: any = _v; return ${test}; }, ${handler})`;
    },
  );
};
const recordLits: <A>(fields: ({ pat: Pattern; label: string } & A)[], i: number) => string[] =
  _curry(2, <A>(fields: ({ pat: Pattern; label: string } & A)[], i: number) =>
    _Option_match(
      _Array_get(i, fields),
      () => [] as string[],
      (f) => {
        const rest: string[] = recordLits(fields, i + 1);
        const $match = f.pat;
        switch ($match._tag) {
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
      },
    ),
  );
const ctorArgParts = (ctx: GCtx, ctor: string, args: Pattern[], i: number): [string[], string[]] =>
  _Option_match(
    _Array_get(i, args),
    () => _tuple([] as string[], [] as string[]),
    (a) =>
      (([restBinds, restLits]: [string[], string[]]) => {
        const key: string = keyAt(ctx, ctor, i);
        const $match = a;
        switch ($match._tag) {
          case "PBind": {
            const { name } = $match;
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
      })(ctorArgParts(ctx, ctor, args, i + 1)),
  );
const genWithArm = (ctx: GCtx, p: Pattern, body: Expr, base: Option<string>): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "PArr": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "PTuple": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "POr": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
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
        : genGuardArm(ctx, p, body, None as Option<Expr>, base);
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
        : genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    default: {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
  }
};
