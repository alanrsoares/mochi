import type { PatField, Pattern } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "./types";
import type { Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { Ctx } from "./infer-ctx";

/**
 * What a pattern reads, when a part of it is a union. A literal in a pattern has a narrower
 * type than its place, and the names beside it must not get that type (ADR 0332). `place`
 * has every value that can stand there, and codegen tests for it (ADR 0333). `reads` has
 * only the members that the pattern around it can match, and gives the types (ADR 0340).
 */
export type Want = { place: Ty; reads: Ty };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_dedupe,
  _Array_drop,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_mapIndexed,
  _Array_prepend,
  _Array_range,
  _Array_some,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Map_set,
  _Option_exists,
  _Option_flatMap,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Result_unwrapOr,
  _Set_has,
  _curry,
  _tuple,
  filter,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { patSpan, placeSpan } from "../ast/spans";
import * as Env from "./infer-ctx";
import { fitsPatternAt, unifyAt } from "./infer-ctx";
import { typeErr } from "./infer-err";
import { instantiate, tBool, tNumber } from "./schemes";
import {
  READ_ONLY,
  freshRowVar,
  freshVar,
  isLoose,
  recordAt,
  recordBinder,
  resolve,
  resolveRow,
  rExtend,
  RowExtend,
  tCon,
  strVar,
  takeArrows,
  tRecord,
  tTuple,
  tUnit,
  TUPLE,
  TyCon,
  TyFn,
  TyOneOf,
  TyRecord,
  TySingleton,
  TyVar,
  tUnion,
  unify,
  UNIT,
  zonk,
} from "./types";
import * as Types from "./types";

const shapesOf = (t: Ty, st: St): Ty[] => {
  const $match = resolve(t, st);
  switch ($match._tag) {
    case "TyOneOf": {
      const { members } = $match;
      return map((m: Ty) => resolve(m, st), members);
    }
    default: {
      const shape = $match;
      return [shape];
    }
  }
};
const joined: (found: Ty[]) => Option<Ty> = (found: Ty[]) => {
  const $match = _Array_dedupe(found);
  if ($match.length === 0) {
    return None as Option<Ty>;
  }
  if ($match.length === 1) {
    const [only] = $match;
    return Some(only) as Option<Ty>;
  }
  {
    const types = $match;
    return Some(tUnion(types)) as Option<Ty>;
  }
};
const joinedParts = (members: Ty[][], arity: number): Ty[] =>
  _Array_flatMap(
    (i: number) =>
      _Option_mapOr(
        [] as Ty[],
        (t: Ty) => [t],
        joined(
          _Array_flatMap(
            (parts: Ty[]) => _Option_mapOr([] as Ty[], (t: Ty) => [t], _Array_get(i, parts)),
            members,
          ),
        ),
      ),
    _Array_range(0, arity),
  );
const memberArgs = (name: string, arity: number, t: Ty, st: St): Ty[][] =>
  _Array_flatMap(
    (shape: Ty) => {
      const $match = shape;
      if ($match._tag === "TyCon") {
        const { name: con, args } = $match;
        if (con === name && length(args) === arity) {
          return [args];
        }
      }
      return [] as Ty[][];
    },
    shapesOf(t, st),
  );
const onlyArgs = (name: string, arity: number, want: Option<Want>, st: St): Ty[] => {
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return [] as Ty[];
    }
    case "Some": {
      const { value: w } = $match;
      const $match$ = memberArgs(name, arity, w.reads, st);
      if ($match$.length === 1) {
        const [args] = $match$;
        return args;
      }
      return [] as Ty[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const wantsOf = (places: Ty[], reads: Ty[]): Want[] =>
  _Array_mapIndexed(
    _curry(2, (place: Ty, i: number) => ({
      place: place,
      reads: _Option_unwrapOr(place, _Array_get(i, reads)),
    })),
    places,
  );
const wantArgs = (name: string, arity: number, want: Option<Want>, st: St): Want[] => {
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return [] as Want[];
    }
    case "Some": {
      const { value: w } = $match;
      return wantsOf(
        joinedParts(memberArgs(name, arity, w.place, st), arity),
        joinedParts(memberArgs(name, arity, w.reads, st), arity),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowField = (label: string, row: Row, st: St): Option<[Ty, boolean]> => {
  while (true) {
    {
      const $loopMatch = resolveRow(row, st);
      if ($loopMatch._tag === "RowExtend") {
        const { label: name, fieldType: fieldT, optional: opt, rest } = $loopMatch;
        if (name === label) {
          return Some(_tuple(fieldT, opt)) as Option<[Ty, boolean]>;
        } else {
          const $recur0 = label;
          const $recur1 = rest;
          const $recur2 = st;
          label = $recur0;
          row = $recur1;
          st = $recur2;
          continue;
        }
      }
      return None as Option<[Ty, boolean]>;
    }
  }
};
const fieldIn = (label: string, t: Ty, st: St): Option<Ty> =>
  joined(
    _Array_flatMap(
      (shape: Ty) => {
        const $match = shape;
        switch ($match._tag) {
          case "TyRecord": {
            const { row } = $match;
            return _Option_mapOr(
              [] as Ty[],
              ([f, ,]: [Ty, boolean]) => [f],
              rowField(label, row, st),
            );
          }
          default: {
            return [] as Ty[];
          }
        }
      },
      shapesOf(t, st),
    ),
  );
const wantField = (label: string, want: Option<Want>, st: St): Option<Want> =>
  _Option_flatMap(
    (w: Want) =>
      _Option_map(
        (place: Ty) => ({
          place: place,
          reads: _Option_unwrapOr(place, fieldIn(label, w.reads, st)),
        }),
        fieldIn(label, w.place, st),
      ),
    want,
  );
const wantScheme = (ctx: Ctx, name: string, ns: Option<string>): Option<Scheme> => {
  const $match = ns;
  switch ($match._tag) {
    case "Some": {
      const { value: alias } = $match;
      return _Map_get(name, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns));
    }
    case "None": {
      return _Map_get(name, ctx.env);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const payloadTypes$ = (
  ctx: Ctx,
  name: string,
  ns: Option<string>,
  arity: number,
  t: Ty,
  st: St,
): Option<Ty[]> =>
  _Option_flatMap((sc: Scheme) => payloadsIn(sc, arity, t, st), wantScheme(ctx, name, ns));
/**
 * The payload types of a constructor whose value has type `t`. `None`: `t` is another type.
 */
export const payloadTypes: _Curry<
  [ctx: Ctx, name: string, ns: Option<string>, arity: number, t: Ty, st: St],
  Option<Ty[]>
> = _curry(6, payloadTypes$);
const payloadsIn: <A>(
  sc: {
    vars: number[];
    rvars: number[];
    ty: Ty;
    eq: number[];
    ord: number[];
    eqRows: number[];
    ordRows: number[];
  } & A,
  arity: number,
  t: Ty,
  st: St,
) => Option<Ty[]> = _curry(
  4,
  <A>(
    sc: {
      vars: number[];
      rvars: number[];
      ty: Ty;
      eq: number[];
      ord: number[];
      eqRows: number[];
      ordRows: number[];
    } & A,
    arity: number,
    t: Ty,
    st: St,
  ) => {
    const [ctorT, st1] = instantiate(sc, st);
    const [args, ret] = takeArrows(ctorT, arity);
    const $match = unify(ret, t, st1);
    switch ($match._tag) {
      case "Ok": {
        const { value: st2 } = $match;
        return Some(map((a: Ty) => zonk(a, st2), args)) as Option<Ty[]>;
      }
      case "Err": {
        return None as Option<Ty[]>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const wantPayloads: <A>(
  sc: {
    vars: number[];
    rvars: number[];
    ty: Ty;
    eq: number[];
    ord: number[];
    eqRows: number[];
    ordRows: number[];
  } & A,
  arity: number,
  want: Option<Want>,
  st: St,
) => Want[] = _curry(
  4,
  <A>(
    sc: {
      vars: number[];
      rvars: number[];
      ty: Ty;
      eq: number[];
      ord: number[];
      eqRows: number[];
      ordRows: number[];
    } & A,
    arity: number,
    want: Option<Want>,
    st: St,
  ) => {
    const partsIn: (a: Ty) => Ty[] = (t: Ty) =>
      joinedParts(
        _Array_flatMap(
          (shape: Ty) => {
            const $match = shape;
            switch ($match._tag) {
              case "TyVar": {
                return [] as Ty[][];
              }
              default: {
                return _Option_mapOr(
                  [] as Ty[][],
                  (parts: Ty[]) => [parts],
                  payloadsIn(sc, arity, shape, st),
                );
              }
            }
          },
          shapesOf(t, st),
        ),
        arity,
      );
    return _Option_mapOr(
      [] as Want[],
      (w: Want) => wantsOf(partsIn(w.place), partsIn(w.reads)),
      want,
    );
  },
);
const mayMatch = (ctx: Ctx, p: Pattern, t: Ty, st: St): boolean => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      return true;
    }
    case "PBind": {
      return true;
    }
    case "PAs": {
      const { pat } = $match;
      return mayMatch(ctx, pat, t, st);
    }
    case "POr": {
      const { alts } = $match;
      return _Array_some((alt: Pattern) => mayMatch(ctx, alt, t, st), alts);
    }
    default: {
      const $match$ = resolve(t, st);
      switch ($match$._tag) {
        case "TyVar": {
          return true;
        }
        case "TyOneOf": {
          const { members } = $match$;
          return _Array_some((m: Ty) => mayMatch(ctx, p, m, st), members);
        }
        default: {
          const shape = $match$;
          return matchesShape(ctx, p, shape, st);
        }
      }
    }
  }
};
const matchesShape = (ctx: Ctx, p: Pattern, shape: Ty, st: St): boolean => {
  const $match = _tuple(p, shape);
  if ($match[0]._tag === "PUnit" && $match[1]._tag === "TyCon") {
    const [, { name }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PUnit" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return name === UNIT;
  }
  if ($match[0]._tag === "PLit" && $match[1]._tag === "TyCon") {
    const [, { name }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PLit" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return name === "number";
  }
  if ($match[0]._tag === "PLit" && $match[1]._tag === "TySingleton") {
    const [, { base }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PLit" }>,
      Extract<[Pattern, Ty][1], { _tag: "TySingleton" }>,
    ];
    return base === "number";
  }
  if ($match[0]._tag === "PBool" && $match[1]._tag === "TyCon") {
    const [, { name }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PBool" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return name === "bool";
  }
  if ($match[0]._tag === "PStr" && $match[1]._tag === "TyCon") {
    const [, { name }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return name === "string";
  }
  if ($match[0]._tag === "PStr" && $match[1]._tag === "TySingleton") {
    const [{ value }, { value: only }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PStr" }>,
      Extract<[Pattern, Ty][1], { _tag: "TySingleton" }>,
    ];
    return value === only;
  }
  if ($match[0]._tag === "PTuple" && $match[1]._tag === "TyCon") {
    const [{ elems }, { name, args }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PTuple" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return name === TUPLE && length(elems) === length(args) && mayMatchAll(ctx, elems, args, st);
  }
  if (
    $match[0]._tag === "PArr" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "Array" &&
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
    return _Array_every((e: Pattern) => mayMatch(ctx, e, elem, st), elems);
  }
  if (
    $match[0]._tag === "PList" &&
    $match[1]._tag === "TyCon" &&
    $match[1].name === "List" &&
    $match[1].args.length === 1
  ) {
    const [
      { elems },
      {
        args: [elem],
      },
    ] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PList" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return _Array_every((e: Pattern) => mayMatch(ctx, e, elem, st), elems);
  }
  if ($match[0]._tag === "PRecord" && $match[1]._tag === "TyRecord") {
    const [{ fields }, { row }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PRecord" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyRecord" }>,
    ];
    return _Array_every(
      (f: PatField) =>
        _Option_exists(
          ([fieldT, ,]: [Ty, boolean]) => mayMatch(ctx, f.pat, fieldT, st),
          rowField(f.label, row, st),
        ),
      fields,
    );
  }
  if ($match[0]._tag === "PCtor" && $match[1]._tag === "TyCon") {
    const [{ ctor: name, args, ns }] = $match as [
      Extract<[Pattern, Ty][0], { _tag: "PCtor" }>,
      Extract<[Pattern, Ty][1], { _tag: "TyCon" }>,
    ];
    return _Option_exists(
      (types: Ty[]) => mayMatchAll(ctx, args, types, st),
      payloadTypes$(ctx, name, ns, length(args), shape, st),
    );
  }
  return false;
};
const mayMatchAll = (ctx: Ctx, pats: Pattern[], types: Ty[], st: St): boolean => {
  const $match = _tuple(pats, types);
  if ($match[0].length >= 1 && $match[1].length >= 1) {
    const [[p, ...ps], [t, ...ts]] = $match;
    return mayMatch(ctx, p, t, st) && mayMatchAll(ctx, ps, ts, st);
  }
  return true;
};
const membersFor = (ctx: Ctx, p: Pattern, want: Option<Want>, st: St): Ty[] => {
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return [] as Ty[];
    }
    case "Some": {
      const { value: w } = $match;
      const $match$ = shapesOf(w.reads, st);
      if ($match$.length === 1) {
        return [] as Ty[];
      }
      {
        const shapes = $match$;
        return filter((shape: Ty) => {
          const $match$$ = shape;
          switch ($match$$._tag) {
            case "TyVar": {
              return false;
            }
            default: {
              return matchesShape(ctx, p, shape, st);
            }
          }
        }, shapes);
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inPlaceAt = (ctx: Ctx, place: Ty, part: Ty, st: St, sp: SpanAt): Result<St, IErr> =>
  isLoose(zonk(place, st))
    ? fitsPatternAt(ctx, part, place, st, sp)
    : unifyAt(ctx, place, part, st, sp);
const mergeBindingMapsFrom: <A, B>(keys: A[], src: Map<A, B>, dest: Map<A, B>) => Map<A, B> =
  _curry(3, <A, B>(keys: A[], src: Map<A, B>, dest: Map<A, B>) => {
    const $match = keys;
    if ($match.length === 0) {
      return dest;
    }
    if ($match.length >= 1) {
      const [k, ...rest] = $match;
      const $match$ = _Map_get(k, src);
      switch ($match$._tag) {
        case "Some": {
          const { value: v } = $match$;
          return mergeBindingMapsFrom(rest, src, _Map_set(k, v, dest));
        }
        case "None": {
          return mergeBindingMapsFrom(rest, src, dest);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  });
const mergeBindingMaps: <A, B>(dest: Map<A, B>, src: Map<A, B>) => Map<A, B> = _curry(
  2,
  <A, B>(dest: Map<A, B>, src: Map<A, B>) => mergeBindingMapsFrom(_Map_keys(src), src, dest),
);
const inferPatRecordFrom = (
  ctx: Ctx,
  fields: PatField[],
  want: Option<Want>,
  row: Row,
  bindings: Map<string, Ty>,
  st: St,
): Result<[Row, Map<string, Ty>, St], IErr> => {
  const $match = fields;
  if ($match.length === 0) {
    return Ok(_tuple(row, bindings, st)) as Result<[Row, Map<string, Ty>, St], IErr>;
  }
  if ($match.length >= 1) {
    const [f, ...rest] = $match;
    return _Result_flatMap(
      ([subT, subBindings, st1]) =>
        inferPatRecordFrom(
          ctx,
          rest,
          want,
          rExtend(f.label, subT, row),
          mergeBindingMaps(bindings, subBindings),
          recordBinder(f.labelSpan, subT, "property", f.label, None as Option<string>, st1),
        ),
      inferPat$(ctx, f.pat, wantField(f.label, want, st), st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferPatRecord = (
  ctx: Ctx,
  fields: PatField[],
  want: Option<Want>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const [rowBase, st1] = freshRowVar(st);
  return _Result_flatMap(
    ([row, bindings, st2]) =>
      Ok(_tuple(tRecord(row), bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatRecordFrom(ctx, fields, want, rowBase, new Map<string, Ty>(), st1),
  );
};
const resultOf = (t: Ty, st: St): Ty => {
  while (true) {
    {
      const $loopMatch = resolve(t, st);
      if ($loopMatch._tag === "TyFn") {
        const { to } = $loopMatch;
        const $recur0 = to;
        const $recur1 = st;
        t = $recur0;
        st = $recur1;
        continue;
      }
      {
        const done = $loopMatch;
        return done;
      }
    }
  }
};
const ctorInPlace = (ctx: Ctx, curT: Ty, want: Option<Want>, st: St, sp: SpanAt): St => {
  const $match = _tuple(resolve(curT, st), resultOf(curT, st));
  if ($match[0]._tag === "TyFn" && $match[1]._tag === "TyCon") {
    const [{ from, to }, { name, args }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
      Extract<[Ty, Ty][1], { _tag: "TyCon" }>,
    ];
    const given: Ty[] = onlyArgs(name, length(args), want, st);
    const isLone: boolean = ((_v) =>
      _v[0]._tag === "TyVar" && _v[1]._tag === "TyCon" ? _Set_has(name, READ_ONLY) : false)(
      _tuple(resolve(from, st), resolve(to, st)),
    );
    return isLone || length(given) !== length(args)
      ? st
      : _Result_unwrapOr(st, unifyAt(ctx, tCon(name, args), tCon(name, given), st, sp));
  }
  return st;
};
const inferPatCtor = (
  ctx: Ctx,
  ctor: string,
  sc: Scheme,
  args: Pattern[],
  want: Option<Want>,
  st: St,
  sp: SpanAt,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const [curT, st1] = instantiate(sc, st);
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return inferPatCtorArgs(ctx, ctor, curT, args, [] as Want[], st1, new Map<string, Ty>(), sp);
    }
    case "Some": {
      return inferPatCtorArgs(
        ctx,
        ctor,
        curT,
        args,
        wantPayloads(sc, length(args), want, st),
        ctorInPlace(ctx, curT, want, st1, sp),
        new Map<string, Ty>(),
        sp,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferPatCtorArgs = (
  ctx: Ctx,
  ctor: string,
  curT: Ty,
  args: Pattern[],
  wants: Want[],
  st: St,
  bindings: Map<string, Ty>,
  sp: SpanAt,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const $match = args;
  if ($match.length === 0) {
    return Ok(_tuple(curT, bindings, st)) as Result<[Ty, Map<string, Ty>, St], IErr>;
  }
  if ($match.length >= 1) {
    const [argPat, ...rest] = $match;
    const $match$ = resolve(curT, st);
    switch ($match$._tag) {
      case "TyFn": {
        const { from: fromT, to: toT } = $match$;
        const part: Option<Want> = ((_v) =>
          _v.length >= 1
            ? (([own]) => Some(own) as Option<Want>)(_v)
            : _v.length === 0
              ? isLoose(zonk(fromT, st))
                ? (Some({ place: fromT, reads: fromT }) as Option<Want>)
                : (None as Option<Want>)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(wants);
        return _Result_flatMap(
          ([subT, subBindings, st1]) =>
            _Result_flatMap(
              (st2: St) =>
                inferPatCtorArgs(
                  ctx,
                  ctor,
                  toT,
                  rest,
                  _Array_drop(1, wants),
                  st2,
                  mergeBindingMaps(bindings, subBindings),
                  sp,
                ),
              inPlaceAt(ctx, fromT, subT, st1, patSpan(argPat)),
            ),
          inferPat$(ctx, argPat, part, st),
        );
      }
      default: {
        return Err(typeErr(`constructor '${ctor}' applied to too many arguments`, sp)) as Result<
          [Ty, Map<string, Ty>, St],
          IErr
        >;
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const inferPatTupleFrom = (
  ctx: Ctx,
  elems: Pattern[],
  wants: Want[],
  st: St,
): Result<[Ty[], Map<string, Ty>, St], IErr> => {
  const $match = elems;
  if ($match.length === 0) {
    return Ok(_tuple([] as Ty[], new Map<string, Ty>(), st)) as Result<
      [Ty[], Map<string, Ty>, St],
      IErr
    >;
  }
  if ($match.length >= 1) {
    const [ep, ...rest] = $match;
    return _Result_flatMap(
      ([t, bindings, st1]) =>
        _Result_flatMap(
          ([restTs, restBindings, st2]) =>
            Ok(
              _tuple(_Array_prepend(t, restTs), mergeBindingMaps(restBindings, bindings), st2),
            ) as Result<[Ty[], Map<string, Ty>, St], IErr>,
          inferPatTupleFrom(ctx, rest, _Array_drop(1, wants), st1),
        ),
      inferPat$(ctx, ep, _Array_head(wants), st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferPatTuple = (
  ctx: Ctx,
  elems: Pattern[],
  want: Option<Want>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([elemTs, bindings, st1]) =>
      Ok(_tuple(tTuple(elemTs), bindings, st1)) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatTupleFrom(ctx, elems, wantArgs("tuple", length(elems), want, st), st),
  );
const inferSeqPatElems = (
  ctx: Ctx,
  elem: Ty,
  place: Want,
  elems: Pattern[],
  st: St,
): Result<[Map<string, Ty>, St], IErr> => {
  const $match = elems;
  if ($match.length === 0) {
    return Ok(_tuple(new Map<string, Ty>(), st)) as Result<[Map<string, Ty>, St], IErr>;
  }
  if ($match.length >= 1) {
    const [ep, ...rest] = $match;
    return _Result_flatMap(
      ([subT, subBindings, st1]) =>
        _Result_flatMap(
          (st2: St) =>
            _Result_flatMap(
              ([restBindings, st3]) =>
                Ok(_tuple(mergeBindingMaps(restBindings, subBindings), st3)) as Result<
                  [Map<string, Ty>, St],
                  IErr
                >,
              inferSeqPatElems(ctx, elem, place, rest, st2),
            ),
          inPlaceAt(ctx, elem, subT, st1, patSpan(ep)),
        ),
      inferPat$(ctx, ep, Some(place) as Option<Want>, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferSeqPat = (
  ctx: Ctx,
  con: string,
  elems: Pattern[],
  restPat: Option<Pattern>,
  want: Option<Want>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const [elem, st1] = _Option_mapOr(
    freshVar(st),
    (given: Ty) => _tuple(given, st),
    _Array_head(onlyArgs(con, 1, want, st)),
  );
  const seqT: Ty = tCon(con, [elem]);
  const place: Want = _Option_unwrapOr(
    { place: elem, reads: elem },
    _Array_head(wantArgs(con, 1, want, st)),
  );
  return _Result_flatMap(
    ([bindings, st2]) => {
      const $match = restPat;
      switch ($match._tag) {
        case "None": {
          return Ok(_tuple(seqT, bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>;
        }
        case "Some": {
          const { value: r } = $match;
          return _Result_flatMap(
            ([subT, subBindings, st3]) =>
              _Result_flatMap(
                (st4: St) =>
                  Ok(_tuple(seqT, mergeBindingMaps(bindings, subBindings), st4)) as Result<
                    [Ty, Map<string, Ty>, St],
                    IErr
                  >,
                unifyAt(ctx, subT, seqT, st3, patSpan(r)),
              ),
            inferPat$(ctx, r, Some({ place: seqT, reads: seqT }) as Option<Want>, st2),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    },
    inferSeqPatElems(ctx, elem, place, elems, st1),
  );
};
const recordPlace = (p: Pattern, want: Option<Want>, st: St): St => {
  const $match = want;
  if ($match._tag === "None") {
    return st;
  }
  if ($match._tag === "Some") {
    const {
      value: { place },
    } = $match as Extract<Option<Want>, { _tag: "Some" }>;
    const $match$ = p;
    switch ($match$._tag) {
      case "PCtor": {
        const { span: sp } = $match$;
        return recordAt(placeSpan(sp), place, st);
      }
      case "PRecord": {
        const { span: sp } = $match$;
        return recordAt(placeSpan(sp), place, st);
      }
      case "PTuple": {
        const { span: sp } = $match$;
        return recordAt(placeSpan(sp), place, st);
      }
      case "PArr": {
        const { span: sp } = $match$;
        return recordAt(placeSpan(sp), place, st);
      }
      case "PList": {
        const { span: sp } = $match$;
        return recordAt(placeSpan(sp), place, st);
      }
      case "PUnit": {
        const { span: sp } = $match$;
        return recordAt(placeSpan(sp), place, st);
      }
      default: {
        return st;
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const inferPat$ = (
  ctx: Ctx,
  p: Pattern,
  want: Option<Want>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([t, bindings, st1]) =>
      Ok(
        _tuple(
          t,
          bindings,
          ((_v) =>
            _v._tag === "PBind"
              ? (({ name, span: sp }) =>
                  recordBinder(sp, t, "parameter", name, None as Option<string>, st1))(_v)
              : recordAt(patSpan(p), t, recordPlace(p, want, st1)))(p),
        ),
      ) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatRaw(ctx, p, want, st),
  );
/**
 * The type of `p`, the names it binds and the state. Records every pattern node's
 * span and type, so a pattern-bound param can be annotated by span.
 */
export const inferPat: _Curry<
  [ctx: Ctx, p: Pattern, want: Option<Want>, st: St],
  Result<[Ty, Map<string, Ty>, St], IErr>
> = _curry(4, inferPat$);
const inferPatRaw = (
  ctx: Ctx,
  p: Pattern,
  want: Option<Want>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const $match = _tuple(membersFor(ctx, p, want, st), want);
  if ($match[0].length === 1 && $match[1]._tag === "Some") {
    const [[only], { value: w }] = $match as [
      [Ty[], Option<Want>][0],
      Extract<[Ty[], Option<Want>][1], { _tag: "Some" }>,
    ];
    return inferShape(ctx, p, Some({ ...w, reads: only }) as Option<Want>, st);
  }
  if ($match[0].length >= 2 && $match[1]._tag === "Some") {
    const {
      0: members,
      1: { value: w },
    } = $match as [[Ty[], Option<Want>][0], Extract<[Ty[], Option<Want>][1], { _tag: "Some" }>];
    return inferShared(ctx, p, members, { ...w, reads: tUnion(members) }, st);
  }
  return inferShape(ctx, p, want, st);
};
const inferSharedParts = (
  ctx: Ctx,
  pats: Pattern[],
  wants: Want[],
  st: St,
): Result<[Ty[], Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([types, bindings, st1]) =>
      _Result_map(
        (st2: St) => _tuple(types, bindings, st2),
        sharedInPlace(ctx, pats, types, wants, st1),
      ),
    inferPatTupleFrom(ctx, pats, wants, st),
  );
const sharedInPlace = (
  ctx: Ctx,
  pats: Pattern[],
  types: Ty[],
  wants: Want[],
  st: St,
): Result<St, IErr> => {
  const $match = _tuple(pats, types, wants);
  if ($match[0].length >= 1 && $match[1].length >= 1 && $match[2].length >= 1) {
    const [[p, ...ps], [t, ...ts], [w, ...ws]] = $match;
    return _Result_flatMap(
      (st1: St) => sharedInPlace(ctx, ps, ts, ws, st1),
      inPlaceAt(ctx, w.reads, t, st, patSpan(p)),
    );
  }
  return Ok(st) as Result<St, IErr>;
};
const recordLabels: <A>(
  ctx: Ctx,
  fields: ({ labelSpan: SpanAt; label: string } & A)[],
  types: Ty[],
  st: St,
) => St = _curry(
  4,
  <A>(ctx: Ctx, fields: ({ labelSpan: SpanAt; label: string } & A)[], types: Ty[], st: St) => {
    const $match = _tuple(fields, types);
    if ($match[0].length >= 1 && $match[1].length >= 1) {
      const [[f, ...rest], [t, ...more]] = $match;
      return recordLabels(
        ctx,
        rest,
        more,
        recordBinder(f.labelSpan, t, "property", f.label, None as Option<string>, st),
      );
    }
    return st;
  },
);
const optionalIn = (label: string, members: Ty[], st: St): boolean =>
  _Array_some((m: Ty) => {
    const $match = m;
    switch ($match._tag) {
      case "TyRecord": {
        const { row } = $match;
        return _Option_exists(([, opt]: [Ty, boolean]) => opt, rowField(label, row, st));
      }
      default: {
        return false;
      }
    }
  }, members);
const inferShared = (
  ctx: Ctx,
  p: Pattern,
  members: Ty[],
  w: Want,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const whole: Ty = w.reads;
  const want: Option<Want> = Some(w) as Option<Want>;
  const $match = p;
  switch ($match._tag) {
    case "PTuple": {
      const { elems } = $match;
      return _Result_map(
        ([, bindings, st1]: [Ty[], Map<string, Ty>, St]) => _tuple(whole, bindings, st1),
        inferSharedParts(ctx, elems, wantArgs(TUPLE, length(elems), want, st), st),
      );
    }
    case "PCtor": {
      const { ctor: name, args, ns, span: sp } = $match;
      const $match$ = wantScheme(ctx, name, ns);
      switch ($match$._tag) {
        case "None": {
          return inferShape(ctx, p, want, st);
        }
        case "Some": {
          const { value: sc } = $match$;
          const wants: Want[] = wantPayloads(sc, length(args), want, st);
          return length(wants) < length(args)
            ? (Err(typeErr(`constructor '${name}' applied to too many arguments`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >)
            : _Result_map(
                ([, bindings, st1]: [Ty[], Map<string, Ty>, St]) => _tuple(whole, bindings, st1),
                inferSharedParts(ctx, args, wants, st),
              );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "PArr": {
      const { elems, rest } = $match;
      return inferSharedSeq(ctx, "Array", elems, rest, w, st);
    }
    case "PList": {
      const { elems, rest } = $match;
      return inferSharedSeq(ctx, "List", elems, rest, w, st);
    }
    case "PRecord": {
      const { fields } = $match;
      const $match$ = _Array_find((f: PatField) => optionalIn(f.label, members, st), fields);
      switch ($match$._tag) {
        case "Some": {
          const { value: f } = $match$;
          return Err(
            typeErr(
              `record field '${f.label}' is optional but required on the other side`,
              f.labelSpan,
            ),
          ) as Result<[Ty, Map<string, Ty>, St], IErr>;
        }
        case "None": {
          return _Result_flatMap(
            ([types, bindings, st1]) =>
              Ok(_tuple(whole, bindings, recordLabels(ctx, fields, types, st1))) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >,
            inferSharedParts(
              ctx,
              map((f: PatField) => f.pat, fields),
              _Array_flatMap(
                (f: PatField) =>
                  _Option_mapOr([] as Want[], (part: Want) => [part], wantField(f.label, want, st)),
                fields,
              ),
              st,
            ),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return inferShape(ctx, p, want, st);
    }
  }
};
const inferSharedSeq = (
  ctx: Ctx,
  con: string,
  elems: Pattern[],
  restPat: Option<Pattern>,
  w: Want,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const parts: Want[] = wantArgs(con, 1, Some(w) as Option<Want>, st);
  const wants: Want[] = _Array_flatMap((_: Pattern) => parts, elems);
  return _Result_flatMap(
    ([, bindings, st1]) => {
      const $match = _tuple(restPat, parts);
      if ($match[0]._tag === "Some" && $match[1].length === 1) {
        const [{ value: r }, [part]] = $match as [
          Extract<[Option<Pattern>, Want[]][0], { _tag: "Some" }>,
          [Option<Pattern>, Want[]][1],
        ];
        const rest: Ty = tCon(con, [part.reads]);
        return _Result_flatMap(
          ([subT, subBindings, st2]) =>
            _Result_flatMap(
              (st3: St) =>
                Ok(_tuple(w.reads, mergeBindingMaps(bindings, subBindings), st3)) as Result<
                  [Ty, Map<string, Ty>, St],
                  IErr
                >,
              inPlaceAt(ctx, rest, subT, st2, patSpan(r)),
            ),
          inferPat$(ctx, r, Some({ place: rest, reads: rest }) as Option<Want>, st1),
        );
      }
      return Ok(_tuple(w.reads, bindings, st1)) as Result<[Ty, Map<string, Ty>, St], IErr>;
    },
    inferSharedParts(ctx, elems, wants, st),
  );
};
const inferShape = (
  ctx: Ctx,
  p: Pattern,
  want: Option<Want>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name, nameSpan } = $match;
      return _Result_flatMap(
        ([t, bindings, st1]) =>
          Ok(
            _tuple(
              t,
              _Map_set(name, t, bindings),
              recordBinder(nameSpan, t, "parameter", name, None as Option<string>, st1),
            ),
          ) as Result<[Ty, Map<string, Ty>, St], IErr>,
        inferPat$(ctx, pat, want, st),
      );
    }
    case "PWild": {
      const [t, st1] = freshVar(st);
      return Ok(_tuple(t, new Map<string, Ty>(), st1)) as Result<[Ty, Map<string, Ty>, St], IErr>;
    }
    case "PUnit": {
      return Ok(_tuple(tUnit, new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PLit": {
      return Ok(_tuple(tNumber, new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PBool": {
      return Ok(_tuple(tBool, new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PStr": {
      const { value } = $match;
      const [t, st1] = strVar(value, st);
      return Ok(_tuple(t, new Map<string, Ty>(), st1)) as Result<[Ty, Map<string, Ty>, St], IErr>;
    }
    case "PBind": {
      const { name } = $match;
      const [t, st1] = freshVar(st);
      return Ok(_tuple(t, _Map_set(name, t, new Map<string, Ty>()), st1)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PRecord": {
      const { fields } = $match;
      return inferPatRecord(ctx, fields, want, st);
    }
    case "PCtor": {
      const { ctor, args, ns, span: sp } = $match;
      const $match$ = ns;
      switch ($match$._tag) {
        case "Some": {
          const { value: alias } = $match$;
          const $match$$ = _Map_get(ctor, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns));
          switch ($match$$._tag) {
            case "None": {
              return Err(typeErr(`'${alias}' has no member '${ctor}'`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >;
            }
            case "Some": {
              const { value: sc } = $match$$;
              return inferPatCtor(ctx, ctor, sc, args, want, st, sp);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        case "None": {
          const $match$$ = _Map_get(ctor, ctx.env);
          switch ($match$$._tag) {
            case "None": {
              return Err(typeErr(`unknown constructor '${ctor}'`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >;
            }
            case "Some": {
              const { value: sc } = $match$$;
              return inferPatCtor(ctx, ctor, sc, args, want, st, sp);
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
    }
    case "PTuple": {
      const { elems } = $match;
      return inferPatTuple(ctx, elems, want, st);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "Array", elems, rest, want, st);
    }
    case "PList": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "List", elems, rest, want, st);
    }
    case "POr": {
      const { alts, span: sp } = $match;
      return inferOrPat(ctx, alts, want, sp, st);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unifyOrPatBinding: <A>(
  ctx: Ctx,
  name: A,
  altBindings: Map<A, Ty>,
  bindings: Map<A, Ty>,
  st: St,
  sp: SpanAt,
) => Result<St, IErr> = _curry(
  6,
  <A>(ctx: Ctx, name: A, altBindings: Map<A, Ty>, bindings: Map<A, Ty>, st: St, sp: SpanAt) => {
    const $match = _Map_get(name, bindings);
    switch ($match._tag) {
      case "None": {
        return Ok(st) as Result<St, IErr>;
      }
      case "Some": {
        const { value: prevT } = $match;
        const $match$ = _Map_get(name, altBindings);
        switch ($match$._tag) {
          case "None": {
            return Ok(st) as Result<St, IErr>;
          }
          case "Some": {
            const { value: ty } = $match$;
            return unifyAt(ctx, prevT, ty, st, sp);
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
  },
);
const unifyOrPatBindings: <A>(
  ctx: Ctx,
  names: A[],
  altBindings: Map<A, Ty>,
  bindings: Map<A, Ty>,
  st: St,
  sp: SpanAt,
) => Result<St, IErr> = _curry(
  6,
  <A>(ctx: Ctx, names: A[], altBindings: Map<A, Ty>, bindings: Map<A, Ty>, st: St, sp: SpanAt) => {
    const $match = names;
    if ($match.length === 0) {
      return Ok(st) as Result<St, IErr>;
    }
    if ($match.length >= 1) {
      const [name, ...rest] = $match;
      return _Result_flatMap(
        (st1: St) => unifyOrPatBindings(ctx, rest, altBindings, bindings, st1, sp),
        unifyOrPatBinding(ctx, name, altBindings, bindings, st, sp),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const inferOrPatAlts = (
  ctx: Ctx,
  alts: Pattern[],
  want: Option<Want>,
  i: number,
  t: Ty,
  bindings: Map<string, Ty>,
  st: St,
): Result<St, IErr> => {
  const $match = _Array_get(i, alts);
  switch ($match._tag) {
    case "None": {
      return Ok(st) as Result<St, IErr>;
    }
    case "Some": {
      const { value: alt } = $match;
      return _Result_flatMap(
        ([altT, altBindings, st1]) =>
          _Result_flatMap(
            (st2: St) =>
              _Result_flatMap(
                (st3: St) => inferOrPatAlts(ctx, alts, want, i + 1, t, bindings, st3),
                unifyOrPatBindings(
                  ctx,
                  _Map_keys(altBindings),
                  altBindings,
                  bindings,
                  st2,
                  patSpan(alt),
                ),
              ),
            inPlaceAt(ctx, t, altT, st1, patSpan(alt)),
          ),
        inferPat$(ctx, alt, want, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferOrPat = (
  ctx: Ctx,
  alts: Pattern[],
  want: Option<Want>,
  sp: SpanAt,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const $match = alts;
  if ($match.length === 0) {
    return Err(typeErr("or-pattern needs at least one alternative", sp)) as Result<
      [Ty, Map<string, Ty>, St],
      IErr
    >;
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    return _Result_flatMap(
      ([t, bindings, st1]) => {
        const $match$ = inferOrPatAlts(ctx, rest, want, 0, t, bindings, st1);
        switch ($match$._tag) {
          case "Ok": {
            const { value: st2 } = $match$;
            return Ok(_tuple(t, bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>;
          }
          case "Err": {
            const { error: e } = $match$;
            const $match$$ = _Option_map((w: Want) => w.reads, want);
            if ($match$$._tag === "Some") {
              const { value: place } = $match$$;
              if (isLoose(zonk(place, st1))) {
                return _Result_mapErr(
                  (_: IErr) => e,
                  _Result_map(
                    (st2: St) => _tuple(place, bindings, st2),
                    _Result_flatMap(
                      (st2: St) => inferOrPatAlts(ctx, rest, want, 0, place, bindings, st2),
                      fitsPatternAt(ctx, t, place, st1, patSpan(first)),
                    ),
                  ),
                );
              }
            }
            return Err(e) as Result<[Ty, Map<string, Ty>, St], IErr>;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
      inferPat$(ctx, first, want, st),
    );
  }
  throw new Error("non-exhaustive match");
};
