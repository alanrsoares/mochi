import type { Expr, Stmt } from "../ast/ast";
import type { Row, Ty } from "../infer/types";
import type { WasmArr, WasmFnTy, WasmRec, WasmRep } from "./code";
import type { WasmArrow, WasmCtor, WasmSig } from "./layout";
import type { WasmFn, WasmXPos } from "./context";
import type { WasmEqShape } from "./compare";

/**
 * What a converter calls: the imports by name, the literals' globals, and
 * the converter functions of each struct type, to JS and from JS.
 */
export type WasmBnd = {
  imports: Map<string, number>;
  strs: Map<string, number>;
  toJs: Map<number, number>;
  fromJs: Map<number, number>;
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Option_flatMap,
  _Option_isSome,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_contains,
  _Str_join,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _setAdd,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
} from "@mochi/compiler/runtime";

import { match } from "@onrails/pattern";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { children } from "../ast/walk";
import * as Types from "../infer/types";
import * as Code from "./code";
import * as Layout from "./layout";
import * as Context from "./context";
import {
  RF64,
  RI32,
  RUnit,
  RStr,
  RRef,
  sleb,
  valType,
  isRef,
  uleb,
  flat,
  vec,
  indexed,
  structNew,
  structGet,
  refCast,
  arrNewDefault,
  arrGet,
  arrSet,
  arrLen,
  get,
  set,
  entry,
  OwnTy,
  slotsOf,
} from "./code";
import { mixedMembers, isTupleRec, repOf } from "./keys";
import { sigIn, structFn } from "./layout";
import { XRep, XAny, pipeCall } from "./context";
import {
  EqRecord,
  EqArray,
  EqVariant,
  EqSet,
  EqMap,
  EqList,
  EqOpaque,
  eqShape,
  eqParts,
  eqReach,
} from "./compare";
const callbackBody = (a: WasmArrow, b: WasmBnd): number[] =>
  entry(
    [RRef(a.clo)],
    concat(
      concat(
        concat(concat(concat(concat(get(0), [251, 26]), refCast(a.clo)), set(2)), get(2)),
        fromJsVal$(b, a.param, get(1)),
      ),
      toJsVal$(
        b,
        a.result,
        concat(concat(concat(get(2), structGet(a.clo, 0)), [20]), uleb(a.code)),
      ),
    ),
  );
const taskResults: (ty: Ty) => Ty[] = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyFn" &&
    _v.from._tag === "TyCon" &&
    _v.from.name === "string" &&
    _v.from.args.length === 0 &&
    _v.to._tag === "TyCon" &&
    _v.to.name === "Result"
      ? (({ to: { args: rs } }) =>
          concat([Types.TyCon("Result", rs)], _Array_flatMap(taskResults, rs)))(
          _v as Extract<Ty, { _tag: "TyFn" }> & {
            from: Extract<Extract<Ty, { _tag: "TyFn" }>["from"], { _tag: "TyCon" }>;
            to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyCon" }>;
          },
        )
      : _v._tag === "TyFn"
        ? (({ from: a, to: b }) => concat(taskResults(a), taskResults(b)))(_v)
        : _v._tag === "TyCon"
          ? (({ args }) => _Array_flatMap(taskResults, args))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => taskRowResults(row))(_v)
            : ([] as Ty[]))(ty);
