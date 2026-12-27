import type { Expr, Stmt } from "../ast/ast";
import type { Row, Ty } from "../infer/types";
import type { WasmArr, WasmFnTy, WasmRec, WasmRep } from "./code";
import type { WasmArrow, WasmCtor, WasmSig } from "./layout";
import type { WasmFn, WasmXPos } from "./context";
import type { WasmEqShape } from "./compare";

/**
 * A closure type that crosses: the function that JS calls with the closure, the struct
 * type of a closure that holds a JS function, and the code of such a closure.
 */
export type WasmJsClo = { arrow: WasmArrow; wrapper: number; stub: number; env: number };
/**
 * What a converter calls: the imports by name, the literals' globals, and
 * the converter functions of each struct type, to JS and from JS.
 */
export type WasmBnd = {
  imports: Map<string, number>;
  strs: Map<string, number>;
  toJs: Map<number, number>;
  fromJs: Map<number, number>;
  clos: Map<number, WasmJsClo>;
};
/**
 * An exported top-level value (ADR 0297). `calls` are the closures that one JS call
 * goes through when the value is a function, else none.
 */
export type WasmGiven = { name: string; rep: WasmRep; calls: WasmArrow[] };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_dedupe,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_values,
  _Option_exists,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _Str_startsWith,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import { match } from "@onrails/pattern";

import * as Ast from "../ast/ast";
import { tempMark } from "../ast/names";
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
  RNever,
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
  refTest,
  arrNewDefault,
  arrGet,
  arrSet,
  arrLen,
  get,
  tee,
  set,
  entry,
  OwnTy,
  TyIndex,
  slotsOf,
} from "./code";
import { mixedMembers, isTupleRec, repOf } from "./keys";
import { sigIn, structFn } from "./layout";
import { XRep, XAny, pipeCall, rootCall } from "./context";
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
  reachBy,
  maybeDict,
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
const cloToJs = (c: WasmJsClo, b: WasmBnd): number[] =>
  entry(
    [] as WasmRep[],
    concat(concat(concat(get(0), [251, 27, 210]), uleb(c.wrapper)), hostCall$(b, "callback")),
  );
const cloFromJs = (c: WasmJsClo, b: WasmBnd): number[] => {
  const clo: number = c.arrow.clo;
  return entry(
    [RStr as WasmRep, RRef(clo)],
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
                            concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(
                                          concat(concat(get(0), hostCall$(b, "closureOf")), set(1)),
                                          get(1),
                                        ),
                                        [251, 26],
                                      ),
                                      refTest(clo),
                                    ),
                                    [4],
                                  ),
                                  valType(RRef(clo)),
                                ),
                                get(1),
                              ),
                              [251, 26],
                            ),
                            refCast(clo),
                          ),
                          [5, 210],
                        ),
                        uleb(c.stub),
                      ),
                      get(0),
                    ),
                    structNew(c.env),
                  ),
                  set(2),
                ),
                get(2),
              ),
              [251, 27],
            ),
            get(0),
          ),
          hostCall$(b, "linkClosure"),
        ),
        get(2),
      ),
      [11],
    ),
  );
};
/**
 * The struct type of a closure that holds a JS function: 0x4F sub final of the
 * closure struct, with the code and the function.
 */
export const jsCloType: (a: WasmArrow) => number[] = (a: WasmArrow) =>
  concat(
    concat(concat([79, 1], uleb(a.clo)), [95]),
    vec([concat(valType(RRef(a.code)), [0]), concat(valType(RStr as WasmRep), [0])]),
  );
const cloStub = (c: WasmJsClo, arrows: Map<number, WasmArrow>, b: WasmBnd): number[] => {
  const next: Option<WasmArrow> = ((_v) =>
    typeof _v === "object" && _v._tag === "RRef"
      ? (({ base: j }) => _Map_get(j, arrows))(_v)
      : (None as Option<WasmArrow>))(c.arrow.result);
  const waits: boolean =
    c.arrow.param._tag !== "RUnit" &&
    _Option_exists((n: WasmArrow) => n.param._tag !== "RUnit", next);
  return entry(
    [] as WasmRep[],
    fromJsVal$(
      b,
      c.arrow.result,
      concat(
        concat(
          concat(concat(get(0), refCast(c.env)), structGet(c.env, 1)),
          toJsVal$(b, c.arrow.param, get(1)),
        ),
        hostCall$(b, waits ? "partialJs" : "callJs"),
      ),
    ),
  );
};
const jsArrowsOf$ = (
  arrows: Map<number, WasmArrow>,
  names: Map<number, string>,
  tasks: boolean,
): Map<number, WasmArrow> => {
  const isTask: (a: number) => boolean = (i: number) =>
    _Option_exists(_Str_startsWith("(string->Result<"), _Map_get(i, names));
  return _Map_fromEntries(
    _Array_flatMap(
      (a: WasmArrow) =>
        tasks && isTask(a.clo) ? ([] as [number, WasmArrow][]) : [_tuple(a.clo, a)],
      _Map_values(arrows),
    ),
  );
};
/**
 * The arrow types whose closures cross, by closure struct type. A `Task` is a closure
 * `string -> Result` (ADR 0215), but a JS `Task` is not its function: in a program
 * with a `Task`, no closure of such a type crosses.
 */
