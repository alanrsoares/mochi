import type { Expr, Field, InterpPart, MatchArm, PatField, Pattern, Stmt } from "../ast/ast";
import type { BinderSym, Row, SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";
import type { LiftItem } from "./lift";

export type WasmMapLit = { ns: string; map: Ty; entry: Ty };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Array_reverse,
  _List_concat,
  _Map_get,
  _Map_has,
  _Map_set,
  _Option_exists,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Str_codeAt,
  _Str_split,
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
  _pOrder,
  _pPut,
  _pSame,
  _recur,
  _setAdd,
  _tuple,
  concat,
  eq,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { exprSpan } from "../infer/infer";
import { listTy } from "./arrays";
import {
  children,
  freeRefs,
  mapChildren,
  interpExprs,
  setRefSpan,
  jsxPropsSpan,
  ctorCallSpan,
  lazySwitch,
  synSpan,
  spanKey,
} from "./lift";
import { refKey, unprelude } from "./mono";
import { indexed, unsupportedAt } from "./code";
import { aliasTys, optTy, resultOf, widenLits } from "./keys";
import { pipeCall } from "./context";
export const zipItems: <D>(stmts: Stmt[], items: ({ tys: Map<string, Ty> } & D)[]) => LiftItem[] =
  _curry(2, <D>(stmts: Stmt[], items: ({ tys: Map<string, Ty> } & D)[]) =>
    map(
      (is: [number, Stmt]) =>
        (([i, st]: [number, Stmt]) => ({
          stmt: st,
          tys: _Option_mapOr(
            new Map<string, Ty>(),
            (it: { tys: Map<string, Ty> } & D) => it.tys,
            _Array_get(i, items),
          ),
        }))(is),
      indexed(stmts),
    ),
  );
const patStrs: (p: Pattern) => [string, SpanAt][] = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PStr") {
        const { value: v, span: sp } = $loopMatch;
        return [_tuple(v, sp)];
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields: fs } = $loopMatch;
        return _Array_flatMap((f: PatField) => patStrs(f.pat), fs);
      }
      if ($loopMatch._tag === "PCtor") {
        const { args: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if ($loopMatch._tag === "PList") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_flatMap(patStrs, alts);
      }
      return [] as [string, SpanAt][];
    }
  }
};
export const strLits: (e: Expr) => [string, SpanAt][] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      const { value: v, span: sp } = $match;
      return [_tuple(v, sp)];
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return concat(
        concat(
          [_tuple("", sp)],
          _Array_flatMap((p: InterpPart) => {
            const $match$ = p;
            switch ($match$._tag) {
              case "IPLit": {
                const { value: v } = $match$;
                return [_tuple(v, sp)];
              }
              case "IPExpr": {
                return [] as [string, SpanAt][];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }, parts),
        ),
        _Array_flatMap(strLits, interpExprs(parts)),
      );
    }
    case "EMatch": {
      const { arms } = $match;
      return concat(
        _Array_flatMap((a: MatchArm) => patStrs(a.pattern), arms),
        _Array_flatMap(strLits, children(e)),
      );
    }
    default: {
      return _Array_flatMap(strLits, children(e));
    }
  }
};
export const hasStr: (ty: Ty) => boolean = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
      ? true
      : _v._tag === "TyCon"
        ? (({ args: xs }) => _Option_isSome(_Array_find(hasStr, xs)))(_v)
        : _v._tag === "TyFn"
          ? (({ from: a, to: b }) => hasStr(a) || hasStr(b))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => rowHasStr(row))(_v)
            : false)(widenLits(ty));
