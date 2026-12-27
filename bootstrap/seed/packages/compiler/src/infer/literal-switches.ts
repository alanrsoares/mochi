import type { Expr, MatchArm, PatField, Pattern, Stmt } from "../ast/ast";
import type { Registry } from "../ast/ctors";
import type { SpanAt, St, Ty, TypeAt } from "./types";
import type { Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { Ctx } from "./infer-ctx";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Array_some,
  _Map_get,
  _Map_getOr,
  _Map_set,
  _Option_isNone,
  _Option_map,
  _Option_match,
  _curry,
  _tuple,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PStr") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return anyString(elems);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return anyString(map((f: PatField) => f.pat, fields));
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PCtor") {
        const { args } = $loopMatch;
        return anyString(args);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PArr") {
        const { elems } = $loopMatch;
        return anyString(elems);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return anyString(alts);
      }
      return false;
    }
  }
};
const anyString: (pats: Pattern[]) => boolean = (pats: Pattern[]) => _Array_some(hasString, pats);
const hasCatchAllArm: (arms: MatchArm[]) => boolean = (arms: MatchArm[]) => {
  const $match = lastItem(arms);
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value.pattern === "object" &&
    $match.value.pattern._tag === "PWild" &&
    typeof $match.value.guard === "object" &&
    $match.value.guard._tag === "None"
  ) {
    return true;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value.pattern === "object" &&
    $match.value.pattern._tag === "PBind" &&
    typeof $match.value.guard === "object" &&
    $match.value.guard._tag === "None"
  ) {
    return true;
  }
  return false;
};
const literalSwitches: (e: Expr) => { scrutinee: Expr; arms: MatchArm[]; span: SpanAt }[] = (
  e: Expr,
) => {
  const inner: { scrutinee: Expr; arms: MatchArm[]; span: SpanAt }[] = _Array_flatMap(
    literalSwitches,
    children(e),
  );
  const $match = e;
  if (typeof $match === "object" && $match._tag === "EMatch") {
    const { scrutinee, arms, span } = $match;
    if (!hasCatchAllArm(arms) && anyString(map((a: MatchArm) => a.pattern, arms))) {
      return _Array_append({ scrutinee: scrutinee, arms: arms, span: span }, inner);
    }
  }
  return inner;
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
      const [ctorT, st1] = instantiate(sc, st);
      const [args, ret] = takeArrows(ctorT, arity);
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
  acc: Map<number, string[]>,
): Map<number, string[]> => {
  const $match = _tuple(p, t);
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "PStr" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyOneOf"
  ) {
    const [{ span: sp }, { members }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyOneOf" }>,
    ];
    return _Map_set(spanKey(sp), stringsOf(members), acc);
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "PAs") {
    const [{ pat }] = $match as [Extract<[Pattern, Ty][0], { _tag: "PAs" }>, [Pattern, Ty][1]];
    return unionsIn(ctx, pat, t, st, acc);
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "POr") {
    const [{ alts }] = $match as [Extract<[Pattern, Ty][0], { _tag: "POr" }>, [Pattern, Ty][1]];
    return reduce(
      _curry(2, (found: Map<number, string[]>, alt: Pattern) => unionsIn(ctx, alt, t, st, found)),
      acc,
      alts,
    );
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "PTuple" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyCon"
  ) {
    const [{ elems }, { args }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PTuple" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return unionsInAll(ctx, elems, args, st, acc);
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "PArr" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyCon" &&
    $match[1].args.length === 1
  ) {
    const [
      { elems },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PArr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return reduce(
      _curry(2, (found: Map<number, string[]>, el: Pattern) => unionsIn(ctx, el, elem, st, found)),
      acc,
      elems,
    );
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "PRecord" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyRecord"
  ) {
    const [{ fields }, { row }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PRecord" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyRecord" }>,
    ];
    return reduce(
      _curry(2, (found: Map<number, string[]>, f: PatField) => {
        const $match$ = lookupField(row, f.label);
        if (typeof $match$ === "object" && $match$._tag === "Some") {
          const {
            value: [fieldT],
          } = $match$ as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>;
          return unionsIn(ctx, f.pat, fieldT, st, found);
        }
        if (typeof $match$ === "object" && $match$._tag === "None") {
          return found;
        }
        throw new Error("non-exhaustive match");
      }),
      acc,
      fields,
    );
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "PCtor") {
    const [{ ctor: name, args, ns }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PCtor" }>,
      [Pattern, Ty][1],
    ];
    return unionsInAll(ctx, args, payloadTypes(ctx, name, ns, length(args), t, st), st, acc);
  }
  return acc;
};
const unionsInAll = (
  ctx: Ctx,
  pats: Pattern[],
  types: Ty[],
  st: St,
  acc: Map<number, string[]>,
): Map<number, string[]> => {
  const $match = _tuple(pats, types);
  if ($match[0].length >= 1 && $match[1].length >= 1) {
    const [[p, ...ps], [t, ...ts]] = $match;
    return unionsInAll(ctx, ps, ts, st, unionsIn(ctx, p, t, st, acc));
  }
  return acc;
};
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
  const noUnions: Map<number, string[]> = new Map<number, string[]>();
  const unions: Map<number, string[]> = _Option_match(
    typeAt(exprSpan(scrutinee), st),
    () => noUnions,
    (t) =>
      reduce(
        _curry(2, (found: Map<number, string[]>, a: MatchArm) =>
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
const literalErrs$ = (ctx: Ctx, stmts: Stmt[], imported: Registry, st: St): IErr[] => {
  const $match = _Array_flatMap(literalSwitches, stmtExprs(stmts));
  if ($match.length === 0) {
    return noErrs;
  }
  {
    const found = $match;
    const $match$ = moduleRegistry(stmts, imported);
    switch ($match$._tag) {
      case "Err": {
        return noErrs;
      }
      case "Ok": {
        const { value: reg } = $match$;
        return _Array_flatMap((s: { scrutinee: Expr; arms: MatchArm[]; span: SpanAt }) => {
          const $match$$ = gapOf(ctx, s.scrutinee, s.arms, reg, st);
          switch ($match$$._tag) {
            case "Some": {
              const { value: message } = $match$$;
              return [typeErr(message, s.span)];
            }
            case "None": {
              return [] as IErr[];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, found);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};
/**
 * An error for each `switch` whose string patterns leave a string out. `st` is
 * the state after the whole module typed.
 */
export const literalErrs: _Curry<[ctx: Ctx, stmts: Stmt[], imported: Registry, st: St], IErr[]> =
  _curry(4, literalErrs$);
