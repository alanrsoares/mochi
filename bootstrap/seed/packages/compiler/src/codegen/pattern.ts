import type { PatField, Pattern } from "../ast/ast";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _List_concat,
  _Map_get,
  _Option_flatMap,
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _Str_join,
  _curry,
  _keyOf,
  _list,
  _tuple,
  concat,
  filter,
  length,
  map,
  reduce,
  show,
  sub,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { jsStringLit, litValue } from "./literals";
import { tagOf, ctorKeyOf } from "../ast/ctors";
const someOfFrom: <A>(f: (a: A) => boolean, xs: A[], i: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i: number) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, xs);
        if ($loopMatch._tag === "None") {
          return false;
        }
        if ($loopMatch._tag === "Some") {
          const { value: x } = $loopMatch;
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
        throw new Error("non-exhaustive match");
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
      {
        const $loopMatch = _Array_get(i, xs);
        if ($loopMatch._tag === "None") {
          return true;
        }
        if ($loopMatch._tag === "Some") {
          const { value: x } = $loopMatch;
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
        throw new Error("non-exhaustive match");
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
const aliasDestructure: (p: Pattern) => boolean = (p: Pattern) =>
  ((_v) =>
    _v._tag === "PAs" && _v.pat._tag === "PBind"
      ? true
      : _v._tag === "PAs" && _v.pat._tag === "PWild"
        ? false
        : _v._tag === "PAs"
          ? true
          : _v._tag === "PArr" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
            ? (({ elems }) => someOf(aliasDestructure, elems))(
                _v as Extract<Pattern, { _tag: "PArr" }> & {
                  rest: Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }> & {
                    value: Extract<
                      Extract<
                        Extract<Pattern, { _tag: "PArr" }>["rest"],
                        { _tag: "Some" }
                      >["value"],
                      { _tag: "PBind" }
                    >;
                  };
                },
              )
            : false)(p);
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
const elemsSlot = (ctorKeys: Map<string, string[]>, elems: Pattern[]): string =>
  someOf(aliasDestructure, elems)
    ? ((entries: string[]) => (length(entries) === 0 ? "" : `{ ${_Str_join(", ", entries)} }`))(
        elemEntries(ctorKeys, elems, 0),
      )
    : ((slots: string[]) =>
        someOf((s: string) => s !== "", slots) ? `[${_Str_join(", ", slots)}]` : "")(
        map((el: Pattern) => elemSlot(ctorKeys, el), elems),
      );
const restReads = (ctorKeys: Map<string, string[]>, p: Pattern): Option<string[]> =>
  ((_v) =>
    _v._tag === "PArr" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
      ? (({
          elems,
          rest: {
            value: { name },
          },
        }) =>
          aliasDestructure(p)
            ? (Some([
                elemsSlot(ctorKeys, elems),
                `[${_Str_join(
                  "",
                  map((_: Pattern) => ",", elems),
                )} ...${name}]`,
              ]) as Option<string[]>)
            : (None as Option<string[]>))(
          _v as Extract<Pattern, { _tag: "PArr" }> & {
            rest: Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }> & {
              value: Extract<
                Extract<Extract<Pattern, { _tag: "PArr" }>["rest"], { _tag: "Some" }>["value"],
                { _tag: "PBind" }
              >;
            };
          },
        )
      : (None as Option<string[]>))(p);
const patReads$ = (ctorKeys: Map<string, string[]>, p: Pattern): string[] => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      return concat(patReads$(ctorKeys, pat), [name]);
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
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      return readsSlot(name, patReads$(ctorKeys, pat));
    }
    case "PBind": {
      const { name } = $match;
      return name;
    }
    case "PWild": {
      return "";
    }
    case "PUnit": {
      return "";
    }
    case "PLit": {
      return "";
    }
    case "PBool": {
      return "";
    }
    case "PStr": {
      return "";
    }
    case "PList": {
      return "";
    }
    case "PCtor": {
      const { ctor, args, ns } = $match;
      const entries: string[] = pctorEntries(ctorKeys, ctorKeyOf(ctor, ns), args, 0);
      return length(entries) === 0 ? "" : `{ ${_Str_join(", ", entries)} }`;
    }
    case "PRecord": {
      const { fields } = $match;
      const entries: string[] = precordEntries(ctorKeys, fields, 0);
      return length(entries) === 0 ? "" : `{ ${_Str_join(", ", entries)} }`;
    }
    case "PTuple": {
      const { elems } = $match;
      return elemsSlot(ctorKeys, elems);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return ((_v) =>
        _v[1]._tag === "Some"
          ? (([, { value: reads }]) => readsSlot(arrTemp(ctorKeys), reads))(
              _v as [
                [Option<Pattern>, Option<string[]>][0],
                Extract<[Option<Pattern>, Option<string[]>][1], { _tag: "Some" }>,
              ],
            )
          : _v[0]._tag === "Some" && _v[0].value._tag === "PBind" && _v[1]._tag === "None"
            ? (([
                {
                  value: { name },
                },
              ]) =>
                ((slots: string[]) => `[${_Str_join(", ", _Array_append(`...${name}`, slots))}]`)(
                  map((el: Pattern) => elemSlot(ctorKeys, el), elems),
                ))(
                _v as [
                  Extract<[Option<Pattern>, Option<string[]>][0], { _tag: "Some" }> & {
                    value: Extract<
                      Extract<[Option<Pattern>, Option<string[]>][0], { _tag: "Some" }>["value"],
                      { _tag: "PBind" }
                    >;
                  },
                  Extract<[Option<Pattern>, Option<string[]>][1], { _tag: "None" }>,
                ],
              )
            : elemsSlot(ctorKeys, elems))(_tuple(rest, restReads(ctorKeys, p)));
    }
    case "POr": {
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
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const patSlot: _Curry<[ctorKeys: Map<string, string[]>, p: Pattern], string> = _curry(
  2,
  patSlot$,
);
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
const patConds$ = (ctorKeys: Map<string, string[]>, p: Pattern, path: string): string[] => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return patConds$(ctorKeys, pat, path);
    }
    case "PWild": {
      return [] as string[];
    }
    case "PUnit": {
      return [] as string[];
    }
    case "PBind": {
      return [] as string[];
    }
    case "PList": {
      return [] as string[];
    }
    case "PLit": {
      return [`${path} === ${litValue(p)}`];
    }
    case "PBool": {
      return [`${path} === ${litValue(p)}`];
    }
    case "PStr": {
      return [`${path} === ${litValue(p)}`];
    }
    case "PCtor": {
      const { ctor, args, ns } = $match;
      const ck: string = ctorKeyOf(ctor, ns);
      return (([key, lit]: [string, string]) =>
        _Array_prepend(
          `${path}.${key} === ${jsStringLit(lit)}`,
          pctorConds(ctorKeys, ck, args, 0, path),
        ))(tagOf(ctorKeys, ck));
    }
    case "PRecord": {
      const { fields } = $match;
      return precordConds(ctorKeys, fields, 0, path);
    }
    case "PTuple": {
      const { elems } = $match;
      return ptupleConds(ctorKeys, elems, 0, path);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return _Array_prepend(
        `${path}.length ${_Option_isSome(rest) ? ">=" : "==="} ${show(length(elems))}`,
        parrConds(ctorKeys, elems, 0, path),
      );
    }
    case "POr": {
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
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const patConds: _Curry<
  [ctorKeys: Map<string, string[]>, p: Pattern, path: string],
  string[]
> = _curry(3, patConds$);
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
      return (([key, lit]: [string, string]) => {
        const member: string = `Extract<${base}, { ${key}: ${jsStringLit(lit)} }>`;
        const keys: string[] = _Option_unwrapOr([] as string[], _Map_get(ck, ctorKeys));
        const refines: string[] = ctorRefines(ctorKeys, args, keys, member, 0);
        return length(refines) === 0 ? member : `${member} & { ${_Str_join("; ", refines)} }`;
      })(tagOf(ctorKeys, ck));
    }
    case "PRecord": {
      const { fields } = $match;
      const refines: string[] = recordRefines(ctorKeys, fields, base, 0);
      return length(refines) === 0 ? base : `${base} & { ${_Str_join("; ", refines)} }`;
    }
    case "PTuple": {
      const { elems } = $match;
      return !tupleRefines(ctorKeys, elems, base, 0)
        ? base
        : `[${_Str_join(", ", tupleTargets(ctorKeys, elems, base, 0))}]`;
    }
    case "PArr": {
      const { elems, rest: restOpt } = $match;
      const elemBase: string = `(${base})[number]`;
      return !arrRefines(ctorKeys, elems, elemBase, 0)
        ? base
        : ((heads: string) => {
            const $match$ = restOpt;
            switch ($match$._tag) {
              case "Some": {
                return `[${heads}, ...${base}]`;
              }
              case "None": {
                return `[${heads}]`;
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })(_Str_join(", ", arrTargets(ctorKeys, elems, elemBase, 0)));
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
