import type { Expr, Stmt } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmFnTy, WasmRec, WasmRep } from "./code";
import type { WasmCtor } from "./layout";
import type { WasmEqShape } from "./compare";
import type { WasmBnd } from "./boundary";

import type { Option } from "@mochi-lang/compiler/runtime";

import {
  Some,
  _Array_contains,
  _Array_dedupe,
  _Array_every,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Option_flatMap,
  _Option_isNone,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Str_contains,
  _Str_join,
  _Str_toNumber,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { bindAll, scopedChildren } from "../ast/names";
import { children } from "../ast/walk";
import * as Types from "../infer/types";
import * as Code from "./code";
import * as Layout from "./layout";
import * as Boundary from "./boundary";
import {
  RF64,
  RI32,
  RUnit,
  RStr,
  RRef,
  sleb,
  valType,
  f64Bytes,
  flat,
  indexed,
  structGet,
  refCast,
  arrGet,
  arrLen,
  get,
  tee,
  set,
  entry,
  unsupportedAt,
} from "./code";
import { isTupleRec, repOf, isColl, mixedMembers } from "./keys";
import { structFn } from "./layout";
import { rootCall, maxOrd, ordGet, pipeCall, helperStem } from "./context";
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
  maybeDict,
} from "./compare";
import { hostCall, keyConst, fnCall, eachIndex, collStart } from "./boundary";
const shownIn = (e: Expr, tys: Map<number, Ty>, bound: Set<string>): [Ty, SpanAt][] => {
  const inside: () => [Ty, SpanAt][] = () =>
    _Array_flatMap(
      (c: { expr: Expr; names: string[] }) => shownIn(c.expr, tys, bindAll(c.names, bound)),
      scopedChildren(e),
    );
  const $match = e;
  if ($match._tag === "ERef") {
    const { name: f, span: sp } = $match;
    if (helperStem(f) === "__wasm_show_host") {
      const $match$ = _Map_get(spanKey(sp), tys);
      if ($match$._tag === "Some" && $match$.value._tag === "TyFn") {
        const {
          value: { from: t },
        } = $match$ as Extract<Option<Ty>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>;
        };
        return [_tuple(t, sp)];
      }
      return [] as [Ty, SpanAt][];
    }
  }
  if ($match._tag === "ECall" && $match.fn._tag === "ERef" && $match.args.length === 1) {
    const {
      fn: { name: f },
      args: [a],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    if ((f === "show" || f === "prelude:show") && !_Set_has(f, bound)) {
      return concat(
        _Option_mapOr(
          [] as [Ty, SpanAt][],
          (t: Ty) => [_tuple(t, exprSpan(a))],
          _Map_get(spanKey(exprSpan(a)), tys),
        ),
        inside(),
      );
    }
  }
  if ($match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return shownIn(pipeCall(left, right, fast, sp), tys, bound);
  }
  return inside();
};
const shownTys: <A>(items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[]) => [Ty, SpanAt][] = <A>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
) => {
  const top: Set<string> = _Set_fromArray(
    _Array_flatMap((it: { stmt: Stmt; tys: Map<number, Ty> } & A) => {
      const $match = it.stmt;
      if ($match._tag === "SLet" && $match.name === "show") {
        return ["show"];
      }
      return [] as string[];
    }, items),
  );
  return _Array_flatMap((it: { stmt: Stmt; tys: Map<number, Ty> } & A) => {
    const $match = it.stmt;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return shownIn(value, it.tys, top);
      }
      default: {
        return [] as [Ty, SpanAt][];
      }
    }
  }, items);
};
const distinctTys: <A>(items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[]) => Ty[] = <A>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
) => _Array_dedupe(map(([t, ,]: [Ty, SpanAt]) => t, shownTys(items)));
const showRoot: <A>(
  t: Ty,
  all: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
    payloadAt: Map<number, Ty[]>;
  } & A,
) => number[] = _curry(
  2,
  <A>(
    t: Ty,
    all: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
      payloadAt: Map<number, Ty[]>;
    } & A,
  ) => {
    const $match = repOf(t, all.bases);
    if ($match._tag === "Some" && $match.value._tag === "RRef") {
      const {
        value: { base: i },
      } = $match as Extract<Option<WasmRep>, { _tag: "Some" }> & {
        value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
      };
      return _Array_some((j: number) => !showable(all, j), eqReach(all, i)) || !jsOrdered(t, all)
        ? ([] as number[])
        : [i];
    }
    return [] as number[];
  },
);
const unionReach: <A>(
  t: Ty,
  all: {
    bases: Map<string, number>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    payloadAt: Map<number, Ty[]>;
  } & A,
) => number[] = _curry(
  2,
  <A>(
    t: Ty,
    all: {
      bases: Map<string, number>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      payloadAt: Map<number, Ty[]>;
    } & A,
  ) => {
    const reach: (a: Ty) => number[] = (ty: Ty) => {
      const $match = repOf(ty, all.bases);
      if ($match._tag === "Some" && $match.value._tag === "RRef") {
        const {
          value: { base: i },
        } = $match as Extract<Option<WasmRep>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<WasmRep>, { _tag: "Some" }>["value"], { _tag: "RRef" }>;
        };
        return eqReach(all, i);
      }
      return [] as number[];
    };
    const members: (a: Ty) => number[] = (ty: Ty) => _Array_flatMap(reach, mixedMembers(ty));
    const direct: number[] = members(t);
    let $ids: number[] = concat(reach(t), direct);
    let $seen: Set<number> = _Set_fromArray([] as number[]);
    let $found: number[] = direct;
    while (true) {
      const ids = $ids,
        seen = $seen,
        found = $found;
      {
        const fresh: number[] = filter((i: number) => !_Set_has(i, seen), _Array_dedupe(ids));
        if (length(fresh) === 0) {
          return _Array_dedupe(found);
        } else {
          {
            const more: number[] = _Array_flatMap(
              members,
              _Array_flatMap((i: number) => _Map_getOr([] as Ty[], i, all.payloadAt), fresh),
            );
            const $recur0: number[] = more;
            const $recur1: Set<number> = reduce(
              _curry(2, (s: Set<number>, i: number) => _Set_add(i, s)),
              seen,
              fresh,
            );
            const $recur2: number[] = concat(found, more);
            $ids = $recur0;
            $seen = $recur1;
            $found = $recur2;
            continue;
          }
        }
      }
    }
  },
);
const jsOrdered: <A>(
  t: Ty,
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    bases: Map<string, number>;
    payloadAt: Map<number, Ty[]>;
  } & A,
) => boolean = _curry(
  2,
  <A>(
    t: Ty,
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      bases: Map<string, number>;
      payloadAt: Map<number, Ty[]>;
    } & A,
  ) => _Array_every((i: number) => inJsOrder(all, i), unionReach(t, all)),
);
const inJsOrder: <A>(
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  i: number,
) => boolean = _curry(
  2,
  <A>(
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    i: number,
  ) => {
    const $match = eqShape(all, i);
    if ($match._tag === "EqRecord") {
      const { r } = $match;
      if (!isTupleRec(r) && length(r.labels) > 1) {
        return length(r.labels) <= maxOrd && eq(r.opts, [] as string[]);
      }
    }
    return true;
  },
);
/**
 * The struct types in the mixed unions that the program shows: a record of
 * these becomes a JS object with its fields in build order.
 */
