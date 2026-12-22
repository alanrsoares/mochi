import type { Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";
import type { WasmRep } from "./code";
import type { WasmArrow } from "./layout";
import type { WasmFn } from "./context";

/**
 * One partial application of `f` to its first `k` arguments (ADR 0168): the
 * struct type (a final subtype of the remaining arrow's closure struct that
 * adds those arguments), and the stub that takes argument `k + 1`.
 */
export type WasmStub = {
  name: string;
  index: number;
  f: WasmFn;
  k: number;
  env: number;
  arrow: WasmArrow;
};

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_sortBy,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Option_exists,
  _Option_flatMap,
  _Option_match,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _keyOf,
  _list,
  compare,
  concat,
  filter,
  length,
  map,
  negate,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Schemes from "../infer/schemes";
import * as Layout from "./layout";
import * as Context from "./context";
import { exprSpan } from "../infer/infer";
import {
  RRef,
  entry,
  indexed,
  refCast,
  structGet,
  structNew,
  uleb,
  unsupportedAt,
  upTo,
  valType,
  vec,
} from "./code";
import { arrowsOf } from "./layout";

export const envType: (s: WasmStub) => number[] = (s: WasmStub) =>
  concat(
    concat(concat([79, 1], uleb(s.arrow.clo)), [95]),
    vec(
      concat(
        [concat(valType(RRef(s.arrow.code)), [0])],
        map((r: WasmRep) => concat(valType(r), [0]), _Array_take(s.k, s.f.sig.params)),
      ),
    ),
  );
const stubBody$ = (s: WasmStub, next: Option<WasmStub>): number[] => {
  const cast: number[] =
    s.k === 0 ? ([] as number[]) : concat(concat([32, 0], refCast(s.env)), [33, 2]);
  const loads: number[] = _Array_flatMap(
    (i: number) => concat([32, 2], structGet(s.env, i + 1)),
    upTo(s.k),
  );
  return entry(
    s.k === 0 ? ([] as WasmRep[]) : [RRef(s.env)],
    _Option_match(
      next,
      () => concat(concat(concat(cast, loads), [32, 1, 18]), uleb(s.f.index)),
      (n) =>
        concat(
          concat(concat(concat(concat(cast, [210]), uleb(n.index)), loads), [32, 1]),
          structNew(n.env),
        ),
    ),
  );
};
export const stubBody: _Curry<[s: WasmStub, next: Option<WasmStub>], number[]> = _curry(
  2,
  stubBody$,
);
export const stubsOf: <A>(
  fns: WasmFn[],
  used: [string, number][],
  env: Map<string, Scheme>,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
  envBase: number,
  stubBase: number,
) => { stubs: WasmStub[]; errs: PErr[] } = _curry(
  6,
  <A>(
    fns: WasmFn[],
    used: [string, number][],
    env: Map<string, Scheme>,
    tys: {
      repSeen: (a: Ty) => Option<WasmRep>;
      bases: Map<string, number>;
      arrows: Map<number, WasmArrow>;
    } & A,
    envBase: number,
    stubBase: number,
  ) => {
    const fewest: Map<string, number> = _Map_fromEntries(
      _Array_sortBy((u: [string, number]) => (([, k]: [string, number]) => negate(k))(u), used),
    );
    return reduce(
      _curry(2, (acc: { stubs: WasmStub[]; errs: PErr[] }, f: WasmFn) => {
        const n: number = length(f.sig.params);
        const found: Option<WasmArrow[]> = _Option_flatMap(
          (sc: Scheme) => arrowsOf(sc.ty, n, tys),
          _Map_get(f.name, env),
        );
        return _Option_match(
          found,
          () => ({
            ...acc,
            errs: concat(acc.errs, unsupportedAt(`'${f.name}' as a value`, exprSpan(f.body))),
          }),
          (arrows) => {
            const at: number = length(acc.stubs);
            return {
              ...acc,
              stubs: concat(
                acc.stubs,
                map(
                  (ka: [number, WasmArrow]) =>
                    (([k, arrow]: [number, WasmArrow]) => ({
                      name: `${f.name}#pap${show(k)}`,
                      index: stubBase + at + k,
                      f: f,
                      k: k,
                      env: envBase + at + k,
                      arrow: arrow,
                    }))(ka),
                  indexed(arrows),
                ),
              ),
            };
          },
        );
      }),
      { stubs: [] as WasmStub[], errs: [] as PErr[] },
      filter(
        (f: WasmFn) =>
          _Option_exists((k: number) => k < length(f.sig.params), _Map_get(f.name, fewest)),
        fns,
      ),
    );
  },
);
