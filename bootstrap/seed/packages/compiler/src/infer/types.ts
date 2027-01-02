import type { Expr, Pattern, Span } from "../ast/ast";
import type { Scheme } from "./schemes";
import type { Subst } from "../wasm/mono";

export type Ty =
  | { _tag: "TyVar"; id: number }
  | { _tag: "TyCon"; name: string; args: Ty[] }
  | { _tag: "TyFn"; from: Ty; to: Ty }
  | { _tag: "TyRecord"; row: Row }
  | { _tag: "TySingleton"; base: string; value: string }
  | { _tag: "TyOneOf"; members: Ty[] };
export type Row =
  | { _tag: "RowEmpty" }
  | { _tag: "RowVar"; id: number }
  | { _tag: "RowExtend"; label: string; fieldType: Ty; optional: boolean; rest: Row };
/**
 * One constructor's payload, written in that variant's parameter variables
 * (ADR 0138). `params` lines up with the `TyCon` arguments at a use site.
 */
export type VariantArm = { params: Ty[]; fields: Ty[] };
export type VariantInfo = { arms: VariantArm[] };
/**
 * TS's `Subst` (mutable Map pair) + `Fresh` (mutable counter) become one
 * immutable, threaded `St` — every fresh-var mint AND every unify call
 * returns a NEW St rather than mutating in place. Type vars and row vars
 * draw from the same `next` counter so ids never collide across the two
 * maps (mirrors types.ts's original Fresh).
 * Inferred type at a source span. Structural on purpose: types.mochi stays
 * AST-free (gen-prelude compiles it standalone), so ast.mochi's `Span` fits
 * this shape rather than being imported.
 */
export type SpanAt = { start: number; end: number };
/**
 * Who a binder span names, for hover's `let x: T` / `(parameter) x: T` lead
 * (ADR 0119). Mirrors src/infer.ts's `SymbolInfo`: `kind` is "let",
 * "parameter", "property" or "extern"; `doc` is a top-level `///` comment.
 */
export type BinderSym = { kind: string; name: string; doc: Option<string> };
/**
 * `sym` is set only where a name is bound (or a field read), never on a
 * plain expression or pattern node.
 */
export type TypeAt = { span: SpanAt; ty: Ty; sym: Option<BinderSym> };
/**
 * The strings that a variable has to accept. A pair and not an array, because a long list
 * adds them one at a time.
 */
export type Lits = { _tag: "OneLit"; _0: string } | { _tag: "BothLits"; _0: Lits; _1: Lits };
/**
 * `recorded` accumulates one entry per inferred Expr/Pattern node, newest
 * first (prepend is O(1)); `inferProgram` reverses it once so later
 * records win when two nodes share a span, matching src/infer.ts.
 *
 * `letSpans` / `letUses` are the ADR 0035 side-channel: every `let`'s VALUE
 * span, plus each type its body instantiated that binding at. src/infer.ts
 * keys both on the `Scheme` OBJECT (a JS `Map` over identities); Mochi has no
 * reference identity, so the key is the `spanKey` of the value span instead —
 * unique per binding by construction, and the same key that the TS backend
 * uses when it looks the annotation back up.
 *
 * `St` is copied on every step, so its growing parts are chunked:
 * `tv` / `rv` hold `ID_CHUNK` variable ids per inner map (`idGet` / `idSet`),
 * and `recorded` appends to a short `cur` array that moves to `full` when it
 * reaches `ID_CHUNK` entries (`recordedTypes` flattens it).
 */
export type Recorded = { cur: TypeAt[]; full: TypeAt[][] };
export type St = {
  tv: Map<number, Map<number, Ty>>;
  lits: Map<number, Map<number, Lits>>;
  rv: Map<number, Map<number, Row>>;
  next: number;
  recorded: Recorded;
  letSpans: Map<number, SpanAt>;
  letUses: Map<number, Ty[]>;
  eqVars: Set<number>;
  ordVars: Set<number>;
  eqRows: Set<number>;
  ordRows: Set<number>;
  variants: Map<string, VariantInfo>;
  marks: Map<number, string>;
};
/**
 * `lits`: the strings that a variable has to accept (ADR 0304), in chunks like `tv`. It can
 * become `string`, or a union with all of them.
 * Type vars that must stay eligible for `==` (ADR 0138). Not a dictionary:
 * the runtime walk is unchanged; unifying one of these with a `List` the
 * walk can reach is a type error.
 * Type vars that must stay eligible for `compare`. Stricter than `eqVars`:
 * the walk also enters `Map` keys and `Set` elements.
 * Variant payloads keyed by type name, so a `List` buried in a constructor
 * is visible even when it is not a type argument.
 * What inference decides about an AST node, by its span (`spanMark`): a
 * `let?` node's monad (`Option` or `Result`), or `optional` for a field
 * read of an optional row field. Inference returns the marked AST (ADR 0204).
 */
export type TypeErr = { message: string };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_every,
  _Array_flatMap,
  _Array_get,
  _Array_mapIndexed,
  _Array_prepend,
  _Array_some,
  _Array_tail,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_values,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Str_join,
  _curry,
  _done,
  _recur,
  _tuple,
  eq,
  exp,
  floor,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

export const TyVar = (id: number): Ty => ({ _tag: "TyVar", id });
export const TyCon = _curry(2, (name, args) => ({ _tag: "TyCon", name, args })) as (
  name: string,
  args: Ty[],
) => Ty;
export const TyFn = _curry(2, (from, to) => ({ _tag: "TyFn", from, to })) as (
  from: Ty,
  to: Ty,
) => Ty;
export const TyRecord = (row: Row): Ty => ({ _tag: "TyRecord", row });
export const TySingleton = _curry(2, (base, value) => ({ _tag: "TySingleton", base, value })) as (
  base: string,
  value: string,
) => Ty;
export const TyOneOf = (members: Ty[]): Ty => ({ _tag: "TyOneOf", members });
export const RowEmpty: Row = { _tag: "RowEmpty" };
export const RowVar = (id: number): Row => ({ _tag: "RowVar", id });
export const RowExtend = _curry(4, (label, fieldType, optional, rest) => ({
  _tag: "RowExtend",
  label,
  fieldType,
  optional,
  rest,
})) as (label: string, fieldType: Ty, optional: boolean, rest: Row) => Row;

