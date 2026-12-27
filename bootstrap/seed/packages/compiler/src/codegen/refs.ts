import type {
  Ctor,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  Name,
  Stmt,
} from "../ast/ast";
import type { EqField } from "./gen-opts";
import type { GCtx } from "./gen-ctx";
import type { CallForm, FieldForm, FusedMatch, MatchForm } from "./forms";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Some,
  _Array_flatMap,
  _Map_get,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_union,
  _curry,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { elemExprs, paramDefaults, unblocked } from "../ast/walk";
import * as Gen from "./gen-ctx";
import { someOf } from "./pattern";
import { collapseLambda } from "./lam-params";
import { hasRecur, loopNeedsStep } from "./loops";
import {
  bindRuntime,
  bindTwin,
  calleeTwin,
  callForm,
  CfWalk,
  CfHelper,
  CfPlain,
  CfRecord,
  curries,
  FfEmpty,
  FfMember,
  FfRuntime,
  fieldForm,
  fusedMatch,
  mapHelper,
  matchForm,
  matchLib,
  MfBuiltin,
  MfChain,
  MfFused,
  MfList,
  PfApply,
  PfCall,
  PfFlat,
  pipeForm,
  setHelper,
  tailForm,
  twinName,
} from "./forms";
import { declHelpers } from "./decls";
const isOptionLabel: (lab: LamParam) => boolean = (lab: LamParam) => {
  const $match = lab;
  if (typeof $match === "object" && $match._tag === "LPSpanned") {
    const { param: inner } = $match;
    return isOptionLabel(inner);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "LPLabeled" &&
    typeof $match.defaultValue === "object" &&
    $match.defaultValue._tag === "None"
  ) {
    const { optional } = $match as Extract<LamParam, { _tag: "LPLabeled" }> & {
      defaultValue: Extract<
        Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
        { _tag: "None" }
      >;
    };
    return optional;
  }
  return false;
};
const refsOf = (ctx: GCtx, xs: Expr[], acc: Set<string>): Set<string> =>
  reduce(
    _curry(2, (a: Set<string>, x: Expr) => exprRefs$(ctx, x, a)),
    acc,
    xs,
  );
