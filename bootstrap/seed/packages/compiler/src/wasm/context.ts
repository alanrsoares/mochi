import type { Expr } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmArrow, WasmCtor, WasmSig } from "./layout";

export type WasmFn = {
  name: string;
  index: number;
  sig: WasmSig;
  params: string[];
  body: Expr;
  exported: boolean;
  tys: Map<number, Ty>;
};
export type WasmLocal = { slot: number; rep: WasmRep };
/**
 * A top-level value: a mutable global, set by the start function in source
 * order (ADR 0178).
 */
export type WasmGlobal = {
  name: string;
  index: number;
  rep: WasmRep;
  body: Expr;
  tys: Map<number, Ty>;
  sp: SpanAt;
};
/**
 * A position in an extern's signature (ADR 0216): a value of one rep, a
 * unit (JS gets no argument, and the result is ignored), or a type
 * variable (any JS value, converted at each call by the rep it has there).
 */
export type WasmXPos = { _tag: "XRep"; rep: WasmRep } | { _tag: "XUnit" } | { _tag: "XAny" };
/**
 * An extern (ADR 0175): `call` is the 0x10 call of its import, or a
 * `struct.get`/`struct.set` on a record receiver (ADR 0216). `args` is the
 * code that converts each `XRep` argument to a JS value and `back` the code
 * that converts an `XRep` result back (ADR 0206). `field` is the label of a `get` or
 * `set` on a record that has a type variable, whose struct type is known at each call.
 */
export type WasmExtern = {
  call: number[];
  params: WasmXPos[];
  result: WasmXPos;
  args: number[][];
  back: number[];
  field: Option<string>;
};
/**
 * The closures of one function used as a value: partial application `k`
 * has struct type `envs[k]`, a subtype of `clos[k]`, and stub `first + k`.
 * `held` is the global with the closure of the function itself, when it has one.
 */
export type WasmPap = { first: number; envs: number[]; clos: number[]; held: Option<number> };
/**
 * A pattern variable: the code that loads its value from the scrutinee.
 */
export type WasmBind = { name: string; path: number[]; rep: WasmRep; slice: Option<WasmSlice> };
/**
 * An array pattern's rest: the elements from the i32 that `from` loads on, a
 * copy into a fresh array of type `arr`.
 */
export type WasmSlice = { from: number[]; arr: number };
/**
 * A pattern's tests, each an i32 to run in order, and its variables.
 */
export type WasmPlan = { checks: number[][]; binds: WasmBind[] };
/**
 * The innermost `loop`: its label depth, and its parameters' local slots and value types.
 */
export type WasmLoop = { label: number; slots: number[]; reps: WasmRep[] };
/**
 * `fns` resolves calls, `rt` the runtime helpers operators call, `ctors`
 * constructors and their patterns, `recs` record struct types by key,
 * `names` each struct type's variant name, record key or arrow key by index,
 * and `bases` the reverse, `arrows` arrow types by closure struct index,
 * `arrs` array types by index, `paps` the closures of each function used as
 * a value, and `tys` the function's span table. `failed`
 * names functions whose own diagnostic is already reported. `strs` maps
 * each string literal to its imported global and `imports` each imported
 * function to its index (ADR 0173), and `externs` each imported extern
 * (ADR 0175), `globals` each top-level value (ADR 0178), and `eqs` the
 * function that compares two values of a struct type (ADR 0179), `cmps` the
 * function that orders them (ADR 0193), `shows` the function that shows a
 * value of a struct type (ADR 0226), and `tojs` and `froms` the converters a `Task` result
 * crosses with (ADR 0215); `tojs` also boxes a struct into a mixed union
 * (ADR 0217). `depth` counts
 * enclosing labels for `br`; `tail` marks a value the function returns, and
 * `ret` is the function's result.
 */