export const tVar: (id: number) => Ty = (id: number) => TyVar(id);
const tCon$ = (name: string, args: Ty[]): Ty => TyCon(name, args);
export const tCon: _Curry<[name: string, args: Ty[]], Ty> = _curry(2, tCon$);
const tArrow$ = (fromT: Ty, toT: Ty): Ty => TyFn(fromT, toT);
export const tArrow: _Curry<[fromT: Ty, toT: Ty], Ty> = _curry(2, tArrow$);
export const tRecord: (row: Row) => Ty = (row: Row) => TyRecord(row);
export const tPrim: (name: string) => Ty = (name: string) => TyCon(name, [] as Ty[]);
export const tLit: (value: string) => Ty = (value: string) => TySingleton("string", value);
const typeEq = (a: Ty, b: Ty): boolean => {
  const $match = a;
  switch ($match._tag) {
    case "TyVar": {
      const { id: aid } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return aid === bid;
        }
        default: {
          return false;
        }
      }
    }
    case "TyCon": {
      const { name: aname, args: aargs } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyCon": {
          const { name: bname, args: bargs } = $match$;
          return aname === bname && length(aargs) === length(bargs) && typeEqList(aargs, bargs, 0);
        }
        default: {
          return false;
        }
      }
    }
    case "TyFn": {
      const { from: af, to: at } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyFn": {
          const { from: bf, to: bt } = $match$;
          return typeEq(af, bf) && typeEq(at, bt);
        }
        default: {
          return false;
        }
      }
    }
    case "TyRecord": {
      const { row: arow } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyRecord": {
          const { row: brow } = $match$;
          return rowEq(arow, brow);
        }
        default: {
          return false;
        }
      }
    }
    case "TySingleton": {
      const { base: abase, value: aval } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: bbase, value: bval } = $match$;
          return abase === bbase && aval === bval;
        }
        default: {
          return false;
        }
      }
    }
    case "TyOneOf": {
      const { members: am } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TyOneOf": {
          const { members: bm } = $match$;
          return length(am) === length(bm) && allMembersIn(am, bm, 0);
        }
        default: {
          return false;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const typeEqList = (as_: Ty[], bs: Ty[], i: number): boolean => {
  const $match = _Array_get(i, as_);
  switch ($match._tag) {
    case "None": {
      return true;
    }
    case "Some": {
      const { value: a } = $match;
      const $match$ = _Array_get(i, bs);
      switch ($match$._tag) {
        case "None": {
          return false;
        }
        case "Some": {
          const { value: b } = $match$;
          return typeEq(a, b) && typeEqList(as_, bs, i + 1);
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
const memberEqIn = (t: Ty, xs: Ty[], i: number): boolean => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < xs.length) {
      {
        const $loopMatch = xs[i];
        {
          const x = $loopMatch;
          if (typeEq(t, x)) {
            return true;
          } else {
            const $recur0 = t;
            const $recur1 = xs;
            const $recur2 = i + 1;
            t = $recur0;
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
};
const allMembersIn = (am: Ty[], bm: Ty[], i: number): boolean => {
  const $match = _Array_get(i, am);
  switch ($match._tag) {
    case "None": {
      return true;
    }
    case "Some": {
      const { value: m } = $match;
      return memberEqIn(m, bm, 0) && allMembersIn(am, bm, i + 1);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowEq = (a: Row, b: Row): boolean => {
  const $match = a;
  switch ($match._tag) {
    case "RowEmpty": {
      const $match$ = b;
      switch ($match$._tag) {
        case "RowEmpty": {
          return true;
        }
        default: {
          return false;
        }
      }
    }
    case "RowVar": {
      const { id: aid } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "RowVar": {
          const { id: bid } = $match$;
          return aid === bid;
        }
        default: {
          return false;
        }
      }
    }
    case "RowExtend": {
      const { label: al, fieldType: at, optional: ao, rest: ar } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "RowExtend": {
          const { label: bl, fieldType: bt, optional: bo, rest: br } = $match$;
          return al === bl && eq(ao, bo) && typeEq(at, bt) && rowEq(ar, br);
        }
        default: {
          return false;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const flattenUnionFrom = (members: Ty[], acc: Ty[], i: number): Ty[] => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < members.length) {
      {
        const $loopMatch = members[i];
        {
          const t = $loopMatch;
          {
            const $loopMatch = t;
            if ($loopMatch._tag === "TyOneOf") {
              const { members: ms } = $loopMatch;
              const $recur0 = members;
              const $recur1 = flattenUnionFrom(ms, acc, 0);
              const $recur2 = i + 1;
              members = $recur0;
              acc = $recur1;
              i = $recur2;
              continue;
            }
            const $recur0 = members;
            const $recur1 = memberEqIn(t, acc, 0) ? acc : _Array_append(t, acc);
            const $recur2 = i + 1;
            members = $recur0;
            acc = $recur1;
            i = $recur2;
            continue;
          }
        }
      }
    } else {
      return acc;
    }
  }
};
/**
 * Finite union. Keep singleton literal unions precise through generalization.
 */
export const tUnion: (members: Ty[]) => Ty = (members: Ty[]) => {
  const flat: Ty[] = flattenUnionFrom(members, [] as Ty[], 0);
  const $match = flat;
  if ($match.length === 0) {
    return tPrim("string");
  }
  if ($match.length === 1 && $match[0]._tag === "TySingleton") {
    return TyOneOf(flat);
  }
  if ($match.length === 1) {
    const [only] = $match;
    return only;
  }
  return TyOneOf(flat);
};
export const TUPLE: string = "tuple";
export const tTuple: (elems: Ty[]) => Ty = (elems: Ty[]) => TyCon(TUPLE, elems);
/**
 * The one-inhabitant type (ADR 0054), also the nullary-function domain (ADR
 * 0014): surface `() => T` and the call `f()` both use `unit -> T`. `unit` is an
 * ordinary primitive type name and `()` is its literal — value, type, pattern.
 */
export const UNIT: string = "unit";
export const tUnit = TyCon(UNIT, [] as Ty[]);
export const isUnit: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name, args } = $match;
      return name === UNIT && length(args) === 0;
    }
    default: {
      return false;
    }
  }
};
const takeArrows$ = (t: Ty, n: number): [Ty[], Ty] => {
  const $match = t;
  if ($match._tag === "TyFn") {
    const { from: fromT, to: toT } = $match;
    if (n > 0) {
      const [args, ret] = takeArrows$(toT, n - 1);
      return _tuple(_Array_prepend(fromT, args), ret);
    }
  }
  return _tuple([] as Ty[], t);
};
/**
 * The first `n` parameter types of a function type and the type after them. A
 * type with fewer arrows gives all of them.
 */
export const takeArrows: _Curry<[t: Ty, n: number], [Ty[], Ty]> = _curry(2, takeArrows$);
export const rVar: (id: number) => Row = (id: number) => RowVar(id);
const rExtend$ = (label: string, fieldType: Ty, rest: Row): Row =>
  RowExtend(label, fieldType, false, rest);
export const rExtend: _Curry<[label: string, fieldType: Ty, rest: Row], Row> = _curry(3, rExtend$);
const rField$ = (label: string, fieldType: Ty, rest: Row, optional: boolean): Row =>
  RowExtend(label, fieldType, optional, rest);
export const rField: _Curry<[label: string, fieldType: Ty, rest: Row, optional: boolean], Row> =
  _curry(4, rField$);
const showTypeArgs: (args: Ty[]) => string = (args: Ty[]) => _Str_join(", ", map(showType, args));
/**
 * `unit` renders as its literal `()` in every position (ADR 0054), which also
 * covers the nullary-arrow domain: `unit -> T` prints `() -> T` (ADR 0014).
 */
export const showType: (t: Ty) => string = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return `'t${show(id)}`;
    }
    case "TyCon": {
      const { name, args } = $match;
      const $match$ = args;
      if ($match$.length === 1) {
        const [elem] = $match$;
        if (name === "Array") {
          return `[${showType(elem)}]`;
        }
      }
      if ($match$.length === 0) {
        if (name === UNIT) {
          return "()";
        }
      }
      return name === TUPLE
        ? `(${showTypeArgs(args)})`
        : length(args) === 0
          ? name
          : `${name}<${showTypeArgs(args)}>`;
    }
    case "TyFn": {
      const { from, to } = $match;
      const fromS: string = ((_v) => (_v._tag === "TyFn" ? `(${showType(from)})` : showType(from)))(
        from,
      );
      return `${fromS} -> ${showType(to)}`;
    }
    case "TyRecord": {
      const { row } = $match;
      return showRow(row);
    }
    case "TySingleton": {
      const { base, value } = $match;
      return base === "string" ? show(value) : value;
    }
    case "TyOneOf": {
      const { members } = $match;
      return _Str_join(" | ", map(showType, members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * walk a row to its tail, collecting `label: type` field strings on the way
 */
const showRowFields: (row: Row) => [string[], Option<number>] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      const [fields, tailId] = showRowFields(rest);
      return _tuple(
        _Array_prepend(`${label}${optional ? "?" : ""}: ${showType(fieldType)}`, fields),
        tailId,
      );
    }
    case "RowVar": {
      const { id } = $match;
      return _tuple([] as string[], Some(id) as Option<number>);
    }
    case "RowEmpty": {
      return _tuple([] as string[], None as Option<number>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const showRow: (row: Row) => string = (row: Row) => {
  const [fields, tailId] = showRowFields(row);
  const tail: string = _Option_match(
    tailId,
    () => "",
    (id) => `${length(fields) === 0 ? "" : " "}| 'r${show(id)}`,
  );
  return length(fields) === 0 && tail === "" ? "{}" : `{ ${_Str_join(", ", fields)}${tail} }`;
};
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
const someOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => someOfFrom(f, xs, 0),
);

export const OneLit = (_0: string): Lits => ({ _tag: "OneLit", _0 });
export const BothLits = _curry(2, (_0, _1) => ({ _tag: "BothLits", _0, _1 })) as (
  _0: Lits,
  _1: Lits,
) => Lits;

export const mkSt: (start: number) => St = (start: number) => ({
  tv: new Map<number, Map<number, Ty>>(),
  lits: new Map<number, Map<number, Lits>>(),
  rv: new Map<number, Map<number, Row>>(),
  next: start,
  recorded: { cur: [] as TypeAt[], full: [] as TypeAt[][] },
  letSpans: new Map<number, SpanAt>(),
  letUses: new Map<number, Ty[]>(),
  eqVars: _Set_fromArray([] as number[]),
  ordVars: _Set_fromArray([] as number[]),
  eqRows: _Set_fromArray([] as number[]),
  ordRows: _Set_fromArray([] as number[]),
  variants: new Map<string, VariantInfo>(),
  marks: new Map<number, string>(),
});
const ID_CHUNK: number = 64;
/**
 * The binding for variable `id` in a chunked substitution.
 */
export const idGet: <A>(id: number, m: Map<number, Map<number, A>>) => Option<A> = _curry(
  2,
  <A>(id: number, m: Map<number, Map<number, A>>) => {
    const $match = _Map_get(floor(id / ID_CHUNK), m);
    switch ($match._tag) {
      case "Some": {
        const { value: chunk } = $match;
        return _Map_get(id, chunk);
      }
      case "None": {
        return None;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * Bind `id`, copying the outer map and one chunk rather than every binding.
 */
export const idSet: <A>(
  id: number,
  v: A,
  m: Map<number, Map<number, A>>,
) => Map<number, Map<number, A>> = _curry(
  3,
  <A>(id: number, v: A, m: Map<number, Map<number, A>>) => {
    const k: number = floor(id / ID_CHUNK);
    return _Map_set(k, _Map_set(id, v, _Map_getOr(new Map<number, A>(), k, m)), m);
  },
);
/**
 * Append an inferred type, and the binder it names if any, to the record log.
 */
const recordSymAt = (span: SpanAt, t: Ty, sym: Option<BinderSym>, st: St): St => {
  const rec: Recorded = st.recorded;
  const at: TypeAt = { span: span, ty: t, sym: sym };
  return {
    ...st,
    recorded:
      length(rec.cur) < ID_CHUNK
        ? { cur: _Array_append(at, rec.cur), full: rec.full }
        : { cur: [at], full: _Array_append(rec.cur, rec.full) },
  };
};
const recordAt$ = (span: SpanAt, t: Ty, st: St): St =>
  recordSymAt(span, t, None as Option<BinderSym>, st);
/**
 * Append an inferred node type to the threaded record log.
 */
export const recordAt: _Curry<[span: SpanAt, t: Ty, st: St], St> = _curry(3, recordAt$);
const recordBinder$ = (
  span: SpanAt,
  t: Ty,
  kind: string,
  name: string,
  doc: Option<string>,
  st: St,
): St => recordSymAt(span, t, Some({ kind: kind, name: name, doc: doc }) as Option<BinderSym>, st);
/**
 * Record the type bound at a binder's name span (ADR 0119).
 */
export const recordBinder: _Curry<
  [span: SpanAt, t: Ty, kind: string, name: string, doc: Option<string>, st: St],
  St
> = _curry(6, recordBinder$);
/**
 * The record log in the order it was written.
 */
export const recordedTypes: (st: St) => TypeAt[] = (st: St) =>
  _Array_concat(
    _Array_flatMap((c: TypeAt[]) => c, st.recorded.full),
    st.recorded.cur,
  );
const spanKeyOf: (sp: SpanAt) => number = (sp: SpanAt) => sp.start * 67108864 + sp.end;
const noteLet$ = (span: SpanAt, st: St): St => {
  const k: number = spanKeyOf(span);
  return {
    ...st,
    letSpans: _Map_set(k, span, st.letSpans),
    letUses: _Map_set(k, [] as Ty[], st.letUses),
  };
};
/**
 * Register a `let`'s value span as an ADR 0035 annotation candidate. Resets its
 * use list, mirroring src/infer.ts's `noteLet` (a re-noted scheme starts over).
 */
export const noteLet: _Curry<[span: SpanAt, st: St], St> = _curry(2, noteLet$);
const noteUse$ = (span: SpanAt, t: Ty, st: St): St => {
  const k: number = spanKeyOf(span);
  const $match = _Map_get(k, st.letUses);
  switch ($match._tag) {
    case "None": {
      return st;
    }
    case "Some": {
      const { value: uses } = $match;
      return { ...st, letUses: _Map_set(k, _Array_append(t, uses), st.letUses) };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Record one instantiation of a noted `let`. A span that was never noted (a
 * builtin, an import, a lambda param) is not a candidate and is dropped.
 */
export const noteUse: _Curry<[span: SpanAt, t: Ty, st: St], St> = _curry(3, noteUse$);
export const fail: <B>(message: string) => Result<B, TypeErr> = <B>(message: string) =>
  Err({ message: message }) as Result<B, TypeErr>;
export const freshVar: <A>(st: { next: number } & A) => [Ty, { next: number } & A] = <A>(
  st: { next: number } & A,
) => _tuple(tVar(st.next), { ...st, next: st.next + 1 });
export const freshRowVar: <A>(st: { next: number } & A) => [Row, { next: number } & A] = <A>(
  st: { next: number } & A,
) => _tuple(rVar(st.next), { ...st, next: st.next + 1 });
const resolve$ = (t: Ty, st: St): Ty => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyVar") {
        const { id } = $loopMatch;
        {
          const $loopMatch = idGet(id, st.tv);
          if ($loopMatch._tag === "Some") {
            const { value: next } = $loopMatch;
            const $recur0 = next;
            const $recur1 = st;
            t = $recur0;
            st = $recur1;
            continue;
          }
          if ($loopMatch._tag === "None") {
            return t;
          }
          throw new Error("non-exhaustive match");
        }
      }
      return t;
    }
  }
};
export const resolve: _Curry<[t: Ty, st: St], Ty> = _curry(2, resolve$);
const resolveRow$ = (r: Row, st: St): Row => {
  while (true) {
    {
      const $loopMatch = r;
      if ($loopMatch._tag === "RowVar") {
        const { id } = $loopMatch;
        {
          const $loopMatch = idGet(id, st.rv);
          if ($loopMatch._tag === "Some") {
            const { value: next } = $loopMatch;
            const $recur0 = next;
            const $recur1 = st;
            r = $recur0;
            st = $recur1;
            continue;
          }
          if ($loopMatch._tag === "None") {
            return r;
          }
          throw new Error("non-exhaustive match");
        }
      }
      return r;
    }
  }
};
export const resolveRow: _Curry<[r: Row, st: St], Row> = _curry(2, resolveRow$);
const zonk$ = (t: Ty, st: St): Ty => {
  const $match = zonked(t, st);
  switch ($match._tag) {
    case "Some": {
      const { value: z } = $match;
      return z;
    }
    case "None": {
      return t;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Fully apply the substitution ("zonk") — for display and assertions.
 * A type with no solved variable comes back as it is, not as a copy: most
 * types are large solved records, and inference zonks the type of each node.
 */
export const zonk: _Curry<[t: Ty, st: St], Ty> = _curry(2, zonk$);
/**
 * The zonked form of `t`, or `None` when no variable in it is solved. One walk
 * finds the solved variables and builds the new type, so the cost stays linear
 * in the size of the type, also when the solved variable is deep inside.
 */
const zonked = (t: Ty, st: St): Option<Ty> => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      const $match$ = idGet(id, st.tv);
      switch ($match$._tag) {
        case "Some": {
          const { value: next } = $match$;
          return Some(zonk$(resolve$(next, st), st)) as Option<Ty>;
        }
        case "None": {
          return None as Option<Ty>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "TyCon": {
      const { name, args } = $match;
      const $match$ = zonkedArgs(args, 0, st);
      switch ($match$._tag) {
        case "Some": {
          const { value: zs } = $match$;
          return Some(tCon$(name, zs)) as Option<Ty>;
        }
        case "None": {
          return None as Option<Ty>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "TyFn": {
      const { from, to } = $match;
      const $match$ = zonked(from, st);
      switch ($match$._tag) {
        case "Some": {
          const { value: f } = $match$;
          return Some(tArrow$(f, zonk$(to, st))) as Option<Ty>;
        }
        case "None": {
          const $match$$ = zonked(to, st);
          switch ($match$$._tag) {
            case "Some": {
              const { value: r } = $match$$;
              return Some(tArrow$(from, r)) as Option<Ty>;
            }
            case "None": {
              return None as Option<Ty>;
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
    case "TyRecord": {
      const { row } = $match;
      const $match$ = zonkedRow(row, st);
      switch ($match$._tag) {
        case "Some": {
          const { value: r } = $match$;
          return Some(tRecord(r)) as Option<Ty>;
        }
        case "None": {
          return None as Option<Ty>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "TySingleton": {
      return None as Option<Ty>;
    }
    case "TyOneOf": {
      const { members } = $match;
      const $match$ = zonkedArgs(members, 0, st);
      switch ($match$._tag) {
        case "Some": {
          const { value: ms } = $match$;
          return Some(tUnion(ms)) as Option<Ty>;
        }
        case "None": {
          return None as Option<Ty>;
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
const zonkedArgs = (args: Ty[], i: number, st: St): Option<Ty[]> => {
  let $args = args;
  let $i = i;
  let $st = st;
  while (true) {
    const args = $args,
      i = $i,
      st = $st;
    if (Number.isInteger(i) && i >= 0 && i < args.length) {
      {
        const $loopMatch = args[i];
        {
          const a = $loopMatch;
          {
            const $loopMatch = zonked(a, st);
            if ($loopMatch._tag === "Some") {
              const { value: z } = $loopMatch;
              return Some(
                _Array_mapIndexed(
                  _curry(2, (b: Ty, j: number) => (j < i ? b : j === i ? z : zonk$(b, st))),
                  args,
                ),
              ) as Option<Ty[]>;
            }
            if ($loopMatch._tag === "None") {
              const $recur0 = args;
              const $recur1 = i + 1;
              const $recur2 = st;
              $args = $recur0;
              $i = $recur1;
              $st = $recur2;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return None as Option<Ty[]>;
    }
  }
};
const zonkRow = (row: Row, st: St): Row => {
  const $match = zonkedRow(row, st);
  switch ($match._tag) {
    case "Some": {
      const { value: r } = $match;
      return r;
    }
    case "None": {
      return row;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const zonkedRow = (row: Row, st: St): Option<Row> => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return None as Option<Row>;
    }
    case "RowVar": {
      const { id } = $match;
      const $match$ = idGet(id, st.rv);
      switch ($match$._tag) {
        case "Some": {
          const { value: next } = $match$;
          return Some(zonkRow(resolveRow$(next, st), st)) as Option<Row>;
        }
        case "None": {
          return None as Option<Row>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      const $match$ = zonked(fieldType, st);
      switch ($match$._tag) {
        case "Some": {
          const { value: f } = $match$;
          return Some(rField$(label, f, zonkRow(rest, st), optional)) as Option<Row>;
        }
        case "None": {
          const $match$$ = zonkedRow(rest, st);
          switch ($match$$._tag) {
            case "Some": {
              const { value: r } = $match$$;
              return Some(rField$(label, fieldType, r, optional)) as Option<Row>;
            }
            case "None": {
              return None as Option<Row>;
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
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const occurs = (id: number, t: Ty, st: St): boolean => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TyVar": {
      const { id: rid } = $match;
      return rid === id;
    }
    case "TyCon": {
      const { args } = $match;
      return someOf((a: Ty) => occurs(id, a, st), args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return occurs(id, from, st) || occurs(id, to, st);
    }
    case "TyRecord": {
      const { row } = $match;
      return occursRow(id, row, st);
    }
    case "TySingleton": {
      return false;
    }
    case "TyOneOf": {
      const { members } = $match;
      return someOf((m: Ty) => occurs(id, m, st), members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const occursRow = (id: number, row: Row, st: St): boolean => {
  const $match = resolveRow$(row, st);
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return occurs(id, fieldType, st) || occursRow(id, rest, st);
    }
    default: {
      return false;
    }
  }
};
const rowVarOccurs = (id: number, row: Row, st: St): boolean => {
  const $match = resolveRow$(row, st);
  switch ($match._tag) {
    case "RowVar": {
      const { id: rid } = $match;
      return rid === id;
    }
    case "RowExtend": {
      const { fieldType, rest } = $match;
      return rowVarOccursInType(id, fieldType, st) || rowVarOccurs(id, rest, st);
    }
    case "RowEmpty": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowVarOccursInType = (id: number, t: Ty, st: St): boolean => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TyVar": {
      return false;
    }
    case "TyCon": {
      const { args } = $match;
      return someOf((a: Ty) => rowVarOccursInType(id, a, st), args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return rowVarOccursInType(id, from, st) || rowVarOccursInType(id, to, st);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowVarOccurs(id, row, st);
    }
    case "TySingleton": {
      return false;
    }
    case "TyOneOf": {
      const { members } = $match;
      return someOf((m: Ty) => rowVarOccursInType(id, m, st), members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isArrowT: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isCollection: (name: string) => boolean = (name: string) =>
  name === "Array" || name === "List" || name === "Set" || name === "Map" || name === "Dict";
const isTupleT: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return name === TUPLE;
    }
    default: {
      return false;
    }
  }
};
const tupleParenMsg = (a: Ty, b: Ty, shown: string): string =>
  !eq(isTupleT(a), isTupleT(b))
    ? `${shown} — ((a, b)) => takes one tuple; (a, b) => takes two arguments`
    : shown;
const collectionUnifyMsg = (aname: string, bname: string, shown: string): string => {
  if (aname === bname || !isCollection(aname) || !isCollection(bname)) {
    return shown;
  } else {
    const other: string = aname === "Array" ? bname : bname === "Array" ? aname : "";
    const hint: string =
      other === "List"
        ? "unqualified map/filter/length expect Array; use List.map"
        : other === "Set"
          ? "unqualified map/filter/length expect Array; convert with Set.toArray or use Set.*"
          : other === "Map"
            ? "unqualified map/filter/length expect Array; use Map.*"
            : `${aname} and ${bname} are distinct collections`;
    return `${shown} — ${hint}`;
  }
};
const known = (t: Ty, st: St): Ty => {
  const $match = resolve$(t, st);
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Option_mapOr(
        tVar(id),
        (lits: Lits) => tUnion(map(tLit, litStrs(lits))),
        idGet(id, st.lits),
      );
    }
    case "TyCon": {
      const { name, args } = $match;
      return tCon$(
        name,
        map((a: Ty) => known(a, st), args),
      );
    }
    case "TyFn": {
      const { from, to } = $match;
      return tArrow$(known(from, st), known(to, st));
    }
    case "TyRecord": {
      const { row } = $match;
      return tRecord(knownRow(row, st));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return tUnion(map((m: Ty) => known(m, st), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const knownRow = (row: Row, st: St): Row => {
  const $match = resolveRow$(row, st);
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField$(label, known(fieldType, st), knownRow(rest, st), optional);
    }
    default: {
      const end = $match;
      return end;
    }
  }
};
const shownIn$ = (t: Ty, st: St): string => showType(known(t, st));
/**
 * `showType` for an error text.
 */
export const shownIn: _Curry<[t: Ty, st: St], string> = _curry(2, shownIn$);
const unifyMismatch: <A>(ra: Ty, rb: Ty, st: St) => Result<A, TypeErr> = _curry(
  3,
  <A>(ra: Ty, rb: Ty, st: St) => {
    if (!eq(isArrowT(ra), isArrowT(rb))) {
      const [fn, val] = isArrowT(ra) ? _tuple(ra, rb) : _tuple(rb, ra);
      return fail(
        tupleParenMsg(
          ra,
          rb,
          `cannot unify ${shownIn$(ra, st)} with ${shownIn$(rb, st)} — a function (${shownIn$(fn, st)}) was used where a ${shownIn$(val, st)} was expected; a call may be missing an argument`,
        ),
      ) as Result<A, TypeErr>;
    } else {
      return fail(
        tupleParenMsg(ra, rb, `cannot unify ${shownIn$(ra, st)} with ${shownIn$(rb, st)}`),
      ) as Result<A, TypeErr>;
    }
  },
);
const unifyArgs = (as_: Ty[], bs: Ty[], i: number, st: St): Result<St, TypeErr> => {
  const $match = _Array_get(i, as_);
  switch ($match._tag) {
    case "None": {
      return Ok(st) as Result<St, TypeErr>;
    }
    case "Some": {
      const { value: a } = $match;
      const $match$ = _Array_get(i, bs);
      switch ($match$._tag) {
        case "None": {
          return Ok(st) as Result<St, TypeErr>;
        }
        case "Some": {
          const { value: b } = $match$;
          return _Result_flatMap((s1: St) => unifyArgs(as_, bs, i + 1, s1), unify$(a, b, st));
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
const isPrimT = (t: Ty, name: string): boolean => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return n === name && length(args) === 0;
    }
    default: {
      return false;
    }
  }
};
const isLitOnlyUnion: (members: Ty[]) => boolean = (members: Ty[]) => {
  const $match = members;
  if ($match.length === 0) {
    return true;
  }
  if ($match.length >= 1 && $match[0]._tag === "TySingleton") {
    const [, ...rest] = $match as [Extract<Ty[][number], { _tag: "TySingleton" }>, ...Ty[]];
    return isLitOnlyUnion(rest);
  }
  return false;
};
const litInUnionFrom = (lit: Ty, members: Ty[], i: number, st: St): Result<St, TypeErr> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < members.length) {
      {
        const $loopMatch = members[i];
        {
          const m = $loopMatch;
          {
            const $loopMatch = m;
            if ($loopMatch._tag === "TySingleton") {
              const { base, value } = $loopMatch;
              {
                const $loopMatch = lit;
                if ($loopMatch._tag === "TySingleton") {
                  const { base: lbase, value: lvalue } = $loopMatch;
                  if (base === lbase && value === lvalue) {
                    return Ok(st) as Result<St, TypeErr>;
                  } else {
                    const $recur0 = lit;
                    const $recur1 = members;
                    const $recur2 = i + 1;
                    const $recur3 = st;
                    lit = $recur0;
                    members = $recur1;
                    i = $recur2;
                    st = $recur3;
                    continue;
                  }
                }
                const $recur0 = lit;
                const $recur1 = members;
                const $recur2 = i + 1;
                const $recur3 = st;
                lit = $recur0;
                members = $recur1;
                i = $recur2;
                st = $recur3;
                continue;
              }
            }
            {
              const $loopMatch = unify$(lit, m, st);
              if ($loopMatch._tag === "Ok") {
                const { value: st1 } = $loopMatch;
                return Ok(st1) as Result<St, TypeErr>;
              }
              if ($loopMatch._tag === "Err") {
                const $recur0 = lit;
                const $recur1 = members;
                const $recur2 = i + 1;
                const $recur3 = st;
                lit = $recur0;
                members = $recur1;
                i = $recur2;
                st = $recur3;
                continue;
              }
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
    } else {
      return fail(
        `cannot unify ${shownIn$(lit, st)} with ${shownIn$(TyOneOf(members), st)}`,
      ) as Result<St, TypeErr>;
    }
  }
};
const unifyMemberAgainstUnionFrom = (
  member: Ty,
  members: Ty[],
  i: number,
  st: St,
): Result<St, TypeErr> => {
  const $match = member;
  if ($match._tag === "TySingleton") {
    return litInUnionFrom(member, members, 0, st);
  }
  {
    if (_Array_some((m: Ty) => eq(zonk$(m, st), zonk$(member, st)), members)) {
      return Ok(st) as Result<St, TypeErr>;
    }
  }
  return unifyConcreteAgainstUnionFrom(member, members, i, st);
};
/**
 * Split so `fail` sits beside `Ok` in one match (tsc-clean Result, ADR 0026).
 */
const unifyConcreteAgainstUnionFrom = (
  member: Ty,
  members: Ty[],
  i: number,
  st: St,
): Result<St, TypeErr> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < members.length) {
      {
        const $loopMatch = members[i];
        if ($loopMatch._tag === "TySingleton") {
          const $recur0 = member;
          const $recur1 = members;
          const $recur2 = i + 1;
          const $recur3 = st;
          member = $recur0;
          members = $recur1;
          i = $recur2;
          st = $recur3;
          continue;
        }
        {
          const m = $loopMatch;
          {
            const $loopMatch = unify$(member, m, st);
            if ($loopMatch._tag === "Ok") {
              const { value: st1 } = $loopMatch;
              return Ok(st1) as Result<St, TypeErr>;
            }
            if ($loopMatch._tag === "Err") {
              const $recur0 = member;
              const $recur1 = members;
              const $recur2 = i + 1;
              const $recur3 = st;
              member = $recur0;
              members = $recur1;
              i = $recur2;
              st = $recur3;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return fail(
        `cannot unify ${shownIn$(member, st)} with ${shownIn$(TyOneOf(members), st)}`,
      ) as Result<St, TypeErr>;
    }
  }
};
const unifyUnionMembersFrom = (members: Ty[], u: Ty, i: number, st: St): Result<St, TypeErr> => {
  const $match = _Array_get(i, members);
  switch ($match._tag) {
    case "None": {
      return Ok(st) as Result<St, TypeErr>;
    }
    case "Some": {
      const { value: m } = $match;
      const $match$ = u;
      switch ($match$._tag) {
        case "TyOneOf": {
          const { members: ums } = $match$;
          return _Result_flatMap(
            (s1: St) => unifyUnionMembersFrom(members, u, i + 1, s1),
            unifyMemberAgainstUnionFrom(m, ums, 0, st),
          );
        }
        default: {
          return Ok(st) as Result<St, TypeErr>;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unifyLitUnion = (a: Ty, b: Ty, st: St): Result<St, TypeErr> => {
  const $match = a;
  switch ($match._tag) {
    case "TySingleton": {
      const { base: abase, value: aval } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: bbase, value: bval } = $match$;
          return abase === bbase && aval === bval
            ? (Ok(st) as Result<St, TypeErr>)
            : (fail(`cannot unify ${shownIn$(a, st)} with ${shownIn$(b, st)}`) as Result<
                St,
                TypeErr
              >);
        }
        case "TyOneOf": {
          const { members } = $match$;
          return litInUnionFrom(a, members, 0, st);
        }
        default: {
          return isPrimT(b, abase)
            ? (Ok(st) as Result<St, TypeErr>)
            : (fail(`cannot unify ${shownIn$(a, st)} with ${shownIn$(b, st)}`) as Result<
                St,
                TypeErr
              >);
        }
      }
    }
    case "TyOneOf": {
      const { members: amembers } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          return litInUnionFrom(b, amembers, 0, st);
        }
        case "TyOneOf": {
          const { members: bmembers } = $match$;
          return _Result_flatMap(
            (s1: St) => unifyUnionMembersFrom(bmembers, a, 0, s1),
            unifyUnionMembersFrom(amembers, b, 0, st),
          );
        }
        default: {
          return fail(`cannot unify ${shownIn$(a, st)} with ${shownIn$(b, st)}`) as Result<
            St,
            TypeErr
          >;
        }
      }
    }
    default: {
      const $match$ = b;
      switch ($match$._tag) {
        case "TySingleton": {
          const { base: bbase } = $match$;
          return isPrimT(a, bbase)
            ? (Ok(st) as Result<St, TypeErr>)
            : (fail(`cannot unify ${shownIn$(a, st)} with ${shownIn$(b, st)}`) as Result<
                St,
                TypeErr
              >);
        }
        default: {
          return fail(`cannot unify ${shownIn$(a, st)} with ${shownIn$(b, st)}`) as Result<
            St,
            TypeErr
          >;
        }
      }
    }
  }
};
const unify$ = (a: Ty, b: Ty, st: St): Result<St, TypeErr> => {
  const ra: Ty = resolve$(a, st);
  const rb: Ty = resolve$(b, st);
  const $match = ra;
  switch ($match._tag) {
    case "TyVar": {
      const { id: aid } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return aid === bid ? (Ok(st) as Result<St, TypeErr>) : bindVar(aid, rb, false, st);
        }
        default: {
          return bindVar(aid, rb, false, st);
        }
      }
    }
    case "TyCon": {
      const { name: aname, args: aargs } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, true, st);
        }
        case "TyCon": {
          const { name: bname, args: bargs } = $match$;
          return aname === bname && length(aargs) === length(bargs)
            ? unifyArgs(aargs, bargs, 0, st)
            : (fail(
                tupleParenMsg(
                  ra,
                  rb,
                  collectionUnifyMsg(
                    aname,
                    bname,
                    `cannot unify ${shownIn$(ra, st)} with ${shownIn$(rb, st)}`,
                  ),
                ),
              ) as Result<St, TypeErr>);
        }
        case "TySingleton": {
          return unifyLitUnion(ra, rb, st);
        }
        case "TyOneOf": {
          return unifyLitUnion(ra, rb, st);
        }
        default: {
          return unifyMismatch(ra, rb, st) as Result<St, TypeErr>;
        }
      }
    }
    case "TyFn": {
      const { from: afrom, to: ato } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, true, st);
        }
        case "TyFn": {
          const { from: bfrom, to: bto } = $match$;
          return _Result_flatMap((s1: St) => unify$(ato, bto, s1), unify$(afrom, bfrom, st));
        }
        case "TySingleton": {
          return unifyLitUnion(ra, rb, st);
        }
        case "TyOneOf": {
          return unifyLitUnion(ra, rb, st);
        }
        default: {
          return unifyMismatch(ra, rb, st) as Result<St, TypeErr>;
        }
      }
    }
    case "TyRecord": {
      const { row: arow } = $match;
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, true, st);
        }
        case "TyRecord": {
          const { row: brow } = $match$;
          return unifyRows(arow, brow, st);
        }
        case "TySingleton": {
          return unifyLitUnion(ra, rb, st);
        }
        case "TyOneOf": {
          return unifyLitUnion(ra, rb, st);
        }
        default: {
          return unifyMismatch(ra, rb, st) as Result<St, TypeErr>;
        }
      }
    }
    case "TySingleton": {
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, true, st);
        }
        default: {
          return unifyLitUnion(ra, rb, st);
        }
      }
    }
    case "TyOneOf": {
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, true, st);
        }
        default: {
          return unifyLitUnion(ra, rb, st);
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const unify: _Curry<[a: Ty, b: Ty, st: St], Result<St, TypeErr>> = _curry(3, unify$);
/**
 * `==` / `compare` throw if their structural walk reaches a lazy `List` (ADR 0138).
 */
export const lazyListMsg: string =
  "cannot compare a lazy List: `==` and `compare` walk their operands structurally";
const obligateVar$ = (id: number, wantEq: boolean, wantOrd: boolean, st: St): St => ({
  ...st,
  eqVars: wantEq ? _Set_add(id, st.eqVars) : st.eqVars,
  ordVars: wantOrd ? _Set_add(id, st.ordVars) : st.ordVars,
});
export const obligateVar: _Curry<[id: number, wantEq: boolean, wantOrd: boolean, st: St], St> =
  _curry(4, obligateVar$);
const obligateRow$ = (id: number, wantEq: boolean, wantOrd: boolean, st: St): St => ({
  ...st,
  eqRows: wantEq ? _Set_add(id, st.eqRows) : st.eqRows,
  ordRows: wantOrd ? _Set_add(id, st.ordRows) : st.ordRows,
});
export const obligateRow: _Curry<[id: number, wantEq: boolean, wantOrd: boolean, st: St], St> =
  _curry(4, obligateRow$);
const varIdOf: (t: Ty) => number = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return id;
    }
    default: {
      return -1;
    }
  }
};
const rowIdOf: (row: Row) => number = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return id;
    }
    default: {
      return -1;
    }
  }
};
/**
 * Copy a row variable's eligibility onto the field and tail invented when an
 * open row grows a label. The walk will see both.
 */
const carryRowFlags = (id: number, field: Ty, tail: Row, st: St): St => {
  const wantEq: boolean = _Set_has(id, st.eqRows);
  const wantOrd: boolean = _Set_has(id, st.ordRows);
  return obligateRow$(
    rowIdOf(tail),
    wantEq,
    wantOrd,
    obligateVar$(varIdOf(field), wantEq, wantOrd, st),
  );
};
const impose = (
  wantEq: boolean,
  wantOrd: boolean,
  t: Ty,
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> =>
  wantEq || wantOrd
    ? imposeTy(wantEq, wantOrd, resolve$(t, st), seen, st)
    : (Ok(st) as Result<St, TypeErr>);
const imposeArgsFrom = (
  wantEq: boolean,
  wantOrd: boolean,
  args: Ty[],
  i: number,
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < args.length) {
      {
        const $loopMatch = args[i];
        {
          const a = $loopMatch;
          {
            const $loopMatch = impose(wantEq, wantOrd, a, seen, st);
            if ($loopMatch._tag === "Ok") {
              const { value: st1 } = $loopMatch;
              const $recur0 = wantEq;
              const $recur1 = wantOrd;
              const $recur2 = args;
              const $recur3 = i + 1;
              const $recur4 = seen;
              const $recur5 = st1;
              wantEq = $recur0;
              wantOrd = $recur1;
              args = $recur2;
              i = $recur3;
              seen = $recur4;
              st = $recur5;
              continue;
            }
            if ($loopMatch._tag === "Err") {
              const { error: e } = $loopMatch;
              return Err(e) as Result<St, TypeErr>;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return Ok(st) as Result<St, TypeErr>;
    }
  }
};
const substTy$ = (t: Ty, tmap: Map<number, Ty>): Ty => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Map_getOr(t, id, tmap);
    }
    case "TyCon": {
      const { name, args } = $match;
      return tCon$(
        name,
        map((a: Ty) => substTy$(a, tmap), args),
      );
    }
    case "TyFn": {
      const { from, to } = $match;
      return tArrow$(substTy$(from, tmap), substTy$(to, tmap));
    }
    case "TyRecord": {
      const { row } = $match;
      return tRecord(substRow(row, tmap));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return tUnion(map((m: Ty) => substTy$(m, tmap), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const substTy: _Curry<[t: Ty, tmap: Map<number, Ty>], Ty> = _curry(2, substTy$);
const substRow = (row: Row, tmap: Map<number, Ty>): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return row;
    }
    case "RowVar": {
      return row;
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField$(label, substTy$(fieldType, tmap), substRow(rest, tmap), optional);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const bindArmParams: <A>(params: Ty[], args: A[], acc: Map<number, A>) => Map<number, A> = _curry(
  3,
  <A>(params: Ty[], args: A[], acc: Map<number, A>) => {
    if (length(params) === 0 || length(args) === 0) {
      return acc;
    } else {
      const $match = _Array_get(0, params);
      if ($match._tag === "Some" && $match.value._tag === "TyVar") {
        const {
          value: { id },
        } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyVar" }>;
        };
        const $match$ = _Array_get(0, args);
        switch ($match$._tag) {
          case "Some": {
            const { value: a } = $match$;
            return bindArmParams(_Array_tail(params), _Array_tail(args), _Map_set(id, a, acc));
          }
          case "None": {
            return acc;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      return bindArmParams(_Array_tail(params), _Array_tail(args), acc);
    }
  },
);
const imposeArmFields = (
  wantEq: boolean,
  wantOrd: boolean,
  fields: Ty[],
  i: number,
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < fields.length) {
      {
        const $loopMatch = fields[i];
        {
          const f = $loopMatch;
          {
            const $loopMatch = impose(wantEq, wantOrd, f, seen, st);
            if ($loopMatch._tag === "Ok") {
              const { value: st1 } = $loopMatch;
              const $recur0 = wantEq;
              const $recur1 = wantOrd;
              const $recur2 = fields;
              const $recur3 = i + 1;
              const $recur4 = seen;
              const $recur5 = st1;
              wantEq = $recur0;
              wantOrd = $recur1;
              fields = $recur2;
              i = $recur3;
              seen = $recur4;
              st = $recur5;
              continue;
            }
            if ($loopMatch._tag === "Err") {
              const { error: e } = $loopMatch;
              return Err(e) as Result<St, TypeErr>;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return Ok(st) as Result<St, TypeErr>;
    }
  }
};
const imposeArmsFrom = (
  wantEq: boolean,
  wantOrd: boolean,
  arms: VariantArm[],
  args: Ty[],
  i: number,
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> => {
  let $wantEq = wantEq;
  let $wantOrd = wantOrd;
  let $arms = arms;
  let $args = args;
  let $i = i;
  let $seen = seen;
  let $st = st;
  while (true) {
    const wantEq = $wantEq,
      wantOrd = $wantOrd,
      arms = $arms,
      args = $args,
      i = $i,
      seen = $seen,
      st = $st;
    if (Number.isInteger(i) && i >= 0 && i < arms.length) {
      {
        const $loopMatch = arms[i];
        {
          const arm = $loopMatch;
          if (length(arm.params) === length(args)) {
            {
              const $loopMatch = imposeArmFields(
                wantEq,
                wantOrd,
                map(
                  (f: Ty) => substTy$(f, bindArmParams(arm.params, args, new Map<number, Ty>())),
                  arm.fields,
                ),
                0,
                seen,
                st,
              );
              if ($loopMatch._tag === "Ok") {
                const { value: st1 } = $loopMatch;
                const $recur0 = wantEq;
                const $recur1 = wantOrd;
                const $recur2 = arms;
                const $recur3 = args;
                const $recur4 = i + 1;
                const $recur5 = seen;
                const $recur6 = st1;
                $wantEq = $recur0;
                $wantOrd = $recur1;
                $arms = $recur2;
                $args = $recur3;
                $i = $recur4;
                $seen = $recur5;
                $st = $recur6;
                continue;
              }
              if ($loopMatch._tag === "Err") {
                const { error: e } = $loopMatch;
                return Err(e) as Result<St, TypeErr>;
              }
              throw new Error("non-exhaustive match");
            }
          } else {
            const $recur0 = wantEq;
            const $recur1 = wantOrd;
            const $recur2 = arms;
            const $recur3 = args;
            const $recur4 = i + 1;
            const $recur5 = seen;
            const $recur6 = st;
            $wantEq = $recur0;
            $wantOrd = $recur1;
            $arms = $recur2;
            $args = $recur3;
            $i = $recur4;
            $seen = $recur5;
            $st = $recur6;
            continue;
          }
        }
      }
    } else {
      return Ok(st) as Result<St, TypeErr>;
    }
  }
};
const imposeVariant = (
  wantEq: boolean,
  wantOrd: boolean,
  name: string,
  args: Ty[],
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> => {
  if (_Set_has(name, seen)) {
    return Ok(st) as Result<St, TypeErr>;
  } else {
    const $match = _Map_get(name, st.variants);
    switch ($match._tag) {
      case "None": {
        return Ok(st) as Result<St, TypeErr>;
      }
      case "Some": {
        const { value: info } = $match;
        return imposeArmsFrom(wantEq, wantOrd, info.arms, args, 0, _Set_add(name, seen), st);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};
const isHostOpaque = (name: string, st: St): boolean =>
  (name === "Task" || name === "Promise") && _Map_has(name, st.variants) === false;
const imposeTy = (
  wantEq: boolean,
  wantOrd: boolean,
  t: Ty,
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> => {
  const $match = t;
  if ($match._tag === "TyVar") {
    const { id } = $match;
    return Ok(obligateVar$(id, wantEq, wantOrd, st)) as Result<St, TypeErr>;
  }
  if ($match._tag === "TyCon" && $match.name === "List") {
    return fail(lazyListMsg) as Result<St, TypeErr>;
  }
  if ($match._tag === "TyCon") {
    const { name, args } = $match;
    if (isHostOpaque(name, st)) {
      return Ok(st) as Result<St, TypeErr>;
    } else {
      const $match$ = imposeArgsFrom(wantEq, wantOrd, args, 0, seen, st);
      switch ($match$._tag) {
        case "Ok": {
          const { value: st1 } = $match$;
          return imposeVariant(wantEq, wantOrd, name, args, seen, st1);
        }
        case "Err": {
          const { error: e } = $match$;
          return Err(e) as Result<St, TypeErr>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
  if ($match._tag === "TyFn") {
    return Ok(st) as Result<St, TypeErr>;
  }
  if ($match._tag === "TyRecord") {
    const { row } = $match;
    return imposeRow(wantEq, wantOrd, row, seen, st);
  }
  if ($match._tag === "TySingleton") {
    return Ok(st) as Result<St, TypeErr>;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return imposeArgsFrom(wantEq, wantOrd, members, 0, seen, st);
  }
  throw new Error("non-exhaustive match");
};
const imposeRow = (
  wantEq: boolean,
  wantOrd: boolean,
  row: Row,
  seen: Set<string>,
  st: St,
): Result<St, TypeErr> => {
  while (true) {
    {
      const $loopMatch = resolveRow$(row, st);
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType, rest } = $loopMatch;
        {
          const $loopMatch = impose(wantEq, wantOrd, fieldType, seen, st);
          if ($loopMatch._tag === "Ok") {
            const { value: st1 } = $loopMatch;
            const $recur0 = wantEq;
            const $recur1 = wantOrd;
            const $recur2 = rest;
            const $recur3 = seen;
            const $recur4 = st1;
            wantEq = $recur0;
            wantOrd = $recur1;
            row = $recur2;
            seen = $recur3;
            st = $recur4;
            continue;
          }
          if ($loopMatch._tag === "Err") {
            const { error: e } = $loopMatch;
            return Err(e) as Result<St, TypeErr>;
          }
          throw new Error("non-exhaustive match");
        }
      }
      if ($loopMatch._tag === "RowVar") {
        const { id } = $loopMatch;
        return Ok(obligateRow$(id, wantEq, wantOrd, st)) as Result<St, TypeErr>;
      }
      if ($loopMatch._tag === "RowEmpty") {
        return Ok(st) as Result<St, TypeErr>;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const litStrs: (lits: Lits) => string[] = (lits: Lits) => {
  let at: Lits = lits;
  let acc: Set<string> = new Set<string>();
  while (true) {
    const _step = ((_v) =>
      _v._tag === "OneLit"
        ? (({ _0: value }) => _done(_Set_toArray(_Set_add(value, acc))))(_v)
        : _v._tag === "BothLits" && _v._0._tag === "OneLit"
          ? (({ _0: { _0: value }, _1: more }) => _recur(more, _Set_add(value, acc)))(
              _v as Extract<Lits, { _tag: "BothLits" }> & {
                _0: Extract<Extract<Lits, { _tag: "BothLits" }>["_0"], { _tag: "OneLit" }>;
              },
            )
          : _v._tag === "BothLits" && _v._0._tag === "BothLits"
            ? (({ _0: { _0: a, _1: b }, _1: more }) => _recur(BothLits(a, BothLits(b, more)), acc))(
                _v as Extract<Lits, { _tag: "BothLits" }> & {
                  _0: Extract<Extract<Lits, { _tag: "BothLits" }>["_0"], { _tag: "BothLits" }>;
                },
              )
            : (() => {
                throw new Error("non-exhaustive match");
              })())(at);
    if (_step._tag === "recur") {
      [at, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const strVar$ = (value: string, st: St): [Ty, St] =>
  _tuple(tVar(st.next), { ...st, next: st.next + 1, lits: idSet(st.next, OneLit(value), st.lits) });
/**
 * The type of the string literal `value`: a variable that has to accept it (ADR 0304).
 */
export const strVar: _Curry<[value: string, st: St], [Ty, St]> = _curry(2, strVar$);
const litsInUnionFrom = (lits: string[], members: Ty[], i: number, st: St): Result<St, TypeErr> => {
  const $match = _Array_get(i, lits);
  switch ($match._tag) {
    case "None": {
      return Ok(st) as Result<St, TypeErr>;
    }
    case "Some": {
      const { value: lit } = $match;
      return _Result_flatMap(
        (st1: St) => litsInUnionFrom(lits, members, i + 1, st1),
        litInUnionFrom(tLit(lit), members, 0, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const acceptLits = (lits: string[], t: Ty, flip: boolean, st: St): Result<St, TypeErr> => {
  const $match = t;
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return litsInUnionFrom(lits, members, 0, st);
  }
  if ($match._tag === "TySingleton" && $match.base === "string") {
    const { value } = $match;
    if (_Array_every((lit: string) => lit === value, lits)) {
      return Ok(st) as Result<St, TypeErr>;
    }
  }
  {
    const shown: string = showType(tUnion(map(tLit, lits)));
    return flip
      ? (fail(`cannot unify ${shownIn$(t, st)} with ${shown}`) as Result<St, TypeErr>)
      : (fail(`cannot unify ${shown} with ${shownIn$(t, st)}`) as Result<St, TypeErr>);
  }
};
const bindVar = (id: number, t: Ty, flip: boolean, st: St): Result<St, TypeErr> => {
  const $match = idGet(id, st.lits);
  switch ($match._tag) {
    case "None": {
      return bindFree(id, t, st);
    }
    case "Some": {
      const { value: lits } = $match;
      const to: Ty = resolve$(t, st);
      const $match$ = to;
      if ($match$._tag === "TyVar") {
        const { id: other } = $match$;
        return bindFree(
          other,
          tVar(id),
          _Option_mapOr(
            st,
            (more: Lits) => ({ ...st, lits: idSet(id, BothLits(lits, more), st.lits) }),
            idGet(other, st.lits),
          ),
        );
      }
      if ($match$._tag === "TyCon" && $match$.name === "string" && $match$.args.length === 0) {
        return Ok({ ...st, tv: idSet(id, to, st.tv) }) as Result<St, TypeErr>;
      }
      return _Result_flatMap(
        (st1: St) => bindFree(id, to, st1),
        acceptLits(litStrs(lits), to, flip, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isStrVar$ = (id: number, st: St): boolean =>
  _Option_isSome(idGet(id, st.lits)) && _Option_isNone(idGet(id, st.tv));
/**
 * Whether nothing but strings is known about the variable `id`.
 */
export const isStrVar: _Curry<[id: number, st: St], boolean> = _curry(2, isStrVar$);
/**
 * Each variable that only strings are known about as `string`. Only for the state that
 * a module ends with.
 */
export const settleLits: (st: St) => St = (st: St) =>
  reduce(
    _curry(2, (acc: St, id: number) =>
      isStrVar$(id, acc) ? { ...acc, tv: idSet(id, tPrim("string"), acc.tv) } : acc,
    ),
    st,
    _Array_flatMap(_Map_keys, _Map_values(st.lits)),
  );
const bindFree = (id: number, t: Ty, st: St): Result<St, TypeErr> => {
  if (occurs(id, t, st)) {
    return fail(`infinite type: 't${show(id)} occurs in ${shownIn$(t, st)}`) as Result<St, TypeErr>;
  } else {
    const wantEq: boolean = _Set_has(id, st.eqVars);
    const wantOrd: boolean = _Set_has(id, st.ordVars);
    const st1: St = { ...st, tv: idSet(id, t, st.tv) };
    if (wantEq || wantOrd) {
      const $match = resolve$(t, st);
      switch ($match._tag) {
        case "TyVar": {
          const { id: bid } = $match;
          return Ok(obligateVar$(bid, wantEq, wantOrd, st1)) as Result<St, TypeErr>;
        }
        default: {
          const bound = $match;
          return impose(wantEq, wantOrd, bound, _Set_fromArray([] as string[]), st1);
        }
      }
    } else {
      return Ok(st1) as Result<St, TypeErr>;
    }
  }
};
/**
 * Bring `label` to the head of a row, extending an open tail if needed. A field that an
 * open tail gets is optional when `opt` says so: it is the field of the other row.
 * Returns the field's type, optionality, the remaining row, and state.
 */
const rewriteRow = (
  row: Row,
  label: string,
  opt: boolean,
  st: St,
): Result<[Ty, boolean, Row, St], TypeErr> => {
  const $match = resolveRow$(row, st);
  switch ($match._tag) {
    case "RowEmpty": {
      return fail(`record missing field '${label}'`) as Result<[Ty, boolean, Row, St], TypeErr>;
    }
    case "RowExtend": {
      const { label: rlabel, fieldType: rtype, optional: ropt, rest: rrest } = $match;
      return rlabel === label
        ? (Ok(_tuple(rtype, ropt, rrest, st)) as Result<[Ty, boolean, Row, St], TypeErr>)
        : _Result_map(
            ([subType, subOpt, subRest, subSt]: [Ty, boolean, Row, St]) =>
              _tuple(subType, subOpt, rField$(rlabel, rtype, subRest, ropt), subSt),
            rewriteRow(rrest, label, opt, st),
          );
    }
    case "RowVar": {
      const { id: rid } = $match;
      const [freshT, st1] = freshVar(st);
      const [freshTail, st2] = freshRowVar(st1);
      const st3: St = carryRowFlags(rid, freshT, freshTail, st2);
      return Ok(
        _tuple(freshT, opt, freshTail, {
          ...st3,
          rv: idSet(rid, rField$(label, freshT, freshTail, opt), st3.rv),
        }),
      ) as Result<[Ty, boolean, Row, St], TypeErr>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Both rows extend: pull a's label out of b, unify the field types, recurse. `r1` is the
 * row of the value, so an error says what is wrong with that one.
 */
const unifyRows = (r1: Row, r2: Row, st: St): Result<St, TypeErr> => {
  const a: Row = resolveRow$(r1, st);
  const b: Row = resolveRow$(r2, st);
  const $match = a;
  switch ($match._tag) {
    case "RowEmpty": {
      const $match$ = b;
      switch ($match$._tag) {
        case "RowEmpty": {
          return Ok(st) as Result<St, TypeErr>;
        }
        case "RowVar": {
          const { id: bid } = $match$;
          return bindRowVar(bid, a, st);
        }
        case "RowExtend": {
          const { label } = $match$;
          return fail(`record missing field '${label}'`) as Result<St, TypeErr>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "RowVar": {
      const { id: aid } = $match;
      return bindRowVar(aid, b, st);
    }
    case "RowExtend": {
      const { label: alabel, fieldType: atype, optional: aopt, rest: arest } = $match;
      const $match$ = b;
      switch ($match$._tag) {
        case "RowEmpty": {
          return fail(`record has extra field '${alabel}'`) as Result<St, TypeErr>;
        }
        case "RowVar": {
          const { id: bid } = $match$;
          return bindRowVar(bid, a, st);
        }
        case "RowExtend": {
          return _Result_flatMap(
            ([btype, bopt, brest, s1]: [Ty, boolean, Row, St]) =>
              eq(aopt, bopt)
                ? _Result_flatMap((s2: St) => unifyRows(arest, brest, s2), unify$(atype, btype, s1))
                : (fail(
                    aopt
                      ? `record field '${alabel}' is optional but required on the other side`
                      : `record field '${alabel}' is required but optional on the other side`,
                  ) as Result<St, TypeErr>),
            _Result_mapErr(
              (_: TypeErr) => ({ message: `record has extra field '${alabel}'` }),
              rewriteRow(b, alabel, aopt, st),
            ),
          );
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
const bindRowVar = (id: number, row: Row, st: St): Result<St, TypeErr> => {
  const $match = resolveRow$(row, st);
  if ($match._tag === "RowVar") {
    const { id: rid } = $match;
    if (rid === id) {
      return Ok(st) as Result<St, TypeErr>;
    }
  }
  {
    const r = $match;
    if (rowVarOccurs(id, r, st)) {
      return fail("infinite record type") as Result<St, TypeErr>;
    } else {
      const wantEq: boolean = _Set_has(id, st.eqRows);
      const wantOrd: boolean = _Set_has(id, st.ordRows);
      const st1: St = { ...st, rv: idSet(id, r, st.rv) };
      if (wantEq || wantOrd) {
        const $match$ = r;
        switch ($match$._tag) {
          case "RowVar": {
            const { id: rid } = $match$;
            return Ok(obligateRow$(rid, wantEq, wantOrd, st1)) as Result<St, TypeErr>;
          }
          default: {
            return imposeRow(wantEq, wantOrd, r, _Set_fromArray([] as string[]), st1);
          }
        }
      } else {
        return Ok(st1) as Result<St, TypeErr>;
      }
    }
  }
};
export const READ_ONLY: Set<string> = _Set_fromArray([
  "Array",
  "List",
  "Set",
  "Map",
  "Dict",
  "Option",
  "Result",
  "Task",
  TUPLE,
]);
/**
 * Whether `t`, a type with its known variables filled in, can take a value of another
 * type: it has a union with a member that is not a string, or an optional field.
 */
export const isLoose: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members } = $match;
      return !isLitOnlyUnion(members);
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_some(isLoose, args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return isLoose(from) || isLoose(to);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowIsLoose(row);
    }
    default: {
      return false;
    }
  }
};
const rowIsLoose: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, optional: opt, rest } = $match;
      return opt || isLoose(t) || rowIsLoose(rest);
    }
    default: {
      return false;
    }
  }
};
/**
 * Whether `t` has no type variable. One that is known counts too, unless `zonk` replaced it.
 */
export const isClosed: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      return false;
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_every(isClosed, args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return isClosed(from) && isClosed(to);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowIsClosed(row);
    }
    case "TySingleton": {
      return true;
    }
    case "TyOneOf": {
      const { members } = $match;
      return _Array_every(isClosed, members);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowIsClosed: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return isClosed(t) && rowIsClosed(rest);
    }
    case "RowVar": {
      return false;
    }
    case "RowEmpty": {
      return true;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fits$ = (actual: Ty, expected: Ty, st: St): Result<St, TypeErr> => {
  const ra: Ty = resolve$(actual, st);
  const rb: Ty = resolve$(expected, st);
  const $match = ra;
  switch ($match._tag) {
    case "TyVar": {
      const { id: aid } = $match;
      return bindVar(aid, rb, false, st);
    }
    default: {
      const $match$ = rb;
      switch ($match$._tag) {
        case "TyVar": {
          const { id: bid } = $match$;
          return bindVar(bid, ra, true, st);
        }
        case "TyRecord": {
          const { row: erow } = $match$;
          const $match$$ = ra;
          switch ($match$$._tag) {
            case "TyRecord": {
              const { row: arow } = $match$$;
              return fitsRows(arow, erow, false, st);
            }
            default: {
              return unify$(actual, expected, st);
            }
          }
        }
        case "TyOneOf": {
          const { members: emembers } = $match$;
          return fitsUnion(ra, emembers, false, st);
        }
        case "TyFn": {
          const { from: efrom, to: eto } = $match$;
          const $match$$ = ra;
          switch ($match$$._tag) {
            case "TyFn": {
              const { from: afrom, to: ato } = $match$$;
              return _Result_flatMap(
                (s1: St) => fitsInside$(ato, eto, s1),
                isLoose(zonk$(afrom, st)) || isLoose(zonk$(efrom, st))
                  ? fitsInside$(efrom, afrom, st)
                  : unify$(afrom, efrom, st),
              );
            }
            default: {
              return unify$(actual, expected, st);
            }
          }
        }
        case "TyCon": {
          return fitsInside$(ra, rb, st);
        }
        default: {
          return unify$(actual, expected, st);
        }
      }
    }
  }
};
/**
 * Directional check: `actual` may be used where `expected` is required. A record may
 * leave out an optional field, and a required field satisfies an optional one (ADR 0098).
 * A union of strings may have fewer members than the expected one (ADR 0304). A member
 * may be used where its union is expected; the reverse is not safe (ADR 0316).
 */
export const fits: _Curry<[actual: Ty, expected: Ty, st: St], Result<St, TypeErr>> = _curry(
  3,
  fits$,
);
const fitsUnion = (actual: Ty, members: Ty[], exact: boolean, st: St): Result<St, TypeErr> => {
  const $match = actual;
  switch ($match._tag) {
    case "TyOneOf": {
      const { members: own } = $match;
      return fitsEachFrom(own, members, 0, exact, st);
    }
    default: {
      const $match$ = unifyMemberAgainstUnionFrom(actual, members, 0, st);
      switch ($match$._tag) {
        case "Ok": {
          const { value: st1 } = $match$;
          return Ok(st1) as Result<St, TypeErr>;
        }
        case "Err": {
          const { error: e } = $match$;
          return _Array_every(isClosed, members)
            ? fitsMemberFrom(actual, members, 0, exact, e, st)
            : (Err(e) as Result<St, TypeErr>);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
};
const fitsEachFrom = (
  own: Ty[],
  members: Ty[],
  i: number,
  exact: boolean,
  st: St,
): Result<St, TypeErr> => {
  const $match = _Array_get(i, own);
  switch ($match._tag) {
    case "None": {
      return Ok(st) as Result<St, TypeErr>;
    }
    case "Some": {
      const { value: m } = $match;
      return _Result_flatMap(
        (s1: St) => fitsEachFrom(own, members, i + 1, exact, s1),
        fitsUnion(m, members, exact, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fitsMemberFrom = (
  actual: Ty,
  members: Ty[],
  i: number,
  exact: boolean,
  err: TypeErr,
  st: St,
): Result<St, TypeErr> => {
  const $match = _tuple(actual, _Array_get(i, members));
  if ($match[0]._tag === "TySingleton") {
    return Err(err) as Result<St, TypeErr>;
  }
  if ($match[1]._tag === "None") {
    return Err(err) as Result<St, TypeErr>;
  }
  if ($match[1]._tag === "Some" && $match[1].value._tag === "TySingleton") {
    return fitsMemberFrom(actual, members, i + 1, exact, err, st);
  }
  if ($match[1]._tag === "Some") {
    const [, { value: m }] = $match as [
      [Ty, Option<Ty>][0],
      Extract<[Ty, Option<Ty>][1], { _tag: "Some" }>,
    ];
    const $match$ = fitsPart(actual, m, exact, st);
    switch ($match$._tag) {
      case "Ok": {
        const { value: st1 } = $match$;
        return Ok(st1) as Result<St, TypeErr>;
      }
      case "Err": {
        return fitsMemberFrom(actual, members, i + 1, exact, err, st);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const fitsInside$ = (actual: Ty, expected: Ty, st: St): Result<St, TypeErr> =>
  fitsPart(actual, expected, false, st);
/**
 * `fits` for a part of a type. A union of strings is exact there, as is each part that
 * can change.
 */
export const fitsInside: _Curry<[actual: Ty, expected: Ty, st: St], Result<St, TypeErr>> = _curry(
  3,
  fitsInside$,
);
const fitsPattern$ = (pattern: Ty, value: Ty, st: St): Result<St, TypeErr> =>
  fitsPart(pattern, value, true, st);
/**
 * `fitsInside` for a pattern and the type of its value. A pattern reads a field as it is,
 * so it cannot name an optional field.
 */
export const fitsPattern: _Curry<[pattern: Ty, value: Ty, st: St], Result<St, TypeErr>> = _curry(
  3,
  fitsPattern$,
);
const fitsPart = (actual: Ty, expected: Ty, exact: boolean, st: St): Result<St, TypeErr> => {
  const ra: Ty = resolve$(actual, st);
  const rb: Ty = resolve$(expected, st);
  const $match = _tuple(ra, rb);
  if ($match[0]._tag === "TyFn" && $match[1]._tag === "TyFn") {
    return fits$(ra, rb, st);
  }
  if (isLoose(zonk$(rb, st)) || isLoose(zonk$(ra, st))) {
    const $match$ = _tuple(ra, rb);
    if ($match$[0]._tag === "TyRecord" && $match$[1]._tag === "TyRecord") {
      const [{ row: arow }, { row: erow }] = $match$ as [
        Extract<[Ty, Ty][0], { _tag: "TyRecord" }>,
        Extract<[Ty, Ty][1], { _tag: "TyRecord" }>,
      ];
      return fitsRows(arow, erow, exact, st);
    }
    if ($match$[0]._tag === "TyCon" && $match$[1]._tag === "TyCon") {
      const [{ name: aname, args: aargs }, { name: bname, args: bargs }] = $match$ as [
        Extract<[Ty, Ty][0], { _tag: "TyCon" }>,
        Extract<[Ty, Ty][1], { _tag: "TyCon" }>,
      ];
      return aname === bname && length(aargs) === length(bargs) && _Set_has(aname, READ_ONLY)
        ? fitsArgs(aargs, bargs, 0, exact, st)
        : unify$(ra, rb, st);
    }
    if ($match$[0]._tag === "TyVar") {
      return unify$(ra, rb, st);
    }
    if ($match$[1]._tag === "TyOneOf") {
      const [, { members }] = $match$ as [[Ty, Ty][0], Extract<[Ty, Ty][1], { _tag: "TyOneOf" }>];
      return fitsUnion(ra, members, exact, st);
    }
    return unify$(ra, rb, st);
  } else {
    return unify$(ra, rb, st);
  }
};
const fitsArgs = (as_: Ty[], bs: Ty[], i: number, exact: boolean, st: St): Result<St, TypeErr> => {
  const $match = _tuple(_Array_get(i, as_), _Array_get(i, bs));
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: a }, { value: b }] = $match as [
      Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>,
      Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
    ];
    return _Result_flatMap(
      (s1: St) => fitsArgs(as_, bs, i + 1, exact, s1),
      fitsPart(a, b, exact, st),
    );
  }
  return Ok(st) as Result<St, TypeErr>;
};
const fitsRows = (actual: Row, expected: Row, exact: boolean, st: St): Result<St, TypeErr> => {
  let $actual = actual;
  let $expected = expected;
  let $exact = exact;
  let $st = st;
  while (true) {
    const actual = $actual,
      expected = $expected,
      exact = $exact,
      st = $st;
    {
      const exp: Row = resolveRow$(expected, st);
      {
        const act: Row = resolveRow$(actual, st);
        {
          const $loopMatch = exp;
          if ($loopMatch._tag === "RowVar") {
            const { id: eid } = $loopMatch;
            return bindRowVar(eid, act, st);
          }
          if ($loopMatch._tag === "RowEmpty") {
            {
              const $match = act;
              switch ($match._tag) {
                case "RowEmpty": {
                  return Ok(st) as Result<St, TypeErr>;
                }
                case "RowVar": {
                  const { id: aid } = $match;
                  return bindRowVar(aid, exp, st);
                }
                case "RowExtend": {
                  const { label } = $match;
                  return fail(`record has extra field '${label}'`) as Result<St, TypeErr>;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }
          }
          if ($loopMatch._tag === "RowExtend") {
            const { label: elabel, fieldType: etype, optional: eopt, rest: erest } = $loopMatch;
            {
              const rw: Result<[Ty, boolean, Row, St], TypeErr> = rewriteRow(act, elabel, eopt, st);
              {
                const $loopMatch = rw;
                if ($loopMatch._tag === "Err") {
                  if (eopt) {
                    const $recur0 = act;
                    const $recur1 = erest;
                    const $recur2 = exact;
                    const $recur3 = st;
                    $actual = $recur0;
                    $expected = $recur1;
                    $exact = $recur2;
                    $st = $recur3;
                    continue;
                  } else {
                    return fail(`record missing field '${elabel}'`) as Result<St, TypeErr>;
                  }
                }
                if ($loopMatch._tag === "Ok") {
                  const { value: hit } = $loopMatch;
                  return (([htype, hopt, hrest, s1]: [Ty, boolean, Row, St]) =>
                    hopt && !eopt
                      ? (fail(
                          `record field '${elabel}' is required but missing or optional`,
                        ) as Result<St, TypeErr>)
                      : exact && !eq(hopt, eopt)
                        ? (fail(
                            `record field '${elabel}' is optional but required on the other side`,
                          ) as Result<St, TypeErr>)
                        : _Result_flatMap(
                            (s2: St) => fitsRows(hrest, erest, exact, s2),
                            fitsPart(htype, etype, exact, s1),
                          ))(hit);
                }
                throw new Error("non-exhaustive match");
              }
            }
          }
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
};
