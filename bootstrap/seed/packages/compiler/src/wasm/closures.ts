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
 * adds those arguments), and the stub that takes argument `k + 1`. `held` is
 * whether one closure serves every use of `f` as a value (ADR 0296).
 */
export type WasmStub = {
  name: string;
  index: number;
  f: WasmFn;
  k: number;
  env: number;
  arrow: WasmArrow;
  held: boolean;
};

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_get,
  _Array_sortBy,
  _Array_take,
  _Map_fromEntries,
  _Map_get,
  _Option_exists,
  _Option_flatMap,
  _Option_mapOr,
  _Option_match,
  _Str_contains,
  _curry,
  _pushAll,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  negate,
  show,
} from "@mochi-lang/compiler/runtime";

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
const uses: (e: Expr) => [string, number][] = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    return [_tuple(name, -1)];
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: { name },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return concat([_tuple(name, length(args))], _Array_flatMap(uses, args));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ERef"
  ) {
    const {
      left,
      right: { name },
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
    };
    return concat([_tuple(name, 1)], uses(left));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall" &&
    typeof $match.right.fn === "object" &&
    $match.right.fn._tag === "ERef" &&
    typeof $match.right.origin === "object" &&
    $match.right.origin._tag === "None"
  ) {
    const {
      left,
      right: {
        fn: { name },
        args,
      },
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
        fn: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
          { _tag: "ERef" }
        >;
        origin: Extract<
          Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["origin"],
          { _tag: "None" }
        >;
      };
    };
    return concat(concat([_tuple(name, length(args) + 1)], uses(left)), _Array_flatMap(uses, args));
  }
  return _Array_flatMap(uses, children(e));
};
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
        (u: [string, number]) => {
          const [, k] = u;
          return negate(k);
        },
        _Array_flatMap(
          uses,
          concat(
            map((f: WasmFn) => f.body, fns),
            values,
          ),
        ),
      ),
    );
    return filter(
      (f: WasmFn) =>
        _Option_exists((k: number) => k < length(f.sig.params), _Map_get(f.name, fewest)),
      fns,
    ).reduce(
      (acc: { stubs: WasmStub[]; errs: HookErr[] }, f: WasmFn) => {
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
              stubs: _pushAll(
                acc.stubs,
                map((ka: [number, WasmArrow]) => {
                  const [k, arrow] = ka;
                  return {
                    name: `${f.name}#pap${show(k)}`,
                    index: stubBase + at + k,
                    f: f,
                    k: k,
                    env: envBase + at + k,
                    arrow: arrow,
                    held:
                      k === 0 &&
                      eq(_Map_get(f.name, fewest), Some(-1) as Option<number>) &&
                      !_Str_contains("#lam", f.name),
                  };
                }, indexed(arrows)),
              ),
            };
          }
          case "None": {
            return {
              ...acc,
              errs: _pushAll(acc.errs, unsupportedAt(`'${f.name}' as a value`, exprSpan(f.body))),
            };
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
      { stubs: [] as WasmStub[], errs: [] as HookErr[] },
    );
  },
);
/**
 * The definition of each stub.
 */
export const stubFns: (stubs: WasmStub[]) => { name: string; sig: WasmFnTy; body: number[] }[] = (
  stubs: WasmStub[],
) =>
  map((is: [number, WasmStub]) => {
    const [i, st] = is;
    return {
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
    };
  }, indexed(stubs));
/**
 * The functions whose name has one closure. JS compares a listener by identity, and a
 * name is the same function at each use. A lifted lambda is a new one at each run.
 */
export const heldStubs: (stubs: WasmStub[]) => WasmStub[] = (stubs: WasmStub[]) =>
  filter((s: WasmStub) => s.held, stubs);
/**
 * Such a closure as a constant global: its type, not null, and 0xD2 ref.func in
 * a new struct.
 */
export const heldGlobal: (s: WasmStub) => { ty: number[]; init: number[] } = (s: WasmStub) => ({
  ty: valType(RRef(s.env)),
  init: concat(concat([210], uleb(s.index)), structNew(s.env)),
});
const papsOf$ = (stubs: WasmStub[], first: number, firstHeld: number): Map<string, WasmPap> => {
  const heldAt: Map<string, number> = _Map_fromEntries(
    map(
      (js: [number, WasmStub]) => {
        const [j, s] = js;
        return _tuple(s.f.name, firstHeld + j);
      },
      indexed(heldStubs(stubs)),
    ),
  );
  return _Map_fromEntries(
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
          held: _Map_get(st.f.name, heldAt),
        });
      },
      filter((st: WasmStub) => st.k === 0, stubs),
    ),
  );
};
/**
 * Each function used as a value, with its closure types. A function's stubs
 * are next to each other, one per parameter, and the first of all stubs is
 * function `first`. The globals of `heldStubs` start at `firstHeld`.
 */
export const papsOf: _Curry<
  [stubs: WasmStub[], first: number, firstHeld: number],
  Map<string, WasmPap>
> = _curry(3, papsOf$);