const rowHasStr: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, optional: fo, rest } = $match;
      const ty: Ty = optTy(ft, fo);
      return hasStr(ty) || rowHasStr(rest);
    }
    default: {
      return false;
    }
  }
};
const setLits: (e: Expr) => SpanAt[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ESet": {
      const { span: sp } = $match;
      return concat([sp], _Array_flatMap(setLits, children(e)));
    }
    default: {
      return _Array_flatMap(setLits, children(e));
    }
  }
};
const withSetRefs$ = (stmts: Stmt[], typed: TypeAt[]): TypeAt[] => {
  const spans: Set<string> = _Set_fromArray(
    map(
      spanKey,
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SLet": {
            const { value } = $match;
            return setLits(value);
          }
          default: {
            return [] as SpanAt[];
          }
        }
      }, stmts),
    ),
  );
  return _Set_size(spans) === 0
    ? typed
    : concat(
        typed,
        _Array_flatMap(
          (t: TypeAt) =>
            ((_v) =>
              _v._tag === "TyCon" &&
              _v.name === "Set" &&
              _v.args.length === 1 &&
              (({ args: [el] }) => _Set_has(spanKey(t.span), spans))(
                _v as Extract<Ty, { _tag: "TyCon" }>,
              )
                ? (({ args: [el] }) => [
                    {
                      span: setRefSpan(t.span),
                      ty: Types.TyFn(Types.TyCon("Array", [el]), t.ty),
                      sym: None as Option<BinderSym>,
                    },
                  ])(_v as Extract<Ty, { _tag: "TyCon" }>)
                : ([] as TypeAt[]))(t.ty),
          typed,
        ),
      );
};
export const withSetRefs: _Curry<[stmts: Stmt[], typed: TypeAt[]], TypeAt[]> = _curry(
  2,
  withSetRefs$,
);
const jsxPropLits: (e: Expr) => [Field[], SpanAt][] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 3 &&
    _v.args[1]._tag === "ERecord" &&
    _v.args[1].spread._tag === "None" &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "jsx"
      ? (({ args: [, { fields }], span: sp }) =>
          concat([_tuple(fields, sp)], _Array_flatMap(jsxPropLits, children(e))))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            args: [
              Extract<Expr, { _tag: "ECall" }>["args"][number],
              Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERecord" }> & {
                spread: Extract<
                  Extract<
                    Extract<Expr, { _tag: "ECall" }>["args"][number],
                    { _tag: "ERecord" }
                  >["spread"],
                  { _tag: "None" }
                >;
              },
              Extract<Expr, { _tag: "ECall" }>["args"][number],
            ];
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _Array_flatMap(jsxPropLits, children(e)))(e);
const withJsxProps$ = (stmts: Stmt[], typed: TypeAt[]): TypeAt[] => {
  const lits: [Field[], SpanAt][] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return jsxPropLits(value);
      }
      default: {
        return [] as [Field[], SpanAt][];
      }
    }
  }, stmts);
  return length(lits) === 0
    ? typed
    : ((at: Map<string, Ty>) =>
        concat(
          typed,
          _Array_flatMap(
            (fs: [Field[], SpanAt]) =>
              (([fields, sp]: [Field[], SpanAt]) => {
                const row: Option<Row> = reduce(
                  _curry(2, (acc: Option<Row>, f: Field) =>
                    _Option_flatMap(
                      (r: Row) =>
                        _Option_map(
                          (t: Ty) => Types.RowExtend(f.name, t, false, r),
                          _Map_get(spanKey(exprSpan(f.value)), at),
                        ),
                      acc,
                    ),
                  ),
                  Some(Types.RowEmpty) as Option<Row>,
                  _Array_reverse(fields),
                );
                return _Option_match(
                  row,
                  () => [] as TypeAt[],
                  (r) => [
                    {
                      span: jsxPropsSpan(sp),
                      ty: Types.TyRecord(r),
                      sym: None as Option<BinderSym>,
                    },
                  ],
                );
              })(fs),
            lits,
          ),
        ))(
        reduce(
          _curry(2, (m: Map<string, Ty>, t: TypeAt) => _Map_set(spanKey(t.span), t.ty, m)),
          new Map<string, Ty>(),
          typed,
        ),
      );
};
export const withJsxProps: _Curry<[stmts: Stmt[], typed: TypeAt[]], TypeAt[]> = _curry(
  2,
  withJsxProps$,
);
const ctorFields: (ty: Ty) => number = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { to } = $match;
      return 1 + ctorFields(to);
    }
    default: {
      return 0;
    }
  }
};
const ctorArity$ = (
  tyAt: Map<string, Ty>,
  lets: Set<string>,
  free: Set<string>,
  c: string,
  sp: SpanAt,
): Option<number> => {
  const parts: string[] = _Str_split(".", _Option_unwrapOr(c, unprelude(c)));
  const name: string = _Option_unwrapOr(c, _Array_get(length(parts) - 1, parts));
  return _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(0, name)) &&
    _Set_has(refKey(c, sp), free) &&
    !_Set_has(c, lets)
    ? _Option_flatMap(
        (ty: Ty) =>
          ctorFields(ty) > 0 ? (Some(ctorFields(ty)) as Option<number>) : (None as Option<number>),
        _Map_get(spanKey(sp), tyAt),
      )
    : (None as Option<number>);
};
export const ctorArity: _Curry<
  [tyAt: Map<string, Ty>, lets: Set<string>, free: Set<string>, c: string, sp: SpanAt],
  Option<number>