const taskRowResults: (row: Row) => Ty[] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return concat(taskResults(t), taskRowResults(rest));
    }
    default: {
      return [] as Ty[];
    }
  }
};
const ordKey: (r: WasmRec) => string = (r: WasmRec) => _Str_join("\n", r.labels);
const anyTys = (e: Expr, tys: Map<string, Ty>, xs: Map<string, boolean[]>): Ty[] =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    (({ fn: { name: f }, args }) => _Map_has(f, xs) || f === jsArrName)(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      },
    )
      ? (({ fn: { name: f }, args }) =>
          ((flags: boolean[]) =>
            concat(
              _Array_flatMap(
                (ja: [number, Expr]) =>
                  (([j, a]: [number, Expr]) =>
                    f === jsArrName || eq(_Array_get(j, flags), Some(true) as Option<boolean>)
                      ? ((_v) =>
                          _v._tag === "EUnit"
                            ? [Types.tPrim("unit")]
                            : _Option_mapOr(
                                [] as Ty[],
                                (t: Ty) => [t],
                                _Map_get(spanKey(exprSpan(a)), tys),
                              ))(a)
                      : ([] as Ty[]))(ja),
                indexed(args),
              ),
              _Array_flatMap((a: Expr) => anyTys(a, tys, xs), args),
            ))(_Option_unwrapOr([] as boolean[], _Map_get(f, xs))))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "EPipe"
        ? (({ left, right, fast, span: sp }) => anyTys(pipeCall(left, right, fast, sp), tys, xs))(
            _v,
          )
        : _Array_flatMap((c: Expr) => anyTys(c, tys, xs), children(e)))(e);
const anyReachOf: <A>(
  all: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  t: Ty,
) => number[] = _curry(
  2,
  <A>(
    all: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    t: Ty,
  ) => {
    const $match = t;
    switch ($match._tag) {
      case "TyFn": {
        const { from: a, to: b } = $match;
        return concat(valueReach(all, a), valueReach(all, b));
      }
      default: {
        return valueReach(all, t);
      }
    }
  },
);
export const jsArrName: string = "$jsx";
const bndKeys: (shape: WasmEqShape) => string[] = (shape: WasmEqShape) => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return concat(r.labels, r.ord ? [ordKey(r)] : ([] as string[]));
    }
    case "EqVariant": {
      const { ctors: cs } = $match;
      return _Array_flatMap((c: WasmCtor) => concat([c.tagKey, c.tagLit], c.keys), cs);
    }
    default: {
      return [] as string[];
    }
  }
};

const hostCall$ = (b: WasmBnd, name: string): number[] =>
  concat([16], uleb(_Option_unwrapOr(0, _Map_get(name, b.imports))));
export const hostCall: _Curry<[b: WasmBnd, name: string], number[]> = _curry(2, hostCall$);
const keyConst$ = (b: WasmBnd, k: string): number[] =>
  concat([35], uleb(_Option_unwrapOr(0, _Map_get(k, b.strs))));
export const keyConst: _Curry<[b: WasmBnd, k: string], number[]> = _curry(2, keyConst$);
const fnCall$ = (m: Map<number, number>, i: number): number[] =>
  concat([16], uleb(_Option_unwrapOr(0, _Map_get(i, m))));
export const fnCall: _Curry<[m: Map<number, number>, i: number], number[]> = _curry(2, fnCall$);
const toJsVal$ = (b: WasmBnd, rep: WasmRep, code: number[]): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(code, hostCall$(b, "boxNum"));
    }
    case "RI32": {
      return concat(code, hostCall$(b, "boxBool"));
    }
    case "RUnit": {
      return concat(concat(code, [26]), hostCall$(b, "unit"));
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(code, fnCall$(b.toJs, i));
    }
    default: {
      return code;
    }
  }
};
export const toJsVal: _Curry<[b: WasmBnd, rep: WasmRep, code: number[]], number[]> = _curry(
  3,
  toJsVal$,
);
const fromJsVal$ = (b: WasmBnd, rep: WasmRep, code: number[]): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(code, hostCall$(b, "unboxNum"));
    }
    case "RI32": {
      return concat(code, hostCall$(b, "unboxBool"));
    }
    case "RUnit": {
      return concat(code, [26, 65, 0]);
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(code, fnCall$(b.fromJs, i));
    }
    default: {
      return code;
    }
  }
};
export const fromJsVal: _Curry<[b: WasmBnd, rep: WasmRep, code: number[]], number[]> = _curry(
  3,
  fromJsVal$,
);
const setFields = (
  b: WasmBnd,
  keys: string[],
  fields: WasmRep[],
  load: (a: number) => number[],
): number[] =>
  flat(
    map(
      (jf: [number, WasmRep]) =>
        (([j, f]: [number, WasmRep]) =>
          concat(
            concat(
              concat(get(1), keyConst$(b, _Option_unwrapOr("", _Array_get(j, keys)))),
              toJsVal$(b, f, load(j)),
            ),
            hostCall$(b, "objSet"),
          ))(jf),
      indexed(fields),
    ),
  );
