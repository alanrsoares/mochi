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
  recs: [string, [string, Ty, boolean][]][];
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

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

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
  _Array_some,
  _Array_sort,
  _Array_sortBy,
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
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _Str_length,
  _built,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  lt,
  map,
  reduce,
  show,
  sub,
} from "@mochi-lang/compiler/runtime";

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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
        const { rest } = $loopMatch;
        row = rest;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowEmpty") {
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
      return map((f: [string, Ty, boolean]) => {
        const [, t, ,] = f;
        return t;
      }, rowAll(row));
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
      const ls: string[] = map((f: [string, Ty, boolean]) => {
        const [l, , o] = f;
        return `${show(_Str_length(l))}:${l}${o ? "?" : "!"}`;
      }, rowAll(row));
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
  const none: WasmOwn = {
    stamp: 0,
    key: None,
    recs: [],
    arrows: [],
    arrs: [],
    insts: [],
    bareGen: false,
  };
  const kk: (a: number) => Option<string> = (i: number) =>
    _Option_flatMap((k: Option<string>) => k, _Array_get(i, kks));
  const $match = w;
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "number" &&
    $match.args.length === 0
  ) {
    return { ...none, key: Some("number") as Option<string> };
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "bool" &&
    $match.args.length === 0
  ) {
    return { ...none, key: Some("bool") as Option<string> };
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "string" &&
    $match.args.length === 0
  ) {
    return { ...none, key: Some("string") as Option<string> };
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "unit" &&
    $match.args.length === 0
  ) {
    return { ...none, key: Some("unit") as Option<string> };
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length === 0) {
    const { name } = $match as Extract<Ty, { _tag: "TyCon" }>;
    if (_Map_has(name, gens)) {
      return { ...none, bareGen: true };
    }
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length === 0) {
    const { name } = $match as Extract<Ty, { _tag: "TyCon" }>;
    if (_Map_has(name, bases)) {
      return { ...none, key: Some(name) as Option<string> };
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Array" &&
    $match.args.length === 1
  ) {
    const {
      args: [t],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    const key: Option<string> = _Option_map((k: string) => `[${k}]`, kk(0));
    return { ...none, key: key, arrs: keyed(key, (k: string) => _tuple(k, t)) };
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.name === "tuple") {
    const { args: ts } = $match;
    const key: Option<string> = recKey(
      map((ik: [number, Option<string>]) => {
        const [i, k] = ik;
        return _tuple(show(i), k);
      }, indexed(kks)),
    );
    return {
      ...none,
      key: key,
      recs: keyed(key, (k: string) =>
        _tuple(
          k,
          map((lt: [string, Ty]) => {
            const [l, t] = lt;
            return _tuple(l, t, false);
          }, tupleFields(ts)),
        ),
      ),
    };
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length >= 1) {
    const { name } = $match as Extract<Ty, { _tag: "TyCon" }>;
    const key: Option<string> = _Option_flatMap(
      (k: string) =>
        _Map_has(k, bases) || _Map_has(name, bases)
          ? (Some(k) as Option<string>)
          : (None as Option<string>),
      _Option_map((ks: string[]) => `${name}<${_Str_join(",", ks)}>`, allSome(kks)),
    );
    return {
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
    };
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    const fs: [string, Ty, boolean][] = rowAll(row);
    const key: Option<string> = rowClosed(row)
      ? recKey(
          map((ifs: [number, [string, Ty, boolean]]) => {
            const [i, f] = ifs;
            const [l, , o] = f;
            return _tuple(o ? `${l}?` : l, kk(i));
          }, indexed(fs)),
        )
      : (None as Option<string>);
    return { ...none, key: key, recs: keyed(key, (k: string) => _tuple(k, fs)) };
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    const $match$ = _tuple(kk(0), kk(1));
    if (
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "Some" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "Some"
    ) {
      const [{ value: ka }, { value: kb }] = $match$ as [
        Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
        Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
      ];
      const k: string = `(${ka}->${kb})`;
      return {
        ...none,
        key: Some(k) as Option<string>,
        arrows: [{ key: k, from: a, to: b, fromKey: ka, toKey: kb }],
      };
    }
    return none;
  }
  return none;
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
    if (Number.isInteger(i) && i >= 0 && i < ts.length) {
      {
        const $loopMatch = ts[i];
        {
          const t = $loopMatch;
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
      }
    } else {
      return { ids: ids, st: st };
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
  recs: [string, [string, Ty, boolean][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
  insts: WasmVariant[];
  bareGen: boolean;
} => {
  const st0: WasmIntern = {
    seen: _Map_fromEntries([] as [string, number][]),
    ids: _Map_fromEntries([] as [string, number][]),
    owns: _Map_fromEntries([] as [number, WasmOwn][]),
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
      bareGen: _Array_some((o: WasmOwn) => o.bareGen, owns),
    };
  })(
    (() => {
      let i: number = 0;
      let st: WasmIntern = st0;
      const roots: Map<number, number> = _Map_fromEntries([] as [number, number][]);
      while (true) {
        if (Number.isInteger(i) && i >= 0 && i < types.length) {
          {
            const $loopMatch = types[i];
            {
              const t = $loopMatch;
              {
                const r: WasmInterned = internTy(t, gens, bases, st);
                const $recur0: number = i + 1;
                const $recur1: WasmIntern = r.st;
                roots.set(i, r.id);
                i = $recur0;
                st = $recur1;
                continue;
              }
            }
          }
        } else {
          return _tuple(_built(roots), st);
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
    recs: [string, [string, Ty, boolean][]][];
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
  recs: [string, [string, Ty, boolean][]][];
  arrows: WasmFnShape[];
  arrs: [string, Ty][];
} => {
  const s: {
    keyAt: (a: Ty) => Option<string>;
    keys: Option<string>[];
    recs: [string, [string, Ty, boolean][]][];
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
    recs: [string, [string, Ty, boolean][]][];
    arrows: WasmFnShape[];
    arrs: [string, Ty][];
  }
> = _curry(2, scanTy$);
const sigOf$ = (ty: Ty, arity: number, bases: Map<string, number>): Option<WasmSig> => {
  if (arity === 0) {
    return _Option_map(
      (result: WasmRep) => ({ params: [] as WasmRep[], result: result }),
      repOf(ty, bases),
    );
  } else {
    const $match = ty;
    switch ($match._tag) {
      case "TyFn": {
        const { from, to } = $match;
        return _Option_flatMap(
          (r: WasmRep) =>
            _Option_map(
              (s: WasmSig) => ({ ...s, params: concat([r], s.params) }),
              sigOf$(to, arity - 1, bases),
            ),
          repOf(from, bases),
        );
      }
      default: {
        return None as Option<WasmSig>;
      }
    }
  }
};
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
          if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
            const { value: a } = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1: Option<WasmRep> = Some(a.result) as Option<WasmRep>;
            acc.push(a);
            i = $recur0;
            rep = $recur1;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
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
const paramTys$ = (ty: Ty, n: number): Option<Ty[]> => {
  if (n === 0) {
    return Some([] as Ty[]) as Option<Ty[]>;
  } else {
    const $match = ty;
    switch ($match._tag) {
      case "TyFn": {
        const { from: a, to: b } = $match;
        return _Option_map((ps: Ty[]) => concat([a], ps), paramTys$(b, n - 1));
      }
      default: {
        return None as Option<Ty[]>;
      }
    }
  }
};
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
      map((jf: [number, WasmRep]) => {
        const [j, f] = jf;
        const l: string = _Option_unwrapOr("", _Array_get(j, r.labels));
        return concat(valType(f), [_Set_has(`${k}.${l}`, muts) || (isColl(r) && j === 0) ? 1 : 0]);
      }, indexed(r.fields)),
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
        typeof _v === "object" && _v._tag === "RRef"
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
        if (typeof $loopMatch === "object" && $loopMatch._tag === "TyCon") {
          const { args: xs } = $loopMatch;
          return reduce(
            _curry(2, (b: number, x: Ty) => tyBudget(x, b)),
            budget - 1,
            xs,
          );
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "TyFn") {
          const { from: a, to: b } = $loopMatch;
          const $recur0 = b;
          const $recur1 = tyBudget(a, budget - 1);
          ty = $recur0;
          budget = $recur1;
          continue;
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "TyRecord") {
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
        if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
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
const conKey = (name: string, ks: Option<string>[], bases: Map<string, number>): Option<string> => {
  const $match = ks;
  if ($match.length === 0) {
    if (_Array_contains(name, ["number", "bool", "string", "unit"]) || _Map_has(name, bases)) {
      return Some(name) as Option<string>;
    }
  }
  {
    if (name === "tuple") {
      return recKey(
        map((ik: [number, Option<string>]) => {
          const [i, k] = ik;
          return _tuple(show(i), k);
        }, indexed(ks)),
      );
    }
  }
  if ($match.length === 1) {
    const [k] = $match;
    if (name === "Array") {
      return _Option_map((k: string) => `[${k}]`, k);
    }
  }
  if ($match.length === 0) {
    return None as Option<string>;
  }
  return _Option_flatMap(
    (k: string) =>
      _Map_has(k, bases) || _Map_has(name, bases)
        ? (Some(k) as Option<string>)
        : (None as Option<string>),
    _Option_map((ks: string[]) => `${name}<${_Str_join(",", ks)}>`, allSome(ks)),
  );
};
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
      const g: Option<WasmGeneric> = _Map_get(name, gens);
      const keep: boolean = need || _Option_isSome(g);
      const ws: [Option<string>, WasmVariant[]][] = map(
        (a: Ty) => instsWalk$(a, keep, gens, keys),
        xs,
      );
      const key: Option<string> = keep
        ? conKey(
            name,
            map((w: [Option<string>, WasmVariant[]]) => {
              const [k, ,] = w;
              return k;
            }, ws),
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
          _Array_flatMap((w: [Option<string>, WasmVariant[]]) => {
            const [, vs] = w;
            return vs;
          }, ws),
        ),
      );
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      const [ka, va] = instsWalk$(a, need, gens, keys);
      const [kb, vb] = instsWalk$(b, need, gens, keys);
      const key: Option<string> = ((_v) =>
        typeof _v[0] === "object" &&
        _v[0]._tag === "Some" &&
        typeof _v[1] === "object" &&
        _v[1]._tag === "Some"
          ? (([{ value: x }, { value: y }]) => Some(`(${x}->${y})`) as Option<string>)(
              _v as [
                Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
                Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
              ],
            )
          : (None as Option<string>))(_tuple(ka, kb));
      return _tuple(key, concat(va, vb));
    }
    case "TyRecord": {
      const { row } = $match;
      const fs: [string, Ty, boolean][] = rowAll(row);
      const ws: [Option<string>, WasmVariant[]][] = map((f: [string, Ty, boolean]) => {
        const [, t, ,] = f;
        return instsWalk$(t, need, gens, keys);
      }, fs);
      const key: Option<string> =
        need && rowClosed(row)
          ? recKey(
              map((ifs: [number, [string, Ty, boolean]]) => {
                const [i, f] = ifs;
                const [l, , o] = f;
                return _tuple(
                  o ? `${l}?` : l,
                  _Option_flatMap(
                    (w: [Option<string>, WasmVariant[]]) => {
                      const [k, ,] = w;
                      return k;
                    },
                    _Array_get(i, ws),
                  ),
                );
              }, indexed(fs)),
            )
          : (None as Option<string>);
      return _tuple(
        key,
        _Array_flatMap((w: [Option<string>, WasmVariant[]]) => {
          const [, vs] = w;
          return vs;
        }, ws),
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
): WasmVariant[] => {
  const [, vs] = instsWalk$(ty, false, gens, keys);
  return vs;
};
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
  _Array_some(
    (c: Ctor) =>
      _Option_exists(
        (sc: Scheme) => {
          const n: number = length(c.fields);
          const $match = _tuple(paramTys$(sc.ty, n), dropParams(sc.ty, n));
          if (
            typeof $match[0] === "object" &&
            $match[0]._tag === "Some" &&
            typeof $match[1] === "object" &&
            $match[1]._tag === "Some" &&
            typeof $match[1].value === "object" &&
            $match[1].value._tag === "TyCon"
          ) {
            const [
              { value: ps },
              {
                value: { args },
              },
            ] = $match as [
              Extract<[Option<Ty[]>, Option<Ty>][0], { _tag: "Some" }>,
              Extract<[Option<Ty[]>, Option<Ty>][1], { _tag: "Some" }> & {
                value: Extract<
                  Extract<[Option<Ty[]>, Option<Ty>][1], { _tag: "Some" }>["value"],
                  { _tag: "TyCon" }
                >;
              },
            ];
            return _Array_some((p: Ty) => mentionsAt(name, args, p), ps);
          }
          return false;
        },
        _Map_get(c.name, g.env),
      ),
    g.ctors,
  );
const mentionsAt = (name: string, args: Ty[], t: Ty): boolean => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args: xs } = $match;
      return (n === name && !eq(xs, args)) || _Array_some((x: Ty) => mentionsAt(name, args, x), xs);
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
  payloadAt: Map<number, Ty[]>;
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
    const plain: WasmVariant[] = _Array_flatMap((s: Stmt) => {
      const $match = s;
      if (
        typeof $match === "object" &&
        $match._tag === "SType" &&
        $match.params.length === 0 &&
        typeof $match.alias === "object" &&
        $match.alias._tag === "None" &&
        typeof $match.aliasType === "object" &&
        $match.aliasType._tag === "None"
      ) {
        const { name, ctors } = $match as Extract<Stmt, { _tag: "SType" }> & {
          alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
          aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
        };
        return [{ key: name, ctors: ctors, inst: None as Option<Ty>, env: env }];
      }
      return [] as WasmVariant[];
    }, stmts);
    const gens: Map<string, WasmGeneric> = _Map_fromEntries(
      concat(
        concat(
          _Array_flatMap((s: Stmt) => {
            const $match = s;
            if (
              typeof $match === "object" &&
              $match._tag === "SType" &&
              $match.params.length >= 1 &&
              typeof $match.alias === "object" &&
              $match.alias._tag === "None" &&
              typeof $match.aliasType === "object" &&
              $match.aliasType._tag === "None"
            ) {
              const {
                name,
                ctors,
                span: sp,
              } = $match as Extract<Stmt, { _tag: "SType" }> & {
                alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
              };
              return [_tuple(name, { ctors: ctors, span: sp, env: env })];
            }
            return [] as [string, WasmGeneric][];
          }, stmts),
          map(
            (d: { name: string; ctors: Ctor[]; params: string[] }) =>
              _tuple(d.name, { ctors: d.ctors, span: { start: 0, end: 0 }, env: builtinEnv }),
            builtinDeclsFor(stmts),
          ),
        ),
        _Array_flatMap((s: Stmt) => {
          const $match = s;
          if (
            typeof $match === "object" &&
            $match._tag === "SType" &&
            $match.params.length >= 1 &&
            typeof $match.alias === "object" &&
            $match.alias._tag === "None" &&
            typeof $match.aliasType === "object" &&
            $match.aliasType._tag === "None"
          ) {
            const {
              name,
              ctors,
              span: sp,
            } = $match as Extract<Stmt, { _tag: "SType" }> & {
              alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
              aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
            };
            return [_tuple(name, { ctors: ctors, span: sp, env: builtinEnv })];
          }
          return [] as [string, WasmGeneric][];
        }, libStmts),
      ),
    );
    const nests: Set<string> = _Set_fromArray(
      filter(
        (n: string) => _Option_exists((g: WasmGeneric) => nestsItself(n, g), _Map_get(n, gens)),
        _Map_keys(gens),
      ),
    );
    const isNest: (a: WasmVariant) => boolean = (v: WasmVariant) => {
      const $match = v.inst;
      if (
        typeof $match === "object" &&
        $match._tag === "Some" &&
        typeof $match.value === "object" &&
        $match.value._tag === "TyCon"
      ) {
        const {
          value: { name: n },
        } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
        };
        return _Set_has(n, nests);
      }
      return false;
    };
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
      recs: [string, [string, Ty, boolean][]][];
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
    const [found, grew] = (() => {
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
            if (_Array_some(isNest, fresh)) {
              return _tuple(concat(acc, fresh), false);
            } else {
              {
                const next: Ty[] = _Array_flatMap(payloadsOf, fresh);
                if (_Array_some((t: Ty) => tyBudget(t, maxTyNodes) < 1, next)) {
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
    })();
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
    const variants: WasmVariant[] = concat(plain, length(errs) > 0 ? ([] as WasmVariant[]) : found);
    const [ventries, count] = (() => {
      let i: number = 0;
      let next: number = 0;
      let acc: [string, number][] = [] as [string, number][];
      while (true) {
        if (Number.isInteger(i) && i >= 0 && i < variants.length) {
          {
            const $loopMatch = variants[i];
            {
              const v = $loopMatch;
              const $recur0: number = i + 1;
              const $recur1: number = next + 1 + length(v.ctors);
              const $recur2: [string, number][] = _Array_prepend(_tuple(v.key, next), acc);
              i = $recur0;
              next = $recur1;
              acc = $recur2;
              continue;
            }
          }
        } else {
          return _tuple(_Array_reverse(acc), next);
        }
      }
    })();
    const vbases: Map<string, number> = _Map_fromEntries(ventries);
    const ctorTys: Ty[] = _Array_flatMap((v: WasmVariant) => payloadsOf(v), variants);
    const noGens: Map<string, WasmGeneric> = _Map_fromEntries([]);
    const scans: {
      keyAt: (a: Ty) => Option<string>;
      keys: Option<string>[];
      recs: [string, [string, Ty, boolean][]][];
      arrows: WasmFnShape[];
      arrs: [string, Ty][];
      insts: WasmVariant[];
      bareGen: boolean;
    }[] = [
      bare || length(errs) > 0 ? scanAll$(types, noGens, vbases) : first,
      scanAll$(ctorTys, noGens, vbases),
    ];
    const shapes: [string, [string, Ty, boolean][]][] = _Array_dedupeBy(
      (kf: [string, [string, Ty, boolean][]]) => {
        const [k, ,] = kf;
        return k;
      },
      _Array_flatMap(
        (s: {
          recs: [string, [string, Ty, boolean][]][];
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
          recs: [string, [string, Ty, boolean][]][];
          arrs: [string, Ty][];
          insts: WasmVariant[];
          bareGen: boolean;
        }) => s.arrows,
        scans,
      ),
    );
    const arrShapes: [string, Ty][] = _Array_dedupeBy(
      (kt: [string, Ty]) => {
        const [k, ,] = kt;
        return k;
      },
      _Array_flatMap(
        (s: {
          arrs: [string, Ty][];
          keyAt: (a: Ty) => Option<string>;
          keys: Option<string>[];
          recs: [string, [string, Ty, boolean][]][];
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
            map((ik: [number, [string, [string, Ty, boolean][]]]) => {
              const [i, kf] = ik;
              const [k, ,] = kf;
              return _tuple(k, count + i);
            }, indexed(shapes)),
          ),
          map((ia: [number, WasmFnShape]) => {
            const [i, a] = ia;
            return _tuple(a.key, fnBase + 2 * i + 1);
          }, indexed(fnShapes)),
        ),
        map((ik: [number, [string, Ty]]) => {
          const [i, kt] = ik;
          const [k, ,] = kt;
          return _tuple(k, arrBase + i);
        }, indexed(arrShapes)),
      ),
    );
    const roots: number[] = _Array_flatMap(
      (key: Option<string>) => {
        const $match = _Option_flatMap((k: string) => repOfKey(k, bases), key);
        if (
          typeof $match === "object" &&
          $match._tag === "Some" &&
          typeof $match.value === "object" &&
          $match.value._tag === "RRef"
        ) {
          const {
            value: { base: i },
          } = $match as Extract<Option<WasmRep>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
          };
          return [i];
        }
        return [] as number[];
      },
      _Option_mapOr(
        [] as Option<string>[],
        (s: {
          keys: Option<string>[];
          keyAt: (a: Ty) => Option<string>;
          recs: [string, [string, Ty, boolean][]][];
          arrows: WasmFnShape[];
          arrs: [string, Ty][];
          insts: WasmVariant[];
          bareGen: boolean;
        }) => s.keys,
        _Array_head(scans),
      ),
    );
    const arrList: WasmArr[] = map((ik: [number, [string, Ty]]) => {
      const [i, kt] = ik;
      const [, t] = kt;
      return { idx: arrBase + i, elem: _Option_unwrapOr(RNever as WasmRep, repOf(t, bases)) };
    }, indexed(arrShapes));
    const arrowList: WasmArrow[] = map((ia: [number, WasmFnShape]) => {
      const [i, a] = ia;
      return {
        clo: fnBase + 2 * i + 1,
        code: fnBase + 2 * i,
        param: _Option_unwrapOr(RNever as WasmRep, repOfKey(a.fromKey, bases)),
        result: _Option_unwrapOr(RNever as WasmRep, repOfKey(a.toKey, bases)),
      };
    }, indexed(fnShapes));
    const muts: Set<string> = _Set_fromArray(
      _Array_flatMap((st: Stmt) => {
        const $match = st;
        switch ($match._tag) {
          case "SExtern": {
            const { name, module: modName } = $match;
            const $match$ = conventionOf(modName);
            if (
              typeof $match$ === "object" &&
              $match$._tag === "Some" &&
              $match$.value.word === "set"
            ) {
              const {
                value: { target },
              } = $match$ as Extract<Option<{ word: string; target: string }>, { _tag: "Some" }>;
              const $match$$ = _Option_flatMap(
                _Array_head,
                _Option_flatMap((sc: Scheme) => paramTys$(sc.ty, 1), _Map_get(name, env)),
              );
              switch ($match$$._tag) {
                case "Some": {
                  const { value: t } = $match$$;
                  const $match$$$ = tyKey(t, bases);
                  switch ($match$$$._tag) {
                    case "Some": {
                      const { value: k } = $match$$$;
                      return [`${k}.${target}`];
                    }
                    case "None": {
                      return _Array_flatMap((kf: [string, [string, Ty, boolean][]]) => {
                        const [k, fs] = kf;
                        return _Array_some((lto: [string, Ty, boolean]) => {
                          const [l, , ,] = lto;
                          return l === target;
                        }, fs)
                          ? [`${k}.${target}`]
                          : ([] as string[]);
                      }, shapes);
                    }
                    default: {
                      throw new Error("non-exhaustive match");
                    }
                  }
                }
                case "None": {
                  return [] as string[];
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }
            return [] as string[];
          }
          default: {
            return [] as string[];
          }
        }
      }, stmts),
    );
    const recList: [string, WasmRec][] = map((ik: [number, [string, [string, Ty, boolean][]]]) => {
      const [i, kf] = ik;
      const [k, fs] = kf;
      const labels: string[] = _Array_sort(
        map((lto: [string, Ty, boolean]) => {
          const [l, , ,] = lto;
          return l;
        }, fs),
      );
      return _tuple(k, {
        idx: count + i,
        ord: false,
        opts: _Array_flatMap((lto: [string, Ty, boolean]) => {
          const [l, , o] = lto;
          return o ? [l] : ([] as string[]);
        }, fs),
        labels: labels,
        fields: _Array_flatMap(
          (l: string) =>
            _Option_mapOr(
              [] as WasmRep[],
              (r: WasmRep) => [r],
              _Option_flatMap(
                (lto: [string, Ty, boolean]) => {
                  const [, t, ,] = lto;
                  return repOf(t, bases);
                },
                _Array_find((lto: [string, Ty, boolean]) => {
                  const [m, , ,] = lto;
                  return m === l;
                }, fs),
              ),
            ),
          labels,
        ),
      });
    }, indexed(shapes));
    const made: [string, Result<WasmCtor, HookErr[]>][] = _Array_flatMap((v: WasmVariant) => {
      const base: number = _Option_unwrapOr(0, _Map_get(v.key, bases));
      return map((tc: [number, Ctor]) => {
        const [tag, c] = tc;
        return _tuple(
          ctorKey(v, c),
          ctorOf(c, tag, base, length(v.ctors), payloadOf(c, v.inst, v.env), bases),
        );
      }, indexed(v.ctors));
    }, variants);
    return ((ctors: Map<string, WasmCtor>) => ({
      ctors: ctors,
      byBase: _Map_fromEntries(
        _Array_flatMap((v: WasmVariant) => {
          const cs: WasmCtor[] = _Array_flatMap(
            (c: Ctor) =>
              _Option_mapOr([] as WasmCtor[], (x: WasmCtor) => [x], _Map_get(ctorKey(v, c), ctors)),
            v.ctors,
          );
          const $match = _tuple(_Map_get(v.key, bases), _Array_head(cs));
          if (
            typeof $match[0] === "object" &&
            $match[0]._tag === "Some" &&
            typeof $match[1] === "object" &&
            $match[1]._tag === "Some"
          ) {
            const [{ value: b }] = $match as [
              Extract<[Option<number>, Option<WasmCtor>][0], { _tag: "Some" }>,
              Extract<[Option<number>, Option<WasmCtor>][1], { _tag: "Some" }>,
            ];
            return [_tuple(b, cs)];
          }
          return [] as [number, WasmCtor[]][];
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
              recs: [string, [string, Ty, boolean][]][];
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
            map((kr: [string, WasmRec]) => {
              const [k, r] = kr;
              return recType(k, r, muts);
            }, recList),
          ),
          _Array_flatMap((a: WasmArrow) => [codeType(a), cloType(a)], arrowList),
        ),
        map(arrType, arrList),
      ),
      errs: concat(
        errs,
        _Array_flatMap((nc: [string, Result<WasmCtor, HookErr[]>]) => {
          const [, r] = nc;
          return errsOf(r);
        }, made),
      ),
      capped: length(errs) > 0,
      payloads: ctorTys,
      payloadAt: _Map_fromEntries(
        _Array_flatMap(
          (v: WasmVariant) =>
            _Option_mapOr(
              [] as [number, Ty[]][],
              (i: number) => [_tuple(i, payloadsOf(v))],
              _Map_get(v.key, bases),
            ),
          variants,
        ),
      ),
      roots: roots,
      dicts: dicts,
    }))(
      _Map_fromEntries(
        _Array_flatMap((nc: [string, Result<WasmCtor, HookErr[]>]) => {
          const [name, r] = nc;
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
        }, made),
      ),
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