export const orderTypes: <A, B>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    bases: Map<string, number>;
    payloadAt: Map<number, Ty[]>;
  } & B,
) => number[] = _curry(
  2,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      bases: Map<string, number>;
      payloadAt: Map<number, Ty[]>;
    } & B,
  ) =>
    filter(
      (i: number) => inJsOrder(all, i),
      _Array_dedupe(_Array_flatMap((t: Ty) => unionReach(t, all), distinctTys(items))),
    ),
);
/**
 * A diagnostic for each `show` of a union with a record whose build order is not known.
 */
export const orderErrs: <A, B>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    bases: Map<string, number>;
    payloadAt: Map<number, Ty[]>;
  } & B,
) => HookErr[] = _curry(
  2,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      bases: Map<string, number>;
      payloadAt: Map<number, Ty[]>;
    } & B,
  ) => {
    const bad: Ty[] = filter((t: Ty) => !jsOrdered(t, all), distinctTys(items));
    return _Array_flatMap(
      ([t, sp]: [Ty, SpanAt]) =>
        !_Array_contains(t, bad)
          ? ([] as HookErr[])
          : unsupportedAt(
              `show of a union with a record that has an optional field or more than ${show(maxOrd)} fields`,
              sp,
            ),
      shownTys(items),
    );
  },
);
const hasTag: (r: WasmRec) => boolean = (r: WasmRec) =>
  _Array_some(
    ([j, l]: [number, string]) =>
      l === "_tag" && eq(_Array_get(j, r.fields), Some(RStr as WasmRep) as Option<WasmRep>),
    indexed(r.labels),
  );