export const eachIndex: (step: number[]) => number[] = (step: number[]) =>
  concat(
    concat(
      concat(concat(concat(concat([2, 64, 3, 64], get(3)), get(2)), [79, 13, 1]), step),
      get(3),
    ),
    [65, 1, 106, 33, 3, 12, 0, 11, 11],
  );
const toJsBody = (shape: WasmEqShape, b: WasmBnd): number[] => {
  const fresh: number[] = concat(hostCall$(b, "objNew"), [33, 1]);
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        [RStr as WasmRep],
        concat(
          concat(
            isTupleRec(r) ? concat(hostCall$(b, "arrNew"), [33, 1]) : fresh,
            setFields(b, r.labels, r.fields, (j: number) => concat(get(0), structGet(r.idx, j))),
          ),
          get(1),
        ),
      );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      return entry(
        [RStr as WasmRep],
        concat(
          flat(
            map(
              (c: WasmCtor) =>
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(concat(get(0), structGet(base, 0)), [65]),
                                  sleb(c.tag),
                                ),
                                [70, 4, 64],
                              ),
                              fresh,
                            ),
                            get(1),
                          ),
                          keyConst$(b, c.tagKey),
                        ),
                        keyConst$(b, c.tagLit),
                      ),
                      hostCall$(b, "objSet"),
                    ),
                    setFields(b, c.keys, c.fields, (j: number) =>
                      concat(concat(get(0), refCast(c.idx)), structGet(c.idx, j + 1)),
                    ),
                  ),
                  [11],
                ),
              cs,
            ),
          ),
          get(1),
        ),
      );
    }
    case "EqArray": {
      const { a } = $match;
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(
            concat(
              concat(concat(concat(hostCall$(b, "arrNew"), [33, 1]), get(0)), arrLen),
              [33, 2],
            ),
            eachIndex(
              concat(
                concat(get(1), toJsVal$(b, a.elem, concat(concat(get(0), get(3)), arrGet(a)))),
                hostCall$(b, "arrPush"),
              ),
            ),
          ),
          get(1),
        ),
      );
    }
    case "EqSet": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqMap": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqList": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fromJsBody = (shape: WasmEqShape, b: WasmBnd): number[] => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        [] as WasmRep[],
        concat(
          concat(
            flat(
              map(
                (jf: [number, WasmRep]) =>
                  (([j, f]: [number, WasmRep]) =>
                    fromJsVal$(
                      b,
                      f,
                      concat(
                        concat(get(0), keyConst$(b, _Option_unwrapOr("", _Array_get(j, r.labels)))),
                        hostCall$(b, "objGet"),
                      ),
                    ))(jf),
                indexed(r.fields),
              ),
            ),
            r.ord
              ? concat(concat(get(0), keyConst$(b, ordKey(r))), hostCall$(b, "keyOrder"))
              : ([] as number[]),
          ),
          structNew(r.idx),
        ),
      );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      const ctorFrom: (a: WasmCtor[]) => number[] = (cs) =>
        match(cs)
          .with(
            (_v) => _v.length === 0,
            () => [0],
          )
          .with(
            (_v) => _v.length >= 1,
            ([c, ...rest]) =>
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(get(0), keyConst$(b, c.tagKey)),
                                      hostCall$(b, "objGet"),
                                    ),
                                    keyConst$(b, c.tagLit),
                                  ),
                                  hostCall$(b, "equals"),
                                ),
                                [4],
                              ),
                              valType(RRef(base)),
                            ),
                            [65],
                          ),
                          sleb(c.tag),
                        ),
                        flat(
                          map(
                            (jf: [number, WasmRep]) =>
                              (([j, f]: [number, WasmRep]) =>
                                fromJsVal$(
                                  b,
                                  f,
                                  concat(
                                    concat(
                                      get(0),
                                      keyConst$(b, _Option_unwrapOr("", _Array_get(j, c.keys))),
                                    ),
                                    hostCall$(b, "objGet"),
                                  ),
                                ))(jf),
                            indexed(c.fields),
                          ),
                        ),
                      ),
                      structNew(c.idx),
                    ),
                    [5],
                  ),
                  ctorFrom(rest),
                ),
                [11],
              ),
          )
          .otherwise(() => {
            throw new Error("non-exhaustive match");
          });
      return entry([] as WasmRep[], ctorFrom(cs));
    }
    case "EqArray": {
      const { a } = $match;
      return entry(
        [RRef(a.idx), RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(
            concat(
              concat(
                concat(concat(concat(get(0), hostCall$(b, "arrLen")), [33, 2]), get(2)),
                arrNewDefault(a.idx),
              ),
              [33, 1],
            ),
            eachIndex(
              concat(
                concat(
                  concat(get(1), get(3)),
                  fromJsVal$(b, a.elem, concat(concat(get(0), get(3)), hostCall$(b, "arrAt"))),
                ),
                arrSet(a.idx),
              ),
            ),
          ),
          get(1),
        ),
      );
    }
    case "EqSet": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqMap": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqList": {
      return entry([] as WasmRep[], [0]);
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const valueReach: <A>(
  tys: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  t: Ty,
) => number[] = _curry(
  2,
  <A>(
    tys: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    t: Ty,
  ) =>
    ((_v) =>
      _v._tag === "Some" && _v.value._tag === "RRef"
        ? (({ value: { base: i } }) =>
            _Option_unwrapOr(
              [] as number[],
              bndReach(tys, { params: [] as WasmRep[], result: RRef(i) }),
            ))(
            _v as Extract<Option<WasmRep>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
            },
          )
        : ([] as number[]))(repOf(t, tys.bases)),
);
export const bndReach: <A>(
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  sig: WasmSig,
) => Option<number[]> = _curry(
  2,
  <A>(
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    sig: WasmSig,
  ) => {
    const reach: number[] = _Array_flatMap(
      (r: WasmRep) => {
        const $match = r;
        switch ($match._tag) {
          case "RRef": {
            const { base: i } = $match;
            return eqReach(tys, i);
          }
          default: {
            return [] as number[];
          }
        }
      },
      concat([sig.result], sig.params),
    );
    const opaque: Option<number> = _Array_find(
      (i: number) =>
        !converts(eqShape(tys, i)) ||
        _Option_mapOr(false, _Str_contains("?:"), _Map_get(i, tys.names)),
      reach,
    );
    return length(reach) === 0 || _Option_isSome(opaque)
      ? (None as Option<number[]>)
      : (Some(reach) as Option<number[]>);
  },
);
const converts: (shape: WasmEqShape) => boolean = (shape: WasmEqShape) => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      return true;
    }
    case "EqArray": {
      return true;
    }
    case "EqVariant": {
      return true;
    }
    case "EqSet": {
      return false;
    }
    case "EqMap": {
      return false;
    }
    case "EqList": {
      return false;
    }
    case "EqOpaque": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const outerRep: (r: WasmRep) => WasmRep = (r: WasmRep) => (isRef(r) ? (RStr as WasmRep) : r);