export const jsArrowsOf: _Curry<
  [arrows: Map<number, WasmArrow>, names: Map<number, string>, tasks: boolean],
  Map<number, WasmArrow>
> = _curry(3, jsArrowsOf$);
const taskResults: (ty: Ty) => Ty[] = (ty: Ty) => {
  const $match = ty;
  if (
    typeof $match === "object" &&
    $match._tag === "TyFn" &&
    typeof $match.from === "object" &&
    $match.from._tag === "TyCon" &&
    $match.from.name === "string" &&
    $match.from.args.length === 0 &&
    typeof $match.to === "object" &&
    $match.to._tag === "TyCon" &&
    $match.to.name === "Result"
  ) {
    const {
      to: { args: rs },
    } = $match as Extract<Ty, { _tag: "TyFn" }> & {
      from: Extract<Extract<Ty, { _tag: "TyFn" }>["from"], { _tag: "TyCon" }>;
      to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyCon" }>;
    };
    return concat([Types.TyCon("Result", rs)], _Array_flatMap(taskResults, rs));
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    return concat(taskResults(a), taskResults(b));
  }
  if (typeof $match === "object" && $match._tag === "TyCon") {
    const { args } = $match;
    return _Array_flatMap(taskResults, args);
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    return taskRowResults(row);
  }
  return [] as Ty[];
};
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
const anyTys = (e: Expr, tys: Map<number, Ty>, xs: Map<string, boolean[]>): Ty[] => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: f },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    if (_Map_has(f, xs) || f === jsArrName) {
      const flags: boolean[] = _Option_unwrapOr([] as boolean[], _Map_get(f, xs));
      return concat(
        _Array_flatMap((ja: [number, Expr]) => {
          const [j, a] = ja;
          if (f === jsArrName || eq(_Array_get(j, flags), Some(true) as Option<boolean>)) {
            const $match$ = a;
            switch ($match$._tag) {
              case "EUnit": {
                return [Types.tPrim("unit")];
              }
              default: {
                return _Option_mapOr(
                  [] as Ty[],
                  (t: Ty) => [t],
                  _Map_get(spanKey(exprSpan(a)), tys),
                );
              }
            }
          } else {
            return [] as Ty[];
          }
        }, indexed(args)),
        _Array_flatMap((a: Expr) => anyTys(a, tys, xs), args),
      );
    }
  }
  if (typeof $match === "object" && $match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return anyTys(pipeCall(left, right, fast, sp), tys, xs);
  }
  return _Array_flatMap((c: Expr) => anyTys(c, tys, xs), children(e));
};
export const jsArrName: string = concat(tempMark, "jsx");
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
const optCtors: (shape: WasmEqShape) => Option<{ some: WasmCtor; none: WasmCtor }> = (
  shape: WasmEqShape,
) => {
  const $match = shape;
  switch ($match._tag) {
    case "EqVariant": {
      const { ctors: cs } = $match;
      const find: (a: boolean) => Option<WasmCtor> = (has: boolean) =>
        _Array_find((c: WasmCtor) => eq(length(c.fields) > 0, has), cs);
      const $match$ = _tuple(find(true), find(false));
      if (
        typeof $match$[0] === "object" &&
        $match$[0]._tag === "Some" &&
        typeof $match$[1] === "object" &&
        $match$[1]._tag === "Some"
      ) {
        const [{ value: some }, { value: none }] = $match$ as [
          Extract<[Option<WasmCtor>, Option<WasmCtor>][0], { _tag: "Some" }>,
          Extract<[Option<WasmCtor>, Option<WasmCtor>][1], { _tag: "Some" }>,
        ];
        return Some({ some: some, none: none }) as Option<{ some: WasmCtor; none: WasmCtor }>;
      }
      return None as Option<{ some: WasmCtor; none: WasmCtor }>;
    }
    default: {
      return None as Option<{ some: WasmCtor; none: WasmCtor }>;
    }
  }
};
const optAt = (
  shapeOf: (a: number) => WasmEqShape,
  r: WasmRec,
  j: number,
): Option<{ some: WasmCtor; none: WasmCtor }> => {
  const $match = _tuple(_Array_get(j, r.labels), _Array_get(j, r.fields));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some" &&
    typeof $match[1].value === "object" &&
    $match[1].value._tag === "RRef"
  ) {
    const [
      { value: l },
      {
        value: { base: i },
      },
    ] = $match as [
      Extract<[Option<string>, Option<WasmRep>][0], { _tag: "Some" }>,
      Extract<[Option<string>, Option<WasmRep>][1], { _tag: "Some" }> & {
        value: Extract<
          Extract<[Option<string>, Option<WasmRep>][1], { _tag: "Some" }>["value"],
          { _tag: "RRef" }
        >;
      },
    ];
    if (_Array_contains(l, r.opts)) {
      return optCtors(shapeOf(i));
    }
  }
  return None as Option<{ some: WasmCtor; none: WasmCtor }>;
};
const setRecField = (
  b: WasmBnd,
  shapeOf: (a: number) => WasmEqShape,
  r: WasmRec,
  j: number,
  f: WasmRep,
): number[] => {
  const load: number[] = concat(get(0), structGet(r.idx, j));
  const $match = optAt(shapeOf, r, j);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: { some },
    } = $match as Extract<Option<{ some: WasmCtor; none: WasmCtor }>, { _tag: "Some" }>;
    const value: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_head(some.fields));
    return concat(
      concat(
        concat(
          concat(concat(concat(load, structGet(some.base, 0)), [65]), sleb(some.tag)),
          [70, 4, 64],
        ),
        setField(
          b,
          labelAt(r.labels, j),
          value,
          concat(concat(load, refCast(some.idx)), structGet(some.idx, 1)),
        ),
      ),
      [11],
    );
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return setField(b, labelAt(r.labels, j), f, load);
  }
  throw new Error("non-exhaustive match");
};
const getRecField = (
  b: WasmBnd,
  shapeOf: (a: number) => WasmEqShape,
  r: WasmRec,
  j: number,
  f: WasmRep,
): number[] => {
  const load: number[] = concat(
    concat(get(0), keyConst$(b, labelAt(r.labels, j))),
    hostCall$(b, "objGet"),
  );
  const $match = optAt(shapeOf, r, j);
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: { some, none },
    } = $match as Extract<Option<{ some: WasmCtor; none: WasmCtor }>, { _tag: "Some" }>;
    const value: WasmRep = _Option_unwrapOr(RNever as WasmRep, _Array_head(some.fields));
    return concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(load, tee(1)), hostCall$(b, "isNil")), [4]),
                      valType(RRef(some.base)),
                    ),
                    [65],
                  ),
                  sleb(none.tag),
                ),
                structNew(none.idx),
              ),
              [5, 65],
            ),
            sleb(some.tag),
          ),
          fromJsVal$(b, value, get(1)),
        ),
        structNew(some.idx),
      ),
      [11],
    );
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return fromJsVal$(b, f, load);
  }
  throw new Error("non-exhaustive match");
};
const labelAt = (labels: string[], j: number): string =>
  _Option_unwrapOr("", _Array_get(j, labels));
