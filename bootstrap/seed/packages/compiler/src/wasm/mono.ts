import type { Expr, LamParam, Stmt, TypeExpr } from "../ast/ast";
import type { BinderSym, Row, SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme, VarSets } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";

export type Subst = { tv: Map<number, Ty>; rv: Map<number, Row> };
export type MonoInst = { name: string; generic: string; subst: Subst };
/**
 * A function that compiles once per type instance: its statement, its
 * type, and the span table of the program it comes from.
 */
export type MonoFn = { stmt: Stmt; ty: Ty; typed: TypeAt[] };
/**
 * A typed program: the array helpers (`arrays.mochi`).
 */
export type MonoLib = { stmts: Stmt[]; env: Map<string, Scheme>; typed: TypeAt[] };
/**
 * A moved local lambda: its top-level name and statement, and its type.
 */
export type Hoisted = { name: string; stmt: Stmt; ty: Ty };
/**
 * `global` holds the owner's free references, `moved` the names that moved
 * lambdas have, and `tvs` the type variables that an owner's instance fixes.
 */
export type HoistCtx = {
  owner: string;
  tvs: Set<number>;
  global: Set<string>;
  moved: Set<string>;
  tys: Map<string, Ty>;
};
/**
 * An expression with its lambdas moved out, the moved lambdas, and the types
 * of the nodes that the move made.
 */
export type HoistOut = { expr: Expr; out: Hoisted[]; typed: TypeAt[] };
/**
 * A lambda to move: its new name, its type, and the locals it captures, each
 * with its type.
 */
export type HoistMove = { to: string; ty: Ty; caps: [string, Ty][] };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_range,
  _Array_reverse,
  _Array_sortBy,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Map_values,
  _Option_exists,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_orElse,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _Str_contains,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _built,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _done,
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
  _recur,
  _setAdd,
  _tuple,
  add,
  compare,
  concat,
  eq,
  filter,
  floor,
  gt,
  length,
  map,
  reduce,
  show,
  sub,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { spanKey, synSpan } from "../ast/spans";
import { children, mapChildren, withChildren } from "../ast/walk";
import {
  binders,
  freeRefs,
  groupLambda,
  localGroup,
  paramBinds,
  uniqueLocals,
  withGroup,
} from "../ast/names";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { freeInType, widenLits } from "../infer/schemes";
import { showType } from "../infer/types";
import { indexed, zipPairs } from "./code";
import {
  globals,
  renamedGlobals,
  inlineArity,
  arrayMembers,
  dictMembers,
  listGlobals,
  listMembers,
  listTy,
  mapMembers,
  members,
  optionMembers,
  resultMembers,
  taskMembers,
  setMembers,
} from "./arrays";
import * as Strings from "./strings";

export const noSubst: Subst = { tv: new Map([]), rv: new Map([]) };
const applyTy$ = (s: Subst, t: Ty): Ty =>
  _Map_size(s.tv) + _Map_size(s.rv) === 0 ? t : _Option_unwrapOr(t, applyOpt(s, t));
export const applyTy: _Curry<[s: Subst, t: Ty], Ty> = _curry(2, applyTy$);
const applyOpt = (s: Subst, t: Ty): Option<Ty> => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Map_get(id, s.tv);
    }
    case "TyCon": {
      const { name: n, args } = $match;
      return _Option_map((xs: Ty[]) => Types.TyCon(n, xs), applyAll(s, args));
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return ((_v) =>
        _v[0]._tag === "None" && _v[1]._tag === "None"
          ? (None as Option<Ty>)
          : (([x, y]) =>
              Some(Types.TyFn(_Option_unwrapOr(a, x), _Option_unwrapOr(b, y))) as Option<Ty>)(_v))(
        _tuple(applyOpt(s, a), applyOpt(s, b)),
      );
    }
    case "TyRecord": {
      const { row } = $match;
      return _Option_map((r: Row) => Types.TyRecord(r), applyRowOpt(s, row));
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return _Option_map((xs: Ty[]) => Types.TyOneOf(xs), applyAll(s, ms));
    }
    case "TySingleton": {
      return None as Option<Ty>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const applyAll = (s: Subst, ts: Ty[]): Option<Ty[]> => {
  const pairs: [Ty, Option<Ty>][] = map((a: Ty) => _tuple(a, applyOpt(s, a)), ts);
  return _Option_isSome(
    _Array_find(
      (p: [Ty, Option<Ty>]) => (([, o]: [Ty, Option<Ty>]) => _Option_isSome(o))(p),
      pairs,
    ),
  )
    ? (Some(
        map(
          (p: [Ty, Option<Ty>]) => (([a, o]: [Ty, Option<Ty>]) => _Option_unwrapOr(a, o))(p),
          pairs,
        ),
      ) as Option<Ty[]>)
    : (None as Option<Ty[]>);
};
const applyRowOpt = (s: Subst, row: Row): Option<Row> => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, fieldType: t, optional: o, rest } = $match;
      return ((_v) =>
        _v[0]._tag === "None" && _v[1]._tag === "None"
          ? (None as Option<Row>)
          : (([x, y]) =>
              Some(
                Types.RowExtend(l, _Option_unwrapOr(t, x), o, _Option_unwrapOr(rest, y)),
              ) as Option<Row>)(_v))(_tuple(applyOpt(s, t), applyRowOpt(s, rest)));
    }
    case "RowVar": {
      const { id } = $match;
      return _Map_get(id, s.rv);
    }
    case "RowEmpty": {
      return None as Option<Row>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowParts: (row: Row) => [{ label: string; ty: Ty; optional: boolean }[], Row] = (
  row: Row,
) => {
  let r: Row = row;
  const acc: { label: string; ty: Ty; optional: boolean }[] = [] as {
    label: string;
    ty: Ty;
    optional: boolean;
  }[];
  while (true) {
    {
      const $loopMatch = r;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType: ty, optional, rest } = $loopMatch;
        const $recur0: Row = rest;
        acc.push({ label: label, ty: ty, optional: optional });
        r = $recur0;
        continue;
      }
      {
        const tail = $loopMatch;
        return _tuple(acc, tail);
      }
    }
  }
};
const matchTy$ = (p: Ty, c: Ty, s: Subst): Option<Subst> =>
  ((_v) =>
    _v[0]._tag === "TyVar"
      ? (([{ id }]) =>
          Some(_Map_has(id, s.tv) ? s : { ...s, tv: _Map_set(id, c, s.tv) }) as Option<Subst>)(
          _v as [Extract<[Ty, Ty][0], { _tag: "TyVar" }>, [Ty, Ty][1]],
        )
      : _v[0]._tag === "TyCon" && _v[1]._tag === "TyCon"
        ? (([{ name: n, args: ps }, { name: m, args: cs }]) =>
            n === m && length(ps) === length(cs)
              ? (() => {
                  let i: number = 0;
                  let acc: Option<Subst> = Some(s) as Option<Subst>;
                  while (true) {
                    const _step = ((_v) =>
                      _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
                        ? (([{ value: a }, { value: b }, { value: sa }]) =>
                            _recur(i + 1, matchTy$(a, b, sa)))(
                            _v as [
                              Extract<[Option<Ty>, Option<Ty>, Option<Subst>][0], { _tag: "Some" }>,
                              Extract<[Option<Ty>, Option<Ty>, Option<Subst>][1], { _tag: "Some" }>,
                              Extract<[Option<Ty>, Option<Ty>, Option<Subst>][2], { _tag: "Some" }>,
                            ],
                          )
                        : _done(acc))(_tuple(_Array_get(i, ps), _Array_get(i, cs), acc));
                    if (_step._tag === "recur") {
                      [i, acc] = _step.args;
                      continue;
                    }
                    return _step.value;
                  }
                })()
              : (None as Option<Subst>))(
            _v as [
              Extract<[Ty, Ty][0], { _tag: "TyCon" }>,
              Extract<[Ty, Ty][1], { _tag: "TyCon" }>,
            ],
          )
        : _v[0]._tag === "TyFn" && _v[1]._tag === "TyFn"
          ? (([{ from: pa, to: pb }, { from: ca, to: cb }]) =>
              _Option_flatMap((s1: Subst) => matchTy$(pb, cb, s1), matchTy$(pa, ca, s)))(
              _v as [
                Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
                Extract<[Ty, Ty][1], { _tag: "TyFn" }>,
              ],
            )
          : _v[0]._tag === "TyRecord" && _v[1]._tag === "TyRecord"
            ? (([{ row: pr }, { row: cr }]) => matchRow(pr, cr, s))(
                _v as [
                  Extract<[Ty, Ty][0], { _tag: "TyRecord" }>,
                  Extract<[Ty, Ty][1], { _tag: "TyRecord" }>,
                ],
              )
            : _v[0]._tag === "TySingleton"
              ? (Some(s) as Option<Subst>)
              : _v[0]._tag === "TyOneOf"
                ? (Some(s) as Option<Subst>)
                : (None as Option<Subst>))(_tuple(p, c));
export const matchTy: _Curry<[p: Ty, c: Ty, s: Subst], Option<Subst>> = _curry(3, matchTy$);
const matchRow = (p: Row, c: Row, s: Subst): Option<Subst> =>
  (([pfs, ptail]: [{ label: string; ty: Ty; optional: boolean }[], Row]) =>
    (([cfs, ctail]: [{ label: string; ty: Ty; optional: boolean }[], Row]) => {
      const matched: Option<Subst> = reduce(
        _curry(2, (acc: Option<Subst>, f: { ty: Ty; label: string; optional: boolean }) =>
          _Option_flatMap(
            (a: Subst) =>
              _Option_flatMap(
                (g: { ty: Ty; label: string; optional: boolean }) => matchTy$(f.ty, g.ty, a),
                _Array_find(
                  (g: { label: string; ty: Ty; optional: boolean }) => g.label === f.label,
                  cfs,
                ),
              ),
            acc,
          ),
        ),
        Some(s) as Option<Subst>,
        pfs,
      );
      const rest: Row = reduce(
        _curry(2, (acc: Row, g: { label: string; ty: Ty; optional: boolean }) =>
          Types.RowExtend(g.label, g.ty, g.optional, acc),
        ),
        ctail,
        _Array_reverse(
          filter(
            (g: { label: string; ty: Ty; optional: boolean }) =>
              _Option_isNone(
                _Array_find(
                  (f: { label: string; ty: Ty; optional: boolean }) => f.label === g.label,
                  pfs,
                ),
              ),
            cfs,
          ),
        ),
      );
      const $match = ptail;
      switch ($match._tag) {
        case "RowVar": {
          const { id } = $match;
          return _Option_map((m: Subst) => ({ ...m, rv: _Map_set(id, rest, m.rv) }), matched);
        }
        default: {
          return matched;
        }
      }
    })(rowParts(c)))(rowParts(p));