const showable: <A>(
  all: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    dicts: boolean;
  } & A,
  i: number,
) => boolean = _curry(
  2,
  <A>(
    all: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      dicts: boolean;
    } & A,
    i: number,
  ) => {
    const shape: WasmEqShape = eqShape(all, i);
    return (
      shape._tag !== "EqOpaque" &&
      !maybeDict(all, shape) &&
      !_Option_mapOr(false, _Str_contains("?:"), _Map_get(i, all.names)) &&
      ((_v) =>
        _v._tag === "EqRecord"
          ? (({ r }) =>
              isTupleRec(r) ||
              eq(r.labels, [] as string[]) ||
              (length(r.labels) <= maxOrd &&
                !hasTag(r) &&
                (length(r.labels) === 1 ||
                  _Array_every((l: string) => _Option_isNone(_Str_toNumber(l)), r.labels))))(_v)
          : true)(shape)
    );
  },
);
const spreadsIn: <A>(
  e: Expr,
  tys: Map<number, Ty>,
  all: { bases: Map<string, number> } & A,
) => [number, number][] = _curry(
  3,
  <A>(e: Expr, tys: Map<number, Ty>, all: { bases: Map<string, number> } & A) => {
    const idxOf: (a: SpanAt) => number[] = (sp: SpanAt) =>
      _Option_mapOr(
        [] as number[],
        (r: WasmRep) => {
          const $match = r;
          switch ($match._tag) {
            case "RRef": {
              const { base: i } = $match;
              return [i];
            }
            default: {
              return [] as number[];
            }
          }
        },
        _Option_flatMap((t: Ty) => repOf(t, all.bases), _Map_get(spanKey(sp), tys)),
      );
    const own: [number, number][] = ((_v) =>
      _v._tag === "ERecord" && _v.spread._tag === "Some"
        ? (({ spread: { value: base }, span: sp }) =>
            _Array_flatMap(
              (from: number) =>
                _Array_flatMap(
                  (to: number) => (from === to ? ([] as [number, number][]) : [_tuple(from, to)]),
                  idxOf(sp),
                ),
              idxOf(exprSpan(base)),
            ))(
            _v as Extract<Expr, { _tag: "ERecord" }> & {
              spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "Some" }>;
            },
          )
        : ([] as [number, number][]))(e);
    return concat(
      own,
      _Array_flatMap((c: Expr) => spreadsIn(c, tys, all), children(e)),
    );
  },
);
/**
 * The base and the result of each spread in the program that adds fields (ADR 0292).
 */
