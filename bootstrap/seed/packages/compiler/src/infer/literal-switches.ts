import type { Expr, MatchArm, PatField, Pattern, Stmt } from "../ast/ast";
import type { SpanAt, St, Ty, TypeAt } from "./types";
import type { Registry } from "../ast/ctors";
import type { Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { Ctx } from "./infer-ctx";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Map_get,
  _Map_getOr,
  _Map_set,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _PMap,
  _P_MIN,
  _Result_match,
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
  _tuple,
  filter,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { moduleRegistry } from "../ast/ctors";
import { exprSpan, spanKey } from "../ast/spans";
import { children, stmtExprs } from "../ast/walk";
import {
  checkExhaustiveM,
  ExFuel,
  ExOk,
  ExWitness,
  notMatched,
  StrMembers,
  tooComplex,
} from "../check/usefulness";
import * as Env from "./infer-ctx";
import { noErrs, typeErr } from "./infer-err";
import { lookupField } from "./infer-expr";
import { instantiate } from "./schemes";
import {
  recordedTypes,
  takeArrows,
  TyCon,
  TyOneOf,
  TyRecord,
  TySingleton,
  unify,
  zonk,
} from "./types";
import * as Types from "./types";
const lastItem: <A>(xs: A[]) => Option<A> = <A>(xs: A[]) => _Array_get(length(xs) - 1, xs);
const hasString: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PStr") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return anyString(elems);
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return anyString(map((f: PatField) => f.pat, fields));
      }
      if ($loopMatch._tag === "PCtor") {
        const { args } = $loopMatch;
        return anyString(args);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems } = $loopMatch;
        return anyString(elems);
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return anyString(alts);
      }
      return false;
    }
  }
};
const anyString: (pats: Pattern[]) => boolean = (pats: Pattern[]) =>
  _Option_isSome(_Array_find(hasString, pats));
const hasCatchAllArm: (arms: MatchArm[]) => boolean = (arms: MatchArm[]) =>
  ((_v) =>
    _v._tag === "Some" && _v.value.pattern._tag === "PWild" && _v.value.guard._tag === "None"
      ? true
      : _v._tag === "Some" && _v.value.pattern._tag === "PBind" && _v.value.guard._tag === "None"
        ? true
        : false)(lastItem(arms));