const canon: (t: Ty) => Ty = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return Types.TyCon(n, map(canon, args));
    }
    case "TyFn": {
      const { from: a, to: b } = $match;
      return Types.TyFn(canon(a), canon(b));
    }
    case "TyRecord": {
      const { row } = $match;
      return (([fs, tail]: [{ label: string; ty: Ty; optional: boolean }[], Row]) =>
        Types.TyRecord(
          reduce(
            _curry(2, (acc: Row, f: { label: string; ty: Ty; optional: boolean }) =>
              Types.RowExtend(f.label, canon(f.ty), f.optional, acc),
            ),
            tail,
            _Array_reverse(
              _Array_sortBy((f: { label: string; ty: Ty; optional: boolean }) => f.label, fs),
            ),
          ),
        ))(rowParts(row));
    }
    case "TyOneOf": {
      const { members: ms } = $match;
      return Types.TyOneOf(map(canon, ms));
    }
    default: {
      return t;
    }
  }
};
const maxInsts: number = 4096;
const fail: <B>(
  st: { errs: HookErr[] } & B,
  message: string,
  sp: SpanAt,
) => { errs: HookErr[] } & B = _curry(
  3,
  <B>(st: { errs: HookErr[] } & B, message: string, sp: SpanAt) => ({
    ...st,
    errs: concat(st.errs, [{ message: message, start: sp.start, end: sp.end }]),
  }),
);
const concrete: (t: Ty) => boolean = (t: Ty) => {
  const f: VarSets = freeInType(t);
  return _Set_size(f.tv) === 0 && _Set_size(f.rv) === 0;
};
const refKey$ = (name: string, sp: SpanAt): string => `${name}@${spanKey(sp)}`;
export const refKey: _Curry<[name: string, sp: SpanAt], string> = _curry(2, refKey$);
const rename$ = (e: Expr, renames: Map<string, string>): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n, span: sp } = $match;
      return _Option_mapOr(e, (m: string) => Ast.ERef(m, sp), _Map_get(refKey$(n, sp), renames));
    }
    case "EField": {
      const { target, name: n, span: sp } = $match;
      const qualified: Option<string> = ((_v) =>
        _v._tag === "ERef"
          ? (({ name: ns }) => _Map_get(refKey$(`${ns}.${n}`, sp), renames))(_v)
          : (None as Option<string>))(target);
      return _Option_mapOr(
        mapChildren(e, (x: Expr) => rename$(x, renames)),
        (m: string) => Ast.ERef(m, sp),
        qualified,
      );
    }
    default: {
      return mapChildren(e, (x: Expr) => rename$(x, renames));
    }
  }
};
export const rename: _Curry<[e: Expr, renames: Map<string, string>], Expr> = _curry(2, rename$);
/**
 * The prelude spelling of a name. No identifier can spell `prelude:`, so no
 * program name binds it: a reference in this spelling always means the
 * prelude's name (ADR 0198).
 */
const preludeRef: (n: string) => string = (n: string) => `prelude:${n}`;
/**
 * The name that a reference in the prelude spelling means. The linker names
 * a binding of module `prelude.mochi` `prelude:<index>.name`, and no prelude
 * name starts with a digit.
 */
export const unprelude: (n: string) => Option<string> = (n: string) => {
  const rest: string = _Str_slice(8, _Str_length(n), n);
  const c: string = _Str_slice(0, 1, rest);
  return _Str_startsWith("prelude:", n) && !(c !== "" && _Str_contains(c, "0123456789"))
    ? (Some(rest) as Option<string>)
    : (None as Option<string>);
};
const preludeRenames$ = (value: Expr, inScope: (a: string) => boolean): [string, string][] => {
  const refs: [string, SpanAt][] = freeRefs(value, new Set<string>());
  const spaces: Set<string> = _Set_fromArray(
    _Array_flatMap(
      (r: [string, SpanAt]) =>
        (([g, ,]: [string, SpanAt]) =>
          _Str_contains(".", g)
            ? _Option_mapOr([] as string[], (ns: string) => [ns], _Array_head(_Str_split(".", g)))
            : ([] as string[]))(r),
      refs,
    ),
  );
  return _Array_flatMap(
    (r: [string, SpanAt]) =>
      (([g, sp]: [string, SpanAt]) =>
        _Str_contains(".", g) || _Set_has(g, spaces) || inScope(g) || _Option_isSome(unprelude(g))
          ? ([] as [string, string][])
          : [_tuple(refKey$(g, sp), preludeRef(g))])(r),
    refs,
  );
};
/**
 * The renames that give each free reference of `value` its prelude
 * spelling: a bare name that `inScope` does not bind and that is not the
 * namespace of a member reference, such as `Array` in `Array.length`.
 */
export const preludeRenames: _Curry<
  [value: Expr, inScope: (a: string) => boolean],
  [string, string][]
> = _curry(2, preludeRenames$);
const markPrelude = (value: Expr, own: Set<string>): Expr => {
  const renames: Map<string, string> = _Map_fromEntries(
    preludeRenames$(value, (n: string) => _Set_has(n, own)),
  );
  return _Map_size(renames) === 0 ? value : rename$(value, renames);
};
const instTable = (typed: TypeAt[], lsp: SpanAt, s: Subst): Map<string, Ty> =>
  _Map_fromEntries(
    map(
      (t: TypeAt) => _tuple(spanKey(t.span), applyTy$(s, t.ty)),
      filter((t: TypeAt) => t.span.start >= lsp.start && t.span.end <= lsp.end, typed),
    ),
  );
const listFn: (ty: Option<Ty>) => boolean = (ty: Option<Ty>) =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "TyFn" && _v.value.from._tag === "TyCon"
      ? (({
          value: {
            from: { name: n },
          },
        }) => n === listTy)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }> & {
              from: Extract<
                Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>["from"],
                { _tag: "TyCon" }
              >;
            };
          },
        )
      : false)(ty);
const memberOf = (ns: string, names: string[], g: string): Option<string> => {
  const p: string = `${ns}.`;
  return _Str_startsWith(p, g)
    ? ((m: string) =>
        _Array_contains(m, names) ? (Some(m) as Option<string>) : (None as Option<string>))(
        _Str_slice(_Str_length(p), _Str_length(g), g),
      )
    : (None as Option<string>);
};
const eqDeep: (t: Ty) => boolean = (t: Ty) => deep(["Dict"], t);
const deep = (no: string[], t: Ty): boolean => {
  const $match = widenLits(t);
  switch ($match._tag) {
    case "TyCon": {
      const { name: n, args } = $match;
      return !_Array_contains(n, no) && !_Option_isSome(_Array_find((a: Ty) => !deep(no, a), args));
    }
    case "TyRecord": {
      const { row } = $match;
      return rowDeep(no, row);
    }
    case "TyFn": {
      return false;
    }
    default: {
      return true;
    }
  }
};
const rowDeep = (no: string[], row: Row): boolean => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return deep(no, t) && rowDeep(no, rest);
    }
    default: {
      return true;
    }
  }
};
const arrayOk = (m: string, ty: Option<Ty>): boolean =>
  ((_v) =>
    _v[0] === "contains"
      ? eqArg(ty)
      : _v[0] === "dedupe" &&
          _v[1]._tag === "Some" &&
          _v[1].value._tag === "TyFn" &&
          _v[1].value.from._tag === "TyCon" &&
          _v[1].value.from.name === "Array" &&
          _v[1].value.from.args.length === 1
        ? (([
            ,
            {
              value: {
                from: {
                  args: [e],
                },
              },
            },
          ]) => eqDeep(e))(
            _v as [
              [string, Option<Ty>][0],
              Extract<[string, Option<Ty>][1], { _tag: "Some" }> & {
                value: Extract<
                  Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                  { _tag: "TyFn" }
                > & {
                  from: Extract<
                    Extract<
                      Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                      { _tag: "TyFn" }
                    >["from"],
                    { _tag: "TyCon" }
                  >;
                };
              },
            ],
          )
        : _v[0] === "dedupeBy" &&
            _v[1]._tag === "Some" &&
            _v[1].value._tag === "TyFn" &&
            _v[1].value.from._tag === "TyFn"
          ? (([
              ,
              {
                value: {
                  from: { to: k },
                },
              },
            ]) => eqDeep(k))(
              _v as [
                [string, Option<Ty>][0],
                Extract<[string, Option<Ty>][1], { _tag: "Some" }> & {
                  value: Extract<
                    Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                    { _tag: "TyFn" }
                  > & {
                    from: Extract<
                      Extract<
                        Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                        { _tag: "TyFn" }
                      >["from"],
                      { _tag: "TyFn" }
                    >;
                  };
                },
              ],
            )
          : _v[0] === "dedupe"
            ? false
            : _v[0] === "dedupeBy"
              ? false
              : _v[0] === "sort" &&
                  _v[1]._tag === "Some" &&
                  _v[1].value._tag === "TyFn" &&
                  _v[1].value.from._tag === "TyCon" &&
                  _v[1].value.from.name === "Array" &&
                  _v[1].value.from.args.length === 1
                ? (([
                    ,
                    {
                      value: {
                        from: {
                          args: [e],
                        },
                      },
                    },
                  ]) => eqDeep(e))(
                    _v as [
                      [string, Option<Ty>][0],
                      Extract<[string, Option<Ty>][1], { _tag: "Some" }> & {
                        value: Extract<
                          Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                          { _tag: "TyFn" }
                        > & {
                          from: Extract<
                            Extract<
                              Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                              { _tag: "TyFn" }
                            >["from"],
                            { _tag: "TyCon" }
                          >;
                        };
                      },
                    ],
                  )
                : _v[0] === "sortBy" &&
                    _v[1]._tag === "Some" &&
                    _v[1].value._tag === "TyFn" &&
                    _v[1].value.from._tag === "TyFn"
                  ? (([
                      ,
                      {
                        value: {
                          from: { to: k },
                        },
                      },
                    ]) => eqDeep(k))(
                      _v as [
                        [string, Option<Ty>][0],
                        Extract<[string, Option<Ty>][1], { _tag: "Some" }> & {
                          value: Extract<
                            Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                            { _tag: "TyFn" }
                          > & {
                            from: Extract<
                              Extract<
                                Extract<[string, Option<Ty>][1], { _tag: "Some" }>["value"],
                                { _tag: "TyFn" }
                              >["from"],
                              { _tag: "TyFn" }
                            >;
                          };
                        },
                      ],
                    )
                  : _v[0] === "sort"
                    ? false
                    : _v[0] === "sortBy"
                      ? false
                      : true)(_tuple(m, ty));
const eqArg: (ty: Option<Ty>) => boolean = (ty: Option<Ty>) =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "TyFn"
      ? (({ value: { from: a } }) => eqDeep(a))(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>;
          },
        )
      : false)(ty);
const setElem: (t: Ty) => Option<Ty> = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "Set" && _v.args.length === 1
      ? (({ args: [e] }) => Some(e) as Option<Ty>)(_v as Extract<Ty, { _tag: "TyCon" }>)
      : _v._tag === "TyFn"
        ? (({ from: a, to: b }) => _Option_orElse(setElem(b), setElem(a)))(_v)
        : (None as Option<Ty>))(t);
const argAt = (i: number, t: Ty): Option<Ty> => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyFn") {
        const { from: a, to: b } = $loopMatch;
        if (i === 0) {
          return Some(a) as Option<Ty>;
        } else {
          const $recur0 = i - 1;
          const $recur1 = b;
          i = $recur0;
          t = $recur1;
          continue;
        }
      }
      return None as Option<Ty>;
    }
  }
};
const resultAfter = (n: number, t: Ty): Ty => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyFn") {
        const { to: b } = $loopMatch;
        if (n > 0) {
          const $recur0 = n - 1;
          const $recur1 = b;
          n = $recur0;
          t = $recur1;
          continue;
        }
      }
      {
        const r = $loopMatch;
        return r;
      }
    }
  }
};
const keyOf: (t: Ty) => Option<Ty> = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "Map" && _v.args.length === 2
      ? (({ args: [k] }) => Some(k) as Option<Ty>)(_v as Extract<Ty, { _tag: "TyCon" }>)
      : (None as Option<Ty>))(t);