const withHelper: <A, B>(helper: Option<[A, B]>, acc: Set<B>) => Set<B> = _curry(
  2,
  <A, B>(helper: Option<[A, B]>, acc: Set<B>) => {
    const $match = helper;
    if (typeof $match === "object" && $match._tag === "Some") {
      const {
        value: [, ref],
      } = $match as Extract<Option<[A, B]>, { _tag: "Some" }>;
      return _Set_add(ref, acc);
    }
    if (typeof $match === "object" && $match._tag === "None") {
      return acc;
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * The names that a call to `fn` with `argc` arguments refers to besides its
 * arguments: the raw twin of a prelude helper, or none for the module's own
 * raw twin, which has its own name.
 */
const calleeRefs = (ctx: GCtx, fn: Expr, argc: number, acc: Set<string>): Set<string> => {
  const $match = twinName(ctx, fn, argc);
  switch ($match._tag) {
    case "None": {
      return exprRefs$(ctx, fn, acc);
    }
    case "Some": {
      return _Option_mapOr(acc, (raw: string) => _Set_add(raw, acc), calleeTwin(ctx, fn, argc));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `exprRefs` for the body of a function or a `let`. A match that goes on with a
 * loop is the loop's.
 */
const tailRefs = (ctx: GCtx, e: Expr, acc: Set<string>): Set<string> =>
  hasRecur(e) ? exprRefs$(ctx, e, acc) : stmtRefs(ctx, e, acc);
/**
 * `exprRefs` for a tail that prints as statements. A match there (`tailForm`)
 * calls no dispatch helper, and its arms end the same way.
 */
const stmtRefs = (ctx: GCtx, e: Expr, acc: Set<string>): Set<string> => {
  const $match = unblocked(e);
  if (typeof $match === "object" && $match._tag === "EMatch") {
    const { scrutinee, arms } = $match;
    if (_Option_isSome(tailForm(ctx, scrutinee, arms))) {
      return reduce(
        _curry(2, (r: Set<string>, a: MatchArm) => stmtRefs(ctx, a.body, guardRefs(ctx, a, r))),
        scrutineeRefs(ctx, scrutinee, arms, acc),
        arms,
      );
    }
  }
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { cond, thenE, elseE } = $match;
    return stmtRefs(ctx, elseE, stmtRefs(ctx, thenE, exprRefs$(ctx, cond, acc)));
  }
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    const { value, body } = $match;
    return stmtRefs(ctx, body, exprRefs$(ctx, value, acc));
  }
  {
    const body = $match;
    return exprRefs$(ctx, body, acc);
  }
};
/**
 * The last expression of a block is a tail.
 */
const doRefs = (ctx: GCtx, exprs: Expr[], acc: Set<string>): Set<string> => {
  const $match = exprs;
  if ($match.length === 1) {
    const [last] = $match;
    return tailRefs(ctx, last, acc);
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return doRefs(ctx, rest, exprRefs$(ctx, first, acc));
  }
  if ($match.length === 0) {
    return acc;
  }
  throw new Error("non-exhaustive match");
};
const guardRefs = (ctx: GCtx, a: MatchArm, acc: Set<string>): Set<string> => {
  const $match = a.guard;
  switch ($match._tag) {
    case "Some": {
      const { value: g } = $match;
      return exprRefs$(ctx, g, acc);
    }
    case "None": {
      return acc;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The value that a match reads. An optional field is read without its `Option`.
 */
const scrutineeRefs = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  acc: Set<string>,
): Set<string> => {
  const read: Expr = _Option_mapOr(
    scrutinee,
    (f: FusedMatch) => f.target,
    fusedMatch(ctx, scrutinee, arms),
  );
  return exprRefs$(ctx, read, acc);
};
/**
 * `exprRefs` for the arrow of a lambda, without a `_curry` around it. The body is a
 * tail.
 */
const lambdaRefs = (ctx: GCtx, params: LamParam[], body: Expr, acc: Set<string>): Set<string> => {
  const [, cbody, fills] = collapseLambda(params, body);
  const defaults: Expr[] = _Array_flatMap(
    (g: { labs: LamParam[]; labVar: string }) => paramDefaults(g.labs),
    fills,
  );
  const filled: Set<string> = someOf(
    (g: { labs: LamParam[]; labVar: string }) => someOf(isOptionLabel, g.labs),
    fills,
  )
    ? _Set_add("_opt", acc)
    : acc;
  return tailRefs(ctx, cbody, refsOf(ctx, defaults, filled));
};
const exprRefs$ = (ctx: GCtx, e: Expr, acc: Set<string>): Set<string> => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return acc;
    }
    case "EUnit": {
      return acc;
    }
    case "EBool": {
      return acc;
    }
    case "EStr": {
      return acc;
    }
    case "ERef": {
      const { name } = $match;
      return _Set_add(name, acc);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      const $match$ = callForm(ctx, fn, args, origin);
      switch ($match$._tag) {
        case "CfWalk": {
          const { _1: params, _2: body, _4: rest, _5: xs, _6: built } = $match$;
          return refsOf(ctx, [...rest, xs], lambdaRefs(ctx, params, body, withHelper(built, acc)));
        }
        default: {
          const form = $match$;
          return refsOf(
            ctx,
            args,
            ((_v) =>
              typeof _v === "object" && _v._tag === "CfHelper"
                ? (({ _1: ref }) => _Set_add(ref, acc))(_v)
                : typeof _v === "object" && _v._tag === "CfRecord"
                  ? (({ _3: fields, _4: [, ref] }) =>
                      someOf((f: EqField) => !f.prim, fields) ? _Set_add(ref, acc) : acc)(
                      _v as Extract<CallForm, { _tag: "CfRecord" }>,
                    )
                  : typeof _v === "object" && _v._tag === "CfPlain"
                    ? _Option_isSome(origin)
                      ? exprRefs$(ctx, fn, acc)
                      : calleeRefs(ctx, fn, length(args), acc)
                    : acc)(form),
          );
        }
      }
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      const [cparams, , ,] = collapseLambda(params, body);
      return lambdaRefs(
        ctx,
        params,
        body,
        curries(ctx, length(cparams), sp) ? _Set_add("_curry", acc) : acc,
      );
    }
    case "ELetIn": {
      const { value, body } = $match;
      return tailRefs(ctx, body, exprRefs$(ctx, value, acc));
    }
    case "ELetBind": {
      const { monad, value, body } = $match;
      return tailRefs(
        ctx,
        body,
        exprRefs$(
          ctx,
          value,
          _Set_add(_Option_unwrapOr(bindRuntime(monad), bindTwin(ctx, monad)), acc),
        ),
      );
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      const $match$ = pipeForm(ctx, left, right, fast, sp);
      switch ($match$._tag) {
        case "PfCall": {
          const { _0: call } = $match$;
          return exprRefs$(ctx, call, acc);
        }
        case "PfFlat": {
          const { _0: fn, _1: args } = $match$;
          return refsOf(ctx, args, calleeRefs(ctx, fn, length(args), acc));
        }
        case "PfApply": {
          return refsOf(ctx, [left, right], acc);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "EDo": {
      const { exprs } = $match;
      return doRefs(ctx, exprs, acc);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return refsOf(ctx, [cond, thenE, elseE], acc);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      const form: MatchForm = matchForm(ctx, scrutinee, arms);
      const acc1: Set<string> = ((_v) =>
        typeof _v === "object" && _v._tag === "MfFused"
          ? (({ _0: fused }) => exprRefs$(ctx, fused.target, acc))(_v)
          : typeof _v === "object" && _v._tag === "MfBuiltin"
            ? (({ _0: plan }) => exprRefs$(ctx, scrutinee, _Set_add(plan.helper, acc)))(_v)
            : typeof _v === "object" && _v._tag === "MfChain"
              ? exprRefs$(ctx, scrutinee, _Set_add(matchLib, acc))
              : exprRefs$(ctx, scrutinee, acc))(form);
      const isList: boolean = ((_v) =>
        typeof _v === "object" && _v._tag === "MfList" ? true : false)(form);
      const bindsList: boolean = someOf((a: MatchArm) => {
        const $match$ = a.pattern;
        if (
          typeof $match$ === "object" &&
          $match$._tag === "PList" &&
          typeof $match$.rest === "object" &&
          $match$.rest._tag === "Some" &&
          typeof $match$.rest.value === "object" &&
          $match$.rest.value._tag === "PBind"
        ) {
          return true;
        }
        if (typeof $match$ === "object" && $match$._tag === "PBind") {
          return isList;
        }
        return false;
      }, arms);
      return reduce(
        _curry(2, (r: Set<string>, a: MatchArm) => exprRefs$(ctx, a.body, guardRefs(ctx, a, r))),
        bindsList ? _Set_add("_list", acc1) : acc1,
        arms,
      );
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return refsOf(
        ctx,
        map((f: Field) => f.value, fields),
        _Option_match(
          spread,
          () => acc,
          (s) => exprRefs$(ctx, s, acc),
        ),
      );
    }
    case "EField": {
      const { target, name, optional } = $match;
      const $match$ = fieldForm(ctx, target, name);
      if (typeof $match$ === "object" && $match$._tag === "FfEmpty") {
        const { _0: ns } = $match$;
        return ns === "List" ? _Set_add("_list", acc) : acc;
      }
      if (typeof $match$ === "object" && $match$._tag === "FfRuntime") {
        const {
          _1: [, ref],
        } = $match$ as Extract<FieldForm, { _tag: "FfRuntime" }>;
        return _Set_add(ref, acc);
      }
      if (typeof $match$ === "object" && $match$._tag === "FfMember") {
        return exprRefs$(ctx, target, optional ? _Set_add("_opt", acc) : acc);
      }
      throw new Error("non-exhaustive match");
    }
    case "ELoop": {
      const { params, body } = $match;
      const inits: Expr[] = map((p: LoopParam) => p.init, params);
      return loopNeedsStep(body, params)
        ? exprRefs$(ctx, body, refsOf(ctx, inits, _Set_add("_recur", _Set_add("_done", acc))))
        : stmtRefs(ctx, body, refsOf(ctx, inits, acc));
    }
    case "ERecur": {
      const { args } = $match;
      return refsOf(ctx, args, acc);
    }
    case "ETuple": {
      const { elements } = $match;
      return refsOf(ctx, elements, acc);
    }
    case "EArr": {
      const { elements } = $match;
      return refsOf(ctx, elemExprs(elements), acc);
    }
    case "EList": {
      const { elements } = $match;
      return refsOf(ctx, elemExprs(elements), _Set_add("_list", acc));
    }
    case "ESet": {
      const { elements } = $match;
      return refsOf(ctx, elemExprs(elements), withHelper(setHelper(ctx, elements), acc));
    }
    case "EMap": {
      const { entries } = $match;
      return refsOf(
        ctx,
        _Array_flatMap((en: MapEntry) => [en.key, en.value], entries),
        withHelper(mapHelper(ctx, entries), acc),
      );
    }
    case "EInterp": {
      const { parts } = $match;
      return refsOf(
        ctx,
        _Array_flatMap((p: InterpPart) => {
          const $match$ = p;
          switch ($match$._tag) {
            case "IPLit": {
              return [] as Expr[];
            }
            case "IPExpr": {
              const { expr: ex } = $match$;
              return [ex];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts),
        acc,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `acc` with every name that the emitted form of `e` refers to: source names,
 * prelude helpers, aliased helpers (`aliasedHelpers`) and `matchLib`. Coarse:
 * a locally shadowed use counts too. It is only consulted against prelude
 * names, which are never worth shadowing, so the over-count is harmless.
 */
export const exprRefs: _Curry<[ctx: GCtx, e: Expr, acc: Set<string>], Set<string>> = _curry(
  3,
  exprRefs$,
);
const boundNamesFrom = (
  valueRefs: Set<string>,
  stmts: Stmt[],
  i: number,
  acc: Set<string>,
): Set<string> => {
  let $valueRefs = valueRefs;
  let $stmts = stmts;
  let $i = i;
  let $acc = acc;
  while (true) {
    const valueRefs = $valueRefs,
      stmts = $stmts,
      i = $i,
      acc = $acc;
    if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
      {
        const $loopMatch = stmts[i];
        {
          const s = $loopMatch;
          const $recur0 = valueRefs;
          const $recur1 = stmts;
          const $recur2 = i + 1;
          const $recur3 = ((_v) =>
            typeof _v === "object" && _v._tag === "SLet"
              ? (({ name }) => _Set_add(name, acc))(_v)
              : typeof _v === "object" && _v._tag === "SExtern"
                ? (({ name }) => _Set_add(name, acc))(_v)
                : typeof _v === "object" && _v._tag === "SType"
                  ? (({ ctors, exported }) =>
                      _Set_union(
                        acc,
                        _Set_fromArray(
                          map(
                            (c: Ctor) => c.name,
                            filter((c: Ctor) => exported || _Set_has(c.name, valueRefs), ctors),
                          ),
                        ),
                      ))(_v)
                  : typeof _v === "object" && _v._tag === "SImport"
                    ? (({ names }) =>
                        _Set_union(acc, _Set_fromArray(map((n: Name) => n.name, names))))(_v)
                    : typeof _v === "object" && _v._tag === "SImportNs"
                      ? (({ alias }) => _Set_add(alias.name, acc))(_v)
                      : typeof _v === "object" && _v._tag === "SError"
                        ? acc
                        : typeof _v === "object" && _v._tag === "SExpr"
                          ? acc
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(s);
          $valueRefs = $recur0;
          $stmts = $recur1;
          $i = $recur2;
          $acc = $recur3;
          continue;
        }
      }
    } else {
      return acc;
    }
  }
};
const boundNames$ = (valueRefs: Set<string>, stmts: Stmt[]): Set<string> =>
  boundNamesFrom(valueRefs, stmts, 0, _Set_fromArray([] as string[]));
export const boundNames: _Curry<[valueRefs: Set<string>, stmts: Stmt[]], Set<string>> = _curry(
  2,
  boundNames$,
);
const sourceRefs$ = (ctx: GCtx, stmts: Stmt[]): Set<string> =>
  reduce(
    _curry(2, (acc: Set<string>, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return exprRefs$(ctx, value, acc);
        }
        case "SExpr": {
          const { value } = $match;
          return exprRefs$(ctx, value, acc);
        }
        default: {
          return acc;
        }
      }
    }),
    _Set_fromArray([] as string[]),
    stmts,
  );
/**
 * Names referenced in let/expr values, not patterns. `| TLet =>` does not
 * count, so a local unused ctor factory can be dropped.
 */
export const sourceRefs: _Curry<[ctx: GCtx, stmts: Stmt[]], Set<string>> = _curry(2, sourceRefs$);
const moduleRefs$ = (ctx: GCtx, stmts: Stmt[]): Set<string> =>
  reduce(
    _curry(2, (acc: Set<string>, s: Stmt) => {
      const $match = s;
      if (
        typeof $match === "object" &&
        $match._tag === "SLet" &&
        typeof $match.value === "object" &&
        $match.value._tag === "ELambda"
      ) {
        const {
          name,
          value: { params, body },
        } = $match as Extract<Stmt, { _tag: "SLet" }> & {
          value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
        };
        if (eq(_Map_get(name, ctx.rawNames), Some(name) as Option<string>)) {
          const [, cbody, ,] = collapseLambda(params, body);
          return tailRefs(ctx, cbody, acc);
        }
      }
      if (typeof $match === "object" && $match._tag === "SLet") {
        const { value } = $match;
        return exprRefs$(ctx, value, acc);
      }
      if (typeof $match === "object" && $match._tag === "SExpr") {
        const { value } = $match;
        return exprRefs$(ctx, value, acc);
      }
      return _Set_union(declHelpers(ctx, s), acc);
    }),
    _Set_fromArray([] as string[]),
    stmts,
  );
/**
 * Names the emitted module refers to: the source's, and the ones that
 * declarations add.
 */
export const moduleRefs: _Curry<[ctx: GCtx, stmts: Stmt[]], Set<string>> = _curry(2, moduleRefs$);
