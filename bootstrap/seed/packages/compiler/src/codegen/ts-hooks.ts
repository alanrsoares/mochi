import type { Ctor, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { AliasInfo, Scheme, VarSets } from "../infer/schemes";
import type { TsApi } from "../extensions/plugin";
import type { CtorFactoryTs, GenOpts, ParamAnnots } from "./gen-opts";
import type { TsEnv } from "../dts/ts-types";

/**
 * A top-level function whose type has variables. Its lambda gets the generic
 * `head`, and `env` has the letters for its body (ADR 0032, 0034).
 */
export type GenericFn = { value: Expr; ty: Ty; head: string; env: TsEnv };

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_every,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Array_some,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Option_exists,
  _Option_flatMap,
  _Option_map,
  _Option_match,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_join,
  _curry,
  _keyOf,
  _list,
  _setAdd,
  _tuple,
  concat,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isInner } from "../ast/names";
import { exprSpan, spanKey } from "../ast/spans";
import { children } from "../ast/walk";
import * as TsTypes from "../dts/ts-types";
import { recsEnv, tsOf } from "../dts/ts-types";
import * as Schemes from "../infer/schemes";
import { collect, emptyVarSets, isUpperStart } from "../infer/schemes";
import * as Types from "../infer/types";
import { takeArrows, TyCon, TyFn } from "../infer/types";
import { isTsPrimTy, jsGenOpts, primOperandAt, recordOperandAt, typeAtTable } from "./gen-opts";
import { bindingRender, bindingTsType, rawReturnTs } from "./ts-bindings";
import { ctorFactoryTs } from "./ts-decls";
import { externType } from "./ts-externs";
/**
 * The text of a type, if each variable and row tail in it has a letter here.
 */
const nameable = (t: Ty, env: TsEnv): Option<string> => {
  const free: VarSets = collect(t, emptyVarSets);
  return _Array_every(
    (id: number) => _Map_has(id, env.vars),
    _Set_toArray(_Set_union(free.tv, free.rv)),
  )
    ? (Some(tsOf(t, env)) as Option<string>)
    : (None as Option<string>);
};
/**
 * The type to cast a constructor's or helper's call to. Its arguments fix only
 * the parameters that they mention, and `tsc` widens the others to `unknown`
 * (ADR 0043, 0164). A type with no parameters needs no cast.
 */
const castType = (t: Ty, env: TsEnv): Option<string> => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.args.length === 0) {
    return None as Option<string>;
  }
  if ($match._tag === "TyCon") {
    return nameable(t, env);
  }
  return None as Option<string>;
};
/**
 * The type arguments of a value of type `t`, if two parts of the value can have different
 * types. A constructor has the type parameters of its type, in the same order.
 */
const typeArgs = (t: Ty, env: TsEnv): Option<string> => {
  const $match = t;
  if ($match._tag === "TyCon") {
    const { args } = $match;
    if (Types.isLoose(t)) {
      return _Option_map(
        (_: string) =>
          `<${_Str_join(
            ", ",
            map((a: Ty) => tsOf(a, env), args),
          )}>`,
        nameable(t, env),
      );
    }
  }
  return None as Option<string>;
};
/**
 * Does `e` make a value with more than one part, or a collection that can get more?
 */
const hasTypeArgs: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if ($match._tag === "ECall" && $match.fn._tag === "ERef" && $match.args.length >= 2) {
    const {
      fn: { name },
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return isUpperStart(name);
  }
  if ($match._tag === "EMap") {
    return true;
  }
  if ($match._tag === "ESet") {
    return true;
  }
  return false;
};
/**
 * Whether a call with `n` arguments has a variable in its result that none of
 * the arguments mention (ADR 0164). A partial application is left to `tsc`.
 */