> = _curry(5, ctorArity$);
const ctorCalls$ = (stmts: Stmt[], tyAt: Map<string, Ty>): TypeAt[] =>
  _Array_flatMap(
    (sp: SpanAt) =>
      _Option_match(
        _Map_get(spanKey(sp), tyAt),
        () => [] as TypeAt[],
        (ty) => [{ span: ctorCallSpan(sp), ty: resultOf(ty), sym: None }],
      ),
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return etaSpans(value);
        }
        default: {
          return [] as SpanAt[];
        }
      }
    }, stmts),
  );
export const ctorCalls: _Curry<[stmts: Stmt[], tyAt: Map<string, Ty>], TypeAt[]> = _curry(
  2,
  ctorCalls$,
);
const isListAt$ = (tyAt: Map<string, Ty>, sp: SpanAt): boolean =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "TyCon"
      ? (({ value: { name: n } }) => n === listTy)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
          },
        )
      : false)(_Map_get(spanKey(sp), tyAt));
export const isListAt: _Curry<[tyAt: Map<string, Ty>, sp: SpanAt], boolean> = _curry(2, isListAt$);

const mapAt$ = (tyAt: Map<string, Ty>, sp: SpanAt): Option<WasmMapLit> =>
  ((_v) =>
    _v._tag === "Some" &&
    _v.value._tag === "TyCon" &&
    _v.value.name === "Map" &&
    _v.value.args.length === 2
      ? (({
          value: {
            args: [k, v],
          },
        }) =>
          Some({
            ns: "Map",
            map: Types.TyCon("Map", [k, v]),
            entry: Types.TyCon("tuple", [k, v]),
          }) as Option<WasmMapLit>)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
          },
        )
      : _v._tag === "Some" &&
          _v.value._tag === "TyCon" &&
          _v.value.name === "Dict" &&
          _v.value.args.length === 1
        ? (({
            value: {
              args: [v],
            },
          }) =>
            Some({
              ns: "Dict",
              map: Types.TyCon("Dict", [v]),
              entry: Types.TyCon("tuple", [Types.tPrim("string"), v]),
            }) as Option<WasmMapLit>)(
            _v as Extract<Option<Ty>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
            },
          )
        : (None as Option<WasmMapLit>))(
    _Option_map(Schemes.widenLits, _Map_get(spanKey(sp), tyAt)),
  );
