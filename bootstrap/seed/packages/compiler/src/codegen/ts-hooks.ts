import type { Ctor, Expr, Field, LamParam, MatchArm, Name, Stmt, TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";
import type { AliasInfo, Scheme, VarSets } from "../infer/schemes";
import type { TsApi } from "../extensions/plugin";
import type { CtorFactoryTs, GenOpts, ParamAnnots } from "./gen-opts";
import type { TsEnv } from "../dts/ts-types";

/**
 * A top-level function whose type has variables. Its lambda gets the generic
 * `head`, and `env` has the letters for its body (ADR 0032, 0034).
 */
export type GenericFn = { value: Expr; ty: Ty; head: string; env: TsEnv };
export type LocalValue = { name: string; value: Expr; scope: SpanAt };

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_set,
  _Map_size,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_orElse,
  _Set_add,
  _Set_delete,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_join,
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
import {
  binders,
  freeRefs,
  groupLambda,
  isInner,
  localBinderNames,
  localGroup,
  scopedChildren,
} from "../ast/names";
import { exprSpan, spanKey } from "../ast/spans";
import { children, stmtExprs } from "../ast/walk";
import * as TsTypes from "../dts/ts-types";
import { isLetter, qualifyTy, recsEnv, tsOf } from "../dts/ts-types";
import * as Schemes from "../infer/schemes";
import { collect, emptyVarSets, isUpperStart } from "../infer/schemes";
import * as Types from "../infer/types";
import { takeArrows, TyCon, TyFn } from "../infer/types";
import {
  isTsPrimTy,
  placesOf,
  fnResultAt,
  jsGenOpts,
  primOperandAt,
  unionOperandAt,
  isBoolTy,
  recordOperandAt,
  typeAtTable,
} from "./gen-opts";
import { bindingRender, bindingTsType, rawReturnTs } from "./ts-bindings";
import { ctorFactoryTs } from "./ts-decls";
import { externType, flatHostType } from "./ts-externs";
const itemsOf: (t: Ty) => Ty = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return Types.tCon("Array", [
      Types.tUnion(
        _Array_flatMap((m: Ty) => {
          const $match$ = m;
          if ($match$._tag === "TyCon" && $match$.name === "List" && $match$.args.length === 1) {
            const {
              args: [elem],
            } = $match$ as Extract<Ty, { _tag: "TyCon" }>;
            return [elem];
          }
          return [] as Ty[];
        }, members),
      ),
    ]);
  }
  if ($match._tag === "TyCon" && $match.name === "List") {
    const { args } = $match;
    return Types.tCon("Array", args);
  }
  return t;
};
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
  if ($match._tag === "ECall" && $match.args.length >= 2) {
    return true;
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
 * How many arguments a function of type `t` can get in one call. A `()` parameter is a
 * call of its own.
 */
const arrows: (t: Ty) => number = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { from, to } = $match;
      return Types.isUnit(from) ? 0 : 1 + arrows(to);
    }
    default: {
      return 0;
    }
  }
};
/**
 * Does `t` print a type variable? Some variables of `env` print as a concrete type.
 */
const hasLetters = (t: Ty, env: TsEnv): boolean =>
  _Array_some(
    (id: number) => _Option_exists(isLetter, _Map_get(id, env.vars)),
    _Set_toArray(collect(t, emptyVarSets).tv),
  );
/**
 * The type of a function that gets `given` of its `arity` arguments. `returned`: a function
 * gives it as its result, so it must fit a printed `(a: A, b: B) => R`. A variable of the
 * other ones can be free, and then the result of the call is generic. `externType` prints
 * 2^(n-1) overloads for `n` arguments, so more than four get only the call with all of them.
 */
