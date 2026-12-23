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
import type { CallForm, MatchForm } from "./forms";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Map_get,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_union,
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
  add,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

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
  CfFold,
  CfHelper,
  CfPlain,
  CfRecord,
  curries,
  FfEmpty,
  FfMember,
  FfRuntime,
  fieldForm,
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
  tailSwitch,
  twinName,
} from "./forms";
import { declCurries } from "./decls";
const isOptionLabel: (lab: LamParam) => boolean = (lab: LamParam) =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => isOptionLabel(inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "None"
        ? (({ optional }) => optional)(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "None" }
              >;
            },
          )
        : false)(lab);
const refsOf = (ctx: GCtx, xs: Expr[], acc: Set<string>): Set<string> =>
  reduce(
    _curry(2, (a: Set<string>, x: Expr) => exprRefs$(ctx, x, a)),
    acc,
    xs,
  );
const withHelper: <A, B>(helper: Option<[A, B]>, acc: Set<B>) => Set<B> = _curry(
  2,
  <A, B>(helper: Option<[A, B]>, acc: Set<B>) =>
    ((_v) =>
      _v._tag === "Some"
        ? (({ value: [, ref] }) => _Set_add(ref, acc))(
            _v as Extract<Option<[A, B]>, { _tag: "Some" }>,
          )
        : _v._tag === "None"
          ? acc
          : (() => {
              throw new Error("non-exhaustive match");
            })())(helper),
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
 * `exprRefs` for the body of a function or a `let`. A match there is a `switch`
 * (`tailSwitch`), so it calls no dispatch helper, and its arms end the same way.
 * A match that goes on with a loop is the loop's.
 */
const tailRefs = (ctx: GCtx, e: Expr, acc: Set<string>): Set<string> =>
  ((_v) =>
    _v._tag === "EMatch" &&
    (({ scrutinee, arms }) =>
      tailSwitch(scrutinee, arms) && !someOf((a: MatchArm) => hasRecur(a.body), arms))(_v)
      ? (({ scrutinee, arms }) =>
          reduce(
            _curry(2, (r: Set<string>, a: MatchArm) => tailRefs(ctx, a.body, r)),
            exprRefs$(ctx, scrutinee, acc),
            arms,
          ))(_v)
      : ((body) => exprRefs$(ctx, body, acc))(_v))(unblocked(e));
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
      const form: CallForm = callForm(ctx, fn, args, origin);
      return refsOf(
        ctx,
        ((_v) =>
          _v._tag === "CfFold" ? (({ _1: body, _3: init, _4: xs }) => [body, init, xs])(_v) : args)(
          form,
        ),
        ((_v) =>
          _v._tag === "CfFold"
            ? (({ _5: built }) => withHelper(built, acc))(_v)
            : _v._tag === "CfHelper"
              ? (({ _1: ref }) => _Set_add(ref, acc))(_v)
              : _v._tag === "CfRecord"
                ? (({ _3: fields, _4: [, ref] }) =>
                    someOf((f: EqField) => !f.prim, fields) ? _Set_add(ref, acc) : acc)(
                    _v as Extract<CallForm, { _tag: "CfRecord" }>,
                  )
                : _v._tag === "CfPlain"
                  ? _Option_isSome(origin)
                    ? exprRefs$(ctx, fn, acc)
                    : calleeRefs(ctx, fn, length(args), acc)
                  : acc)(form),
      );
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return (([cparams, cbody, fills]: [
        LamParam[],
        Expr,
        { labVar: string; labs: LamParam[] }[],
      ]) => {
        const defaults: Expr[] = _Array_flatMap(
          (g: { labs: LamParam[]; labVar: string }) => paramDefaults(g.labs),
          fills,
        );
        return tailRefs(
          ctx,
          cbody,
          refsOf(
            ctx,
            defaults,
            reduce(
              _curry(2, (names: Set<string>, name: string) => _Set_add(name, names)),
              acc,
              [
                ...(curries(ctx, length(cparams), sp) ? ["_curry"] : ([] as string[])),
                ...(someOf(
                  (g: { labs: LamParam[]; labVar: string }) => someOf(isOptionLabel, g.labs),
                  fills,
                )
                  ? ["_opt"]
                  : ([] as string[])),
              ],
            ),
          ),
        );
      })(collapseLambda(params, body));
    }
    case "ELetIn": {
      const { value, body } = $match;
      return tailRefs(ctx, body, exprRefs$(ctx, value, acc));
    }
    case "ELetBind": {
      const { monad, value, body } = $match;
      return refsOf(
        ctx,
        [value, body],
        _Set_add(_Option_unwrapOr(bindRuntime(monad), bindTwin(ctx, monad)), acc),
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
      return refsOf(ctx, exprs, acc);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return refsOf(ctx, [cond, thenE, elseE], acc);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      const form: MatchForm = matchForm(ctx, scrutinee, arms);
      const acc1: Set<string> = ((_v) =>
        _v._tag === "MfFused"
          ? (({ _0: fused }) => exprRefs$(ctx, fused.target, acc))(_v)
          : _v._tag === "MfBuiltin"
            ? (({ _0: plan }) => exprRefs$(ctx, scrutinee, _Set_add(plan.helper, acc)))(_v)
            : _v._tag === "MfChain"
              ? exprRefs$(ctx, scrutinee, _Set_add(matchLib, acc))
              : exprRefs$(ctx, scrutinee, acc))(form);
      const isList: boolean = ((_v) => (_v._tag === "MfList" ? true : false))(form);
      const bindsList: boolean = someOf(
        (a: MatchArm) =>
          ((_v) =>
            _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
              ? true
              : _v._tag === "PBind"
                ? isList
                : false)(a.pattern),
        arms,
      );
      return reduce(
        _curry(2, (r: Set<string>, a: MatchArm) =>
          exprRefs$(
            ctx,
            a.body,
            _Option_match(
              a.guard,
              () => r,
              (g) => exprRefs$(ctx, g, r),
            ),
          ),
        ),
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
      switch ($match$._tag) {
        case "FfEmpty": {
          const { _0: ns } = $match$;
          return ns === "List" ? _Set_add("_list", acc) : acc;
        }
        case "FfRuntime": {
          const { _0: rt } = $match$;
          return _Set_add(rt, acc);
        }
        case "FfMember": {
          return exprRefs$(ctx, target, optional ? _Set_add("_opt", acc) : acc);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "ELoop": {
      const { params, body } = $match;
      const steps: Set<string> = loopNeedsStep(body, params)
        ? _Set_add("_recur", _Set_add("_done", acc))
        : acc;
      return exprRefs$(
        ctx,
        body,
        refsOf(
          ctx,
          map((p: LoopParam) => p.init, params),
          steps,
        ),
      );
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
            _v._tag === "SLet"
              ? (({ name }) => _Set_add(name, acc))(_v)
              : _v._tag === "SExtern"
                ? (({ name }) => _Set_add(name, acc))(_v)
                : _v._tag === "SType"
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
                  : _v._tag === "SImport"
                    ? (({ names }) =>
                        _Set_union(acc, _Set_fromArray(map((n: Name) => n.name, names))))(_v)
                    : _v._tag === "SImportNs"
                      ? (({ alias }) => _Set_add(alias.name, acc))(_v)
                      : _v._tag === "SError"
                        ? acc
                        : _v._tag === "SExpr"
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
    _curry(2, (acc: Set<string>, s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet" &&
        _v.value._tag === "ELambda" &&
        (({ name, value: { params, body } }) =>
          eq(_Map_get(name, ctx.rawNames), Some(name) as Option<string>))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
          ? (({ name, value: { params, body } }) =>
              (([, cbody, ,]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
                tailRefs(ctx, cbody, acc))(collapseLambda(params, body)))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : _v._tag === "SLet"
            ? (({ value }) => exprRefs$(ctx, value, acc))(_v)
            : _v._tag === "SExpr"
              ? (({ value }) => exprRefs$(ctx, value, acc))(_v)
              : declCurries(ctx, s)
                ? _Set_add("_curry", acc)
                : acc)(s),
    ),
    _Set_fromArray([] as string[]),
    stmts,
  );
/**
 * Names the emitted module refers to: the source's, and the `_curry` that
 * declarations add.
 */
export const moduleRefs: _Curry<[ctx: GCtx, stmts: Stmt[]], Set<string>> = _curry(2, moduleRefs$);