export const mapAt: _Curry<[tyAt: Map<string, Ty>, sp: SpanAt], Option<WasmMapLit>> = _curry(
  2,
  mapAt$,
);
const mapTys$ = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "EMap"
      ? (({ entries, span: sp }) =>
          _Option_match(
            mapAt$(tyAt, sp),
            () => [],
            (mk) => {
              const arr: Ty = Types.TyCon("Array", [mk.entry]);
              return concat(
                [
                  { span: synSpan(sp, 1), ty: Types.TyFn(arr, mk.map), sym: None },
                  { span: synSpan(sp, 2), ty: arr, sym: None },
                ],
                map(
                  (i: number) => ({ span: synSpan(sp, 3 + i), ty: mk.entry, sym: None }),
                  _Array_range(0, length(entries)),
                ),
              );
            },
          ))(_v)
      : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => mapTys$(c, tyAt) as TypeAt[], children(e)),
  );
};
export const mapTys: _Curry<[e: Expr, tyAt: Map<string, Ty>], TypeAt[]> = _curry(2, mapTys$);
const listTys$ = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const at = _curry(2, (sp, ty) => ({ span: sp, ty: ty, sym: None }));
  const fn2: (a: Ty, b: Ty, c: Ty) => Ty = _curry(3, (a: Ty, b: Ty, c: Ty) =>
    Types.TyFn(a, Types.TyFn(b, c)),
  );
  const num: Ty = Types.tPrim("number");
  const mine = ((_v) =>
    _v._tag === "EList"
      ? (({ elements: elems, span: sp }) =>
          ((_v) =>
            _v._tag === "Some" &&
            _v.value._tag === "TyCon" &&
            _v.value.args.length === 1 &&
            (({
              value: {
                name: n,
                args: [a],
              },
            }) => n === listTy)(
              _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
              },
            )
              ? (({
                  value: {
                    name: n,
                    args: [a],
                  },
                }) =>
                  ((l: Ty) =>
                    ((thunk: Ty) =>
                      concat(
                        [at(synSpan(sp, 0), l)],
                        _Array_flatMap(
                          (i: number) =>
                            ((_v) =>
                              _v._tag === "Some" && _v.value._tag === "SEExpr"
                                ? [
                                    at(synSpan(sp, 3 * i + 1), fn2(thunk, l, l)),
                                    at(synSpan(sp, 3 * i + 2), thunk),
                                    at(synSpan(sp, 3 * i + 3), l),
                                  ]
                                : ((lthunk: Ty) => [
                                    at(synSpan(sp, 3 * i + 1), fn2(lthunk, l, l)),
                                    at(synSpan(sp, 3 * i + 2), lthunk),
                                    at(synSpan(sp, 3 * i + 3), l),
                                  ])(Types.TyFn(Types.tPrim("unit"), l)))(_Array_get(i, elems)),
                          _Array_range(0, length(elems)),
                        ),
                      ))(Types.TyFn(Types.tPrim("unit"), a)))(Types.TyCon(n, [a])))(
                  _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<Ty>, { _tag: "Some" }>["value"],
                      { _tag: "TyCon" }
                    >;
                  },
                )
              : [])(_Map_get(spanKey(sp), tyAt)))(_v)
      : _v._tag === "EMatch" && (({ scrutinee: scrut, arms, span: sp }) => lazySwitch(arms))(_v)
        ? (({ scrutinee: scrut, arms, span: sp }) =>
            ((_v) =>
              _v._tag === "Some" &&
              _v.value._tag === "TyCon" &&
              _v.value.args.length === 1 &&
              (({
                value: {
                  name: n,
                  args: [a],
                },
              }) => n === listTy)(
                _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                  value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
                },
              )
                ? (({
                    value: {
                      name: n,
                      args: [a],
                    },
                  }) =>
                    ((l: Ty) =>
                      ((arr: Ty) =>
                        _Array_flatMap(
                          (i: number) => {
                            const b: number = 12 * i;
                            return [
                              at(synSpan(sp, b + 1), fn2(num, l, arr)),
                              at(synSpan(sp, b + 2), num),
                              at(synSpan(sp, b + 3), arr),
                              at(synSpan(sp, b + 4), fn2(num, l, l)),
                              at(synSpan(sp, b + 5), num),
                              at(synSpan(sp, b + 6), arr),
                              at(synSpan(sp, b + 7), l),
                              at(synSpan(sp, b + 8), fn2(num, l, l)),
                              at(synSpan(sp, b + 9), num),
                              at(synSpan(sp, b + 10), l),
                            ];
                          },
                          _Array_range(0, length(arms)),
                        ))(Types.TyCon("Array", [a])))(Types.TyCon(n, [a])))(
                    _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<Ty>, { _tag: "Some" }>["value"],
                        { _tag: "TyCon" }
                      >;
                    },
                  )
                : [])(_Map_get(spanKey(exprSpan(scrut)), tyAt)))(_v)
        : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => listTys$(c, tyAt) as TypeAt[], children(e)),
  );
};
export const listTys: _Curry<[e: Expr, tyAt: Map<string, Ty>], TypeAt[]> = _curry(2, listTys$);
const taskTys$ = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "ELetBind" && (({ monad, value, span: sp }) => monad === "Task")(_v)
      ? (({ monad, value, span: sp }) =>
          ((_v) =>
            _v[0]._tag === "Some" &&
            _v[0].value._tag === "TyFn" &&
            _v[0].value.to._tag === "TyCon" &&
            _v[0].value.to.args.length === 2 &&
            _v[1]._tag === "Some"
              ? (([
                  {
                    value: {
                      from: sg,
                      to: {
                        name: res,
                        args: [a, e],
                      },
                    },
                  },
                  { value: r },
                ]) =>
                  ((vt: Ty) =>
                    ((lam: Ty) => [
                      { span: synSpan(sp, 1), ty: Types.TyFn(lam, Types.TyFn(vt, r)), sym: None },
                      { span: synSpan(sp, 2), ty: lam, sym: None },
                    ])(Types.TyFn(a, r)))(Types.TyFn(sg, Types.TyCon(res, [a, e]))))(
                  _v as [
                    Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }> & {
                      value: Extract<
                        Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>["value"],
                        { _tag: "TyFn" }
                      > & {
                        to: Extract<
                          Extract<
                            Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>["value"],
                            { _tag: "TyFn" }
                          >["to"],
                          { _tag: "TyCon" }
                        >;
                      };
                    },
                    Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
                  ],
                )
              : [])(_tuple(_Map_get(spanKey(exprSpan(value)), tyAt), _Map_get(spanKey(sp), tyAt))))(
          _v,
        )
      : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => taskTys$(c, tyAt) as TypeAt[], children(e)),
  );
};
export const taskTys: _Curry<[e: Expr, tyAt: Map<string, Ty>], TypeAt[]> = _curry(2, taskTys$);
export const taskArity: (ty: Ty) => Option<number> = (ty: Ty) => {
  let t: Ty = ty;
  let n: number = 0;
  while (true) {
    const _step = ((_v) =>
      _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
        ? _done(Some(n) as Option<number>)
        : _v._tag === "TyFn"
          ? (({ to: b }) => _recur(b, n + 1))(_v)
          : _done(None as Option<number>))(t);
    if (_step._tag === "recur") {
      [t, n] = _step.args;
      continue;
    }
    return _step.value;
  }
};
export const taskRaw: (ty: Ty) => Ty = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return Types.TyFn(a, taskRaw(b));
    }
    default: {
      return Types.tPrim("string");
    }
  }
};
const asTaskCall = (e: Expr, exts: Map<string, number>, free: Set<string>): Option<Expr> => {
  const c: Expr = ((_v) =>
    _v._tag === "EPipe"
      ? (({ left, right, fast, span: sp }) => pipeCall(left, right, fast, sp))(_v)
      : e)(e);
  return ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    (({ fn: { name: n, span: rsp }, args }) =>
      _Set_has(spanKey(rsp), free) && eq(_Map_get(n, exts), Some(length(args)) as Option<number>))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name: n, span: rsp }, args }) => Some(c) as Option<Expr>)(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : (None as Option<Expr>))(c);
};
const taskRefSpans$ = (e: Expr, exts: Map<string, number>): Set<string> =>
  _Set_fromArray(
    _Array_flatMap(
      (r: [string, SpanAt]) =>
        (([n, sp]: [string, SpanAt]) => (_Map_has(n, exts) ? [spanKey(sp)] : ([] as string[])))(r),
      freeRefs(e, new Set<string>()),
    ),
  );