const partialType = (
  t: Ty,
  given: number,
  arity: number,
  returned: boolean,
  env: TsEnv,
  recs: Map<string, string>,
): Option<string> => {
  const texts: (a: Ty[]) => Option<string> = (types: Ty[]) => {
    const found: string[] = _Array_flatMap(
      (p: Ty) => _Option_mapOr([] as string[], (x: string) => [x], nameable(p, env)),
      types,
    );
    return length(found) === length(types)
      ? (Some(_Str_join(", ", found)) as Option<string>)
      : (None as Option<string>);
  };
  const [all, ret] = takeArrows(t, arity);
  const [first, rest] = takeArrows(t, given);
  const left: number = arity - given;
  const restType: (a: Ty) => string = (r: Ty) => (left > 4 ? flatHostType(r, left) : externType(r));
  const $match = _tuple(texts(all), nameable(ret, env));
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: ps }, { value: r }] = $match as [
      Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
      Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
    ];
    return Some(
      `${returned && hasLetters(t, env) ? "_Steps" : "_Curry"}<[${ps}], ${r}>`,
    ) as Option<string>;
  }
  return _Map_size(env.vars) === 0
    ? _Option_map((_: string) => {
        const named: string[] = _Array_flatMap(
          (i: number) =>
            _Option_mapOr(
              [] as string[],
              (p: Ty) => [`_${show(i)}: ${tsOf(p, env)}`],
              _Array_get(i, first),
            ),
          _Array_range(0, given),
        );
        return `((${_Str_join(", ", named)}) => ${restType(qualifyTy(rest, recs))})`;
      }, texts(first))
    : (None as Option<string>);
};
const importedNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImport": {
          const { names } = $match;
          return map((n: Name) => n.name, names);
        }
        case "SImportNs": {
          const { alias } = $match;
          return [alias.name];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * The top-level names whose value is not a lambda. Their type prints as it is.
 */
const plainLets: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      if ($match._tag === "SLet" && $match.value._tag === "ELambda") {
        return [] as string[];
      }
      if ($match._tag === "SLet") {
        const { name } = $match;
        return [name];
      }
      return [] as string[];
    }, stmts),
  );
/**
 * The names that the module binds at its top or imports, so not those of the prelude.
 */
const ownNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name } = $match;
          return [name];
        }
        case "SExtern": {
          const { name } = $match;
          return [name];
        }
        case "SType": {
          const { ctors } = $match;
          return map((c: Ctor) => c.name, ctors);
        }
        case "SImport": {
          const { names } = $match;
          return map((n: Name) => n.name, names);
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * The function that a lambda of type `t` is. A union can have one as a member. With
 * two of them, the type does not say which one the lambda is.
 */
const fnOf: (t: Ty) => Ty = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members: ms } = $match;
      const $match$ = filter((m: Ty) => {
        const $match$ = m;
        switch ($match$._tag) {
          case "TyFn": {
            return true;
          }
          default: {
            return false;
          }
        }
      }, ms);
      if ($match$.length === 1) {
        const [only] = $match$;
        return only;
      }
      return t;
    }
    default: {
      return t;
    }
  }
};
/**
 * The type that a lambda with `arity` parameters returns. `() -> T` has one arrow too.
 */
const resultOf = (t: Ty, arity: number): Option<Ty> => {
  const $match = fnOf(t);
  switch ($match._tag) {
    case "TyFn": {
      const { from, to } = $match;
      const [, ret] = takeArrows(Types.TyFn(from, to), arity === 0 ? 1 : arity);
      return Some(ret) as Option<Ty>;
    }
    default: {
      return None as Option<Ty>;
    }
  }
};
/**
 * Does a value of type `t` have a string that `tsc` takes for a `string`, if it does not
 * see `t`? A function keeps its own annotations.
 */
const hasLiteral: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TySingleton": {
      return true;
    }
    case "TyOneOf": {
      const { members } = $match;
      return _Array_some(hasLiteral, members);
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_some(hasLiteral, args);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowHasLiteral(row);
    }
    default: {
      return false;
    }
  }
};
const rowHasLiteral: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return hasLiteral(t) || rowHasLiteral(rest);
    }
    default: {
      return false;
    }
  }
};
/**
 * One annotation for each of a lambda's `arity` parameters.
 */
