import type { SpanAt } from "../infer/types";
import type { Loc, Origins, ScopeFrame, SymIndex, SymOccurrence } from "../check/symbols";

export type Location = { path: string; span: SpanAt };
/**
 * A binding: its space and declaration site are its identity, never its name alone.
 */
export type Binding = { name: string; space: string; def: Location };
/**
 * One site of a binding. `role` is "def" or "use".
 */
export type BindingSite = { binding: Binding; span: SpanAt; role: string };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_flatMap,
  _Array_head,
  _Array_minBy,
  _Array_sortBy,
  _Map_fromEntries,
  _Map_get,
  _Map_keys,
  _Map_values,
  _Option_exists,
  _PMap,
  _PSet,
  _P_MIN,
  _Str_codeAt,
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
  _own,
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
  _pRead,
  _pSame,
  _pTrieOf,
  _setAdd,
  _tuple,
  compare,
  eq,
  filter,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Symbols from "../check/symbols";

const inside$ = (offset: number, sp: SpanAt): boolean => offset >= sp.start && offset < sp.end;
/**
 * Half-open: a cursor after the last character is outside.
 */
export const inside: _Curry<[offset: number, sp: SpanAt], boolean> = _curry(2, inside$);
const touches$ = (offset: number, sp: SpanAt): boolean => offset >= sp.start && offset <= sp.end;
/**
 * Closed: a cursor parked on the end offset still hits.
 */
export const touches: _Curry<[offset: number, sp: SpanAt], boolean> = _curry(2, touches$);
/**
 * The narrowest of `items`; a tie keeps the first.
 */
export const tightest: <A>(spanOf: (a: A) => SpanAt, items: A[]) => Option<A> = _curry(
  2,
  <A>(spanOf: (a: A) => SpanAt, items: A[]) =>
    _Array_minBy((x: A) => {
      const sp: SpanAt = spanOf(x);
      return sp.end - sp.start;
    }, items),
);
const bindingAt = (space: string, name: string, def: Loc): Binding => ({
  name: name,
  space: space,
  def: { path: def.path, span: { start: def.start, end: def.end } },
});
const occurrenceOf: (o: SymOccurrence) => BindingSite = (o: SymOccurrence) => ({
  binding: bindingAt(o.space, o.name, { path: o.defPath, start: o.defStart, end: o.defEnd }),
  span: { start: o.start, end: o.end },
  role: o.role,
});
const occurrenceAt$ = (idx: SymIndex, offset: number): Option<BindingSite> =>
  tightest(
    (o: BindingSite) => o.span,
    map(
      occurrenceOf,
      filter(
        (o: SymOccurrence) => inside$(offset, { start: o.start, end: o.end }),
        idx.occurrences,
      ),
    ),
  );
/**
 * The tightest occurrence that contains `offset`.
 */
export const occurrenceAt: _Curry<[idx: SymIndex, offset: number], Option<BindingSite>> = _curry(
  2,
  occurrenceAt$,
);
const occurrencesOf$ = (idx: SymIndex, binding: Binding): BindingSite[] =>
  _Array_sortBy(
    (o: BindingSite) => _tuple(o.role === "def" ? 0 : 1, o.span.start),
    filter(
      (o: BindingSite) =>
        o.binding === binding ||
        (o.binding.name === binding.name &&
          o.binding.space === binding.space &&
          eq(o.binding.def, binding.def)),
      map(occurrenceOf, idx.occurrences),
    ),
  );
/**
 * Every site of `binding` in the file: the def first, then in source order.
 */
export const occurrencesOf: _Curry<[idx: SymIndex, binding: Binding], BindingSite[]> = _curry(
  2,
  occurrencesOf$,
);
const bindingNamed$ = (
  idx: SymIndex,
  prelude: Origins,
  space: string,
  name: string,
): Option<Binding> => {
  const scopes: Map<string, Loc>[] = ((_v) =>
    _v === "value"
      ? [idx.top.values, prelude.values]
      : _v === "type"
        ? [idx.top.types, prelude.types]
        : _v === "ctor"
          ? [idx.top.ctors, prelude.ctors]
          : [idx.fields])(space);
  return _Array_head(
    _Array_flatMap((scope: Map<string, Loc>) => {
      const $match = _Map_get(name, scope);
      switch ($match._tag) {
        case "Some": {
          const { value: def } = $match;
          return [bindingAt(space, name, def)];
        }
        case "None": {
          return [] as Binding[];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, scopes),
  );
};
/**
 * The module-scope binding of `name` in `space`, else the prelude's.
 */
export const bindingNamed: _Curry<
  [idx: SymIndex, prelude: Origins, space: string, name: string],
  Option<Binding>
> = _curry(4, bindingNamed$);
const valuesIn: (scope: Map<string, Loc>) => [string, Binding][] = (scope: Map<string, Loc>) =>
  _Array_flatMap((name: string) => {
    const $match = _Map_get(name, scope);
    switch ($match._tag) {
      case "Some": {
        const { value: def } = $match;
        return [_tuple(name, bindingAt("value", name, def))];
      }
      case "None": {
        return [] as [string, Binding][];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, _Map_keys(scope));
const bindingsAt$ = (idx: SymIndex, prelude: Origins, offset: number): Binding[] => {
  const locals: Map<string, Loc>[] = map(
    (f: ScopeFrame) => f.binds,
    _Array_sortBy(
      (f: ScopeFrame) => _tuple(f.start - f.end, f.start),
      filter((f: ScopeFrame) => touches$(offset, { start: f.start, end: f.end }), idx.frames),
    ),
  );
  return _Map_values(
    _Map_fromEntries(
      _Array_flatMap(valuesIn, _Array_concat([prelude.values, idx.top.values], locals)),
    ),
  );
};
/**
 * The values visible at `offset`: the prelude, then module scope, then each
 * local scope around it, widest first, so an inner binder shadows an outer
 * one of the same name (ADR 0120).
 */
export const bindingsAt: _Curry<[idx: SymIndex, prelude: Origins, offset: number], Binding[]> =
  _curry(3, bindingsAt$);
const isLetter: (c: number) => boolean = (c: number) =>
  (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isNamePart: (c: number) => boolean = (c: number) =>
  isLetter(c) || (c >= 48 && c <= 57) || c === 95;
const codeIs = (test: (a: number) => boolean, i: number, s: string): boolean =>
  _Option_exists(test, _Str_codeAt(i, s));
const nameEnd: (s: string) => number = (s: string) => {
  let i: number = 0;
  while (true) {
    if (codeIs(isNamePart, i, s)) {
      i = i + 1;
      continue;
    } else {
      return i;
    }
  }
};
/**
 * Whether a rename may take or give this name: `$` names belong to the
 * compiler, and a leading `_` marks a name as unused on purpose.
 */
export const isRenameable: (name: string) => boolean = (name: string) =>
  codeIs(isLetter, 0, name) && nameEnd(name) === _Str_length(name);
/**
 * Whether a binding can be renamed. A field has no single declaration, so it
 * can not. The host refuses the prelude's bindings by their path.
 */
export const canRename: (b: Binding) => boolean = (b: Binding) =>
  isRenameable(b.name) && b.space !== "field";