export const taskRefSpans: _Curry<[e: Expr, exts: Map<string, number>], Set<string>> = _curry(
  2,
  taskRefSpans$,
);
const lowerTaskCalls$ = (e: Expr, exts: Map<string, number>, free: Set<string>): Expr =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "ECall" && _v.value.fn._tag === "ERef"
      ? (({
          value: {
            fn: { name: n },
            args,
            origin,
            span: csp,
          },
        }) =>
          Ast.ECall(
            Ast.ERef("prelude:Task.fromJs", synSpan(csp, 1)),
            [
              Ast.ECall(
                Ast.ERef(n, synSpan(csp, 3)),
                map((a: Expr) => lowerTaskCalls$(a, exts, free), args),
                origin,
                synSpan(csp, 2),
              ),
            ],
            None as Option<string>,
            csp,
          ))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
            };
          },
        )
      : mapChildren(e, (c: Expr) => lowerTaskCalls$(c, exts, free)))(asTaskCall(e, exts, free));
export const lowerTaskCalls: _Curry<[e: Expr, exts: Map<string, number>, free: Set<string>], Expr> =
  _curry(3, lowerTaskCalls$);
const taskCallTys$ = (
  e: Expr,
  exts: Map<string, number>,
  free: Set<string>,
  env0: Map<string, Scheme>,
  tyAt: Map<string, Ty>,
): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "Some" && _v.value._tag === "ECall" && _v.value.fn._tag === "ERef"
      ? (({
          value: {
            fn: { name: n },
            span: csp,
          },
        }) =>
          ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: task }, { value: sc }]) =>
                  ((str: Ty) => [
                    { span: synSpan(csp, 1), ty: Types.TyFn(str, task), sym: None },
                    { span: synSpan(csp, 2), ty: str, sym: None },
                    { span: synSpan(csp, 3), ty: aliasTys(taskRaw(sc.ty)), sym: None },
                  ])(Types.tPrim("string")))(
                  _v as [
                    Extract<[Option<Ty>, Option<Scheme>][0], { _tag: "Some" }>,
                    Extract<[Option<Ty>, Option<Scheme>][1], { _tag: "Some" }>,
                  ],
                )
              : [])(_tuple(_Map_get(spanKey(csp), tyAt), _Map_get(n, env0))))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
            };
          },
        )
      : [])(asTaskCall(e, exts, free));
  return concat(
    mine,
    _Array_flatMap((c: Expr) => taskCallTys$(c, exts, free, env0, tyAt) as TypeAt[], children(e)),
  );
};
export const taskCallTys: _Curry<
  [
    e: Expr,
    exts: Map<string, number>,
    free: Set<string>,
    env0: Map<string, Scheme>,
    tyAt: Map<string, Ty>,
  ],
  TypeAt[]