export const growths: <A, B>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
  tys: { bases: Map<string, number> } & B,
) => [number, number][] = _curry(
  2,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
    tys: { bases: Map<string, number> } & B,
  ) =>
    _Array_flatMap((it: { stmt: Stmt; tys: Map<number, Ty> } & A) => {
      const $match = it.stmt;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return spreadsIn(value, it.tys, tys);
        }
        default: {
          return [] as [number, number][];
        }
      }
    }, items),
);
const withBases = (wanted: Set<string>, pairs: [string, string][]): Set<string> => {
  let $wanted = wanted;
  let $pairs = pairs;
  while (true) {
    const wanted = $wanted,
      pairs = $pairs;
    {
      const more: string[] = _Array_flatMap(
        ([from, to]: [string, string]) =>
          _Set_has(to, wanted) && !_Set_has(from, wanted) ? [from] : ([] as string[]),
        pairs,
      );
      if (eq(more, [] as string[])) {
        return wanted;
      } else {
        const $recur0 = reduce(
          _curry(2, (s: Set<string>, k: string) => _Set_add(k, s)),
          wanted,
          more,
        );
        const $recur1 = pairs;
        $wanted = $recur0;
        $pairs = $recur1;
        continue;
      }
    }
  }
};
export const withOrd: <A, B>(
  tys: { recs: Map<A, WasmRec>; types: number[][] } & B,
  shown: number[],
  grown: [number, number][],
) => { recs: Map<A, WasmRec>; types: number[][] } & B = _curry(
  3,
  <A, B>(
    tys: { recs: Map<A, WasmRec>; types: number[][] } & B,
    shown: number[],
    grown: [number, number][],
  ) => {
    const recs = _Array_flatMap(
      (k: A) =>
        _Option_mapOr([] as [A, WasmRec][], (r: WasmRec) => [_tuple(k, r)], _Map_get(k, tys.recs)),
      _Map_keys(tys.recs),
    );
    const sameKey: (a: WasmRec) => string = (r: WasmRec) => _Str_join("\n", r.labels);
    const plain: (a: WasmRec) => boolean = (r: WasmRec) =>
      length(r.labels) > 1 && !isTupleRec(r) && !isColl(r) && eq(r.opts, [] as string[]);
    const keyOf: Map<number, string> = _Map_fromEntries(
      map((kr: [A, WasmRec]) => {
        const [, r] = kr;
        return _tuple(r.idx, sameKey(r));
      }, recs),
    );
    const pairs: [string, string][] = map(
      ([from, to]: [number, number]) =>
        _tuple(_Map_getOr("", from, keyOf), _Map_getOr("", to, keyOf)),
      grown,
    );
    const wanted: Set<string> = withBases(
      _Set_fromArray(
        _Array_flatMap((kr: [A, WasmRec]) => {
          const [, r] = kr;
          return plain(r) && _Array_contains(r.idx, shown) ? [sameKey(r)] : ([] as string[]);
        }, recs),
      ),
      pairs,
    );
    if (_Set_size(wanted) === 0) {
      return tys;
    } else {
      const marked = map((kr: [A, WasmRec]) => {
        const [k, r] = kr;
        return _tuple(k, { ...r, ord: plain(r) && _Set_has(sameKey(r), wanted) });
      }, recs);
      const idxs: Set<number> = _Set_fromArray(
        _Array_flatMap((kr: [A, WasmRec]) => {
          const [, r] = kr;
          return r.ord ? [r.idx] : ([] as number[]);
        }, marked),
      );
      return {
        ...tys,
        recs: _Map_fromEntries(marked),
        types: map((it: [number, number[]]) => {
          const $match = it;
          if ($match[1].length >= 2) {
            const [i, [st, n, ...rest]] = $match;
            if (_Set_has(i, idxs)) {
              return concat(concat([st, n + 1], rest), [124, 0]);
            }
          }
          {
            const [, t] = $match;
            return t;
          }
        }, indexed(tys.types)),
      };
    }
  },
);
export const showText: (shape: WasmEqShape) => string[] = (shape: WasmEqShape) =>
  concat(
    concat(
      ((_v) =>
        _v._tag === "EqRecord"
          ? (({ r }) =>
              isTupleRec(r)
                ? ["[", ", ", "]"]
                : length(r.labels) === 0
                  ? ["[object Object]"]
                  : concat(
                      concat(
                        r.ord
                          ? map((l: string) => `${l}: `, r.labels)
                          : map((l: string) => `{ ${l}: `, r.labels),
                        r.ord ? ["{ ", ", "] : ([] as string[]),
                      ),
                      [" }"],
                    ))(_v)
          : _v._tag === "EqVariant"
            ? (({ ctors: cs }) =>
                concat(
                  [", ", ")", " }"],
                  _Array_flatMap(
                    (c: WasmCtor) =>
                      concat(
                        [ctorHead(c)],
                        map((k: string) => `, ${k}: `, c.keys),
                      ),
                    cs,
                  ),
                ))(_v)
            : _v._tag === "EqArray"
              ? ["[", ", ", "]"]
              : _v._tag === "EqSet"
                ? ["#{", ", ", "}"]
                : _v._tag === "EqMap"
                  ? ["#{", ", ", ": ", "}"]
                  : _v._tag === "EqList"
                    ? ["<List>"]
                    : _v._tag === "EqOpaque"
                      ? ([] as string[])
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(shape),
      _Array_contains(RI32 as WasmRep, eqParts(shape)) ? ["true", "false"] : ([] as string[]),
    ),
    _Array_contains(RUnit as WasmRep, eqParts(shape)) ? ["undefined"] : ([] as string[]),
  );
const ctorHead: (c: WasmCtor) => string = (c: WasmCtor) =>
  c.tagKey !== "_tag"
    ? `{ ${c.tagKey}: ${show(c.tagLit)}`
    : length(c.fields) === 0
      ? c.tagLit
      : `${c.tagLit}(`;
const showVal = (
  b: WasmBnd,
  shows: Map<number, number>,
  rep: WasmRep,
  code: number[],
): number[] => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat(code, hostCall(b, "showNumber"));
    }
    case "RI32": {
      return concat(concat(concat(keyConst(b, "true"), keyConst(b, "false")), code), [28, 1, 111]);
    }
    case "RUnit": {
      return concat(concat(code, [26]), keyConst(b, "undefined"));
    }
    case "RRef": {
      const { base: i } = $match;
      return concat(code, fnCall(shows, i));
    }
    default: {
      return concat(code, hostCall(b, "showString"));
    }
  }
};
const cat = (b: WasmBnd, code: number[]): number[] => concat(code, hostCall(b, "concat"));
const showEach = (
  b: WasmBnd,
  shows: Map<number, number>,
  head: string,
  sep: (a: number) => string,
  fields: WasmRep[],
  load: (a: number) => number[],
): number[] =>
  concat(
    keyConst(b, head),
    flat(
      map((jf: [number, WasmRep]) => {
        const [j, f] = jf;
        return concat(
          j === 0 ? ([] as number[]) : cat(b, keyConst(b, sep(j))),
          cat(b, showVal(b, shows, f, load(j))),
        );
      }, indexed(fields)),
    ),
  );
