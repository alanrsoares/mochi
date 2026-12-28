import type { Expr, MatchArm, PatField, Pattern, Stmt } from "../ast/ast";
import type { CtorInfo, Registry } from "../ast/ctors";
import type { SpanAt, St, Ty, TypeAt } from "./types";
import type { Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { Hit, MP } from "../check/usefulness";
import type { HookErr } from "../extensions/plugin";
import type { Ctx } from "./infer-ctx";

export type Switch = { scrutinee: Expr; arms: MatchArm[]; span: SpanAt };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_every,
  _Array_flatMap,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_set,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _curry,
  _tuple,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { moduleRegistry } from "../ast/ctors";
import * as Ctors from "../ast/ctors";
import { exprSpan, spanKey } from "../ast/spans";
import { children, stmtExprs } from "../ast/walk";
import { isCatchAll, isWildcard, unreachableErr } from "../check/match-rules";
import {
  checkRows,
  ExFuel,
  ExOk,
  ExWitness,
  explodePat,
  hides,
  MArr,
  MBool,
  MCtor,
  MRecord,
  MStr,
  MTuple,
  MUnion,
  MWild,
  notMatched,
  StrMembers,
  tooComplex,
  toMP,
} from "../check/usefulness";
import * as Env from "./infer-ctx";
import { noErrs, typeErr } from "./infer-err";
import { lookupField } from "./infer-expr";
import { instantiate } from "./schemes";
import {
  isLoose,
  recordedTypes,
  showType,
  takeArrows,
  TUPLE,
  TyCon,
  TyOneOf,
  TyRecord,
  TySingleton,
  TyVar,
  unify,
  UNIT,
  zonk,
} from "./types";
import * as Types from "./types";
const hasLiteral: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PStr") {
        return true;
      }
      if ($loopMatch._tag === "PBool") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return anyLiteral(elems);
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return anyLiteral(map((f: PatField) => f.pat, fields));
      }
      if ($loopMatch._tag === "PCtor") {
        const { args } = $loopMatch;
        return anyLiteral(args);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems } = $loopMatch;
        return anyLiteral(elems);
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return anyLiteral(alts);
      }
      return false;
    }
  }
};
const anyLiteral: (pats: Pattern[]) => boolean = (pats: Pattern[]) => _Array_some(hasLiteral, pats);

const isTotal: (a: MatchArm) => boolean = (a: MatchArm) =>
  isWildcard(a.pattern) && _Option_isNone(a.guard);
const isShape: (a: MatchArm) => boolean = (a: MatchArm) =>
  isCatchAll(a.pattern) && _Option_isNone(a.guard);
const canHide: (arms: MatchArm[]) => boolean = (arms: MatchArm[]) => _Array_some(isShape, arms);
const namesCtor: (arms: MatchArm[]) => boolean = (arms: MatchArm[]) =>
  _Array_some(
    (p: Pattern) => {
      const $match = p;
      if ($match._tag === "PCtor") {
        return true;
      }
      if ($match._tag === "PAs" && $match.pat._tag === "PCtor") {
        return true;
      }
      return false;
    },
    _Array_flatMap((a: MatchArm) => explodePat(a.pattern), arms),
  );