const paramTypes: <A>(t: Ty, arity: number, textOf: (a: Ty) => Option<A>) => Option<A>[] = _curry(
  3,
  <A>(t: Ty, arity: number, textOf: (a: Ty) => Option<A>) => {
    const [args, _ret] = takeArrows(fnOf(t), arity);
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
 * The calls that a function gives as its result, in `e` as the body of the function.
 */
const resultCalls: (e: Expr) => number[] = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ECall") {
        const { span: sp } = $loopMatch;
        return [spanKey(sp)];
      }
      if ($loopMatch._tag === "ETernary") {
        const { thenE, elseE } = $loopMatch;
        return concat(resultCalls(thenE), resultCalls(elseE));
      }
      if ($loopMatch._tag === "ELetIn") {
        const { body } = $loopMatch;
        e = body;
        continue;
      }
      if ($loopMatch._tag === "EMatch") {
        const { arms } = $loopMatch;
        return _Array_flatMap((a: MatchArm) => resultCalls(a.body), arms);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return _Option_mapOr([] as number[], resultCalls, _Array_get(length(exprs) - 1, exprs));
      }
      return [] as number[];
    }
  }
};
const resultCallsIn: (e: Expr) => number[] = (e: Expr) =>
  concat(
    ((_v) => (_v._tag === "ELambda" ? (({ body }) => resultCalls(body))(_v) : ([] as number[])))(e),
    _Array_flatMap(resultCallsIn, children(e)),
  );
const fieldTy = (row: Row, name: string): Option<Ty> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType: t, rest } = $loopMatch;
        if (label === name) {
          return Some(t) as Option<Ty>;
        } else {
          const $recur0 = rest;
          const $recur1 = name;
          row = $recur0;
          name = $recur1;
          continue;
        }
      }
      return None as Option<Ty>;
    }
  }
};
/**
 * The type of `fn` as its names declare it, if a generic value starts it. A call of `fn` has
 * a type with more arrows, when a type variable of the result is a function there. The
 * result `a` of `id: a -> a` is the declared type of the argument. A record has only the
 * fields that have such a type.
 */
const declaredTy = (fn: Expr, typeOf: (a: string, b: SpanAt) => Option<Ty>): Option<Ty> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name, span: sp } = $match;
      return typeOf(name, sp);
    }
    case "ERecord": {
      const { fields } = $match;
      return Some(
        Types.TyRecord(
          reduce(
            _curry(2, (row: Row, f: Field) => {
              const $match$ = declaredTy(f.value, typeOf);
              switch ($match$._tag) {
                case "Some": {
                  const { value: t } = $match$;
                  return Types.rExtend(f.name, t, row);
                }
                case "None": {
                  return row;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }),
            Types.RowEmpty,
            fields,
          ),
        ),
      );
    }
    case "EField": {
      const { target, name } = $match;
      const $match$ = declaredTy(target, typeOf);
      if ($match$._tag === "Some" && $match$.value._tag === "TyRecord") {
        const {
          value: { row },
        } = $match$ as Extract<Option<Ty>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyRecord" }>;
        };
        return fieldTy(row, name);
      }
      return None as Option<Ty>;
    }
    case "ECall": {
      const { fn: callee, args } = $match;
      return _Option_flatMap(
        (t: Ty) => {
          const [params, ret] = takeArrows(t, length(args));
          const $match$ = ret;
          switch ($match$._tag) {
            case "TyVar": {
              return _Option_flatMap(
                (a: Expr) => declaredTy(a, typeOf),
                _Option_flatMap(
                  (i: number) => _Array_get(i, args),
                  _Array_find(
                    (i: number) => eq(_Array_get(i, params), Some(ret) as Option<Ty>),
                    _Array_range(0, length(params)),
                  ),
                ),
              );
            }
            default: {
              return Some(ret) as Option<Ty>;
            }
          }
        },
        declaredTy(callee, typeOf),
      );
    }
    case "ETernary": {
      const { thenE, elseE } = $match;
      return _Option_orElse(declaredTy(elseE, typeOf), declaredTy(thenE, typeOf));
    }
    default: {
      return None as Option<Ty>;
    }
  }
};