const hasPhantomResult: <A>(sc: { ty: Ty; vars: number[] } & A, n: number) => boolean = _curry(
  2,
  <A>(sc: { ty: Ty; vars: number[] } & A, n: number) => {
    const $match = takeArrows(sc.ty, n);
    if ($match[1]._tag === "TyFn") {
      return false;
    }
    {
      const [args, ret] = $match;
      const seen: VarSets = reduce(
        _curry(2, (acc: VarSets, a: Ty) => collect(a, acc)),
        emptyVarSets,
        args,
      );
      const inResult: Set<number> = collect(ret, emptyVarSets).tv;
      return (
        length(args) === n &&
        _Array_some((id: number) => _Set_has(id, inResult) && !_Set_has(id, seen.tv), sc.vars)
      );
    }
  },
);
/**
 * One annotation for each of a lambda's `arity` parameters.
 */
const paramTypes: <A>(t: Ty, arity: number, textOf: (a: Ty) => Option<A>) => Option<A>[] = _curry(
  3,
  <A>(t: Ty, arity: number, textOf: (a: Ty) => Option<A>) => {
    const [args, _ret] = takeArrows(t, arity);
    return map((i: number) => _Option_flatMap(textOf, _Array_get(i, args)), _Array_range(0, arity));
  },
);

const genericFns = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  recs: Map<string, string>,
): GenericFn[] =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, annot, value } = $match;
        const $match$ = _tuple(value, _Map_get(name, env));
        if ($match$[0]._tag === "ELambda" && $match$[1]._tag === "Some") {
          const [, { value: sc }] = $match$ as [
            Extract<[Expr, Option<Scheme>][0], { _tag: "ELambda" }>,
            Extract<[Expr, Option<Scheme>][1], { _tag: "Some" }>,
          ];
          if (isInner(name) || length(sc.vars) + length(sc.rvars) === 0) {
            return [] as GenericFn[];
          } else {
            const rendered = bindingRender(sc, annot, value, recs);
            return [{ value: value, ty: sc.ty, head: rendered.head, env: rendered.env }];
          }
        }
        return [] as GenericFn[];
      }
      default: {
        return [] as GenericFn[];
      }
    }
  }, stmts);
const isRef: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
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
 * The spans at this node where codegen can ask for a type: a lambda, a call, a
 * scrutinee, the binder of a `let?` or a typed `let`, and an empty collection.
 */
const askedSpans: (e: Expr) => SpanAt[] = (e: Expr) => {
  const $match = e;
  if ($match._tag === "ELambda") {
    const { span: sp } = $match;
    return [sp];
  }
  if ($match._tag === "ECall") {
    const { span: sp } = $match;
    return [sp];
  }
  if ($match._tag === "EMatch") {
    const { scrutinee } = $match;
    return [exprSpan(scrutinee)];
  }
  if ($match._tag === "ELetBind") {
    const { paramSpan } = $match;
    return [paramSpan];
  }
  if ($match._tag === "ELetIn" && $match.annot._tag === "Some") {
    const { nameSpan } = $match as Extract<Expr, { _tag: "ELetIn" }> & {
      annot: Extract<Extract<Expr, { _tag: "ELetIn" }>["annot"], { _tag: "Some" }>;
    };
    return [nameSpan];
  }
  if ($match._tag === "EField" && $match.name === "empty") {
    const { target, span: sp } = $match;
    return isRef(target) ? [sp] : ([] as SpanAt[]);
  }
  if ($match._tag === "EArr" && $match.elements.length === 0) {
    const { span: sp } = $match as Extract<Expr, { _tag: "EArr" }>;
    return [sp];
  }
  if ($match._tag === "EList" && $match.elements.length === 0) {
    const { span: sp } = $match as Extract<Expr, { _tag: "EList" }>;
    return [sp];
  }
  if ($match._tag === "ESet" && $match.elements.length === 0) {
    const { span: sp } = $match as Extract<Expr, { _tag: "ESet" }>;
    return [sp];
  }
  if ($match._tag === "EMap" && $match.entries.length === 0) {
    const { span: sp } = $match as Extract<Expr, { _tag: "EMap" }>;
    return [sp];
  }
  return [] as SpanAt[];
};
const askedSpansIn: (e: Expr) => SpanAt[] = (e: Expr) =>
  concat(askedSpans(e), _Array_flatMap(askedSpansIn, children(e)));