const literalSwitches: (e: Expr) => { scrutinee: Expr; arms: MatchArm[]; span: SpanAt }[] = (
  e: Expr,
) => {
  const inner: { scrutinee: Expr; arms: MatchArm[]; span: SpanAt }[] = _Array_flatMap(
    literalSwitches,
    children(e),
  );
  return ((_v) =>
    _v._tag === "EMatch" &&
    (({ scrutinee, arms, span }) =>
      !hasCatchAllArm(arms) && anyString(map((a: MatchArm) => a.pattern, arms)))(_v)
      ? (({ scrutinee, arms, span }) =>
          _Array_append({ scrutinee: scrutinee, arms: arms, span: span }, inner))(_v)
      : inner)(e);
};
const stringsOf: (members: Ty[]) => string[] = (members: Ty[]) => {
  const strs: string[] = _Array_flatMap((m: Ty) => {
    const $match = m;
    switch ($match._tag) {
      case "TySingleton": {
        const { value: s } = $match;
        return [s];
      }
      default: {
        return [] as string[];
      }
    }
  }, members);
  return length(strs) === length(members) ? strs : ([] as string[]);
};
const payloadTypes = (
  ctx: Ctx,
  name: string,
  ns: Option<string>,
  arity: number,
  t: Ty,
  st: St,
): Ty[] => {
  const scheme: Option<Scheme> = _Option_match(
    ns,
    () => _Map_get(name, ctx.env),
    (alias) => _Map_get(name, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns)),
  );
  const $match = scheme;
  switch ($match._tag) {
    case "None": {
      return [] as Ty[];
    }
    case "Some": {
      const { value: sc } = $match;
      return (([ctorT, st1]: [Ty, St]) =>
        (([args, ret]: [Ty[], Ty]) => {
          const $match$ = unify(ret, t, st1);
          switch ($match$._tag) {
            case "Ok": {
              const { value: st2 } = $match$;
              return map((a: Ty) => zonk(a, st2), args);
            }
            case "Err": {
              return [] as Ty[];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        })(takeArrows(ctorT, arity)))(instantiate(sc, st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unionsIn = (
  ctx: Ctx,
  p: Pattern,
  t: Ty,
  st: St,
  acc: Map<string, string[]>,
): Map<string, string[]> =>
  ((_v) =>
    _v[0]._tag === "PStr" && _v[1]._tag === "TyOneOf"
      ? (([{ span: sp }, { members }]) => _Map_set(spanKey(sp), stringsOf(members), acc))(
          _v as [
            Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
            Extract<[Pattern, Ty][1], { _tag: "TyOneOf" }>,
          ],
        )
      : _v[0]._tag === "PAs"
        ? (([{ pat }]) => unionsIn(ctx, pat, t, st, acc))(
            _v as [Extract<[Pattern, Ty][0], { _tag: "PAs" }>, [Pattern, Ty][1]],
          )
        : _v[0]._tag === "POr"
          ? (([{ alts }]) =>
              reduce(
                _curry(2, (found: Map<string, string[]>, alt: Pattern) =>
                  unionsIn(ctx, alt, t, st, found),
                ),
                acc,
                alts,
              ))(_v as [Extract<[Pattern, Ty][0], { _tag: "POr" }>, [Pattern, Ty][1]])
          : _v[0]._tag === "PTuple" && _v[1]._tag === "TyCon"
            ? (([{ elems }, { args }]) => unionsInAll(ctx, elems, args, st, acc))(
                _v as [
                  Extract<[Pattern, Ty][0], { _tag: "PTuple" }>,
                  Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
                ],
              )
            : _v[0]._tag === "PArr" && _v[1]._tag === "TyCon" && _v[1].args.length === 1
              ? (([
                  { elems },
                  {
                    args: [elem],
                  },
                ]) =>
                  reduce(
                    _curry(2, (found: Map<string, string[]>, el: Pattern) =>
                      unionsIn(ctx, el, elem, st, found),
                    ),
                    acc,
                    elems,
                  ))(
                  _v as [
                    Extract<[Pattern, Ty][0], { _tag: "PArr" }>,
                    Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
                  ],
                )
              : _v[0]._tag === "PRecord" && _v[1]._tag === "TyRecord"
                ? (([{ fields }, { row }]) =>
                    reduce(
                      _curry(2, (found: Map<string, string[]>, f: PatField) =>
                        ((_v) =>
                          _v._tag === "Some"
                            ? (({ value: [fieldT] }) => unionsIn(ctx, f.pat, fieldT, st, found))(
                                _v as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>,
                              )
                            : _v._tag === "None"
                              ? found
                              : (() => {
                                  throw new Error("non-exhaustive match");
                                })())(lookupField(row, f.label)),
                      ),
                      acc,
                      fields,
                    ))(
                    _v as [
                      Extract<[Pattern, Ty][0], { _tag: "PRecord" }>,
                      Extract<[Pattern, Ty][1], { _tag: "TyRecord" }>,
                    ],
                  )
                : _v[0]._tag === "PCtor"
                  ? (([{ ctor: name, args, ns }]) =>
                      unionsInAll(
                        ctx,
                        args,
                        payloadTypes(ctx, name, ns, length(args), t, st),
                        st,
                        acc,
                      ))(_v as [Extract<[Pattern, Ty][0], { _tag: "PCtor" }>, [Pattern, Ty][1]])
                  : acc)(_tuple(p, t));
const unionsInAll = (
  ctx: Ctx,
  pats: Pattern[],
  types: Ty[],
  st: St,
  acc: Map<string, string[]>,
): Map<string, string[]> =>
  ((_v) =>
    _v[0].length >= 1 && _v[1].length >= 1
      ? (([[p, ...ps], [t, ...ts]]) => unionsInAll(ctx, ps, ts, st, unionsIn(ctx, p, t, st, acc)))(
          _v,
        )
      : acc)(_tuple(pats, types));
const typeAt = (span: SpanAt, st: St): Option<Ty> =>
  _Option_map(
    (r: TypeAt) => zonk(r.ty, st),
    lastItem(
      filter(
        (r: TypeAt) => r.span.start === span.start && r.span.end === span.end,
        recordedTypes(st),
      ),
    ),
  );
const gapOf = (
  ctx: Ctx,
  scrutinee: Expr,
  arms: MatchArm[],
  reg: Registry,
  st: St,
): Option<string> => {
  const noUnions: Map<string, string[]> = new Map<string, string[]>();
  const unions: Map<string, string[]> = _Option_match(
    typeAt(exprSpan(scrutinee), st),
    () => noUnions,
    (t) =>
      reduce(
        _curry(2, (found: Map<string, string[]>, a: MatchArm) =>
          unionsIn(ctx, a.pattern, t, st, found),
        ),
        noUnions,
        arms,
      ),
  );
  const proven: Pattern[] = map(
    (a: MatchArm) => a.pattern,
    filter((a: MatchArm) => _Option_isNone(a.guard), arms),
  );
  const $match = checkExhaustiveM(proven, StrMembers(unions), reg);
  switch ($match._tag) {
    case "ExOk": {
      return None as Option<string>;
    }
    case "ExFuel": {
      return Some(tooComplex) as Option<string>;
    }
    case "ExWitness": {
      const { witness: w } = $match;
      return Some(notMatched(w)) as Option<string>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const literalErrs$ = (ctx: Ctx, stmts: Stmt[], imported: Registry, st: St): IErr[] =>
  ((_v) =>
    _v.length === 0
      ? noErrs
      : ((found) =>
          _Result_match(
            moduleRegistry(stmts, imported),
            () => noErrs,
            (reg) =>
              _Array_flatMap((s: { scrutinee: Expr; arms: MatchArm[]; span: SpanAt }) => {
                const $match = gapOf(ctx, s.scrutinee, s.arms, reg, st);
                switch ($match._tag) {
                  case "Some": {
                    const { value: message } = $match;
                    return [typeErr(message, s.span)];
                  }
                  case "None": {
                    return [] as IErr[];
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              }, found),
          ))(_v))(_Array_flatMap(literalSwitches, stmtExprs(stmts)));
/**
 * An error for each `switch` whose string patterns leave a string out. `st` is
 * the state after the whole module typed.
 */
export const literalErrs: _Curry<[ctx: Ctx, stmts: Stmt[], imported: Registry, st: St], IErr[]> =
  _curry(4, literalErrs$);
