import type { PatField, Pattern } from "../ast/ast";
import type { CtorInfo, Registry } from "../ast/ctors";
import type { SpanAt } from "../infer/types";

export type MP =
  | { _tag: "MWild" }
  | { _tag: "MCtor"; name: string; args: MP[] }
  | { _tag: "MBool"; value: boolean }
  | { _tag: "MNum"; value: number }
  | { _tag: "MStr"; value: string; members: string[] }
  | { _tag: "MTuple"; elems: MP[] }
  | { _tag: "MRecord"; labels: string[]; pats: MP[] }
  | { _tag: "MArr"; elems: MP[]; rest: boolean }
  | { _tag: "MUnion"; hits: Hit[]; names: string[] }
  | { _tag: "MType"; name: string }
  | { _tag: "MOpaque" };
/**
 * `slot` is the place of the member in its union.
 */
export type Hit = { slot: number; pat: MP };
export type MHead =
  | { _tag: "HCtor"; name: string }
  | { _tag: "HBool"; value: boolean }
  | { _tag: "HNum"; value: number }
  | { _tag: "HStr"; value: string }
  | { _tag: "HTuple"; arity: number }
  | { _tag: "HRecord" }
  | { _tag: "HArr"; len: number }
  | { _tag: "HMember"; slot: number };
export type URes =
  | { _tag: "UNone"; fuel: number }
  | { _tag: "USome"; row: MP[]; fuel: number }
  | { _tag: "UFuel" };
/**
 * What a string pattern says about the other strings of its type (ADR 0269).
 */
export type StrDomain = { _tag: "StrNamed" } | { _tag: "StrMembers"; _0: Map<number, string[]> };
export type ExhaustVerdict =
  | { _tag: "ExOk" }
  | { _tag: "ExWitness"; witness: MP }
  | { _tag: "ExFuel" };
export type ArrShape = { fixed: number[]; restFrom: Option<number> };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_dedupe,
  _Array_drop,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_range,
  _Array_some,
  _Array_tail,
  _Array_take,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_concat,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _curry,
  _tuple,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
  sub,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Ctors from "../ast/ctors";
import { spanKey } from "../ast/spans";
export const MWild: MP = { _tag: "MWild" };
export const MCtor = _curry(2, (name, args) => ({ _tag: "MCtor", name, args })) as (
  name: string,
  args: MP[],
) => MP;
export const MBool = (value: boolean): MP => ({ _tag: "MBool", value });
export const MNum = (value: number): MP => ({ _tag: "MNum", value });
export const MStr = _curry(2, (value, members) => ({ _tag: "MStr", value, members })) as (
  value: string,
  members: string[],
) => MP;
export const MTuple = (elems: MP[]): MP => ({ _tag: "MTuple", elems });
export const MRecord = _curry(2, (labels, pats) => ({ _tag: "MRecord", labels, pats })) as (
  labels: string[],
  pats: MP[],
) => MP;
export const MArr = _curry(2, (elems, rest) => ({ _tag: "MArr", elems, rest })) as (
  elems: MP[],
  rest: boolean,
) => MP;
export const MUnion = _curry(2, (hits, names) => ({ _tag: "MUnion", hits, names })) as (
  hits: Hit[],
  names: string[],
) => MP;
export const MType = (name: string): MP => ({ _tag: "MType", name });
export const MOpaque: MP = { _tag: "MOpaque" };

const HCtor = (name: string): MHead => ({ _tag: "HCtor", name });
const HBool = (value: boolean): MHead => ({ _tag: "HBool", value });
const HNum = (value: number): MHead => ({ _tag: "HNum", value });
const HStr = (value: string): MHead => ({ _tag: "HStr", value });
const HTuple = (arity: number): MHead => ({ _tag: "HTuple", arity });
const HRecord: MHead = { _tag: "HRecord" };
const HArr = (len: number): MHead => ({ _tag: "HArr", len });
const HMember = (slot: number): MHead => ({ _tag: "HMember", slot });
const UNone = (fuel: number): URes => ({ _tag: "UNone", fuel });
const USome = _curry(2, (row, fuel) => ({ _tag: "USome", row, fuel })) as (
  row: MP[],
  fuel: number,
) => URes;
const UFuel: URes = { _tag: "UFuel" };
export const StrNamed: StrDomain = { _tag: "StrNamed" };
export const StrMembers = (_0: Map<number, string[]>): StrDomain => ({ _tag: "StrMembers", _0 });
export const ExOk: ExhaustVerdict = { _tag: "ExOk" };
export const ExWitness = (witness: MP): ExhaustVerdict => ({ _tag: "ExWitness", witness });
export const ExFuel: ExhaustVerdict = { _tag: "ExFuel" };
const mWilds: (n: number) => MP[] = (n: number) =>
  n <= 0 ? ([] as MP[]) : _Array_prepend(MWild as MP, mWilds(n - 1));