/**
 * The TypeScript backend's options, from the results of inference. Letters go by
 * position, so one variable can have two letters in two bindings: each binding's
 * nodes keep its own map.
 */
export const tsGenOpts: <A, B, C>(
  stmts: Stmt[],
  typed: {
    env: Map<string, Scheme>;
    types: ({ span: SpanAt; ty: Ty } & A)[];
    letParams: ({ span: SpanAt; ty: Ty } & B)[];
    aliases: Map<string, AliasInfo>;
  } & C,
  recs: Map<string, string>,
  docs: boolean,
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
) => GenOpts = _curry(
  5,
  <A, B, C>(
    stmts: Stmt[],
    typed: {
      env: Map<string, Scheme>;
      types: ({ span: SpanAt; ty: Ty } & A)[];
      letParams: ({ span: SpanAt; ty: Ty } & B)[];
      aliases: Map<string, AliasInfo>;
    } & C,
    recs: Map<string, string>,
    docs: boolean,
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  ) => {
    const env: Map<string, Scheme> = typed.env;
    const typeAt: Map<string, Ty> = typeAtTable(typed.types);
    const letParamAt: Map<string, Ty> = typeAtTable(typed.letParams);
    const concrete: TsEnv = recsEnv(recs);
    const writtenAt: Map<string, TypeExpr> = _Map_fromEntries(
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        if ($match._tag === "SLet" && $match.annot._tag === "Some") {
          const {
            name,
            annot: { value: te },
          } = $match as Extract<Stmt, { _tag: "SLet" }> & {
            annot: Extract<Extract<Stmt, { _tag: "SLet" }>["annot"], { _tag: "Some" }>;
          };
          return [_tuple(name, te)];
        }
        return [] as [string, TypeExpr][];
      }, stmts),
    );
    const generics: GenericFn[] = genericFns(stmts, env, recs);
    const genericAt: Map<string, GenericFn> = _Map_fromEntries(
      map((g: GenericFn) => _tuple(spanKey(exprSpan(g.value)), g), generics),
    );
    const lettersAt: Map<string, TsEnv> = _Map_fromEntries(
      _Array_flatMap(
        (g: GenericFn) => map((sp: SpanAt) => _tuple(spanKey(sp), g.env), askedSpansIn(g.value)),
        generics,
      ),
    );
    const envAt: (a: string) => TsEnv = (key: string) => _Map_getOr(concrete, key, lettersAt);
    const spanTextAt: (a: SpanAt) => Option<string> = (sp: SpanAt) => {
      const key: string = spanKey(sp);
      return _Option_flatMap((t: Ty) => nameable(t, envAt(key)), _Map_get(key, typeAt));
    };
    const typeTextAt: (a: Expr) => Option<string> = (e: Expr) => spanTextAt(exprSpan(e));
    const letTypeAt: (a: SpanAt) => Option<string> = (sp: SpanAt) =>
      _Option_flatMap((t: Ty) => nameable(t, concrete), _Map_get(spanKey(sp), letParamAt));
    return {
      ...jsGenOpts,
      annotateLet: Some(
        _curry(2, (name: string, value: Expr) => {
          if (isInner(name)) {
            return None as Option<string>;
          } else {
            const $match = value;
            switch ($match._tag) {
              case "ELambda": {
                return _Option_map(
                  (sc: Scheme) =>
                    `: ${bindingTsType(sc, _Map_get(name, writtenAt), value, recs, bindingHooks)}`,
                  _Map_get(name, env),
                );
              }
              default: {
                return _Option_map((ts: string) => `: ${ts}`, letTypeAt(exprSpan(value)));
              }
            }
          }
        }),
      ) as Option<(a: string, b: Expr) => Option<string>>,
      annotateRaw: Some(
        _curry(2, (name: string, value: Expr) => {
          if (isInner(name)) {
            return None as Option<string>;
          } else {
            const $match = value;
            switch ($match._tag) {
              case "ELambda": {
                return _Option_flatMap(
                  (sc: Scheme) => rawReturnTs(sc, _Map_get(name, writtenAt), value, recs),
                  _Map_get(name, env),
                );
              }
              default: {
                return None as Option<string>;
              }
            }
          }
        }),
      ) as Option<(a: string, b: Expr) => Option<string>>,
      annotateExtern: Some((name: string) =>
        _Option_map((sc: Scheme) => externType(sc.ty), _Map_get(name, env)),
      ) as Option<(a: string) => Option<string>>,
      annotateCtor: Some(
        _curry(2, (s: Stmt, c: Ctor) => {
          const $match = s;
          switch ($match._tag) {
            case "SType": {
              const { name, params } = $match;
              return Some(
                ctorFactoryTs(name, params, c, typed.aliases, recs),
              ) as Option<CtorFactoryTs>;
            }
            default: {
              return None as Option<CtorFactoryTs>;
            }
          }
        }),
      ) as Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>,
      annotateParams: Some(
        _curry(2, (sp: SpanAt, arity: number) => {
          const key: string = spanKey(sp);
          const $match = _Map_get(key, genericAt);
          switch ($match._tag) {
            case "Some": {
              const { value: g } = $match;
              return {
                generics: g.head,
                params: paramTypes(g.ty, arity, (t: Ty) => Some(tsOf(t, g.env)) as Option<string>),
              };
            }
            case "None": {
              return {
                generics: "",
                params: _Option_match(
                  _Map_get(key, typeAt),
                  () => [] as Option<string>[],
                  (t) => paramTypes(t, arity, (p: Ty) => nameable(p, envAt(key))),
                ),
              };
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }),
      ) as Option<(a: SpanAt, b: number) => ParamAnnots>,
      annotateEmpty: Some(typeTextAt) as Option<(a: Expr) => Option<string>>,
      annotateLetin: Some(letTypeAt) as Option<(a: SpanAt) => Option<string>>,
      annotateBind: Some(spanTextAt) as Option<(a: SpanAt) => Option<string>>,
      annotateCall: Some((e: Expr) => {
        const $match = e;
        if (
          $match._tag === "ECall" &&
          $match.origin._tag === "Some" &&
          $match.origin.value === "glsl"
        ) {
          return typeTextAt(e);
        }
        if ($match._tag === "ECall" && $match.fn._tag === "ERef") {
          const {
            fn: { name },
            args,
          } = $match as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          };
          if (
            isUpperStart(name) ||
            _Option_exists((sc: Scheme) => hasPhantomResult(sc, length(args)), _Map_get(name, env))
          ) {
            const key: string = spanKey(exprSpan(e));
            return _Option_flatMap((t: Ty) => castType(t, envAt(key)), _Map_get(key, typeAt));
          } else {
            return None as Option<string>;
          }
        }
        return None as Option<string>;
      }) as Option<(a: Expr) => Option<string>>,
      annotateArgs: Some((e: Expr) => {
        const key: string = spanKey(exprSpan(e));
        return hasTypeArgs(e)
          ? _Option_flatMap((t: Ty) => typeArgs(t, envAt(key)), _Map_get(key, typeAt))
          : (None as Option<string>);
      }) as Option<(a: Expr) => Option<string>>,
      guardBaseType: Some(typeTextAt) as Option<(a: Expr) => Option<string>>,
      flattenPipe: true,
      tupleHelper: true,
      preserveInfix: true,
      preserveJsx: true,
      primOperand: primOperandAt(isTsPrimTy, typed.types),
      recordOperand: recordOperandAt(isTsPrimTy, typed.types),
      moduleExt: "",
      docs: docs,
    };
  },
);
