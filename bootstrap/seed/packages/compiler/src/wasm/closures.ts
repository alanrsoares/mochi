import type { Expr } from "../ast/ast";
import type { Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { WasmFnTy, WasmRep } from "./code";
import type { WasmArrow } from "./layout";
import type { WasmFn, WasmPap } from "./context";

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
  _Array_get,
  _Array_sortBy,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Option_exists,
  _Option_flatMap,
  _Option_mapOr,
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
  _tuple,
  compare,
  concat,
  filter,
  length,
  map,
  negate,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { children } from "../ast/walk";
import { exprSpan } from "../ast/spans";
import * as Schemes from "../infer/schemes";
import * as Layout from "./layout";
import * as Context from "./context";
import {
  RRef,
  unsupportedAt,
  valType,
  uleb,
  vec,
  indexed,
  structNew,
  structGet,
  refCast,
  entry,
  upTo,
  TyIndex,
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
const stubBody = (s: WasmStub, next: Option<WasmStub>): number[] => {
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
const uses: (e: Expr) => [string, number][] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name }) => [_tuple(name, -1)])(_v)
      : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
        ? (({ fn: { name }, args }) =>
            concat([_tuple(name, length(args))], _Array_flatMap(uses, args)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
        : _v._tag === "EPipe" && _v.right._tag === "ERef"
          ? (({ left, right: { name } }) => concat([_tuple(name, 1)], uses(left)))(
              _v as Extract<Expr, { _tag: "EPipe" }> & {
                right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
              },
            )
          : _v._tag === "EPipe" &&
              _v.right._tag === "ECall" &&
              _v.right.fn._tag === "ERef" &&
              _v.right.origin._tag === "None"
            ? (({
                left,
                right: {
                  fn: { name },
                  args,
                },
              }) =>
                concat(
                  concat([_tuple(name, length(args) + 1)], uses(left)),
                  _Array_flatMap(uses, args),
                ))(
                _v as Extract<Expr, { _tag: "EPipe" }> & {
                  right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
                    fn: Extract<
                      Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
                      { _tag: "ERef" }
                    >;
                    origin: Extract<
                      Extract<
                        Extract<Expr, { _tag: "EPipe" }>["right"],
                        { _tag: "ECall" }
                      >["origin"],
                      { _tag: "None" }
                    >;
                  };
                },
              )
            : _Array_flatMap(uses, children(e)))(e);
/**
 * The stubs of every function that a body in `fns` or an expression in `values`
 * uses as a value, from struct type `envBase` and function index `stubBase` on,
 * or a diagnostic for a function whose remaining arrows are outside the slice.
 */
export const stubsOf: <A>(
  fns: WasmFn[],
  values: Expr[],
  env: Map<string, Scheme>,
  tys: {
    repSeen: (a: Ty) => Option<WasmRep>;
    bases: Map<string, number>;
    arrows: Map<number, WasmArrow>;
  } & A,
  envBase: number,
  stubBase: number,
) => { stubs: WasmStub[]; errs: HookErr[] } = _curry(
  6,
  <A>(
    fns: WasmFn[],
    values: Expr[],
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
      _Array_sortBy(
        (u: [string, number]) => (([, k]: [string, number]) => negate(k))(u),
        _Array_flatMap(
          uses,
          concat(
            map((f: WasmFn) => f.body, fns),
            values,
          ),
        ),
      ),
    );
    return reduce(
      _curry(2, (acc: { stubs: WasmStub[]; errs: HookErr[] }, f: WasmFn) => {
        const n: number = length(f.sig.params);
        const found: Option<WasmArrow[]> = _Option_flatMap(
          (sc: Scheme) => arrowsOf(sc.ty, n, tys),
          _Map_get(f.name, env),
        );
        const $match = found;
        switch ($match._tag) {
          case "Some": {
            const { value: arrows } = $match;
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
          }
          case "None": {
            return {
              ...acc,
              errs: concat(acc.errs, unsupportedAt(`'${f.name}' as a value`, exprSpan(f.body))),
            };
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }),
      { stubs: [] as WasmStub[], errs: [] as HookErr[] },
      filter(
        (f: WasmFn) =>
          _Option_exists((k: number) => k < length(f.sig.params), _Map_get(f.name, fewest)),
        fns,
      ),
    );
  },
);
/**
 * The definition of each stub.
 */
export const stubFns: (stubs: WasmStub[]) => { name: string; sig: WasmFnTy; body: number[] }[] = (
  stubs: WasmStub[],
) =>
  map(
    (is: [number, WasmStub]) =>
      (([i, st]: [number, WasmStub]) => ({
        name: st.name,
        sig: TyIndex(st.arrow.code),
        body: stubBody(
          st,
          _Option_flatMap(
            (n: WasmStub) =>
              n.f.name === st.f.name ? (Some(n) as Option<WasmStub>) : (None as Option<WasmStub>),
            _Array_get(i + 1, stubs),
          ),
        ),
      }))(is),
    indexed(stubs),
  );
const papsOf$ = (stubs: WasmStub[], first: number): Map<string, WasmPap> =>
  _Map_fromEntries(
    map(
      (st: WasmStub) => {
        const own: WasmStub[] = _Array_flatMap(
          (k: number) =>
            _Option_mapOr(
              [] as WasmStub[],
              (x: WasmStub) => [x],
              _Array_get(st.index - first + k, stubs),
            ),
          upTo(length(st.f.sig.params)),
        );
        return _tuple(st.f.name, {
          first: st.index,
          envs: map((x: WasmStub) => x.env, own),
          clos: map((x: WasmStub) => x.arrow.clo, own),
        });
      },
      filter((st: WasmStub) => st.k === 0, stubs),
    ),
  );
/**
 * Each function used as a value, with its closure types. A function's stubs
 * are next to each other, one per parameter, and the first of all stubs is
 * function `first`.
 */
export const papsOf: _Curry<[stubs: WasmStub[], first: number], Map<string, WasmPap>> = _curry(
  2,
  papsOf$,
);
