import type { Row, Ty } from "../infer/types";
import type { WasmRec, WasmRep } from "./code";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_find,
  _Array_flatMap,
  _Array_prepend,
  _Array_sort,
  _Array_sortBy,
  _List_concat,
  _Map_get,
  _Map_has,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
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
  _tuple,
  compare,
  concat,
  eq,
  length,
  lt,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Code from "./code";
import { listTy } from "./arrays";
import { RF64, RI32, RUnit, RStr, RRef, RNever, indexed } from "./code";
const optTy$ = (t: Ty, o: boolean): Ty => (o ? Types.TyCon("Option", [t]) : t);
export const optTy: _Curry<[t: Ty, o: boolean], Ty> = _curry(2, optTy$);
const optFields: (row: Row) => Option<[string, Ty, boolean][]> = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return Some([] as [string, Ty, boolean][]) as Option<[string, Ty, boolean][]>;
    }
    case "RowExtend": {
      const { label, fieldType: ty, optional: o, rest } = $match;
      return _Option_map(
        (fs: [string, Ty, boolean][]) => concat([_tuple(label, optTy$(ty, o), o)], fs),
        optFields(rest),
      );
    }
    default: {
      return None as Option<[string, Ty, boolean][]>;
    }
  }
};
export const allSome: <A>(os: Option<A>[]) => Option<A[]> = <A>(os: Option<A>[]) => {
  const xs = _Array_flatMap((o: Option<A>) => _Option_mapOr([] as A[], (x: A) => [x], o), os);
  return length(xs) === length(os) ? (Some(xs) as Option<A[]>) : None;
};
export const setLabel: string = "#set";
export const mapLabel: string = "#map";
const collRec = (label: string, elem: Ty, key: Ty): Ty => {
  const ext: (a: string, b: Ty, c: Row) => Row = _curry(3, (l: string, t: Ty, rest: Row) =>
    Types.RowExtend(l, t, false, rest),
  );
  return Types.TyRecord(
    ext(
      label,
      Types.TyCon("Array", [elem]),
      ext(
        `${label}Count`,
        Types.tPrim("number"),
        ext(
          `${label}Fill`,
          Types.tPrim("number"),
          ext(
            `${label}Idx`,
            Types.TyCon(hamtTy, [key]),
            ext(`${label}Log`, Types.TyCon("Array", [Types.TyCon(logTy, [elem])]), Types.RowEmpty),
          ),
        ),
      ),
    ),
  );
};
const collLabels: (label: string) => string[] = (label: string) => [
  label,
  `${label}Count`,
  `${label}Fill`,
  `${label}Idx`,
  `${label}Log`,
];
const unionBases: (ms: Ty[]) => Ty[] = (ms: Ty[]) => _Array_dedupe(map(Schemes.widenLits, ms));
export const tyRepr: (t: Ty) => string = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return `v${show(id)}`;
    }
    case "TyCon": {
      const { name, args } = $match;
      return `c${show(_Str_length(name))}:${name}(${_Str_join(",", map(tyRepr, args))})`;
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return `f(${tyRepr(a)},${tyRepr(b)})`;
    }
    case "TyRecord": {
      const { row } = $match;
      return `r(${rowRepr(row)})`;
    }
    case "TySingleton": {
      const { base, value } = $match;
      return `s${show(_Str_length(base))}:${base}${show(_Str_length(value))}:${value}`;
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return `u(${_Str_join(",", map(tyRepr, ms))})`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowRepr: (row: Row) => string = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return "e";
    }
    case "RowVar": {
      const { id } = $match;
      return `w${show(id)}`;
    }
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return `x${show(_Str_length(l))}:${l}${o ? "?" : "!"}${tyRepr(t)};${rowRepr(rest)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const distinctTys: (ts: Ty[]) => Ty[] = (ts: Ty[]) => _Array_dedupeBy(tyRepr, ts);
const hostTy: Ty = Types.TyCon("$host", [] as Ty[]);
export const jsUnion: (ms: Ty[]) => boolean = (ms: Ty[]) =>
  ((_v) =>
    _v.length === 1 && _v[0]._tag === "TyCon" && _v[0].name === "$host" && _v[0].args.length === 0
      ? true
      : ((bs) => length(bs) > 1)(_v))(unionBases(ms));
export const mixedMembers: (ty: Ty) => Ty[] = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyOneOf"
      ? (({ members: ms }) =>
          jsUnion(ms) ? concat(ms, _Array_flatMap(mixedMembers, ms)) : ([] as Ty[]))(_v)
      : _v._tag === "TyCon" && _v.name === "$host" && _v.args.length === 0
        ? [hostTy]
        : _v._tag === "TyCon"
          ? (({ args: ts }) => _Array_flatMap(mixedMembers, ts))(_v)
          : _v._tag === "TyFn"
            ? (({ from: a, to: b }) => concat(mixedMembers(a), mixedMembers(b)))(_v)
            : _v._tag === "TyRecord"
              ? (({ row }) =>
                  _Array_flatMap(
                    (f: [string, Ty, boolean]) =>
                      (([, t, ,]: [string, Ty, boolean]) => mixedMembers(t))(f),
                    rowAll(row),
                  ))(_v)
              : ([] as Ty[]))(ty);
export const widenLits: (ty: Ty) => Ty = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TySingleton"
      ? Schemes.widenLits(ty)
      : _v._tag === "TyCon" && _v.name === "$host" && _v.args.length === 0
        ? Types.TyCon("string", [] as Ty[])
        : _v._tag === "TyOneOf"
          ? (({ members: ms }) =>
              ((_v) =>
                _v.length === 1 ? (([w]) => widenLits(w))(_v) : Types.TyCon("string", [] as Ty[]))(
                unionBases(ms),
              ))(_v)
          : _v._tag === "TyCon" && _v.name === "Set" && _v.args.length === 1
            ? (({ args: [t] }) => collRec(setLabel, t, t))(_v as Extract<Ty, { _tag: "TyCon" }>)
            : _v._tag === "TyCon" && _v.name === "Map" && _v.args.length === 2
              ? (({ args: [k, v] }) => collRec(mapLabel, Types.TyCon("tuple", [k, v]), k))(
                  _v as Extract<Ty, { _tag: "TyCon" }>,
                )
              : _v._tag === "TyCon" && _v.name === "Dict" && _v.args.length === 1
                ? widenLits(aliasTys(ty))
                : _v._tag === "TyCon" && _v.name === "List" && _v.args.length === 1
                  ? aliasTys(ty)
                  : _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
                    ? aliasTys(ty)
                    : _v._tag === "TyCon" && _v.name === "Promise" && _v.args.length === 1
                      ? aliasTys(ty)
                      : _v._tag === "TyCon" && _v.name === "AbortSignal" && _v.args.length === 0
                        ? aliasTys(ty)
                        : ((t) => t)(_v))(ty);
/**
 * A type with each `Dict<v>` as `Map<string, v>` (ADR 0211): a `Dict` is a
 * `Map` with string keys, so it shares the `Map` struct, `==` and helpers.
 * Each `List<a>` is the helpers' variant `WasmList_<a>` (ADR 0212).
 * A `Task<a, e>` is a closure `string -> Result<a, e>`, and a `Promise` or
 * an `AbortSignal` a `string` (ADR 0215). shortcut: a JS value that is not
 * a string travels as an `externref` typed `string`; a program cannot reach
 * a string operation on it, since its own type stays opaque.
 */
export const aliasTys: (ty: Ty) => Ty = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
      ? (({ args: [a, e] }) =>
          Types.TyFn(Types.tPrim("string"), Types.TyCon("Result", [aliasTys(a), aliasTys(e)])))(
          _v as Extract<Ty, { _tag: "TyCon" }>,
        )
      : _v._tag === "TyCon" && _v.name === "Promise" && _v.args.length === 1
        ? Types.tPrim("string")
        : _v._tag === "TyCon" && _v.name === "AbortSignal" && _v.args.length === 0
          ? Types.tPrim("string")
          : _v._tag === "TyCon" && _v.name === "Dict" && _v.args.length === 1
            ? (({ args: [v] }) => Types.TyCon("Map", [Types.tPrim("string"), aliasTys(v)]))(
                _v as Extract<Ty, { _tag: "TyCon" }>,
              )
            : _v._tag === "TyCon" && _v.name === "List" && _v.args.length === 1
              ? (({ args: [a] }) => Types.TyCon(listTy, [aliasTys(a)]))(
                  _v as Extract<Ty, { _tag: "TyCon" }>,
                )
              : _v._tag === "TyCon"
                ? (({ name: n, args }) => Types.TyCon(n, map(aliasTys, args)))(_v)
                : _v._tag === "TyFn"
                  ? (({ from: a, to: b }) => Types.TyFn(aliasTys(a), aliasTys(b)))(_v)
                  : _v._tag === "TyRecord"
                    ? (({ row }) => Types.TyRecord(aliasRow(row)))(_v)
                    : _v._tag === "TyOneOf"
                      ? (({ members: ms }) => Types.TyOneOf(map(aliasTys, ms)))(_v)
                      : ((t) => t)(_v))(ty);
const opaqueTys$ = (names: Set<string>, ty: Ty): Ty =>
  ((_v) =>
    _v._tag === "TyCon" &&
    _v.args.length === 0 &&
    (({ name: n }) => _Set_has(n, names))(_v as Extract<Ty, { _tag: "TyCon" }>)
      ? (({ name: n }) => hostTy)(_v as Extract<Ty, { _tag: "TyCon" }>)
      : _v._tag === "TyCon"
        ? (({ name: n, args }) =>
            Types.TyCon(
              n,
              map((a: Ty) => opaqueTys$(names, a), args),
            ))(_v)
        : _v._tag === "TyFn"
          ? (({ from: a, to: b }) => Types.TyFn(opaqueTys$(names, a), opaqueTys$(names, b)))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => Types.TyRecord(opaqueRow(names, row)))(_v)
            : _v._tag === "TyOneOf"
              ? (({ members: ms }) => Types.TyOneOf(map((m: Ty) => opaqueTys$(names, m), ms)))(_v)
              : ((t) => t)(_v))(ty);
/**
 * A type with each name in `names`, an `extern type` (ADR 0216), as
 * `hostTy`: a host value travels as an `externref`, as a string does, and
 * its `==`, `compare` and `show` run the runtime's (ADR 0219).
 */
export const opaqueTys: _Curry<[names: Set<string>, ty: Ty], Ty> = _curry(2, opaqueTys$);
const opaqueRow = (names: Set<string>, row: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return Types.RowExtend(l, opaqueTys$(names, t), o, opaqueRow(names, rest));
    }
    default: {
      const r = $match;
      return r;
    }
  }
};
const mentions$ = (names: Set<string>, ty: Ty): boolean => {
  const $match = ty;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return _Set_has(n, names) || mentionsAny(names, args);
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return mentions$(names, a) || mentions$(names, b);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowMentions(names, row);
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return mentionsAny(names, ms);
    }
    default: {
      return false;
    }
  }
};
export const mentions: _Curry<[names: Set<string>, ty: Ty], boolean> = _curry(2, mentions$);
const mentionsAny = (names: Set<string>, ts: Ty[]): boolean =>
  ((_v) =>
    _v.length === 0 ? false : _Option_isSome(_Array_find((t: Ty) => mentions$(names, t), ts)))(ts);
const rowMentions = (names: Set<string>, row: Row): boolean => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return mentions$(names, t) || rowMentions(names, rest);
    }
    default: {
      return false;
    }
  }
};
export const aliasNames = ["Task", "Promise", "AbortSignal", "Dict", "List"];
const aliasRow: (row: Row) => Row = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return Types.RowExtend(l, aliasTys(t), o, aliasRow(rest));
    }
    default: {
      const r = $match;
      return r;
    }
  }
};
export const recKey: (fields: [string, Option<string>][]) => Option<string> = (
  fields: [string, Option<string>][],
) => {
  const parts: string[] = _Array_flatMap(
    (lk: [string, Option<string>]) =>
      (([l, k]: [string, Option<string>]) =>
        _Option_mapOr([] as string[], (k: string) => [`${l}:${k}`], k))(lk),
    _Array_sortBy(
      (lk: [string, Option<string>]) => (([l, ,]: [string, Option<string>]) => l)(lk),
      fields,
    ),
  );
  return length(parts) === length(fields)
    ? (Some(`{${_Str_join(",", parts)}}`) as Option<string>)
    : (None as Option<string>);
};
export const tupleFields: <A>(ts: A[]) => [string, A][] = <A>(ts: A[]) =>
  map((it: [number, A]) => (([i, t]: [number, A]) => _tuple(show(i), t))(it), indexed(ts));
export const isTupleRec: (r: WasmRec) => boolean = (r: WasmRec) =>
  length(r.labels) > 0 &&
  eq(
    r.labels,
    _Array_sort(
      map((il: [number, string]) => (([i, ,]: [number, string]) => show(i))(il), indexed(r.labels)),
    ),
  );
const tyKey$ = (ty: Ty, bases: Map<string, number>): Option<string> =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? (Some("number") as Option<string>)
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? (Some("bool") as Option<string>)
        : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
          ? (Some("string") as Option<string>)
          : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
            ? (Some("unit") as Option<string>)
            : _v._tag === "TyCon" &&
                _v.args.length === 0 &&
                (({ name }) => _Map_has(name, bases))(_v as Extract<Ty, { _tag: "TyCon" }>)
              ? (({ name }) => Some(name) as Option<string>)(_v as Extract<Ty, { _tag: "TyCon" }>)
              : _v._tag === "TyCon" && _v.name === "Array" && _v.args.length === 1
                ? (({ args: [t] }) => _Option_map((k: string) => `[${k}]`, tyKey$(t, bases)))(
                    _v as Extract<Ty, { _tag: "TyCon" }>,
                  )
                : _v._tag === "TyCon" && _v.name === "tuple"
                  ? (({ args: ts }) =>
                      recKey(
                        map(
                          (lt: [string, Ty]) =>
                            (([l, t]: [string, Ty]) => _tuple(l, tyKey$(t, bases)))(lt),
                          tupleFields(ts),
                        ),
                      ))(_v)
                  : _v._tag === "TyCon" && _v.args.length >= 1
                    ? (({ name }) =>
                        _Option_flatMap(
                          (k: string) =>
                            _Map_has(k, bases) || _Map_has(name, bases)
                              ? (Some(k) as Option<string>)
                              : (None as Option<string>),
                          _Option_map(
                            (ks: string[]) => `${name}<${_Str_join(",", ks)}>`,
                            allSome(map((a: Ty) => tyKey$(a, bases), tyArgs(ty))),
                          ),
                        ))(_v as Extract<Ty, { _tag: "TyCon" }>)
                    : _v._tag === "TyRecord"
                      ? (({ row }) =>
                          _Option_flatMap(
                            (fs: [string, Ty, boolean][]) =>
                              recKey(
                                map(
                                  (lto: [string, Ty, boolean]) =>
                                    (([l, t, o]: [string, Ty, boolean]) =>
                                      _tuple(o ? `${l}?` : l, tyKey$(t, bases)))(lto),
                                  fs,
                                ),
                              ),
                            optFields(row),
                          ))(_v)
                      : _v._tag === "TyFn"
                        ? (({ from: a, to: b }) =>
                            ((_v) =>
                              _v[0]._tag === "Some" && _v[1]._tag === "Some"
                                ? (([{ value: ka }, { value: kb }]) =>
                                    Some(`(${ka}->${kb})`) as Option<string>)(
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
                                : (None as Option<string>))(
                              _tuple(tyKey$(a, bases), tyKey$(b, bases)),
                            ))(_v)
                        : (None as Option<string>))(widenLits(ty));
export const tyKey: _Curry<[ty: Ty, bases: Map<string, number>], Option<string>> = _curry(
  2,
  tyKey$,
);
const repKey$ = (rep: WasmRep, names: Map<number, string>): Option<string> => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return Some("number") as Option<string>;
    }
    case "RI32": {
      return Some("bool") as Option<string>;
    }
    case "RUnit": {
      return Some("unit") as Option<string>;
    }
    case "RStr": {
      return Some("string") as Option<string>;
    }
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, names);
    }
    case "RNever": {
      return None as Option<string>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const repKey: _Curry<[rep: WasmRep, names: Map<number, string>], Option<string>> = _curry(
  2,
  repKey$,
);
const tyArgs: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyCon": {
      const { args: xs } = $match;
      return xs;
    }
    default: {
      return [] as Ty[];
    }
  }
};
const repOf$ = (ty: Ty, bases: Map<string, number>): Option<WasmRep> =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? (Some(RI32 as WasmRep) as Option<WasmRep>)
        : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
          ? (Some(RStr as WasmRep) as Option<WasmRep>)
          : _v._tag === "TyCon" && _v.name === "unit" && _v.args.length === 0
            ? (Some(RUnit as WasmRep) as Option<WasmRep>)
            : _v._tag === "TyCon" && _v.args.length === 0
              ? (({ name }) => _Option_map((b: number) => RRef(b), _Map_get(name, bases)))(
                  _v as Extract<Ty, { _tag: "TyCon" }>,
                )
              : _v._tag === "TyCon" && _v.args.length >= 1
                ? _Option_map(
                    (b: number) => RRef(b),
                    _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
                  )
                : _v._tag === "TyRecord"
                  ? _Option_map(
                      (b: number) => RRef(b),
                      _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
                    )
                  : _v._tag === "TyFn"
                    ? _Option_map(
                        (b: number) => RRef(b),
                        _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
                      )
                    : (None as Option<WasmRep>))(widenLits(ty));
export const repOf: _Curry<[ty: Ty, bases: Map<string, number>], Option<WasmRep>> = _curry(
  2,
  repOf$,
);
const repOfKey$ = (key: string, bases: Map<string, number>): Option<WasmRep> =>
  ((_v) =>
    _v === "number"
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v === "bool"
        ? (Some(RI32 as WasmRep) as Option<WasmRep>)
        : _v === "string"
          ? (Some(RStr as WasmRep) as Option<WasmRep>)
          : _v === "unit"
            ? (Some(RUnit as WasmRep) as Option<WasmRep>)
            : ((k) => _Option_map((b: number) => RRef(b), _Map_get(k, bases)))(_v))(key);
export const repOfKey: _Curry<[key: string, bases: Map<string, number>], Option<WasmRep>> = _curry(
  2,
  repOfKey$,
);
export const rowAll: (row: Row) => [string, Ty, boolean][] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: ty, optional: o, rest } = $match;
      return _Array_prepend(_tuple(label, optTy$(ty, o), o), rowAll(rest));
    }
    default: {
      return [] as [string, Ty, boolean][];
    }
  }
};
export const isColl: (r: WasmRec) => boolean = (r: WasmRec) =>
  eq(r.labels, collLabels(setLabel)) || eq(r.labels, collLabels(mapLabel));
const hamtTy: string = "WasmHamt_";
const logTy: string = "WasmJ_";
export const resultOf: (ty: Ty) => Ty = (ty: Ty) => {
  while (true) {
    {
      const $loopMatch = ty;
      if ($loopMatch._tag === "TyFn") {
        const { to } = $loopMatch;
        ty = to;
        continue;
      }
      return ty;
    }
  }
};