const wrapBody = (f: WasmFn, b: WasmBnd): number[] => {
  const conv: (a: Map<number, number>, b: WasmRep, c: number[]) => number[] = _curry(
    3,
    (m: Map<number, number>, r: WasmRep, code: number[]) => {
      const $match = r;
      switch ($match._tag) {
        case "RRef": {
          const { base: i } = $match;
          return concat(code, fnCall$(m, i));
        }
        default: {
          return code;
        }
      }
    },
  );
  return entry(
    [] as WasmRep[],
    concat(
      concat(
        flat(
          map(
            (jr: [number, WasmRep]) =>
              (([j, r]: [number, WasmRep]) => conv(b.fromJs, r, get(j)))(jr),
            indexed(f.sig.params),
          ),
        ),
        conv(b.toJs, f.sig.result, concat([16], uleb(f.index))),
      ),
      f.sig.result._tag === "RUnit" ? [26] : ([] as number[]),
    ),
  );
};
/**
 * What crosses between wasm and JS. `ids` are the struct types that need a
 * converter to JS and one from JS, `wrapped` the exports called through a
 * wrapper (ADR 0180), `callbacks` the closure types JS can call (ADR 0228),
 * and `toJs` and `fromJs` the types that `gen` converts itself: a `Task`
 * result (ADR 0215), a mixed union's member (ADR 0217) and a value at an
 * extern's type variable. The rest say which imports the values need.
 */
