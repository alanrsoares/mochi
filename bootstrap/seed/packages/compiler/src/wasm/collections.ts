import type { Expr, LamParam, MapEntry, MatchArm, Pattern, SeqElem, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty, TypeAt } from "../infer/types";

export type WasmMapLit = { ns: string; map: Ty; entry: Ty };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _List_concat,
  _Map_get,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _curry,
  _done,
  _keyOf,
  _list,
  _recur,
  concat,
  eq,
  filter,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey, synSpan } from "../ast/spans";
import { children, mapChildren, mapElems } from "../ast/walk";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { listTy } from "./arrays";
import { indexed } from "./code";
const elemTyAt = (tyAt: Map<string, Ty>, sp: SpanAt): Option<Ty> =>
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
        }) => Some(a) as Option<Ty>)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
          },
        )
      : (None as Option<Ty>))(_Map_get(spanKey(sp), tyAt));

const mapAt = (tyAt: Map<string, Ty>, sp: SpanAt): Option<WasmMapLit> =>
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
const lowerableArm: <A, B>(arm: { guard: Option<A>; pattern: Pattern } & B) => boolean = <A, B>(
  arm: { guard: Option<A>; pattern: Pattern } & B,
) =>
  _Option_isNone(arm.guard) &&
  ((_v) =>
    _v._tag === "PList" && _v.rest._tag === "None"
      ? true
      : _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
        ? true
        : _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PWild"
          ? true
          : _v._tag === "PBind"
            ? true
            : _v._tag === "PWild"
              ? true
              : false)(arm.pattern);
const isListPat: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const lazySwitch: <A, B>(arms: ({ pattern: Pattern; guard: Option<A> } & B)[]) => boolean = <A, B>(
  arms: ({ pattern: Pattern; guard: Option<A> } & B)[],
) =>
  _Option_isSome(
    _Array_find((a: { pattern: Pattern; guard: Option<A> } & B) => isListPat(a.pattern), arms),
  ) &&
  length(filter((a: { guard: Option<A>; pattern: Pattern } & B) => !lowerableArm(a), arms)) === 0;
const lowerCollections$ = (e: Expr, tyAt: Map<string, Ty>): Expr => {
  const go: (a: Expr) => Expr = (x: Expr) => lowerCollections$(x, tyAt);
  return ((_v) =>
    _v._tag === "EList"
      ? (({ elements: elems, span: sp }) => lowerListLit(mapElems(elems, go), sp))(_v)
      : _v._tag === "EMatch" && (({ scrutinee: scrut, arms, span: sp }) => lazySwitch(arms))(_v)
        ? (({ scrutinee: scrut, arms, span: sp }) =>
            ((v: string) =>
              ((ref: Expr) =>
                ((lowered: MatchArm[]) =>
                  Ast.ELetIn(
                    v,
                    exprSpan(scrut),
                    None as Option<TypeExpr>,
                    go(scrut),
                    lazyArm(lowered, 0, ref, sp),
                    sp,
                  ))(map((a: MatchArm) => ({ ...a, body: go(a.body) }), arms)))(
                Ast.ERef(v, exprSpan(scrut)),
              ))(`$ls${show(sp.start)}`))(_v)
        : _v._tag === "ECall" &&
            _v.fn._tag === "ERef" &&
            _v.fn.name === "concat" &&
            _v.args.length === 2 &&
            _v.origin._tag === "Some" &&
            _v.origin.value === "op" &&
            (({ fn: { span: fsp }, args: [a, b], span: sp }) => _Option_isSome(elemTyAt(tyAt, sp)))(
              _v as Extract<Expr, { _tag: "ECall" }> & {
                fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
              },
            )
          ? (({ fn: { span: fsp }, args: [a, b], span: sp }) =>
              Ast.ECall(
                Ast.ERef("prelude:List.concat", fsp),
                [go(a), go(b)],
                None as Option<string>,
                sp,
              ))(
              _v as Extract<Expr, { _tag: "ECall" }> & {
                fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
              },
            )
          : _v._tag === "EMap"
            ? (({ entries, span: sp }) =>
                _Option_match(
                  mapAt(tyAt, sp),
                  () => mapChildren(e, go),
                  (mk) =>
                    Ast.ECall(
                      Ast.ERef(`prelude:${mk.ns}.fromEntries`, synSpan(sp, 1)),
                      [
                        Ast.EArr(
                          map(
                            (ix: [number, MapEntry]) =>
                              (([i, x]: [number, MapEntry]) =>
                                Ast.SEExpr(
                                  Ast.ETuple([go(x.key), go(x.value)], synSpan(sp, 3 + i)),
                                ))(ix),
                            indexed(entries),
                          ),
                          synSpan(sp, 2),
                        ),
                      ],
                      None as Option<string>,
                      sp,
                    ),
                ))(_v)
            : _v._tag === "ESet"
              ? (({ elements: elems, span: sp }) =>
                  Ast.ECall(
                    Ast.ERef("prelude:Set.fromArray", setRefSpan(sp)),
                    [Ast.EArr(mapElems(elems, go), sp)],
                    None as Option<string>,
                    sp,
                  ))(_v)
              : mapChildren(e, go))(e);
};
/**
 * `e` with each collection literal, each lazy `List` switch and each `++` on
 * lists as calls of the helpers. `tyAt` gives the type at a span.
 *
 * - `@{a, ...s}` is `List.lcons(() => a, List.lspread(() => s, List.empty))`:
 *   each element and spread computes when a pull reaches it (ADR 0212).
 * - A lazy `List` switch binds its scrutinee once, then tries each arm in
 *   turn. See `lazyArm`.
 * - `a ++ b` on lists is `List.concat(a, b)`.
 * - `#{k: v, ...}` is `Map.fromEntries([(k, v), ...])`, or `Dict.fromEntries`,
 *   so only the helpers build a `Map` and its hash index (ADR 0221).
 * - `#{a, ...s}` is `Set.fromArray([a, ...s])`: a `Set` holds its array of
 *   distinct elements (ADR 0176, 0201), so a spread of a `Set` is one of its
 *   array. The array keeps the literal's span.
 */
