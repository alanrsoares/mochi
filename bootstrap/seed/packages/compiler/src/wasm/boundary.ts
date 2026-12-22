import type { Expr } from "../ast/ast";
import type { Row, Ty } from "../infer/types";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmArrow, WasmCtor, WasmSig } from "./layout";
import type { WasmFn } from "./context";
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
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _List_concat,
  _Map_get,
  _Map_has,
  _Option_isSome,
  _Option_mapOr,
  _Option_unwrapOr,
  _Str_contains,
  _Str_join,
  _curry,
  _keyOf,
  _list,
  concat,
  eq,
  length,
  map,
} from "@mochi/compiler/runtime";

import { match } from "@onrails/pattern";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import * as Code from "./code";
import * as Layout from "./layout";
import * as Context from "./context";
import { exprSpan } from "../infer/infer";
import { children, spanKey } from "./lift";
import {
  RF64,
  RI32,
  RRef,
  RStr,
  RUnit,
  arrGet,
  arrLen,
  arrNewDefault,
  arrSet,
  entry,
  flat,
  get,
  indexed,
  isRef,
  refCast,
  set,
  sleb,
  structGet,
  structNew,
  uleb,
  valType,
} from "./code";
import { isTupleRec, repOf } from "./keys";
import { pipeCall } from "./context";
import {
  EqArray,
  EqList,
  EqMap,
  EqOpaque,
  EqRecord,
  EqSet,
  EqVariant,
  eqReach,
  eqShape,
} from "./compare";
/**
 * A function that a module imports when an export converts its values
 * (ADR 0180): JS objects and arrays, and numbers and bools as JS values.
 */
export const bndImports = [
  { name: "objNew", module: "mochi:host", ty: [96, 0, 1, 111] },
  { name: "objSet", module: "mochi:host", ty: [96, 3, 111, 111, 111, 0] },
  { name: "objGet", module: "mochi:host", ty: [96, 2, 111, 111, 1, 111] },
  { name: "arrNew", module: "mochi:host", ty: [96, 0, 1, 111] },
  { name: "arrPush", module: "mochi:host", ty: [96, 2, 111, 111, 0] },
  { name: "arrLen", module: "mochi:host", ty: [96, 1, 111, 1, 127] },
  { name: "arrAt", module: "mochi:host", ty: [96, 2, 111, 127, 1, 111] },
  { name: "boxNum", module: "mochi:host", ty: [96, 1, 124, 1, 111] },
  { name: "unboxNum", module: "mochi:host", ty: [96, 1, 111, 1, 124] },
  { name: "boxBool", module: "mochi:host", ty: [96, 1, 127, 1, 111] },
  { name: "unboxBool", module: "mochi:host", ty: [96, 1, 111, 1, 127] },
];
export const taskImport = { name: "task", module: "mochi:host", ty: [96, 2, 112, 111, 1, 111] };
export const callbackImport = {
  name: "callback",
  module: "mochi:host",
  ty: [96, 2, 111, 112, 1, 111],
};
const callbackBody$ = (a: WasmArrow, b: WasmBnd): number[] =>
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
export const callbackBody: _Curry<[a: WasmArrow, b: WasmBnd], number[]> = _curry(2, callbackBody$);
export const taskResults: (ty: Ty) => Ty[] = (ty: Ty) =>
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
export const orderImport = {
  name: "keyOrder",
  module: "mochi:host",
  ty: [96, 2, 111, 111, 1, 124],
};
const ordKey: (r: WasmRec) => string = (r: WasmRec) => _Str_join("\n", r.labels);
export const unitImport = { name: "unit", module: "mochi:host", ty: [96, 0, 1, 111] };
/**
 * The runtime's `eq` and `compare` on two JS values, and a JS value as a
 * string, as a template makes it: what a mixed union needs (ADR 0218).
 */
export const unionImports = [
  { name: "eqAny", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "compareAny", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "jsString", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
];
const anyTys$ = (e: Expr, tys: Map<string, Ty>, xs: Map<string, boolean[]>): Ty[] =>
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
              _Array_flatMap((a: Expr) => anyTys$(a, tys, xs), args),
            ))(_Option_unwrapOr([] as boolean[], _Map_get(f, xs))))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "EPipe"
        ? (({ left, right, fast, span: sp }) => anyTys$(pipeCall(left, right, fast, sp), tys, xs))(
            _v,
          )
        : _Array_flatMap((c: Expr) => anyTys$(c, tys, xs), children(e)))(e);
export const anyTys: _Curry<[e: Expr, tys: Map<string, Ty>, xs: Map<string, boolean[]>], Ty[]> =
  _curry(3, anyTys$);
export const anyReachOf: <A>(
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
export const bndKeys: (shape: WasmEqShape) => string[] = (shape: WasmEqShape) => {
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
const toJsBody$ = (shape: WasmEqShape, b: WasmBnd): number[] => {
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
export const toJsBody: _Curry<[shape: WasmEqShape, b: WasmBnd], number[]> = _curry(2, toJsBody$);
const fromJsBody$ = (shape: WasmEqShape, b: WasmBnd): number[] => {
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
export const fromJsBody: _Curry<[shape: WasmEqShape, b: WasmBnd], number[]> = _curry(
  2,
  fromJsBody$,
);
export const valueReach: <A>(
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
export const converts: (shape: WasmEqShape) => boolean = (shape: WasmEqShape) => {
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
const wrapBody$ = (f: WasmFn, b: WasmBnd): number[] => {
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
export const wrapBody: _Curry<[f: WasmFn, b: WasmBnd], number[]> = _curry(2, wrapBody$);