export const crossings: <A, B, C, D, E, F>(
  low: {
    env: Map<string, { ty: Ty } & B>;
    items: ({ stmt: Stmt; tys: Map<string, Ty> } & C)[];
    types: Ty[];
  } & D,
  externs: ({
    sig: WasmSig;
    params: WasmXPos[];
    result: WasmXPos;
    val: Option<A>;
    name: string;
  } & E)[],
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & F,
) => {
  ids: number[];
  wrapped: Set<string>;
  callbacks: number[];
  toJs: number[];
  fromJs: number[];
  values: boolean;
  unions: boolean;
  units: boolean;
  order: boolean;
} = _curry(
  3,
  <A, B, C, D, E, F>(
    low: {
      env: Map<string, { ty: Ty } & B>;
      items: ({ stmt: Stmt; tys: Map<string, Ty> } & C)[];
      types: Ty[];
    } & D,
    externs: ({
      sig: WasmSig;
      params: WasmXPos[];
      result: WasmXPos;
      val: Option<A>;
      name: string;
    } & E)[],
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & F,
  ) => {
    const exportReach: [string, number[]][] = _Array_flatMap(
      (it: { stmt: Stmt; tys: Map<string, Ty> } & C) =>
        ((_v) =>
          _v._tag === "SLet" && _v.value._tag === "ELambda"
            ? (({ name, value: { params }, exported }) =>
                _Option_mapOr(
                  [] as [string, number[]][],
                  (reach: number[]) => [_tuple(name, reach)],
                  _Option_flatMap(
                    (sig: WasmSig) =>
                      length(filter(isRef, concat([sig.result], sig.params))) === 0
                        ? sig.result._tag === "RUnit"
                          ? (Some([] as number[]) as Option<number[]>)
                          : (None as Option<number[]>)
                        : bndReach(tys, sig),
                    _Option_flatMap(
                      (s: { ty: Ty } & B) => sigIn(s.ty, length(params), tys),
                      exported ? _Map_get(name, low.env) : None,
                    ),
                  ),
                ))(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                },
              )
            : ([] as [string, number[]][]))(it.stmt),
      low.items,
    );
    const externReach: number[] = _Array_flatMap(
      (
        x: { sig: WasmSig; params: WasmXPos[]; result: WasmXPos; val: Option<A>; name: string } & E,
      ) => _Option_unwrapOr([] as number[], bndReach(tys, x.sig)),
      externs,
    );
    const externBool: boolean = _Option_isSome(
      _Array_find(
        (
          x: {
            sig: WasmSig;
            params: WasmXPos[];
            result: WasmXPos;
            val: Option<A>;
            name: string;
          } & E,
        ) =>
          _Array_contains(RI32 as WasmRep, x.sig.params) ||
          _Array_contains(XAny as WasmXPos, x.params) ||
          x.result._tag === "XAny" ||
          (_Option_isSome(x.val) && eq(x.result, XRep(RI32 as WasmRep))),
        externs,
      ),
    );
    const tasks: number[] = _Array_dedupe(
      _Array_flatMap((t: Ty) => valueReach(tys, t), _Array_flatMap(taskResults, low.types)),
    );
    const members: Ty[] = _Array_flatMap(mixedMembers, low.types);
    const unions: boolean = length(members) > 0;
    const memberIds: number[] = _Array_dedupe(
      _Array_flatMap((t: Ty) => valueReach(tys, t), members),
    );
    const anyFlags: Map<string, boolean[]> = _Map_fromEntries(
      _Array_flatMap(
        (
          x: {
            params: WasmXPos[];
            name: string;
            sig: WasmSig;
            result: WasmXPos;
            val: Option<A>;
          } & E,
        ) =>
          _Array_contains(XAny as WasmXPos, x.params)
            ? [
                _tuple(
                  x.name,
                  map((p: WasmXPos) => p._tag === "XAny", x.params),
                ),
              ]
            : ([] as [string, boolean[]][]),
        externs,
      ),
    );
    const anyAt: Ty[] = _Array_flatMap((it: { stmt: Stmt; tys: Map<string, Ty> } & C) => {
      const $match = it.stmt;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return anyTys(value, it.tys, anyFlags);
        }
        default: {
          return [] as Ty[];
        }
      }
    }, low.items);
    const anyIds: number[] = _Array_dedupe(_Array_flatMap((t: Ty) => anyReachOf(tys, t), anyAt));
    const callbacks: number[] = _Array_dedupe(
      _Array_flatMap(
        (t: Ty) =>
          ((_v) =>
            _v[0]._tag === "TyFn" &&
            _v[1]._tag === "Some" &&
            _v[1].value._tag === "RRef" &&
            (([
              { from: a, to: b },
              {
                value: { base: i },
              },
            ]) => _Map_has(i, tys.arrows))(
              _v as [
                Extract<[Ty, Option<WasmRep>][0], { _tag: "TyFn" }>,
                Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }> & {
                  value: Extract<
                    Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }>["value"],
                    { _tag: "RRef" }
                  >;
                },
              ],
            )
              ? (([
                  { from: a, to: b },
                  {
                    value: { base: i },
                  },
                ]) =>
                  ((ok: (a: Ty) => boolean) => (ok(a) && ok(b) ? [i] : ([] as number[])))((u: Ty) =>
                    ((_v) =>
                      _v._tag === "Some" && _v.value._tag === "RRef"
                        ? length(valueReach(tys, u)) > 0
                        : _v._tag === "Some"
                          ? true
                          : _v._tag === "None"
                            ? false
                            : (() => {
                                throw new Error("non-exhaustive match");
                              })())(repOf(u, tys.bases)),
                  ))(
                  _v as [
                    Extract<[Ty, Option<WasmRep>][0], { _tag: "TyFn" }>,
                    Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }> & {
                      value: Extract<
                        Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }>["value"],
                        { _tag: "RRef" }
                      >;
                    },
                  ],
                )
              : ([] as number[]))(_tuple(t, repOf(t, tys.bases))),
        anyAt,
      ),
    );
    const ids: number[] = _Array_dedupe(
      concat(
        concat(
          concat(
            concat(
              _Array_flatMap(
                (nr: [string, number[]]) => (([, r]: [string, number[]]) => r)(nr),
                exportReach,
              ),
              externReach,
            ),
            anyIds,
          ),
          tasks,
        ),
        memberIds,
      ),
    );
    const some: (a: (a: WasmEqShape) => boolean) => boolean = (f: (a: WasmEqShape) => boolean) =>
      _Option_isSome(_Array_find((i: number) => f(eqShape(tys, i)), ids));
    return {
      ids: ids,
      wrapped: _Set_fromArray(
        map((nr: [string, number[]]) => (([n, ,]: [string, number[]]) => n)(nr), exportReach),
      ),
      callbacks: callbacks,
      toJs: concat(concat(tasks, memberIds), anyIds),
      fromJs: tasks,
      values: length(ids) > 0 || externBool || unions,
      unions: unions,
      units:
        some((s: WasmEqShape) => _Array_contains(RUnit as WasmRep, eqParts(s))) ||
        _Option_isSome(
          _Array_find(
            (t: Ty) => {
              const $match = t;
              switch ($match._tag) {
                case "TyFn": {
                  const { to: u } = $match;
                  return eq(repOf(u, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>);
                }
                default: {
                  const u = $match;
                  return eq(repOf(u, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>);
                }
              }
            },
            concat(anyAt, members),
          ),
        ),
      order: some((s: WasmEqShape) => {
        const $match = s;
        switch ($match._tag) {
          case "EqRecord": {
            const { r } = $match;
            return r.ord;
          }
          default: {
            return false;
          }
        }
      }),
    };
  },
);
/**
 * The keys and tags that the converters of `ids` read and write.
 */
