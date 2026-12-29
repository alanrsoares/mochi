import type { Expr, LamParam, MapEntry, MatchArm, Pattern, SeqElem, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty, TypeAt } from "../infer/types";

export type WasmMapLit = { ns: string; map: Ty; entry: Ty };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Map_get,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _curry,
  _tuple,
  concat,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { splitAs, tempMark } from "../ast/names";
import { exprSpan, spanKey, synSpan } from "../ast/spans";
import { children, mapChildren, mapElems } from "../ast/walk";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { listTy } from "./arrays";
import { indexed } from "./code";
const elemTyAt = (tyAt: Map<number, Ty>, sp: SpanAt): Option<Ty> => {
  const $match = _Map_get(spanKey(sp), tyAt);
  if ($match._tag === "Some" && $match.value._tag === "TyCon" && $match.value.args.length === 1) {
    const {
      value: {
        name: n,
        args: [a],
      },
    } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
    };
    if (n === listTy) {
      return Some(a) as Option<Ty>;
    }
  }
  return None as Option<Ty>;
};

const mapAt = (tyAt: Map<number, Ty>, sp: SpanAt): Option<WasmMapLit> => {
  const $match = _Option_map(Schemes.widenLits, _Map_get(spanKey(sp), tyAt));
  if (
    $match._tag === "Some" &&
    $match.value._tag === "TyCon" &&
    $match.value.name === "Map" &&
    $match.value.args.length === 2
  ) {
    const {
      value: {
        args: [k, v],
      },
    } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
    };
    return Some({
      ns: "Map",
      map: Types.TyCon("Map", [k, v]),
      entry: Types.TyCon("tuple", [k, v]),
    }) as Option<WasmMapLit>;
  }
  if (
    $match._tag === "Some" &&
    $match.value._tag === "TyCon" &&
    $match.value.name === "Dict" &&
    $match.value.args.length === 1
  ) {
    const {
      value: {
        args: [v],
      },
    } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyCon" }>;
    };
    return Some({
      ns: "Dict",
      map: Types.TyCon("Dict", [v]),
      entry: Types.TyCon("tuple", [Types.tPrim("string"), v]),
    }) as Option<WasmMapLit>;
  }
  return None as Option<WasmMapLit>;
};
const lowerableArm: <A, B>(arm: { guard: Option<A>; pattern: Pattern } & B) => boolean = <A, B>(
  arm: { guard: Option<A>; pattern: Pattern } & B,
) =>
  _Option_isNone(arm.guard) &&
  (([pat, ,]: [Pattern, { name: string; nameSpan: SpanAt }[]]) => {
    const $match = pat;
    if ($match._tag === "PList" && $match.rest._tag === "None") {
      return true;
    }
    if (
      $match._tag === "PList" &&
      $match.rest._tag === "Some" &&
      $match.rest.value._tag === "PBind"
    ) {
      return true;
    }
    if (
      $match._tag === "PList" &&
      $match.rest._tag === "Some" &&
      $match.rest.value._tag === "PWild"
    ) {
      return true;
    }
    if ($match._tag === "PBind") {
      return true;
    }
    if ($match._tag === "PWild") {
      return true;
    }
    return false;
  })(splitAs(arm.pattern));
const isListPat: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PList") {
        return true;
      }
      return false;
    }
  }
};
const withNames: <A>(
  names: ({ name: string; nameSpan: SpanAt } & A)[],
  ref: Expr,
  body: Expr,
  sp: SpanAt,
) => Expr = _curry(
  4,
  <A>(names: ({ name: string; nameSpan: SpanAt } & A)[], ref: Expr, body: Expr, sp: SpanAt) =>
    reduce(
      _curry(2, (acc: Expr, n: { name: string; nameSpan: SpanAt } & A) =>
        Ast.ELetIn(n.name, n.nameSpan, None as Option<TypeExpr>, ref, acc, sp),
      ),
      body,
      names,
    ),
);
const lazySwitch: <A, B>(arms: ({ pattern: Pattern; guard: Option<A> } & B)[]) => boolean = <A, B>(
  arms: ({ pattern: Pattern; guard: Option<A> } & B)[],
) =>
  _Option_isSome(
    _Array_find((a: { pattern: Pattern; guard: Option<A> } & B) => isListPat(a.pattern), arms),
  ) && _Array_every((a: { guard: Option<A>; pattern: Pattern } & B) => lowerableArm(a), arms);
