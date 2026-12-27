import type { PatField, Pattern } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "./types";
import type { Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { Ctx } from "./infer-ctx";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_range,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Map_set,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Result_unwrapOr,
  _curry,
  _tuple,
  eq,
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
  tRecord,
  tTuple,
  tUnit,
  TyCon,
  TyFn,
  TyOneOf,
  TyRecord,
  TyVar,
  tUnion,
  zonk,
} from "./types";
import * as Types from "./types";
const wantShapes = (want: Option<Ty>, st: St): Ty[] => {
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return [] as Ty[];
    }
    case "Some": {
      const { value: t } = $match;
      const $match$ = resolve(t, st);
      switch ($match$._tag) {
        case "TyOneOf": {
          const { members } = $match$;
          return map((m: Ty) => resolve(m, st), members);
        }
        default: {
          const shape = $match$;
          return [shape];
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const joined: (found: Ty[]) => Option<Ty> = (found: Ty[]) => {
  const $match = found;
  if ($match.length === 0) {
    return None as Option<Ty>;
  }
  if ($match.length === 1) {
    const [only] = $match;
    return Some(only) as Option<Ty>;
  }
  return Some(tUnion(found)) as Option<Ty>;
};
const memberArgs = (name: string, arity: number, want: Option<Ty>, st: St): Ty[][] =>
  _Array_flatMap(
    (t: Ty) => {
      const $match = t;
      if (typeof $match === "object" && $match._tag === "TyCon") {
        const { name: con, args } = $match;
        if (con === name && length(args) === arity) {
          return [args];
        }
      }
      return [] as Ty[][];
    },
    wantShapes(want, st),
  );
const wantArgs = (name: string, arity: number, want: Option<Ty>, st: St): Ty[] => {
  const found: Ty[][] = memberArgs(name, arity, want, st);
  return eq(found, [] as Ty[][])
    ? ([] as Ty[])
    : _Array_flatMap(
        (i: number) =>
          _Option_mapOr(
            [] as Ty[],
            (t: Ty) => [t],
            joined(
              _Array_flatMap(
                (args: Ty[]) => _Option_mapOr([] as Ty[], (t: Ty) => [t], _Array_get(i, args)),
                found,
              ),
            ),
          ),
        _Array_range(0, arity),
      );
};
const onlyArgs = (name: string, arity: number, want: Option<Ty>, st: St): Ty[] => {
  const $match = memberArgs(name, arity, want, st);
  if ($match.length === 1) {
    const [args] = $match;
    return args;
  }
  return [] as Ty[];
};
const rowField = (label: string, row: Row, st: St): Option<Ty> => {
  while (true) {
    {
      const $loopMatch = resolveRow(row, st);
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
        const { label: name, fieldType: fieldT, rest } = $loopMatch;
        if (name === label) {
          return Some(fieldT) as Option<Ty>;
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
      return None as Option<Ty>;
    }
  }
};
const wantField = (label: string, want: Option<Ty>, st: St): Option<Ty> =>
  joined(
    _Array_flatMap(
      (t: Ty) => {
        const $match = t;
        switch ($match._tag) {
          case "TyRecord": {
            const { row } = $match;
            return _Option_mapOr([] as Ty[], (f: Ty) => [f], rowField(label, row, st));
          }
          default: {
            return [] as Ty[];
          }
        }
      },
      wantShapes(want, st),
    ),
  );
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
  want: Option<Ty>,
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
  want: Option<Ty>,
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyFn") {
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
const ctorInPlace = (ctx: Ctx, curT: Ty, want: Option<Ty>, st: St, sp: SpanAt): St => {
  const $match = _tuple(resolve(curT, st), resultOf(curT, st));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "TyFn" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyCon"
  ) {
    const [{ from, to }, { name, args }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
      Extract<[Ty, Ty][1], { _tag: "TyCon" }>,
    ];
    const given: Ty[] = onlyArgs(name, length(args), want, st);
    const isLone: boolean = ((_v) =>
      typeof _v[0] === "object" &&
      _v[0]._tag === "TyVar" &&
      typeof _v[1] === "object" &&
      _v[1]._tag === "TyCon"
        ? true
        : false)(_tuple(resolve(from, st), resolve(to, st)));
    return isLone || length(given) !== length(args)
      ? st
      : _Result_unwrapOr(st, unifyAt(ctx, tCon(name, args), tCon(name, given), st, sp));
  }
  return st;
};
const argOf: <A>(id: number, args: Ty[], given: A[], st: St) => Option<A> = _curry(
  4,
  <A>(id: number, args: Ty[], given: A[], st: St) => {
    const $match = _tuple(args, given);
    if ($match[0].length >= 1 && $match[1].length >= 1) {
      const [[arg, ...rest], [t, ...more]] = $match;
      return eq(resolve(arg, st), TyVar(id)) ? (Some(t) as Option<A>) : argOf(id, rest, more, st);
    }
    return None;
  },
);
const wantOfArg = (curT: Ty, want: Option<Ty>, st: St): Option<Ty> => {
  const $match = _tuple(resolve(curT, st), resultOf(curT, st));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "TyFn" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "TyCon"
  ) {
    const [{ from }, { name, args }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
      Extract<[Ty, Ty][1], { _tag: "TyCon" }>,
    ];
    const $match$ = resolve(from, st);
    switch ($match$._tag) {
      case "TyVar": {
        const { id } = $match$;
        return argOf(id, args, wantArgs(name, length(args), want, st), st);
      }
      default: {
        const place = $match$;
        return Some(place) as Option<Ty>;
      }
    }
  }
  return None as Option<Ty>;
};
const inferPatCtor = (
  ctx: Ctx,
  ctor: string,
  sc: Scheme,
  args: Pattern[],
  want: Option<Ty>,
  st: St,
  sp: SpanAt,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const [curT, st1] = instantiate(sc, st);
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return inferPatCtorArgs(ctx, ctor, curT, args, want, st1, new Map<string, Ty>(), sp);
    }
    case "Some": {
      return inferPatCtorArgs(
        ctx,
        ctor,
        curT,
        args,
        want,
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
  want: Option<Ty>,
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
        const part: Option<Ty> = _Option_match(
          want,
          () => (isLoose(zonk(fromT, st)) ? (Some(fromT) as Option<Ty>) : (None as Option<Ty>)),
          () => wantOfArg(curT, want, st),
        );
        return _Result_flatMap(
          ([subT, subBindings, st1]) =>
            _Result_flatMap(
              (st2: St) =>
                inferPatCtorArgs(
                  ctx,
                  ctor,
                  toT,
                  rest,
                  want,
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
  wants: Ty[],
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
  want: Option<Ty>,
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
  place: Ty,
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
      inferPat$(ctx, ep, Some(place) as Option<Ty>, st),
    );
  }
  throw new Error("non-exhaustive match");
};
const inferSeqPat = (
  ctx: Ctx,
  con: string,
  elems: Pattern[],
  restPat: Option<Pattern>,
  want: Option<Ty>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const [elem, st1] = _Option_mapOr(
    freshVar(st),
    (given: Ty) => _tuple(given, st),
    _Array_head(onlyArgs(con, 1, want, st)),
  );
  const seqT: Ty = tCon(con, [elem]);
  const place: Ty = _Option_unwrapOr(elem, _Array_head(wantArgs(con, 1, want, st)));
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
            inferPat$(ctx, r, Some(seqT) as Option<Ty>, st2),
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
const recordPlace = (p: Pattern, want: Option<Ty>, st: St): St => {
  const $match = want;
  switch ($match._tag) {
    case "None": {
      return st;
    }
    case "Some": {
      const { value: place } = $match;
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
        case "PUnit": {
          const { span: sp } = $match$;
          return recordAt(placeSpan(sp), place, st);
        }
        default: {
          return st;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferPat$ = (
  ctx: Ctx,
  p: Pattern,
  want: Option<Ty>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([t, bindings, st1]) =>
      Ok(
        _tuple(
          t,
          bindings,
          ((_v) =>
            typeof _v === "object" && _v._tag === "PBind"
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
  [ctx: Ctx, p: Pattern, want: Option<Ty>, st: St],
  Result<[Ty, Map<string, Ty>, St], IErr>
> = _curry(4, inferPat$);
const inferPatRaw = (
  ctx: Ctx,
  p: Pattern,
  want: Option<Ty>,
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
  want: Option<Ty>,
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
  want: Option<Ty>,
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
            const $match$$ = want;
            if (typeof $match$$ === "object" && $match$$._tag === "Some") {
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