export const crossText: <A>(
  ids: number[],
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
) => string[] = _curry(
  2,
  <A>(
    ids: number[],
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
  ) => _Array_flatMap((i: number) => bndKeys(eqShape(tys, i)), ids),
);
/**
 * The function indices of what `crossFns` makes, from `first` on: `wraps` is
 * each wrapped export with its wrapper.
 */
export const crossSlots: <A, B>(
  cross: { ids: A[]; wrapped: Set<string>; callbacks: number[] } & B,
  fns: WasmFn[],
  first: number,
) => {
  toJs: Map<A, number>;
  fromJs: Map<A, number>;
  wraps: [string, number][];
  callbacks: Map<number, number>;
  next: number;
} = _curry(
  3,
  <A, B>(
    cross: { ids: A[]; wrapped: Set<string>; callbacks: number[] } & B,
    fns: WasmFn[],
    first: number,
  ) => {
    const wrapFirst: number = first + 2 * length(cross.ids);
    const wraps: [string, number][] = map(
      (jf: [number, WasmFn]) => (([j, f]: [number, WasmFn]) => _tuple(f.name, wrapFirst + j))(jf),
      indexed(filter((f: WasmFn) => f.exported && _Set_has(f.name, cross.wrapped), fns)),
    );
    const pairs = indexed(cross.ids);
    return {
      toJs: _Map_fromEntries(
        map((ji: [number, A]) => (([j, i]: [number, A]) => _tuple(i, first + 2 * j))(ji), pairs),
      ),
      fromJs: _Map_fromEntries(
        map(
          (ji: [number, A]) => (([j, i]: [number, A]) => _tuple(i, first + 2 * j + 1))(ji),
          pairs,
        ),
      ),
      wraps: wraps,
      callbacks: slotsOf(wrapFirst + length(wraps), cross.callbacks),
      next: wrapFirst + length(wraps) + length(cross.callbacks),
    };
  },
);
/**
 * Two converters per struct type, then the export wrappers, then the callback
 * wrappers. `crossSlots` counts on this order.
 */
