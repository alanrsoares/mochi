import type { PatField, Pattern } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "./types";
import type { AliasInfo, Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { HostPlugin } from "../extensions/plugin";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_get,
  _Array_prepend,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Result_flatMap,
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
  _pOrder,
  _pPut,
  _pSame,
  _tuple,
  eq,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { patSpan } from "../ast/spans";
import * as Env from "./infer-ctx";
import { unifyAt } from "./infer-ctx";
import { typeErr } from "./infer-err";
import { instantiate, tBool, tNumber } from "./schemes";
import {
  freshRowVar,
  freshVar,
  recordAt,
  recordBinder,
  resolve,
  rExtend,
  tCon,
  tLit,
  tRecord,
  tTuple,
  tUnit,
  TyFn,
} from "./types";
import * as Types from "./types";
const mergeBindingMapsFrom: <A, B>(keys: A[], src: Map<A, B>, dest: Map<A, B>) => Map<A, B> =
  _curry(3, <A, B>(keys: A[], src: Map<A, B>, dest: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? dest
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Option_match(
                _Map_get(k, src),
                () => mergeBindingMapsFrom(rest, src, dest),
                (v) => mergeBindingMapsFrom(rest, src, _Map_set(k, v, dest)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
  );
const mergeBindingMaps: <A, B>(dest: Map<A, B>, src: Map<A, B>) => Map<A, B> = _curry(
  2,
  <A, B>(dest: Map<A, B>, src: Map<A, B>) => mergeBindingMapsFrom(_Map_keys(src), src, dest),
);
const inferPatRecordFrom = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  fields: PatField[],
  row: Row,
  bindings: Map<string, Ty>,
  st: St,
): Result<[Row, Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(row, bindings, st)) as Result<[Row, Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            _Result_flatMap(
              ([subT, subBindings, st1]) =>
                inferPatRecordFrom(
                  ctx,
                  rest,
                  rExtend(f.label, subT, row),
                  mergeBindingMaps(bindings, subBindings),
                  recordBinder(f.labelSpan, subT, "property", f.label, None as Option<string>, st1),
                ),
              inferPat$(ctx, f.pat, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const inferPatRecord = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  fields: PatField[],
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  (([rowBase, st1]: [Row, St]) =>
    _Result_flatMap(
      ([row, bindings, st2]) =>
        Ok(_tuple(tRecord(row), bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
      inferPatRecordFrom(ctx, fields, rowBase, new Map<string, Ty>(), st1),
    ))(freshRowVar(st));
const inferPatCtorArgs = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  ctor: string,
  curT: Ty,
  args: Pattern[],
  st: St,
  bindings: Map<string, Ty>,
  sp: SpanAt,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(curT, bindings, st)) as Result<[Ty, Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([argPat, ...rest]) =>
            ((_v) =>
              _v._tag === "TyFn"
                ? (({ from: fromT, to: toT }) =>
                    _Result_flatMap(
                      ([subT, subBindings, st1]) =>
                        _Result_flatMap(
                          (st2) =>
                            inferPatCtorArgs(
                              ctx,
                              ctor,
                              toT,
                              rest,
                              st2,
                              mergeBindingMaps(bindings, subBindings),
                              sp,
                            ),
                          unifyAt(ctx, fromT, subT, st1, patSpan(argPat)),
                        ),
                      inferPat$(ctx, argPat, st),
                    ))(_v)
                : (Err(
                    typeErr(`constructor '${ctor}' applied to too many arguments`, sp),
                  ) as Result<[Ty, Map<string, Ty>, St], IErr>))(resolve(curT, st)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(args);
const inferPatTupleFrom = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  elems: Pattern[],
  st: St,
): Result<[Ty[], Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple([] as Ty[], new Map<string, Ty>(), st)) as Result<
          [Ty[], Map<string, Ty>, St],
          IErr
        >)
      : _v.length >= 1
        ? (([ep, ...rest]) =>
            _Result_flatMap(
              ([t, bindings, st1]) =>
                _Result_flatMap(
                  ([restTs, restBindings, st2]) =>
                    Ok(
                      _tuple(
                        _Array_prepend(t, restTs),
                        mergeBindingMaps(restBindings, bindings),
                        st2,
                      ),
                    ) as Result<[Ty[], Map<string, Ty>, St], IErr>,
                  inferPatTupleFrom(ctx, rest, st1),
                ),
              inferPat$(ctx, ep, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elems);
const inferPatTuple = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  elems: Pattern[],
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([elemTs, bindings, st1]) =>
      Ok(_tuple(tTuple(elemTs), bindings, st1)) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatTupleFrom(ctx, elems, st),
  );
const inferSeqPatElems = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  elem: Ty,
  elems: Pattern[],
  st: St,
): Result<[Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(new Map<string, Ty>(), st)) as Result<[Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([ep, ...rest]) =>
            _Result_flatMap(
              ([subT, subBindings, st1]) =>
                _Result_flatMap(
                  (st2) =>
                    _Result_flatMap(
                      ([restBindings, st3]) =>
                        Ok(_tuple(mergeBindingMaps(restBindings, subBindings), st3)) as Result<
                          [Map<string, Ty>, St],
                          IErr
                        >,
                      inferSeqPatElems(ctx, elem, rest, st2),
                    ),
                  unifyAt(ctx, elem, subT, st1, patSpan(ep)),
                ),
              inferPat$(ctx, ep, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elems);
const inferSeqPat = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  con: string,
  elems: Pattern[],
  restPat: Option<Pattern>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  (([elem, st1]: [Ty, St]) => {
    const seqT: Ty = tCon(con, [elem]);
    return _Result_flatMap(
      ([bindings, st2]) =>
        _Option_match(
          restPat,
          () => Ok(_tuple(seqT, bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
          (r) =>
            _Result_flatMap(
              ([subT, subBindings, st3]) =>
                _Result_flatMap(
                  (st4) =>
                    Ok(_tuple(seqT, mergeBindingMaps(bindings, subBindings), st4)) as Result<
                      [Ty, Map<string, Ty>, St],
                      IErr
                    >,
                  unifyAt(ctx, subT, seqT, st3, patSpan(r)),
                ),
              inferPat$(ctx, r, st2),
            ),
        ),
      inferSeqPatElems(ctx, elem, elems, st1),
    );
  })(freshVar(st));
const inferPat$ = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  p: Pattern,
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
              : recordAt(patSpan(p), t, st1))(p),
        ),
      ) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatRaw(ctx, p, st),
  );
/**
 * The type of `p`, the names it binds and the state. Records every pattern node's
 * span and type, so a pattern-bound param can be annotated by span.
 */
export const inferPat: _Curry<
  [
    ctx: {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: HostPlugin[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    p: Pattern,
    st: St,
  ],
  Result<[Ty, Map<string, Ty>, St], IErr>
> = _curry(3, inferPat$);
const inferPatRaw = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  p: Pattern,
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
        inferPat$(ctx, pat, st),
      );
    }
    case "PWild": {
      return (([t, st1]: [Ty, St]) =>
        Ok(_tuple(t, new Map<string, Ty>(), st1)) as Result<[Ty, Map<string, Ty>, St], IErr>)(
        freshVar(st),
      );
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
      return Ok(_tuple(tLit(value), new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PBind": {
      const { name } = $match;
      return (([t, st1]: [Ty, St]) =>
        Ok(_tuple(t, _Map_set(name, t, new Map<string, Ty>()), st1)) as Result<
          [Ty, Map<string, Ty>, St],
          IErr
        >)(freshVar(st));
    }
    case "PRecord": {
      const { fields } = $match;
      return inferPatRecord(ctx, fields, st);
    }
    case "PCtor": {
      const { ctor, args, ns, span: sp } = $match;
      return _Option_match(
        ns,
        () =>
          _Option_match(
            _Map_get(ctor, ctx.env),
            () =>
              Err(typeErr(`unknown constructor '${ctor}'`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >,
            (sc) =>
              (([curT, st1]: [Ty, St]) =>
                inferPatCtorArgs(ctx, ctor, curT, args, st1, new Map<string, Ty>(), sp))(
                instantiate(sc, st),
              ),
          ),
        (alias) =>
          _Option_match(
            _Map_get(ctor, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns)),
            () =>
              Err(typeErr(`'${alias}' has no member '${ctor}'`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >,
            (sc) =>
              (([curT, st1]: [Ty, St]) =>
                inferPatCtorArgs(ctx, ctor, curT, args, st1, new Map<string, Ty>(), sp))(
                instantiate(sc, st),
              ),
          ),
      );
    }
    case "PTuple": {
      const { elems } = $match;
      return inferPatTuple(ctx, elems, st);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "Array", elems, rest, st);
    }
    case "PList": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "List", elems, rest, st);
    }
    case "POr": {
      const { alts, span: sp } = $match;
      return inferOrPat(ctx, alts, sp, st);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unifyOrPatBinding: <A>(
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  name: A,
  altBindings: Map<A, Ty>,
  bindings: Map<A, Ty>,
  st: St,
  sp: SpanAt,
) => Result<St, IErr> = _curry(
  6,
  <A>(
    ctx: {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: HostPlugin[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    name: A,
    altBindings: Map<A, Ty>,
    bindings: Map<A, Ty>,
    st: St,
    sp: SpanAt,
  ) =>
    _Option_match(
      _Map_get(name, bindings),
      () => Ok(st) as Result<St, IErr>,
      (prevT) =>
        _Option_match(
          _Map_get(name, altBindings),
          () => Ok(st) as Result<St, IErr>,
          (ty) => unifyAt(ctx, prevT, ty, st, sp),
        ),
    ),
);
const unifyOrPatBindings: <A>(
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  names: A[],
  altBindings: Map<A, Ty>,
  bindings: Map<A, Ty>,
  st: St,
  sp: SpanAt,
) => Result<St, IErr> = _curry(
  6,
  <A>(
    ctx: {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: HostPlugin[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    names: A[],
    altBindings: Map<A, Ty>,
    bindings: Map<A, Ty>,
    st: St,
    sp: SpanAt,
  ) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(st) as Result<St, IErr>)
        : _v.length >= 1
          ? (([name, ...rest]) =>
              _Result_flatMap(
                (st1) => unifyOrPatBindings(ctx, rest, altBindings, bindings, st1, sp),
                unifyOrPatBinding(ctx, name, altBindings, bindings, st, sp),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(names),
);
const inferOrPatAlts = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  alts: Pattern[],
  i: number,
  t: Ty,
  bindings: Map<string, Ty>,
  st: St,
): Result<St, IErr> =>
  _Option_match(
    _Array_get(i, alts),
    () => Ok(st) as Result<St, IErr>,
    (alt) =>
      _Result_flatMap(
        ([altT, altBindings, st1]) =>
          _Result_flatMap(
            (st2) =>
              _Result_flatMap(
                (st3) => inferOrPatAlts(ctx, alts, i + 1, t, bindings, st3),
                unifyOrPatBindings(
                  ctx,
                  _Map_keys(altBindings),
                  altBindings,
                  bindings,
                  st2,
                  patSpan(alt),
                ),
              ),
            unifyAt(ctx, t, altT, st1, patSpan(alt)),
          ),
        inferPat$(ctx, alt, st),
      ),
  );
const inferOrPat = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  alts: Pattern[],
  sp: SpanAt,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Err(typeErr("or-pattern needs at least one alternative", sp)) as Result<
          [Ty, Map<string, Ty>, St],
          IErr
        >)
      : _v.length >= 1
        ? (([first, ...rest]) =>
            _Result_flatMap(
              ([t, bindings, st1]) =>
                _Result_flatMap(
                  (st2) => Ok(_tuple(t, bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
                  inferOrPatAlts(ctx, rest, 0, t, bindings, st1),
                ),
              inferPat$(ctx, first, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(alts);