const mapKey = (m: string, t: Option<Ty>): Option<Ty> => {
  const arity: number =
    m === "getOr" || m === "set"
      ? 3
      : _Array_contains(m, ["size", "keys", "values", "fromEntries"])
        ? 1
        : 2;
  return _Option_flatMap(
    (ty: Ty) =>
      m === "empty"
        ? keyOf(ty)
        : m === "fromEntries"
          ? keyOf(resultAfter(arity, ty))
          : _Option_flatMap(keyOf, argAt(arity - 1, ty)),
    t,
  );
};
const holdsFn: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      return true;
    }
    case "TyCon": {
      const { args } = $match;
      return _Option_isSome(_Array_find(holdsFn, args));
    }
    case "TyRecord": {
      const { row } = $match;
      return rowHoldsFn(row);
    }
    default: {
      return false;
    }
  }
};
const rowHoldsFn: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return holdsFn(t) || rowHoldsFn(rest);
    }
    default: {
      return false;
    }
  }
};
const scheme: (ty: Ty) => Scheme = (ty: Ty) => ({
  vars: [] as number[],
  rvars: [] as number[],
  ty: ty,
  eq: [] as number[],
  ord: [] as number[],
  eqRows: [] as number[],
  ordRows: [] as number[],
});
const addInst: <H, I, J>(
  st: { env: Map<string, Scheme>; queue: MonoInst[]; made: Map<H, I[]>; insts: Map<I, string> } & J,
  f: H,
  key: I,
  q: MonoInst,
  t: Ty,
) => { env: Map<string, Scheme>; queue: MonoInst[]; made: Map<H, I[]>; insts: Map<I, string> } & J =
  _curry(
    5,
    <H, I, J>(
      st: {
        env: Map<string, Scheme>;
        queue: MonoInst[];
        made: Map<H, I[]>;
        insts: Map<I, string>;
      } & J,
      f: H,
      key: I,
      q: MonoInst,
      t: Ty,
    ) => ({
      ...st,
      insts: _Map_set(key, q.name, st.insts),
      made: _Map_set(f, concat(_Map_getOr([] as I[], f, st.made), [key]), st.made),
      queue: concat(st.queue, [q]),
      env: _Map_set(q.name, scheme(t), st.env),
    }),
  );
const callHeads: (e: Expr) => [string, number][] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
      ? (({ fn: { span: rsp }, args }) =>
          concat([_tuple(spanKey(rsp), length(args))], _Array_flatMap(callHeads, args)))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
          },
        )
      : _Array_flatMap(callHeads, children(e)))(e);
const walk: <G>(
  stmt: Stmt,
  name: string,
  tys: Map<string, Ty>,
  generic: Map<string, Ty>,
  effectful: Set<string>,
  resolve: (a: string, b: Option<Ty>) => Option<string>,
  st: {
    insts: Map<string, string>;
    made: Map<string, string[]>;
    errs: HookErr[];
    env: Map<string, Scheme>;
    queue: MonoInst[];
  } & G,
) => {
  item: { stmt: Stmt; tys: Map<string, Ty> };
  st: {
    insts: Map<string, string>;
    made: Map<string, string[]>;
    errs: HookErr[];
    env: Map<string, Scheme>;
    queue: MonoInst[];
  } & G;
} = _curry(
  7,
  <G>(
    stmt: Stmt,
    name: string,
    tys: Map<string, Ty>,
    generic: Map<string, Ty>,
    effectful: Set<string>,
    resolve: (a: string, b: Option<Ty>) => Option<string>,
    st: {
      insts: Map<string, string>;
      made: Map<string, string[]>;
      errs: HookErr[];
      env: Map<string, Scheme>;
      queue: MonoInst[];
    } & G,
  ) => {
    const $match = stmt;
    switch ($match._tag) {
      case "SLet": {
        const { nameSpan: ns, value, exported, doc, span: sp } = $match;
        return (([params, body]: [LamParam[], Expr]) => {
          const heads: Map<string, number> = _Map_fromEntries(callHeads(body));
          const found = reduce(
            _curry(
              2,
              (
                acc: {
                  renames: Map<string, string>;
                  st: {
                    insts: Map<string, string>;
                    made: Map<string, string[]>;
                    errs: HookErr[];
                    env: Map<string, Scheme>;
                    queue: MonoInst[];
                  } & G;
                },
                r: [string, string, SpanAt],
              ) =>
                (([g, f, rsp]: [string, string, SpanAt]) =>
                  ((_v) =>
                    _Option_isSome(_Map_get(f, inlineArity)) &&
                    eq(_Map_get(f, inlineArity), _Map_get(spanKey(rsp), heads))
                      ? { ...acc, renames: _Map_set(refKey$(g, rsp), f, acc.renames) }
                      : _v._tag === "Some" && (({ value: t }) => concrete(t))(_v)
                        ? (({ value: t }) =>
                            ((key: string) =>
                              ((_v) =>
                                _v._tag === "Some"
                                  ? (({ value: inst }) => ({
                                      ...acc,
                                      renames: _Map_set(refKey$(g, rsp), inst, acc.renames),
                                    }))(_v)
                                  : _v._tag === "None" &&
                                      _Set_has(f, effectful) &&
                                      _Map_has(f, acc.st.made)
                                    ? {
                                        ...acc,
                                        st: fail(
                                          acc.st,
                                          `wasm: unsupported generic value '${f}' at a second type (it reaches an extern)`,
                                          rsp,
                                        ),
                                      }
                                    : _v._tag === "None" && _Map_size(acc.st.insts) >= maxInsts
                                      ? {
                                          ...acc,
                                          st: fail(
                                            acc.st,
                                            `wasm: more than ${show(maxInsts)} instances of generic functions`,
                                            rsp,
                                          ),
                                        }
                                      : _v._tag === "None"
                                        ? ((inst: string) => {
                                            const $match$ = _Option_flatMap(
                                              (gt: Ty) => matchTy$(widenLits(gt), t, noSubst),
                                              _Map_get(f, generic),
                                            );
                                            switch ($match$._tag) {
                                              case "Some": {
                                                const { value: subst } = $match$;
                                                return {
                                                  renames: _Map_set(
                                                    refKey$(g, rsp),
                                                    inst,
                                                    acc.renames,
                                                  ),
                                                  st: addInst(
                                                    acc.st,
                                                    f,
                                                    key,
                                                    { name: inst, generic: f, subst: subst },
                                                    t,
                                                  ),
                                                };
                                              }
                                              case "None": {
                                                return {
                                                  ...acc,
                                                  st: fail(
                                                    acc.st,
                                                    `wasm: internal error: the type of '${g}' here, ${showType(t)}, does not match its generic type ${_Option_mapOr("(none)", showType, _Map_get(f, generic))}`,
                                                    rsp,
                                                  ),
                                                };
                                              }
                                              default: {
                                                throw new Error("non-exhaustive match");
                                              }
                                            }
                                          })(`${f}#${showType(canon(t))}`)
                                        : (() => {
                                            throw new Error("non-exhaustive match");
                                          })())(_Map_get(key, acc.st.insts)))(
                              `${f}:${showType(canon(t))}`,
                            ))(_v)
                        : {
                            ...acc,
                            st: fail(
                              acc.st,
                              `wasm: unsupported type of '${g}' here (its uses must fix every type variable)`,
                              rsp,
                            ),
                          })(_Option_map(widenLits, _Map_get(spanKey(rsp), tys))))(r),
            ),
            { renames: new Map<string, string>(), st: st },
            _Array_flatMap(
              (r: [string, SpanAt]) =>
                (([g, rsp]: [string, SpanAt]) =>
                  _Option_mapOr(
                    [] as [string, string, SpanAt][],
                    (f: string) => [_tuple(g, f, rsp)],
                    resolve(g, _Map_get(spanKey(rsp), tys)),
                  ))(r),
              freeRefs(body, _Set_fromArray(_Array_flatMap(paramBinds, params))),
            ),
          );
          const body2: Expr = _Map_size(found.renames) === 0 ? body : rename$(body, found.renames);
          return {
            item: {
              stmt: Ast.SLet(
                name,
                ns,
                None as Option<TypeExpr>,
                ((_v) =>
                  _v._tag === "ELambda"
                    ? (({ span: lsp }) => Ast.ELambda(params, body2, lsp))(_v)
                    : body2)(value),
                exported,
                doc,
                sp,
              ),
              tys: tys,
            },
            st: found.st,
          };
        })(
          ((_v) =>
            _v._tag === "ELambda"
              ? (({ params: ps, body: b }) => _tuple(ps, b))(_v)
              : ((v) => _tuple([] as LamParam[], v))(_v))(value),
        );
      }
      default: {
        const other = $match;
        return { item: { stmt: other, tys: tys }, st: st };
      }
    }
  },
);
const letSpans: (e: Expr) => SpanAt[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { nameSpan: nsp, value, body } = $match;
      return concat(concat([nsp], letSpans(value)), letSpans(body));
    }
    default: {
      return _Array_flatMap(letSpans, children(e));
    }
  }
};
const letVars = (stmts: Stmt[], tys: Map<string, Ty>): VarSets =>
  reduce(
    _curry(2, (acc: VarSets, sp: SpanAt) => {
      const $match = _Map_get(spanKey(sp), tys);
      switch ($match._tag) {
        case "Some": {
          const { value: t } = $match;
          return Schemes.collect(t, acc);
        }
        case "None": {
          return acc;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }),
    Schemes.emptyVarSets,
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value: v } = $match;
          return letSpans(v);
        }
        default: {
          return [] as SpanAt[];
        }
      }
    }, stmts),
  );
const defaults: <A>(
  tys: Map<string, Ty>,
  keep: { rv: Set<number>; tv: Set<number> } & A,
) => { tys: Map<string, Ty>; changed: Ty[] } = _curry(
  2,
  <A>(tys: Map<string, Ty>, keep: { rv: Set<number>; tv: Set<number> } & A) => {
    const free: VarSets = reduce(
      _curry(2, (acc: VarSets, t: Ty) => Schemes.collect(t, acc)),
      Schemes.emptyVarSets,
      _Map_values(tys),
    );
    const s: Subst = unitSubst(free, keep);
    return _Map_size(s.tv) + _Map_size(s.rv) === 0
      ? { tys: tys, changed: [] as Ty[] }
      : ((pairs: [string, Ty, Option<Ty>][]) => ({
          tys: _Map_fromEntries(
            map(
              (p: [string, Ty, Option<Ty>]) =>
                (([k, t, o]: [string, Ty, Option<Ty>]) => _tuple(k, _Option_unwrapOr(t, o)))(p),
              pairs,
            ),
          ),
          changed: _Array_flatMap(
            (p: [string, Ty, Option<Ty>]) =>
              (([, , o]: [string, Ty, Option<Ty>]) =>
                _Option_mapOr([] as Ty[], (t2: Ty) => [t2], o))(p),
            pairs,
          ),
        }))(
          _Array_flatMap(
            (k: string) =>
              _Option_mapOr(
                [] as [string, Ty, Option<Ty>][],
                (t: Ty) => [_tuple(k, t, applyOpt(s, t))],
                _Map_get(k, tys),
              ),
            _Map_keys(tys),
          ),
        );
  },
);
const unitSubst: <C, D>(
  free: { rv: Set<number>; tv: Set<number> } & C,
  keep: { rv: Set<number>; tv: Set<number> } & D,
) => Subst = _curry(
  2,
  <C, D>(
    free: { rv: Set<number>; tv: Set<number> } & C,
    keep: { rv: Set<number>; tv: Set<number> } & D,
  ) => ({
    tv: reduce(
      _curry(2, (m: Map<number, Ty>, v: number) => _Map_set(v, Types.tUnit, m)),
      new Map<number, Ty>(),
      filter((v: number) => !_Set_has(v, keep.tv), _Set_toArray(free.tv)),
    ),
    rv: reduce(
      _curry(2, (m: Map<number, Row>, v: number) => _Map_set(v, Types.RowEmpty, m)),
      new Map<number, Row>(),
      filter((v: number) => !_Set_has(v, keep.rv), _Set_toArray(free.rv)),
    ),
  }),
);
const localLets: (e: Expr) => { name: string; nsp: SpanAt; body: Expr; sp: SpanAt; pre: Expr[] }[] =
  (e: Expr) => localLetsIn(e, [] as { name: string; value: Expr }[]);
