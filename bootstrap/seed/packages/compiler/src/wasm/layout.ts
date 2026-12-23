import type { Ctor, Stmt } from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmFnTy, WasmRec, WasmRep } from "./code";
import type { Subst } from "./mono";

export type WasmSig = { params: WasmRep[]; result: WasmRep };
/**
 * A constructor's struct subtype: its tag (its index in the variant), its
 * type index, its variant's base type index and constructor count, its
 * payload's value types, and the JS backend's tag key, tag and field keys.
 */
export type WasmCtor = {
  tag: number;
  idx: number;
  base: number;
  siblings: number;
  fields: WasmRep[];
  tagKey: string;
  tagLit: string;
  keys: string[];
};
/**
 * An arrow type `A -> B` (ADR 0168): `code` is `(func (param (ref $Clo) A)
 * (result B))` and `clo` the open struct whose only field is a `(ref $Code)`.
 * A function value of the arrow is a `(ref $Clo)`.
 */
export type WasmArrow = { clo: number; code: number; param: WasmRep; result: WasmRep };
export type WasmFnShape = { key: string; from: Ty; to: Ty; fromKey: string; toKey: string };
export type WasmOwn = {
  stamp: number;
  key: Option<string>;
  recs: [string, [string, Ty][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
  insts: WasmVariant[];
  bareGen: boolean;
};
export type WasmIntern = {
  seen: Map<string, number>;
  ids: Map<string, number>;
  owns: Map<number, WasmOwn>;
  stamp: number;
};
export type WasmInterned = { id: number; st: WasmIntern };
export type WasmInternedAll = { ids: number[]; st: WasmIntern };
/**
 * A variant to lay out: its key (its name, or an instance's key such as
 * `Option<number>`), its constructors, and an instance's type.
 * `env` holds its constructors' schemes: a builtin variant's come from the
 * builtin environment, since a user constructor may shadow its names.
 */
export type WasmVariant = {
  key: string;
  ctors: Ctor[];
  inst: Option<Ty>;
  env: Map<string, Scheme>;
};
/**
 * A generic variant: its constructors, its declaration's span and the
 * environment that holds its constructors' schemes.
 */
export type WasmGeneric = { ctors: Ctor[]; span: SpanAt; env: Map<string, Scheme> };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_dedupeBy,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_reverse,
  _Array_sort,
  _Array_sortBy,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Map_values,
  _Option_exists,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_orElse,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _Str_length,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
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
  _tuple,
  compare,
  concat,
  eq,
  filter,
  length,
  lt,
  map,
  reduce,
  show,
  sub,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Code from "./code";
import { keysOf, builtinDeclsFor } from "../ast/ctors";
import { conventionOf } from "../ast/externs";
import { noSubst, applyTy, matchTy } from "./mono";
import {
  RRef,
  RNever,
  unsupportedAt,
  unsupported,
  sleb,
  valType,
  uleb,
  vec,
  indexed,
  errsOf,
  dropParams,
  OwnTy,
} from "./code";
import {
  optTy,
  allSome,
  tyRepr,
  widenLits,
  recKey,
  tupleFields,
  tyKey,
  repOf,
  repOfKey,
  rowAll,
  isColl,
} from "./keys";

const rowClosed: (row: Row) => boolean = (row: Row) => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { rest } = $loopMatch;
        row = rest;
        continue;
      }
      if ($loopMatch._tag === "RowEmpty") {
        return true;
      }
      return false;
    }
  }
};
export const keyed: <A, B>(key: Option<A>, f: (a: A) => B) => B[] = _curry(
  2,
  <A, B>(key: Option<A>, f: (a: A) => B) => _Option_mapOr([] as B[], (k: A) => [f(k)], key),
);
const nodeKids: (w: Ty) => Ty[] = (w: Ty) => {
  const $match = w;
  switch ($match._tag) {
    case "TyCon": {
      const { args: ts } = $match;
      return ts;
    }
    case "TyRecord": {
      const { row } = $match;
      return map(
        (f: [string, Ty, boolean]) => (([, t, ,]: [string, Ty, boolean]) => t)(f),
        rowAll(row),
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return [a, b];
    }
    default: {
      return [] as Ty[];
    }
  }
};
const nodeKey = (w: Ty, ids: number[]): string => {
  const cs: string = _Str_join(",", map(show, ids));
  const $match = w;
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return `c${show(_Str_length(name))}:${name}(${cs})`;
    }
    case "TyRecord": {
      const { row } = $match;
      const ls: string[] = map(
        (f: [string, Ty, boolean]) =>
          (([l, , o]: [string, Ty, boolean]) => `${show(_Str_length(l))}:${l}${o ? "?" : "!"}`)(f),
        rowAll(row),
      );
      return `r${rowClosed(row) ? "!" : "?"}${_Str_join(",", ls)}(${cs})`;
    }
    case "TyFn": {
      return `f(${cs})`;
    }
    default: {
      return "_";
    }
  }
};
const ownOf = (
  ty: Ty,
  w: Ty,
  kks: Option<string>[],
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
): WasmOwn => {
  const none = { stamp: 0, key: None, recs: [], arrows: [], arrs: [], insts: [], bareGen: false };
  const kk: (a: number) => Option<string> = (i: number) =>
    _Option_flatMap((k: Option<string>) => k, _Array_get(i, kks));
  return ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? { ...none, key: Some("number") as Option<string> }
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? { ...none, key: Some("bool") as Option<string> }
        : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
          ? { ...none, key: Some("string") as Option<string> }
          : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
            ? { ...none, key: Some("unit") as Option<string> }
            : _v._tag === "TyCon" &&
                _v.args.length === 0 &&
                (({ name }) => _Map_has(name, gens))(_v as Extract<Ty, { _tag: "TyCon" }>)
              ? (({ name }) => ({ ...none, bareGen: true }))(_v as Extract<Ty, { _tag: "TyCon" }>)
              : _v._tag === "TyCon" &&
                  _v.args.length === 0 &&
                  (({ name }) => _Map_has(name, bases))(_v as Extract<Ty, { _tag: "TyCon" }>)
                ? (({ name }) => ({ ...none, key: Some(name) as Option<string> }))(
                    _v as Extract<Ty, { _tag: "TyCon" }>,
                  )
                : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1
                  ? (({ args: [t] }) =>
                      ((key: Option<string>) => ({
                        ...none,
                        key: key,
                        arrs: keyed(key, (k: string) => _tuple(k, t)),
                      }))(_Option_map((k: string) => `[${k}]`, kk(0))))(
                      _v as Extract<Ty, { _tag: "TyCon" }>,
                    )
                  : _v._tag === "TyCon" && _v.name === "tuple"
                    ? (({ args: ts }) =>
                        ((key: Option<string>) => ({
                          ...none,
                          key: key,
                          recs: keyed(key, (k: string) => _tuple(k, tupleFields(ts))),
                        }))(
                          recKey(
                            map(
                              (ik: [number, Option<string>]) =>
                                (([i, k]: [number, Option<string>]) => _tuple(show(i), k))(ik),
                              indexed(kks),
                            ),
                          ),
                        ))(_v)
                    : _v._tag === "TyCon" && _v.args.length >= 1
                      ? (({ name }) =>
                          ((key: Option<string>) => ({
                            ...none,
                            key: key,
                            insts: _Option_mapOr(
                              [] as WasmVariant[],
                              (g: WasmGeneric) =>
                                _Option_mapOr(
                                  [] as WasmVariant[],
                                  (k: string) => [
                                    {
                                      key: k,
                                      ctors: g.ctors,
                                      inst: Some(Schemes.widenLits(ty)) as Option<Ty>,
                                      env: g.env,
                                    },
                                  ],
                                  key,
                                ),
                              _Map_get(name, gens),
                            ),
                          }))(
                            _Option_flatMap(
                              (k: string) =>
                                _Map_has(k, bases) || _Map_has(name, bases)
                                  ? (Some(k) as Option<string>)
                                  : (None as Option<string>),
                              _Option_map(
                                (ks: string[]) => `${name}<${_Str_join(",", ks)}>`,
                                allSome(kks),
                              ),
                            ),
                          ))(_v as Extract<Ty, { _tag: "TyCon" }>)
                      : _v._tag === "TyRecord"
                        ? (({ row }) =>
                            ((fs: [string, Ty, boolean][]) =>
                              ((key: Option<string>) => ({
                                ...none,
                                key: key,
                                recs: keyed(key, (k: string) =>
                                  _tuple(
                                    k,
                                    map(
                                      (f: [string, Ty, boolean]) =>
                                        (([l, t, ,]: [string, Ty, boolean]) => _tuple(l, t))(f),
                                      fs,
                                    ),
                                  ),
                                ),
                              }))(
                                rowClosed(row)
                                  ? recKey(
                                      map(
                                        (ifs: [number, [string, Ty, boolean]]) =>
                                          (([i, f]: [number, [string, Ty, boolean]]) =>
                                            (([l, , o]: [string, Ty, boolean]) =>
                                              _tuple(o ? `${l}?` : l, kk(i)))(f))(ifs),
                                        indexed(fs),
                                      ),
                                    )
                                  : (None as Option<string>),
                              ))(rowAll(row)))(_v)
                        : _v._tag === "TyFn"
                          ? (({ from: a, to: b }) =>
                              ((_v) =>
                                _v[0]._tag === "Some" && _v[1]._tag === "Some"
                                  ? (([{ value: ka }, { value: kb }]) =>
                                      ((k: string) => ({
                                        ...none,
                                        key: Some(k) as Option<string>,
                                        arrows: [
                                          { key: k, from: a, to: b, fromKey: ka, toKey: kb },
                                        ],
                                      }))(`(${ka}->${kb})`))(
                                      _v as [
                                        Extract<
                                          [Option<string>, Option<string>][0],
                                          { _tag: "Some" }
                                        >,
                                        Extract<
                                          [Option<string>, Option<string>][1],
                                          { _tag: "Some" }
                                        >,
                                      ],
                                    )
                                  : none)(_tuple(kk(0), kk(1))))(_v)
                          : none)(w);
};
const internTy = (
  ty: Ty,
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
  st: WasmIntern,
): WasmInterned => {
  const repr: string = tyRepr(ty);
  const $match = _Map_get(repr, st.seen);
  switch ($match._tag) {
    case "Some": {
      const { value: id } = $match;
      return { id: id, st: st };
    }
    case "None": {
      const r: WasmInterned = internNew(ty, gens, bases, st);
      return { ...r, st: { ...r.st, seen: _Map_set(repr, r.id, r.st.seen) } };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const internNew = (
  ty: Ty,
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
  st: WasmIntern,
): WasmInterned => {
  const w: Ty = widenLits(ty);
  const kids: WasmInternedAll = internAll(nodeKids(w), gens, bases, { ...st, stamp: st.stamp + 1 });
  const key: string = nodeKey(w, kids.ids);
  const $match = _Map_get(key, kids.st.ids);
  switch ($match._tag) {
    case "Some": {
      const { value: id } = $match;
      return { id: id, st: kids.st };
    }
    case "None": {
      const id: number = _Map_size(kids.st.ids);
      const kks: Option<string>[] = map(
        (i: number) => _Option_flatMap((o: WasmOwn) => o.key, _Map_get(i, kids.st.owns)),
        kids.ids,
      );
      const own: WasmOwn = ownOf(ty, w, kks, gens, bases);
      return {
        id: id,
        st: {
          seen: kids.st.seen,
          ids: _Map_set(key, id, kids.st.ids),
          owns: _Map_set(id, { ...own, stamp: st.stamp }, kids.st.owns),
          stamp: kids.st.stamp,
        },
      };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const internAll = (
  ts: Ty[],
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
  st0: WasmIntern,
): WasmInternedAll => {
  let i: number = 0;
  let st: WasmIntern = st0;
  const ids: number[] = [] as number[];
  while (true) {
    {
      const $loopMatch = _Array_get(i, ts);
      if ($loopMatch._tag === "None") {
        return { ids: ids, st: st };
      }
      if ($loopMatch._tag === "Some") {
        const { value: t } = $loopMatch;
        {
          const r: WasmInterned = internTy(t, gens, bases, st);
          const $recur0: number = i + 1;
          const $recur1: WasmIntern = r.st;
          ids.push(r.id);
          i = $recur0;
          st = $recur1;
          continue;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const scanAll$ = (
  types: Ty[],
  gens: Map<string, WasmGeneric>,
  bases: Map<string, number>,
): {
  keyAt: (a: Ty) => Option<string>;
  keys: Option<string>[];
  recs: [string, [string, Ty][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
  insts: WasmVariant[];
  bareGen: boolean;
} => {
  const st0: WasmIntern = {
    seen: _Map_fromEntries([]),
    ids: _Map_fromEntries([]),
    owns: _Map_fromEntries([]),
    stamp: 0,
  };
  return (([roots, st]: [Map<number, number>, WasmIntern]) => {
    const owns: WasmOwn[] = _Array_sortBy((o: WasmOwn) => o.stamp, _Map_values(st.owns));
    return {
      keyAt: (ty: Ty) =>
        _Option_flatMap(
          (o: WasmOwn) => o.key,
          _Option_flatMap((id: number) => _Map_get(id, st.owns), _Map_get(tyRepr(ty), st.seen)),
        ),
      keys: map(
        (id: number) => _Option_flatMap((o: WasmOwn) => o.key, _Map_get(id, st.owns)),
        _Map_values(roots),
      ),
      recs: _Array_flatMap((o: WasmOwn) => o.recs, owns),
      arrows: _Array_flatMap((o: WasmOwn) => o.arrows, owns),
      arrs: _Array_flatMap((o: WasmOwn) => o.arrs, owns),
      insts: _Array_flatMap((o: WasmOwn) => o.insts, owns),
      bareGen: _Option_isSome(_Array_find((o: WasmOwn) => o.bareGen, owns)),
    };
  })(
    (() => {
      let i: number = 0;
      let st: WasmIntern = st0;
      let roots: Map<number, number> = _Map_fromEntries([] as [number, number][]);
      while (true) {
        {
          const $loopMatch = _Array_get(i, types);
          if ($loopMatch._tag === "None") {
            return _tuple(roots, st);
          }
          if ($loopMatch._tag === "Some") {
            const { value: t } = $loopMatch;
            {
              const r: WasmInterned = internTy(t, gens, bases, st);
              const $recur0: number = i + 1;
              const $recur1: WasmIntern = r.st;
              const $recur2: Map<number, number> = _Map_set(i, r.id, roots);
              i = $recur0;
              st = $recur1;
              roots = $recur2;
              continue;
            }
          }
          throw new Error("non-exhaustive match");
        }
      }
    })(),
  );
};
export const scanAll: _Curry<
  [types: Ty[], gens: Map<string, WasmGeneric>, bases: Map<string, number>],
  {
    keyAt: (a: Ty) => Option<string>;
    keys: Option<string>[];
    recs: [string, [string, Ty][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
    insts: WasmVariant[];
    bareGen: boolean;
  }
> = _curry(3, scanAll$);
const scanTy$ = (
  ty: Ty,
  bases: Map<string, number>,
): {
  key: Option<string>;
  recs: [string, [string, Ty][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
} => {
  const s: {
    keyAt: (a: Ty) => Option<string>;
    keys: Option<string>[];
    recs: [string, [string, Ty][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
    insts: WasmVariant[];
    bareGen: boolean;
  } = scanAll$([ty], _Map_fromEntries([] as [string, WasmGeneric][]), bases);
  return {
    key: _Option_flatMap((k: Option<string>) => k, _Array_head(s.keys)),
    recs: s.recs,
    arrows: s.arrows,
    arrs: s.arrs,
  };
};
export const scanTy: _Curry<
  [ty: Ty, bases: Map<string, number>],
  {
    key: Option<string>;
    recs: [string, [string, Ty][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
  }
> = _curry(2, scanTy$);
const sigOf$ = (ty: Ty, arity: number, bases: Map<string, number>): Option<WasmSig> =>
  arity === 0
    ? _Option_map(
        (result: WasmRep) => ({ params: [] as WasmRep[], result: result }),
        repOf(ty, bases),
      )
    : ((_v) =>
        _v._tag === "TyFn"
          ? (({ from, to }) =>
              _Option_flatMap(
                (r: WasmRep) =>
                  _Option_map(
                    (s: WasmSig) => ({ ...s, params: concat([r], s.params) }),
                    sigOf$(to, arity - 1, bases),
                  ),
                repOf(from, bases),
              ))(_v)
          : (None as Option<WasmSig>))(ty);
export const sigOf: _Curry<
  [ty: Ty, arity: number, bases: Map<string, number>],
  Option<WasmSig>
> = _curry(3, sigOf$);
const repIn: <A>(
  ty: Ty,
  tys: { repSeen: (a: Ty) => Option<WasmRep>; bases: Map<string, number> } & A,
) => Option<WasmRep> = _curry(
  2,
  <A>(ty: Ty, tys: { repSeen: (a: Ty) => Option<WasmRep>; bases: Map<string, number> } & A) => {
    const $match = tys.repSeen(ty);
    switch ($match._tag) {
      case "Some": {
        const { value: rep } = $match;
        return Some(rep) as Option<WasmRep>;
      }
      case "None": {
        return repOf(ty, tys.bases);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
export const arrowsOf: <A>(
  ty: Ty,
  n: number,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
) => Option<WasmArrow[]> = _curry(
  3,
  <A>(
    ty: Ty,
    n: number,
    tys: {
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & A,
  ) => {
    let i: number = 0;
    let rep: Option<WasmRep> = repIn(ty, tys);
    const acc: WasmArrow[] = [] as WasmArrow[];
    while (true) {
      if (i === n) {
        return Some(acc) as Option<WasmArrow[]>;
      } else {
        {
          const $loopMatch = _Option_flatMap((r: WasmRep) => recOfArrowIn(tys.arrows, r), rep);
          if ($loopMatch._tag === "Some") {
            const { value: a } = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1: Option<WasmRep> = Some(a.result) as Option<WasmRep>;
            acc.push(a);
            i = $recur0;
            rep = $recur1;
            continue;
          }
          if ($loopMatch._tag === "None") {
            return None as Option<WasmArrow[]>;
          }
          throw new Error("non-exhaustive match");
        }
      }
    }
  },
);
export const sigIn: <A>(
  ty: Ty,
  arity: number,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
) => Option<WasmSig> = _curry(
  3,
  <A>(
    ty: Ty,
    arity: number,
    tys: {
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & A,
  ) => {
    const arrows: WasmArrow[] = _Option_unwrapOr(
      [] as WasmArrow[],
      _Option_flatMap((_: Ty[]) => arrowsOf(ty, arity, tys), paramTys$(ty, arity)),
    );
    const $match = _Array_get(arity - 1, arrows);
    switch ($match._tag) {
      case "Some": {
        const { value: last } = $match;
        return Some({
          params: map((a: WasmArrow) => a.param, arrows),
          result: last.result,
        }) as Option<WasmSig>;
      }
      case "None": {
        return sigOf$(ty, arity, tys.bases);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const paramTys$ = (ty: Ty, n: number): Option<Ty[]> =>
  n === 0
    ? (Some([] as Ty[]) as Option<Ty[]>)
    : ((_v) =>
        _v._tag === "TyFn"
          ? (({ from: a, to: b }) =>
              _Option_map((ps: Ty[]) => concat([a], ps), paramTys$(b, n - 1)))(_v)
          : (None as Option<Ty[]>))(ty);
export const paramTys: _Curry<[ty: Ty, n: number], Option<Ty[]>> = _curry(2, paramTys$);
const payloadOf = (c: Ctor, inst: Option<Ty>, env: Map<string, Scheme>): Option<Ty[]> => {
  const n: number = length(c.fields);
  return _Option_flatMap(
    (sc: Scheme) =>
      _Option_flatMap(
        (ps: Ty[]) => {
          const $match = inst;
          switch ($match._tag) {
            case "None": {
              return Some(ps) as Option<Ty[]>;
            }
            case "Some": {
              const { value: t } = $match;
              return _Option_map(
                (sub: Subst) => map((p: Ty) => applyTy(sub, p), ps),
                _Option_flatMap((r: Ty) => matchTy(r, t, noSubst), dropParams(sc.ty, n)),
              );
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        paramTys$(sc.ty, n),
      ),
    _Map_get(c.name, env),
  );
};
const ctorOf = (
  c: Ctor,
  tag: number,
  base: number,
  siblings: number,
  payload: Option<Ty[]>,
  bases: Map<string, number>,
): Result<WasmCtor, HookErr[]> => {
  const reps: WasmRep[] = _Option_mapOr(
    [] as WasmRep[],
    (ts: Ty[]) =>
      _Array_flatMap(
        (t: Ty) => _Option_mapOr([] as WasmRep[], (r: WasmRep) => [r], repOf(t, bases)),
        ts,
      ),
    payload,
  );
  return length(reps) === length(c.fields)
    ? (Ok({
        tag: tag,
        idx: base + 1 + tag,
        base: base,
        siblings: siblings,
        fields: reps,
        tagKey: c.tagKey,
        tagLit: c.tagLit,
        keys: keysOf(c.fields),
      }) as Result<WasmCtor, HookErr[]>)
    : (unsupported(
        `payload of '${c.name}' (only number, bool, string, closed records and variants of these)`,
        c.span,
      ) as Result<WasmCtor, HookErr[]>);
};
const recType = (k: string, r: WasmRec, muts: Set<string>): number[] =>
  concat(
    [95],
    vec(
      map(
        (jf: [number, WasmRep]) =>
          (([j, f]: [number, WasmRep]) => {
            const l: string = _Option_unwrapOr("", _Array_get(j, r.labels));
            return concat(valType(f), [
              _Set_has(`${k}.${l}`, muts) || (isColl(r) && j === 0) ? 1 : 0,
            ]);
          })(jf),
        indexed(r.fields),
      ),
    ),
  );
const codeType: (a: WasmArrow) => number[] = (a: WasmArrow) =>
  concat(
    concat(concat([96], vec([valType(RRef(a.clo)), valType(a.param)])), [1]),
    valType(a.result),
  );
const cloType: (a: WasmArrow) => number[] = (a: WasmArrow) =>
  concat(concat([80, 0, 95, 1], valType(RRef(a.code))), [0]);
const arrType: (a: WasmArr) => number[] = (a: WasmArr) =>
  concat(
    concat(
      [94],
      ((_v) =>
        _v._tag === "RRef"
          ? (({ base: b }) => concat([99], sleb(b)))(_v)
          : ((r) => valType(r))(_v))(a.elem),
    ),
    [1],
  );
const baseType: number[] = [80, 0, 95, 1, 127, 0];
const ctorType: (c: WasmCtor) => number[] = (c: WasmCtor) =>
  concat(
    concat(concat([79, 1], uleb(c.base)), [95]),
    vec(
      concat(
        [[127, 0]],
        map((r: WasmRep) => concat(valType(r), [0]), c.fields),
      ),
    ),
  );

const maxVariantInsts: number = 1024;
const maxTyNodes: number = 4096;
const tyBudget = (ty: Ty, budget: number): number => {
  while (true) {
    if (budget < 1) {
      return budget;
    } else {
      {
        const $loopMatch = ty;
        if ($loopMatch._tag === "TyCon") {
          const { args: xs } = $loopMatch;
          return reduce(
            _curry(2, (b: number, x: Ty) => tyBudget(x, b)),
            budget - 1,
            xs,
          );
        }
        if ($loopMatch._tag === "TyFn") {
          const { from: a, to: b } = $loopMatch;
          const $recur0 = b;
          const $recur1 = tyBudget(a, budget - 1);
          ty = $recur0;
          budget = $recur1;
          continue;
        }
        if ($loopMatch._tag === "TyRecord") {
          const { row } = $loopMatch;
          return rowBudget(row, budget - 1);
        }
        return budget - 1;
      }
    }
  }
};
const rowBudget = (row: Row, budget: number): number => {
  while (true) {
    if (budget < 1) {
      return budget;
    } else {
      {
        const $loopMatch = row;
        if ($loopMatch._tag === "RowExtend") {
          const { fieldType: ft, optional: fo, rest } = $loopMatch;
          {
            const ty: Ty = optTy(ft, fo);
            const $recur0 = rest;
            const $recur1 = tyBudget(ty, budget);
            row = $recur0;
            budget = $recur1;
            continue;
          }
        }
        return budget;
      }
    }
  }
};
const conKey = (name: string, ks: Option<string>[], bases: Map<string, number>): Option<string> =>
  ((_v) =>
    _v.length === 0 &&
    (_Array_contains(name, ["number", "bool", "string", "unit"]) || _Map_has(name, bases))
      ? (Some(name) as Option<string>)
      : name === "tuple"
        ? recKey(
            map(
              (ik: [number, Option<string>]) =>
                (([i, k]: [number, Option<string>]) => _tuple(show(i), k))(ik),
              indexed(ks),
            ),
          )
        : _v.length === 1 && (([k]) => name === "Array")(_v)
          ? (([k]) => _Option_map((k: string) => `[${k}]`, k))(_v)
          : _v.length === 0
            ? (None as Option<string>)
            : _Option_flatMap(
                (k: string) =>
                  _Map_has(k, bases) || _Map_has(name, bases)
                    ? (Some(k) as Option<string>)
                    : (None as Option<string>),
                _Option_map((ks: string[]) => `${name}<${_Str_join(",", ks)}>`, allSome(ks)),
              ))(ks);
const instsWalk$ = (
  ty: Ty,
  need: boolean,
  gens: Map<string, WasmGeneric>,
  keys: Map<string, number>,
): [Option<string>, WasmVariant[]] => {
  const $match = widenLits(ty);
  switch ($match._tag) {
    case "TyCon": {
      const { name, args: xs } = $match;
      const g = _Map_get(name, gens);
      const keep: boolean = need || _Option_isSome(g);
      const ws: [Option<string>, WasmVariant[]][] = map(
        (a: Ty) => instsWalk$(a, keep, gens, keys),
        xs,
      );
      const key: Option<string> = keep
        ? conKey(
            name,
            map(
              (w: [Option<string>, WasmVariant[]]) =>
                (([k, ,]: [Option<string>, WasmVariant[]]) => k)(w),
              ws,
            ),
            keys,
          )
        : (None as Option<string>);
      const own: WasmVariant[] = _Option_mapOr(
        [] as WasmVariant[],
        (g: WasmGeneric) =>
          _Option_mapOr(
            [] as WasmVariant[],
            (k: string) => [
              {
                key: k,
                ctors: g.ctors,
                inst: Some(Schemes.widenLits(ty)) as Option<Ty>,
                env: g.env,
              },
            ],
            key,
          ),
        g,
      );
      return _tuple(
        key,
        concat(
          own,
          _Array_flatMap(
            (w: [Option<string>, WasmVariant[]]) =>
              (([, vs]: [Option<string>, WasmVariant[]]) => vs)(w),
            ws,
          ),
        ),
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return (([ka, va]: [Option<string>, WasmVariant[]]) =>
        (([kb, vb]: [Option<string>, WasmVariant[]]) => {
          const key: Option<string> = ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: x }, { value: y }]) => Some(`(${x}->${y})`) as Option<string>)(
                  _v as [
                    Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
                    Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
                  ],
                )
              : (None as Option<string>))(_tuple(ka, kb));
          return _tuple(key, concat(va, vb));
        })(instsWalk$(b, need, gens, keys)))(instsWalk$(a, need, gens, keys));
    }
    case "TyRecord": {
      const { row } = $match;
      const fs: [string, Ty, boolean][] = rowAll(row);
      const ws: [Option<string>, WasmVariant[]][] = map(
        (f: [string, Ty, boolean]) =>
          (([, t, ,]: [string, Ty, boolean]) => instsWalk$(t, need, gens, keys))(f),
        fs,
      );
      const key: Option<string> =
        need && rowClosed(row)
          ? recKey(
              map(
                (ifs: [number, [string, Ty, boolean]]) =>
                  (([i, f]: [number, [string, Ty, boolean]]) =>
                    (([l, , o]: [string, Ty, boolean]) =>
                      _tuple(
                        o ? `${l}?` : l,
                        _Option_flatMap(
                          (w: [Option<string>, WasmVariant[]]) =>
                            (([k, ,]: [Option<string>, WasmVariant[]]) => k)(w),
                          _Array_get(i, ws),
                        ),
                      ))(f))(ifs),
                indexed(fs),
              ),
            )
          : (None as Option<string>);
      return _tuple(
        key,
        _Array_flatMap(
          (w: [Option<string>, WasmVariant[]]) =>
            (([, vs]: [Option<string>, WasmVariant[]]) => vs)(w),
          ws,
        ),
      );
    }
    default: {
      return _tuple(None as Option<string>, [] as WasmVariant[]);
    }
  }
};
export const instsWalk: _Curry<
  [ty: Ty, need: boolean, gens: Map<string, WasmGeneric>, keys: Map<string, number>],
  [Option<string>, WasmVariant[]]
> = _curry(4, instsWalk$);
const instsIn = (
  ty: Ty,
  gens: Map<string, WasmGeneric>,
  keys: Map<string, number>,
): WasmVariant[] =>
  (([, vs]: [Option<string>, WasmVariant[]]) => vs)(instsWalk$(ty, false, gens, keys));
const ctorKey = (v: WasmVariant, c: Ctor): string => {
  const $match = v.inst;
  switch ($match._tag) {
    case "None": {
      return c.name;
    }
    case "Some": {
      return `${c.name}@${v.key}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const payloadsOf: (v: WasmVariant) => Ty[] = (v: WasmVariant) =>
  _Array_flatMap((c: Ctor) => _Option_unwrapOr([] as Ty[], payloadOf(c, v.inst, v.env)), v.ctors);
const nestsItself = (name: string, g: WasmGeneric): boolean =>
  _Option_isSome(
    _Array_find(
      (c: Ctor) =>
        _Option_exists(
          (sc: Scheme) => {
            const n: number = length(c.fields);
            return ((_v) =>
              _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[1].value._tag === "TyCon"
                ? (([
                    { value: ps },
                    {
                      value: { args },
                    },
                  ]) => _Option_isSome(_Array_find((p: Ty) => mentionsAt(name, args, p), ps)))(
                    _v as [
                      Extract<[Option<Ty[]>, Option<Ty>][0], { _tag: "Some" }>,
                      Extract<[Option<Ty[]>, Option<Ty>][1], { _tag: "Some" }> & {
                        value: Extract<
                          Extract<[Option<Ty[]>, Option<Ty>][1], { _tag: "Some" }>["value"],
                          { _tag: "TyCon" }
                        >;
                      },
                    ],
                  )
                : false)(_tuple(paramTys$(sc.ty, n), dropParams(sc.ty, n)));
          },
          _Map_get(c.name, g.env),
        ),
      g.ctors,
    ),
  );
const mentionsAt = (name: string, args: Ty[], t: Ty): boolean => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args: xs } = $match;
      return (
        (n === name && !eq(xs, args)) ||
        _Option_isSome(_Array_find((x: Ty) => mentionsAt(name, args, x), xs))
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return mentionsAt(name, args, a) || mentionsAt(name, args, b);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowMentionsAt(name, args, row);
    }
    default: {
      return false;
    }
  }
};
const rowMentionsAt = (name: string, args: Ty[], row: Row): boolean => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, optional: fo, rest } = $match;
      const t: Ty = optTy(ft, fo);
      return mentionsAt(name, args, t) || rowMentionsAt(name, args, rest);
    }
    default: {
      return false;
    }
  }
};
/**
 * The module's variants (ADR 0166), closed records (ADR 0167) and the array
 * types a node's type mentions (ADR 0169), after the arrows'. Each variant
 * has a base struct that holds the tag and one final subtype per
 * constructor that adds the payload. A generic variant, the module's or the
 * builtin `Option` and `Result`, gets one such variant per instance that the
 * types in `types` and the payloads mention (`Option<number>`). Each closed
 * record that a node's inferred type in `types` mentions gets one struct
 * type, after the variants'. All of them form one rec group (ADR 0162 item
 * 3), so they may refer to each other in any order. Aliases emit nothing,
 * since inference expands them. Returns constructors by name (an instance's
 * as `Some@Option<number>`), records by key, struct type indices by variant
 * key or record key and the reverse, the encoded struct types in index
 * order, the diagnostics, and whether the instances passed a cap.
 */
export const collectTypes: <A>(
  stmts: Stmt[],
  libStmts: Stmt[],
  env: Map<string, Scheme>,
  builtinEnv: Map<string, Scheme>,
  types: Ty[],
  dicts: A,
) => {
  ctors: Map<string, WasmCtor>;
  byBase: Map<number, WasmCtor[]>;
  recs: Map<string, WasmRec>;
  arrows: Map<number, WasmArrow>;
  arrs: Map<number, WasmArr>;
  bases: Map<string, number>;
  repSeen: (a: Ty) => Option<WasmRep>;
  names: Map<number, string>;
  types: number[][];
  errs: HookErr[];
  capped: boolean;
  payloads: Ty[];
  roots: number[];
  dicts: A;
} = _curry(
  6,
  <A>(
    stmts: Stmt[],
    libStmts: Stmt[],
    env: Map<string, Scheme>,
    builtinEnv: Map<string, Scheme>,
    types: Ty[],
    dicts: A,
  ) => {
    const plain: WasmVariant[] = _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SType" &&
          _v.params.length === 0 &&
          _v.alias._tag === "None" &&
          _v.aliasType._tag === "None"
            ? (({ name, ctors }) => [
                { key: name, ctors: ctors, inst: None as Option<Ty>, env: env },
              ])(
                _v as Extract<Stmt, { _tag: "SType" }> & {
                  alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                  aliasType: Extract<
                    Extract<Stmt, { _tag: "SType" }>["aliasType"],
                    { _tag: "None" }
                  >;
                },
              )
            : ([] as WasmVariant[]))(s),
      stmts,
    );
    const gens: Map<string, WasmGeneric> = _Map_fromEntries(
      concat(
        concat(
          _Array_flatMap(
            (s: Stmt) =>
              ((_v) =>
                _v._tag === "SType" &&
                _v.params.length >= 1 &&
                _v.alias._tag === "None" &&
                _v.aliasType._tag === "None"
                  ? (({ name, ctors, span: sp }) => [
                      _tuple(name, { ctors: ctors, span: sp, env: env }),
                    ])(
                      _v as Extract<Stmt, { _tag: "SType" }> & {
                        alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                        aliasType: Extract<
                          Extract<Stmt, { _tag: "SType" }>["aliasType"],
                          { _tag: "None" }
                        >;
                      },
                    )
                  : ([] as [string, WasmGeneric][]))(s),
            stmts,
          ),
          map(
            (d: { name: string; ctors: Ctor[]; params: string[] }) =>
              _tuple(d.name, { ctors: d.ctors, span: { start: 0, end: 0 }, env: builtinEnv }),
            builtinDeclsFor(stmts),
          ),
        ),
        _Array_flatMap(
          (s: Stmt) =>
            ((_v) =>
              _v._tag === "SType" &&
              _v.params.length >= 1 &&
              _v.alias._tag === "None" &&
              _v.aliasType._tag === "None"
                ? (({ name, ctors, span: sp }) => [
                    _tuple(name, { ctors: ctors, span: sp, env: builtinEnv }),
                  ])(
                    _v as Extract<Stmt, { _tag: "SType" }> & {
                      alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                      aliasType: Extract<
                        Extract<Stmt, { _tag: "SType" }>["aliasType"],
                        { _tag: "None" }
                      >;
                    },
                  )
                : ([] as [string, WasmGeneric][]))(s),
          libStmts,
        ),
      ),
    );
    const nests: Set<string> = _Set_fromArray(
      filter(
        (n: string) => _Option_exists((g: WasmGeneric) => nestsItself(n, g), _Map_get(n, gens)),
        _Map_keys(gens),
      ),
    );
    const isNest: (a: WasmVariant) => boolean = (v: WasmVariant) =>
      ((_v) =>
        _v._tag === "Some" && _v.value._tag === "TyCon"
          ? (({ value: { name: n } }) => _Set_has(n, nests))(
              _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
              },
            )
          : false)(v.inst);
    const keySet: (a: string[]) => Map<string, number> = (ks) =>
      _Map_fromEntries(map((k) => _tuple(k, -1), ks));
    const keys0: Map<string, number> = keySet(
      concat(
        map((v: WasmVariant) => v.key, plain),
        _Map_keys(gens),
      ),
    );
    const first: {
      keyAt: (a: Ty) => Option<string>;
      keys: Option<string>[];
      recs: [string, [string, Ty][]][];
      arrows: WasmFnShape[];
      arrs: [string, Ty][];
      insts: WasmVariant[];
      bareGen: boolean;
    } = scanAll$(types, gens, keys0);
    const bare: boolean = first.bareGen;
    const firstInsts: WasmVariant[] = concat(
      bare ? _Array_flatMap((t: Ty) => instsIn(t, gens, keys0), types) : first.insts,
      _Array_flatMap((t: Ty) => instsIn(t, gens, keys0), _Array_flatMap(payloadsOf, plain)),
    );
    return (([found, grew]: [WasmVariant[], boolean]) => {
      const nested: Option<string> = _Option_flatMap(
        (t: Ty) => {
          const $match = t;
          switch ($match._tag) {
            case "TyCon": {
              const { name: n } = $match;
              return Some(n) as Option<string>;
            }
            default: {
              return None as Option<string>;
            }
          }
        },
        _Option_flatMap((v: WasmVariant) => v.inst, _Array_find(isNest, found)),
      );
      const lastName: Option<string> = _Option_flatMap(
        (t: Ty) => {
          const $match = t;
          switch ($match._tag) {
            case "TyCon": {
              const { name: n } = $match;
              return Some(n) as Option<string>;
            }
            default: {
              return None as Option<string>;
            }
          }
        },
        _Option_flatMap((v: WasmVariant) => v.inst, _Array_get(length(found) - 1, found)),
      );
      const errs: HookErr[] =
        grew || _Option_isSome(nested) || length(found) > maxVariantInsts
          ? unsupportedAt(
              _Option_match(
                nested,
                () =>
                  grew
                    ? `instance of a generic variant with more than ${show(maxTyNodes)} type nodes`
                    : `more than ${show(maxVariantInsts)} instances of generic variants`,
                (n) =>
                  `generic variant '${n}' that holds itself at other type arguments (it has no last instance)`,
              ),
              _Option_mapOr(
                { start: 0, end: 0 },
                (g: WasmGeneric) => g.span,
                _Option_flatMap((n: string) => _Map_get(n, gens), _Option_orElse(lastName, nested)),
              ),
            )
          : ([] as HookErr[]);
      const variants: WasmVariant[] = concat(
        plain,
        length(errs) > 0 ? ([] as WasmVariant[]) : found,
      );
      return (([ventries, count]: [[string, number][], number]) => {
        const vbases: Map<string, number> = _Map_fromEntries(ventries);
        const ctorTys: Ty[] = _Array_flatMap((v: WasmVariant) => payloadsOf(v), variants);
        const noGens: Map<string, WasmGeneric> = _Map_fromEntries([]);
        const scans: {
          keyAt: (a: Ty) => Option<string>;
          keys: Option<string>[];
          recs: [string, [string, Ty][]][];
          arrows: WasmFnShape[];
          arrs: [string, Ty][];
          insts: WasmVariant[];
          bareGen: boolean;
        }[] = [
          bare || length(errs) > 0 ? scanAll$(types, noGens, vbases) : first,
          scanAll$(ctorTys, noGens, vbases),
        ];
        const shapes: [string, [string, Ty][]][] = _Array_dedupeBy(
          (kf: [string, [string, Ty][]]) => (([k, ,]: [string, [string, Ty][]]) => k)(kf),
          _Array_flatMap(
            (s: {
              recs: [string, [string, Ty][]][];
              keyAt: (a: Ty) => Option<string>;
              keys: Option<string>[];
              arrows: WasmFnShape[];
              arrs: [string, Ty][];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.recs,
            scans,
          ),
        );
        const fnShapes: WasmFnShape[] = _Array_dedupeBy(
          (a: WasmFnShape) => a.key,
          _Array_flatMap(
            (s: {
              arrows: WasmFnShape[];
              keyAt: (a: Ty) => Option<string>;
              keys: Option<string>[];
              recs: [string, [string, Ty][]][];
              arrs: [string, Ty][];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.arrows,
            scans,
          ),
        );
        const arrShapes: [string, Ty][] = _Array_dedupeBy(
          (kt: [string, Ty]) => (([k, ,]: [string, Ty]) => k)(kt),
          _Array_flatMap(
            (s: {
              arrs: [string, Ty][];
              keyAt: (a: Ty) => Option<string>;
              keys: Option<string>[];
              recs: [string, [string, Ty][]][];
              arrows: WasmFnShape[];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.arrs,
            scans,
          ),
        );
        const fnBase: number = count + length(shapes);
        const arrBase: number = fnBase + 2 * length(fnShapes);
        const bases: Map<string, number> = _Map_fromEntries(
          concat(
            concat(
              concat(
                ventries,
                map(
                  (ik: [number, [string, [string, Ty][]]]) =>
                    (([i, kf]: [number, [string, [string, Ty][]]]) =>
                      (([k, ,]: [string, [string, Ty][]]) => _tuple(k, count + i))(kf))(ik),
                  indexed(shapes),
                ),
              ),
              map(
                (ia: [number, WasmFnShape]) =>
                  (([i, a]: [number, WasmFnShape]) => _tuple(a.key, fnBase + 2 * i + 1))(ia),
                indexed(fnShapes),
              ),
            ),
            map(
              (ik: [number, [string, Ty]]) =>
                (([i, kt]: [number, [string, Ty]]) =>
                  (([k, ,]: [string, Ty]) => _tuple(k, arrBase + i))(kt))(ik),
              indexed(arrShapes),
            ),
          ),
        );
        const roots: number[] = _Array_flatMap(
          (key: Option<string>) =>
            ((_v) =>
              _v._tag === "Some" && _v.value._tag === "RRef"
                ? (({ value: { base: i } }) => [i])(
                    _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<WasmRep>, { _tag: "Some" }>["value"],
                        { _tag: "RRef" }
                      >;
                    },
                  )
                : ([] as number[]))(_Option_flatMap((k: string) => repOfKey(k, bases), key)),
          _Option_mapOr(
            [] as Option<string>[],
            (s: {
              keys: Option<string>[];
              keyAt: (a: Ty) => Option<string>;
              recs: [string, [string, Ty][]][];
              arrows: WasmFnShape[];
              arrs: [string, Ty][];
              insts: WasmVariant[];
              bareGen: boolean;
            }) => s.keys,
            _Array_head(scans),
          ),
        );
        const arrList: WasmArr[] = map(
          (ik: [number, [string, Ty]]) =>
            (([i, kt]: [number, [string, Ty]]) =>
              (([, t]: [string, Ty]) => ({
                idx: arrBase + i,
                elem: _Option_unwrapOr(RNever as WasmRep, repOf(t, bases)),
              }))(kt))(ik),
          indexed(arrShapes),
        );
        const arrowList: WasmArrow[] = map(
          (ia: [number, WasmFnShape]) =>
            (([i, a]: [number, WasmFnShape]) => ({
              clo: fnBase + 2 * i + 1,
              code: fnBase + 2 * i,
              param: _Option_unwrapOr(RNever as WasmRep, repOfKey(a.fromKey, bases)),
              result: _Option_unwrapOr(RNever as WasmRep, repOfKey(a.toKey, bases)),
            }))(ia),
          indexed(fnShapes),
        );
        const muts: Set<string> = _Set_fromArray(
          _Array_flatMap((st: Stmt) => {
            const $match = st;
            switch ($match._tag) {
              case "SExtern": {
                const { name, module: modName } = $match;
                return ((_v) =>
                  _v._tag === "Some" && _v.value.word === "set"
                    ? (({ value: { target } }) =>
                        _Option_mapOr(
                          [] as string[],
                          (k: string) => [`${k}.${target}`],
                          _Option_flatMap(
                            (t: Ty) => tyKey(t, bases),
                            _Option_flatMap(
                              _Array_head,
                              _Option_flatMap(
                                (sc: Scheme) => paramTys$(sc.ty, 1),
                                _Map_get(name, env),
                              ),
                            ),
                          ),
                        ))(
                        _v as Extract<Option<{ word: string; target: string }>, { _tag: "Some" }>,
                      )
                    : ([] as string[]))(conventionOf(modName));
              }
              default: {
                return [] as string[];
              }
            }
          }, stmts),
        );
        const recList: [string, WasmRec][] = map(
          (ik: [number, [string, [string, Ty][]]]) =>
            (([i, kf]: [number, [string, [string, Ty][]]]) =>
              (([k, fs]: [string, [string, Ty][]]) => {
                const labels: string[] = _Array_sort(
                  map((lt: [string, Ty]) => (([l, ,]: [string, Ty]) => l)(lt), fs),
                );
                return _tuple(k, {
                  idx: count + i,
                  ord: false,
                  labels: labels,
                  fields: _Array_flatMap(
                    (l: string) =>
                      _Option_mapOr(
                        [] as WasmRep[],
                        (r: WasmRep) => [r],
                        _Option_flatMap(
                          (lt: [string, Ty]) => (([, t]: [string, Ty]) => repOf(t, bases))(lt),
                          _Array_find(
                            (lt: [string, Ty]) => (([m, ,]: [string, Ty]) => m === l)(lt),
                            fs,
                          ),
                        ),
                      ),
                    labels,
                  ),
                });
              })(kf))(ik),
          indexed(shapes),
        );
        const made: [string, Result<WasmCtor, HookErr[]>][] = _Array_flatMap((v: WasmVariant) => {
          const base: number = _Option_unwrapOr(0, _Map_get(v.key, bases));
          return map(
            (tc: [number, Ctor]) =>
              (([tag, c]: [number, Ctor]) =>
                _tuple(
                  ctorKey(v, c),
                  ctorOf(c, tag, base, length(v.ctors), payloadOf(c, v.inst, v.env), bases),
                ))(tc),
            indexed(v.ctors),
          );
        }, variants);
        const ctors: Map<string, WasmCtor> = _Map_fromEntries(
          _Array_flatMap(
            (nc: [string, Result<WasmCtor, HookErr[]>]) =>
              (([name, r]: [string, Result<WasmCtor, HookErr[]>]) => {
                const $match = r;
                switch ($match._tag) {
                  case "Ok": {
                    const { value: c } = $match;
                    return [_tuple(name, c)];
                  }
                  case "Err": {
                    return [] as [string, WasmCtor][];
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              })(nc),
            made,
          ),
        );
        return {
          ctors: ctors,
          byBase: _Map_fromEntries(
            _Array_flatMap((v: WasmVariant) => {
              const cs: WasmCtor[] = _Array_flatMap(
                (c: Ctor) =>
                  _Option_mapOr(
                    [] as WasmCtor[],
                    (x: WasmCtor) => [x],
                    _Map_get(ctorKey(v, c), ctors),
                  ),
                v.ctors,
              );
              return ((_v) =>
                _v[0]._tag === "Some" && _v[1]._tag === "Some"
                  ? (([{ value: b }]) => [_tuple(b, cs)])(
                      _v as [
                        Extract<[Option<number>, Option<WasmCtor>][0], { _tag: "Some" }>,
                        Extract<[Option<number>, Option<WasmCtor>][1], { _tag: "Some" }>,
                      ],
                    )
                  : ([] as [number, WasmCtor[]][]))(
                _tuple(_Map_get(v.key, bases), _Array_head(cs)),
              );
            }, variants),
          ),
          recs: _Map_fromEntries(recList),
          arrows: _Map_fromEntries(map((a: WasmArrow) => _tuple(a.clo, a), arrowList)),
          arrs: _Map_fromEntries(map((a: WasmArr) => _tuple(a.idx, a), arrList)),
          bases: bases,
          repSeen: (ty: Ty) =>
            _Option_flatMap(
              (k: string) => repOfKey(k, bases),
              _Option_flatMap(
                (s: {
                  keyAt: (a: Ty) => Option<string>;
                  keys: Option<string>[];
                  recs: [string, [string, Ty][]][];
                  arrows: WasmFnShape[];
                  arrs: [string, Ty][];
                  insts: WasmVariant[];
                  bareGen: boolean;
                }) => s.keyAt(ty),
                _Array_head(scans),
              ),
            ),
          names: _Map_fromEntries(
            _Array_flatMap(
              (k: string) =>
                _Option_mapOr(
                  [] as [number, string][],
                  (i: number) => [_tuple(i, k)],
                  _Map_get(k, bases),
                ),
              _Map_keys(bases),
            ),
          ),
          types: concat(
            concat(
              concat(
                _Array_flatMap(
                  (v: WasmVariant) =>
                    concat(
                      [baseType],
                      _Array_flatMap(
                        (c: Ctor) =>
                          _Option_mapOr(
                            [] as number[][],
                            (x: WasmCtor) => [ctorType(x)],
                            _Map_get(ctorKey(v, c), ctors),
                          ),
                        v.ctors,
                      ),
                    ),
                  variants,
                ),
                map(
                  (kr: [string, WasmRec]) =>
                    (([k, r]: [string, WasmRec]) => recType(k, r, muts))(kr),
                  recList,
                ),
              ),
              _Array_flatMap((a: WasmArrow) => [codeType(a), cloType(a)], arrowList),
            ),
            map(arrType, arrList),
          ),
          errs: concat(
            errs,
            _Array_flatMap(
              (nc: [string, Result<WasmCtor, HookErr[]>]) =>
                (([, r]: [string, Result<WasmCtor, HookErr[]>]) => errsOf(r))(nc),
              made,
            ),
          ),
          capped: length(errs) > 0,
          payloads: ctorTys,
          roots: roots,
          dicts: dicts,
        };
      })(
        (() => {
          let i: number = 0;
          let next: number = 0;
          let acc: [string, number][] = [] as [string, number][];
          while (true) {
            {
              const $loopMatch = _Array_get(i, variants);
              if ($loopMatch._tag === "Some") {
                const { value: v } = $loopMatch;
                const $recur0: number = i + 1;
                const $recur1: number = next + 1 + length(v.ctors);
                const $recur2: [string, number][] = _Array_prepend(_tuple(v.key, next), acc);
                i = $recur0;
                next = $recur1;
                acc = $recur2;
                continue;
              }
              if ($loopMatch._tag === "None") {
                return _tuple(_Array_reverse(acc), next);
              }
              throw new Error("non-exhaustive match");
            }
          }
        })(),
      );
    })(
      (() => {
        let $insts: WasmVariant[] = firstInsts;
        let $keys: Map<string, number> = keys0;
        const $acc: WasmVariant[] = [] as WasmVariant[];
        while (true) {
          const insts = $insts,
            keys = $keys,
            acc = $acc;
          {
            const fresh: WasmVariant[] = _Array_dedupeBy(
              (v: WasmVariant) => v.key,
              filter((v: WasmVariant) => !_Map_has(v.key, keys), insts),
            );
            if (length(fresh) === 0 || length(acc) > maxVariantInsts) {
              return _tuple(acc, false);
            } else {
              if (_Option_isSome(_Array_find(isNest, fresh))) {
                return _tuple(concat(acc, fresh), false);
              } else {
                {
                  const next: Ty[] = _Array_flatMap(payloadsOf, fresh);
                  if (_Option_isSome(_Array_find((t: Ty) => tyBudget(t, maxTyNodes) < 1, next))) {
                    return _tuple(concat(acc, fresh), true);
                  } else {
                    {
                      const keys2: Map<string, number> = keySet(
                        concat(
                          _Map_keys(keys),
                          map((v: WasmVariant) => v.key, fresh),
                        ),
                      );
                      const $recur0: WasmVariant[] = _Array_flatMap(
                        (t: Ty) => instsIn(t, gens, keys2),
                        next,
                      );
                      const $recur1: Map<string, number> = keys2;
                      for (const $item of fresh) $acc.push($item);
                      $insts = $recur0;
                      $keys = $recur1;
                      continue;
                    }
                  }
                }
              }
            }
          }
        }
      })(),
    );
  },
);
const recOfArrowIn = (arrows: Map<number, WasmArrow>, rep: WasmRep): Option<WasmArrow> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, arrows);
    }
    default: {
      return None as Option<WasmArrow>;
    }
  }
};
/**
 * The definition of a function that the emitter derives from struct type `i`.
 */
export const structFn: <A, B>(
  prefix: string,
  tys: { names: Map<A, string> } & B,
  i: A,
  ty: number[],
  body: number[],
) => { name: string; sig: WasmFnTy; body: number[] } = _curry(
  5,
  <A, B>(
    prefix: string,
    tys: { names: Map<A, string> } & B,
    i: A,
    ty: number[],
    body: number[],
  ) => ({
    name: `${prefix}@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
    sig: OwnTy(ty),
    body: body,
  }),
);
