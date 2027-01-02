import type { PatField, Pattern } from "../ast/ast";
import type { SpanAt } from "../infer/types";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_every,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_some,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_toArray,
  _Str_contains,
  _Str_join,
  _Str_startsWith,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
  sub,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { jsStringLit, litValue } from "./literals";
import { ctorKeyOf, isTagEntry, tagOf } from "../ast/ctors";
import { patBinds } from "../ast/names";
import { patSpan, spanKey } from "../ast/spans";
const someOfFrom: <A>(f: (a: A) => boolean, xs: A[], i: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i: number) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < xs.length) {
        {
          const $loopMatch = xs[i];
          {
            const x = $loopMatch;
            if (f(x)) {
              return true;
            } else {
              const $recur0 = f;
              const $recur1 = xs;
              const $recur2 = i + 1;
              f = $recur0;
              xs = $recur1;
              i = $recur2;
              continue;
            }
          }
        }
      } else {
        return false;
      }
    }
  },
);
export const someOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => someOfFrom(f, xs, 0),
);
const allOfFrom: <A>(f: (a: A) => boolean, xs: A[], i: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i: number) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < xs.length) {
        {
          const $loopMatch = xs[i];
          {
            const x = $loopMatch;
            if (f(x)) {
              const $recur0 = f;
              const $recur1 = xs;
              const $recur2 = i + 1;
              f = $recur0;
              xs = $recur1;
              i = $recur2;
              continue;
            } else {
              return false;
            }
          }
        }
      } else {
        return true;
      }
    }
  },
);
export const allOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => allOfFrom(f, xs, 0),
);
export const arrTempKey: string = " arr";
const arrTemp: (ctorKeys: Map<string, string[]>) => string = (ctorKeys: Map<string, string[]>) =>
  _Option_unwrapOr("$arr", _Option_flatMap(_Array_head, _Map_get(arrTempKey, ctorKeys)));