const localLetsIn = (
  e: Expr,
  pre: { name: string; value: Expr }[],
): { name: string; nsp: SpanAt; body: Expr; sp: SpanAt; pre: Expr[] }[] => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan: nsp, value, body, span: sp } = $match;
      const lam: boolean = isLambda(value);
      const pre2: { name: string; value: Expr }[] = _Option_isSome(
        _Array_find((m: { name: string; value: Expr }) => m.name === name, pre),
      )
        ? ([] as { name: string; value: Expr }[])
        : pre;
      return concat(
        concat(
          [
            {
              name: name,
              nsp: nsp,
              body: body,
              sp: sp,
              pre: lam ? map((m: { value: Expr; name: string }) => m.value, pre2) : ([] as Expr[]),
            },
          ],
          localLetsIn(value, [] as { name: string; value: Expr }[]),
        ),
        localLetsIn(
          body,
          lam
            ? concat(pre2, [{ name: name, value: value }])
            : ([] as { name: string; value: Expr }[]),
        ),
      );
    }
    default: {
      return _Array_flatMap(
        (c: Expr) => localLetsIn(c, [] as { name: string; value: Expr }[]),
        children(e),
      );
    }
  }
};
const pinOf: <A, B>(
  l: { nsp: SpanAt; name: string; body: Expr; pre: Expr[] } & A,
  tys: Map<string, Ty>,
  lets: { rv: Set<number>; tv: Set<number> } & B,
) => Option<Subst> = _curry(
  3,
  <A, B>(
    l: { nsp: SpanAt; name: string; body: Expr; pre: Expr[] } & A,
    tys: Map<string, Ty>,
    lets: { rv: Set<number>; tv: Set<number> } & B,
  ) => {
    const $match = _Map_get(spanKey(l.nsp), tys);
    switch ($match._tag) {
      case "None": {
        return Some(noSubst) as Option<Subst>;
      }
      case "Some": {
        const { value: def } = $match;
        const uses: Ty[] = filter(
          (t: Ty) => !eq(canon(t), canon(def)),
          _Array_flatMap(
            (r: [string, SpanAt]) =>
              (([n, rsp]: [string, SpanAt]) =>
                n === l.name
                  ? _Option_mapOr(
                      [] as Ty[],
                      (t: Ty) => [widenLits(t)],
                      _Map_get(spanKey(rsp), tys),
                    )
                  : ([] as Ty[]))(r),
            concat(
              freeRefs(l.body, new Set<string>()),
              _Array_flatMap((v: Expr) => freeRefs(v, new Set<string>()), l.pre),
            ),
          ),
        );
        const keys: Set<string> = _Set_fromArray(
          map((t: Ty) => showType(canon(applyTy$(unitSubst(freeInType(t), lets), t))), uses),
        );
        return ((_v) =>
          _v.length === 0
            ? (Some(noSubst) as Option<Subst>)
            : _v.length >= 1
              ? (([u]) =>
                  _Set_size(keys) === 1 ? matchTy$(def, u, noSubst) : (None as Option<Subst>))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(uses);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const firstFrom = (entries: TypeAt[], pos: number): number => {
  let lo: number = 0;
  let hi: number = length(entries);
  while (true) {
    if (lo >= hi) {
      return lo;
    } else {
      {
        const mid: number = floor((lo + hi) / 2);
        if (_Option_mapOr(pos, (t: TypeAt) => t.span.start, _Array_get(mid, entries)) < pos) {
          const $recur0: number = mid + 1;
          const $recur1: number = hi;
          lo = $recur0;
          hi = $recur1;
          continue;
        } else {
          const $recur0: number = lo;
          const $recur1: number = mid;
          lo = $recur0;
          hi = $recur1;
          continue;
        }
      }
    }
  }
};
const pinStmt: <A, B, C>(
  entries: TypeAt[],
  cands: ({
    nsp: SpanAt;
    name: string;
    body: Expr;
    pre: Expr[];
    sp: { start: number; end: number } & A;
  } & B)[],
  lets: { rv: Set<number>; tv: Set<number> } & C,
) => { tys: Map<string, Ty>; failed: SpanAt[] } = _curry(
  3,
  <A, B, C>(
    entries: TypeAt[],
    cands: ({
      nsp: SpanAt;
      name: string;
      body: Expr;
      pre: Expr[];
      sp: { start: number; end: number } & A;
    } & B)[],
    lets: { rv: Set<number>; tv: Set<number> } & C,
  ) =>
    reduce(
      _curry(
        2,
        (
          acc: { tys: Map<string, Ty>; failed: SpanAt[] },
          c: {
            nsp: SpanAt;
            name: string;
            body: Expr;
            pre: Expr[];
            sp: { start: number; end: number } & A;
          } & B,
        ) => {
          const $match = pinOf(c, acc.tys, lets);
          switch ($match._tag) {
            case "Some": {
              const { value: s } = $match;
              return {
                ...acc,
                tys: reduce(
                  _curry(2, (m: Map<string, Ty>, t: TypeAt) => {
                    const k: string = spanKey(t.span);
                    return _Map_set(k, applyTy$(s, _Map_getOr(t.ty, k, m)), m);
                  }),
                  acc.tys,
                  filter(
                    (t: TypeAt) => t.span.start >= c.sp.start && t.span.end <= c.sp.end,
                    entries,
                  ),
                ),
              };
            }
            case "None": {
              return { ...acc, failed: concat(acc.failed, [c.nsp]) };
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
      ),
      {
        tys: _Map_fromEntries(map((t: TypeAt) => _tuple(spanKey(t.span), t.ty), entries)),
        failed: [] as SpanAt[],
      },
      _Array_reverse(cands),
    ),
);
/**
 * The span table with each local binding that its uses fix at one type
 * pinned to that type (ADR 0190), the types this changed, and the variables
 * of the bindings left generic, which must not default (ADR 0188). Inference
 * generalizes a `let … in`, so its definition keeps type variables even
 * when every use agrees. Each substitution applies to the spans of its own
 * `let … in` only: no other span holds a variable it generalized.
 */
const pinLets = (
  stmts: Stmt[],
  typed: TypeAt[],
): { typed: TypeAt[]; changed: Ty[]; keep: VarSets } => {
  const tys0: Map<string, Ty> = _Map_fromEntries(
    map((t: TypeAt) => _tuple(spanKey(t.span), t.ty), typed),
  );
  const lets: VarSets = letVars(stmts, tys0);
  const work: {
    sp: SpanAt;
    cands: { nsp: SpanAt; name: string; body: Expr; sp: SpanAt; pre: Expr[] }[];
  }[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value: v, span: sp } = $match;
        const cands: { nsp: SpanAt; name: string; body: Expr; sp: SpanAt; pre: Expr[] }[] = filter(
          (l: { nsp: SpanAt; name: string; body: Expr; sp: SpanAt; pre: Expr[] }) =>
            _Option_exists((t: Ty) => !concrete(t), _Map_get(spanKey(l.nsp), tys0)),
          localLets(v),
        );
        return length(cands) === 0
          ? ([] as {
              sp: SpanAt;
              cands: { nsp: SpanAt; name: string; body: Expr; sp: SpanAt; pre: Expr[] }[];
            }[])
          : [{ sp: sp, cands: cands }];
      }
      default: {
        return [] as {
          sp: SpanAt;
          cands: { nsp: SpanAt; name: string; body: Expr; sp: SpanAt; pre: Expr[] }[];
        }[];
      }
    }
  }, stmts);
  return length(work) === 0
    ? { typed: typed, changed: [] as Ty[], keep: lets }
    : ((sorted: TypeAt[]) =>
        ((done: { failed: SpanAt[]; tys: Map<string, Ty> }) => ({
          typed: map(
            (t: TypeAt) =>
              _Option_mapOr(t, (ty: Ty) => ({ ...t, ty: ty }), _Map_get(spanKey(t.span), done.tys)),
            typed,
          ),
          changed: _Map_values(done.tys),
          keep: reduce(
            _curry(2, (acc: VarSets, sp: SpanAt) => {
              const $match = _Option_orElse(
                _Map_get(spanKey(sp), tys0),
                _Map_get(spanKey(sp), done.tys),
              );
              switch ($match._tag) {
                case "Some": {
                  const { value: t } = $match;
                  return Schemes.collect(t, acc);
                }
                case "None": {
                  return acc;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }),
            Schemes.emptyVarSets,
            done.failed,
          ),
        }))(
          reduce(
            _curry(
              2,
              (
                acc: { failed: SpanAt[]; tys: Map<string, Ty> },
                w: {
                  sp: SpanAt;
                  cands: { nsp: SpanAt; name: string; body: Expr; pre: Expr[]; sp: SpanAt }[];
                },
              ) => {
                const lo: number = firstFrom(sorted, w.sp.start);
                const hi: number = firstFrom(sorted, w.sp.end);
                const entries: TypeAt[] = filter(
                  (t: TypeAt) => t.span.end <= w.sp.end,
                  _Array_take(hi - lo, _Array_drop(lo, sorted)),
                );
                const r: { tys: Map<string, Ty>; failed: SpanAt[] } = pinStmt(
                  entries,
                  w.cands,
                  lets,
                );
                return {
                  tys: reduce(
                    _curry(2, (m: Map<string, Ty>, k: string) =>
                      ((_v) =>
                        _v[0]._tag === "Some" &&
                        _v[1]._tag === "Some" &&
                        (([{ value: t2 }, { value: t }]) => !eq(t2, t))(
                          _v as [
                            Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>,
                            Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
                          ],
                        )
                          ? (([{ value: t2 }, { value: t }]) => _Map_set(k, t2, m))(
                              _v as [
                                Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>,
                                Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
                              ],
                            )
                          : m)(_tuple(_Map_get(k, r.tys), _Map_get(k, tys0))),
                    ),
                    acc.tys,
                    _Map_keys(r.tys),
                  ),
                  failed: concat(acc.failed, r.failed),
                };
              },
            ),
            { tys: new Map<string, Ty>(), failed: [] as SpanAt[] },
            work,
          ),
        ))(_Array_sortBy((t: TypeAt) => t.span.start, typed));
};
const isLambda: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return true;
    }
    default: {
      return false;
    }
  }
};

const hoistName = (owner: string, lsp: SpanAt): string => `${owner}#loc${show(lsp.start)}`;
const moveSpan = (sp: SpanAt, k: number): SpanAt => synSpan(sp, 1000000 + k);
const reachNames = (todo: string[], seen: string[], next: (a: string) => string[]): string[] =>
  ((_v) =>
    _v.length === 0
      ? seen
      : _v.length >= 1
        ? (([n, ...more]) =>
            _Array_contains(n, seen)
              ? reachNames(more, seen, next)
              : reachNames(concat(more, next(n)), concat(seen, [n]), next))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(todo);
const fixedBy = (tvs: Set<number>, t: Ty): boolean => {
  const free: VarSets = freeInType(t);
  return (
    _Set_size(free.rv) === 0 &&
    _Option_isNone(_Array_find((v: number) => !_Set_has(v, tvs), _Set_toArray(free.tv)))
  );
};
const withCaps = (caps: [string, Ty][], ty: Ty): Ty =>
  reduce(
    _curry(2, (acc: Ty, c: [string, Ty]) => (([, t]: [string, Ty]) => Types.TyFn(t, acc))(c)),
    ty,
    _Array_reverse(caps),
  );
const applyMoves = (e: Expr, moves: Map<string, HoistMove>): Expr => {
  const capRefs: (a: HoistMove, b: SpanAt) => Expr[] = _curry(2, (m: HoistMove, sp: SpanAt) =>
    map(
      (jc: [number, [string, Ty]]) =>
        (([j, c]: [number, [string, Ty]]) =>
          (([n, ,]: [string, Ty]) => Ast.ERef(n, moveSpan(sp, j + 1)))(c))(jc),
      indexed(m.caps),
    ),
  );
  return ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.origin._tag === "None" &&
    (({ fn: { name: n, span: nsp }, args, span: sp }) => _Map_has(refKey$(n, nsp), moves))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
      },
    )
      ? (({ fn: { name: n, span: nsp }, args, span: sp }) =>
          ((args2: Expr[]) =>
            _Option_mapOr(
              e,
              (m: HoistMove) =>
                length(m.caps) === 0
                  ? Ast.ECall(Ast.ERef(m.to, nsp), args2, None as Option<string>, sp)
                  : Ast.ECall(
                      Ast.ERef(m.to, moveSpan(nsp, 0)),
                      concat(capRefs(m, nsp), args2),
                      None as Option<string>,
                      sp,
                    ),
              _Map_get(refKey$(n, nsp), moves),
            ))(map((a: Expr) => applyMoves(a, moves), args)))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
          },
        )
      : _v._tag === "ERef"
        ? (({ name: n, span: sp }) =>
            _Option_mapOr(
              e,
              (m: HoistMove) =>
                length(m.caps) === 0
                  ? Ast.ERef(m.to, sp)
                  : Ast.ECall(
                      Ast.ERef(m.to, moveSpan(sp, 0)),
                      capRefs(m, sp),
                      None as Option<string>,
                      sp,
                    ),
              _Map_get(refKey$(n, sp), moves),
            ))(_v)
        : mapChildren(e, (x: Expr) => applyMoves(x, moves)))(e);
};
const hoistIn = (e: Expr, c: HoistCtx): HoistOut =>
  ((_v) =>
    _v._tag === "ELetIn" && _v.value._tag === "ELambda"
      ? (({ nameSpan: ns0, span: sp0 }) =>
          (([group, rest]: [
            {
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              sp: SpanAt;
            }[],
            Expr,
          ]) => {
            const names: string[] = map(
              (g: {
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                sp: SpanAt;
              }) => g.name,
              group,
            );
            const lams: Expr[] = map(groupLambda, group);
            const tyAt: (a: SpanAt) => Option<Ty> = (sp: SpanAt) => _Map_get(spanKey(sp), c.tys);
            const isGeneric: (a: {
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }) => boolean = (g) => _Option_exists((t: Ty) => !concrete(t), tyAt(g.fn.sp));
            const nameOf: (a: [string, SpanAt]) => string = (r: [string, SpanAt]) =>
              (([n, ,]: [string, SpanAt]) => n)(r);
            const refsBy: Map<string, [string, SpanAt][]> = _Map_fromEntries(
              map(
                (g: {
                  name: string;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) =>
                  _tuple(
                    g.name,
                    filter(
                      (r: [string, SpanAt]) =>
                        (([n, rsp]: [string, SpanAt]) =>
                          !_Set_has(refKey$(n, rsp), c.global) &&
                          !_Set_has(n, c.moved) &&
                          !_Str_contains(".", n))(r),
                      freeRefs(groupLambda(g), new Set<string>()),
                    ),
                  ),
                group,
              ),
            );
            const localRefs: (a: string) => [string, SpanAt][] = (n: string) =>
              _Map_getOr([] as [string, SpanAt][], n, refsBy);
            const usesOf: (a: string) => [string, SpanAt][] = (n: string) => {
              const bound: Set<string> = _Set_fromArray(filter((m: string) => m !== n, names));
              return filter(
                (r: [string, SpanAt]) => nameOf(r) === n,
                _Array_flatMap((x: Expr) => freeRefs(x, bound), concat(lams, [rest])),
              );
            };
            const selfOnly: (a: {
              name: string;
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }) => boolean = (g) =>
              _Option_isNone(
                _Array_find((r: [string, SpanAt]) => nameOf(r) !== g.name, localRefs(g.name)),
              );
            const manyTys: (a: {
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }) => boolean = (g) => {
              const own: Set<string> = _Set_fromArray(
                map(
                  (r: [string, SpanAt]) => (([, rsp]: [string, SpanAt]) => spanKey(rsp))(r),
                  freeRefs(groupLambda(g), new Set<string>()),
                ),
              );
              const ts: Ty[] = _Array_dedupe(
                _Array_flatMap(
                  (r: [string, SpanAt]) =>
                    (([, rsp]: [string, SpanAt]) =>
                      _Set_has(spanKey(rsp), own)
                        ? ([] as Ty[])
                        : _Option_mapOr([] as Ty[], (t: Ty) => [t], tyAt(rsp)))(r),
                  usesOf(g.name),
                ),
              );
              return (
                length(ts) > 1 || _Option_isSome(_Array_find((t: Ty) => !fixedBy(c.tvs, t), ts))
              );
            };
            const plain: {
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }[] = filter(
              (g: {
                fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                sp: SpanAt;
              }) => isGeneric(g) && selfOnly(g),
              group,
            );
            const wanted: {
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }[] = (() => {
              let ms: {
                fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                sp: SpanAt;
              }[] = filter(
                (g: {
                  fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) => isGeneric(g) && (selfOnly(g) || manyTys(g)),
                group,
              );
              while (true) {
                {
                  const named: string[] = map(
                    nameOf,
                    _Array_flatMap(
                      (m: {
                        name: string;
                        fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                        ns: SpanAt;
                        annot: Option<TypeExpr>;
                        sp: SpanAt;
                      }) => localRefs(m.name),
                      ms,
                    ),
                  );
                  {
                    const have: string[] = map(
                      (g: {
                        name: string;
                        fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                        ns: SpanAt;
                        annot: Option<TypeExpr>;
                        sp: SpanAt;
                      }) => g.name,
                      ms,
                    );
                    {
                      const more: {
                        fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                        name: string;
                        ns: SpanAt;
                        annot: Option<TypeExpr>;
                        sp: SpanAt;
                      }[] = filter(
                        (g: {
                          fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                          name: string;
                          ns: SpanAt;
                          annot: Option<TypeExpr>;
                          sp: SpanAt;
                        }) =>
                          isGeneric(g) &&
                          _Array_contains(g.name, named) &&
                          !_Array_contains(g.name, have),
                        group,
                      );
                      if (length(more) === 0) {
                        return ms;
                      } else {
                        ms = concat(ms, more);
                        continue;
                      }
                    }
                  }
                }
              }
            })();
            const capsAll: (a: string[], b: string) => [string, Option<Ty>][] = _curry(
              2,
              (moved: string[], name: string) => {
                const isMoved: (a: string) => boolean = (n: string) => _Array_contains(n, moved);
                const refsOf: (a: string) => [string, SpanAt][] = (n: string) =>
                  isMoved(n) ? localRefs(n) : ([] as [string, SpanAt][]);
                return map(
                  (r: [string, SpanAt]) =>
                    (([n, rsp]: [string, SpanAt]) => _tuple(n, tyAt(rsp)))(r),
                  filter(
                    (r: [string, SpanAt]) => !isMoved(nameOf(r)),
                    _Array_flatMap(
                      refsOf,
                      reachNames([name], [] as string[], (n: string) => map(nameOf, refsOf(n))),
                    ),
                  ),
                );
              },
            );
            const hidden: Set<string> =
              length(wanted) === 0
                ? new Set<string>()
                : _Set_fromArray(_Array_flatMap(binders, concat(lams, [rest])));
            const aliasOf: (a: string) => string = (n: string) =>
              _Set_has(n, hidden) ? `${n}$cap${show(ns0.start)}` : n;
            const typable: boolean = _Option_isNone(
              _Array_find(
                (g: {
                  name: string;
                  fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) => {
                  const caps: [string, Option<Ty>][] = _Array_dedupe(
                    capsAll(
                      map(
                        (m: {
                          name: string;
                          fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                          ns: SpanAt;
                          annot: Option<TypeExpr>;
                          sp: SpanAt;
                        }) => m.name,
                        wanted,
                      ),
                      g.name,
                    ),
                  );
                  return (
                    length(caps) !==
                      length(
                        _Array_dedupe(
                          map(
                            (ct: [string, Option<Ty>]) => (([n, ,]: [string, Option<Ty>]) => n)(ct),
                            caps,
                          ),
                        ),
                      ) ||
                    _Option_isSome(
                      _Array_find(
                        (ct: [string, Option<Ty>]) =>
                          (([n, t]: [string, Option<Ty>]) =>
                            _Option_isNone(t) ||
                            (_Set_has(n, hidden) && _Array_contains(n, names)))(ct),
                        caps,
                      ),
                    )
                  );
                },
                wanted,
              ),
            );
            const picked: {
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }[] = typable ? wanted : plain;
            const pickedNames: string[] = map(
              (g: {
                name: string;
                fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                ns: SpanAt;
                annot: Option<TypeExpr>;
                sp: SpanAt;
              }) => g.name,
              picked,
            );
            const moveOf: (a: {
              name: string;
              fn: { sp: SpanAt; params: LamParam[]; body: Expr };
              ns: SpanAt;
              annot: Option<TypeExpr>;
              sp: SpanAt;
            }) => HoistMove = (g) => ({
              to: hoistName(c.owner, g.fn.sp),
              ty: _Option_unwrapOr(Types.tUnit, tyAt(g.fn.sp)),
              caps: _Array_flatMap(
                (ct: [string, Option<Ty>]) =>
                  (([n, t]: [string, Option<Ty>]) =>
                    _Option_mapOr([] as [string, Ty][], (x: Ty) => [_tuple(aliasOf(n), x)], t))(ct),
                _Array_dedupe(capsAll(pickedNames, g.name)),
              ),
            });
            const hiddenCaps: Map<string, Ty> = _Map_fromEntries(
              _Array_flatMap(
                (ct: [string, Option<Ty>]) =>
                  (([n, t]: [string, Option<Ty>]) =>
                    _Set_has(n, hidden)
                      ? _Option_mapOr([] as [string, Ty][], (x: Ty) => [_tuple(n, x)], t)
                      : ([] as [string, Ty][]))(ct),
                _Array_flatMap(
                  (g: {
                    name: string;
                    fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    sp: SpanAt;
                  }) => capsAll(pickedNames, g.name),
                  picked,
                ),
              ),
            );
            const aliases: [number, string][] = indexed(_Map_keys(hiddenCaps));
            const toAlias: Map<string, string> = _Map_fromEntries(
              map((n: string) => _tuple(n, aliasOf(n)), _Map_keys(hiddenCaps)),
            );
            const uses: [[string, SpanAt], HoistMove][] = _Array_flatMap(
              (g: {
                name: string;
                fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                ns: SpanAt;
                annot: Option<TypeExpr>;
                sp: SpanAt;
              }) => {
                const m: HoistMove = moveOf(g);
                return map((r: [string, SpanAt]) => _tuple(r, m), usesOf(g.name));
              },
              picked,
            );
            const moves: Map<string, HoistMove> = _Map_fromEntries(
              map(
                (rm: [[string, SpanAt], HoistMove]) =>
                  (([r, m]: [[string, SpanAt], HoistMove]) =>
                    (([n, rsp]: [string, SpanAt]) => _tuple(refKey$(n, rsp), m))(r))(rm),
                uses,
              ),
            );
            const aliasTypes: TypeAt[] = _Array_flatMap(
              (jn: [number, string]) =>
                (([j, n]: [number, string]) =>
                  _Option_mapOr(
                    [] as TypeAt[],
                    (ty: Ty) => [
                      { span: moveSpan(ns0, 2 * j), ty: ty, sym: None as Option<BinderSym> },
                      { span: moveSpan(ns0, 2 * j + 1), ty: ty, sym: None as Option<BinderSym> },
                    ],
                    _Map_get(n, hiddenCaps),
                  ))(jn),
              aliases,
            );
            const typed: TypeAt[] = concat(
              aliasTypes,
              _Array_flatMap(
                (rm: [[string, SpanAt], HoistMove]) =>
                  (([r, m]: [[string, SpanAt], HoistMove]) =>
                    (([, rsp]: [string, SpanAt]) =>
                      length(m.caps) === 0
                        ? ([] as TypeAt[])
                        : _Option_mapOr(
                            [] as TypeAt[],
                            (t: Ty) => {
                              const sub: Subst = _Option_unwrapOr(
                                noSubst,
                                matchTy$(widenLits(m.ty), widenLits(t), noSubst),
                              );
                              const caps: [string, Ty][] = map(
                                (nt: [string, Ty]) =>
                                  (([n, ct]: [string, Ty]) => _tuple(n, applyTy$(sub, ct)))(nt),
                                m.caps,
                              );
                              return concat(
                                [
                                  {
                                    span: moveSpan(rsp, 0),
                                    ty: withCaps(caps, t),
                                    sym: None as Option<BinderSym>,
                                  },
                                ],
                                map(
                                  (jc: [number, [string, Ty]]) =>
                                    (([j, nt]: [number, [string, Ty]]) =>
                                      (([, ct]: [string, Ty]) => ({
                                        span: moveSpan(rsp, j + 1),
                                        ty: ct,
                                        sym: None as Option<BinderSym>,
                                      }))(nt))(jc),
                                  indexed(caps),
                                ),
                              );
                            },
                            tyAt(rsp),
                          ))(r))(rm),
                uses,
              ),
            );
            const c2: HoistCtx = {
              ...c,
              moved: _Set_union(
                c.moved,
                _Set_fromArray(
                  map(
                    (g: {
                      name: string;
                      fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      sp: SpanAt;
                    }) => moveOf(g).to,
                    picked,
                  ),
                ),
              ),
              tys: reduce(
                _curry(2, (m: Map<string, Ty>, t: TypeAt) => _Map_set(spanKey(t.span), t.ty, m)),
                c.tys,
                typed,
              ),
            };
            const inner: HoistOut[] = map((l: Expr) => hoistIn(applyMoves(l, moves), c2), lams);
            const after: HoistOut = hoistIn(applyMoves(rest, moves), c2);
            const pairs: [
              {
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                sp: SpanAt;
              },
              HoistOut,
            ][] = zipPairs(group, inner);
            const kept: [
              {
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                sp: SpanAt;
              },
              HoistOut,
            ][] = filter(
              (
                gl: [
                  {
                    name: string;
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                    sp: SpanAt;
                  },
                  HoistOut,
                ],
              ) =>
                (([g, ,]: [
                  {
                    name: string;
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                    sp: SpanAt;
                  },
                  HoistOut,
                ]) => !_Array_contains(g.name, pickedNames))(gl),
              pairs,
            );
            const out: Hoisted[] = map(
              (
                gl: [
                  {
                    name: string;
                    fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    sp: SpanAt;
                  },
                  HoistOut,
                ],
              ) =>
                (([g, l]: [
                  {
                    name: string;
                    fn: { sp: SpanAt; params: LamParam[]; body: Expr };
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    sp: SpanAt;
                  },
                  HoistOut,
                ]) => {
                  const m: HoistMove = moveOf(g);
                  const params: LamParam[] = map(
                    (nt: [string, Ty]) =>
                      (([n, ,]: [string, Ty]) => Ast.LPName(n, None as Option<TypeExpr>))(nt),
                    m.caps,
                  );
                  return {
                    name: m.to,
                    stmt: Ast.SLet(
                      m.to,
                      g.ns,
                      None as Option<TypeExpr>,
                      ((_v) =>
                        _v._tag === "ELambda"
                          ? (({ params: ps, body: b, span: lsp }) =>
                              Ast.ELambda(concat(params, ps), b, lsp))(_v)
                          : ((x) => x)(_v))(uniqueLocals(l.expr, toAlias)),
                      false,
                      None as Option<string>,
                      g.fn.sp,
                    ),
                    ty: withCaps(m.caps, m.ty),
                  };
                })(gl),
              filter(
                (
                  gl: [
                    {
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      sp: SpanAt;
                    },
                    HoistOut,
                  ],
                ) =>
                  (([g, ,]: [
                    {
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      sp: SpanAt;
                    },
                    HoistOut,
                  ]) => _Array_contains(g.name, pickedNames))(gl),
                pairs,
              ),
            );
            return {
              expr: reduce(
                _curry(2, (acc: Expr, jn: [number, string]) =>
                  (([j, n]: [number, string]) =>
                    Ast.ELetIn(
                      aliasOf(n),
                      moveSpan(ns0, 2 * j),
                      None as Option<TypeExpr>,
                      Ast.ERef(n, moveSpan(ns0, 2 * j + 1)),
                      acc,
                      sp0,
                    ))(jn),
                ),
                withGroup(
                  map(
                    (
                      gl: [
                        {
                          name: string;
                          ns: SpanAt;
                          annot: Option<TypeExpr>;
                          fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                          sp: SpanAt;
                        },
                        HoistOut,
                      ],
                    ) =>
                      (([g, ,]: [
                        {
                          name: string;
                          ns: SpanAt;
                          annot: Option<TypeExpr>;
                          fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                          sp: SpanAt;
                        },
                        HoistOut,
                      ]) => g)(gl),
                    kept,
                  ),
                  map(
                    (
                      gl: [
                        {
                          name: string;
                          ns: SpanAt;
                          annot: Option<TypeExpr>;
                          fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                          sp: SpanAt;
                        },
                        HoistOut,
                      ],
                    ) =>
                      (([, l]: [
                        {
                          name: string;
                          ns: SpanAt;
                          annot: Option<TypeExpr>;
                          fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                          sp: SpanAt;
                        },
                        HoistOut,
                      ]) => l.expr)(gl),
                    kept,
                  ),
                  after.expr,
                ),
                aliases,
              ),
              out: concat(
                concat(
                  _Array_flatMap((x: HoistOut) => x.out, inner),
                  after.out,
                ),
                out,
              ),
              typed: concat(
                concat(
                  typed,
                  _Array_flatMap((x: HoistOut) => x.typed, inner),
                ),
                after.typed,
              ),
            };
          })(localGroup(e)))(
          _v as Extract<Expr, { _tag: "ELetIn" }> & {
            value: Extract<Extract<Expr, { _tag: "ELetIn" }>["value"], { _tag: "ELambda" }>;
          },
        )
      : ((rs: HoistOut[]) => ({
          expr: withChildren(
            e,
            map((r: HoistOut) => r.expr, rs),
          ),
          out: _Array_flatMap((r: HoistOut) => r.out, rs),
          typed: _Array_flatMap((r: HoistOut) => r.typed, rs),
        }))(map((ch: Expr) => hoistIn(ch, c), children(e))))(e);
/**
 * The program with the local lambdas that `hoistIn` moves as top-level
 * functions before their owner, `env` with their schemes, and the types of
 * the nodes that the moves made (ADR 0210, 0238). Mono then compiles one copy per type that its uses need, as
 * for any generic function, where a span table holds one type per span.
 */
const hoistLocals = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  typed: TypeAt[],
): { env: Map<string, Scheme>; stmts: Stmt[]; made: TypeAt[] } => {
  const tys: Map<string, Ty> = _Map_fromEntries(
    map((t: TypeAt) => _tuple(spanKey(t.span), t.ty), typed),
  );
  return reduce(
    _curry(2, (acc: { env: Map<string, Scheme>; stmts: Stmt[]; made: TypeAt[] }, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
          const global: Set<string> = _Set_fromArray(
            map(
              (r: [string, SpanAt]) => (([g, rsp]: [string, SpanAt]) => refKey$(g, rsp))(r),
              freeRefs(value, new Set<string>()),
            ),
          );
          const moved: HoistOut = hoistIn(value, {
            owner: n,
            tvs: _Option_mapOr(
              new Set<number>(),
              (sc: Scheme) => freeInType(sc.ty).tv,
              _Map_get(n, env),
            ),
            global: global,
            moved: new Set<string>(),
            tys: tys,
          });
          const out: Hoisted[] = moved.out;
          return {
            made: concat(acc.made, moved.typed),
            stmts: concat(
              concat(
                acc.stmts,
                map((h: Hoisted) => h.stmt, out),
              ),
              [Ast.SLet(n, nsp, annot, moved.expr, exported, doc, sp)],
            ),
            env: reduce(
              _curry(2, (m: Map<string, Scheme>, h: Hoisted) => {
                const free: VarSets = freeInType(h.ty);
                return _Map_set(
                  h.name,
                  {
                    vars: _Set_toArray(free.tv),
                    rvars: _Set_toArray(free.rv),
                    ty: h.ty,
                    eq: [] as number[],
                    ord: [] as number[],
                    eqRows: [] as number[],
                    ordRows: [] as number[],
                  },
                  m,
                );
              }),
              acc.env,
              out,
            ),
          };
        }
        default: {
          const other = $match;
          return { ...acc, stmts: concat(acc.stmts, [other]) };
        }
      }
    }),
    { stmts: [] as Stmt[], env: env, made: [] as TypeAt[] },
    stmts,
  );
};
const isGeneric: (sc: Scheme) => boolean = (sc: Scheme) => length(sc.vars) + length(sc.rvars) > 0;
const within = (sorted: [number, TypeAt][], starts: TypeAt[], sp: SpanAt): TypeAt[] =>
  map(
    (it: [number, TypeAt]) => (([, t]: [number, TypeAt]) => t)(it),
    _Array_sortBy(
      (it: [number, TypeAt]) => (([i, ,]: [number, TypeAt]) => i)(it),
      _Array_flatMap(
        (i: number) =>
          _Option_mapOr(
            [] as [number, TypeAt][],
            (it: [number, TypeAt]) => [it],
            _Array_get(i, sorted),
          ),
        _Array_range(firstFrom(starts, sp.start), firstFrom(starts, sp.end + 1)),
      ),
    ),
  );