/**
 * The local `let`s in `e` that have no lambda and no annotation, each one before those in it.
 */
const localValues: (e: Expr) => LocalValue[] = (e: Expr) =>
  concat(
    ((_v) =>
      _v._tag === "ELetIn" && _v.value._tag === "ELambda"
        ? ([] as LocalValue[])
        : _v._tag === "ELetIn" && _v.annot._tag === "None"
          ? (({ name, value, body }) => [{ name: name, value: value, scope: exprSpan(body) }])(
              _v as Extract<Expr, { _tag: "ELetIn" }> & {
                annot: Extract<Extract<Expr, { _tag: "ELetIn" }>["annot"], { _tag: "None" }>;
              },
            )
          : ([] as LocalValue[]))(e),
    _Array_flatMap(localValues, children(e)),
  );
/**
 * Is `e` one of the names in `scope`, or a call of one? Its value is `any` then.
 */
const isUntyped = (e: Expr, scope: Set<string>): boolean => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name } = $loopMatch;
        return _Set_has(name, scope);
      }
      if ($loopMatch._tag === "ECall") {
        const { fn } = $loopMatch;
        const $recur0 = fn;
        const $recur1 = scope;
        e = $recur0;
        scope = $recur1;
        continue;
      }
      return false;
    }
  }
};
/**
 * The references in `e` to a local function that prints with no type, by span. `_curry(…)`
 * makes such a function `any`, so a call with some of its arguments needs no cast.
 * `scope`: the names of these functions outside `e`.
 */
const untypedRefs: <A>(e: Expr, scope: Set<string>, typeOf: (a: SpanAt) => Option<A>) => number[] =
  _curry(3, <A>(e: Expr, scope: Set<string>, typeOf: (a: SpanAt) => Option<A>) => {
    const $match = e;
    if ($match._tag === "ERef") {
      const { name, span: sp } = $match;
      return _Set_has(name, scope) ? [spanKey(sp)] : ([] as number[]);
    }
    if ($match._tag === "ELetIn" && $match.value._tag === "ELambda") {
      const [group, rest] = localGroup(e);
      const inner: Set<string> = reduce(
        _curry(
          2,
          (
            names: Set<string>,
            g: {
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            },
          ) =>
            _Option_isNone(typeOf(g.fn.sp)) ? _Set_add(g.name, names) : _Set_delete(g.name, names),
        ),
        scope,
        group,
      );
      return concat(
        _Array_flatMap(
          (g: {
            fn: { params: LamParam[]; body: Expr; sp: SpanAt };
            name: string;
            ns: SpanAt;
            annot: Option<TypeExpr>;
            sp: SpanAt;
          }) => untypedRefs(groupLambda(g), inner, typeOf),
          group,
        ),
        untypedRefs(rest, inner, typeOf),
      );
    }
    if ($match._tag === "ELetIn") {
      const { name, value, body } = $match;
      if (isUntyped(value, scope) && _Option_isNone(typeOf(exprSpan(value)))) {
        return concat(
          untypedRefs(value, scope, typeOf),
          untypedRefs(body, _Set_add(name, scope), typeOf),
        );
      }
    }
    return _Array_flatMap(
      (c: { expr: Expr; names: string[] }) =>
        untypedRefs(
          c.expr,
          reduce(
            _curry(2, (names: Set<string>, n: string) => _Set_delete(n, names)),
            scope,
            c.names,
          ),
          typeOf,
        ),
      scopedChildren(e),
    );
  });
/**
 * The type that a call to a generic function wants for each lambda it gets, by the
 * span of the lambda. The lambda can give a narrower type, which leaves an optional
 * field out (ADR 0323), and `tsc` would take that one for the function's variable.
 */
