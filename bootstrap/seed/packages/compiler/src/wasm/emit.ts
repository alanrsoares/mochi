import type { Expr, LamParam, LoopParam, Stmt } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";

/**
 * A wasm value type in the slice: f64 for `number`, i32 for `bool`. `RNever`
 * is a `recur`, which branches away and leaves no value.
 */
export type WasmRep = { _tag: "RF64" } | { _tag: "RI32" } | { _tag: "RNever" };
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
 * The innermost `loop`: its label depth and its parameters' local slots.
 */
export type WasmLoop = { label: number; slots: number[] };
/**
 * `fns` resolves calls, `rt` the runtime helpers operators call. `failed`
 * names functions whose own diagnostic is already reported. `depth` counts
 * enclosing labels for `br`; `tail` marks a value the function returns.
 */
export type WasmCtx = {
  fns: Map<string, WasmFn>;
  rt: Map<string, WasmFn>;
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
export const RNever: WasmRep = { _tag: "RNever" };

const unsupportedAt = (what: string, sp: SpanAt): PErr[] => [
  { message: `wasm: unsupported ${what}`, start: sp.start, end: sp.end },
];
const unsupported: <A>(what: string, sp: SpanAt) => Result<A, PErr[]> = _curry(
  2,
  <A>(what: string, sp: SpanAt) => Err(unsupportedAt(what, sp)) as Result<A, PErr[]>,
);
const valType: (r: WasmRep) => number = (r: WasmRep) => {
  const $match = r;
  switch ($match._tag) {
    case "RF64": {
      return 124;
    }
    case "RI32": {
      return 127;
    }
    case "RNever": {
      return 127;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const join = (a: WasmRep, b: WasmRep): WasmRep => (a._tag === "RNever" ? b : a);
const block = (op: number, rep: WasmRep, body: number[]): number[] =>
  rep._tag === "RNever"
    ? concat(concat([op, 64], body), [11, 0])
    : concat(concat([op, valType(rep)], body), [11]);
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
const repOf: (ty: Ty) => Option<WasmRep> = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? (Some(RF64 as WasmRep) as Option<WasmRep>)
      : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
        ? (Some(RI32 as WasmRep) as Option<WasmRep>)
        : (None as Option<WasmRep>))(widenLits(ty));
const sigOf = (ty: Ty, arity: number): Option<WasmSig> =>
  arity === 0
    ? _Option_map((result: WasmRep) => ({ params: [] as WasmRep[], result: result }), repOf(ty))
    : ((_v) =>
        _v._tag === "TyFn"
          ? (({ from, to }) =>
              _Option_flatMap(
                (r: WasmRep) =>
                  _Option_map(
                    (s: WasmSig) => ({ ...s, params: concat([r], s.params) }),
                    sigOf(to, arity - 1),
                  ),
                repOf(from),
              ))(_v)
          : (None as Option<WasmSig>))(ty);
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
    case "EMatch": {
      return "switch";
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
      : _Option_match(
          _Option_flatMap((s: Scheme) => sigOf(s.ty, length(names)), _Map_get(name, env)),
          () =>
            unsupported(`type of '${name}' (only number and bool, monomorphic)`, sp) as Result<
              WasmFn,
              PErr[]
            >,
          (sig) =>
            Ok({
              name: name,
              index: index,
              sig: sig,
              params: names,
              body: body,
              exported: exported,
            }) as Result<WasmFn, PErr[]>,
        );
};
const collectFns = (
  stmts: Stmt[],
  env: Map<string, Scheme>,
  first: number,
  exportable: boolean,
): { fns: WasmFn[]; failed: string[]; errs: PErr[] } =>
  reduce(
    _curry(2, (acc: { fns: WasmFn[]; failed: string[]; errs: PErr[] }, s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet" && _v.value._tag === "ELambda"
          ? (({ name, value: { params, body }, exported, span: sp }) =>
              _Result_match(
                fnOf(name, params, body, exported && exportable, first + length(acc.fns), env, sp),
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
    _v === "add"
      ? (Some(_tuple(160, RF64 as WasmRep)) as Option<[number, WasmRep]>)
      : _v === "sub"
        ? (Some(_tuple(161, RF64 as WasmRep)) as Option<[number, WasmRep]>)
        : _v === "mul"
          ? (Some(_tuple(162, RF64 as WasmRep)) as Option<[number, WasmRep]>)
          : _v === "div"
            ? (Some(_tuple(163, RF64 as WasmRep)) as Option<[number, WasmRep]>)
            : _v === "lt"
              ? (Some(_tuple(99, RI32 as WasmRep)) as Option<[number, WasmRep]>)
              : _v === "gt"
                ? (Some(_tuple(100, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                : _v === "lte"
                  ? (Some(_tuple(101, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                  : _v === "gte"
                    ? (Some(_tuple(102, RI32 as WasmRep)) as Option<[number, WasmRep]>)
                    : _v === "eq"
                      ? (Some(_tuple(rep._tag === "RF64" ? 97 : 70, RI32 as WasmRep)) as Option<
                          [number, WasmRep]
                        >)
                      : (None as Option<[number, WasmRep]>))(name);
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
                              })())(
                        binOp(op, _Option_unwrapOr(RF64 as WasmRep, _Array_head(s.reps))),
                      ),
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
  return ((_v) =>
    _v._tag === "Some" && (({ value: f }) => eq(length(args), length(f.sig.params)))(_v)
      ? (({ value: f }) =>
          _Result_map(
            (ok: WasmSeq) => ({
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
            })())(_Map_has(name, ctx.scope) ? (None as Option<WasmFn>) : _Map_get(name, ctx.fns));
};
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
              _Option_match(
                _Map_get(name, ctx.scope),
                () =>
                  unsupported(
                    `reference to '${name}' (only parameters and let locals)`,
                    sp,
                  ) as Result<WasmGen, PErr[]>,
                (l) =>
                  Ok({ code: concat([32], uleb(l.slot)), rep: l.rep, extra: extra }) as Result<
                    WasmGen,
                    PErr[]
                  >,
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
                                        }) as Result<WasmGen, PErr[]>)(join(b.rep, d.rep)))(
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
                      : _v._tag === "ERecur"
                        ? (({ args, span: sp }) =>
                            _Option_match(
                              ctx.loopAt,
                              () =>
                                unsupported("recur outside a loop", sp) as Result<WasmGen, PErr[]>,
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
        concat(vec(map((r: WasmRep) => [1, valType(r)], g.extra)), g.code),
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
  const user: { fns: WasmFn[]; failed: string[]; errs: PErr[] } = collectFns(stmts, env, 0, true);
  const helpers: { fns: WasmFn[]; failed: string[]; errs: PErr[] } = collectFns(
    rtStmts,
    rtEnv,
    length(user.fns),
    false,
  );
  const rt: Map<string, WasmFn> = tableOf(helpers.fns);
  const failed: Set<string> = _Set_fromArray(user.failed);
  const bodies: Result<number[], PErr[]>[] = concat(
    map((f: WasmFn) => fnBody(tableOf(user.fns), rt, failed, f), user.fns),
    map((f: WasmFn) => fnBody(rt, rt, new Set<string>(), f), helpers.fns),
  );
  const all: WasmFn[] = concat(user.fns, helpers.fns);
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
                        map(
                          (f: WasmFn) =>
                            concat(
                              concat([96], vec(map((r: WasmRep) => [valType(r)], f.sig.params))),
                              [1, valType(f.sig.result)],
                            ),
                          all,
                        ),
                      ),
                    ),
                  ),
                  section(3, vec(map((f: WasmFn) => uleb(f.index), all))),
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
    concat(concat(user.errs, helpers.errs), _Array_flatMap(errsOf, bodies)),
  );
};
/**
 * The wasm module for a checked program and its inferred env: every
 * top-level function in declaration order, `export`ed ones exported by name,
 * then the runtime helpers (`runtime.mochi`), checked the same way.
 */
export const emitWasm: _Curry<
  [stmts: Stmt[], env: Map<string, Scheme>, rtStmts: Stmt[], rtEnv: Map<string, Scheme>],
  Result<number[], PErr[]>
> = _curry(4, emitWasm$);