export const lowerCollections: _Curry<[e: Expr, tyAt: Map<string, Ty>], Expr> = _curry(
  2,
  lowerCollections$,
);
const setRefSpan: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({ start: sp.end, end: sp.end });
const lowerListLit = (elems: SeqElem[], sp: SpanAt): Expr => {
  const n: number = length(elems);
  const at: (a: number) => SpanAt = (i: number) => (i === 0 ? sp : synSpan(sp, 3 * i + 3));
  let i: number = n - 1;
  let acc: Expr = Ast.ERef("prelude:List.empty", n === 0 ? sp : synSpan(sp, 0));
  while (true) {
    const _step = ((_v) =>
      _v._tag === "Some" && _v.value._tag === "SEExpr"
        ? (({ value: { expr: x } }) =>
            _recur(
              i - 1,
              Ast.ECall(
                Ast.ERef("prelude:List.lcons", synSpan(sp, 3 * i + 1)),
                [Ast.ELambda([] as LamParam[], x, synSpan(sp, 3 * i + 2)), acc],
                None as Option<string>,
                at(i),
              ),
            ))(
            _v as Extract<Option<SeqElem>, { _tag: "Some" }> & {
              value: Extract<
                Extract<Option<SeqElem>, { _tag: "Some" }>["value"],
                { _tag: "SEExpr" }
              >;
            },
          )
        : _v._tag === "Some" && _v.value._tag === "SESpread"
          ? (({ value: { expr: x } }) =>
              _recur(
                i - 1,
                Ast.ECall(
                  Ast.ERef("prelude:List.lspread", synSpan(sp, 3 * i + 1)),
                  [Ast.ELambda([] as LamParam[], x, synSpan(sp, 3 * i + 2)), acc],
                  None as Option<string>,
                  at(i),
                ),
              ))(
              _v as Extract<Option<SeqElem>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<SeqElem>, { _tag: "Some" }>["value"],
                  { _tag: "SESpread" }
                >;
              },
            )
          : _v._tag === "None"
            ? _done(acc)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, elems));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const lazyArm: <A>(
  arms: ({ body: Expr; pattern: Pattern } & A)[],
  i: number,
  ref0: Expr,
  sp: SpanAt,
) => Expr = _curry(
  4,
  <A>(arms: ({ body: Expr; pattern: Pattern } & A)[], i: number, ref0: Expr, sp: SpanAt) =>
    ((_v) =>
      _v._tag === "Some" && _v.value.pattern._tag === "PList"
        ? (({
            value: {
              pattern: { elems: ps, rest },
              body,
            },
          }) =>
            ((k: number) =>
              ((want: number) =>
                ((b: number) =>
                  ((num: (a: number, b: number) => Expr) =>
                    ((rsp: SpanAt) =>
                      ((v: string) =>
                        ((ref: Expr) =>
                          ((pull: Expr) =>
                            ((bound: Expr) =>
                              ((hit: MatchArm) =>
                                Ast.ELetIn(
                                  v,
                                  rsp,
                                  None as Option<TypeExpr>,
                                  Ast.ECall(
                                    Ast.ERef("prelude:List.lbuf", synSpan(sp, b + 8)),
                                    [num(want, 9), ref0],
                                    None as Option<string>,
                                    synSpan(sp, b + 10),
                                  ),
                                  Ast.EMatch(
                                    pull,
                                    i + 1 < length(arms)
                                      ? [
                                          hit,
                                          {
                                            pattern: Ast.PWild(sp),
                                            guard: None as Option<Expr>,
                                            body: lazyArm(arms, i + 1, ref, sp),
                                          },
                                        ]
                                      : [hit],
                                    sp,
                                  ),
                                  sp,
                                ))({
                                pattern: Ast.PArr(
                                  ps,
                                  _Option_map((_: Pattern) => Ast.PWild(sp), rest),
                                  synSpan(sp, b + 6),
                                ),
                                guard: None,
                                body: bound,
                              }))(
                              ((_v) =>
                                _v._tag === "Some" && _v.value._tag === "PBind"
                                  ? (({ value: { name: r, span: rsp } }) =>
                                      Ast.ELetIn(
                                        r,
                                        rsp,
                                        None as Option<TypeExpr>,
                                        Ast.ECall(
                                          Ast.ERef("prelude:drop", synSpan(sp, b + 4)),
                                          [num(k, 5), ref],
                                          None as Option<string>,
                                          synSpan(sp, b + 7),
                                        ),
                                        body,
                                        sp,
                                      ))(
                                      _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                                        value: Extract<
                                          Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                                          { _tag: "PBind" }
                                        >;
                                      },
                                    )
                                  : body)(rest),
                            ))(
                            Ast.ECall(
                              Ast.ERef("prelude:List.lpull", synSpan(sp, b + 1)),
                              [num(want, 2), ref],
                              None as Option<string>,
                              synSpan(sp, b + 3),
                            ),
                          ))(Ast.ERef(v, rsp)))(`$lb${show(sp.start)}_${show(i)}`))(
                      exprSpan(ref0),
                    ))(
                    _curry(2, (x: number, j: number) => Ast.ENum(x, show(x), synSpan(sp, b + j))),
                  ))(12 * i))(_Option_isSome(rest) ? k : k + 1))(length(ps)))(
            _v as Extract<Option<{ body: Expr; pattern: Pattern } & A>, { _tag: "Some" }> & {
              value: Extract<
                Option<{ body: Expr; pattern: Pattern } & A>,
                { _tag: "Some" }
              >["value"] & {
                pattern: Extract<
                  Extract<
                    Option<{ body: Expr; pattern: Pattern } & A>,
                    { _tag: "Some" }
                  >["value"]["pattern"],
                  { _tag: "PList" }
                >;
              };
            },
          )
        : _v._tag === "Some" && _v.value.pattern._tag === "PBind"
          ? (({
              value: {
                pattern: { name: x, span: xsp },
                body,
              },
            }) => Ast.ELetIn(x, xsp, None as Option<TypeExpr>, ref0, body, sp))(
              _v as Extract<Option<{ body: Expr; pattern: Pattern } & A>, { _tag: "Some" }> & {
                value: Extract<
                  Option<{ body: Expr; pattern: Pattern } & A>,
                  { _tag: "Some" }
                >["value"] & {
                  pattern: Extract<
                    Extract<
                      Option<{ body: Expr; pattern: Pattern } & A>,
                      { _tag: "Some" }
                    >["value"]["pattern"],
                    { _tag: "PBind" }
                  >;
                };
              },
            )
          : _v._tag === "Some"
            ? (({ value: { body } }) => body)(
                _v as Extract<Option<{ body: Expr; pattern: Pattern } & A>, { _tag: "Some" }>,
              )
            : _v._tag === "None"
              ? ref0
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(_Array_get(i, arms)),
);
const typeAt = (span: { end: number; start: number }, ty: Ty): TypeAt => ({
  span: span,
  ty: ty,
  sym: None,
});
const fn2 = (a: Ty, b: Ty, c: Ty): Ty => Types.TyFn(a, Types.TyFn(b, c));
const listLitTys = (elems: SeqElem[], l: Ty, a: Ty, sp: SpanAt): TypeAt[] => {
  const thunk: (a: Ty) => Ty = (to: Ty) => Types.TyFn(Types.tPrim("unit"), to);
  return concat(
    [typeAt(synSpan(sp, 0), l)],
    _Array_flatMap(
      (ix: [number, SeqElem]) =>
        (([i, el]: [number, SeqElem]) => {
          const own: Ty = ((_v) =>
            _v._tag === "SEExpr"
              ? thunk(a)
              : _v._tag === "SESpread"
                ? thunk(l)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(el);
          return [
            typeAt(synSpan(sp, 3 * i + 1), fn2(own, l, l)),
            typeAt(synSpan(sp, 3 * i + 2), own),
            typeAt(synSpan(sp, 3 * i + 3), l),
          ];
        })(ix),
      indexed(elems),
    ),
  );
};
const lazyArmTys = (i: number, l: Ty, a: Ty, sp: SpanAt): TypeAt[] => {
  const num: Ty = Types.tPrim("number");
  const arr: Ty = Types.TyCon("Array", [a]);
  return map(
    (jt: [number, Ty]) => (([j, ty]: [number, Ty]) => typeAt(synSpan(sp, 12 * i + j + 1), ty))(jt),
    indexed([fn2(num, l, arr), num, arr, fn2(num, l, l), num, arr, l, fn2(num, l, l), num, l]),
  );
};
const collectionTys$ = (e: Expr, tyAt: Map<string, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "EList"
      ? (({ elements: elems, span: sp }) =>
          _Option_mapOr(
            [],
            (a: Ty) => listLitTys(elems, Types.TyCon(listTy, [a]), a, sp),
            elemTyAt(tyAt, sp),
          ))(_v)
      : _v._tag === "EMatch" && (({ scrutinee: scrut, arms, span: sp }) => lazySwitch(arms))(_v)
        ? (({ scrutinee: scrut, arms, span: sp }) =>
            _Option_mapOr(
              [],
              (a: Ty) =>
                _Array_flatMap(
                  (i: number) => lazyArmTys(i, Types.TyCon(listTy, [a]), a, sp),
                  _Array_range(0, length(arms)),
                ),
              elemTyAt(tyAt, exprSpan(scrut)),
            ))(_v)
        : _v._tag === "EMap"
          ? (({ entries, span: sp }) =>
              _Option_match(
                mapAt(tyAt, sp),
                () => [],
                (mk) => {
                  const arr: Ty = Types.TyCon("Array", [mk.entry]);
                  return concat(
                    [typeAt(synSpan(sp, 1), Types.TyFn(arr, mk.map)), typeAt(synSpan(sp, 2), arr)],
                    map(
                      (i: number) => typeAt(synSpan(sp, 3 + i), mk.entry),
                      _Array_range(0, length(entries)),
                    ),
                  );
                },
              ))(_v)
          : _v._tag === "ESet"
            ? (({ span: sp }) =>
                ((_v) =>
                  _v._tag === "Some" &&
                  _v.value._tag === "TyCon" &&
                  _v.value.name === "Set" &&
                  _v.value.args.length === 1
                    ? (({
                        value: {
                          args: [a],
                        },
                      }) => [
                        typeAt(
                          setRefSpan(sp),
                          Types.TyFn(Types.TyCon("Array", [a]), Types.TyCon("Set", [a])),
                        ),
                      ])(
                        _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                          value: Extract<
                            Extract<Option<Ty>, { _tag: "Some" }>["value"],
                            { _tag: "TyCon" }
                          >;
                        },
                      )
                    : [])(_Map_get(spanKey(sp), tyAt)))(_v)
            : [])(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => collectionTys$(c, tyAt) as TypeAt[], children(e)),
  );
};
/**
 * The types of the nodes that `lowerCollections` makes for `e`, from the type
 * of each literal and of each lazy switch's scrutinee.
 */
export const collectionTys: _Curry<[e: Expr, tyAt: Map<string, Ty>], TypeAt[]> = _curry(
  2,
  collectionTys$,
);