const showBody = (
  shape: WasmEqShape,
  b: WasmBnd,
  shows: Map<number, number>,
  roots: Map<number, number>,
): number[] => {
  const $match = shape;
  switch ($match._tag) {
    case "EqRecord": {
      const { r } = $match;
      const load: (a: number) => number[] = (j: number) => concat(get(0), structGet(r.idx, j));
      return isTupleRec(r)
        ? entry(
            [] as WasmRep[],
            concat(
              showEach(b, shows, "[", (_: number) => ", ", r.fields, load),
              cat(b, keyConst(b, "]")),
            ),
          )
        : length(r.labels) === 0
          ? entry([] as WasmRep[], keyConst(b, "[object Object]"))
          : r.ord
            ? entry([RStr as WasmRep, RF64 as WasmRep, RI32 as WasmRep], showOrd(r, b, shows))
            : entry(
                [] as WasmRep[],
                concat(
                  showEach(
                    b,
                    shows,
                    `{ ${_Option_unwrapOr("", _Array_head(r.labels))}: `,
                    (_: number) => "",
                    r.fields,
                    load,
                  ),
                  cat(b, keyConst(b, " }")),
                ),
              );
    }
    case "EqVariant": {
      const { base, ctors: cs } = $match;
      return entry(
        [] as WasmRep[],
        concat(
          flat(
            map((c: WasmCtor) => {
              const load: (a: number) => number[] = (j: number) =>
                concat(concat(get(0), refCast(c.idx)), structGet(c.idx, j + 1));
              const text: number[] =
                c.tagKey !== "_tag"
                  ? concat(
                      concat(
                        keyConst(b, ctorHead(c)),
                        flat(
                          map((jf: [number, WasmRep]) => {
                            const [j, f] = jf;
                            return concat(
                              cat(
                                b,
                                keyConst(b, `, ${_Option_unwrapOr("", _Array_get(j, c.keys))}: `),
                              ),
                              cat(b, showVal(b, shows, f, load(j))),
                            );
                          }, indexed(c.fields)),
                        ),
                      ),
                      cat(b, keyConst(b, " }")),
                    )
                  : length(c.fields) === 0
                    ? keyConst(b, c.tagLit)
                    : concat(
                        showEach(b, shows, ctorHead(c), (_: number) => ", ", c.fields, load),
                        cat(b, keyConst(b, ")")),
                      );
              return concat(
                concat(
                  concat(
                    concat(concat(concat(get(0), structGet(base, 0)), [65]), sleb(c.tag)),
                    [70, 4, 64],
                  ),
                  text,
                ),
                [15, 11],
              );
            }, cs),
          ),
          [0],
        ),
      );
    }
    case "EqArray": {
      const { a } = $match;
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          concat(concat(get(0), arrLen), [33, 2]),
          showItems(
            b,
            "[",
            showVal(b, shows, a.elem, concat(concat(get(0), get(3)), arrGet(a))),
            "]",
          ),
        ),
      );
    }
    case "EqSet": {
      const { r, arr: a } = $match;
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          collStart(r, roots),
          showItems(
            b,
            "#{",
            showVal(
              b,
              shows,
              a.elem,
              concat(concat(concat(get(0), structGet(r.idx, 0)), get(3)), arrGet(a)),
            ),
            "}",
          ),
        ),
      );
    }
    case "EqMap": {
      const { r, arr: a, entry: e } = $match;
      const part: (a: number) => number[] = (j: number) =>
        showVal(
          b,
          shows,
          _Option_unwrapOr(RF64 as WasmRep, _Array_get(j, e.fields)),
          concat(
            concat(concat(concat(get(0), structGet(r.idx, 0)), get(3)), arrGet(a)),
            structGet(e.idx, j),
          ),
        );
      return entry(
        [RStr as WasmRep, RI32 as WasmRep, RI32 as WasmRep],
        concat(
          collStart(r, roots),
          showItems(
            b,
            "#{",
            concat(concat(part(0), cat(b, keyConst(b, ": "))), cat(b, part(1))),
            "}",
          ),
        ),
      );
    }
    case "EqList": {
      return entry([] as WasmRep[], keyConst(b, "<List>"));
    }
    case "EqOpaque": {
      return entry([] as WasmRep[], [0]);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const showOrd = (r: WasmRec, b: WasmBnd, shows: Map<number, number>): number[] => {
  const num: (a: number) => number[] = (n: number) => concat([68], f64Bytes(n));
  const shifted: number[] = concat(concat(get(2), num(16)), [163, 156]);
  return concat(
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
                                      concat(concat(keyConst(b, "{ "), set(1)), ordGet(r, get(0))),
                                      set(2),
                                    ),
                                    [3, 64],
                                  ),
                                  get(2),
                                ),
                                shifted,
                              ),
                              num(16),
                            ),
                            [162, 161, 171],
                          ),
                          set(3),
                        ),
                        flat(
                          map((jf: [number, WasmRep]) => {
                            const [j, f] = jf;
                            return concat(
                              concat(
                                concat(
                                  concat(
                                    concat(
                                      concat(
                                        concat(concat(get(3), [65]), sleb(j + 1)),
                                        [70, 4, 64],
                                      ),
                                      get(1),
                                    ),
                                    cat(
                                      b,
                                      keyConst(
                                        b,
                                        `${_Option_unwrapOr("", _Array_get(j, r.labels))}: `,
                                      ),
                                    ),
                                  ),
                                  cat(b, showVal(b, shows, f, concat(get(0), structGet(r.idx, j)))),
                                ),
                                set(1),
                              ),
                              [11],
                            );
                          }, indexed(r.fields)),
                        ),
                      ),
                      shifted,
                    ),
                    tee(2),
                  ),
                  num(0),
                ),
                [100, 4, 64],
              ),
              get(1),
            ),
            cat(b, keyConst(b, ", ")),
          ),
          set(1),
        ),
        [12, 1, 11, 11],
      ),
      get(1),
    ),
    cat(b, keyConst(b, " }")),
  );
};
const showItems = (b: WasmBnd, open: string, item: number[], close: string): number[] =>
  concat(
    concat(
      concat(
        concat(keyConst(b, open), [33, 1]),
        eachIndex(
          concat(
            concat(
              concat(
                concat(
                  concat(concat(concat(get(3), [4, 64]), get(1)), cat(b, keyConst(b, ", "))),
                  [33, 1, 11],
                ),
                get(1),
              ),
              cat(b, item),
            ),
            [33, 1],
          ),
        ),
      ),
      get(1),
    ),
    cat(b, keyConst(b, close)),
  );