export type WasmCtx = {
  fns: Map<string, WasmFn>;
  rt: Map<string, WasmFn>;
  ctors: Map<string, WasmCtor>;
  byBase: Map<number, WasmCtor[]>;
  recs: Map<string, WasmRec>;
  names: Map<number, string>;
  bases: Map<string, number>;
  arrows: Map<number, WasmArrow>;
  arrs: Map<number, WasmArr>;
  paps: Map<string, WasmPap>;
  tys: Map<number, Ty>;
  failed: Set<string>;
  strs: Map<string, number>;
  imports: Map<string, number>;
  externs: Map<string, WasmExtern>;
  globals: Map<string, WasmGlobal>;
  eqs: Map<number, number>;
  cmps: Map<number, number>;
  shows: Map<number, number>;
  tojs: Map<number, number>;
  froms: Map<number, number>;
  scope: Map<string, WasmLocal>;
  base: number;
  depth: number;
  loopAt: Option<WasmLoop>;
  tail: boolean;
  ret: WasmRep;
};
/**
 * One expression's code, its value type, and every `let` local allocated so far.
 */
export type WasmGen = { code: number[]; rep: WasmRep; extra: WasmRep[] };
export type WasmSeq = { codes: number[][]; reps: WasmRep[]; extra: WasmRep[] };
export type WasmInline = { _tag: "InlineOp"; op: string } | { _tag: "InlineCall"; to: string };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_some,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Option_flatMap,
  _Option_map,
  _Option_orElse,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Str_split,
  _Str_startsWith,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _own,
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
  _pRead,
  _pSame,
  _pTrieOf,
  _setAdd,
  _tuple,
  add,
  concat,
  eq,
  length,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { spanKey } from "../ast/spans";
import { freeRefs } from "../ast/names";
import * as Types from "../infer/types";
import * as Code from "./code";
import * as Layout from "./layout";
import { RRef, RNever, isRef, uleb, indexed, errsOf, structGet } from "./code";
import { repOf, isColl } from "./keys";

export const XRep = (rep: WasmRep): WasmXPos => ({ _tag: "XRep", rep });
export const XUnit: WasmXPos = { _tag: "XUnit" };
export const XAny: WasmXPos = { _tag: "XAny" };

export const globalGet: (g: WasmGlobal) => number[] = (g: WasmGlobal) =>
  concat(concat([35], uleb(g.index)), isRef(g.rep) ? [212] : ([] as number[]));
const arrOf$ = (ctx: WasmCtx, rep: WasmRep): Option<WasmArr> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Map_get(i, ctx.arrs);
    }
    default: {
      return None as Option<WasmArr>;
    }
  }
};
export const arrOf: _Curry<[ctx: WasmCtx, rep: WasmRep], Option<WasmArr>> = _curry(2, arrOf$);
const arrAt$ = (ctx: WasmCtx, sp: SpanAt): Option<WasmArr> =>
  _Option_flatMap(
    (r: WasmRep) =>
      _Option_orElse(
        _Option_flatMap(
          (f: WasmRep) => arrOf$(ctx, f),
          _Option_flatMap((c: WasmRec) => _Array_head(c.fields), collOf$(ctx, r)),
        ),
        arrOf$(ctx, r),
      ),
    _Option_flatMap((t: Ty) => repOf(t, ctx.bases), _Map_get(spanKey(sp), ctx.tys)),
  );
export const arrAt: _Curry<[ctx: WasmCtx, sp: SpanAt], Option<WasmArr>> = _curry(2, arrAt$);
const collOf$ = (ctx: WasmCtx, rep: WasmRep): Option<WasmRec> =>
  _Option_flatMap(
    (r: WasmRec) => (isColl(r) ? (Some(r) as Option<WasmRec>) : (None as Option<WasmRec>)),
    recOf$(ctx, rep),
  );
export const collOf: _Curry<[ctx: WasmCtx, rep: WasmRep], Option<WasmRec>> = _curry(2, collOf$);
const strConst$ = (ctx: WasmCtx, v: string): Option<number[]> =>
  _Option_map((g: number) => concat([35], uleb(g)), _Map_get(v, ctx.strs));