const wantedIn = (
  e: Expr,
  typeAt: Map<number, Ty>,
  isGeneric: (a: string) => boolean,
): [number, Ty][] => {
  const here: [number, Ty][] = ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    (({ fn: { name, span: fnSpan }, args }) => isGeneric(name))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name, span: fnSpan }, args }) =>
          ((want: Ty[]) =>
            _Array_flatMap(
              (i: number) => {
                const $match = _tuple(_Array_get(i, args), _Array_get(i, want));
                if (
                  $match[0]._tag === "Some" &&
                  $match[0].value._tag === "ELambda" &&
                  $match[1]._tag === "Some"
                ) {
                  const [
                    {
                      value: { span: sp },
                    },
                    { value: t },
                  ] = $match as [
                    Extract<[Option<Expr>, Option<Ty>][0], { _tag: "Some" }> & {
                      value: Extract<
                        Extract<[Option<Expr>, Option<Ty>][0], { _tag: "Some" }>["value"],
                        { _tag: "ELambda" }
                      >;
                    },
                    Extract<[Option<Expr>, Option<Ty>][1], { _tag: "Some" }>,
                  ];
                  return [_tuple(spanKey(sp), t)];
                }
                return [] as [number, Ty][];
              },
              _Array_range(0, length(args)),
            ))(
            _Option_mapOr(
              [] as Ty[],
              (t: Ty) => {
                const [params, _ret] = takeArrows(t, length(args));
                return params;
              },
              _Map_get(spanKey(fnSpan), typeAt),
            ),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : ([] as [number, Ty][]))(e);
  return concat(
    here,
    _Array_flatMap((c: Expr) => wantedIn(c, typeAt, isGeneric), children(e)),
  );
};
/**
 * Whether `tsc` can narrow a union that starts with this value. A literal or a generic
 * call can have the type of the union here, and a narrower one in `tsc`.
 */