/**
 * The struct types that need a show function: each that the program shows,
 * and each that one reaches (ADR 0226).
 */
export const showTypes: <A, B>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    bases: Map<string, number>;
    dicts: boolean;
    payloadAt: Map<number, Ty[]>;
  } & B,
) => number[] = _curry(
  2,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      bases: Map<string, number>;
      dicts: boolean;
      payloadAt: Map<number, Ty[]>;
    } & B,
  ) =>
    _Array_dedupe(
      _Array_flatMap(
        (i: number) => eqReach(tys, i),
        _Array_dedupe(_Array_flatMap((t: Ty) => showRoot(t, tys), distinctTys(items))),
      ),
    ),
);
/**
 * The show function of each struct type. `shows` has their indices.
 */
export const showFns: <A>(
  ids: number[],
  tys: {
    names: Map<number, string>;
    arrs: Map<number, WasmArr>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & A,
  bnd: WasmBnd,
  shows: Map<number, number>,
  roots: Map<number, number>,
) => { name: string; sig: WasmFnTy; body: number[] }[] = _curry(
  5,
  <A>(
    ids: number[],
    tys: {
      names: Map<number, string>;
      arrs: Map<number, WasmArr>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & A,
    bnd: WasmBnd,
    shows: Map<number, number>,
    roots: Map<number, number>,
  ) =>
    map(
      (i: number) =>
        structFn(
          "__show",
          tys,
          i,
          concat(concat([96, 1], valType(RRef(i))), [1, 111]),
          showBody(eqShape(tys, i), bnd, shows, roots),
        ),
      ids,
    ),
);