const fnsOf = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  typed: TypeAt[],
  keep: (a: Scheme) => boolean,
): [string, MonoFn][] => {
  const sorted: [number, TypeAt][] = _Array_sortBy(
    (it: [number, TypeAt]) => (([, t]: [number, TypeAt]) => t.span.start)(it),
    _Array_flatMap(
      (i: number) =>
        _Option_mapOr(
          [] as [number, TypeAt][],
          (t: TypeAt) => [_tuple(i, t)],
          _Array_get(i, typed),
        ),
      _Array_range(0, length(typed)),
    ),
  );
  const starts: TypeAt[] = map(
    (it: [number, TypeAt]) => (([, t]: [number, TypeAt]) => t)(it),
    sorted,
  );
  return _Array_flatMap(
    (s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet" && _v.value._tag === "ELambda"
          ? (({ name, span: sp }) =>
              ((_v) =>
                _v._tag === "Some" && (({ value: sc }) => keep(sc))(_v)
                  ? (({ value: sc }) => [
                      _tuple(name, { stmt: s, ty: sc.ty, typed: within(sorted, starts, sp) }),
                    ])(_v)
                  : ([] as [string, MonoFn][]))(_Map_get(name, env)))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : _v._tag === "SLet"
            ? (({ name, span: sp }) =>
                ((_v) =>
                  _v._tag === "Some" && (({ value: sc }) => isGeneric(sc))(_v)
                    ? (({ value: sc }) => [
                        _tuple(name, { stmt: s, ty: sc.ty, typed: within(sorted, starts, sp) }),
                      ])(_v)
                    : ([] as [string, MonoFn][]))(_Map_get(name, env)))(_v)
            : ([] as [string, MonoFn][]))(s),
    stmts,
  );
};
const monomorphize$ = (
  stmts0: Stmt[],
  env0: Map<string, Scheme>,
  typed: TypeAt[],
  lib: MonoLib,
): {
  items: { stmt: Stmt; tys: Map<string, Ty> }[];
  env: Map<string, Scheme>;
  errs: HookErr[];
  generic: string[];
  instTys: Ty[];
} => {
  const hoisted: { env: Map<string, Scheme>; stmts: Stmt[]; made: TypeAt[] } = hoistLocals(
    stmts0,
    env0,
    typed,
  );
  const stmts: Stmt[] = hoisted.stmts;
  const env: Map<string, Scheme> = hoisted.env;
  const libOwn: Set<string> = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name } = $match;
          return [name];
        }
        case "SExtern": {
          const { name } = $match;
          return [name];
        }
        default: {
          return [] as string[];
        }
      }
    }, lib.stmts),
  );
  const libStmts: Stmt[] = map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(n, nsp, annot, markPrelude(value, libOwn), exported, doc, sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, lib.stmts);
  const pinned: { typed: TypeAt[]; changed: Ty[]; keep: VarSets } = pinLets(
    stmts,
    concat(typed, hoisted.made),
  );
  const libPinned: { typed: TypeAt[]; changed: Ty[]; keep: VarSets } = pinLets(libStmts, lib.typed);
  const spanTys: Map<string, Ty> = _Map_fromEntries(
    map((t: TypeAt) => _tuple(spanKey(t.span), t.ty), pinned.typed),
  );
  const progKeep: VarSets = pinned.keep;
  const libKeep: VarSets = libPinned.keep;
  const rooted: { tys: Map<string, Ty>; changed: Ty[] } = defaults(spanTys, progKeep);
  const rootTys: Map<string, Ty> = rooted.tys;
  const fns: Map<string, MonoFn> = _Map_fromEntries(
    concat(
      fnsOf(stmts, env, pinned.typed, isGeneric),
      fnsOf(libStmts, lib.env, libPinned.typed, (_: Scheme) => true),
    ),
  );
  const generic: Map<string, Ty> = _Map_fromEntries(
    _Array_flatMap(
      (n: string) =>
        _Option_mapOr([] as [string, Ty][], (f: MonoFn) => [_tuple(n, f.ty)], _Map_get(n, fns)),
      _Map_keys(fns),
    ),
  );
  const own = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name } = $match;
          return [name];
        }
        case "SExtern": {
          const { name } = $match;
          return [name];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
  const reserved: {
    errs: HookErr[];
    insts: Map<string, string>;
    made: Map<string, string[]>;
    queue: MonoInst[];
    env: Map<string, Scheme>;
  } = reduce(
    _curry(2, (st, r: [string, SpanAt]) =>
      (([n, rsp]: [string, SpanAt]) =>
        fail(st, `wasm: the name '${n}' is reserved (prefix '__wasm_')`, rsp))(r),
    ),
    { insts: new Map([]), made: new Map([]), queue: [], env: env, errs: [] as HookErr[] },
    filter(
      (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => _Str_startsWith("__wasm_", n))(r),
      map(
        (r: [string, SpanAt]) =>
          (([n, rsp]: [string, SpanAt]) => _tuple(_Option_unwrapOr(n, unprelude(n)), rsp))(r),
        _Array_flatMap((s: Stmt) => {
          const $match = s;
          switch ($match._tag) {
            case "SLet": {
              const { name, value, span: sp } = $match;
              return concat(
                [_tuple(name, sp)],
                filter(
                  (r: [string, SpanAt]) =>
                    (([n, ,]: [string, SpanAt]) =>
                      !_Set_has(_Option_unwrapOr(n, _Array_head(_Str_split(".", n))), own))(r),
                  freeRefs(value, new Set<string>()),
                ),
              );
            }
            default: {
              return [] as [string, SpanAt][];
            }
          }
        }, stmts),
      ),
    ),
  );
  const builtin: (a: string, b: Option<Ty>) => Option<string> = _curry(
    2,
    (g: string, ty: Option<Ty>) =>
      _Array_contains(g, listGlobals)
        ? (Some(`__wasm_List_${g}`) as Option<string>)
        : g === "concat" && listFn(ty)
          ? (Some("__wasm_List_concat") as Option<string>)
          : _Array_contains(g, globals)
            ? (Some(`__wasm_${g}`) as Option<string>)
            : _Map_has(g, renamedGlobals)
              ? _Map_get(g, renamedGlobals)
              : g === "show"
                ? ((_v) =>
                    _v._tag === "Some" &&
                    _v.value._tag === "TyFn" &&
                    _v.value.from._tag === "TyCon" &&
                    _v.value.from.args.length === 0 &&
                    (({
                      value: {
                        from: { name: t },
                      },
                    }) => _Array_contains(t, Strings.shown))(
                      _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                        value: Extract<
                          Extract<Option<Ty>, { _tag: "Some" }>["value"],
                          { _tag: "TyFn" }
                        > & {
                          from: Extract<
                            Extract<
                              Extract<Option<Ty>, { _tag: "Some" }>["value"],
                              { _tag: "TyFn" }
                            >["from"],
                            { _tag: "TyCon" }
                          >;
                        };
                      },
                    )
                      ? (({
                          value: {
                            from: { name: t },
                          },
                        }) => Some(`__wasm_show_${t}`) as Option<string>)(
                          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                            value: Extract<
                              Extract<Option<Ty>, { _tag: "Some" }>["value"],
                              { _tag: "TyFn" }
                            > & {
                              from: Extract<
                                Extract<
                                  Extract<Option<Ty>, { _tag: "Some" }>["value"],
                                  { _tag: "TyFn" }
                                >["from"],
                                { _tag: "TyCon" }
                              >;
                            };
                          },
                        )
                      : _v._tag === "Some" &&
                          _v.value._tag === "TyFn" &&
                          _v.value.from._tag === "TyCon" &&
                          _v.value.from.name === "$host" &&
                          _v.value.from.args.length === 0
                        ? (Some("__wasm_show_host") as Option<string>)
                        : _v._tag === "Some" &&
                            _v.value._tag === "TyFn" &&
                            _v.value.from._tag === "TyOneOf"
                          ? (Some("__wasm_show_host") as Option<string>)
                          : (None as Option<string>))(_Option_map(widenLits, ty))
                : _Option_orElse(
                    _Option_flatMap(
                      (m: string) =>
                        _Option_exists(eqDeep, _Option_flatMap(setElem, ty))
                          ? (Some(`__wasm_Set_${m}`) as Option<string>)
                          : (None as Option<string>),
                      memberOf("Set", setMembers, g),
                    ),
                    _Option_orElse(
                      _Option_map(
                        (m: string) => `__wasm_Dict_${m}`,
                        memberOf("Dict", dictMembers, g),
                      ),
                      _Option_orElse(
                        _Option_map(
                          (m: string) => `__wasm_List_${m}`,
                          memberOf("List", listMembers, g),
                        ),
                        _Option_orElse(
                          _Option_flatMap(
                            (m: string) =>
                              _Option_exists(eqDeep, mapKey(m, ty))
                                ? (Some(`__wasm_Map_${m}`) as Option<string>)
                                : (None as Option<string>),
                            memberOf("Map", mapMembers, g),
                          ),
                          _Option_orElse(
                            _Option_map(
                              (m: string) => `__wasm_Task_${m}`,
                              memberOf("Task", taskMembers, g),
                            ),
                            _Option_orElse(
                              _Option_map(
                                (m: string) => `__wasm_Result_${m}`,
                                memberOf("Result", resultMembers, g),
                              ),
                              _Option_orElse(
                                _Option_flatMap(
                                  (m: string) =>
                                    m !== "contains" || eqArg(ty)
                                      ? (Some(`__wasm_Option_${m}`) as Option<string>)
                                      : (None as Option<string>),
                                  memberOf("Option", optionMembers, g),
                                ),
                                _Option_orElse(
                                  _Option_map(
                                    (m: string) => `__wasm_Str_${m}`,
                                    memberOf("Str", Strings.members, g),
                                  ),
                                  _Option_orElse(
                                    _Option_map(
                                      (m: string) => `__wasm_Array_${m}`,
                                      memberOf("Array", arrayMembers, g),
                                    ),
                                    _Option_flatMap(
                                      (m: string) =>
                                        arrayOk(m, ty)
                                          ? (Some(`__wasm_${m}`) as Option<string>)
                                          : (None as Option<string>),
                                      memberOf("Array", members, g),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
  );
  const resolve: (a: string, b: Option<Ty>) => Option<string> = _curry(
    2,
    (g: string, ty: Option<Ty>) => {
      const $match = unprelude(g);
      switch ($match._tag) {
        case "Some": {
          const { value: p } = $match;
          return builtin(p, ty);
        }
        case "None": {
          return _Map_has(g, generic)
            ? (Some(g) as Option<string>)
            : _Set_has(g, own)
              ? (None as Option<string>)
              : builtin(g, ty);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    },
  );
  const names: (a: [string, SpanAt][]) => string[] = (rs) => map((r) => (([g, ,]) => g)(r), rs);
  const refsOf: Map<string, string[]> = _Map_fromEntries(
    _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SLet" && _v.value._tag === "ELambda"
            ? (({ name: n, value: { params: ps, body: b } }) => [
                _tuple(n, names(freeRefs(b, _Set_fromArray(_Array_flatMap(paramBinds, ps))))),
              ])(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                },
              )
            : _v._tag === "SLet" &&
                (({ name: n, value: v }) =>
                  _Option_exists((sc: Scheme) => holdsFn(sc.ty), _Map_get(n, env)))(_v)
              ? (({ name: n, value: v }) => [_tuple(n, names(freeRefs(v, new Set<string>())))])(_v)
              : ([] as [string, string[]][]))(s),
      stmts,
    ),
  );
  const externs: Set<string> = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SExtern": {
          const { name: n } = $match;
          return [n];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
  const reachesExtern: (a: Expr) => boolean = (v: Expr) => {
    let todo: string[] = names(freeRefs(v, new Set<string>()));
    let seen: Set<string> = new Set<string>();
    while (true) {
      const _step = ((_v) =>
        _v.length === 0
          ? _done(false)
          : _v.length >= 1
            ? (([g, ...rest]) =>
                _Set_has(g, externs)
                  ? _done(true)
                  : _Set_has(g, seen)
                    ? _recur(rest, seen)
                    : _recur(
                        concat(rest, _Map_getOr([] as string[], g, refsOf)),
                        _Set_add(g, seen),
                      ))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(todo);
      if (_step._tag === "recur") {
        [todo, seen] = _step.args;
        continue;
      }
      return _step.value;
    }
  };
  const effectful: Set<string> = _Set_fromArray(
    _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SLet" &&
          (({ name: n, value: v }) => _Map_has(n, generic) && !isLambda(v) && reachesExtern(v))(_v)
            ? (({ name: n, value: v }) => [n])(_v)
            : ([] as string[]))(s),
      stmts,
    ),
  );
  const unmade: (
    a: Map<string, { stmt: Stmt; tys: Map<string, Ty> }[]>,
    b: {
      made: Map<string, string[]>;
      env: Map<string, Scheme>;
      queue: MonoInst[];
      insts: Map<string, string>;
      errs: HookErr[];
    },
  ) => Option<string> = _curry(2, (vals, st) =>
    _Array_find(
      (n: string) => !_Map_has(n, vals) && !_Map_has(n, st.made),
      _Set_toArray(effectful),
    ),
  );
  const resultOnly: (a: string, b: number) => boolean = _curry(2, (n: string, arity: number) => {
    const $match = _Map_get(n, env);
    switch ($match._tag) {
      case "Some": {
        const { value: sc } = $match;
        const free: VarSets = (() => {
          let $i: number = 0;
          let $acc: VarSets = Schemes.emptyVarSets;
          while (true) {
            const i = $i,
              acc = $acc;
            if (i >= (arity > 0 ? arity : 1)) {
              return acc;
            } else {
              const $recur0: number = i + 1;
              const $recur1: VarSets = _Option_mapOr(
                acc,
                (a: Ty) => Schemes.collect(a, acc),
                argAt(i, sc.ty),
              );
              $i = $recur0;
              $acc = $recur1;
              continue;
            }
          }
        })();
        return (
          !_Option_isSome(_Array_find((v: number) => _Set_has(v, free.tv), sc.vars)) &&
          !_Option_isSome(_Array_find((v: number) => _Set_has(v, free.rv), sc.rvars))
        );
      }
      case "None": {
        return false;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
  const defaultInst: (
    a: string,
    b: boolean,
    c: {
      env: Map<string, Scheme>;
      queue: MonoInst[];
      made: Map<string, string[]>;
      insts: Map<string, string>;
      errs: HookErr[];
    },
  ) => {
    env: Map<string, Scheme>;
    queue: MonoInst[];
    made: Map<string, string[]>;
    insts: Map<string, string>;
    errs: HookErr[];
  } = _curry(3, (n: string, own: boolean, st) => {
    const $match = _Map_get(n, env);
    switch ($match._tag) {
      case "Some": {
        const { value: sc } = $match;
        const subst: Subst = {
          tv: _built(
            sc.vars.reduce(
              (m: Map<number, Ty>, v: number) => m.set(v, Types.tUnit),
              new Map<number, Ty>(),
            ),
          ),
          rv: _built(
            sc.rvars.reduce(
              (m: Map<number, Row>, v: number) => m.set(v, Types.RowEmpty),
              new Map<number, Row>(),
            ),
          ),
        };
        const t: Ty = applyTy$(subst, sc.ty);
        const inst: string = own ? n : `${n}#${showType(canon(t))}`;
        return addInst(
          st,
          n,
          `${n}:${showType(canon(t))}`,
          { name: inst, generic: n, subst: subst },
          t,
        );
      }
      case "None": {
        return st;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
  const roots: [
    { stmt: Stmt; tys: Map<string, Ty> }[],
    {
      env: Map<string, Scheme>;
      queue: MonoInst[];
      made: Map<string, string[]>;
      insts: Map<string, string>;
      errs: HookErr[];
    },
  ] = reduce(
    _curry(
      2,
      (
        acc: [
          { stmt: Stmt; tys: Map<string, Ty> }[],
          {
            env: Map<string, Scheme>;
            queue: MonoInst[];
            made: Map<string, string[]>;
            insts: Map<string, string>;
            errs: HookErr[];
          },
        ],
        s: Stmt,
      ) =>
        (([items, st]: [
          { stmt: Stmt; tys: Map<string, Ty> }[],
          {
            env: Map<string, Scheme>;
            queue: MonoInst[];
            made: Map<string, string[]>;
            insts: Map<string, string>;
            errs: HookErr[];
          },
        ]) =>
          ((_v) =>
            _v._tag === "SLet" &&
            _v.value._tag === "ELambda" &&
            _v.exported === true &&
            (({ name, value: { params: ps } }) =>
              _Map_has(name, generic) && resultOnly(name, length(ps)))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
              ? (({ name, value: { params: ps } }) => _tuple(items, defaultInst(name, true, st)))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "SLet" && (({ name, value, exported }) => _Map_has(name, generic))(_v)
                ? (({ name, value, exported }) =>
                    exported || !isLambda(value)
                      ? _tuple(concat(items, [{ stmt: s, tys: rootTys }]), st)
                      : acc)(_v)
                : _v._tag === "SLet"
                  ? (({ name }) =>
                      ((next: {
                        item: { stmt: Stmt; tys: Map<string, Ty> };
                        st: {
                          insts: Map<string, string>;
                          made: Map<string, string[]>;
                          errs: HookErr[];
                          env: Map<string, Scheme>;
                          queue: MonoInst[];
                        };
                      }) => _tuple(concat(items, [next.item]), next.st))(
                        walk(s, name, rootTys, generic, effectful, resolve, st),
                      ))(_v)
                  : ((other) => _tuple(concat(items, [{ stmt: other, tys: rootTys }]), st))(_v))(
            s,
          ))(acc),
    ),
    _tuple([] as { stmt: Stmt; tys: Map<string, Ty> }[], reserved),
    stmts,
  );
  return (([items0, st0]: [
    { stmt: Stmt; tys: Map<string, Ty> }[],
    {
      env: Map<string, Scheme>;
      queue: MonoInst[];
      made: Map<string, string[]>;
      insts: Map<string, string>;
      errs: HookErr[];
    },
  ]) => {
    let $i: number = 0;
    let $items: { stmt: Stmt; tys: Map<string, Ty> }[] = [] as {
      stmt: Stmt;
      tys: Map<string, Ty>;
    }[];
    let $vals: Map<string, { stmt: Stmt; tys: Map<string, Ty> }[]> = new Map<
      string,
      { stmt: Stmt; tys: Map<string, Ty> }[]
    >();
    let $st: {
      env: Map<string, Scheme>;
      queue: MonoInst[];
      made: Map<string, string[]>;
      insts: Map<string, string>;
      errs: HookErr[];
    } = st0;
    let $instTys: Ty[][] = [map((t: TypeAt) => t.ty, hoisted.made)];
    while (true) {
      const i = $i,
        items = $items,
        vals = $vals,
        st = $st,
        instTys = $instTys;
      {
        const $loopMatch = _Array_get(i, st.queue);
        if ($loopMatch._tag === "Some") {
          const { value: q } = $loopMatch;
          {
            const $loopMatch = _Map_get(q.generic, fns);
            if ($loopMatch._tag === "Some") {
              const { value: f } = $loopMatch;
              {
                const base: Map<string, Ty> = ((_v) =>
                  _v._tag === "SLet" && _v.value._tag === "ELambda"
                    ? (({ value: { span: lsp } }) => instTable(f.typed, lsp, q.subst))(
                        _v as Extract<Stmt, { _tag: "SLet" }> & {
                          value: Extract<
                            Extract<Stmt, { _tag: "SLet" }>["value"],
                            { _tag: "ELambda" }
                          >;
                        },
                      )
                    : _v._tag === "SLet"
                      ? (({ span: ssp }) => instTable(f.typed, ssp, q.subst))(_v)
                      : rootTys)(f.stmt);
                {
                  const keep: VarSets = _Set_has(q.generic, own) ? progKeep : libKeep;
                  {
                    const tys: Map<string, Ty> = defaults(base, keep).tys;
                    {
                      const unexported: Stmt = ((_v) =>
                        _v._tag === "SLet"
                          ? (({ name: n, nameSpan: ns, annot, value, exported, doc, span: sp }) =>
                              Ast.SLet(
                                n,
                                ns,
                                annot,
                                value,
                                exported && q.name === q.generic,
                                doc,
                                sp,
                              ))(_v)
                          : ((other) => other)(_v))(f.stmt);
                      {
                        const next: {
                          item: { stmt: Stmt; tys: Map<string, Ty> };
                          st: {
                            insts: Map<string, string>;
                            made: Map<string, string[]>;
                            errs: HookErr[];
                            env: Map<string, Scheme>;
                            queue: MonoInst[];
                          };
                        } = walk(unexported, q.name, tys, generic, effectful, resolve, st);
                        const _step = ((_v) =>
                          _v._tag === "SLet" && _v.value._tag === "ELambda"
                            ? _recur(
                                i + 1,
                                concat(items, [next.item]),
                                vals,
                                next.st,
                                _Array_append(_Map_values(tys), instTys),
                              )
                            : _recur(
                                i + 1,
                                items,
                                _Map_set(
                                  q.generic,
                                  concat(
                                    _Map_getOr(
                                      [] as { stmt: Stmt; tys: Map<string, Ty> }[],
                                      q.generic,
                                      vals,
                                    ),
                                    [next.item],
                                  ),
                                  vals,
                                ),
                                next.st,
                                _Array_append(_Map_values(tys), instTys),
                              ))(f.stmt);
                        [$i, $items, $vals, $st, $instTys] = _step.args;
                        continue;
                      }
                    }
                  }
                }
              }
            }
            if ($loopMatch._tag === "None") {
              const $recur0: number = i + 1;
              const $recur1: { stmt: Stmt; tys: Map<string, Ty> }[] = items;
              const $recur2: Map<string, { stmt: Stmt; tys: Map<string, Ty> }[]> = vals;
              const $recur3: {
                env: Map<string, Scheme>;
                queue: MonoInst[];
                made: Map<string, string[]>;
                insts: Map<string, string>;
                errs: HookErr[];
              } = st;
              const $recur4: Ty[][] = instTys;
              $i = $recur0;
              $items = $recur1;
              $vals = $recur2;
              $st = $recur3;
              $instTys = $recur4;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
        if ($loopMatch._tag === "None") {
          {
            const $loopMatch = unmade(vals, st);
            if ($loopMatch._tag === "Some") {
              const { value: n } = $loopMatch;
              const $recur0: number = i;
              const $recur1: { stmt: Stmt; tys: Map<string, Ty> }[] = items;
              const $recur2: Map<string, { stmt: Stmt; tys: Map<string, Ty> }[]> = vals;
              const $recur3: {
                env: Map<string, Scheme>;
                queue: MonoInst[];
                made: Map<string, string[]>;
                insts: Map<string, string>;
                errs: HookErr[];
              } = defaultInst(n, false, st);
              const $recur4: Ty[][] = instTys;
              $i = $recur0;
              $items = $recur1;
              $vals = $recur2;
              $st = $recur3;
              $instTys = $recur4;
              continue;
            }
            if ($loopMatch._tag === "None") {
              return {
                items: concat(
                  concat(
                    _Array_flatMap(
                      (n: string) =>
                        _Map_getOr([] as { stmt: Stmt; tys: Map<string, Ty> }[], n, vals),
                      filter((n: string) => !_Set_has(n, own), _Map_keys(vals)),
                    ),
                    _Array_flatMap(
                      (it: { stmt: Stmt; tys: Map<string, Ty> }) =>
                        ((_v) =>
                          _v._tag === "SLet" &&
                          _v.exported === false &&
                          (({ name: n, value: v }) => _Map_has(n, generic) && !isLambda(v))(_v)
                            ? (({ name: n, value: v }) =>
                                _Map_getOr([] as { stmt: Stmt; tys: Map<string, Ty> }[], n, vals))(
                                _v,
                              )
                            : [it])(it.stmt),
                      items0,
                    ),
                  ),
                  items,
                ),
                env: st.env,
                errs: st.errs,
                generic: _Map_keys(generic),
                instTys: concat(
                  concat(
                    concat(
                      _Array_flatMap((ts: Ty[]) => ts, instTys),
                      rooted.changed,
                    ),
                    pinned.changed,
                  ),
                  libPinned.changed,
                ),
              };
            }
            throw new Error("non-exhaustive match");
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  })(roots);
};
/**
 * The statements to emit, each with its span table: every statement but the
 * generic functions, then one copy of a generic function per type instance.
 * An exported generic function stays, unwalked, for the emitter to report,
 * unless it is generic only in its result: then it compiles once, under its
 * own name, with those variables at unit (ADR 0188 item 6).
 * Every function of `lib` (`arrays.mochi`, `strings.mochi`) compiles the same
 * way, once per instance a use makes; a program's array and `Str` prelude
 * names resolve to it. Before the walk, each local binding that its uses fix
 * at one type is pinned to it (ADR 0190).
 * `env` gains each instance's scheme; `generic` names the generic functions,
 * whose references that are left already have a diagnostic. `instTys` holds
 * the types of the instances' span tables and of the pinned bindings, which
 * `typed` does not have.
 */
export const monomorphize: _Curry<
  [stmts0: Stmt[], env0: Map<string, Scheme>, typed: TypeAt[], lib: MonoLib],
  {
    items: { stmt: Stmt; tys: Map<string, Ty> }[];
    env: Map<string, Scheme>;
    errs: HookErr[];
    generic: string[];
    instTys: Ty[];
  }
> = _curry(4, monomorphize$);
