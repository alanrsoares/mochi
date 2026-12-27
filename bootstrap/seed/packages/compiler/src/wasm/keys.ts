import type { Row, Ty } from "../infer/types";
import type { WasmRec, WasmRep } from "./code";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_some,
  _Array_sort,
  _Array_sortBy,
  _Array_tail,
  _Map_get,
  _Map_has,
  _Option_flatMap,
  _Option_map,
  _Option_mapOr,
  _Set_has,
  _Str_join,
  _Str_length,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  lt,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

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
  const ext: (a: string, b: Ty, c: Row) => Row = (l: string, t: Ty, rest: Row) =>
    Types.RowExtend(l, t, false, rest);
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
      const $match$ = args;
      if ($match$.length === 0) {
        return `c${name}
`;
      }
      return `c${name}
(${_Str_join(",", map(tyRepr, args))})`;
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
      return `s${base}
${show(_Str_length(value))}:${value}`;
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
      return `${o ? "?" : "!"}${l}
${tyRepr(t)}${rowRepr(rest)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const distinctTys: (ts: Ty[]) => Ty[] = (ts: Ty[]) => _Array_dedupeBy(tyRepr, ts);
const hostTy: Ty = Types.TyCon("$host", [] as Ty[]);
export const jsUnion: (ms: Ty[]) => boolean = (ms: Ty[]) => {
  const $match = unionBases(ms);
  if (
    $match.length === 1 &&
    typeof $match[0] === "object" &&
    $match[0]._tag === "TyCon" &&
    $match[0].name === "$host" &&
    $match[0].args.length === 0
  ) {
    return true;
  }
  {
    const bs = $match;
    return length(bs) > 1;
  }
};
export const mixedMembers: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  if (typeof $match === "object" && $match._tag === "TyOneOf") {
    const { members: ms } = $match;
    return jsUnion(ms) ? concat(ms, _Array_flatMap(mixedMembers, ms)) : ([] as Ty[]);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "$host" &&
    $match.args.length === 0
  ) {
    return [hostTy];
  }
  if (typeof $match === "object" && $match._tag === "TyCon") {
    const { args: ts } = $match;
    return _Array_flatMap(mixedMembers, ts);
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    return concat(mixedMembers(a), mixedMembers(b));
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    return _Array_flatMap((f: [string, Ty, boolean]) => {
      const [, t, ,] = f;
      return mixedMembers(t);
    }, rowAll(row));
  }
  return [] as Ty[];
};
const typesIn: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members: ms } = $match;
      return [ty, ..._Array_flatMap(typesIn, ms)];
    }
    case "TyCon": {
      const { args: ts } = $match;
      return [ty, ..._Array_flatMap(typesIn, ts)];
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return [ty, ...concat(typesIn(a), typesIn(b))];
    }
    case "TyRecord": {
      const { row } = $match;
      return [
        ty,
        ..._Array_flatMap((f: [string, Ty, boolean]) => {
          const [, t, ,] = f;
          return typesIn(t);
        }, rowAll(row)),
      ];
    }
    default: {
      return [ty];
    }
  }
};
const isMixed: (ty: Ty) => boolean = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members: ms } = $match;
      return jsUnion(ms);
    }
    default: {
      return false;
    }
  }
};
const hasOptional: (ty: Ty) => boolean = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return _Array_some((f: [string, Ty, boolean]) => {
        const [, , opt] = f;
        return opt;
      }, rowAll(row));
    }
    default: {
      return false;
    }
  }
};
const meets = (a: Ty, b: Ty): boolean =>
  isMixed(a) ||
  isMixed(b) ||
  ((_v) =>
    typeof _v[0] === "object" &&
    _v[0]._tag === "TyCon" &&
    typeof _v[1] === "object" &&
    _v[1]._tag === "TyCon"
      ? (([{ name: m, args: xs }, { name: n, args: ys }]) =>
          m === n &&
          length(xs) === length(ys) &&
          _Array_every((ix: [number, Ty]) => {
            const [i, x] = ix;
            return _Option_mapOr(false, (y: Ty) => meets(x, y), _Array_get(i, ys));
          }, indexed(xs)))(
          _v as [Extract<[Ty, Ty][0], { _tag: "TyCon" }>, Extract<[Ty, Ty][1], { _tag: "TyCon" }>],
        )
      : typeof _v[0] === "object" &&
          _v[0]._tag === "TyFn" &&
          typeof _v[1] === "object" &&
          _v[1]._tag === "TyFn"
        ? (([{ from: p, to: q }, { from: r, to: s }]) => meets(p, r) && meets(q, s))(
            _v as [Extract<[Ty, Ty][0], { _tag: "TyFn" }>, Extract<[Ty, Ty][1], { _tag: "TyFn" }>],
          )
        : typeof _v[0] === "object" &&
            _v[0]._tag === "TyRecord" &&
            typeof _v[1] === "object" &&
            _v[1]._tag === "TyRecord"
          ? (([{ row: p }, { row: q }]) =>
              fieldsMeet(rowAll(p), rowAll(q)) && fieldsMeet(rowAll(q), rowAll(p)))(
              _v as [
                Extract<[Ty, Ty][0], { _tag: "TyRecord" }>,
                Extract<[Ty, Ty][1], { _tag: "TyRecord" }>,
              ],
            )
          : eq(widenLits(a), widenLits(b)))(_tuple(a, b));
const fieldsMeet = (xs: [string, Ty, boolean][], ys: [string, Ty, boolean][]): boolean =>
  _Array_every((f: [string, Ty, boolean]) => {
    const [l, x, opt] = f;
    return _Option_mapOr(
      opt,
      (g: [string, Ty, boolean]) => {
        const [, y, o] = g;
        return meets(fieldTy(x, opt), fieldTy(y, o));
      },
      _Array_find((g: [string, Ty, boolean]) => {
        const [m, , ,] = g;
        return l === m;
      }, ys),
    );
  }, xs);
const fieldTy = (t: Ty, opt: boolean): Ty => {
  const $match = _tuple(t, opt);
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "TyCon" &&
    $match[0].name === "Option" &&
    $match[0].args.length === 1 &&
    $match[1] === true
  ) {
    const [
      {
        args: [inner],
      },
    ] = $match as [Extract<[Ty, boolean][0], { _tag: "TyCon" }>, [Ty, boolean][1]];
    return inner;
  }
  return t;
};
/**
 * The types whose values can stand for each other though their layouts differ, because of
 * a part of them: one holds a mixed union where the other holds a member (ADR 0318), or an
 * optional field that the other leaves out (ADR 0323).
 */
export const looseHolders: (types: Ty[]) => Ty[] = (types: Ty[]) => {
  const holds: (a: Ty) => boolean = (t: Ty) =>
    _Array_some((i: Ty) => isMixed(i) || hasOptional(i), _Array_tail(typesIn(t)));
  const holders: Ty[] = distinctTys(
    filter((t: Ty) => !isMixed(t) && holds(t), _Array_flatMap(typesIn, types)),
  );
  if (length(holders) === 0) {
    return [] as Ty[];
  } else {
    const all: Ty[] = distinctTys(_Array_flatMap(typesIn, types));
    return distinctTys(
      _Array_flatMap((h: Ty) => {
        const others: Ty[] = filter((t: Ty) => !isMixed(t) && !eq(t, h) && meets(t, h), all);
        return length(others) > 0 ? [h, ...others] : ([] as Ty[]);
      }, holders),
    );
  }
};
export const widenLits: (ty: Ty) => Ty = (ty: Ty) => {
  const $match = ty;
  if (typeof $match === "object" && $match._tag === "TySingleton") {
    return Schemes.widenLits(ty);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "$host" &&
    $match.args.length === 0
  ) {
    return Types.TyCon("string", [] as Ty[]);
  }
  if (typeof $match === "object" && $match._tag === "TyOneOf") {
    const { members: ms } = $match;
    const $match$ = unionBases(ms);
    if ($match$.length === 1) {
      const [w] = $match$;
      return widenLits(w);
    }
    return Types.TyCon("string", [] as Ty[]);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Set" &&
    $match.args.length === 1
  ) {
    const {
      args: [t],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return collRec(setLabel, t, t);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Map" &&
    $match.args.length === 2
  ) {
    const {
      args: [k, v],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return collRec(mapLabel, Types.TyCon("tuple", [k, v]), k);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Dict" &&
    $match.args.length === 1
  ) {
    return widenLits(aliasTys(ty));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "List" &&
    $match.args.length === 1
  ) {
    return aliasTys(ty);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Task" &&
    $match.args.length === 2
  ) {
    return aliasTys(ty);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Promise" &&
    $match.args.length === 1
  ) {
    return aliasTys(ty);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "AbortSignal" &&
    $match.args.length === 0
  ) {
    return aliasTys(ty);
  }
  {
    const t = $match;
    return t;
  }
};
/**
 * A type with each `Dict<v>` as `Map<string, v>` (ADR 0211): a `Dict` is a
 * `Map` with string keys, so it shares the `Map` struct, `==` and helpers.
 * Each `List<a>` is the helpers' variant `WasmList_<a>` (ADR 0212).
 * A `Task<a, e>` is a closure `string -> Result<a, e>`, and a `Promise` or
 * an `AbortSignal` a `string` (ADR 0215). shortcut: a JS value that is not
 * a string travels as an `externref` typed `string`; a program cannot reach
 * a string operation on it, since its own type stays opaque.
 */
export const aliasTys: (ty: Ty) => Ty = (ty: Ty) => {
  const $match = ty;
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Task" &&
    $match.args.length === 2
  ) {
    const {
      args: [a, e],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return Types.TyFn(Types.tPrim("string"), Types.TyCon("Result", [aliasTys(a), aliasTys(e)]));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Promise" &&
    $match.args.length === 1
  ) {
    return Types.tPrim("string");
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "AbortSignal" &&
    $match.args.length === 0
  ) {
    return Types.tPrim("string");
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "Dict" &&
    $match.args.length === 1
  ) {
    const {
      args: [v],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return Types.TyCon("Map", [Types.tPrim("string"), aliasTys(v)]);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "List" &&
    $match.args.length === 1
  ) {
    const {
      args: [a],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return Types.TyCon(listTy, [aliasTys(a)]);
  }
  if (typeof $match === "object" && $match._tag === "TyCon") {
    const { name: n, args } = $match;
    return Types.TyCon(n, map(aliasTys, args));
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    return Types.TyFn(aliasTys(a), aliasTys(b));
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    return Types.TyRecord(aliasRow(row));
  }
  if (typeof $match === "object" && $match._tag === "TyOneOf") {
    const { members: ms } = $match;
    return Types.TyOneOf(map(aliasTys, ms));
  }
  {
    const t = $match;
    return t;
  }
};
/**
 * The type names of the prelude whose values are host values: no program can declare one.
 */
export const hostNames = ["Regex"];
const opaqueTys$ = (names: Set<string>, ty: Ty): Ty => {
  const $match = ty;
  if (typeof $match === "object" && $match._tag === "TyCon") {
    const { name: n } = $match;
    if (_Set_has(n, names)) {
      return hostTy;
    }
  }
  if (typeof $match === "object" && $match._tag === "TyCon") {
    const { name: n, args } = $match;
    return Types.TyCon(
      n,
      map((a: Ty) => opaqueTys$(names, a), args),
    );
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    return Types.TyFn(opaqueTys$(names, a), opaqueTys$(names, b));
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    return Types.TyRecord(opaqueRow(names, row));
  }
  if (typeof $match === "object" && $match._tag === "TyOneOf") {
    const { members: ms } = $match;
    return Types.TyOneOf(map((m: Ty) => opaqueTys$(names, m), ms));
  }
  {
    const t = $match;
    return t;
  }
};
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
const mentionsAny = (names: Set<string>, ts: Ty[]): boolean => {
  const $match = ts;
  if ($match.length === 0) {
    return false;
  }
  return _Array_some((t: Ty) => mentions$(names, t), ts);
};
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
    (lk: [string, Option<string>]) => {
      const [l, k] = lk;
      return _Option_mapOr([] as string[], (k: string) => [`${l}:${k}`], k);
    },
    _Array_sortBy((lk: [string, Option<string>]) => {
      const [l, ,] = lk;
      return l;
    }, fields),
  );
  return length(parts) === length(fields)
    ? (Some(`{${_Str_join(",", parts)}}`) as Option<string>)
    : (None as Option<string>);
};
export const tupleFields: <A>(ts: A[]) => [string, A][] = <A>(ts: A[]) =>
  map((it: [number, A]) => {
    const [i, t] = it;
    return _tuple(show(i), t);
  }, indexed(ts));
export const isTupleRec: (r: WasmRec) => boolean = (r: WasmRec) =>
  length(r.labels) > 0 &&
  eq(
    r.labels,
    _Array_sort(
      map((il: [number, string]) => {
        const [i, ,] = il;
        return show(i);
      }, indexed(r.labels)),
    ),
  );
const tyKey$ = (ty: Ty, bases: Map<string, number>): Option<string> => {
  const $match = widenLits(ty);
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "number" &&
    $match.args.length === 0
  ) {
    return Some("number") as Option<string>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "bool" &&
    $match.args.length === 0
  ) {
    return Some("bool") as Option<string>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "string" &&
    $match.args.length === 0
  ) {
    return Some("string") as Option<string>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "unit" &&
    $match.args.length === 0
  ) {
    return Some("unit") as Option<string>;
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length === 0) {
    const { name } = $match as Extract<Ty, { _tag: "TyCon" }>;
    if (_Map_has(name, bases)) {
      return Some(name) as Option<string>;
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
    return _Option_map((k: string) => `[${k}]`, tyKey$(t, bases));
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.name === "tuple") {
    const { args: ts } = $match;
    return recKey(
      map((lt: [string, Ty]) => {
        const [l, t] = lt;
        return _tuple(l, tyKey$(t, bases));
      }, tupleFields(ts)),
    );
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length >= 1) {
    const { name } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return _Option_flatMap(
      (k: string) =>
        _Map_has(k, bases) || _Map_has(name, bases)
          ? (Some(k) as Option<string>)
          : (None as Option<string>),
      _Option_map(
        (ks: string[]) => `${name}<${_Str_join(",", ks)}>`,
        allSome(map((a: Ty) => tyKey$(a, bases), tyArgs(ty))),
      ),
    );
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    return _Option_flatMap(
      (fs: [string, Ty, boolean][]) =>
        recKey(
          map((lto: [string, Ty, boolean]) => {
            const [l, t, o] = lto;
            return _tuple(o ? `${l}?` : l, tyKey$(t, bases));
          }, fs),
        ),
      optFields(row),
    );
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    const $match$ = _tuple(tyKey$(a, bases), tyKey$(b, bases));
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
      return Some(`(${ka}->${kb})`) as Option<string>;
    }
    return None as Option<string>;
  }
  return None as Option<string>;
};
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
const repOf$ = (ty: Ty, bases: Map<string, number>): Option<WasmRep> => {
  const $match = widenLits(ty);
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "number" &&
    $match.args.length === 0
  ) {
    return Some(RF64 as WasmRep) as Option<WasmRep>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "bool" &&
    $match.args.length === 0
  ) {
    return Some(RI32 as WasmRep) as Option<WasmRep>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "string" &&
    $match.args.length === 0
  ) {
    return Some(RStr as WasmRep) as Option<WasmRep>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "unit" &&
    $match.args.length === 0
  ) {
    return Some(RUnit as WasmRep) as Option<WasmRep>;
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length === 0) {
    const { name } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return _Option_map((b: number) => RRef(b), _Map_get(name, bases));
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.args.length >= 1) {
    return _Option_map(
      (b: number) => RRef(b),
      _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
    );
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    return _Option_map(
      (b: number) => RRef(b),
      _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
    );
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    return _Option_map(
      (b: number) => RRef(b),
      _Option_flatMap((k: string) => _Map_get(k, bases), tyKey$(ty, bases)),
    );
  }
  return None as Option<WasmRep>;
};
export const repOf: _Curry<[ty: Ty, bases: Map<string, number>], Option<WasmRep>> = _curry(
  2,
  repOf$,
);
const repOfKey$ = (key: string, bases: Map<string, number>): Option<WasmRep> => {
  const $match = key;
  if ($match === "number") {
    return Some(RF64 as WasmRep) as Option<WasmRep>;
  }
  if ($match === "bool") {
    return Some(RI32 as WasmRep) as Option<WasmRep>;
  }
  if ($match === "string") {
    return Some(RStr as WasmRep) as Option<WasmRep>;
  }
  if ($match === "unit") {
    return Some(RUnit as WasmRep) as Option<WasmRep>;
  }
  {
    const k = $match;
    return _Option_map((b: number) => RRef(b), _Map_get(k, bases));
  }
};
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyFn") {
        const { to } = $loopMatch;
        ty = to;
        continue;
      }
      return ty;
    }
  }
};