const isWildMP: (mp: MP) => boolean = (mp: MP) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * Split top-level or-patterns into separate rows — each alt is its own row.
 */
export const explodePat: (p: Pattern) => Pattern[] = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_flatMap(explodePat, alts);
      }
      return [p];
    }
  }
};
const membersOf = (domain: StrDomain, value: string, sp: SpanAt): string[] => {
  const $match = domain;
  switch ($match._tag) {
    case "StrNamed": {
      return [value];
    }
    case "StrMembers": {
      const { _0: known } = $match;
      return _Map_getOr([] as string[], spanKey(sp), known);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const toMP$ = (p: Pattern, domain: StrDomain): MP => {
  let $p = p;
  let $domain = domain;
  while (true) {
    const p = $p,
      domain = $domain;
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        const $recur0 = pat;
        const $recur1 = domain;
        $p = $recur0;
        $domain = $recur1;
        continue;
      }
      if ($loopMatch._tag === "PWild") {
        return MWild as MP;
      }
      if ($loopMatch._tag === "PUnit") {
        return MWild as MP;
      }
      if ($loopMatch._tag === "PBind") {
        return MWild as MP;
      }
      if ($loopMatch._tag === "PLit") {
        const { value: v } = $loopMatch;
        return MNum(v);
      }
      if ($loopMatch._tag === "PBool") {
        const { value: v } = $loopMatch;
        return MBool(v);
      }
      if ($loopMatch._tag === "PStr") {
        const { value: v, span: sp } = $loopMatch;
        return MStr(v, membersOf(domain, v, sp));
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return MTuple(map((el: Pattern) => toMP$(el, domain), elems));
      }
      if ($loopMatch._tag === "PCtor") {
        const { ctor: name, args, ns } = $loopMatch;
        return MCtor(
          _Option_match(
            ns,
            () => name,
            (alias) => `${alias}.${name}`,
          ),
          map((a: Pattern) => toMP$(a, domain), args),
        );
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return MRecord(
          map((f: PatField) => f.label, fields),
          map((f: PatField) => toMP$(f.pat, domain), fields),
        );
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return MArr(
          map((el: Pattern) => toMP$(el, domain), elems),
          _Option_isSome(rest),
        );
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest, span: sp } = $loopMatch;
        const $recur0 = Ast.PArr(elems, rest, sp);
        const $recur1 = domain;
        $p = $recur0;
        $domain = $recur1;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        return MOpaque as MP;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const toMP: _Curry<[p: Pattern, domain: StrDomain], MP> = _curry(2, toMP$);
const headOf: (mp: MP) => Option<MHead> = (mp: MP) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return None as Option<MHead>;
    }
    case "MOpaque": {
      return None as Option<MHead>;
    }
    case "MCtor": {
      const { name: n } = $match;
      return Some(HCtor(n)) as Option<MHead>;
    }
    case "MBool": {
      const { value: v } = $match;
      return Some(HBool(v)) as Option<MHead>;
    }
    case "MNum": {
      const { value: v } = $match;
      return Some(HNum(v)) as Option<MHead>;
    }
    case "MStr": {
      const { value: v } = $match;
      return Some(HStr(v)) as Option<MHead>;
    }
    case "MTuple": {
      const { elems } = $match;
      return Some(HTuple(length(elems))) as Option<MHead>;
    }
    case "MRecord": {
      return Some(HRecord as MHead) as Option<MHead>;
    }
    case "MArr": {
      const { elems } = $match;
      return Some(HArr(length(elems))) as Option<MHead>;
    }
    case "MUnion": {
      return Some(HMember(0)) as Option<MHead>;
    }
    case "MType": {
      return None as Option<MHead>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const colOf: <A>(m: A[][]) => A[] = <A>(m: A[][]) =>
  _Array_flatMap((row: A[]) => {
    const $match = _Array_head(row);
    switch ($match._tag) {
      case "None": {
        return [] as A[];
      }
      case "Some": {
        const { value: hd } = $match;
        return [hd];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, m);
const headsOf: (col: MP[]) => MHead[] = (col: MP[]) =>
  _Array_flatMap((mp: MP) => {
    const $match = headOf(mp);
    switch ($match._tag) {
      case "None": {
        return [] as MHead[];
      }
      case "Some": {
        const { value: h } = $match;
        return [h];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, col);
const addLabel: <A>(acc: A[], l: A) => A[] = _curry(2, <A>(acc: A[], l: A) =>
  _Array_contains(l, acc) ? acc : _Array_append(l, acc),
);
const labelsOfMP$ = (acc: string[], mp: MP): string[] => {
  const $match = mp;
  switch ($match._tag) {
    case "MRecord": {
      const { labels: ls } = $match;
      return reduce(addLabel, acc, ls);
    }
    default: {
      return acc;
    }
  }
};
const labelsOfMP: _Curry<[acc: string[], mp: MP], string[]> = _curry(2, labelsOfMP$);
const recordLabelsOf: (col: MP[]) => string[] = (col: MP[]) =>
  reduce(labelsOfMP, [] as string[], col);
const indexOfLabel: <A>(l: A, labels: A[], i: number) => number = _curry(
  3,
  <A>(l: A, labels: A[], i: number) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < labels.length) {
        {
          const $loopMatch = labels[i];
          {
            const x = $loopMatch;
            if (eq(x, l)) {
              return i;
            } else {
              const $recur0 = l;
              const $recur1 = labels;
              const $recur2 = i + 1;
              l = $recur0;
              labels = $recur1;
              i = $recur2;
              continue;
            }
          }
        }
      } else {
        return 0 - 1;
      }
    }
  },
);
const fieldOf: <A>(l: A, labels: A[], pats: MP[]) => MP = _curry(
  3,
  <A>(l: A, labels: A[], pats: MP[]) => {
    const i: number = indexOfLabel(l, labels, 0);
    return i < 0 ? (MWild as MP) : _Option_unwrapOr(MWild as MP, _Array_get(i, pats));
  },
);

const arrShapeStep$ = (acc: ArrShape, mp: MP): ArrShape => {
  const $match = mp;
  switch ($match._tag) {
    case "MArr": {
      const { elems, rest } = $match;
      const n: number = length(elems);
      return rest
        ? {
            fixed: acc.fixed,
            restFrom: _Option_match(
              acc.restFrom,
              () => Some(n) as Option<number>,
              (m) => Some(m < n ? m : n) as Option<number>,
            ),
          }
        : {
            fixed: _Array_contains(n, acc.fixed) ? acc.fixed : _Array_append(n, acc.fixed),
            restFrom: acc.restFrom,
          };
    }
    default: {
      return acc;
    }
  }
};
const arrShapeStep: _Curry<[acc: ArrShape, mp: MP], ArrShape> = _curry(2, arrShapeStep$);
const arrShapeOf: (col: MP[]) => ArrShape = (col: MP[]) =>
  reduce(arrShapeStep, { fixed: [] as number[], restFrom: None as Option<number> }, col);
const rangeCovered: <A>(shape: { fixed: number[] } & A, i: number, n: number) => boolean = _curry(
  3,
  <A>(shape: { fixed: number[] } & A, i: number, n: number) =>
    i >= n ? true : _Array_contains(i, shape.fixed) && rangeCovered(shape, i + 1, n),
);
const arrComplete: <A>(shape: { restFrom: Option<number>; fixed: number[] } & A) => boolean = <A>(
  shape: { restFrom: Option<number>; fixed: number[] } & A,
) => {
  const $match = shape.restFrom;
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: r } = $match;
      return rangeCovered(shape, 0, r);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const arrMissingLen: <A>(
  shape: { fixed: number[]; restFrom: Option<number> } & A,
  n: number,
) => number = _curry(
  2,
  <A>(shape: { fixed: number[]; restFrom: Option<number> } & A, n: number) => {
    while (true) {
      if (
        !_Array_contains(n, shape.fixed) &&
        _Option_match(
          shape.restFrom,
          () => true,
          (r) => n < r,
        )
      ) {
        return n;
      } else {
        const $recur0 = shape;
        const $recur1 = n + 1;
        shape = $recur0;
        n = $recur1;
        continue;
      }
    }
  },
);
const rangeArr = (i: number, top: number): number[] =>
  i > top ? ([] as number[]) : _Array_prepend(i, rangeArr(i + 1, top));
const arrLengths: <A>(shape: { restFrom: Option<number>; fixed: number[] } & A) => number[] = <A>(
  shape: { restFrom: Option<number>; fixed: number[] } & A,
) => {
  const top: number = reduce(
    _curry(2, (a: number, x: number) => (x > a ? x : a)),
    _Option_unwrapOr(0, shape.restFrom),
    shape.fixed,
  );
  return rangeArr(0, top);
};
const specializeRow = (h: MHead, mp: MP, labels: string[]): Option<MP[]> => {
  const $match = h;
  switch ($match._tag) {
    case "HCtor": {
      const { name } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MCtor": {
          const { name: n, args } = $match$;
          return n === name ? (Some(args) as Option<MP[]>) : (None as Option<MP[]>);
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HBool": {
      const { value: v } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MBool": {
          const { value: b } = $match$;
          return eq(b, v) ? (Some([] as MP[]) as Option<MP[]>) : (None as Option<MP[]>);
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HNum": {
      const { value: v } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MNum": {
          const { value: x } = $match$;
          return x === v ? (Some([] as MP[]) as Option<MP[]>) : (None as Option<MP[]>);
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HStr": {
      const { value: v } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MStr": {
          const { value: x } = $match$;
          return x === v ? (Some([] as MP[]) as Option<MP[]>) : (None as Option<MP[]>);
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HTuple": {
      const $match$ = mp;
      switch ($match$._tag) {
        case "MTuple": {
          const { elems } = $match$;
          return Some(elems) as Option<MP[]>;
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HRecord": {
      const $match$ = mp;
      switch ($match$._tag) {
        case "MRecord": {
          const { labels: ls, pats: ps } = $match$;
          return Some(map((l: string) => fieldOf(l, ls, ps), labels)) as Option<MP[]>;
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HArr": {
      const { len } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MArr": {
          const { elems, rest } = $match$;
          const k: number = length(elems);
          return rest
            ? k <= len
              ? (Some(_Array_concat(elems, mWilds(len - k))) as Option<MP[]>)
              : (None as Option<MP[]>)
            : k === len
              ? (Some(elems) as Option<MP[]>)
              : (None as Option<MP[]>);
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    case "HMember": {
      const { slot } = $match;
      const $match$ = mp;
      switch ($match$._tag) {
        case "MUnion": {
          const { hits } = $match$;
          return _Option_map(
            (h: Hit) => [h.pat],
            _Array_find((h: Hit) => h.slot === slot, hits),
          );
        }
        default: {
          return None as Option<MP[]>;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const specializeOne = (h: MHead, arity: number, labels: string[], row: MP[]): MP[][] => {
  const $match = _Array_head(row);
  switch ($match._tag) {
    case "None": {
      return [] as MP[][];
    }
    case "Some": {
      const { value: hd } = $match;
      const rest: MP[] = _Array_tail(row);
      if (isWildMP(hd)) {
        return [_Array_concat(mWilds(arity), rest)];
      } else {
        const $match$ = specializeRow(h, hd, labels);
        switch ($match$._tag) {
          case "None": {
            return [] as MP[][];
          }
          case "Some": {
            const { value: sub } = $match$;
            return [_Array_concat(sub, rest)];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const specializeM = (m: MP[][], h: MHead, arity: number, labels: string[]): MP[][] =>
  _Array_flatMap((row: MP[]) => specializeOne(h, arity, labels, row), m);
const defaultM: (m: MP[][]) => MP[][] = (m: MP[][]) =>
  _Array_flatMap((row: MP[]) => {
    const $match = _Array_head(row);
    switch ($match._tag) {
      case "None": {
        return [] as MP[][];
      }
      case "Some": {
        const { value: hd } = $match;
        return isWildMP(hd) ? [_Array_tail(row)] : ([] as MP[][]);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, m);
const rebuild = (h: MHead, args: MP[], labels: string[]): MP => {
  const $match = h;
  switch ($match._tag) {
    case "HCtor": {
      const { name } = $match;
      return MCtor(name, args);
    }
    case "HTuple": {
      return MTuple(args);
    }
    case "HRecord": {
      return MRecord(labels, args);
    }
    case "HArr": {
      return MArr(args, false);
    }
    case "HBool": {
      const { value: v } = $match;
      return MBool(v);
    }
    case "HNum": {
      const { value: v } = $match;
      return MNum(v);
    }
    case "HStr": {
      const { value: v } = $match;
      return MStr(v, [] as string[]);
    }
    case "HMember": {
      const { slot } = $match;
      const $match$ = args;
      if ($match$.length === 1 && $match$[0]._tag === "MWild") {
        return MType(_Option_unwrapOr("_", _Array_get(slot, labels)));
      }
      if ($match$.length === 1) {
        const [part] = $match$;
        return part;
      }
      return MWild as MP;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const takenNums: (heads: MHead[]) => number[] = (heads: MHead[]) =>
  _Array_flatMap((h: MHead) => {
    const $match = h;
    switch ($match._tag) {
      case "HNum": {
        const { value: v } = $match;
        return [v];
      }
      default: {
        return [] as number[];
      }
    }
  }, heads);
const freshNum = (taken: number[], i: number): number => {
  while (true) {
    if (_Array_contains(i, taken)) {
      const $recur0 = taken;
      const $recur1 = i + 1;
      taken = $recur0;
      i = $recur1;
      continue;
    } else {
      return i;
    }
  }
};
const takenStrs: (heads: MHead[]) => string[] = (heads: MHead[]) =>
  _Array_flatMap((h: MHead) => {
    const $match = h;
    switch ($match._tag) {
      case "HStr": {
        const { value: v } = $match;
        return [v];
      }
      default: {
        return [] as string[];
      }
    }
  }, heads);
const starsOf: (n: number) => string = (n: number) =>
  n <= 0 ? "" : _Str_concat("*", starsOf(n - 1));
const freshStr = (taken: string[], i: number): string => {
  while (true) {
    {
      const s: string = starsOf(i);
      if (_Array_contains(s, taken)) {
        const $recur0 = taken;
        const $recur1 = i + 1;
        taken = $recur0;
        i = $recur1;
        continue;
      } else {
        return s;
      }
    }
  }
};
const ctorNames: (heads: MHead[]) => string[] = (heads: MHead[]) =>
  _Array_flatMap((h: MHead) => {
    const $match = h;
    switch ($match._tag) {
      case "HCtor": {
        const { name: n } = $match;
        return [n];
      }
      default: {
        return [] as string[];
      }
    }
  }, heads);
const boolVals: (heads: MHead[]) => boolean[] = (heads: MHead[]) =>
  _Array_flatMap((h: MHead) => {
    const $match = h;
    switch ($match._tag) {
      case "HBool": {
        const { value: v } = $match;
        return [v];
      }
      default: {
        return [] as boolean[];
      }
    }
  }, heads);
const ctorInfoSuffixed = (keys: string[], reg: Registry, n: string): Option<CtorInfo> => {
  const $match = keys;
  if ($match.length === 0) {
    return None as Option<CtorInfo>;
  }
  if ($match.length >= 1) {
    const [k, ...rest] = $match;
    return _Str_endsWith(`.${n}`, k) ? _Map_get(k, reg.ctors) : ctorInfoSuffixed(rest, reg, n);
  }
  throw new Error("non-exhaustive match");
};
const qualifierOf: (n: string) => string = (n: string) => {
  const $match = _Str_split(".", n);
  if ($match.length === 2) {
    const [alias] = $match;
    return `${alias}.`;
  }
  return "";
};
const ctorInfoOf = (reg: Registry, n: string): Option<CtorInfo> => {
  const $match = _Map_get(n, reg.ctors);
  switch ($match._tag) {
    case "Some": {
      const { value: info } = $match;
      return Some(info) as Option<CtorInfo>;
    }
    case "None": {
      return ctorInfoSuffixed(_Map_keys(reg.ctors), reg, n);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const arityOfCtor = (reg: Registry, n: string): number => {
  const $match = ctorInfoOf(reg, n);
  switch ($match._tag) {
    case "None": {
      return 0;
    }
    case "Some": {
      const { value: info } = $match;
      return info.arity;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const ownerOfCtor = (reg: Registry, n: string): Option<string> => {
  const $match = ctorInfoOf(reg, n);
  switch ($match._tag) {
    case "None": {
      return None as Option<string>;
    }
    case "Some": {
      const { value: info } = $match;
      return Some(info.owner) as Option<string>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const allNamesIn: <A>(all: A[], names: A[]) => boolean = _curry(2, <A>(all: A[], names: A[]) =>
  reduce(
    _curry(2, (acc: boolean, n: A) => acc && _Array_contains(n, names)),
    true,
    all,
  ),
);
const useful = (m: MP[][], width: number, reg: Registry, fuel: number): URes =>
  fuel <= 0
    ? (UFuel as URes)
    : width === 0
      ? length(m) === 0
        ? USome([] as MP[], fuel - 1)
        : UNone(fuel - 1)
      : length(m) === 0
        ? USome(mWilds(width), fuel - 1)
        : usefulSplit(m, width, reg, fuel - 1);
const usefulSplit = (m: MP[][], width: number, reg: Registry, fuel: number): URes => {
  const col: MP[] = colOf(m);
  const heads: MHead[] = headsOf(col);
  const $match = _Array_head(heads);
  switch ($match._tag) {
    case "None": {
      return prependWitness(MWild as MP, useful(defaultM(m), width - 1, reg, fuel));
    }
    case "Some": {
      const { value: h0 } = $match;
      return usefulHead(m, col, heads, h0, width, reg, fuel);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const prependWitness = (mp: MP, r: URes): URes => {
  const $match = r;
  switch ($match._tag) {
    case "UFuel": {
      return UFuel as URes;
    }
    case "UNone": {
      const { fuel: f } = $match;
      return UNone(f);
    }
    case "USome": {
      const { row, fuel: f } = $match;
      return USome(_Array_prepend(mp, row), f);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const tryHeads = (
  m: MP[][],
  heads: MHead[],
  arities: number[],
  labels: string[],
  width: number,
  reg: Registry,
  fuel: number,
  i: number,
): URes => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < heads.length) {
      {
        const $loopMatch = heads[i];
        {
          const h = $loopMatch;
          {
            const arity: number = _Option_unwrapOr(0, _Array_get(i, arities));
            {
              const $loopMatch = useful(
                specializeM(m, h, arity, labels),
                arity + width - 1,
                reg,
                fuel,
              );
              if ($loopMatch._tag === "UFuel") {
                return UFuel as URes;
              }
              if ($loopMatch._tag === "UNone") {
                const { fuel: f2 } = $loopMatch;
                const $recur0 = m;
                const $recur1 = heads;
                const $recur2 = arities;
                const $recur3 = labels;
                const $recur4 = width;
                const $recur5 = reg;
                const $recur6 = f2;
                const $recur7 = i + 1;
                m = $recur0;
                heads = $recur1;
                arities = $recur2;
                labels = $recur3;
                width = $recur4;
                reg = $recur5;
                fuel = $recur6;
                i = $recur7;
                continue;
              }
              if ($loopMatch._tag === "USome") {
                const { row, fuel: f2 } = $loopMatch;
                return USome(
                  _Array_prepend(
                    rebuild(h, _Array_take(arity, row), labels),
                    _Array_drop(arity, row),
                  ),
                  f2,
                );
              }
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
    } else {
      return UNone(fuel);
    }
  }
};
const usefulHead = (
  m: MP[][],
  col: MP[],
  heads: MHead[],
  h0: MHead,
  width: number,
  reg: Registry,
  fuel: number,
): URes => {
  const $match = h0;
  switch ($match._tag) {
    case "HTuple": {
      const { arity } = $match;
      return tryHeads(m, [HTuple(arity)], [arity], [] as string[], width, reg, fuel, 0);
    }
    case "HRecord": {
      const labels: string[] = recordLabelsOf(col);
      return tryHeads(m, [HRecord as MHead], [length(labels)], labels, width, reg, fuel, 0);
    }
    case "HCtor": {
      return usefulCtor(m, heads, width, reg, fuel);
    }
    case "HBool": {
      return usefulBool(m, heads, width, reg, fuel);
    }
    case "HArr": {
      return usefulArr(m, col, width, reg, fuel);
    }
    case "HMember": {
      return usefulUnion(m, col, width, reg, fuel);
    }
    case "HNum": {
      return prependWitness(
        MNum(freshNum(takenNums(heads), 0)),
        useful(defaultM(m), width - 1, reg, fuel),
      );
    }
    case "HStr": {
      return usefulStr(m, col, _Array_dedupe(takenStrs(heads)), width, reg, fuel);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const usefulCtor = (
  m: MP[][],
  heads: MHead[],
  width: number,
  reg: Registry,
  fuel: number,
): URes => {
  const names: string[] = ctorNames(heads);
  const ownerOpt: Option<string> = _Option_match(
    _Array_head(names),
    () => None as Option<string>,
    (n) => ownerOfCtor(reg, n),
  );
  const q: string = _Option_match(
    _Array_head(names),
    () => "",
    (n) => qualifierOf(n),
  );
  const all: string[] = _Option_match(
    ownerOpt,
    () => [] as string[],
    (o) => map((n: string) => `${q}${n}`, _Map_getOr([] as string[], o, reg.types)),
  );
  return length(all) > 0 && allNamesIn(all, names)
    ? tryHeads(
        m,
        map((n: string) => HCtor(n), all),
        map((n: string) => arityOfCtor(reg, n), all),
        [] as string[],
        width,
        reg,
        fuel,
        0,
      )
    : prependWitness(
        _Option_match(
          _Array_head(filter((n: string) => !_Array_contains(n, names), all)),
          () => MWild as MP,
          (n) => MCtor(n, mWilds(arityOfCtor(reg, n))),
        ),
        useful(defaultM(m), width - 1, reg, fuel),
      );
};
const usefulBool = (
  m: MP[][],
  heads: MHead[],
  width: number,
  reg: Registry,
  fuel: number,
): URes => {
  const vs: boolean[] = boolVals(heads);
  const hasTrue: boolean = _Array_contains(true, vs);
  return hasTrue && _Array_contains(false, vs)
    ? tryHeads(m, [HBool(true), HBool(false)], [0, 0], [] as string[], width, reg, fuel, 0)
    : prependWitness(MBool(!hasTrue), useful(defaultM(m), width - 1, reg, fuel));
};
const missingStr = (col: MP[], names: string[]): Option<string> => {
  const named: Set<string> = _Set_fromArray(names);
  const members: string[][] = _Array_flatMap((mp: MP) => {
    const $match = mp;
    switch ($match._tag) {
      case "MStr": {
        const { members: ms } = $match;
        return [ms];
      }
      default: {
        return [] as string[][];
      }
    }
  }, col);
  return _Array_contains([] as string[], members)
    ? (Some(freshStr(names, 0)) as Option<string>)
    : _Array_find(
        (s: string) => !_Set_has(s, named),
        _Array_flatMap((ms: string[]) => ms, members),
      );
};
const usefulStr = (
  m: MP[][],
  col: MP[],
  names: string[],
  width: number,
  reg: Registry,
  fuel: number,
): URes => {
  const $match = missingStr(col, names);
  switch ($match._tag) {
    case "None": {
      return tryHeads(
        m,
        map((s: string) => HStr(s), names),
        map((_: string) => 0, names),
        [] as string[],
        width,
        reg,
        fuel,
        0,
      );
    }
    case "Some": {
      const { value: s } = $match;
      return prependWitness(MStr(s, [] as string[]), useful(defaultM(m), width - 1, reg, fuel));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const usefulArr = (m: MP[][], col: MP[], width: number, reg: Registry, fuel: number): URes => {
  const shape: ArrShape = arrShapeOf(col);
  if (arrComplete(shape)) {
    const lens: number[] = arrLengths(shape);
    return tryHeads(
      m,
      map((n: number) => HArr(n), lens),
      lens,
      [] as string[],
      width,
      reg,
      fuel,
      0,
    );
  } else {
    return prependWitness(
      MArr(mWilds(arrMissingLen(shape, 0)), false),
      useful(defaultM(m), width - 1, reg, fuel),
    );
  }
};
const usefulUnion = (m: MP[][], col: MP[], width: number, reg: Registry, fuel: number): URes => {
  const hit: Set<number> = _Set_fromArray(
    _Array_flatMap((mp: MP) => {
      const $match = mp;
      switch ($match._tag) {
        case "MUnion": {
          const { hits } = $match;
          return map((h: Hit) => h.slot, hits);
        }
        default: {
          return [] as number[];
        }
      }
    }, col),
  );
  const names: string[] = _Option_unwrapOr(
    [] as string[],
    _Array_head(
      _Array_flatMap((mp: MP) => {
        const $match = mp;
        switch ($match._tag) {
          case "MUnion": {
            const { names: ns } = $match;
            return [ns];
          }
          default: {
            return [] as string[][];
          }
        }
      }, col),
    ),
  );
  const slots: number[] = _Array_range(0, length(names));
  const $match = _Array_find((slot: number) => !_Set_has(slot, hit), slots);
  switch ($match._tag) {
    case "None": {
      return tryHeads(
        m,
        map((slot: number) => HMember(slot), slots),
        map((_: number) => 1, slots),
        names,
        width,
        reg,
        fuel,
        0,
      );
    }
    case "Some": {
      const { value: slot } = $match;
      return prependWitness(
        MType(_Option_unwrapOr("_", _Array_get(slot, names))),
        useful(defaultM(m), width - 1, reg, fuel),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const showFields = (labels: string[], pats: MP[], i: number): string[] => {
  const $match = _Array_get(i, labels);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: l } = $match;
      return _Array_prepend(
        `${l}: ${showWitness(_Option_unwrapOr(MWild as MP, _Array_get(i, pats)))}`,
        showFields(labels, pats, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Render a witness the way the user would have to write it as an arm.
 */
export const showWitness: (mp: MP) => string = (mp: MP) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return "_";
    }
    case "MOpaque": {
      return "_";
    }
    case "MBool": {
      const { value: v } = $match;
      return show(v);
    }
    case "MNum": {
      const { value: v } = $match;
      return show(v);
    }
    case "MStr": {
      const { value: v } = $match;
      return show(v);
    }
    case "MCtor": {
      const { name: n, args } = $match;
      return length(args) === 0 ? n : `${n}(${_Str_join(", ", map(showWitness, args))})`;
    }
    case "MTuple": {
      const { elems } = $match;
      return `(${_Str_join(", ", map(showWitness, elems))})`;
    }
    case "MRecord": {
      const { labels, pats } = $match;
      return `{ ${_Str_join(", ", showFields(labels, pats, 0))} }`;
    }
    case "MUnion": {
      return "_";
    }
    case "MType": {
      const { name } = $match;
      return name;
    }
    case "MArr": {
      const { elems, rest } = $match;
      return `[${_Str_join(", ", _Array_concat(map(showWitness, elems), rest ? ["..."] : ([] as string[])))}]`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A witness that is one constructor over nothing but wildcards is the shape the
 * pre-matrix checker reported as `missing X` — check.mochi keeps that wording
 * for it, so the everyday "you forgot a variant" case reads as it always has.
 * Witnesses that say nothing a constructor name would not say better: a bare
 * wildcard (every arm was guarded, so nothing is covered) or one constructor
 * over wildcards. For these check.mochi keeps the legacy `missing X` wording.
 */
export const isWideWitnessM: (mp: MP) => boolean = (mp: MP) => {
  const $match = mp;
  switch ($match._tag) {
    case "MWild": {
      return true;
    }
    case "MCtor": {
      const { args } = $match;
      return reduce(
        _curry(2, (acc: boolean, a: MP) => acc && isWildMP(a)),
        true,
        args,
      );
    }
    default: {
      return false;
    }
  }
};
export const tooComplex = "switch too complex to prove exhaustive — add a `_` catch-all arm";
export const notMatched: (w: MP) => string = (w: MP) =>
  `non-exhaustive switch: '${showWitness(w)}' is not matched`;
/**
 * `notMatched` for a List `switch`, whose witness is an array of the same elements.
 */
export const notMatchedList: (w: MP) => string = (w: MP) => {
  const shown: string = showWitness(w);
  return `non-exhaustive switch: '@{${_Str_slice(1, _Str_length(shown) - 1, shown)}}' is not matched`;
};
const checkExhaustiveM$ = (patterns: Pattern[], domain: StrDomain, reg: Registry): ExhaustVerdict =>
  checkRows$(
    _Array_flatMap(
      (p: Pattern) => map((alt: Pattern) => toMP$(alt, domain), explodePat(p)),
      patterns,
    ),
    reg,
  );
/**
 * Is this set of (unguarded) arm patterns total? Guarded arms must not be
 * passed — a guard can be false, so such an arm proves nothing.
 * `domain` says what a string pattern leaves open.
 */
export const checkExhaustiveM: _Curry<
  [patterns: Pattern[], domain: StrDomain, reg: Registry],
  ExhaustVerdict
> = _curry(3, checkExhaustiveM$);
const hides$ = (shape: MP, mp: MP): boolean => {
  const $match = _tuple(shape, mp);
  if ($match[0]._tag === "MWild") {
    return true;
  }
  if ($match[0]._tag === "MCtor" && $match[1]._tag === "MCtor") {
    const [{ name, args: subs }, { name: own, args: pats }] = $match as [
      Extract<[MP, MP][0], { _tag: "MCtor" }>,
      Extract<[MP, MP][1], { _tag: "MCtor" }>,
    ];
    return name === own && hidesAll(subs, pats);
  }
  if ($match[0]._tag === "MTuple" && $match[1]._tag === "MTuple") {
    const [{ elems: subs }, { elems: pats }] = $match as [
      Extract<[MP, MP][0], { _tag: "MTuple" }>,
      Extract<[MP, MP][1], { _tag: "MTuple" }>,
    ];
    return hidesAll(subs, pats);
  }
  if ($match[0]._tag === "MTuple" && $match[1]._tag === "MWild") {
    const [{ elems: subs }] = $match as [
      Extract<[MP, MP][0], { _tag: "MTuple" }>,
      Extract<[MP, MP][1], { _tag: "MWild" }>,
    ];
    return hidesAll(subs, mWilds(length(subs)));
  }
  if ($match[0]._tag === "MRecord" && $match[1]._tag === "MRecord") {
    const [{ labels, pats: subs }, { labels: own, pats }] = $match as [
      Extract<[MP, MP][0], { _tag: "MRecord" }>,
      Extract<[MP, MP][1], { _tag: "MRecord" }>,
    ];
    return hidesAll(
      subs,
      map((l: string) => fieldOf(l, own, pats), labels),
    );
  }
  if ($match[0]._tag === "MRecord" && $match[1]._tag === "MWild") {
    const [{ pats: subs }] = $match as [
      Extract<[MP, MP][0], { _tag: "MRecord" }>,
      Extract<[MP, MP][1], { _tag: "MWild" }>,
    ];
    return hidesAll(subs, mWilds(length(subs)));
  }
  if (
    $match[0]._tag === "MArr" &&
    $match[0].elems.length === 0 &&
    $match[0].rest === true &&
    $match[1]._tag === "MArr"
  ) {
    return true;
  }
  if (
    $match[0]._tag === "MArr" &&
    $match[0].elems.length === 0 &&
    $match[0].rest === true &&
    $match[1]._tag === "MWild"
  ) {
    return true;
  }
  if ($match[0]._tag === "MUnion" && $match[1]._tag === "MUnion") {
    const [{ hits }, { hits: own }] = $match as [
      Extract<[MP, MP][0], { _tag: "MUnion" }>,
      Extract<[MP, MP][1], { _tag: "MUnion" }>,
    ];
    return _Array_every((h: Hit) => hidesHit(hits, h), own);
  }
  if ($match[0]._tag === "MUnion" && $match[1]._tag === "MWild") {
    const [{ hits, names }] = $match as [
      Extract<[MP, MP][0], { _tag: "MUnion" }>,
      Extract<[MP, MP][1], { _tag: "MWild" }>,
    ];
    return (
      length(hits) === length(names) && _Array_every((h: Hit) => hides$(h.pat, MWild as MP), hits)
    );
  }
  return false;
};
/**
 * Does `shape` match every value that `mp` matches? `shape` is the row of a pattern with no
 * literal, and it has a constructor only at the top.
 */
export const hides: _Curry<[shape: MP, mp: MP], boolean> = _curry(2, hides$);
const hidesAll = (shapes: MP[], pats: MP[]): boolean => {
  const $match = _tuple(shapes, pats);
  if ($match[0].length >= 1 && $match[1].length >= 1) {
    const [[s, ...ss], [p, ...ps]] = $match;
    return hides$(s, p) && hidesAll(ss, ps);
  }
  return true;
};
const hidesHit = (hits: Hit[], own: Hit): boolean =>
  _Array_some((h: Hit) => h.slot === own.slot && hides$(h.pat, own.pat), hits);
const checkRows$ = (rows: MP[], reg: Registry): ExhaustVerdict => {
  const $match = useful(
    map((mp: MP) => [mp], rows),
    1,
    reg,
    20000,
  );
  switch ($match._tag) {
    case "UFuel": {
      return ExFuel as ExhaustVerdict;
    }
    case "UNone": {
      return ExOk as ExhaustVerdict;
    }
    case "USome": {
      const { row } = $match;
      return ExWitness(_Option_unwrapOr(MWild as MP, _Array_head(row)));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The same for patterns that are rows already.
 */
export const checkRows: _Curry<[rows: MP[], reg: Registry], ExhaustVerdict> = _curry(2, checkRows$);