const narrows: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return false;
    }
    case "EField": {
      return false;
    }
    default: {
      return true;
    }
  }
};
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
  nsArity: Map<string, number>,
  docs: boolean,
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
) => GenOpts = _curry(
  6,
  <A, B, C>(
    stmts: Stmt[],
    typed: {
      env: Map<string, Scheme>;
      types: ({ span: SpanAt; ty: Ty } & A)[];
      letParams: ({ span: SpanAt; ty: Ty } & B)[];
      aliases: Map<string, AliasInfo>;
    } & C,
    recs: Map<string, string>,
    nsArity: Map<string, number>,
    docs: boolean,
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  ) => {
    const env: Map<string, Scheme> = typed.env;
    const typeAt: Map<number, Ty> = typeAtTable(typed.types);
    const letParamAt: Map<number, Ty> = typeAtTable(typed.letParams);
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
    const genericAt: Map<number, GenericFn> = _Map_fromEntries(
      map((g: GenericFn) => _tuple(spanKey(exprSpan(g.value)), g), generics),
    );
    const lettersAt: Map<number, TsEnv> = _Map_fromEntries(
      _Array_flatMap(
        (g: GenericFn) => map((sp: SpanAt) => _tuple(spanKey(sp), g.env), askedSpansIn(g.value)),
        generics,
      ),
    );
    const envAt: (a: number) => TsEnv = (key: number) => _Map_getOr(concrete, key, lettersAt);
    const isGeneric: (a: string) => boolean = (name: string) =>
      _Option_exists((sc: Scheme) => length(sc.vars) > 0, _Map_get(name, env));
    const own: Set<string> = ownNames(stmts);
    const locals: Set<string> = localBinderNames(stmts);
    const topRefs: Set<number> = _Set_fromArray(
      map(
        ([, sp]: [string, SpanAt]) => spanKey(sp),
        _Array_flatMap((e: Expr) => freeRefs(e, new Set<string>()), stmtExprs(stmts)),
      ),
    );
    const isLocal: (a: string, b: SpanAt) => boolean = (name: string, sp: SpanAt) =>
      _Set_has(name, locals) && !_Set_has(spanKey(sp), topRefs);
    const imported: Set<string> = importedNames(stmts);
    const plain: Set<string> = plainLets(stmts);
    const isImported: (a: Expr) => boolean = (fn: Expr) => {
      while (true) {
        {
          const $loopMatch = fn;
          if ($loopMatch._tag === "ECall") {
            const { fn: first } = $loopMatch;
            fn = first;
            continue;
          }
          if ($loopMatch._tag === "ERef") {
            const { name } = $loopMatch;
            return _Set_has(name, imported);
          }
          if ($loopMatch._tag === "EField") {
            const { target } = $loopMatch;
            fn = target;
            continue;
          }
          return false;
        }
      }
    };
    const letTypeAt: (a: SpanAt) => Option<string> = (sp: SpanAt) =>
      _Option_flatMap((t: Ty) => nameable(t, concrete), _Map_get(spanKey(sp), letParamAt));
    const untyped: Set<number> = _Set_fromArray(
      _Array_flatMap((e: Expr) => untypedRefs(e, new Set<string>(), letTypeAt), stmtExprs(stmts)),
    );
    const single: Set<string> = _Set_fromArray(
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        if ($match._tag === "SLet" && $match.value._tag === "ELambda") {
          return [] as string[];
        }
        if ($match._tag === "SLet") {
          const { name, value } = $match;
          if (_Option_isSome(letTypeAt(exprSpan(value)))) {
            return [name];
          }
        }
        return [] as string[];
      }, stmts),
    );
    const genericTy: (a: string, b: SpanAt) => Option<Ty> = (name: string, sp: SpanAt) =>
      _Set_has(name, own) && !isLocal(name, sp) && !_Set_has(name, single) && isGeneric(name)
        ? _Option_map((sc: Scheme) => sc.ty, _Map_get(name, env))
        : (None as Option<Ty>);
    const exprs: Expr[] = stmtExprs(stmts);
    const localLets: LocalValue[] = filter(
      (l: LocalValue) => _Option_isNone(letTypeAt(exprSpan(l.value))),
      _Array_flatMap(localValues, exprs),
    );
    const countIn: (a: string[]) => Map<string, number> = (names) =>
      reduce(
        _curry(2, (counts, n) => _Map_set(n, _Map_getOr(0, n, counts) + 1, counts)),
        new Map(),
        names,
      );
    const bound: Map<string, number> = countIn(_Array_flatMap(binders, exprs));
    const lets: Map<string, number> = countIn(map((l: LocalValue) => l.name, localLets));
    const isOnlyLet: (a: string) => boolean = (name: string) =>
      _Map_has(name, lets) && eq(_Map_get(name, lets), _Map_get(name, bound));
    const letAt: (a: string, b: SpanAt) => Option<number> = (name: string, sp: SpanAt) =>
      !isOnlyLet(name)
        ? (None as Option<number>)
        : reduce(
            _curry(2, (found: Option<number>, l: LocalValue) =>
              l.name === name && l.scope.start <= sp.start && sp.end <= l.scope.end
                ? (Some(spanKey(exprSpan(l.value))) as Option<number>)
                : found,
            ),
            None as Option<number>,
            localLets,
          );
    const typeIn: (a: Map<number, Ty>, b: string, c: SpanAt) => Option<Ty> = (
      known: Map<number, Ty>,
      name: string,
      sp: SpanAt,
    ) => {
      const $match = letAt(name, sp);
      switch ($match._tag) {
        case "Some": {
          const { value: key } = $match;
          return _Map_get(key, known);
        }
        case "None": {
          return genericTy(name, sp);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    };
    const localTypes: Map<number, Ty> = reduce(
      _curry(2, (known: Map<number, Ty>, l: LocalValue) => {
        const $match = declaredTy(
          l.value,
          _curry(2, (name: string, sp: SpanAt) => typeIn(known, name, sp)),
        );
        switch ($match._tag) {
          case "Some": {
            const { value: t } = $match;
            return _Map_set(spanKey(exprSpan(l.value)), t, known);
          }
          case "None": {
            return known;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }),
      new Map<number, Ty>(),
      localLets,
    );
    const declaredAt: (a: string, b: SpanAt) => Option<Ty> = _curry(2, (name: string, sp: SpanAt) =>
      typeIn(localTypes, name, sp),
    );
    const returned: Set<number> = _Set_fromArray(_Array_flatMap(resultCallsIn, exprs));
    const flatArity: (a: Expr) => number = (fn: Expr) => {
      const typed: () => number = () =>
        _Option_mapOr(
          0,
          arrows,
          _Option_orElse(_Map_get(spanKey(exprSpan(fn)), typeAt), declaredTy(fn, declaredAt)),
        );
      const $match = fn;
      if ($match._tag === "EField" && $match.target._tag === "ERef") {
        const {
          target: { name: alias },
          name,
        } = $match as Extract<Expr, { _tag: "EField" }> & {
          target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
        };
        if (isUpperStart(alias) && !_Set_has(alias, locals)) {
          return _Map_getOr(0, `${alias}.${name}`, nsArity);
        }
      }
      if ($match._tag === "ERef") {
        const { span: sp } = $match;
        if (_Set_has(spanKey(sp), untyped)) {
          return 0;
        }
      }
      if ($match._tag === "ERef") {
        const { name, span: sp } = $match;
        if (!isImported(fn) && (isLocal(name, sp) || _Set_has(name, plain))) {
          return typed();
        }
      }
      if ($match._tag === "ERef") {
        const { name } = $match;
        if (_Set_has(name, own) && isGeneric(name)) {
          return _Option_mapOr(0, (sc: Scheme) => arrows(sc.ty), _Map_get(name, env));
        }
      }
      if ($match._tag === "ERef") {
        return 0;
      }
      return _Array_some(
        ([name, ,]: [string, SpanAt]) => _Set_has(name, imported),
        freeRefs(fn, new Set<string>()),
      )
        ? 0
        : typed();
    };
    const wantedAt: Map<number, Ty> = _Map_fromEntries(
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SLet": {
            const { value } = $match;
            return wantedIn(value, typeAt, isGeneric);
          }
          case "SExpr": {
            const { value } = $match;
            return wantedIn(value, typeAt, isGeneric);
          }
          default: {
            return [] as [number, Ty][];
          }
        }
      }, stmts),
    );
    const resultAt: (a: number, b: number) => Option<string> = (key: number, arity: number) => {
      const $match = _tuple(_Map_get(key, wantedAt), _Map_get(key, typeAt));
      if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
        const [{ value: want }, { value: own }] = $match as [
          Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>,
          Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
        ];
        return _Option_flatMap(
          (ret: Ty) =>
            eq(Some(ret) as Option<Ty>, resultOf(own, arity))
              ? (None as Option<string>)
              : nameable(ret, envAt(key)),
          resultOf(want, arity),
        );
      }
      return None as Option<string>;
    };
    const spanTextAt: (a: SpanAt) => Option<string> = (sp: SpanAt) => {
      const key: number = spanKey(sp);
      return _Option_flatMap((t: Ty) => nameable(t, envAt(key)), _Map_get(key, typeAt));
    };
    const typeTextAt: (a: Expr) => Option<string> = (e: Expr) => spanTextAt(exprSpan(e));
    const taggedTextAt: (a: Expr) => Option<string> = (e: Expr) => {
      const key: number = spanKey(exprSpan(e));
      return _Option_flatMap(
        (t: Ty) => nameable(t, TsTypes.showTags(t, envAt(key))),
        _Map_get(key, typeAt),
      );
    };
    return {
      ...jsGenOpts,
      fnResult: fnResultAt(typed.types),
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
        _Option_map((sc: Scheme) => externType(qualifyTy(sc.ty, recs)), _Map_get(name, env)),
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
          const key: number = spanKey(sp);
          const $match = _Map_get(key, genericAt);
          switch ($match._tag) {
            case "Some": {
              const { value: g } = $match;
              return {
                generics: g.head,
                params: paramTypes(g.ty, arity, (t: Ty) => Some(tsOf(t, g.env)) as Option<string>),
                result: None as Option<string>,
                hidden: None as Option<string>,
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
                result: resultAt(key, arity),
                hidden: _Option_flatMap(
                  (ret: Ty) =>
                    hasLiteral(ret) ? nameable(ret, envAt(key)) : (None as Option<string>),
                  _Option_flatMap((t: Ty) => resultOf(t, arity), _Map_get(key, typeAt)),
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
      annotateUnion: Some(
        _curry(2, (nameSpan: SpanAt, value: Expr) => {
          const key: number = spanKey(nameSpan);
          const $match = _Map_get(key, typeAt);
          if ($match._tag === "Some" && $match.value._tag === "TyOneOf") {
            const {
              value: { members: ms },
            } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyOneOf" }>;
            };
            const union: Ty = Types.TyOneOf(ms);
            return narrows(value) ||
              !eq(_Map_get(spanKey(exprSpan(value)), typeAt), Some(union) as Option<Ty>)
              ? nameable(union, envAt(key))
              : (None as Option<string>);
          }
          return None as Option<string>;
        }),
      ) as Option<(a: SpanAt, b: Expr) => Option<string>>,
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
            const key: number = spanKey(exprSpan(e));
            return _Option_flatMap((t: Ty) => castType(t, envAt(key)), _Map_get(key, typeAt));
          } else {
            return None as Option<string>;
          }
        }
        return None as Option<string>;
      }) as Option<(a: Expr) => Option<string>>,
      annotatePartial: Some((e: Expr) => {
        const $match = e;
        if ($match._tag === "ECall" && $match.args.length >= 1) {
          const { fn, args, span: sp } = $match as Extract<Expr, { _tag: "ECall" }>;
          const arity: number = flatArity(fn);
          return length(args) < arity
            ? _Option_flatMap(
                (t: Ty) =>
                  partialType(
                    t,
                    length(args),
                    arity,
                    _Set_has(spanKey(sp), returned),
                    envAt(spanKey(sp)),
                    recs,
                  ),
                _Map_get(spanKey(exprSpan(fn)), typeAt),
              )
            : (None as Option<string>);
        }
        return None as Option<string>;
      }) as Option<(a: Expr) => Option<string>>,
      annotateArgs: Some((e: Expr) => {
        const key: number = spanKey(exprSpan(e));
        return hasTypeArgs(e)
          ? _Option_flatMap((t: Ty) => typeArgs(t, envAt(key)), _Map_get(key, typeAt))
          : (None as Option<string>);
      }) as Option<(a: Expr) => Option<string>>,
      guardBaseType: Some(taggedTextAt) as Option<(a: Expr) => Option<string>>,
      hiddenTags: Some((e: Expr) => {
        const key: number = spanKey(exprSpan(e));
        const env: TsEnv = envAt(key);
        return _Option_exists(
          (t: Ty) => TsTypes.hidesTags(t, env) || TsTypes.hidesTags(itemsOf(t), env),
          _Map_get(key, typeAt),
        );
      }) as Option<(a: Expr) => boolean>,
      listBuffer: Some((e: Expr) => {
        const key: number = spanKey(exprSpan(e));
        return _Option_flatMap(
          (t: Ty) => {
            const items: Ty = itemsOf(t);
            return nameable(items, TsTypes.showTags(items, envAt(key)));
          },
          _Map_get(key, typeAt),
        );
      }) as Option<(a: Expr) => Option<string>>,
      flattenPipe: true,
      tupleHelper: true,
      preserveInfix: true,
      preserveJsx: true,
      primOperand: primOperandAt(isTsPrimTy, typed.types),
      unionOperand: unionOperandAt(typed.types),
      boolOperand: primOperandAt(isBoolTy, typed.types),
      recordOperand: recordOperandAt(isTsPrimTy, typed.types),
      places: placesOf(typed.types),
      moduleExt: "",
      docs: docs,
    };
  },
);
