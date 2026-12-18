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
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _Str_join,
  _curry,
  _keyOf,
  _list,
  concat,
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
const someOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => someOfFrom(f, xs, 0),
);
const patternKeyAt = (ctorKeys: Map<string, string[]>, ctor: string, i: number): string =>
  _Option_match(
    _Map_get(ctor, ctorKeys),
    () => `_${show(i)}`,
    (ks) => _Option_unwrapOr(`_${show(i)}`, _Array_get(i, ks)),
  );
const keyedSlot = (key: string, sub: string): string => (sub === key ? key : `${key}: ${sub}`);
const entrySlots = (ctorKeys: Map<string, string[]>, key: string, p: Pattern): string[] => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      return concat(entrySlots(ctorKeys, key, pat), [keyedSlot(key, name)]);
    }
    default: {
      const s: string = patSlot$(ctorKeys, p);
      return s === "" ? ([] as string[]) : [keyedSlot(key, s)];
    }
  }
};
const pctorEntries = (
  ctorKeys: Map<string, string[]>,
  ctor: string,
  args: Pattern[],
  i: number,
): string[] =>
  _Option_match(
    _Array_get(i, args),
    () => [] as string[],
    (a) =>
      concat(
        entrySlots(ctorKeys, patternKeyAt(ctorKeys, ctor, i), a),
        pctorEntries(ctorKeys, ctor, args, i + 1),
      ),
  );
const precordEntries = (ctorKeys: Map<string, string[]>, fields: PatField[], i: number): string[] =>
  _Option_match(
    _Array_get(i, fields),
    () => [] as string[],
    (f) => concat(entrySlots(ctorKeys, f.label, f.pat), precordEntries(ctorKeys, fields, i + 1)),
  );
const aliasDestructure: (p: Pattern) => boolean = (p: Pattern) =>
  ((_v) =>
    _v._tag === "PAs" && _v.pat._tag === "PBind"
      ? true
      : _v._tag === "PAs" && _v.pat._tag === "PWild"
        ? false
        : _v._tag === "PAs"
          ? true
          : false)(p);
const elemEntries = (ctorKeys: Map<string, string[]>, elems: Pattern[], i: number): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) => concat(entrySlots(ctorKeys, show(i), el), elemEntries(ctorKeys, elems, i + 1)),
  );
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
const patSlot$ = (ctorKeys: Map<string, string[]>, p: Pattern): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      const inner: string = patSlot$(ctorKeys, pat);
      return inner === "" ? name : `${name}, ${inner} = ${name}`;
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
        _v._tag === "Some" && _v.value._tag === "PBind"
          ? (({ value: { name } }) =>
              ((slots: string[]) => `[${_Str_join(", ", _Array_append(`...${name}`, slots))}]`)(
                map((el: Pattern) => elemSlot(ctorKeys, el), elems),
              ))(
              _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                  { _tag: "PBind" }
                >;
              },
            )
          : elemsSlot(ctorKeys, elems))(rest);
    }
    case "POr": {
      const { alts } = $match;
      return _Option_match(
        _Array_head(alts),
        () => "",
        (first) => patSlot$(ctorKeys, first),
      );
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
): string[] =>
  _Option_match(
    _Array_get(i, args),
    () => [] as string[],
    (a) =>
      _Array_concat(
        patConds$(ctorKeys, a, `${path}.${patternKeyAt(ctorKeys, ctor, i)}`),
        pctorConds(ctorKeys, ctor, args, i + 1, path),
      ),
  );
const precordConds = (
  ctorKeys: Map<string, string[]>,
  fields: PatField[],
  i: number,
  path: string,
): string[] =>
  _Option_match(
    _Array_get(i, fields),
    () => [] as string[],
    (f) =>
      _Array_concat(
        patConds$(ctorKeys, f.pat, `${path}.${f.label}`),
        precordConds(ctorKeys, fields, i + 1, path),
      ),
  );
const ptupleConds = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  i: number,
  path: string,
): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) =>
      _Array_concat(
        patConds$(ctorKeys, el, `${path}[${show(i)}]`),
        ptupleConds(ctorKeys, elems, i + 1, path),
      ),
  );
const parrConds = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  i: number,
  path: string,
): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) =>
      _Array_concat(
        patConds$(ctorKeys, el, `${path}[${show(i)}]`),
        parrConds(ctorKeys, elems, i + 1, path),
      ),
  );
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
      return _Option_match(
        _Array_head(alts),
        () => false,
        (first) =>
          someOf((alt: Pattern) => patSlot$(ctorKeys, alt) !== patSlot$(ctorKeys, first), alts),
      );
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
): string[] =>
  _Option_match(
    _Array_get(i, args),
    () => [] as string[],
    (a) => {
      const rest: string[] = ctorRefines(ctorKeys, args, keys, member, i + 1);
      const key: string = _Option_unwrapOr(`_${show(i)}`, _Array_get(i, keys));
      return _Option_match(
        fieldRefine(ctorKeys, a, `${member}[${jsStringLit(key)}]`),
        () => rest,
        (sub) => _Array_prepend(`${jsStringLit(key)}: ${sub}`, rest),
      );
    },
  );
const recordRefines = (
  ctorKeys: Map<string, string[]>,
  fields: PatField[],
  base: string,
  i: number,
): string[] =>
  _Option_match(
    _Array_get(i, fields),
    () => [] as string[],
    (f) => {
      const rest: string[] = recordRefines(ctorKeys, fields, base, i + 1);
      return _Option_match(
        fieldRefine(ctorKeys, f.pat, `${base}[${jsStringLit(f.label)}]`),
        () => rest,
        (sub) => _Array_prepend(`${jsStringLit(f.label)}: ${sub}`, rest),
      );
    },
  );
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
): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) => {
      const slotBase: string = tupleSlotBase(base, i);
      return _Array_prepend(
        _Option_unwrapOr(slotBase, fieldRefine(ctorKeys, el, slotBase)),
        tupleTargets(ctorKeys, elems, base, i + 1),
      );
    },
  );
const tupleRefines = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  base: string,
  i: number,
): boolean =>
  _Option_match(
    _Array_get(i, elems),
    () => false,
    (el) =>
      _Option_isSome(fieldRefine(ctorKeys, el, tupleSlotBase(base, i))) ||
      tupleRefines(ctorKeys, elems, base, i + 1),
  );
/**
 * Array elements all share one element base (`T[number]`).
 */
const arrTargets = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  elemBase: string,
  i: number,
): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) =>
      _Array_prepend(
        _Option_unwrapOr(elemBase, fieldRefine(ctorKeys, el, elemBase)),
        arrTargets(ctorKeys, elems, elemBase, i + 1),
      ),
  );
const arrRefines = (
  ctorKeys: Map<string, string[]>,
  elems: Pattern[],
  elemBase: string,
  i: number,
): boolean =>
  _Option_match(
    _Array_get(i, elems),
    () => false,
    (el) =>
      _Option_isSome(fieldRefine(ctorKeys, el, elemBase)) ||
      arrRefines(ctorKeys, elems, elemBase, i + 1),
  );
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
        : ((heads: string) =>
            _Option_match(
              restOpt,
              () => `[${heads}]`,
              () => `[${heads}, ...${base}]`,
            ))(_Str_join(", ", arrTargets(ctorKeys, elems, elemBase, 0)));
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
