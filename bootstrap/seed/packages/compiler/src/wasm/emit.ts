import type {
  Ctor,
  CtorField,
  Expr,
  LamParam,
  LoopParam,
  MatchArm,
  Pattern,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";

/**
 * A wasm value type in the slice: f64 for `number`, i32 for `bool`, and
 * `(ref $base)` for a variant, by its base struct's type index. `RNever` is a
 * `recur`, which branches away and leaves no value.
 */
export type WasmRep =
  | { _tag: "RF64" }
  | { _tag: "RI32" }
  | { _tag: "RRef"; base: number }
  | { _tag: "RNever" };
export type WasmSig = { params: WasmRep[]; result: WasmRep };
export type WasmFn = {
  name: string;
  index: number;
  sig: WasmSig;
  params: string[];
  body: Expr;
  exported: boolean;
};
export type WasmLocal = { slot: number; rep: WasmRep };
/**
 * A constructor's struct subtype: its tag (its index in the variant), its
 * type index, its variant's base type index and constructor count, and its
 * payload's value types.
 */
export type WasmCtor = {
  tag: number;
  idx: number;
  base: number;
  siblings: number;
  fields: WasmRep[];
};
/**
 * A pattern variable: the code that loads its value from the scrutinee.
 */
export type WasmBind = { name: string; path: number[]; rep: WasmRep };
/**
 * A pattern's tests, each an i32 to run in order, and its variables.
 */
export type WasmPlan = { checks: number[][]; binds: WasmBind[] };
/**
 * The innermost `loop`: its label depth and its parameters' local slots.
 */
export type WasmLoop = { label: number; slots: number[] };
/**
 * `fns` resolves calls, `rt` the runtime helpers operators call, `ctors`
 * constructors and their patterns. `failed`
 * names functions whose own diagnostic is already reported. `depth` counts
 * enclosing labels for `br`; `tail` marks a value the function returns.
 */
export type WasmCtx = {
  fns: Map<string, WasmFn>;
  rt: Map<string, WasmFn>;
  ctors: Map<string, WasmCtor>;
  failed: Set<string>;
  scope: Map<string, WasmLocal>;
  base: number;
  depth: number;
  loopAt: Option<WasmLoop>;
  tail: boolean;
};
/**
 * One expression's code, its value type, and every `let` local allocated so far.
 */
export type WasmGen = { code: number[]; rep: WasmRep; extra: WasmRep[] };
export type WasmSeq = { codes: number[][]; reps: WasmRep[]; extra: WasmRep[] };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_reverse,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_set,
  _Option_flatMap,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Result_match,
  _Set_fromArray,
  _Set_has,
  _Str_chars,
  _Str_codeAt,
  _curry,
  _done,
  _keyOf,
  _list,
  _recur,
  _setAdd,
  _tuple,
  abs,
  add,
  concat,
  div,
  eq,
  filter,
  floor,
  gt,
  gte,
  length,
  lt,
  map,
  mod,
  mul,
  not,
  reduce,
  sub,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import { exprSpan } from "../infer/infer";
import { widenLits } from "../infer/schemes";
import * as Schemes from "../infer/schemes";
export const RF64: WasmRep = { _tag: "RF64" };
export const RI32: WasmRep = { _tag: "RI32" };
export const RRef = (base: number): WasmRep => ({ _tag: "RRef", base });
export const RNever: WasmRep = { _tag: "RNever" };

const unsupportedAt = (what: string, sp: SpanAt): PErr[] => [
  { message: `wasm: unsupported ${what}`, start: sp.start, end: sp.end },
];
const unsupported: <A>(what: string, sp: SpanAt) => Result<A, PErr[]> = _curry(
  2,
  <A>(what: string, sp: SpanAt) => Err(unsupportedAt(what, sp)) as Result<A, PErr[]>,
);
/**
 * Signed LEB128 of a non-negative integer, for `i32.const` and heap types.
 */
export const sleb: (n: number) => number[] = (n: number) => {
  let rest: number = n;
  let acc: number[] = [] as number[];
  while (true) {
    if (rest < 64) {
      return concat(acc, [rest]);
    } else {
      {
        const $recur0: number = floor(rest / 128);
        const $recur1: number[] = concat(acc, [mod(rest, 128) + 128]);
        rest = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
const valType: (r: WasmRep) => number[] = (r: WasmRep) => {
  const $match = r;
  switch ($match._tag) {
    case "RF64": {
      return [124];
    }
    case "RI32": {
      return [127];
    }
    case "RRef": {
      const { base } = $match;
      return concat([100], sleb(base));
    }
    case "RNever": {
      return [127];
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const orF64: (r: WasmRep) => WasmRep = (r: WasmRep) =>
  r._tag === "RNever" ? (RF64 as WasmRep) : r;
const isRef: (r: WasmRep) => boolean = (r: WasmRep) => {
  const $match = r;
  switch ($match._tag) {
    case "RRef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const join$ = (a: WasmRep, b: WasmRep): WasmRep => (a._tag === "RNever" ? b : a);
const join: _Curry<[a: WasmRep, b: WasmRep], WasmRep> = _curry(2, join$);
const block = (op: number, rep: WasmRep, body: number[]): number[] =>
  rep._tag === "RNever"
    ? concat(concat([op, 64], body), [11, 0])
    : concat(concat(concat([op], valType(rep)), body), [11]);
/**
 * Unsigned LEB128, for sizes, counts and indices.
 */
export const uleb: (n: number) => number[] = (n: number) => {
  let rest: number = n;
  let acc: number[] = [] as number[];
  while (true) {
    if (rest < 128) {
      return concat(acc, [rest]);
    } else {
      {
        const $recur0: number = floor(rest / 128);
        const $recur1: number[] = concat(acc, [mod(rest, 128) + 128]);
        rest = $recur0;
        acc = $recur1;
        continue;
      }
    }
  }
};
const byteScales: number[] = [1, 256, 65536, 16777216, 4294967296, 1099511627776];
const two48: number = 281474976710656;
const two52: number = 4503599627370496;
const infinity: number = 1 / 0;
const expFrac: (a: number) => [number, number] = (a: number) =>
  (([m, e]: [number, number]) =>
    m < 1 ? _tuple(0, m * two52) : _tuple(e + 1023, (m - 1) * two52))(
    (() => {
      let m: number = a;
      let e: number = 0;
      while (true) {
        if (m >= 2) {
          {
            const $recur0: number = m / 2;
            const $recur1: number = e + 1;
            m = $recur0;
            e = $recur1;
            continue;
          }
        } else {
          if (m < 1 && e > -1022) {
            {
              const $recur0: number = m * 2;
              const $recur1: number = e - 1;
              m = $recur0;
              e = $recur1;
              continue;
            }
          } else {
            return _tuple(m, e);
          }
        }
      }
    })(),
  );
/**
 * IEEE 754 binary64, little-endian, as `f64.const` stores it. NaN encodes as
 * the canonical quiet NaN; `-0` keeps its sign.
 */
export const f64Bytes: (x: number) => number[] = (x: number) => {
  const neg: boolean = x < 0 || (x === 0 && 1 / x < 0);
  const a: number = abs(x);
  return (([biased, frac]: [number, number]) =>
    concat(
      map((s: number) => mod(floor(frac / s), 256), byteScales),
      [mod(floor(frac / two48), 16) + mod(biased, 16) * 16, floor(biased / 16) + (neg ? 128 : 0)],
    ))(
    !eq(x, x)
      ? _tuple(2047, 2251799813685248)
      : eq(a, infinity)
        ? _tuple(2047, 0)
        : a === 0
          ? _tuple(0, 0)
          : expFrac(a),
  );
};
const nameBytes: (s: string) => number[] = (s: string) => {
  const units: number[] = map((c: string) => _Option_unwrapOr(0, _Str_codeAt(0, c)), _Str_chars(s));
  return concat(uleb(length(units)), units);
};
const flat: <A>(chunks: A[][]) => A[] = <A>(chunks: A[][]) => _Array_flatMap((c: A[]) => c, chunks);
const vec: (items: number[][]) => number[] = (items: number[][]) =>
  concat(uleb(length(items)), flat(items));
const section = (id: number, content: number[]): number[] =>
  concat(concat([id], uleb(length(content))), content);
const repOf = (ty: Ty, bases: Map<string, number>): Option<WasmRep> =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? (Some(RI32 as WasmRep) as Option<WasmRep>)
        : _v._tag === "TyCon" && _v.args.length === 0
          ? (({ name }) => _Option_map((b: number) => RRef(b), _Map_get(name, bases)))(
              _v as Extract<Ty, { _tag: "TyCon" }>,
            )
          : (None as Option<WasmRep>))(widenLits(ty));
const sigOf = (ty: Ty, arity: number, bases: Map<string, number>): Option<WasmSig> =>
  arity === 0
    ? _Option_map(
        (result: WasmRep) => ({ params: [] as WasmRep[], result: result }),
        repOf(ty, bases),
      )
    : ((_v) =>
        _v._tag === "TyFn"
          ? (({ from, to }) =>
              _Option_flatMap(
                (r: WasmRep) =>
                  _Option_map(
                    (s: WasmSig) => ({ ...s, params: concat([r], s.params) }),
                    sigOf(to, arity - 1, bases),
                  ),
                repOf(from, bases),
              ))(_v)
          : (None as Option<WasmSig>))(ty);
const indexed: <A>(xs: A[]) => [number, A][] = <A>(xs: A[]) => {
  let i: number = 0;
  let acc = [] as [number, A][];
  while (true) {
    {
      const $loopMatch = _Array_get(i, xs);
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        {
          const $recur0: number = i + 1;
          const $recur1 = concat(acc, [_tuple(i, x)]);
          i = $recur0;
          acc = $recur1;
          continue;
        }
      }
      if ($loopMatch._tag === "None") {
        return acc;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const fieldRep = (te: TypeExpr, bases: Map<string, number>): Option<WasmRep> =>
  ((_v) =>
    _v._tag === "TyName" && _v.name === "number"
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v._tag === "TyName" && _v.name === "int"
        ? (Some(RF64 as WasmRep) as Option<WasmRep>)
        : _v._tag === "TyName" && _v.name === "float"
          ? (Some(RF64 as WasmRep) as Option<WasmRep>)
          : _v._tag === "TyName" && _v.name === "bool"
            ? (Some(RI32 as WasmRep) as Option<WasmRep>)
            : _v._tag === "TyName"
              ? (({ name }) => _Option_map((b: number) => RRef(b), _Map_get(name, bases)))(_v)
              : (None as Option<WasmRep>))(te);
const ctorOf = (
  c: Ctor,
  tag: number,
  base: number,
  siblings: number,
  bases: Map<string, number>,
): Result<WasmCtor, PErr[]> => {
  const reps: WasmRep[] = _Array_flatMap(
    (f: CtorField) =>
      _Option_mapOr([] as WasmRep[], (r: WasmRep) => [r], fieldRep(f.fieldType, bases)),
    c.fields,
  );
  return eq(length(reps), length(c.fields))
    ? (Ok({
        tag: tag,
        idx: base + 1 + tag,
        base: base,
        siblings: siblings,
        fields: reps,
      }) as Result<WasmCtor, PErr[]>)
    : (unsupported(
        `payload of '${c.name}' (only number, bool and this module's variants)`,
        c.span,
      ) as Result<WasmCtor, PErr[]>);
};
const baseType: number[] = [80, 0, 95, 1, 127, 0];
const ctorType: (c: WasmCtor) => number[] = (c: WasmCtor) =>
  concat(
    concat(concat([79, 1], uleb(c.base)), [95]),
    vec(
      concat(
        [[127, 0]],
        map((r: WasmRep) => concat(valType(r), [0]), c.fields),
      ),
    ),
  );
/**
 * The module's non-generic variants (ADR 0166). Each has a base struct that
 * holds the tag and one final subtype per constructor that adds the
 * payload; all of them form one rec group (ADR 0162 item 3), so variants may
 * refer to each other in any order. Other type declarations are reported.
 * Returns constructors by name, base type indices by type name, the encoded
 * struct types in index order, and the diagnostics.
 */
export const collectTypes: (stmts: Stmt[]) => {
  ctors: Map<string, WasmCtor>;
  bases: Map<string, number>;
  types: number[][];
  errs: PErr[];
} = (stmts: Stmt[]) => {
  const decls: [string, Ctor[]][] = _Array_flatMap(
    (s: Stmt) =>
      ((_v) =>
        _v._tag === "SType" &&
        _v.params.length === 0 &&
        _v.alias._tag === "None" &&
        _v.aliasType._tag === "None"
          ? (({ name, ctors }) => [_tuple(name, ctors)])(
              _v as Extract<Stmt, { _tag: "SType" }> & {
                alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
              },
            )
          : ([] as [string, Ctor[]][]))(s),
    stmts,
  );
  const errs: PErr[] = _Array_flatMap(
    (s: Stmt) =>
      ((_v) =>
        _v._tag === "SType" && _v.alias._tag === "None" && _v.aliasType._tag === "None"
          ? (({ name, params, span: sp }) =>
              length(params) === 0 ? ([] as PErr[]) : unsupportedAt(`generic type '${name}'`, sp))(
              _v as Extract<Stmt, { _tag: "SType" }> & {
                alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
              },
            )
          : _v._tag === "SType"
            ? (({ span: sp }) => unsupportedAt("type declaration (only variants)", sp))(_v)
            : ([] as PErr[]))(s),
    stmts,
  );
  const bases: Map<string, number> = (() => {
    let i: number = 0;
    let next: number = 0;
    let acc: Map<string, number> = new Map<string, number>();
    while (true) {
      const _step = ((_v) =>
        _v._tag === "Some"
          ? (({ value: [name, ctors] }) =>
              _recur(i + 1, next + 1 + length(ctors), _Map_set(name, next, acc)))(
              _v as Extract<Option<[string, Ctor[]]>, { _tag: "Some" }>,
            )
          : _v._tag === "None"
            ? _done(acc)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, decls));
      if (_step._tag === "recur") {
        [i, next, acc] = _step.args;
        continue;
      }
      return _step.value;
    }
  })();
  const made: [string, Result<WasmCtor, PErr[]>][] = _Array_flatMap(
    (d: [string, Ctor[]]) =>
      (([name, ctors]: [string, Ctor[]]) => {
        const base: number = _Option_unwrapOr(0, _Map_get(name, bases));
        return map(
          (tc: [number, Ctor]) =>
            (([tag, c]: [number, Ctor]) =>
              _tuple(c.name, ctorOf(c, tag, base, length(ctors), bases)))(tc),
          indexed(ctors),
        );
      })(d),
    decls,
  );
  const ctors: Map<string, WasmCtor> = _Map_fromEntries(
    _Array_flatMap(
      (nc: [string, Result<WasmCtor, PErr[]>]) =>
        (([name, r]: [string, Result<WasmCtor, PErr[]>]) =>
          _Result_match(
            r,
            () => [] as [string, WasmCtor][],
            (c) => [_tuple(name, c)],
          ))(nc),
      made,
    ),
  );
  return {
    ctors: ctors,
    bases: bases,
    types: _Array_flatMap(
      (d: [string, Ctor[]]) =>
        (([, cs]: [string, Ctor[]]) =>
          concat(
            [baseType],
            _Array_flatMap(
              (c: Ctor) =>
                _Option_mapOr(
                  [] as number[][],
                  (x: WasmCtor) => [ctorType(x)],
                  _Map_get(c.name, ctors),
                ),
              cs,
            ),
          ))(d),
      decls,
    ),
    errs: concat(
      errs,
      _Array_flatMap(
        (nc: [string, Result<WasmCtor, PErr[]>]) =>
          (([, r]: [string, Result<WasmCtor, PErr[]>]) => errsOf(r))(nc),
        made,
      ),
    ),
  };
};
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return Some(name) as Option<string>;
    }
    case "LPSpanned": {
      const { param: inner } = $match;
      return paramName(inner);
    }
    default: {
      return None as Option<string>;
    }
  }
};
const stmtKind: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      return "top-level value (only functions)";
    }
    case "SType": {
      return "type declaration";
    }
    case "SExtern": {
      return "extern";
    }
    case "SImport": {
      return "import";
    }
    case "SImportNs": {
      return "import";
    }
    case "SExpr": {
      return "top-level expression";
    }
    case "SError": {
      return "syntax error";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const exprKind: (e: Expr) => string = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      return "string";
    }
    case "EUnit": {
      return "unit";
    }
    case "ELambda": {
      return "lambda (only top-level functions)";
    }
    case "ERecord": {
      return "record";
    }
    case "ETuple": {
      return "tuple";
    }
    case "EDo": {
      return "do block";
    }
    case "EInterp": {
      return "string interpolation";
    }
    default: {
      return "expression";
    }
  }
};
const fnOf = (
  name: string,
  params: LamParam[],
  body: Expr,
  exported: boolean,
  index: number,
  env: Map<string, Scheme>,
  bases: Map<string, number>,
  sp: SpanAt,
): Result<WasmFn, PErr[]> => {
  const names: string[] = _Array_flatMap(
    (p: LamParam) => _Option_mapOr([] as string[], (n: string) => [n], paramName(p)),
    params,
  );
  return length(params) === 0
    ? (unsupported(`nullary function '${name}'`, sp) as Result<WasmFn, PErr[]>)
    : !eq(length(names), length(params))
      ? (unsupported(`parameter pattern in '${name}'`, sp) as Result<WasmFn, PErr[]>)
      : ((_v) =>
          _v._tag === "Some" &&
          (({ value: sig }) =>
            exported && length(filter(isRef, concat([sig.result], sig.params))) > 0)(_v)
            ? (({ value: sig }) =>
                unsupported(
                  `variant in the signature of exported '${name}' (exports take number and bool)`,
                  sp,
                ) as Result<WasmFn, PErr[]>)(_v)
            : _v._tag === "Some"
              ? (({ value: sig }) =>
                  Ok({
                    name: name,
                    index: index,
                    sig: sig,
                    params: names,
                    body: body,
                    exported: exported,
                  }) as Result<WasmFn, PErr[]>)(_v)
              : _v._tag === "None"
                ? (unsupported(
                    `type of '${name}' (only number, bool and this module's variants, monomorphic)`,
                    sp,
                  ) as Result<WasmFn, PErr[]>)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(
          _Option_flatMap((s: Scheme) => sigOf(s.ty, length(names), bases), _Map_get(name, env)),
        );
};
const collectFns = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  bases: Map<string, number>,
  first: number,
  exportable: boolean,
): { fns: WasmFn[]; failed: string[]; errs: PErr[] } =>
  reduce(
    _curry(2, (acc: { fns: WasmFn[]; failed: string[]; errs: PErr[] }, s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet" && _v.value._tag === "ELambda"
          ? (({ name, value: { params, body }, exported, span: sp }) =>
              _Result_match(
                fnOf(
                  name,
                  params,
                  body,
                  exported && exportable,
                  first + length(acc.fns),
                  env,
                  bases,
                  sp,
                ),
                (es) => ({
                  ...acc,
                  errs: concat(acc.errs, es),
                  failed: concat(acc.failed, [name]),
                }),
                (f) => ({ ...acc, fns: concat(acc.fns, [f]) }),
              ))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : _v._tag === "SType"
            ? acc
            : ((other) => ({
                ...acc,
                errs: concat(acc.errs, unsupportedAt(stmtKind(other), Ast.stmtSpan(other))),
              }))(_v))(s),
    ),
    { fns: [] as WasmFn[], errs: [] as PErr[], failed: [] as string[] },
    stmts,
  );
const errsOf: <A, B>(r: Result<A, B[]>) => B[] = <A, B>(r: Result<A, B[]>) =>
  _Result_match(
    r,
    (es) => es,
    () => [] as B[],
  );
const extraOr: <A, B>(r: Result<{ extra: WasmRep[] } & B, A>, fallback: WasmRep[]) => WasmRep[] =
  _curry(2, <A, B>(r: Result<{ extra: WasmRep[] } & B, A>, fallback: WasmRep[]) =>
    _Result_match(
      r,
      () => fallback,
      (g) => g.extra,
    ),
  );
const both: <A, B, C, D>(
  ra: Result<A, B[]>,
  rb: Result<C, B[]>,
  build: (a: A, b: C) => D,
) => Result<D, B[]> = _curry(
  3,
  <A, B, C, D>(ra: Result<A, B[]>, rb: Result<C, B[]>, build: (a: A, b: C) => D) =>
    ((_v) =>
      _v[0]._tag === "Ok" && _v[1]._tag === "Ok"
        ? (([{ value: a }, { value: b }]) => Ok(build(a, b)) as Result<D, B[]>)(
            _v as [
              Extract<[Result<A, B[]>, Result<C, B[]>][0], { _tag: "Ok" }>,
              Extract<[Result<A, B[]>, Result<C, B[]>][1], { _tag: "Ok" }>,
            ],
          )
        : (Err(concat(errsOf(ra), errsOf(rb))) as Result<D, B[]>))(_tuple(ra, rb)),
);
const setAll: (slots: number[]) => number[] = (slots: number[]) =>
  _Array_flatMap((s: number) => concat([33], uleb(s)), _Array_reverse(slots));
const genSeq = (ctx: WasmCtx, es: Expr[], extra0: WasmRep[]): Result<WasmSeq, PErr[]> => {
  const inner: WasmCtx = { ...ctx, tail: false };
  return (([seq, errs]: [WasmSeq, PErr[]]) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(seq) as Result<WasmSeq, PErr[]>)
        : (Err(errs) as Result<WasmSeq, PErr[]>))(errs))(
    reduce(
      _curry(2, (acc: [WasmSeq, PErr[]], e: Expr) =>
        (([s, errs]: [WasmSeq, PErr[]]) =>
          _Result_match(
            gen(inner, e, s.extra),
            (more) => _tuple(s, concat(errs, more)),
            (g) =>
              _tuple(
                { codes: concat(s.codes, [g.code]), reps: concat(s.reps, [g.rep]), extra: g.extra },
                errs,
              ),
          ))(acc),
      ),
      _tuple({ codes: [] as number[][], reps: [] as WasmRep[], extra: extra0 }, [] as PErr[]),
      es,
    ),
  );
};
const binOp = (name: string, rep: WasmRep): Option<[number, WasmRep]> =>
  ((_v) =>
    _v[0] === "add" && _v[1]._tag === "RF64"
      ? (Some(_tuple(160, RF64 as WasmRep)) as Option<[number, WasmRep]>)
      : _v[0] === "sub" && _v[1]._tag === "RF64"
        ? (Some(_tuple(161, RF64 as WasmRep)) as Option<[number, WasmRep]>)
        : _v[0] === "mul" && _v[1]._tag === "RF64"
          ? (Some(_tuple(162, RF64 as WasmRep)) as Option<[number, WasmRep]>)
          : _v[0] === "div" && _v[1]._tag === "RF64"
            ? (Some(_tuple(163, RF64 as WasmRep)) as Option<[number, WasmRep]>)
            : _v[0] === "lt" && _v[1]._tag === "RF64"
              ? (Some(_tuple(99, RI32 as WasmRep)) as Option<[number, WasmRep]>)
              : _v[0] === "gt" && _v[1]._tag === "RF64"
                ? (Some(_tuple(100, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                : _v[0] === "lte" && _v[1]._tag === "RF64"
                  ? (Some(_tuple(101, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                  : _v[0] === "gte" && _v[1]._tag === "RF64"
                    ? (Some(_tuple(102, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                    : _v[0] === "eq" && _v[1]._tag === "RF64"
                      ? (Some(_tuple(97, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                      : _v[0] === "eq" && _v[1]._tag === "RI32"
                        ? (Some(_tuple(70, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                        : (None as Option<[number, WasmRep]>))(_tuple(name, rep));
const structNew: (idx: number) => number[] = (idx: number) => concat([251, 0], uleb(idx));
const structGet = (idx: number, field: number): number[] =>
  concat(concat([251, 2], uleb(idx)), uleb(field));
const refCast: (idx: number) => number[] = (idx: number) => concat([251, 22], sleb(idx));
const newCtor = (c: WasmCtor, payload: number[], extra: WasmRep[]): WasmGen => ({
  code: concat(concat(concat([65], sleb(c.tag)), payload), structNew(c.idx)),
  rep: RRef(c.base),
  extra: extra,
});
const callOp = (ctx: WasmCtx, f: WasmFn): number[] => concat([ctx.tail ? 18 : 16], uleb(f.index));
const genOp = (
  ctx: WasmCtx,
  op: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v[0] === "and" && _v[1].length === 2
      ? (([, [a, b]]) =>
          ((ga: Result<WasmGen, PErr[]>) =>
            ((gb: Result<WasmGen, PErr[]>) =>
              both(
                ga,
                gb,
                _curry(2, (x: WasmGen, y: WasmGen) => ({
                  code: concat(concat(concat(x.code, [4, 127]), y.code), [5, 65, 0, 11]),
                  rep: RI32 as WasmRep,
                  extra: y.extra,
                })),
              ))(gen({ ...ctx, tail: false, depth: ctx.depth + 1 }, b, extraOr(ga, extra))))(
            gen({ ...ctx, tail: false }, a, extra),
          ))(_v)
      : _v[0] === "or" && _v[1].length === 2
        ? (([, [a, b]]) =>
            ((ga: Result<WasmGen, PErr[]>) =>
              ((gb: Result<WasmGen, PErr[]>) =>
                both(
                  ga,
                  gb,
                  _curry(2, (x: WasmGen, y: WasmGen) => ({
                    code: concat(concat(concat(x.code, [4, 127, 65, 1, 5]), y.code), [11]),
                    rep: RI32 as WasmRep,
                    extra: y.extra,
                  })),
                ))(gen({ ...ctx, tail: false, depth: ctx.depth + 1 }, b, extraOr(ga, extra))))(
              gen({ ...ctx, tail: false }, a, extra),
            ))(_v)
        : _v[0] === "negate" && _v[1].length === 1
          ? (([, [a]]) =>
              _Result_flatMap(
                (ga) =>
                  Ok({
                    code: concat(ga.code, [154]),
                    rep: RF64 as WasmRep,
                    extra: ga.extra,
                  }) as Result<WasmGen, PErr[]>,
                gen({ ...ctx, tail: false }, a, extra),
              ))(_v)
          : _v[0] === "not" && _v[1].length === 1
            ? (([, [a]]) =>
                _Result_flatMap(
                  (ga) =>
                    Ok({
                      code: concat(ga.code, [69]),
                      rep: RI32 as WasmRep,
                      extra: ga.extra,
                    }) as Result<WasmGen, PErr[]>,
                  gen({ ...ctx, tail: false }, a, extra),
                ))(_v)
            : _v[0] === "mod" && _v[1].length === 2
              ? _Result_flatMap(
                  (s) =>
                    _Option_match(
                      _Map_get("floorMod", ctx.rt),
                      () =>
                        unsupported("operator 'mod' (runtime helper missing)", sp) as Result<
                          WasmGen,
                          PErr[]
                        >,
                      (f) =>
                        Ok({
                          code: concat(flat(s.codes), callOp(ctx, f)),
                          rep: RF64 as WasmRep,
                          extra: s.extra,
                        }) as Result<WasmGen, PErr[]>,
                    ),
                  genSeq(ctx, args, extra),
                )
              : _v[1].length === 2
                ? _Result_flatMap(
                    (s) =>
                      ((_v) =>
                        _v._tag === "Some"
                          ? (({ value: [code, rep] }) =>
                              Ok({
                                code: concat(flat(s.codes), [code]),
                                rep: rep,
                                extra: s.extra,
                              }) as Result<WasmGen, PErr[]>)(
                              _v as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>,
                            )
                          : _v._tag === "None"
                            ? (unsupported(`operator '${op}'`, sp) as Result<WasmGen, PErr[]>)
                            : (() => {
                                throw new Error("non-exhaustive match");
                              })())(binOp(op, orF64(reduce(join, RNever as WasmRep, s.reps)))),
                    genSeq(ctx, args, extra),
                  )
                : (unsupported(`operator '${op}'`, sp) as Result<WasmGen, PErr[]>))(
    _tuple(op, args),
  );
const genCall = (
  ctx: WasmCtx,
  name: string,
  args: Expr[],
  extra: WasmRep[],
  sp: SpanAt,
): Result<WasmGen, PErr[]> => {
  const s: Result<WasmSeq, PErr[]> = genSeq(ctx, args, extra);
  const bound: boolean =
    _Map_has(name, ctx.scope) || _Map_has(name, ctx.fns) || _Set_has(name, ctx.failed);
  return ((_v) =>
    _v._tag === "Some" && (({ value: c }) => eq(length(args), length(c.fields)))(_v)
      ? (({ value: c }) => _Result_map((ok: WasmSeq) => newCtor(c, flat(ok.codes), ok.extra), s))(
          _v,
        )
      : _v._tag === "Some"
        ? (Err(
            concat(unsupportedAt(`partial application of constructor '${name}'`, sp), errsOf(s)),
          ) as Result<WasmGen, PErr[]>)
        : _v._tag === "None"
          ? genFnCall(ctx, name, args, s, sp)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(bound ? (None as Option<WasmCtor>) : _Map_get(name, ctx.ctors));
};
const genFnCall: <A, C>(
  ctx: WasmCtx,
  name: string,
  args: A[],
  s: Result<{ extra: WasmRep[]; codes: number[][] } & C, PErr[]>,
  sp: SpanAt,
) => Result<WasmGen, PErr[]> = _curry(
  5,
  <A, C>(
    ctx: WasmCtx,
    name: string,
    args: A[],
    s: Result<{ extra: WasmRep[]; codes: number[][] } & C, PErr[]>,
    sp: SpanAt,
  ) =>
    ((_v) =>
      _v._tag === "Some" && (({ value: f }) => eq(length(args), length(f.sig.params)))(_v)
        ? (({ value: f }) =>
            _Result_map(
              (ok: { extra: WasmRep[]; codes: number[][] } & C) => ({
                code: concat(flat(ok.codes), callOp(ctx, f)),
                rep: f.sig.result,
                extra: ok.extra,
              }),
              s,
            ))(_v)
        : _v._tag === "Some"
          ? (Err(
              concat(unsupportedAt(`partial or over-application of '${name}'`, sp), errsOf(s)),
            ) as Result<WasmGen, PErr[]>)
          : _v._tag === "None"
            ? (Err(
                concat(
                  _Set_has(name, ctx.failed)
                    ? ([] as PErr[])
                    : unsupportedAt(
                        `call to '${name}' (only top-level functions of this module)`,
                        sp,
                      ),
                  errsOf(s),
                ),
              ) as Result<WasmGen, PErr[]>)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Map_has(name, ctx.scope) ? (None as Option<WasmFn>) : _Map_get(name, ctx.fns)),
);
const genLoop = (
  ctx: WasmCtx,
  params: LoopParam[],
  body: Expr,
  extra: WasmRep[],
): Result<WasmGen, PErr[]> => {
  const inits: Result<WasmSeq, PErr[]> = genSeq(
    ctx,
    map((p: LoopParam) => p.init, params),
    extra,
  );
  return (([ie, reps]: [WasmRep[], WasmRep[]]) => {
    const first: number = ctx.base + length(ie);
    return (([scope, slots]: [Map<string, WasmLocal>, number[]]) => {
      const label: number = ctx.depth + 1;
      const gb: Result<WasmGen, PErr[]> = gen(
        {
          ...ctx,
          scope: scope,
          depth: label,
          loopAt: Some({ label: label, slots: slots }) as Option<WasmLoop>,
        },
        body,
        concat(ie, reps),
      );
      return both(
        inits,
        gb,
        _curry(2, (s: WasmSeq, b: WasmGen) => ({
          code: concat(concat(flat(s.codes), setAll(slots)), block(3, b.rep, b.code)),
          rep: b.rep,
          extra: b.extra,
        })),
      );
    })(
      (() => {
        let i: number = 0;
        let scope: Map<string, WasmLocal> = ctx.scope;
        let slots: number[] = [] as number[];
        while (true) {
          const _step = ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: p }, { value: rep }]) =>
                  _recur(
                    i + 1,
                    _Map_set(p.name, { slot: first + i, rep: rep }, scope),
                    concat(slots, [first + i]),
                  ))(
                  _v as [
                    Extract<[Option<LoopParam>, Option<WasmRep>][0], { _tag: "Some" }>,
                    Extract<[Option<LoopParam>, Option<WasmRep>][1], { _tag: "Some" }>,
                  ],
                )
              : _done(_tuple(scope, slots)))(_tuple(_Array_get(i, params), _Array_get(i, reps)));
          if (_step._tag === "recur") {
            [i, scope, slots] = _step.args;
            continue;
          }
          return _step.value;
        }
      })(),
    );
  })(
    _Result_match(
      inits,
      () =>
        _tuple(
          extra,
          map((_: LoopParam) => RF64 as WasmRep, params),
        ),
      (s) => _tuple(s.extra, s.reps),
    ),
  );
};
const patKind: (p: Pattern) => string = (p: Pattern) =>
  ((_v) =>
    _v._tag === "PUnit"
      ? "unit pattern"
      : _v._tag === "PStr"
        ? "string pattern"
        : _v._tag === "PTuple"
          ? "tuple pattern"
          : _v._tag === "PRecord"
            ? "record pattern"
            : _v._tag === "PArr"
              ? "array pattern"
              : _v._tag === "PList"
                ? "list pattern"
                : _v._tag === "PCtor" && _v.ns._tag === "Some"
                  ? "qualified constructor pattern"
                  : _v._tag === "PCtor" && _v.ns._tag === "None"
                    ? (({ ctor: name }) =>
                        `constructor pattern '${name}' (only this module's variants)`)(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    : "pattern")(p);
const patSpan: (p: Pattern) => SpanAt = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const allOk: <A, B>(rs: Result<A, B[]>[]) => Result<A[], B[]> = <A, B>(rs: Result<A, B[]>[]) =>
  ((_v) =>
    _v.length === 0
      ? (Ok(
          _Array_flatMap(
            (r: Result<A, B[]>) =>
              _Result_match(
                r,
                () => [] as A[],
                (x) => [x],
              ),
            rs,
          ),
        ) as Result<A[], B[]>)
      : ((errs) => Err(errs) as Result<A[], B[]>)(_v))(_Array_flatMap(errsOf, rs));
const andAll: (cs: number[][]) => number[] = (cs: number[][]) =>
  ((_v) =>
    _v.length === 0
      ? [65, 1]
      : _v.length === 1
        ? (([c]) => c)(_v)
        : _v.length >= 1
          ? (([c, ...rest]) => concat(concat(concat(c, [4, 127]), andAll(rest)), [5, 65, 0, 11]))(
              _v,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(cs);
const orAll: (cs: number[][]) => number[] = (cs: number[][]) =>
  ((_v) =>
    _v.length === 0
      ? [65, 0]
      : _v.length === 1
        ? (([c]) => c)(_v)
        : _v.length >= 1
          ? (([c, ...rest]) => concat(concat(concat(c, [4, 127, 65, 1, 5]), orAll(rest)), [11]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(cs);
const patPlan = (
  ctx: WasmCtx,
  p: Pattern,
  path: number[],
  rep: WasmRep,
): Result<WasmPlan, PErr[]> =>
  ((_v) =>
    _v._tag === "PWild"
      ? (Ok({ checks: [] as number[][], binds: [] as WasmBind[] }) as Result<WasmPlan, PErr[]>)
      : _v._tag === "PBind"
        ? (({ name }) =>
            Ok({
              checks: [] as number[][],
              binds: [{ name: name, path: path, rep: rep }],
            }) as Result<WasmPlan, PErr[]>)(_v)
        : _v._tag === "PAs"
          ? (({ pat: inner, name }) =>
              _Result_map(
                (pl: WasmPlan) => ({
                  ...pl,
                  binds: concat(pl.binds, [{ name: name, path: path, rep: rep }]),
                }),
                patPlan(ctx, inner, path, rep),
              ))(_v)
          : _v._tag === "PLit" &&
              (({ value: v }) => rep._tag === "RF64" || rep._tag === "RNever")(_v)
            ? (({ value: v }) =>
                Ok({
                  checks: [concat(concat(concat(path, [68]), f64Bytes(v)), [97])],
                  binds: [] as WasmBind[],
                }) as Result<WasmPlan, PErr[]>)(_v)
            : _v._tag === "PBool" &&
                (({ value: v }) => rep._tag === "RI32" || rep._tag === "RNever")(_v)
              ? (({ value: v }) =>
                  Ok({
                    checks: [v ? path : concat(path, [69])],
                    binds: [] as WasmBind[],
                  }) as Result<WasmPlan, PErr[]>)(_v)
              : _v._tag === "PCtor" && _v.ns._tag === "None"
                ? (({ ctor: name, args, span: sp }) =>
                    _Option_match(
                      _Map_get(name, ctx.ctors),
                      () => unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>,
                      (c) => {
                        const field: number[] = concat(path, refCast(c.idx));
                        return _Result_flatMap(
                          (subs) =>
                            Ok({
                              checks: concat(
                                [
                                  concat(
                                    concat(
                                      concat(concat(path, structGet(c.base, 0)), [65]),
                                      sleb(c.tag),
                                    ),
                                    [70],
                                  ),
                                ],
                                _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
                              ),
                              binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                            }) as Result<WasmPlan, PErr[]>,
                          allOk(
                            map(
                              (ja: [number, Pattern]) =>
                                (([j, a]: [number, Pattern]) =>
                                  patPlan(
                                    ctx,
                                    a,
                                    concat(field, structGet(c.idx, j + 1)),
                                    _Option_unwrapOr(RF64 as WasmRep, _Array_get(j, c.fields)),
                                  ))(ja),
                              indexed(args),
                            ),
                          ),
                        );
                      },
                    ))(
                    _v as Extract<Pattern, { _tag: "PCtor" }> & {
                      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                    },
                  )
                : _v._tag === "POr"
                  ? (({ alts, span: sp }) =>
                      _Result_flatMap(
                        (plans) =>
                          length(_Array_flatMap((pl: WasmPlan) => pl.binds, plans)) > 0
                            ? (unsupported("or-pattern with variables", sp) as Result<
                                WasmPlan,
                                PErr[]
                              >)
                            : length(filter((pl: WasmPlan) => length(pl.checks) === 0, plans)) > 0
                              ? (Ok({
                                  checks: [] as number[][],
                                  binds: [] as WasmBind[],
                                }) as Result<WasmPlan, PErr[]>)
                              : (Ok({
                                  checks: [orAll(map((pl: WasmPlan) => andAll(pl.checks), plans))],
                                  binds: [] as WasmBind[],
                                }) as Result<WasmPlan, PErr[]>),
                        allOk(map((a: Pattern) => patPlan(ctx, a, path, rep), alts)),
                      ))(_v)
                  : ((other) =>
                      unsupported(patKind(other), patSpan(other)) as Result<WasmPlan, PErr[]>)(_v))(
    p,
  );
const canMatch = (ctx: WasmCtx, p: Pattern, t: number): boolean => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: name } = $match;
      return _Option_mapOr(false, (c: WasmCtor) => eq(c.tag, t), _Map_get(name, ctx.ctors));
    }
    case "PWild": {
      return true;
    }
    case "PBind": {
      return true;
    }
    case "PAs": {
      const { pat: inner } = $match;
      return canMatch(ctx, inner, t);
    }
    case "POr": {
      const { alts } = $match;
      return length(filter((a: Pattern) => canMatch(ctx, a, t), alts)) > 0;
    }
    default: {
      return false;
    }
  }
};
const headCount = (ctx: WasmCtx, p: Pattern): number[] => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: name } = $match;
      return _Option_mapOr(
        [] as number[],
        (c: WasmCtor) => [c.siblings],
        _Map_get(name, ctx.ctors),
      );
    }
    case "PAs": {
      const { pat: inner } = $match;
      return headCount(ctx, inner);
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap((a: Pattern) => headCount(ctx, a), alts);
    }
    default: {
      return [] as number[];
    }
  }
};
const dispatch: <A>(
  ctx: WasmCtx,
  arms: ({ pattern: Pattern } & A)[],
  slot: number,
  srep: WasmRep,
  n: number,
) => number[] = _curry(
  5,
  <A>(ctx: WasmCtx, arms: ({ pattern: Pattern } & A)[], slot: number, srep: WasmRep, n: number) =>
    ((_v) =>
      _v[0]._tag === "RRef" && _v[1]._tag === "Some"
        ? (([{ base }, { value: count }]) =>
            ((firstArm: (a: number) => number) =>
              ((targets: number[][]) =>
                concat(
                  concat(
                    concat(concat(concat([32], uleb(slot)), structGet(base, 0)), [14]),
                    vec(targets),
                  ),
                  uleb(n),
                ))(
                (() => {
                  let t: number = 0;
                  let acc: number[][] = [] as number[][];
                  while (true) {
                    if (eq(t, count)) {
                      return acc;
                    } else {
                      {
                        const $recur0: number = t + 1;
                        const $recur1: number[][] = concat(acc, [uleb(firstArm(t))]);
                        t = $recur0;
                        acc = $recur1;
                        continue;
                      }
                    }
                  }
                })(),
              ))((t: number) => {
              let k: number = 0;
              while (true) {
                {
                  const $loopMatch = _Array_get(k, arms);
                  if ($loopMatch._tag === "Some") {
                    const { value: a } = $loopMatch;
                    if (canMatch(ctx, a.pattern, t)) {
                      return k;
                    } else {
                      k = k + 1;
                      continue;
                    }
                  }
                  if ($loopMatch._tag === "None") {
                    return n;
                  }
                  throw new Error("non-exhaustive match");
                }
              }
            }))(
            _v as [
              Extract<[WasmRep, Option<number>][0], { _tag: "RRef" }>,
              Extract<[WasmRep, Option<number>][1], { _tag: "Some" }>,
            ],
          )
        : ([] as number[]))(
      _tuple(
        srep,
        _Array_head(
          _Array_flatMap((a: { pattern: Pattern } & A) => headCount(ctx, a.pattern), arms),
        ),
      ),
    ),
);
const genArm = (
  ctx: WasmCtx,
  arm: MatchArm,
  slot: number,
  srep: WasmRep,
  out: number,
  extra: WasmRep[],
): Result<WasmGen, PErr[]> =>
  _Result_flatMap(
    (plan) =>
      ((first: number) =>
        ((binds: [number, WasmBind][]) =>
          ((scope: Map<string, WasmLocal>) =>
            ((inner: WasmCtx) =>
              ((ex: WasmRep[]) =>
                ((gg: Result<WasmGen, PErr[]>) =>
                  ((gb: Result<WasmGen, PErr[]>) =>
                    both(
                      gg,
                      gb,
                      _curry(2, (g: WasmGen, b: WasmGen) => ({
                        code: concat(
                          concat(
                            concat(
                              concat(
                                concat(
                                  flat(map((c: number[]) => concat(c, [69, 13, 0]), plan.checks)),
                                  flat(
                                    map(
                                      (jb: [number, WasmBind]) =>
                                        (([j, bd]: [number, WasmBind]) =>
                                          concat(concat(bd.path, [33]), uleb(first + j)))(jb),
                                      binds,
                                    ),
                                  ),
                                ),
                                g.code,
                              ),
                              b.code,
                            ),
                            [12],
                          ),
                          uleb(out),
                        ),
                        rep: b.rep,
                        extra: b.extra,
                      })),
                    ))(gen(inner, arm.body, extraOr(gg, ex))))(
                  _Option_match(
                    arm.guard,
                    () =>
                      Ok({ code: [] as number[], rep: RI32 as WasmRep, extra: ex }) as Result<
                        WasmGen,
                        PErr[]
                      >,
                    (g) =>
                      _Result_map(
                        (x: WasmGen) => ({ ...x, code: concat(x.code, [69, 13, 0]) }),
                        gen({ ...inner, tail: false }, g, ex),
                      ),
                  ),
                ))(
                concat(
                  extra,
                  map((b: WasmBind) => b.rep, plan.binds),
                ),
              ))({ ...ctx, scope: scope, depth: ctx.depth + 1 + out }))(
            reduce(
              _curry(2, (m: Map<string, WasmLocal>, jb: [number, WasmBind]) =>
                (([j, b]: [number, WasmBind]) =>
                  _Map_set(b.name, { slot: first + j, rep: b.rep }, m))(jb),
              ),
              ctx.scope,
              binds,
            ),
          ))(indexed(plan.binds)))(ctx.base + length(extra)),
    patPlan(ctx, arm.pattern, concat([32], uleb(slot)), srep),
  );
const genMatch = (
  ctx: WasmCtx,
  scrut: Expr,
  arms: MatchArm[],
  extra: WasmRep[],
): Result<WasmGen, PErr[]> => {
  const gs: Result<WasmGen, PErr[]> = gen({ ...ctx, tail: false }, scrut, extra);
  const se: WasmRep[] = extraOr(gs, extra);
  const srep: WasmRep = _Result_match(
    gs,
    () => RF64 as WasmRep,
    (g) => g.rep,
  );
  const slot: number = ctx.base + length(se);
  const n: number = length(arms);
  return (([gens, errs, ex]: [WasmGen[], PErr[], WasmRep[]]) =>
    ((_v) =>
      _v[0]._tag === "Ok" &&
      _v[1].length === 0 &&
      (([{ value: s }]) => srep._tag === "RNever")(
        _v as [
          Extract<[Result<WasmGen, PErr[]>, PErr[]][0], { _tag: "Ok" }>,
          [Result<WasmGen, PErr[]>, PErr[]][1],
        ],
      )
        ? (([{ value: s }]) => Ok(s) as Result<WasmGen, PErr[]>)(
            _v as [
              Extract<[Result<WasmGen, PErr[]>, PErr[]][0], { _tag: "Ok" }>,
              [Result<WasmGen, PErr[]>, PErr[]][1],
            ],
          )
        : _v[0]._tag === "Ok" && _v[1].length === 0
          ? (([{ value: s }]) =>
              ((rep: WasmRep) =>
                Ok({
                  code: concat(
                    concat(concat(s.code, [33]), uleb(slot)),
                    block(
                      2,
                      rep,
                      concat(
                        concat(
                          concat(
                            concat(
                              concat(flat(map((_: MatchArm) => [2, 64], arms)), [2, 64]),
                              dispatch(ctx, arms, slot, srep, n),
                            ),
                            [11],
                          ),
                          flat(map((g: WasmGen) => concat(g.code, [11]), gens)),
                        ),
                        [0],
                      ),
                    ),
                  ),
                  rep: rep,
                  extra: ex,
                }) as Result<WasmGen, PErr[]>)(
                reduce(
                  _curry(2, (r: WasmRep, g: WasmGen) => join$(r, g.rep)),
                  RNever as WasmRep,
                  gens,
                ),
              ))(
              _v as [
                Extract<[Result<WasmGen, PErr[]>, PErr[]][0], { _tag: "Ok" }>,
                [Result<WasmGen, PErr[]>, PErr[]][1],
              ],
            )
          : (Err(concat(errsOf(gs), errs)) as Result<WasmGen, PErr[]>))(_tuple(gs, errs)))(
    reduce(
      _curry(2, (acc: [WasmGen[], PErr[], WasmRep[]], ka: [number, MatchArm]) =>
        (([gens, errs, ex]: [WasmGen[], PErr[], WasmRep[]]) =>
          (([k, arm]: [number, MatchArm]) =>
            _Result_match(
              genArm(ctx, arm, slot, srep, n - k, ex),
              (more) => _tuple(gens, concat(errs, more), ex),
              (g) => _tuple(concat(gens, [g]), errs, g.extra),
            ))(ka))(acc),
      ),
      _tuple([] as WasmGen[], [] as PErr[], concat(se, [srep])),
      indexed(arms),
    ),
  );
};
const gen = (ctx: WasmCtx, e: Expr, extra: WasmRep[]): Result<WasmGen, PErr[]> =>
  ((_v) =>
    _v._tag === "ENum"
      ? (({ value: v }) =>
          Ok({ code: concat([68], f64Bytes(v)), rep: RF64 as WasmRep, extra: extra }) as Result<
            WasmGen,
            PErr[]
          >)(_v)
      : _v._tag === "EBool"
        ? (({ value: v }) =>
            Ok({ code: [65, v ? 1 : 0], rep: RI32 as WasmRep, extra: extra }) as Result<
              WasmGen,
              PErr[]
            >)(_v)
        : _v._tag === "ERef"
          ? (({ name, span: sp }) =>
              ((_v) =>
                _v[0]._tag === "Some"
                  ? (([{ value: l }]) =>
                      Ok({ code: concat([32], uleb(l.slot)), rep: l.rep, extra: extra }) as Result<
                        WasmGen,
                        PErr[]
                      >)(
                      _v as [
                        Extract<[Option<WasmLocal>, Option<WasmCtor>][0], { _tag: "Some" }>,
                        [Option<WasmLocal>, Option<WasmCtor>][1],
                      ],
                    )
                  : _v[0]._tag === "None" &&
                      _v[1]._tag === "Some" &&
                      (([, { value: c }]) => length(c.fields) === 0)(
                        _v as [
                          Extract<[Option<WasmLocal>, Option<WasmCtor>][0], { _tag: "None" }>,
                          Extract<[Option<WasmLocal>, Option<WasmCtor>][1], { _tag: "Some" }>,
                        ],
                      )
                    ? (([, { value: c }]) =>
                        Ok(newCtor(c, [] as number[], extra)) as Result<WasmGen, PErr[]>)(
                        _v as [
                          Extract<[Option<WasmLocal>, Option<WasmCtor>][0], { _tag: "None" }>,
                          Extract<[Option<WasmLocal>, Option<WasmCtor>][1], { _tag: "Some" }>,
                        ],
                      )
                    : (unsupported(
                        `reference to '${name}' (only parameters, let locals and nullary constructors)`,
                        sp,
                      ) as Result<WasmGen, PErr[]>))(
                _tuple(_Map_get(name, ctx.scope), _Map_get(name, ctx.ctors)),
              ))(_v)
          : _v._tag === "ECall" &&
              _v.fn._tag === "ERef" &&
              _v.origin._tag === "Some" &&
              _v.origin.value === "op"
            ? (({ fn: { name: op }, args, span: sp }) => genOp(ctx, op, args, extra, sp))(
                _v as Extract<Expr, { _tag: "ECall" }> & {
                  fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                  origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
                },
              )
            : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
              ? (({ fn: { name }, args, span: sp }) => genCall(ctx, name, args, extra, sp))(
                  _v as Extract<Expr, { _tag: "ECall" }> & {
                    fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                    origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
                  },
                )
              : _v._tag === "EPipe"
                ? (({ left, right, fast, span: sp }) =>
                    ((_v) =>
                      _v._tag === "ERef"
                        ? gen(ctx, Ast.ECall(right, [left], None as Option<string>, sp), extra)
                        : _v._tag === "ECall"
                          ? (({ fn, args, origin }) =>
                              gen(
                                ctx,
                                Ast.ECall(
                                  fn,
                                  fast ? concat([left], args) : concat(args, [left]),
                                  origin,
                                  sp,
                                ),
                                extra,
                              ))(_v)
                          : (unsupported(
                              "pipe into an expression (only named functions)",
                              sp,
                            ) as Result<WasmGen, PErr[]>))(right))(_v)
                : _v._tag === "ETernary"
                  ? (({ cond: c, thenE: t, elseE: f }) =>
                      ((branch: WasmCtx) =>
                        ((gc: Result<WasmGen, PErr[]>) =>
                          ((gt: Result<WasmGen, PErr[]>) =>
                            ((gf: Result<WasmGen, PErr[]>) =>
                              ((_v) =>
                                _v[0]._tag === "Ok" && _v[1]._tag === "Ok" && _v[2]._tag === "Ok"
                                  ? (([{ value: a }, { value: b }, { value: d }]) =>
                                      ((rep: WasmRep) =>
                                        Ok({
                                          code: concat(
                                            a.code,
                                            block(4, rep, concat(concat(b.code, [5]), d.code)),
                                          ),
                                          rep: rep,
                                          extra: d.extra,
                                        }) as Result<WasmGen, PErr[]>)(join$(b.rep, d.rep)))(
                                      _v as [
                                        Extract<
                                          [
                                            Result<WasmGen, PErr[]>,
                                            Result<WasmGen, PErr[]>,
                                            Result<WasmGen, PErr[]>,
                                          ][0],
                                          { _tag: "Ok" }
                                        >,
                                        Extract<
                                          [
                                            Result<WasmGen, PErr[]>,
                                            Result<WasmGen, PErr[]>,
                                            Result<WasmGen, PErr[]>,
                                          ][1],
                                          { _tag: "Ok" }
                                        >,
                                        Extract<
                                          [
                                            Result<WasmGen, PErr[]>,
                                            Result<WasmGen, PErr[]>,
                                            Result<WasmGen, PErr[]>,
                                          ][2],
                                          { _tag: "Ok" }
                                        >,
                                      ],
                                    )
                                  : (Err(
                                      concat(concat(errsOf(gc), errsOf(gt)), errsOf(gf)),
                                    ) as Result<WasmGen, PErr[]>))(_tuple(gc, gt, gf)))(
                              gen(branch, f, extraOr(gt, extraOr(gc, extra))),
                            ))(gen(branch, t, extraOr(gc, extra))))(
                          gen({ ...ctx, tail: false }, c, extra),
                        ))({ ...ctx, depth: ctx.depth + 1 }))(_v)
                  : _v._tag === "ELetIn"
                    ? (({ name, value, body }) =>
                        ((gv: Result<WasmGen, PErr[]>) =>
                          ((ve: WasmRep[]) =>
                            ((rep: WasmRep) =>
                              ((slot: number) =>
                                ((gb: Result<WasmGen, PErr[]>) =>
                                  both(
                                    gv,
                                    gb,
                                    _curry(2, (v: WasmGen, b: WasmGen) => ({
                                      code: concat(
                                        concat(concat(v.code, [33]), uleb(slot)),
                                        b.code,
                                      ),
                                      rep: b.rep,
                                      extra: b.extra,
                                    })),
                                  ))(
                                  gen(
                                    {
                                      ...ctx,
                                      scope: _Map_set(name, { slot: slot, rep: rep }, ctx.scope),
                                    },
                                    body,
                                    concat(ve, [rep]),
                                  ),
                                ))(ctx.base + length(ve)))(
                              _Result_match(
                                gv,
                                () => RF64 as WasmRep,
                                (g) => g.rep,
                              ),
                            ))(extraOr(gv, extra)))(gen({ ...ctx, tail: false }, value, extra)))(_v)
                    : _v._tag === "ELoop"
                      ? (({ params, body }) => genLoop(ctx, params, body, extra))(_v)
                      : _v._tag === "EMatch"
                        ? (({ scrutinee: scrut, arms }) => genMatch(ctx, scrut, arms, extra))(_v)
                        : _v._tag === "ERecur"
                          ? (({ args, span: sp }) =>
                              _Option_match(
                                ctx.loopAt,
                                () =>
                                  unsupported("recur outside a loop", sp) as Result<
                                    WasmGen,
                                    PErr[]
                                  >,
                                (l) =>
                                  _Result_map(
                                    (s: WasmSeq) => ({
                                      code: concat(
                                        concat(concat(flat(s.codes), setAll(l.slots)), [12]),
                                        uleb(ctx.depth - l.label),
                                      ),
                                      rep: RNever as WasmRep,
                                      extra: s.extra,
                                    }),
                                    genSeq(ctx, args, extra),
                                  ),
                              ))(_v)
                          : ((other) =>
                              unsupported(exprKind(other), exprSpan(other)) as Result<
                                WasmGen,
                                PErr[]
                              >)(_v))(e);
const fnBody = (
  fns: Map<string, WasmFn>,
  rt: Map<string, WasmFn>,
  ctors: Map<string, WasmCtor>,
  failed: Set<string>,
  f: WasmFn,
): Result<number[], PErr[]> => {
  const scope: Map<string, WasmLocal> = (() => {
    let i: number = 0;
    let acc: Map<string, WasmLocal> = new Map<string, WasmLocal>();
    while (true) {
      const _step = ((_v) =>
        _v[0]._tag === "Some" && _v[1]._tag === "Some"
          ? (([{ value: n }, { value: rep }]) =>
              _recur(i + 1, _Map_set(n, { slot: i, rep: rep }, acc)))(
              _v as [
                Extract<[Option<string>, Option<WasmRep>][0], { _tag: "Some" }>,
                Extract<[Option<string>, Option<WasmRep>][1], { _tag: "Some" }>,
              ],
            )
          : _done(acc))(_tuple(_Array_get(i, f.params), _Array_get(i, f.sig.params)));
      if (_step._tag === "recur") {
        [i, acc] = _step.args;
        continue;
      }
      return _step.value;
    }
  })();
  const ctx: WasmCtx = {
    fns: fns,
    rt: rt,
    ctors: ctors,
    failed: failed,
    scope: scope,
    base: length(f.params),
    depth: 0,
    loopAt: None,
    tail: true,
  };
  return _Result_map(
    (g: WasmGen) => {
      const body: number[] = concat(
        concat(vec(map((r: WasmRep) => concat([1], valType(r)), g.extra)), g.code),
        [11],
      );
      return concat(uleb(length(body)), body);
    },
    gen(ctx, f.body, [] as WasmRep[]),
  );
};
const tableOf: <A, B>(fns: ({ name: A } & B)[]) => Map<A, { name: A } & B> = <A, B>(
  fns: ({ name: A } & B)[],
) => _Map_fromEntries(map((f: { name: A } & B) => _tuple(f.name, f), fns));
const nameSection: <A>(fns: ({ index: number; name: string } & A)[]) => number[] = <A>(
  fns: ({ index: number; name: string } & A)[],
) => {
  const names: number[] = vec(
    map((f: { index: number; name: string } & A) => concat(uleb(f.index), nameBytes(f.name)), fns),
  );
  return section(0, concat(concat(concat(nameBytes("name"), [1]), uleb(length(names))), names));
};
const emitWasm$ = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  rtStmts: Stmt[],
  rtEnv: Map<string, Scheme>,
): Result<number[], PErr[]> => {
  const tys: {
    ctors: Map<string, WasmCtor>;
    bases: Map<string, number>;
    types: number[][];
    errs: PErr[];
  } = collectTypes(stmts);
  const user: { fns: WasmFn[]; failed: string[]; errs: PErr[] } = collectFns(
    stmts,
    env,
    tys.bases,
    0,
    true,
  );
  const helpers: { fns: WasmFn[]; failed: string[]; errs: PErr[] } = collectFns(
    rtStmts,
    rtEnv,
    new Map<string, number>(),
    length(user.fns),
    false,
  );
  const rt: Map<string, WasmFn> = tableOf(helpers.fns);
  const failed: Set<string> = _Set_fromArray(user.failed);
  const bodies: Result<number[], PErr[]>[] = concat(
    map((f: WasmFn) => fnBody(tableOf(user.fns), rt, tys.ctors, failed, f), user.fns),
    map(
      (f: WasmFn) => fnBody(rt, rt, new Map<string, WasmCtor>(), new Set<string>(), f),
      helpers.fns,
    ),
  );
  const all: WasmFn[] = concat(user.fns, helpers.fns);
  const structs: number = length(tys.types);
  const recGroup: number[][] = structs === 0 ? ([] as number[][]) : [concat([78], vec(tys.types))];
  return ((_v) =>
    _v.length === 0
      ? (Ok(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    [0, 97, 115, 109, 1, 0, 0, 0],
                    section(
                      1,
                      vec(
                        concat(
                          recGroup,
                          map(
                            (f: WasmFn) =>
                              concat(
                                concat(concat([96], vec(map(valType, f.sig.params))), [1]),
                                valType(f.sig.result),
                              ),
                            all,
                          ),
                        ),
                      ),
                    ),
                  ),
                  section(3, vec(map((f: WasmFn) => uleb(structs + f.index), all))),
                ),
                section(
                  7,
                  vec(
                    map(
                      (f: WasmFn) => concat(concat(nameBytes(f.name), [0]), uleb(f.index)),
                      filter((f: WasmFn) => f.exported, all),
                    ),
                  ),
                ),
              ),
              section(
                10,
                vec(
                  _Array_flatMap(
                    (b: Result<number[], PErr[]>) =>
                      _Result_match(
                        b,
                        () => [] as number[][],
                        (x) => [x],
                      ),
                    bodies,
                  ),
                ),
              ),
            ),
            nameSection(all),
          ),
        ) as Result<number[], PErr[]>)
      : ((errs) => Err(errs) as Result<number[], PErr[]>)(_v))(
    concat(concat(concat(tys.errs, user.errs), helpers.errs), _Array_flatMap(errsOf, bodies)),
  );
};
/**
 * The wasm module for a checked program and its inferred env: the variants'
 * struct types in one rec group (0x4E), every top-level function in
 * declaration order, `export`ed ones exported by name, then the runtime
 * helpers (`runtime.mochi`), checked the same way. A function's type index
 * follows the struct types.
 */
export const emitWasm: _Curry<
  [stmts: Stmt[], env: Map<string, Scheme>, rtStmts: Stmt[], rtEnv: Map<string, Scheme>],
  Result<number[], PErr[]>
> = _curry(4, emitWasm$);