export const strConst: _Curry<[ctx: WasmCtx, v: string], Option<number[]>> = _curry(2, strConst$);
const ctorAt$ = (ctx: WasmCtx, name: string, rep: WasmRep): Option<WasmCtor> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: b } = $match;
      const $match$ = _Option_flatMap(
        (k: string) => _Map_get(`${name}@${k}`, ctx.ctors),
        _Map_get(b, ctx.names),
      );
      switch ($match$._tag) {
        case "Some": {
          const { value: c } = $match$;
          return Some(c) as Option<WasmCtor>;
        }
        case "None": {
          const $match$$ = _Map_get(name, ctx.ctors);
          if ($match$$._tag === "Some") {
            const { value: c } = $match$$;
            if (c.base === b) {
              return Some(c) as Option<WasmCtor>;
            }
          }
          return None as Option<WasmCtor>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return None as Option<WasmCtor>;
    }
  }
};
export const ctorAt: _Curry<[ctx: WasmCtx, name: string, rep: WasmRep], Option<WasmCtor>> = _curry(
  3,
  ctorAt$,
);
const repAt$ = (ctx: WasmCtx, sp: SpanAt): WasmRep =>
  _Option_unwrapOr(
    RNever as WasmRep,
    _Option_flatMap((t: Ty) => repOf(t, ctx.bases), _Map_get(spanKey(sp), ctx.tys)),
  );
export const repAt: _Curry<[ctx: WasmCtx, sp: SpanAt], WasmRep> = _curry(2, repAt$);
const callOp$ = (ctx: WasmCtx, f: WasmFn): number[] =>
  concat([tailTo$(ctx, f.sig.result) ? 18 : 16], uleb(f.index));
export const callOp: _Curry<[ctx: WasmCtx, f: WasmFn], number[]> = _curry(2, callOp$);
const tailTo$ = (ctx: WasmCtx, rep: WasmRep): boolean =>
  ctx.tail && (eq(rep, ctx.ret) || rep._tag === "RNever");
export const tailTo: _Curry<[ctx: WasmCtx, rep: WasmRep], boolean> = _curry(2, tailTo$);
export const InlineOp = (op: string): WasmInline => ({ _tag: "InlineOp", op });
export const InlineCall = (to: string): WasmInline => ({ _tag: "InlineCall", to });
export const helperStem: (name: string) => string = (name: string) =>
  _Str_startsWith("__wasm_", name)
    ? _Option_unwrapOr(name, _Array_head(_Str_split("#", name)))
    : name;
export const collRoots: (fns: WasmFn[]) => Map<number, number> = (fns: WasmFn[]) => {
  const pick: (a: string[]) => [number, number][] = (stems: string[]) =>
    _Array_flatMap((f: WasmFn) => {
      const $match = f.sig.params;
      if ($match.length === 1 && $match[0]._tag === "RRef") {
        const [{ base: i }] = $match as [Extract<WasmRep[][number], { _tag: "RRef" }>];
        if (_Array_contains(helperStem(f.name), stems)) {
          return [_tuple(i, f.index)];
        }
      }
      return [] as [number, number][];
    }, fns);
  return _Map_fromEntries(
    concat(
      pick(["__wasm_setRoot", "__wasm_mapRoot"]),
      pick(["__wasm_setDense", "__wasm_mapDense"]),
    ),
  );
};
const rootCall$ = (roots: Map<number, number>, i: number): number[] => {
  const $match = _Map_get(i, roots);
  switch ($match._tag) {
    case "Some": {
      const { value: f } = $match;
      return concat([16], uleb(f));
    }
    case "None": {
      return [] as number[];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const rootCall: _Curry<[roots: Map<number, number>, i: number], number[]> = _curry(
  2,
  rootCall$,
);
export const inlineCalls = new Map([
  ["__wasm_add", _tuple(2, InlineOp("add"))],
  ["__wasm_sub", _tuple(2, InlineOp("sub"))],
  ["__wasm_mul", _tuple(2, InlineOp("mul"))],
  ["__wasm_div", _tuple(2, InlineOp("div"))],
  ["__wasm_mod", _tuple(2, InlineOp("mod"))],
  ["__wasm_ltv", _tuple(2, InlineOp("lt"))],
  ["__wasm_gt", _tuple(2, InlineOp("gt"))],
  ["__wasm_lte", _tuple(2, InlineOp("lte"))],
  ["__wasm_gte", _tuple(2, InlineOp("gte"))],
  ["__wasm_eqv", _tuple(2, InlineOp("eq"))],
  ["__wasm_concatv", _tuple(2, InlineOp("concat"))],
  ["__wasm_negate", _tuple(1, InlineOp("negate"))],
  ["__wasm_not", _tuple(1, InlineOp("not"))],
  ["__wasm_sqrt", _tuple(1, InlineCall("__wasm_fsqrt"))],
  ["__wasm_min", _tuple(2, InlineCall("__wasm_fmin"))],
  ["__wasm_max", _tuple(2, InlineCall("__wasm_fmax"))],
  ["__wasm_pow", _tuple(2, InlineCall("__wasm_fpow"))],
  ["__wasm_hypot", _tuple(2, InlineCall("__wasm_fhypot"))],
  ["__wasm_sin", _tuple(1, InlineCall("__wasm_fsin"))],
  ["__wasm_cos", _tuple(1, InlineCall("__wasm_fcos"))],
  ["__wasm_atan", _tuple(2, InlineCall("__wasm_fatan"))],
  ["__wasm_exp", _tuple(1, InlineCall("__wasm_fexp"))],
  ["__wasm_abs", _tuple(1, InlineCall("prelude:abs"))],
  ["__wasm_floor", _tuple(1, InlineCall("prelude:floor"))],
  ["__wasm_ceil", _tuple(1, InlineCall("prelude:ceil"))],
  ["__wasm_compare", _tuple(2, InlineCall("prelude:compare"))],
]);
const recOf$ = (ctx: WasmCtx, rep: WasmRep): Option<WasmRec> => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return _Option_flatMap((k: string) => _Map_get(k, ctx.recs), _Map_get(i, ctx.names));
    }
    default: {
      return None as Option<WasmRec>;
    }
  }
};
export const recOf: _Curry<[ctx: WasmCtx, rep: WasmRep], Option<WasmRec>> = _curry(2, recOf$);
const fieldOf$ = (r: WasmRec, label: string): Option<[number, WasmRep]> =>
  _Option_flatMap(
    (il: [number, string]) => {
      const [j, ,] = il;
      return _Option_map((rep: WasmRep) => _tuple(j, rep), _Array_get(j, r.fields));
    },
    _Array_find((il: [number, string]) => {
      const [, l] = il;
      return l === label;
    }, indexed(r.labels)),
  );