const patternKeyAt = (ctorKeys: Map<string, string[]>, ctor: string, i: number): string => {
  const $match = _Map_get(ctor, ctorKeys);
  switch ($match._tag) {
    case "Some": {
      const { value: ks } = $match;
      return _Option_unwrapOr(`_${show(i)}`, _Array_get(i, ks));
    }
    case "None": {
      return `_${show(i)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const keyedSlot = (key: string, sub: string): string => (sub === key ? key : `${key}: ${sub}`);
const entrySlots = (ctorKeys: Map<string, string[]>, key: string, p: Pattern): string[] =>
  map((s: string) => keyedSlot(key, s), patReads$(ctorKeys, p));
const pctorEntries = (
  ctorKeys: Map<string, string[]>,
  ctor: string,
  args: Pattern[],
  i: number,
): string[] => {
  const $match = _Array_get(i, args);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: a } = $match;
      return concat(
        entrySlots(ctorKeys, patternKeyAt(ctorKeys, ctor, i), a),
        pctorEntries(ctorKeys, ctor, args, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const precordEntries = (
  ctorKeys: Map<string, string[]>,
  fields: PatField[],
  i: number,
): string[] => {
  const $match = _Array_get(i, fields);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: f } = $match;
      return concat(entrySlots(ctorKeys, f.label, f.pat), precordEntries(ctorKeys, fields, i + 1));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const aliasDestructure: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  if ($match._tag === "PAs" && $match.pat._tag === "PBind") {
    return true;
  }
  if ($match._tag === "PAs" && $match.pat._tag === "PWild") {
    return false;
  }
  if ($match._tag === "PAs") {
    return true;
  }
  if ($match._tag === "PArr" && $match.rest._tag === "Some" && $match.rest.value._tag === "PBind") {
    const { elems } = $match as Extract<Pattern, { _tag: "PArr" }> & {
      rest: Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }> & {
        value: Extract<
          Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }>["value"],
          { _tag: "PBind" }
        >;
      };
    };
    return someOf(aliasDestructure, elems);
  }
  return false;
};
const elemEntries = (ctorKeys: Map<string, string[]>, elems: Pattern[], i: number): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      return concat(entrySlots(ctorKeys, show(i), el), elemEntries(ctorKeys, elems, i + 1));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const elemSlot = (ctorKeys: Map<string, string[]>, el: Pattern): string => {
  const $match = el;
  switch ($match._tag) {
    case "PAs": {
      const { name } = $match;
      return name;
    }
    default: {
      return patSlot$(ctorKeys, el);
    }
  }
};
const elemsSlot = (ctorKeys: Map<string, string[]>, elems: Pattern[]): string => {
  if (someOf(aliasDestructure, elems)) {
    const entries: string[] = elemEntries(ctorKeys, elems, 0);
    return length(entries) === 0 ? "" : `{ ${_Str_join(", ", entries)} }`;
  } else {
    const slots: string[] = map((el: Pattern) => elemSlot(ctorKeys, el), elems);
    return someOf((s: string) => s !== "", slots) ? `[${_Str_join(", ", slots)}]` : "";
  }
};
const restReads = (ctorKeys: Map<string, string[]>, p: Pattern): Option<string[]> => {
  const $match = p;
  if ($match._tag === "PArr" && $match.rest._tag === "Some" && $match.rest.value._tag === "PBind") {
    const {
      elems,
      rest: {
        value: { name },
      },
    } = $match as Extract<Pattern, { _tag: "PArr" }> & {
      rest: Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }> & {
        value: Extract<
          Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }>["value"],
          { _tag: "PBind" }
        >;
      };
    };
    return aliasDestructure(p)
      ? (Some([
          elemsSlot(ctorKeys, elems),
          `[${_Str_join(
            "",
            map((_: Pattern) => ",", elems),
          )} ...${name}]`,
        ]) as Option<string[]>)
      : (None as Option<string[]>);
  }
  return None as Option<string[]>;
};
const patReads$ = (ctorKeys: Map<string, string[]>, p: Pattern): string[] => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      return concat(patReads$(ctorKeys, pat), [name]);
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr(
        [] as string[],
        (first: Pattern) => patReads$(ctorKeys, first),
        _Array_head(alts),
      );
    }
    default: {
      const $match$ = restReads(ctorKeys, p);
      switch ($match$._tag) {
        case "Some": {
          const { value: reads } = $match$;
          return filter((s: string) => s !== "", reads);
        }
        case "None": {
          const s: string = patSlot$(ctorKeys, p);
          return s === "" ? ([] as string[]) : [s];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
};
export const patReads: _Curry<[ctorKeys: Map<string, string[]>, p: Pattern], string[]> = _curry(
  2,
  patReads$,
);
const readsSlot = (first: string, reads: string[]): string =>
  _Str_join(
    ", ",
    _Array_prepend(
      first,
      map((s: string) => `${s} = ${first}`, reads),
    ),
  );
const patSlot$ = (ctorKeys: Map<string, string[]>, p: Pattern): string => {
  const $match = p;
  if ($match._tag === "PAs") {
    const { pat, name } = $match;
    return readsSlot(name, patReads$(ctorKeys, pat));
  }
  if ($match._tag === "PBind") {
    const { name } = $match;
    return name;
  }
  if ($match._tag === "PWild") {
    return "";
  }
  if ($match._tag === "PUnit") {
    return "";
  }
  if ($match._tag === "PLit") {
    return "";
  }
  if ($match._tag === "PBool") {
    return "";
  }
  if ($match._tag === "PStr") {
    return "";
  }
  if (
    $match._tag === "PList" &&
    $match.elems.length === 0 &&
    $match.rest._tag === "Some" &&
    $match.rest.value._tag === "PBind"
  ) {
    const {
      rest: {
        value: { name },
      },
    } = $match as Extract<Pattern, { _tag: "PList" }> & {
      rest: Extract<Extract<Pattern, { _tag: "PList" }>["rest"], { _tag: "Some" }> & {
        value: Extract<
          Extract<Extract<Pattern, { _tag: "PList" }>["rest"], { _tag: "Some" }>["value"],
          { _tag: "PBind" }
        >;
      };
    };
    return name;
  }
  if ($match._tag === "PList") {
    return "";
  }
  if ($match._tag === "PCtor") {
    const { ctor, args, ns } = $match;
    const entries: string[] = pctorEntries(ctorKeys, ctorKeyOf(ctor, ns), args, 0);
    return length(entries) === 0 ? "" : `{ ${_Str_join(", ", entries)} }`;
  }
  if ($match._tag === "PRecord") {
    const { fields } = $match;
    const entries: string[] = precordEntries(ctorKeys, fields, 0);
    return length(entries) === 0 ? "" : `{ ${_Str_join(", ", entries)} }`;
  }
  if ($match._tag === "PTuple") {
    const { elems } = $match;
    return elemsSlot(ctorKeys, elems);
  }
  if ($match._tag === "PArr") {
    const { elems, rest } = $match;
    const $match$ = _tuple(rest, restReads(ctorKeys, p));
    if ($match$[1]._tag === "Some") {
      const [, { value: reads }] = $match$ as [
        [Option<Pattern>, Option<string[]>][0],
        Extract<[Option<Pattern>, Option<string[]>][1], { _tag: "Some" }>,
      ];
      return readsSlot(arrTemp(ctorKeys), reads);
    }
    if (
      $match$[0]._tag === "Some" &&
      $match$[0].value._tag === "PBind" &&
      $match$[1]._tag === "None"
    ) {
      const [
        {
          value: { name },
        },
      ] = $match$ as [
        Extract<[Option<Pattern>, Option<string[]>][0], { _tag: "Some" }> & {
          value: Extract<
            Extract<[Option<Pattern>, Option<string[]>][0], { _tag: "Some" }>["value"],
            { _tag: "PBind" }
          >;
        },
        Extract<[Option<Pattern>, Option<string[]>][1], { _tag: "None" }>,
      ];
      const slots: string[] = map((el: Pattern) => elemSlot(ctorKeys, el), elems);
      return `[${_Str_join(", ", _Array_append(`...${name}`, slots))}]`;
    }
    return elemsSlot(ctorKeys, elems);
  }
  if ($match._tag === "POr") {
    const { alts } = $match;
    const $match$ = _Array_head(alts);
    switch ($match$._tag) {
      case "Some": {
        const { value: first } = $match$;
        return patSlot$(ctorKeys, first);
      }
      case "None": {
        return "";
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
export const patSlot: _Curry<[ctorKeys: Map<string, string[]>, p: Pattern], string> = _curry(
  2,
  patSlot$,
);
/**
 * The key of the members of the union that a pattern at `sp` reads. Codegen puts them in
 * the map of the constructor keys, and no constructor can spell this name.
 */
export const placeKey: (sp: SpanAt) => string = (sp: SpanAt) => ` place ${show(spanKey(sp))}`;
const readsUnion$ = (ctorKeys: Map<string, string[]>, p: Pattern): boolean =>
  _Map_has(placeKey(patSpan(p)), ctorKeys);
/**
 * Does `p` read a union, so that it needs a test of the member?
 */
export const readsUnion: _Curry<[ctorKeys: Map<string, string[]>, p: Pattern], boolean> = _curry(
  2,
  readsUnion$,
);
const isObjectKind: (k: string) => boolean = (k: string) =>
  k === "object" || k === "array" || isTupleKind(k) || isRecordKind(k);
const objectCount: (kinds: string[]) => number = (kinds: string[]) =>
  length(filter((k: string) => k === "object", kinds));
const isTupleKind: (k: string) => boolean = (k: string) => _Str_startsWith("tuple ", k);
const isRecordKind: (k: string) => boolean = (k: string) => _Str_startsWith("record ", k);
const seqTests: <A>(kinds: A[], own: A, path: string) => string[] = _curry(
  3,
  <A>(kinds: A[], own: A, path: string) =>
    _Array_every((k: A) => eq(k, own), kinds) ? ([] as string[]) : [`Array.isArray(${path})`],
);
const objectTests = (kinds: string[], others: number, path: string): string[] =>
  _Array_every(isObjectKind, kinds) && others <= 0
    ? ([] as string[])
    : [`typeof ${path} === "object"`];
const tagKeys: (ctorKeys: Map<string, string[]>) => string[] = (ctorKeys: Map<string, string[]>) =>
  _Set_toArray(
    _Set_fromArray(
      _Array_prepend(
        "_tag",
        _Array_flatMap(
          (k: string) =>
            _Option_mapOr(
              [] as string[],
              (key: string) => [key],
              _Array_head(_Map_getOr([] as string[], k, ctorKeys)),
            ),
          filter(isTagEntry, _Map_keys(ctorKeys)),
        ),
      ),
    ),
  );
const hasLabel = (kind: string, label: string): boolean =>
  _Str_contains(` ${label} `, kind) || _Str_contains(` ${label}? `, kind);
const noTagTests = (ctorKeys: Map<string, string[]>, kinds: string[], path: string): string[] =>
  map(
    (key: string) => `!(${jsStringLit(key)} in ${path})`,
    filter(
      (key: string) => !_Array_some((k: string) => isRecordKind(k) && hasLabel(k, key), kinds),
      tagKeys(ctorKeys),
    ),
  );
const labelTests = (kinds: string[], fields: PatField[], path: string): string[] => {
  const records: string[] = filter(isRecordKind, kinds);
  return map(
    (l: string) => `${jsStringLit(l)} in ${path}`,
    filter(
      (l: string) =>
        !_Array_every((r: string) => _Str_contains(` ${l} `, r), records) &&
        !_Array_some((r: string) => _Str_contains(` ${l}? `, r), records),
      map((f: PatField) => f.label, fields),
    ),
  );
};
const listTest$ = (ctorKeys: Map<string, string[]>, p: Pattern, path: string): Option<string> =>
  _Option_map(
    (kinds: string[]) => {
      const isSeq: (a: string) => boolean = (k: string) => k === "array" || isTupleKind(k);
      const noArray: string = _Array_some(isSeq, kinds) ? ` && !Array.isArray(${path})` : "";
      return `typeof ${path} === "object" && Symbol.iterator in ${path}${noArray}`;
    },
    _Map_get(placeKey(patSpan(p)), ctorKeys),
  );
/**
 * The test that `path`, a value of a union, is the lazy `List` that `p` reads. `None`: every
 * value is one.
 */
export const listTest: _Curry<
  [ctorKeys: Map<string, string[]>, p: Pattern, path: string],
  Option<string>
> = _curry(3, listTest$);
const memberTests = (ctorKeys: Map<string, string[]>, p: Pattern, path: string): string[] => {
  const kindsAt: (a: SpanAt) => string[] = (sp: SpanAt) =>
    _Map_getOr([] as string[], placeKey(sp), ctorKeys);
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return _Option_mapOr([] as string[], (test: string) => [test], listTest$(ctorKeys, p, path));
    }
    case "PUnit": {
      const { span: sp } = $match;
      return _Array_every((k: string) => k === "unit", kindsAt(sp))
        ? ([] as string[])
        : [`${path} === undefined`];
    }
    case "PArr": {
      const { span: sp } = $match;
      return seqTests(kindsAt(sp), "array", path);
    }
    case "PTuple": {
      const { elems, span: sp } = $match;
      const own: string = `tuple ${show(length(elems))}`;
      const kinds: string[] = kindsAt(sp);
      const isOtherSeq: (a: string) => boolean = (k: string) =>
        (k === "array" || isTupleKind(k)) && k !== own;
      return concat(
        seqTests(kinds, own, path),
        _Array_some(isOtherSeq, kinds)
          ? [`${path}.length === ${show(length(elems))}`]
          : ([] as string[]),
      );
    }
    case "PCtor": {
      const { ctor, ns, span: sp } = $match;
      const kinds: string[] = kindsAt(sp);
      const [key, ,] = tagOf(ctorKeys, ctorKeyOf(ctor, ns));
      return concat(
        objectTests(kinds, objectCount(kinds) - 1, path),
        length(filter(isObjectKind, kinds)) > 1
          ? [`${jsStringLit(key)} in ${path}`]
          : ([] as string[]),
      );
    }
    case "PRecord": {
      const { fields, span: sp } = $match;
      const kinds: string[] = kindsAt(sp);
      return concat(
        concat(
          concat(
            objectTests(kinds, objectCount(kinds), path),
            _Array_some((k: string) => k === "array" || isTupleKind(k), kinds)
              ? [`!Array.isArray(${path})`]
              : ([] as string[]),
          ),
          objectCount(kinds) > 0 ? noTagTests(ctorKeys, kinds, path) : ([] as string[]),
        ),
        labelTests(kinds, fields, path),
      );
    }
    default: {
      return [] as string[];
    }
  }
};
const patConds$ = (ctorKeys: Map<string, string[]>, p: Pattern, path: string): string[] =>
  concat(memberTests(ctorKeys, p, path), partConds(ctorKeys, p, path));
/**
 * The tests of `p` on the value at `path`.
 */
export const patConds: _Curry<
  [ctorKeys: Map<string, string[]>, p: Pattern, path: string],
  string[]
> = _curry(3, patConds$);
const pctorConds = (
  ctorKeys: Map<string, string[]>,
  ctor: string,
  args: Pattern[],
  i: number,
  path: string,
): string[] => {
  const $match = _Array_get(i, args);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: a } = $match;
      return _Array_concat(
        patConds$(ctorKeys, a, `${path}.${patternKeyAt(ctorKeys, ctor, i)}`),
        pctorConds(ctorKeys, ctor, args, i + 1, path),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const precordConds = (
  ctorKeys: Map<string, string[]>,
  fields: PatField[],
  i: number,
  path: string,
): string[] => {
  const $match = _Array_get(i, fields);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: f } = $match;
      return _Array_concat(
        patConds$(ctorKeys, f.pat, `${path}.${f.label}`),
        precordConds(ctorKeys, fields, i + 1, path),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const ptupleConds = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  i: number,
  path: string,
): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      return _Array_concat(
        patConds$(ctorKeys, el, `${path}[${show(i)}]`),
        ptupleConds(ctorKeys, elems, i + 1, path),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const parrConds = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  i: number,
  path: string,
): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      return _Array_concat(
        patConds$(ctorKeys, el, `${path}[${show(i)}]`),
        parrConds(ctorKeys, elems, i + 1, path),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const partConds = (ctorKeys: Map<string, string[]>, p: Pattern, path: string): string[] => {
  const $match = p;
  if ($match._tag === "PAs") {
    const { pat } = $match;
    return patConds$(ctorKeys, pat, path);
  }
  if ($match._tag === "PWild") {
    return [] as string[];
  }
  if ($match._tag === "PUnit") {
    return [] as string[];
  }
  if ($match._tag === "PBind") {
    return [] as string[];
  }
  if ($match._tag === "PList") {
    return [] as string[];
  }
  if ($match._tag === "PLit") {
    return [`${path} === ${litValue(p)}`];
  }
  if ($match._tag === "PBool") {
    return [`${path} === ${litValue(p)}`];
  }
  if ($match._tag === "PStr") {
    return [`${path} === ${litValue(p)}`];
  }
  if ($match._tag === "PCtor") {
    const { ctor, args, ns } = $match;
    const ck: string = ctorKeyOf(ctor, ns);
    const [key, lit] = tagOf(ctorKeys, ck);
    return _Array_prepend(
      `${path}.${key} === ${jsStringLit(lit)}`,
      pctorConds(ctorKeys, ck, args, 0, path),
    );
  }
  if ($match._tag === "PRecord") {
    const { fields } = $match;
    return precordConds(ctorKeys, fields, 0, path);
  }
  if ($match._tag === "PTuple") {
    const { elems } = $match;
    return ptupleConds(ctorKeys, elems, 0, path);
  }
  if ($match._tag === "PArr" && $match.elems.length === 0 && $match.rest._tag === "Some") {
    return [] as string[];
  }
  if ($match._tag === "PArr") {
    const { elems, rest } = $match;
    return _Array_prepend(
      `${path}.length ${_Option_isSome(rest) ? ">=" : "==="} ${show(length(elems))}`,
      parrConds(ctorKeys, elems, 0, path),
    );
  }
  if ($match._tag === "POr") {
    const { alts } = $match;
    const altCond: (a: Pattern) => string = (alt: Pattern) => {
      const conds: string[] = patConds$(ctorKeys, alt, path);
      return length(conds) === 0
        ? "true"
        : _Str_join(
            " && ",
            map((c: string) => `(${c})`, conds),
          );
    };
    return [
      `(${_Str_join(
        " || ",
        map((alt: Pattern) => `(${altCond(alt)})`, alts),
      )})`,
    ];
  }
  throw new Error("non-exhaustive match");
};
const orNeedsSplit = (ctorKeys: Map<string, string[]>, p: Pattern): boolean => {
  const $match = p;
  switch ($match._tag) {
    case "POr": {
      const { alts } = $match;
      const $match$ = _Array_head(alts);
      switch ($match$._tag) {
        case "Some": {
          const { value: first } = $match$;
          return someOf(
            (alt: Pattern) => patSlot$(ctorKeys, alt) !== patSlot$(ctorKeys, first),
            alts,
          );
        }
        case "None": {
          return false;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "PAs": {
      const { pat } = $match;
      return orNeedsSplit(ctorKeys, pat);
    }
    default: {
      return false;
    }
  }
};
const orAlts: (p: Pattern) => Pattern[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "POr": {
      const { alts } = $match;
      return alts;
    }
    case "PAs": {
      const { pat, name, nameSpan, span: sp } = $match;
      const $match$ = pat;
      switch ($match$._tag) {
        case "POr": {
          const { alts } = $match$;
          return map((q: Pattern) => Ast.PAs(q, name, nameSpan, sp), alts);
        }
        default: {
          return [p];
        }
      }
    }
    default: {
      return [p];
    }
  }
};
export const splitOrArms: <A>(
  ctorKeys: Map<string, string[]>,
  arms: ({ pattern: Pattern } & A)[],
) => ({ pattern: Pattern } & A)[] = _curry(
  2,
  <A>(ctorKeys: Map<string, string[]>, arms: ({ pattern: Pattern } & A)[]) =>
    reduce(
      _curry(2, (acc: ({ pattern: Pattern } & A)[], a: { pattern: Pattern } & A) =>
        orNeedsSplit(ctorKeys, a.pattern)
          ? _Array_concat(
              acc,
              map((q: Pattern) => ({ ...a, pattern: q }), orAlts(a.pattern)),
            )
          : _Array_append(a, acc),
      ),
      [] as ({ pattern: Pattern } & A)[],
      arms,
    ),
);
/**
 * A field's refined type when its sub-pattern narrows it, else `None` — a
 * bind/wildcard/literal needs no narrowing and keeps its declared type.
 * Tuple and array sub-patterns recurse: a ctor under `[Call(f, [g], _, _)]`
 * is two slots down, and without this the predicate stopped at the top level
 * while the handler destructured all the way (TS2339 on the inner field).
 */
const fieldRefine = (
  ctorKeys: Map<string, string[]>,
  p: Pattern,
  fieldBase: string,
): Option<string> => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      return Some(patTarget$(ctorKeys, p, fieldBase)) as Option<string>;
    }
    case "PRecord": {
      const t: string = patTarget$(ctorKeys, p, fieldBase);
      return t === fieldBase ? (None as Option<string>) : (Some(t) as Option<string>);
    }
    case "PTuple": {
      const t: string = patTarget$(ctorKeys, p, fieldBase);
      return t === fieldBase ? (None as Option<string>) : (Some(t) as Option<string>);
    }
    case "PArr": {
      const t: string = patTarget$(ctorKeys, p, fieldBase);
      return t === fieldBase ? (None as Option<string>) : (Some(t) as Option<string>);
    }
    case "PAs": {
      const { pat } = $match;
      const $match$ = pat;
      switch ($match$._tag) {
        case "PLit": {
          return Some("number") as Option<string>;
        }
        case "PBool": {
          return Some("boolean") as Option<string>;
        }
        default: {
          return readsUnion$(ctorKeys, pat) || length(patBinds(pat)) > 0
            ? fieldRefine(ctorKeys, pat, fieldBase)
            : (None as Option<string>);
        }
      }
    }
    default: {
      return None as Option<string>;
    }
  }
};
const ctorRefines = (
  ctorKeys: Map<string, string[]>,
  args: Pattern[],
  keys: string[],
  member: string,
  i: number,
): string[] => {
  const $match = _Array_get(i, args);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: a } = $match;
      const rest: string[] = ctorRefines(ctorKeys, args, keys, member, i + 1);
      const key: string = _Option_unwrapOr(`_${show(i)}`, _Array_get(i, keys));
      const $match$ = fieldRefine(ctorKeys, a, `${member}[${jsStringLit(key)}]`);
      switch ($match$._tag) {
        case "Some": {
          const { value: sub } = $match$;
          return _Array_prepend(`${jsStringLit(key)}: ${sub}`, rest);
        }
        case "None": {
          return rest;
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
const recordRefines = (
  ctorKeys: Map<string, string[]>,
  fields: PatField[],
  base: string,
  i: number,
): string[] => {
  const $match = _Array_get(i, fields);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: f } = $match;
      const rest: string[] = recordRefines(ctorKeys, fields, base, i + 1);
      const $match$ = fieldRefine(ctorKeys, f.pat, `${base}[${jsStringLit(f.label)}]`);
      switch ($match$._tag) {
        case "Some": {
          const { value: sub } = $match$;
          return _Array_prepend(`${jsStringLit(f.label)}: ${sub}`, rest);
        }
        case "None": {
          return rest;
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
/**
 * A tuple slot is indexed positionally, so each element has its own base.
 */
const tupleSlotBase: <A>(base: string, i: A) => string = _curry(
  2,
  <A>(base: string, i: A) => `(${base})[${show(i)}]`,
);
const tupleTargets = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  base: string,
  i: number,
): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      const slotBase: string = tupleSlotBase(base, i);
      return _Array_prepend(
        _Option_unwrapOr(slotBase, fieldRefine(ctorKeys, el, slotBase)),
        tupleTargets(ctorKeys, elems, base, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const tupleRefines = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  base: string,
  i: number,
): boolean => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: el } = $match;
      return (
        _Option_isSome(fieldRefine(ctorKeys, el, tupleSlotBase(base, i))) ||
        tupleRefines(ctorKeys, elems, base, i + 1)
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Array elements all share one element base (`T[number]`).
 */
const arrTargets = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  elemBase: string,
  i: number,
): string[] => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: el } = $match;
      return _Array_prepend(
        _Option_unwrapOr(elemBase, fieldRefine(ctorKeys, el, elemBase)),
        arrTargets(ctorKeys, elems, elemBase, i + 1),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const arrRefines = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  elemBase: string,
  i: number,
): boolean => {
  const $match = _Array_get(i, elems);
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: el } = $match;
      return (
        _Option_isSome(fieldRefine(ctorKeys, el, elemBase)) ||
        arrRefines(ctorKeys, elems, elemBase, i + 1)
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fieldWant = (kinds: string[], f: PatField): string =>
  _Array_every((k: string) => _Str_contains(` =${f.label} `, k), filter(isRecordKind, kinds))
    ? literalText(f.pat)
    : "unknown";
const literalText: (p: Pattern) => string = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PLit") {
        return litValue(p);
      }
      if ($loopMatch._tag === "PBool") {
        return litValue(p);
      }
      if ($loopMatch._tag === "PStr") {
        return litValue(p);
      }
      return "unknown";
    }
  }
};
const memberOf = (ctorKeys: Map<string, string[]>, p: Pattern, base: string): string => {
  const $match = p;
  {
    if (!readsUnion$(ctorKeys, p)) {
      return base;
    }
  }
  if ($match._tag === "PRecord") {
    const { fields, span: sp } = $match;
    const kinds: string[] = _Map_getOr([] as string[], placeKey(sp), ctorKeys);
    const labels: string[] = map((f: PatField) => {
      const isOptional: boolean = _Array_some(
        (k: string) => _Str_contains(` ${f.label}? `, k),
        kinds,
      );
      return `${jsStringLit(f.label)}${isOptional ? "?" : ""}: ${fieldWant(kinds, f)}`;
    }, fields);
    return `Extract<${base}, { ${_Str_join("; ", labels)} }>`;
  }
  if ($match._tag === "PTuple") {
    const { elems } = $match;
    return `Extract<${base}, [${_Str_join(
      ", ",
      map((_: Pattern) => "unknown", elems),
    )}]>`;
  }
  if ($match._tag === "PArr") {
    return `Extract<${base}, unknown[]>`;
  }
  return base;
};
const patTarget$ = (ctorKeys: Map<string, string[]>, p: Pattern, base: string): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return patTarget$(ctorKeys, pat, base);
    }
    case "PCtor": {
      const { ctor, args, ns } = $match;
      const ck: string = ctorKeyOf(ctor, ns);
      const [key, lit] = tagOf(ctorKeys, ck);
      const member: string = `Extract<${base}, { ${key}: ${jsStringLit(lit)} }>`;
      const keys: string[] = _Option_unwrapOr([] as string[], _Map_get(ck, ctorKeys));
      const refines: string[] = ctorRefines(ctorKeys, args, keys, member, 0);
      return length(refines) === 0 ? member : `${member} & { ${_Str_join("; ", refines)} }`;
    }
    case "PRecord": {
      const { fields } = $match;
      const at: string = memberOf(ctorKeys, p, base);
      const refines: string[] = recordRefines(ctorKeys, fields, at, 0);
      return length(refines) === 0 ? at : `${at} & { ${_Str_join("; ", refines)} }`;
    }
    case "PTuple": {
      const { elems } = $match;
      const at: string = memberOf(ctorKeys, p, base);
      return !tupleRefines(ctorKeys, elems, at, 0)
        ? at
        : `[${_Str_join(", ", tupleTargets(ctorKeys, elems, at, 0))}]`;
    }
    case "PArr": {
      const { elems, rest: restOpt } = $match;
      const at: string = memberOf(ctorKeys, p, base);
      const rest: string = at === base ? at : `(${at})[number][]`;
      const elemBase: string = `(${at})[number]`;
      if (!arrRefines(ctorKeys, elems, elemBase, 0)) {
        return at;
      } else {
        const heads: string = _Str_join(", ", arrTargets(ctorKeys, elems, elemBase, 0));
        const $match$ = restOpt;
        switch ($match$._tag) {
          case "Some": {
            return `[${heads}, ...${rest}]`;
          }
          case "None": {
            return `[${heads}]`;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
    default: {
      return base;
    }
  }
};
/**
 * Refine `base` by everything the pattern structurally tests. An or-pattern
 * keeps the base — per-alternative narrowing would need a union target.
 */
export const patTarget: _Curry<
  [ctorKeys: Map<string, string[]>, p: Pattern, base: string],
  string
> = _curry(3, patTarget$);