> = _curry(5, taskCallTys$);
const bareTaskRefs$ = (e: Expr, exts: Map<string, number>, free: Set<string>): PErr[] =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "ECall"
      ? (({ value: { args } }) => _Array_flatMap((a: Expr) => bareTaskRefs$(a, exts, free), args))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>;
          },
        )
      : ((_v) =>
          _v._tag === "ERef" && (({ name: n, span: sp }) => _Set_has(spanKey(sp), free))(_v)
            ? (({ name: n, span: sp }) =>
                unsupportedAt(
                  `extern '${n}' that returns a Task, other than called with all its arguments`,
                  sp,
                ))(_v)
            : _Array_flatMap((c: Expr) => bareTaskRefs$(c, exts, free), children(e)))(e))(
    asTaskCall(e, exts, free),
  );
export const bareTaskRefs: _Curry<[e: Expr, exts: Map<string, number>, free: Set<string>], PErr[]> =
  _curry(3, bareTaskRefs$);
const etaSpans: (e: Expr) => SpanAt[] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ELambda" &&
    _v.body._tag === "ECall" &&
    _v.body.fn._tag === "ERef" &&
    _v.body.origin._tag === "None" &&
    (({
      body: {
        fn: { span: rsp },
        span: csp,
      },
      span: sp,
    }) => spanKey(rsp) === spanKey(sp) && spanKey(csp) === spanKey(ctorCallSpan(sp)))(
      _v as Extract<Expr, { _tag: "ELambda" }> & {
        body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
          fn: Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["fn"],
            { _tag: "ERef" }
          >;
          origin: Extract<
            Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["origin"],
            { _tag: "None" }
          >;
        };
      },
    )
      ? (({
          body: {
            fn: { span: rsp },
            span: csp,
          },
          span: sp,
        }) => [sp])(
          _v as Extract<Expr, { _tag: "ELambda" }> & {
            body: Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
              origin: Extract<
                Extract<Extract<Expr, { _tag: "ELambda" }>["body"], { _tag: "ECall" }>["origin"],
                { _tag: "None" }
              >;
            };
          },
        )
      : _Array_flatMap(etaSpans, children(e)))(e);