export const fieldOf: _Curry<[r: WasmRec, label: string], Option<[number, WasmRep]>> = _curry(
  2,
  fieldOf$,
);
export const maxOrd = 13;
const ordGet$ = (r: WasmRec, code: number[]): number[] =>
  r.ord ? concat(code, structGet(r.idx, length(r.fields))) : ([] as number[]);
export const ordGet: _Curry<[r: WasmRec, code: number[]], number[]> = _curry(2, ordGet$);
export const allOk: <A, B>(rs: Result<A, B[]>[]) => Result<A[], B[]> = <A, B>(
  rs: Result<A, B[]>[],
) => {
  const $match = _Array_flatMap(errsOf, rs);
  if ($match.length === 0) {
    return Ok(
      _Array_flatMap((r: Result<A, B[]>) => {
        const $match$ = r;
        switch ($match$._tag) {
          case "Ok": {
            const { value: x } = $match$;
            return [x];
          }
          case "Err": {
            return [] as A[];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, rs),
    ) as Result<A[], B[]>;
  }
  {
    const errs = $match;
    return Err(errs) as Result<A[], B[]>;
  }
};
export const andAll: (cs: number[][]) => number[] = (cs: number[][]) => {
  const $match = cs;
  if ($match.length === 0) {
    return [65, 1];
  }
  if ($match.length === 1) {
    const [c] = $match;
    return c;
  }
  if ($match.length >= 1) {
    const [c, ...rest] = $match;
    return concat(concat(concat(c, [4, 127]), andAll(rest)), [5, 65, 0, 11]);
  }
  throw new Error("non-exhaustive match");
};
const calls$ = (name: string, e: Expr): boolean =>
  _Array_some(
    (r: [string, SpanAt]) => {
      const [n, ,] = r;
      return n === name;
    },
    freeRefs(e, new Set<string>()),
  );
export const calls: _Curry<[name: string, e: Expr], boolean> = _curry(2, calls$);
const pipeCall$ = (left: Expr, right: Expr, fast: boolean, sp: SpanAt): Expr => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn, args, origin } = $match;
      return Ast.ECall(fn, fast ? concat([left], args) : concat(args, [left]), origin, sp);
    }
    default: {
      return Ast.ECall(right, [left], None as Option<string>, sp);
    }
  }
};
export const pipeCall: _Curry<[left: Expr, right: Expr, fast: boolean, sp: SpanAt], Expr> = _curry(
  4,
  pipeCall$,
);