export const crossFns: <A, B>(
  cross: { ids: number[]; wrapped: Set<string>; callbacks: number[] } & A,
  fns: WasmFn[],
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    arrows: Map<number, WasmArrow>;
  } & B,
  bnd: WasmBnd,
) => { name: string; sig: WasmFnTy; body: number[] }[] = _curry(
  4,
  <A, B>(
    cross: { ids: number[]; wrapped: Set<string>; callbacks: number[] } & A,
    fns: WasmFn[],
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      arrows: Map<number, WasmArrow>;
    } & B,
    bnd: WasmBnd,
  ) =>
    concat(
      concat(
        _Array_flatMap((i: number) => {
          const shape: WasmEqShape = eqShape(tys, i);
          return [
            structFn(
              "__toJs",
              tys,
              i,
              concat(concat([96, 1], valType(RRef(i))), [1, 111]),
              toJsBody(shape, bnd),
            ),
            structFn(
              "__fromJs",
              tys,
              i,
              concat([96, 1, 111, 1], valType(RRef(i))),
              fromJsBody(shape, bnd),
            ),
          ];
        }, cross.ids),
        map(
          (f: WasmFn) => ({
            name: `${f.name}@export`,
            sig: OwnTy(
              concat(
                concat([96], vec(map((r: WasmRep) => valType(outerRep(r)), f.sig.params))),
                f.sig.result._tag === "RUnit" ? [0] : concat([1], valType(outerRep(f.sig.result))),
              ),
            ),
            body: wrapBody(f, bnd),
          }),
          filter((f: WasmFn) => f.exported && _Set_has(f.name, cross.wrapped), fns),
        ),
      ),
      _Array_flatMap((i: number) => {
        const $match = _Map_get(i, tys.arrows);
        switch ($match._tag) {
          case "Some": {
            const { value: a } = $match;
            return [
              structFn("__callback", tys, i, [96, 2, 111, 111, 1, 111], callbackBody(a, bnd)),
            ];
          }
          case "None": {
            return [] as { name: string; sig: WasmFnTy; body: number[] }[];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, cross.callbacks),
    ),
);