const lowerCollections$ = (e: Expr, tyAt: Map<number, Ty>): Expr => {
  const go: (a: Expr) => Expr = (x: Expr) => lowerCollections$(x, tyAt);
  const $match = e;
  if ($match._tag === "EList") {
    const { elements: elems, span: sp } = $match;
    return lowerListLit(mapElems(elems, go), sp);
  }
  if ($match._tag === "EMatch") {
    const { scrutinee: scrut, arms, span: sp } = $match;
    if (lazySwitch(arms)) {
      const v: string = `${tempMark}ls${show(sp.start)}`;
      const ref: Expr = Ast.ERef(v, exprSpan(scrut));
      const lowered: MatchArm[] = map((a: MatchArm) => ({ ...a, body: go(a.body) }), arms);
      return Ast.ELetIn(
        v,
        exprSpan(scrut),
        None as Option<TypeExpr>,
        go(scrut),
        lazyArm(lowered, 0, ref, sp),
        sp,
      );
    }
  }
  if (
    $match._tag === "ECall" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "concat" &&
    $match.args.length === 2 &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    const {
      fn: { span: fsp },
      args: [a, b],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    if (_Option_isSome(elemTyAt(tyAt, sp))) {
      return Ast.ECall(
        Ast.ERef("prelude:List.concat", fsp),
        [go(a), go(b)],
        None as Option<string>,
        sp,
      );
    }
  }
  if ($match._tag === "EMap") {
    const { entries, span: sp } = $match;
    const $match$ = mapAt(tyAt, sp);
    switch ($match$._tag) {
      case "Some": {
        const { value: mk } = $match$;
        return Ast.ECall(
          Ast.ERef(`prelude:${mk.ns}.fromEntries`, synSpan(sp, 1)),
          [
            Ast.EArr(
              map((ix: [number, MapEntry]) => {
                const [i, x] = ix;
                return Ast.SEExpr(Ast.ETuple([go(x.key), go(x.value)], synSpan(sp, 3 + i)));
              }, indexed(entries)),
              synSpan(sp, 2),
            ),
          ],
          None as Option<string>,
          sp,
        );
      }
      case "None": {
        return mapChildren(e, go);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if ($match._tag === "ESet") {
    const { elements: elems, span: sp } = $match;
    return Ast.ECall(
      Ast.ERef("prelude:Set.fromArray", setRefSpan(sp)),
      [Ast.EArr(mapElems(elems, go), sp)],
      None as Option<string>,
      sp,
    );
  }
  return mapChildren(e, go);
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
export const lowerCollections: _Curry<[e: Expr, tyAt: Map<number, Ty>], Expr> = _curry(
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
    if (Number.isInteger(i) && i >= 0 && i < elems.length) {
      {
        const $loopMatch = elems[i];
        if ($loopMatch._tag === "SEExpr") {
          const { expr: x } = $loopMatch;
          const $recur0: number = i - 1;
          const $recur1: Expr = Ast.ECall(
            Ast.ERef("prelude:List.lcons", synSpan(sp, 3 * i + 1)),
            [Ast.ELambda([] as LamParam[], x, synSpan(sp, 3 * i + 2)), acc],
            None as Option<string>,
            at(i),
          );
          i = $recur0;
          acc = $recur1;
          continue;
        }
        if ($loopMatch._tag === "SESpread") {
          const { expr: x } = $loopMatch;
          const $recur0: number = i - 1;
          const $recur1: Expr = Ast.ECall(
            Ast.ERef("prelude:List.lspread", synSpan(sp, 3 * i + 1)),
            [Ast.ELambda([] as LamParam[], x, synSpan(sp, 3 * i + 2)), acc],
            None as Option<string>,
            at(i),
          );
          i = $recur0;
          acc = $recur1;
          continue;
        }
        throw new Error("non-exhaustive match");
      }
    } else {
      return acc;
    }
  }
};
const lazyArm: <A>(
  arms: ({ pattern: Pattern; body: Expr } & A)[],
  i: number,
  ref0: Expr,
  sp: SpanAt,
) => Expr = _curry(
  4,
  <A>(arms: ({ pattern: Pattern; body: Expr } & A)[], i: number, ref0: Expr, sp: SpanAt) => {
    const $match = _Option_map(
      (a: { pattern: Pattern; body: Expr } & A) => _tuple(splitAs(a.pattern), a.body),
      _Array_get(i, arms),
    );
    if ($match._tag === "Some" && $match.value[0][0]._tag === "PList") {
      const {
        value: [[{ elems: ps, rest }, names], inner],
      } = $match as Extract<
        Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
        { _tag: "Some" }
      > & {
        value: [
          [
            Extract<
              Extract<
                Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
                { _tag: "Some" }
              >["value"][0][0],
              { _tag: "PList" }
            >,
            Extract<
              Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
              { _tag: "Some" }
            >["value"][0][1],
          ],
          Extract<
            Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
            { _tag: "Some" }
          >["value"][1],
        ];
      };
      const k: number = length(ps);
      const want: number = _Option_isSome(rest) ? k : k + 1;
      const b: number = 12 * i;
      const num: (a: number, b: number) => Expr = (x: number, j: number) =>
        Ast.ENum(x, show(x), synSpan(sp, b + j));
      const rsp: SpanAt = exprSpan(ref0);
      const v: string = `${tempMark}lb${show(sp.start)}_${show(i)}`;
      const ref: Expr = Ast.ERef(v, rsp);
      const pull: Expr = Ast.ECall(
        Ast.ERef("prelude:List.lpull", synSpan(sp, b + 1)),
        [num(want, 2), ref],
        None as Option<string>,
        synSpan(sp, b + 3),
      );
      const body: Expr = withNames(names, ref, inner, sp);
      const bound: Expr = ((_v) =>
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
          : body)(rest);
      const hit: MatchArm = {
        pattern: Ast.PArr(
          ps,
          _Option_map((_: Pattern) => Ast.PWild(sp), rest),
          synSpan(sp, b + 6),
        ),
        guard: None as Option<Expr>,
        body: bound,
      };
      return Ast.ELetIn(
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
      );
    }
    if ($match._tag === "Some" && $match.value[0][0]._tag === "PBind") {
      const {
        value: [[{ name, span: nameSpan }, names], body],
      } = $match as Extract<
        Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
        { _tag: "Some" }
      > & {
        value: [
          [
            Extract<
              Extract<
                Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
                { _tag: "Some" }
              >["value"][0][0],
              { _tag: "PBind" }
            >,
            Extract<
              Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
              { _tag: "Some" }
            >["value"][0][1],
          ],
          Extract<
            Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
            { _tag: "Some" }
          >["value"][1],
        ];
      };
      return withNames([{ name: name, nameSpan: nameSpan }, ...names], ref0, body, sp);
    }
    if ($match._tag === "Some") {
      const {
        value: [[, names], body],
      } = $match as Extract<
        Option<[[Pattern, { name: string; nameSpan: SpanAt }[]], Expr]>,
        { _tag: "Some" }
      >;
      return withNames(names, ref0, body, sp);
    }
    if ($match._tag === "None") {
      return ref0;
    }
    throw new Error("non-exhaustive match");
  },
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
    _Array_flatMap((ix: [number, SeqElem]) => {
      const [i, el] = ix;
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
    }, indexed(elems)),
  );
};
const lazyArmTys = (i: number, l: Ty, a: Ty, sp: SpanAt): TypeAt[] => {
  const num: Ty = Types.tPrim("number");
  const arr: Ty = Types.TyCon("Array", [a]);
  return map(
    (jt: [number, Ty]) => {
      const [j, ty] = jt;
      return typeAt(synSpan(sp, 12 * i + j + 1), ty);
    },
    indexed([fn2(num, l, arr), num, arr, fn2(num, l, l), num, arr, l, fn2(num, l, l), num, l]),
  );
};
const collectionTys$ = (e: Expr, tyAt: Map<number, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    _v._tag === "EList"
      ? (({ elements: elems, span: sp }) =>
          _Option_mapOr(
            [] as TypeAt[],
            (a: Ty) => listLitTys(elems, Types.TyCon(listTy, [a]), a, sp) as TypeAt[],
            elemTyAt(tyAt, sp),
          ))(_v)
      : _v._tag === "EMatch" && (({ scrutinee: scrut, arms, span: sp }) => lazySwitch(arms))(_v)
        ? (({ scrutinee: scrut, arms, span: sp }) =>
            _Option_mapOr(
              [] as TypeAt[],
              (a: Ty) =>
                _Array_flatMap(
                  (i: number) => lazyArmTys(i, Types.TyCon(listTy, [a]), a, sp) as TypeAt[],
                  _Array_range(0, length(arms)),
                ),
              elemTyAt(tyAt, exprSpan(scrut)),
            ))(_v)
        : _v._tag === "EMap"
          ? (({ entries, span: sp }) =>
              _Option_match(
                mapAt(tyAt, sp),
                () => [] as TypeAt[],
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
                    : ([] as TypeAt[]))(_Map_get(spanKey(sp), tyAt)))(_v)
            : ([] as TypeAt[]))(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => collectionTys$(c, tyAt) as TypeAt[], children(e)),
  );
};
/**
 * The types of the nodes that `lowerCollections` makes for `e`, from the type
 * of each literal and of each lazy switch's scrutinee.
 */
export const collectionTys: _Curry<[e: Expr, tyAt: Map<number, Ty>], TypeAt[]> = _curry(
  2,
  collectionTys$,
);