const typedSwitches: (e: Expr) => Switch[] = (e: Expr) => {
  const inner: Switch[] = _Array_flatMap(typedSwitches, children(e));
  const $match = e;
  if ($match._tag === "EMatch") {
    const { scrutinee, arms, span } = $match;
    if (!_Array_some(isTotal, arms) || canHide(arms) || namesCtor(arms)) {
      return _Array_append({ scrutinee: scrutinee, arms: arms, span: span }, inner);
    }
  }
  return inner;
};
const isStringLit: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TySingleton" && $match.base === "string") {
    return true;
  }
  return false;
};
const slotsOf: (members: Ty[]) => Ty[] = (members: Ty[]) => {
  const strs: Ty[] = filter(isStringLit, members);
  const others: Ty[] = filter((m: Ty) => !isStringLit(m), members);
  return length(strs) === 0 ? others : [...others, TyOneOf(strs)];
};
const slotName: (t: Ty) => string = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      return "_";
    }
    default: {
      return showType(t);
    }
  }
};
const payloadTypes = (
  ctx: Ctx,
  name: string,
  ns: Option<string>,
  arity: number,
  t: Ty,
  st: St,
): Option<Ty[]> => {
  const scheme: Option<Scheme> = _Option_match(
    ns,
    () => _Map_get(name, ctx.env),
    (alias) => _Map_get(name, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns)),
  );
  const $match = scheme;
  switch ($match._tag) {
    case "None": {
      return None as Option<Ty[]>;
    }
    case "Some": {
      const { value: sc } = $match;
      const [ctorT, st1] = instantiate(sc, st);
      const [args, ret] = takeArrows(ctorT, arity);
      const $match$ = unify(ret, t, st1);
      switch ($match$._tag) {
        case "Ok": {
          const { value: st2 } = $match$;
          return Some(map((a: Ty) => zonk(a, st2), args)) as Option<Ty[]>;
        }
        case "Err": {
          return None as Option<Ty[]>;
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
const anyString: Map<number, string[]> = new Map<number, string[]>();
const rowOf = (ctx: Ctx, p: Pattern, t: Ty, st: St): Option<MP> => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return rowOf(ctx, pat, t, st);
    }
    case "PWild": {
      return Some(MWild as MP) as Option<MP>;
    }
    case "PBind": {
      return Some(MWild as MP) as Option<MP>;
    }
    default: {
      const $match$ = t;
      switch ($match$._tag) {
        case "TyVar": {
          return Some(toMP(p, StrMembers(anyString))) as Option<MP>;
        }
        case "TyOneOf": {
          const { members } = $match$;
          const slots: Ty[] = slotsOf(members);
          if (length(slots) === 1) {
            return memberRow(ctx, p, t, st);
          } else {
            const $match$$ = hitsOf(ctx, p, slots, 0, st);
            if ($match$$.length === 0) {
              return None as Option<MP>;
            }
            {
              const hits = $match$$;
              return Some(MUnion(hits, map(slotName, slots))) as Option<MP>;
            }
          }
        }
        default: {
          return memberRow(ctx, p, t, st);
        }
      }
    }
  }
};
const hitsOf = (ctx: Ctx, p: Pattern, slots: Ty[], slot: number, st: St): Hit[] => {
  const $match = slots;
  if ($match.length === 0) {
    return [] as Hit[];
  }
  if ($match.length >= 1) {
    const [t, ...rest] = $match;
    const more: Hit[] = hitsOf(ctx, p, rest, slot + 1, st);
    const $match$ = memberRow(ctx, p, t, st);
    switch ($match$._tag) {
      case "Some": {
        const { value: pat } = $match$;
        return [{ slot: slot, pat: pat }, ...more];
      }
      case "None": {
        return more;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const memberRow = (ctx: Ctx, p: Pattern, t: Ty, st: St): Option<MP> => {
  const $match = _tuple(p, t);
  if ($match[0]._tag === "PUnit" && $match[1]._tag === "TyCon") {
    const [, { name }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PUnit" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    if (name === UNIT) {
      return Some(MWild as MP) as Option<MP>;
    }
  }
  if ($match[0]._tag === "PLit" && $match[1]._tag === "TyCon" && $match[1].name === "number") {
    return Some(toMP(p, StrMembers(anyString))) as Option<MP>;
  }
  if (
    $match[0]._tag === "PLit" &&
    $match[1]._tag === "TySingleton" &&
    $match[1].base === "number"
  ) {
    return Some(toMP(p, StrMembers(anyString))) as Option<MP>;
  }
  if ($match[0]._tag === "PBool" && $match[1]._tag === "TyCon" && $match[1].name === "bool") {
    const [{ value: v }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PBool" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return Some(MBool(v)) as Option<MP>;
  }
  if ($match[0]._tag === "PStr" && $match[1]._tag === "TyCon" && $match[1].name === "string") {
    const [{ value: v }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return Some(MStr(v, [] as string[])) as Option<MP>;
  }
  if (
    $match[0]._tag === "PStr" &&
    $match[1]._tag === "TySingleton" &&
    $match[1].base === "string"
  ) {
    const [{ value: v }, { value: only }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TySingleton" }>,
    ];
    return v === only ? (Some(MStr(v, [only])) as Option<MP>) : (None as Option<MP>);
  }
  if ($match[0]._tag === "PStr" && $match[1]._tag === "TyOneOf") {
    const [{ value: v }, { members }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyOneOf" }>,
    ];
    const strs: string[] = _Array_flatMap((m: Ty) => {
      const $match$ = m;
      if ($match$._tag === "TySingleton" && $match$.base === "string") {
        const { value: s } = $match$;
        return [s];
      }
      return [] as string[];
    }, members);
    return _Array_contains(v, strs) ? (Some(MStr(v, strs)) as Option<MP>) : (None as Option<MP>);
  }
  if ($match[0]._tag === "PTuple" && $match[1]._tag === "TyCon") {
    const [{ elems }, { name, args }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PTuple" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    if (name === TUPLE && length(elems) === length(args)) {
      return _Option_map((pats: MP[]) => MTuple(pats), rowsOf(ctx, elems, args, st));
    }
  }
  if (
    $match[0]._tag === "PArr" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "Array" &&
    $match[1].args.length === 1
  ) {
    const [
      { elems, rest },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PArr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return seqRow(ctx, elems, rest, elem, st);
  }
  if (
    $match[0]._tag === "PList" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "List" &&
    $match[1].args.length === 1
  ) {
    const [
      { elems, rest },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PList" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return seqRow(ctx, elems, rest, elem, st);
  }
  if ($match[0]._tag === "PRecord" && $match[1]._tag === "TyRecord") {
    const [{ fields }, { row }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PRecord" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyRecord" }>,
    ];
    return _Option_map(
      (pats: MP[]) =>
        MRecord(
          map((f: PatField) => f.label, fields),
          pats,
        ),
      reduce(
        _curry(2, (found: Option<MP[]>, f: PatField) => {
          const $match$ = _tuple(found, lookupField(row, f.label));
          if ($match$[0]._tag === "Some" && $match$[1]._tag === "Some") {
            const [
              { value: pats },
              {
                value: [fieldT],
              },
            ] = $match$ as [
              Extract<[Option<MP[]>, Option<[Ty, boolean]>][0], { _tag: "Some" }>,
              Extract<[Option<MP[]>, Option<[Ty, boolean]>][1], { _tag: "Some" }>,
            ];
            return _Option_map(
              (pat: MP) => _Array_append(pat, pats),
              rowOf(ctx, f.pat, fieldT, st),
            );
          }
          return None as Option<MP[]>;
        }),
        Some([] as MP[]) as Option<MP[]>,
        fields,
      ),
    );
  }
  if ($match[0]._tag === "PCtor" && $match[1]._tag === "TyVar") {
    return None as Option<MP>;
  }
  if ($match[0]._tag === "PCtor") {
    const [{ ctor: name, args, ns }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PCtor" }>,
      [Pattern, Ty][1],
    ];
    return _Option_map(
      (pats: MP[]) =>
        MCtor(
          _Option_match(
            ns,
            () => name,
            (alias) => `${alias}.${name}`,
          ),
          pats,
        ),
      _Option_flatMap(
        (types: Ty[]) => rowsOf(ctx, args, types, st),
        payloadTypes(ctx, name, ns, length(args), t, st),
      ),
    );
  }
  return None as Option<MP>;
};
const rowsOf = (ctx: Ctx, pats: Pattern[], types: Ty[], st: St): Option<MP[]> => {
  const $match = _tuple(pats, types);
  if ($match[0].length >= 1 && $match[1].length >= 1) {
    const [[p, ...ps], [t, ...ts]] = $match;
    const $match$ = _tuple(rowOf(ctx, p, t, st), rowsOf(ctx, ps, ts, st));
    if ($match$[0]._tag === "Some" && $match$[1]._tag === "Some") {
      const [{ value: row }, { value: rows }] = $match$ as [
        Extract<[Option<MP>, Option<MP[]>][0], { _tag: "Some" }>,
        Extract<[Option<MP>, Option<MP[]>][1], { _tag: "Some" }>,
      ];
      return Some([row, ...rows]) as Option<MP[]>;
    }
    return None as Option<MP[]>;
  }
  return Some([] as MP[]) as Option<MP[]>;
};
const seqRow = (ctx: Ctx, elems: Pattern[], rest: Option<Pattern>, elem: Ty, st: St): Option<MP> =>
  _Option_map(
    (pats: MP[]) => MArr(pats, _Option_isSome(rest)),
    rowsOf(
      ctx,
      elems,
      map((_: Pattern) => elem, elems),
      st,
    ),
  );
const rowsFor = (ctx: Ctx, p: Pattern, t: Ty, st: St): MP[] =>
  _Array_flatMap(
    (alt: Pattern) => _Option_mapOr([] as MP[], (row: MP) => [row], rowOf(ctx, alt, t, st)),
    explodePat(p),
  );
const gapOf = (ctx: Ctx, s: Switch, t: Ty, reg: Registry, st: St): Option<string> => {
  const proven: Pattern[] = map(
    (a: MatchArm) => a.pattern,
    filter((a: MatchArm) => _Option_isNone(a.guard), s.arms),
  );
  const $match = checkRows(
    _Array_flatMap((p: Pattern) => rowsFor(ctx, p, t, st), proven),
    reg,
  );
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
const hiddenErrs = (ctx: Ctx, arms: MatchArm[], above: MP[], t: Ty, st: St): IErr[] => {
  const $match = arms;
  if ($match.length === 0) {
    return noErrs;
  }
  if ($match.length >= 1) {
    const [a, ...rest] = $match;
    const rows: MP[] = rowsFor(ctx, a.pattern, t, st);
    if (
      length(rows) > 0 &&
      _Array_every((row: MP) => _Array_some((shape: MP) => hides(shape, row), above), rows)
    ) {
      const e: HookErr = unreachableErr(a);
      return [typeErr(e.message, { start: e.start, end: e.end })];
    } else {
      return hiddenErrs(ctx, rest, isShape(a) ? _Array_concat(above, rows) : above, t, st);
    }
  }
  throw new Error("non-exhaustive match");
};
const tagClash = (t: Option<Ty>, reg: Registry): Option<string> => {
  const $match = t;
  if ($match._tag === "Some" && $match.value._tag === "TyOneOf") {
    const {
      value: { members },
    } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyOneOf" }>;
    };
    return clashIn(
      new Map<string, [string, CtorInfo]>(),
      _Array_flatMap(
        (name: string) => {
          const $match$ = _Map_get(name, reg.ctors);
          switch ($match$._tag) {
            case "Some": {
              const { value: info } = $match$;
              return [_tuple(name, info)];
            }
            case "None": {
              return [] as [string, CtorInfo][];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        _Array_flatMap((m: Ty) => {
          const $match$ = m;
          switch ($match$._tag) {
            case "TyCon": {
              const { name: owner } = $match$;
              return _Map_getOr([] as string[], owner, reg.types);
            }
            default: {
              return [] as string[];
            }
          }
        }, members),
      ),
    );
  }
  return None as Option<string>;
};
const clashIn = (
  seen: Map<string, [string, CtorInfo]>,
  ctors: [string, CtorInfo][],
): Option<string> => {
  const $match = ctors;
  if ($match.length === 0) {
    return None as Option<string>;
  }
  if ($match.length >= 1) {
    const [[name, info], ...rest] = $match;
    const $match$ = _Map_get(info.tag, seen);
    if ($match$._tag === "Some") {
      const {
        value: [other, first],
      } = $match$ as Extract<Option<[string, CtorInfo]>, { _tag: "Some" }>;
      if (first.owner !== info.owner) {
        return Some(
          `\`${other}\` of \`${first.owner}\` and \`${name}\` of \`${info.owner}\` have the same tag, so a \`switch\` cannot tell them apart`,
        ) as Option<string>;
      }
    }
    return clashIn(_Map_set(info.tag, _tuple(name, info), seen), rest);
  }
  throw new Error("non-exhaustive match");
};
const typesAt = (spans: Set<number>, st: St): Map<number, Ty> =>
  _Map_fromEntries(
    _Array_flatMap((r: TypeAt) => {
      const key: number = spanKey(r.span);
      return _Set_has(key, spans) ? [_tuple(key, r.ty)] : ([] as [number, Ty][]);
    }, recordedTypes(st)),
  );
const readsUnions: (st: St) => boolean = (st: St) =>
  _Array_some((r: TypeAt) => r.span.end < 0 && isLoose(zonk(r.ty, st)), recordedTypes(st));
const armErrs = (
  ctx: Ctx,
  s: Switch,
  t: Option<Ty>,
  hasUnion: boolean,
  reg: Registry,
  st: St,
): IErr[] => {
  const $match = canHide(s.arms)
    ? hiddenErrs(ctx, s.arms, [] as MP[], _Option_unwrapOr(TyVar(-1), t), st)
    : noErrs;
  if ($match.length === 0) {
    const $match$ = t;
    if ($match$._tag === "Some") {
      const { value: ty } = $match$;
      if (
        !_Array_some(isTotal, s.arms) &&
        (hasUnion || isLoose(ty) || anyLiteral(map((a: MatchArm) => a.pattern, s.arms)))
      ) {
        return _Option_mapOr(
          noErrs,
          (message: string) => [typeErr(message, s.span)],
          gapOf(ctx, s, ty, reg, st),
        );
      }
    }
    return noErrs;
  }
  {
    const errs = $match;
    return errs;
  }
};
const switchErrs$ = (ctx: Ctx, stmts: Stmt[], imported: Registry, st: St): IErr[] => {
  const $match = _Array_flatMap(typedSwitches, stmtExprs(stmts));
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
        const types: Map<number, Ty> = typesAt(
          _Set_fromArray(map((s: Switch) => spanKey(exprSpan(s.scrutinee)), found)),
          st,
        );
        const hasUnion: boolean = readsUnions(st);
        return _Array_flatMap((s: Switch) => {
          const t: Option<Ty> = _Option_map(
            (ty: Ty) => zonk(ty, st),
            _Map_get(spanKey(exprSpan(s.scrutinee)), types),
          );
          const $match$$ = namesCtor(s.arms) ? tagClash(t, reg) : (None as Option<string>);
          switch ($match$$._tag) {
            case "Some": {
              const { value: message } = $match$$;
              return [typeErr(message, s.span)];
            }
            case "None": {
              return armErrs(ctx, s, t, hasUnion, reg, st);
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
 * An error for each `switch` that leaves a string or a member of a union out, or that has
 * an arm after a pattern that matches every value. `st` is the state after the whole
 * module typed.
 */
export const switchErrs: _Curry<[ctx: Ctx, stmts: Stmt[], imported: Registry, st: St], IErr[]> =
  _curry(4, switchErrs$);