const setField = (b: WasmBnd, key: string, rep: WasmRep, load: number[]): number[] =>
  concat(concat(concat(get(1), keyConst$(b, key)), toJsVal$(b, rep, load)), hostCall$(b, "objSet"));
const setFields = (
  b: WasmBnd,
  keys: string[],
  fields: WasmRep[],
  load: (a: number) => number[],
): number[] =>
  flat(
    map((jf: [number, WasmRep]) => {
      const [j, f] = jf;
      return setField(b, labelAt(keys, j), f, load(j));
    }, indexed(fields)),
  );
export const eachIndex: (step: number[]) => number[] = (step: number[]) =>
  concat(
    concat(
      concat(concat(concat(concat([2, 64, 3, 64], get(3)), get(2)), [79, 13, 1]), step),
      get(3),
    ),
    [65, 1, 106, 33, 3, 12, 0, 11, 11],
  );
const toJsBody = (
  shape: WasmEqShape,
  shapeOf: (a: number) => WasmEqShape,
  b: WasmBnd,
  roots: Map<number, number>,
): number[] => {
  const fresh: number[] = concat(hostCall$(b, "objNew"), [33, 1]);
  const pushed: (a: number[]) => number[] = (code: number[]) =>
    concat(concat(get(1), code), hostCall$(b, "arrPush"));
  const coll: (a: WasmRec, b: number[], c: string) => number[] = (
    r: WasmRec,
    items: number[],
    make: string,
  ) =>
    entry(
      [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
      concat(
        concat(
          concat(
            concat(concat(hostCall$(b, "arrNew"), [33, 1]), collStart$(r, roots)),
            eachIndex(items),
          ),
          get(1),
        ),
        hostCall$(b, make),
      ),
    );
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        [RStr as WasmRep],
        concat(
          concat(
            concat(
              isTupleRec(r) ? concat(hostCall$(b, "arrNew"), [33, 1]) : fresh,
              flat(
                map((jf: [number, WasmRep]) => {
                  const [j, f] = jf;
                  return setRecField(b, shapeOf, r, j, f);
                }, indexed(r.fields)),
              ),
            ),
            get(1),
          ),
          r.ord
            ? concat(
                concat(concat(keyConst$(b, ordKey(r)), get(0)), structGet(r.idx, length(r.fields))),
                hostCall$(b, "inOrder"),
              )
            : ([] as number[]),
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
      const { r, arr: a } = $match;
      return coll(
        r,
        pushed(
          toJsVal$(
            b,
            a.elem,
            concat(concat(concat(get(0), structGet(r.idx, 0)), get(3)), arrGet(a)),
          ),
        ),
        "setOf",
      );
    }
    case "EqMap": {
      const { r, arr: a, entry: e } = $match;
      return coll(
        r,
        flat(
          map((jf: [number, WasmRep]) => {
            const [j, f] = jf;
            return pushed(
              toJsVal$(
                b,
                f,
                concat(
                  concat(concat(concat(get(0), structGet(r.idx, 0)), get(3)), arrGet(a)),
                  structGet(e.idx, j),
                ),
              ),
            );
          }, indexed(e.fields)),
        ),
        "mapOf",
      );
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
const collStart$ = (r: WasmRec, roots: Map<number, number>): number[] =>
  concat(
    concat(concat(concat(get(0), rootCall(roots, r.idx)), [34, 0]), structGet(r.idx, 1)),
    [171, 33, 2],
  );
/**
 * The `Set` or `Map` in param 0 as the version that owns its members, and
 * its size in local 2 (ADR 0227).
 */
export const collStart: _Curry<[r: WasmRec, roots: Map<number, number>], number[]> = _curry(
  2,
  collStart$,
);
const fromJsBody = (
  shape: WasmEqShape,
  shapeOf: (a: number) => WasmEqShape,
  b: WasmBnd,
): number[] => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      return entry(
        length(r.opts) > 0 ? [RStr as WasmRep] : ([] as WasmRep[]),
        concat(
          concat(
            flat(
              map((jf: [number, WasmRep]) => {
                const [j, f] = jf;
                return getRecField(b, shapeOf, r, j, f);
              }, indexed(r.fields)),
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
                          map((jf: [number, WasmRep]) => {
                            const [j, f] = jf;
                            return fromJsVal$(
                              b,
                              f,
                              concat(
                                concat(
                                  get(0),
                                  keyConst$(b, _Option_unwrapOr("", _Array_get(j, c.keys))),
                                ),
                                hostCall$(b, "objGet"),
                              ),
                            );
                          }, indexed(c.fields)),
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
const valueReach: <A, B>(
  tys: {
    bases: Map<string, number>;
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & B,
  t: Ty,
) => number[] = _curry(
  2,
  <A, B>(
    tys: {
      bases: Map<string, number>;
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & B,
    t: Ty,
  ) => reachOf(tys, t, converts),
);
const outReach: <A, B>(
  tys: {
    bases: Map<string, number>;
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
  } & B,
  t: Ty,
) => { ids: number[]; own: number[] } = _curry(
  2,
  <A, B>(
    tys: {
      bases: Map<string, number>;
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
    } & B,
    t: Ty,
  ) => {
    const none: { ids: number[]; own: number[] } = { ids: [], own: [] };
    const $match = repOf(t, tys.bases);
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value === "object" &&
      $match.value._tag === "RRef"
    ) {
      const {
        value: { base: i },
      } = $match as Extract<Option<WasmRep>, { _tag: "Some" }> & {
        value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
      };
      const own: number[] = reachBy(
        (j: number) => (_Map_has(j, tys.jsArrows) ? ([] as WasmRep[]) : eqParts(eqShape(tys, j))),
        i,
      );
      return _Array_every(
        (j: number) => _Map_has(j, tys.jsArrows) || leaves(tys, eqShape(tys, j)),
        own,
      )
        ? { ids: reachOf(tys, t, (_: WasmEqShape) => true), own: own }
        : none;
    }
    return none;
  },
);
const leaves: <A>(tys: { dicts: boolean } & A, shape: WasmEqShape) => boolean = _curry(
  2,
  <A>(tys: { dicts: boolean } & A, shape: WasmEqShape) => {
    const $match = shape;
    switch ($match._tag) {
      case "EqSet": {
        return true;
      }
      case "EqMap": {
        return !maybeDict(tys, shape);
      }
      default: {
        return converts(shape);
      }
    }
  },
);
const reachOf: <A, B>(
  tys: {
    bases: Map<string, number>;
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & B,
  t: Ty,
  ok: (a: WasmEqShape) => boolean,
) => number[] = _curry(
  3,
  <A, B>(
    tys: {
      bases: Map<string, number>;
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & B,
    t: Ty,
    ok: (a: WasmEqShape) => boolean,
  ) => {
    const $match = repOf(t, tys.bases);
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value === "object" &&
      $match.value._tag === "RRef"
    ) {
      const {
        value: { base: i },
      } = $match as Extract<Option<WasmRep>, { _tag: "Some" }> & {
        value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
      };
      return _Option_unwrapOr(
        [] as number[],
        bndReachBy(tys, { params: [] as WasmRep[], result: RRef(i) }, ok),
      );
    }
    return [] as number[];
  },
);
export const bndReach: <A, B>(
  tys: {
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & B,
  sig: WasmSig,
) => Option<number[]> = _curry(
  2,
  <A, B>(
    tys: {
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & B,
    sig: WasmSig,
  ) => bndReachBy(tys, sig, converts),
);
const bndReachBy: <A, B>(
  tys: {
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & B,
  sig: WasmSig,
  ok: (a: WasmEqShape) => boolean,
) => Option<number[]> = _curry(
  3,
  <A, B>(
    tys: {
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & A>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & B,
    sig: WasmSig,
    ok: (a: WasmEqShape) => boolean,
  ) => {
    const reach: number[] = _Array_flatMap(
      (r: WasmRep) => {
        const $match = r;
        switch ($match._tag) {
          case "RRef": {
            const { base: i } = $match;
            return reachBy((j: number) => {
              const $match$ = _Map_get(j, tys.jsArrows);
              switch ($match$._tag) {
                case "Some": {
                  const { value: a } = $match$;
                  return [a.param, a.result];
                }
                case "None": {
                  return eqParts(eqShape(tys, j));
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }, i);
          }
          default: {
            return [] as number[];
          }
        }
      },
      concat([sig.result], sig.params),
    );
    const opaque: Option<number> = _Array_find(
      (i: number) => !(_Map_has(i, tys.jsArrows) || ok(eqShape(tys, i))),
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
  const conv: (a: Map<number, number>, b: WasmRep, c: number[]) => number[] = (
    m: Map<number, number>,
    r: WasmRep,
    code: number[],
  ) => {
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
  };
  return entry(
    [] as WasmRep[],
    concat(
      concat(
        flat(
          map((jr: [number, WasmRep]) => {
            const [j, r] = jr;
            return conv(b.fromJs, r, get(j));
          }, indexed(f.sig.params)),
        ),
        conv(b.toJs, f.sig.result, concat([16], uleb(f.index))),
      ),
      f.sig.result._tag === "RUnit" ? [26] : ([] as number[]),
    ),
  );
};

const callsOf = (rep: WasmRep, arrows: Map<number, WasmArrow>): WasmArrow[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      const $match$ = _Map_get(i, arrows);
      switch ($match$._tag) {
        case "None": {
          return [] as WasmArrow[];
        }
        case "Some": {
          const { value: a } = $match$;
          const rest: WasmArrow[] =
            a.param._tag === "RUnit" ? ([] as WasmArrow[]) : callsOf(a.result, arrows);
          return _Option_exists((n: WasmArrow) => n.param._tag === "RUnit", _Array_head(rest))
            ? [a]
            : [a, ...rest];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return [] as WasmArrow[];
    }
  }
};
const givenSig: (g: WasmGiven) => WasmSig = (g: WasmGiven) => ({
  params: _Array_flatMap(
    (a: WasmArrow) => (a.param._tag === "RUnit" ? ([] as WasmRep[]) : [a.param]),
    g.calls,
  ),
  result: _Option_mapOr(
    g.rep,
    (a: WasmArrow) => a.result,
    _Array_get(length(g.calls) - 1, g.calls),
  ),
});
/**
 * The global that JS reads for a value that is not a function.
 */
export const givenRep: (g: WasmGiven) => WasmRep = (g: WasmGiven) =>
  g.rep._tag === "RUnit" ? (RStr as WasmRep) : outerRep(g.rep);
const givenCode$ = (g: WasmGiven, b: WasmBnd, code: number[]): number[] =>
  isRef(g.rep) || g.rep._tag === "RUnit" ? toJsVal$(b, g.rep, code) : code;
/**
 * The value in the form of `givenRep`, loaded by `code`.
 */
export const givenCode: _Curry<[g: WasmGiven, b: WasmBnd, code: number[]], number[]> = _curry(
  3,
  givenCode$,
);
const givenBody = (g: WasmGiven, b: WasmBnd, load: number[]): number[] => {
  const sig: WasmSig = givenSig(g);
  const first: number = length(sig.params);
  const called: number[] = reduce(
    _curry(2, (code: number[], ja: [number, WasmArrow]) => {
      const [j, a] = ja;
      const clo: number = first + j;
      return concat(
        concat(
          concat(
            concat(
              concat(
                concat(concat(code, set(clo)), get(clo)),
                ((_v) =>
                  typeof _v === "object" && _v._tag === "RUnit"
                    ? [65, 0]
                    : typeof _v === "object" && _v._tag === "RRef"
                      ? (({ base: i }) => concat(get(j), fnCall$(b.fromJs, i)))(_v)
                      : get(j))(a.param),
              ),
              get(clo),
            ),
            structGet(a.clo, 0),
          ),
          [20],
        ),
        uleb(a.code),
      );
    }),
    load,
    indexed(g.calls),
  );
  return entry(
    map((a: WasmArrow) => RRef(a.clo), g.calls),
    ((_v) =>
      typeof _v === "object" && _v._tag === "RRef"
        ? (({ base: i }) => concat(called, fnCall$(b.toJs, i)))(_v)
        : typeof _v === "object" && _v._tag === "RUnit"
          ? concat(called, [26])
          : called)(sig.result),
  );
};
const outerTy = (params: WasmRep[], result: WasmRep): WasmFnTy =>
  OwnTy(
    concat(
      concat([96], vec(map((r: WasmRep) => valType(outerRep(r)), params))),
      result._tag === "RUnit" ? [0] : concat([1], valType(outerRep(result))),
    ),
  );
/**
 * What crosses between wasm and JS. `ids` are the struct types that need a
 * converter to JS and one from JS, `wrapped` the exports called through a
 * wrapper (ADR 0180) and the exported values, `given` those values, `clos` the closure types among `ids` (ADR 0296),
 * and `toJs` and `fromJs` the types that `gen` converts itself: a `Task`
 * result (ADR 0215), a mixed union's member (ADR 0217), the `holders` of one
 * or of an optional field (ADR 0318, 0323) and a value at an
 * extern's type variable. The rest say which imports the values need.
 */
export const crossings: <A, B, C, D, E, F>(
  low: {
    env: Map<string, { ty: Ty } & B>;
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & C)[];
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
    jsArrows: Map<number, WasmArrow>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
    dicts: boolean;
  } & F,
  holders: Ty[],
) => {
  ids: number[];
  wrapped: Set<string>;
  given: WasmGiven[];
  clos: WasmArrow[];
  toJs: number[];
  fromJs: number[];
  values: boolean;
  unions: boolean;
  units: boolean;
  optional: boolean;
  order: boolean;
  colls: boolean;
} = _curry(
  4,
  <A, B, C, D, E, F>(
    low: {
      env: Map<string, { ty: Ty } & B>;
      items: ({ stmt: Stmt; tys: Map<number, Ty> } & C)[];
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
      jsArrows: Map<number, WasmArrow>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
      dicts: boolean;
    } & F,
    holders: Ty[],
  ) => {
    const exportReach: [string, number[]][] = _Array_flatMap(
      (it: { stmt: Stmt; tys: Map<number, Ty> } & C) => {
        const $match = it.stmt;
        if (
          typeof $match === "object" &&
          $match._tag === "SLet" &&
          typeof $match.value === "object" &&
          $match.value._tag === "ELambda"
        ) {
          const {
            name,
            value: { params },
            exported,
          } = $match as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          };
          return _Option_mapOr(
            [] as [string, number[]][],
            (reach: number[]) => [_tuple(name, reach)],
            _Option_flatMap(
              (sig: WasmSig) =>
                !_Array_some(isRef, concat([sig.result], sig.params))
                  ? sig.result._tag === "RUnit"
                    ? (Some([] as number[]) as Option<number[]>)
                    : (None as Option<number[]>)
                  : bndReach(tys, sig),
              _Option_flatMap(
                (s: { ty: Ty } & B) => sigIn(s.ty, length(params), tys),
                exported ? _Map_get(name, low.env) : None,
              ),
            ),
          );
        }
        return [] as [string, number[]][];
      },
      low.items,
    );
    const givenReach: [WasmGiven, number[]][] = _Array_flatMap(
      (it: { stmt: Stmt; tys: Map<number, Ty> } & C) => {
        const $match = it.stmt;
        if (
          typeof $match === "object" &&
          $match._tag === "SLet" &&
          typeof $match.value === "object" &&
          $match.value._tag === "ELambda"
        ) {
          return [] as [WasmGiven, number[]][];
        }
        if (typeof $match === "object" && $match._tag === "SLet" && $match.exported === true) {
          const { name } = $match;
          return _Option_mapOr(
            [] as [WasmGiven, number[]][],
            (gr: [WasmGiven, number[]]) => [gr],
            _Option_flatMap(
              (rep: WasmRep) => {
                const g: WasmGiven = { name: name, rep: rep, calls: callsOf(rep, tys.jsArrows) };
                const sig: WasmSig = givenSig(g);
                return _Option_map(
                  (reach: number[]) => _tuple(g, reach),
                  _Array_some(isRef, concat([sig.result], sig.params))
                    ? bndReach(tys, sig)
                    : (Some([] as number[]) as Option<number[]>),
                );
              },
              _Option_flatMap(
                (s: { ty: Ty } & B) => repOf(s.ty, tys.bases),
                _Map_get(name, low.env),
              ),
            ),
          );
        }
        return [] as [WasmGiven, number[]][];
      },
      low.items,
    );
    const given: WasmGiven[] = map((gr: [WasmGiven, number[]]) => {
      const [g, ,] = gr;
      return g;
    }, givenReach);
    const externReach: number[] = _Array_flatMap(
      (
        x: { sig: WasmSig; params: WasmXPos[]; result: WasmXPos; val: Option<A>; name: string } & E,
      ) => _Option_unwrapOr([] as number[], bndReach(tys, x.sig)),
      externs,
    );
    const externBool: boolean = _Array_some(
      (
        x: { sig: WasmSig; params: WasmXPos[]; result: WasmXPos; val: Option<A>; name: string } & E,
      ) =>
        _Array_contains(RI32 as WasmRep, x.sig.params) ||
        _Array_contains(XAny as WasmXPos, x.params) ||
        x.result._tag === "XAny" ||
        (_Option_isSome(x.val) && eq(x.result, XRep(RI32 as WasmRep))),
      externs,
    );
    const tasks: number[] = _Array_dedupe(
      _Array_flatMap((t: Ty) => valueReach(tys, t), _Array_flatMap(taskResults, low.types)),
    );
    const members: Ty[] = _Array_flatMap(mixedMembers, low.types);
    const unions: boolean = length(members) > 0;
    const outs: { ids: number[]; own: number[] }[] = map((t: Ty) => outReach(tys, t), members);
    const memberIds: number[] = _Array_dedupe(
      _Array_flatMap((o: { ids: number[]; own: number[] }) => o.ids, outs),
    );
    const ownIds: number[] = _Array_dedupe(
      _Array_flatMap((o: { own: number[]; ids: number[] }) => o.own, outs),
    );
    const holderIds: number[] = _Array_dedupe(
      _Array_flatMap((t: Ty) => valueReach(tys, t), holders),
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
    const anyAt: Ty[] = _Array_flatMap((it: { stmt: Stmt; tys: Map<number, Ty> } & C) => {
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
    const anyIds: number[] = _Array_dedupe(_Array_flatMap((t: Ty) => valueReach(tys, t), anyAt));
    const ids: number[] = _Array_dedupe(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  _Array_flatMap((nr: [string, number[]]) => {
                    const [, r] = nr;
                    return r;
                  }, exportReach),
                  _Array_flatMap((gr: [WasmGiven, number[]]) => {
                    const [, r] = gr;
                    return r;
                  }, givenReach),
                ),
                externReach,
              ),
              anyIds,
            ),
            tasks,
          ),
          memberIds,
        ),
        holderIds,
      ),
    );
    const clos: WasmArrow[] = _Array_flatMap(
      (i: number) =>
        _Option_mapOr([] as WasmArrow[], (a: WasmArrow) => [a], _Map_get(i, tys.jsArrows)),
      ids,
    );
    const some: (a: (a: WasmEqShape) => boolean) => boolean = (f: (a: WasmEqShape) => boolean) =>
      _Array_some((i: number) => f(eqShape(tys, i)), ids);
    return {
      ids: ids,
      wrapped: _Set_fromArray(
        concat(
          map((nr: [string, number[]]) => {
            const [n, ,] = nr;
            return n;
          }, exportReach),
          map((g: WasmGiven) => g.name, given),
        ),
      ),
      given: given,
      clos: clos,
      toJs: concat(concat(concat(tasks, ownIds), holderIds), anyIds),
      fromJs: concat(tasks, holderIds),
      values: length(ids) > 0 || externBool || unions,
      unions: unions,
      units:
        some((s: WasmEqShape) => _Array_contains(RUnit as WasmRep, eqParts(s))) ||
        _Array_some(
          (a: WasmArrow) => a.param._tag === "RUnit" || a.result._tag === "RUnit",
          clos,
        ) ||
        _Array_some(
          (t: Ty) => eq(repOf(t, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>),
          concat(anyAt, members),
        ) ||
        _Array_some((g: WasmGiven) => g.rep._tag === "RUnit", given),
      optional: some((s: WasmEqShape) => {
        const $match = s;
        switch ($match._tag) {
          case "EqRecord": {
            const { r } = $match;
            return length(r.opts) > 0;
          }
          default: {
            return false;
          }
        }
      }),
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
      colls: some((s: WasmEqShape) => {
        const $match = s;
        switch ($match._tag) {
          case "EqSet": {
            return true;
          }
          case "EqMap": {
            return true;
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
const fnValues: (given: WasmGiven[]) => WasmGiven[] = (given: WasmGiven[]) =>
  filter((g: WasmGiven) => length(g.calls) > 0, given);
/**
 * The function indices of what `crossFns` makes, from `first` on: `wraps` is
 * each wrapped export with its wrapper, exported function values last, and `clos` each closure type that crosses.
 * `firstTy` is the struct type of the first closure that holds a JS function.
 */
export const crossSlots: <A, B, C, D>(
  cross: { ids: A[]; wrapped: Set<string>; given: WasmGiven[]; clos: ({ clo: B } & C)[] } & D,
  fns: WasmFn[],
  first: number,
  firstTy: number,
) => {
  toJs: Map<A, number>;
  fromJs: Map<A, number>;
  wraps: [string, number][];
  clos: Map<B, { arrow: { clo: B } & C; wrapper: number; stub: number; env: number }>;
  next: number;
} = _curry(
  4,
  <A, B, C, D>(
    cross: { ids: A[]; wrapped: Set<string>; given: WasmGiven[]; clos: ({ clo: B } & C)[] } & D,
    fns: WasmFn[],
    first: number,
    firstTy: number,
  ) => {
    const wrapFirst: number = first + 2 * length(cross.ids);
    const wraps: [string, number][] = map(
      (jn: [number, string]) => {
        const [j, name] = jn;
        return _tuple(name, wrapFirst + j);
      },
      indexed(
        concat(
          map(
            (f: WasmFn) => f.name,
            filter((f: WasmFn) => f.exported && _Set_has(f.name, cross.wrapped), fns),
          ),
          map((g: WasmGiven) => g.name, fnValues(cross.given)),
        ),
      ),
    );
    const pairs = indexed(cross.ids);
    const cloFirst: number = wrapFirst + length(wraps);
    return {
      toJs: _Map_fromEntries(
        map((ji: [number, A]) => {
          const [j, i] = ji;
          return _tuple(i, first + 2 * j);
        }, pairs),
      ),
      fromJs: _Map_fromEntries(
        map((ji: [number, A]) => {
          const [j, i] = ji;
          return _tuple(i, first + 2 * j + 1);
        }, pairs),
      ),
      wraps: wraps,
      clos: _Map_fromEntries(
        map((ja: [number, { clo: B } & C]) => {
          const [j, a] = ja;
          return _tuple(a.clo, {
            arrow: a,
            wrapper: cloFirst + 2 * j,
            stub: cloFirst + 2 * j + 1,
            env: firstTy + j,
          });
        }, indexed(cross.clos)),
      ),
      next: cloFirst + 2 * length(cross.clos),
    };
  },
);
/**
 * Two converters per struct type, then the export wrappers, then the callback
 * wrapper and the stub of each closure type. `crossSlots` counts on this order.
 * `load` gives the code that reads a top-level value.
 */
export const crossFns: <A, B>(
  cross: { ids: number[]; wrapped: Set<string>; given: WasmGiven[]; clos: WasmArrow[] } & A,
  fns: WasmFn[],
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
    jsArrows: Map<number, WasmArrow>;
  } & B,
  bnd: WasmBnd,
  load: (a: string) => number[],
  roots: Map<number, number>,
) => { name: string; sig: WasmFnTy; body: number[] }[] = _curry(
  6,
  <A, B>(
    cross: { ids: number[]; wrapped: Set<string>; given: WasmGiven[]; clos: WasmArrow[] } & A,
    fns: WasmFn[],
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
      jsArrows: Map<number, WasmArrow>;
    } & B,
    bnd: WasmBnd,
    load: (a: string) => number[],
    roots: Map<number, number>,
  ) => {
    const shapeOf: (a: number) => WasmEqShape = (i: number) => eqShape(tys, i);
    return concat(
      concat(
        concat(
          _Array_flatMap((i: number) => {
            const shape: WasmEqShape = eqShape(tys, i);
            const [to, from] = _Option_match(
              _Map_get(i, bnd.clos),
              () =>
                _tuple(
                  maybeDict(tys, shape)
                    ? entry([] as WasmRep[], [0])
                    : toJsBody(shape, shapeOf, bnd, roots),
                  fromJsBody(shape, shapeOf, bnd),
                ),
              (c) => _tuple(cloToJs(c, bnd), cloFromJs(c, bnd)),
            );
            return [
              structFn("__toJs", tys, i, concat(concat([96, 1], valType(RRef(i))), [1, 111]), to),
              structFn("__fromJs", tys, i, concat([96, 1, 111, 1], valType(RRef(i))), from),
            ];
          }, cross.ids),
          map(
            (f: WasmFn) => ({
              name: `${f.name}@export`,
              sig: outerTy(f.sig.params, f.sig.result),
              body: wrapBody(f, bnd),
            }),
            filter((f: WasmFn) => f.exported && _Set_has(f.name, cross.wrapped), fns),
          ),
        ),
        map((g: WasmGiven) => {
          const sig: WasmSig = givenSig(g);
          return {
            name: `${g.name}@export`,
            sig: outerTy(sig.params, sig.result),
            body: givenBody(g, bnd, load(g.name)),
          };
        }, fnValues(cross.given)),
      ),
      _Array_flatMap((a: WasmArrow) => {
        const $match = _Map_get(a.clo, bnd.clos);
        switch ($match._tag) {
          case "Some": {
            const { value: c } = $match;
            return [
              structFn("__callback", tys, a.clo, [96, 2, 111, 111, 1, 111], callbackBody(a, bnd)),
              {
                ...structFn(
                  "__jsClosure",
                  tys,
                  a.clo,
                  [] as number[],
                  cloStub(c, tys.jsArrows, bnd),
                ),
                sig: TyIndex(a.code),
              },
            ];
          }
          case "None": {
            return [] as { name: string; sig: WasmFnTy; body: number[] }[];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, cross.clos),
    );
  },
);
