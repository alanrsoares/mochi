import type { Expr, InterpPart, LamParam, MatchArm, PatField, Pattern, Stmt } from "../ast/ast";
import type { Row, SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmFnTy, WasmRec, WasmRep } from "./code";
import type { MonoLib } from "./mono";
import type { WasmArrow, WasmCtor, WasmSig } from "./layout";
import type {
  WasmCtx,
  WasmExtern,
  WasmFn,
  WasmGen,
  WasmGlobal,
  WasmLocal,
  WasmPap,
  WasmXPos,
} from "./context";
import type { WasmImport } from "./imports";
import type { WasmBnd } from "./boundary";
import type { LiftItem } from "./lift";
import type { WasmStub } from "./closures";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_set,
  _Option_exists,
  _Option_flatMap,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_match,
  _Result_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Str_split,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _recur,
  _setAdd,
  _tuple,
  add,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { children, interpExprs } from "../ast/walk";
import { freeRefs } from "../ast/names";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Code from "./code";
import * as Context from "./context";
import {
  RStr,
  RNever,
  unsupportedAt,
  unsupported,
  valType,
  isRef,
  uleb,
  flat,
  vec,
  utf8,
  indexed,
  errsOf,
  entry,
  OwnTy,
  slotsOf,
} from "./code";
import { optTy, widenLits, repOf } from "./keys";
import { sigOf, sigIn, collectTypes } from "./layout";
import { collRoots } from "./context";
import { eqShape, eqParts, eqReach, eqTypes, cmpTypes, eqFns, cmpFns } from "./compare";
import { hostImports } from "./imports";
import { crossings, crossText, crossSlots, crossFns } from "./boundary";
import { withOrd, showText, showTypes, showFns } from "./show";
import { externsOf, externImports, externVals, externCalls } from "./extern";
import { lowerProgram } from "./lower";
import { envType, stubsOf, stubFns, papsOf } from "./closures";
import { both, fitTo, gen, ctxOf } from "./gen";
import { encodeModule } from "./binary";
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return Some(name) as Option<string>;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<string>;
    }
  }
};
const stmtKind: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      return "top-level value";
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
const fnOf: <A, B, C>(
  name: string,
  params: LamParam[],
  body: A,
  exported: boolean,
  index: B,
  env: Map<string, Scheme>,
  sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & C>,
  tys: Map<string, Ty>,
  convertible: Set<string>,
  sp: SpanAt,
) => Result<
  {
    name: string;
    index: B;
    sig: { result: WasmRep; params: WasmRep[] } & C;
    params: string[];
    body: A;
    exported: boolean;
    tys: Map<string, Ty>;
  },
  HookErr[]
> = _curry(
  10,
  <A, B, C>(
    name: string,
    params: LamParam[],
    body: A,
    exported: boolean,
    index: B,
    env: Map<string, Scheme>,
    sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & C>,
    tys: Map<string, Ty>,
    convertible: Set<string>,
    sp: SpanAt,
  ) => {
    const names: string[] = _Array_flatMap(
      (p: LamParam) => _Option_mapOr([] as string[], (n: string) => [n], paramName(p)),
      params,
    );
    return length(params) === 0
      ? (unsupported(`nullary function '${name}'`, sp) as Result<
          {
            name: string;
            index: B;
            sig: { result: WasmRep; params: WasmRep[] } & C;
            params: string[];
            body: A;
            exported: boolean;
            tys: Map<string, Ty>;
          },
          HookErr[]
        >)
      : length(names) !== length(params)
        ? (unsupported(`parameter pattern in '${name}'`, sp) as Result<
            {
              name: string;
              index: B;
              sig: { result: WasmRep; params: WasmRep[] } & C;
              params: string[];
              body: A;
              exported: boolean;
              tys: Map<string, Ty>;
            },
            HookErr[]
          >)
        : ((_v) =>
            _v._tag === "Some" &&
            (({ value: sig }) =>
              exported &&
              !_Set_has(name, convertible) &&
              length(filter(isRef, concat([sig.result], sig.params))) > 0)(_v)
              ? (({ value: sig }) =>
                  unsupported(
                    `function, Set, Map or optional record field in the signature of exported '${name}' (exports convert number, bool, string, records, variants and arrays)`,
                    sp,
                  ) as Result<
                    {
                      name: string;
                      index: B;
                      sig: { result: WasmRep; params: WasmRep[] } & C;
                      params: string[];
                      body: A;
                      exported: boolean;
                      tys: Map<string, Ty>;
                    },
                    HookErr[]
                  >)(_v)
              : _v._tag === "Some"
                ? (({ value: sig }) =>
                    Ok({
                      name: name,
                      index: index,
                      sig: sig,
                      params: names,
                      body: body,
                      exported: exported,
                      tys: tys,
                    }) as Result<
                      {
                        name: string;
                        index: B;
                        sig: { result: WasmRep; params: WasmRep[] } & C;
                        params: string[];
                        body: A;
                        exported: boolean;
                        tys: Map<string, Ty>;
                      },
                      HookErr[]
                    >)(_v)
                : _v._tag === "None"
                  ? (unsupported(
                      `type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`,
                      sp,
                    ) as Result<
                      {
                        name: string;
                        index: B;
                        sig: { result: WasmRep; params: WasmRep[] } & C;
                        params: string[];
                        body: A;
                        exported: boolean;
                        tys: Map<string, Ty>;
                      },
                      HookErr[]
                    >)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(
            _Option_flatMap((s: Scheme) => sigFor(s.ty, length(names)), _Map_get(name, env)),
          );
  },
);
const globalOf = (
  name: string,
  body: Expr,
  exported: boolean,
  env: Map<string, Scheme>,
  bases: Map<string, number>,
  tys: Map<string, Ty>,
  sp: SpanAt,
): Result<WasmGlobal, HookErr[]> =>
  exported
    ? (unsupported(`exported top-level value '${name}' (exports are functions)`, sp) as Result<
        WasmGlobal,
        HookErr[]
      >)
    : _Option_match(
        _Option_flatMap((s: Scheme) => repOf(s.ty, bases), _Map_get(name, env)),
        () =>
          unsupported(
            `type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`,
            sp,
          ) as Result<WasmGlobal, HookErr[]>,
        (rep) =>
          Ok({ name: name, index: 0, rep: rep, body: body, tys: tys, sp: sp }) as Result<
            WasmGlobal,
            HookErr[]
          >,
      );
const collectFns: <A, B>(
  items: ({ stmt: Stmt; tys: Map<string, Ty> } & A)[],
  env: Map<string, Scheme>,
  sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & B>,
  bases: Map<string, number>,
  first: number,
  exportable: boolean,
  convertible: Set<string>,
) => {
  fns: {
    name: string;
    index: number;
    sig: { result: WasmRep; params: WasmRep[] } & B;
    params: string[];
    body: Expr;
    exported: boolean;
    tys: Map<string, Ty>;
  }[];
  failed: string[];
  errs: HookErr[];
  globals: WasmGlobal[];
} = _curry(
  7,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<string, Ty> } & A)[],
    env: Map<string, Scheme>,
    sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & B>,
    bases: Map<string, number>,
    first: number,
    exportable: boolean,
    convertible: Set<string>,
  ) =>
    reduce(
      _curry(
        2,
        (
          acc: {
            fns: {
              name: string;
              index: number;
              sig: { result: WasmRep; params: WasmRep[] } & B;
              params: string[];
              body: Expr;
              exported: boolean;
              tys: Map<string, Ty>;
            }[];
            failed: string[];
            errs: HookErr[];
            globals: WasmGlobal[];
          },
          item: { stmt: Stmt; tys: Map<string, Ty> } & A,
        ) =>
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
                      sigFor,
                      item.tys,
                      convertible,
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
              : _v._tag === "SLet"
                ? (({ name, value, exported, span: sp }) =>
                    _Result_match(
                      globalOf(name, value, exported && exportable, env, bases, item.tys, sp),
                      (es) => ({
                        ...acc,
                        errs: concat(acc.errs, es),
                        failed: concat(acc.failed, [name]),
                      }),
                      (g) => ({ ...acc, globals: concat(acc.globals, [g]) }),
                    ))(_v)
                : _v._tag === "SType"
                  ? acc
                  : _v._tag === "SExtern"
                    ? acc
                    : ((other) => ({
                        ...acc,
                        errs: concat(acc.errs, unsupportedAt(stmtKind(other), Ast.stmtSpan(other))),
                      }))(_v))(item.stmt),
      ),
      {
        fns: [] as {
          name: string;
          index: number;
          sig: { result: WasmRep; params: WasmRep[] } & B;
          params: string[];
          body: Expr;
          exported: boolean;
          tys: Map<string, Ty>;
        }[],
        globals: [] as WasmGlobal[],
        errs: [] as HookErr[],
        failed: [] as string[],
      },
      items,
    ),
);
const fnBody: <A>(
  shared: {
    cbs: Map<number, number>;
    froms: Map<number, number>;
    tojs: Map<number, number>;
    shows: Map<number, number>;
    cmps: Map<number, number>;
    eqs: Map<number, number>;
    globals: Map<string, WasmGlobal>;
    externs: Map<string, WasmExtern>;
    imports: Map<string, number>;
    strs: Map<string, number>;
    failed: Set<string>;
    paps: Map<string, WasmPap>;
    arrs: Map<number, WasmArr>;
    arrows: Map<number, WasmArrow>;
    bases: Map<string, number>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    ctors: Map<string, WasmCtor>;
    rt: Map<string, WasmFn>;
    fns: Map<string, WasmFn>;
  } & A,
  f: WasmFn,
) => Result<number[], HookErr[]> = _curry(
  2,
  <A>(
    shared: {
      cbs: Map<number, number>;
      froms: Map<number, number>;
      tojs: Map<number, number>;
      shows: Map<number, number>;
      cmps: Map<number, number>;
      eqs: Map<number, number>;
      globals: Map<string, WasmGlobal>;
      externs: Map<string, WasmExtern>;
      imports: Map<string, number>;
      strs: Map<string, number>;
      failed: Set<string>;
      paps: Map<string, WasmPap>;
      arrs: Map<number, WasmArr>;
      arrows: Map<number, WasmArrow>;
      bases: Map<string, number>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      ctors: Map<string, WasmCtor>;
      rt: Map<string, WasmFn>;
      fns: Map<string, WasmFn>;
    } & A,
    f: WasmFn,
  ) => {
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
      ...ctxOf(shared, f.tys, scope, length(f.params), true),
      ret: f.sig.result,
    };
    return _Result_map(
      (g: WasmGen) => {
        const fit: WasmGen = fitTo(ctx, g, f.sig.result);
        return entry(fit.extra, fit.code);
      },
      gen(ctx, f.body, [] as WasmRep[]),
    );
  },
);
const maxInitLocals: number = 10000;
const maxLocals: number = 50000;
const initParts: <A>(
  shared: {
    cbs: Map<number, number>;
    froms: Map<number, number>;
    tojs: Map<number, number>;
    shows: Map<number, number>;
    cmps: Map<number, number>;
    eqs: Map<number, number>;
    globals: Map<string, WasmGlobal>;
    externs: Map<string, WasmExtern>;
    imports: Map<string, number>;
    strs: Map<string, number>;
    failed: Set<string>;
    paps: Map<string, WasmPap>;
    arrs: Map<number, WasmArr>;
    arrows: Map<number, WasmArrow>;
    bases: Map<string, number>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    ctors: Map<string, WasmCtor>;
    rt: Map<string, WasmFn>;
    fns: Map<string, WasmFn>;
  } & A,
  globals: WasmGlobal[],
) => Result<WasmGen[], HookErr[]> = _curry(
  2,
  <A>(
    shared: {
      cbs: Map<number, number>;
      froms: Map<number, number>;
      tojs: Map<number, number>;
      shows: Map<number, number>;
      cmps: Map<number, number>;
      eqs: Map<number, number>;
      globals: Map<string, WasmGlobal>;
      externs: Map<string, WasmExtern>;
      imports: Map<string, number>;
      strs: Map<string, number>;
      failed: Set<string>;
      paps: Map<string, WasmPap>;
      arrs: Map<number, WasmArr>;
      arrows: Map<number, WasmArrow>;
      bases: Map<string, number>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      ctors: Map<string, WasmCtor>;
      rt: Map<string, WasmFn>;
      fns: Map<string, WasmFn>;
    } & A,
    globals: WasmGlobal[],
  ) =>
    reduce(
      _curry(2, (acc: Result<WasmGen[], HookErr[]>, g: WasmGlobal) => {
        const ctx: WasmCtx = ctxOf(shared, g.tys, new Map<string, WasmLocal>(), 0, false);
        const fresh: WasmGen = { code: [], rep: RNever as WasmRep, extra: [] };
        const genIn: (a: WasmRep[]) => Result<WasmGen, HookErr[]> = (extra: WasmRep[]) =>
          _Result_map((b: WasmGen) => fitTo(ctx, b, g.rep), gen(ctx, g.body, extra));
        const parts: WasmGen[] = _Result_match(
          acc,
          () => [] as WasmGen[],
          (ps) => ps,
        );
        const last: Option<WasmGen> = _Array_get(length(parts) - 1, parts);
        const full: boolean = _Option_exists(
          (p: WasmGen) => length(p.extra) >= maxInitLocals,
          last,
        );
        const prev: WasmGen[] = full ? parts : _Array_take(length(parts) - 1, parts);
        const cur: WasmGen = full ? fresh : _Option_unwrapOr(fresh, last);
        const placed: Result<[WasmGen[], WasmGen, WasmGen], HookErr[]> = _Result_flatMap(
          (b: WasmGen) =>
            length(b.extra) > maxLocals && length(cur.code) > 0
              ? _Result_map((b2: WasmGen) => _tuple(parts, fresh, b2), genIn([] as WasmRep[]))
              : (Ok(_tuple(prev, cur, b)) as Result<[WasmGen[], WasmGen, WasmGen], HookErr[]>),
          genIn(cur.extra),
        );
        return both(
          acc,
          placed,
          _curry(2, (_: WasmGen[], p: [WasmGen[], WasmGen, WasmGen]) =>
            (([before, into, b]: [WasmGen[], WasmGen, WasmGen]) =>
              concat(before, [
                {
                  code: concat(concat(concat(into.code, b.code), [36]), uleb(g.index)),
                  rep: RNever as WasmRep,
                  extra: b.extra,
                },
              ]))(p),
          ),
        );
      }),
      Ok([] as WasmGen[]) as Result<WasmGen[], HookErr[]>,
      globals,
    ),
);
const earlyReads = (
  fns: WasmFn[],
  globals: WasmGlobal[],
  order: Map<string, number>,
): HookErr[] => {
  const placeOf: (a: string) => Option<number> = (n: string) =>
    _Map_get(_Option_unwrapOr(n, _Array_head(_Str_split("#", n))), order);
  const isFn: Set<string> = _Set_fromArray(map((f: WasmFn) => f.name, fns));
  const refsOf: Map<string, string[]> = _Map_fromEntries(
    map(
      (f: WasmFn) =>
        _tuple(
          f.name,
          map(
            (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
            freeRefs(f.body, _Set_fromArray(f.params)),
          ),
        ),
      fns,
    ),
  );
  const isGlobal: Set<string> = _Set_fromArray(map((g: WasmGlobal) => g.name, globals));
  return _Array_flatMap(
    (ig: [number, WasmGlobal]) =>
      (([i, g]: [number, WasmGlobal]) => {
        const later: Set<string> = _Set_fromArray(
          map((x: WasmGlobal) => x.name, _Array_drop(i, globals)),
        );
        const reached: Set<string> = (() => {
          let todo: string[] = map(
            (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
            freeRefs(g.body, new Set<string>()),
          );
          let seen: Set<string> = new Set<string>();
          while (true) {
            const _step = ((_v) =>
              _v.length === 0
                ? _done(seen)
                : _v.length >= 1
                  ? (([n, ...rest]) =>
                      _Set_has(n, seen)
                        ? _recur(rest, seen)
                        : _recur(
                            concat(rest, _Option_unwrapOr([] as string[], _Map_get(n, refsOf))),
                            _Set_add(n, seen),
                          ))(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(todo);
            if (_step._tag === "recur") {
              [todo, seen] = _step.args;
              continue;
            }
            return _step.value;
          }
        })();
        const here: number = _Option_unwrapOr(-1, placeOf(g.name));
        const laterFn: (a: string) => boolean = (n: string) =>
          _Set_has(n, isFn) && _Option_exists((p: number) => p > here, placeOf(n));
        const $match = _Array_head(
          filter((n: string) => _Set_has(n, isGlobal) && _Set_has(n, later), _Set_toArray(reached)),
        );
        switch ($match._tag) {
          case "Some": {
            const { value: n } = $match;
            return unsupportedAt(
              `top-level value '${g.name}' that reads '${n}' before it is set`,
              g.sp,
            );
          }
          case "None": {
            const $match$ = _Array_head(filter(laterFn, _Set_toArray(reached)));
            switch ($match$._tag) {
              case "Some": {
                const { value: n } = $match$;
                return unsupportedAt(
                  `top-level value '${g.name}' that reaches '${_Option_unwrapOr(n, _Array_head(_Str_split("#", n)))}' before it is defined`,
                  g.sp,
                );
              }
              case "None": {
                return [] as HookErr[];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      })(ig),
    indexed(globals),
  );
};
const tableOf: <A, B>(fns: ({ name: A } & B)[]) => Map<A, { name: A } & B> = <A, B>(
  fns: ({ name: A } & B)[],
) => _Map_fromEntries(map((f: { name: A } & B) => _tuple(f.name, f), fns));
const topOrder: (stmts: Stmt[]) => Map<string, number> = (stmts: Stmt[]) =>
  _Map_fromEntries(
    _Array_flatMap(
      (is: [number, Stmt]) =>
        ((_v) =>
          _v[1]._tag === "SLet"
            ? (([i, { name }]) => [_tuple(name, i)])(
                _v as [[number, Stmt][0], Extract<[number, Stmt][1], { _tag: "SLet" }>],
              )
            : ([] as [string, number][]))(is),
      indexed(stmts),
    ),
  );
const patStrs: (p: Pattern) => [string, SpanAt][] = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PStr") {
        const { value: v, span: sp } = $loopMatch;
        return [_tuple(v, sp)];
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields: fs } = $loopMatch;
        return _Array_flatMap((f: PatField) => patStrs(f.pat), fs);
      }
      if ($loopMatch._tag === "PCtor") {
        const { args: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if ($loopMatch._tag === "PList") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_flatMap(patStrs, alts);
      }
      return [] as [string, SpanAt][];
    }
  }
};
const strLits: (e: Expr) => [string, SpanAt][] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      const { value: v, span: sp } = $match;
      return [_tuple(v, sp)];
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return concat(
        concat(
          [_tuple("", sp)],
          _Array_flatMap((p: InterpPart) => {
            const $match$ = p;
            switch ($match$._tag) {
              case "IPLit": {
                const { value: v } = $match$;
                return [_tuple(v, sp)];
              }
              case "IPExpr": {
                return [] as [string, SpanAt][];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }, parts),
        ),
        _Array_flatMap(strLits, interpExprs(parts)),
      );
    }
    case "EMatch": {
      const { arms } = $match;
      return concat(
        _Array_flatMap((a: MatchArm) => patStrs(a.pattern), arms),
        _Array_flatMap(strLits, children(e)),
      );
    }
    default: {
      return _Array_flatMap(strLits, children(e));
    }
  }
};
const hasStr: (ty: Ty) => boolean = (ty: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
      ? true
      : _v._tag === "TyCon"
        ? (({ args: xs }) => _Option_isSome(_Array_find(hasStr, xs)))(_v)
        : _v._tag === "TyFn"
          ? (({ from: a, to: b }) => hasStr(a) || hasStr(b))(_v)
          : _v._tag === "TyRecord"
            ? (({ row }) => rowHasStr(row))(_v)
            : false)(widenLits(ty));
const rowHasStr: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, optional: fo, rest } = $match;
      const ty: Ty = optTy(ft, fo);
      return hasStr(ty) || rowHasStr(rest);
    }
    default: {
      return false;
    }
  }
};
const stringsOf: <A, B, C>(
  low: { items: ({ stmt: Stmt } & A)[]; types: Ty[] } & B,
  tys: {
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
    roots: number[];
  } & C,
  text: string[],
) => { names: string[]; errs: HookErr[]; used: boolean } = _curry(
  3,
  <A, B, C>(
    low: { items: ({ stmt: Stmt } & A)[]; types: Ty[] } & B,
    tys: {
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
      roots: number[];
    } & C,
    text: string[],
  ) => {
    const lits: [string, SpanAt][] = concat(
      _Array_flatMap(
        (it: { stmt: Stmt } & A) =>
          ((_v) =>
            _v._tag === "SLet" && _v.value._tag === "ELambda"
              ? (({ value: { body } }) => strLits(body))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "SLet"
                ? (({ value }) => strLits(value))(_v)
                : ([] as [string, SpanAt][]))(it.stmt),
        low.items,
      ),
      map((k: string) => _tuple(k, { start: 0, end: 0 }), text),
    );
    const inStruct: boolean = _Option_isSome(
      _Array_find(
        (i: number) => _Array_contains(RStr as WasmRep, eqParts(eqShape(tys, i))),
        _Array_flatMap((i: number) => eqReach(tys, i), _Array_dedupe(tys.roots)),
      ),
    );
    return {
      names: _Array_dedupe(
        map((ls: [string, SpanAt]) => (([v, ,]: [string, SpanAt]) => v)(ls), lits),
      ),
      errs: _Array_flatMap(
        (ls: [string, SpanAt]) =>
          (([v, sp]: [string, SpanAt]) =>
            _Option_isSome(utf8(v))
              ? ([] as HookErr[])
              : unsupportedAt("string literal with a lone surrogate", sp))(ls),
        lits,
      ),
      used: length(lits) > 0 || _Option_isSome(_Array_find(hasStr, low.types)) || inStruct,
    };
  },
);
const helperCtx: <
  A,
  B,
  C,
  D,
  E,
  F,
  G,
  H,
  I,
  J,
  K,
  L,
  M,
  N,
  O,
  P,
  Q,
  R,
  S,
  T,
  U,
  V,
  W,
  X,
  Y,
  Z,
  T26,
  T27,
  T28,
  T29,
  T30,
  T31,
  T32,
>(
  shared: {
    rt: A;
    fns: A;
    externs: Map<B, C>;
    ctors: Map<D, E>;
    recs: Map<F, G>;
    names: Map<H, I>;
    bases: Map<J, K>;
    arrows: Map<L, M>;
    arrs: Map<N, O>;
    paps: Map<P, Q>;
    globals: Map<R, S>;
    eqs: Map<T, U>;
    cmps: Map<V, W>;
    shows: Map<X, Y>;
    tojs: Map<Z, T26>;
    froms: Map<T27, T28>;
    cbs: Map<T29, T30>;
    failed: Set<T31>;
  } & T32,
) => {
  rt: A;
  fns: A;
  externs: Map<B, C>;
  ctors: Map<D, E>;
  recs: Map<F, G>;
  names: Map<H, I>;
  bases: Map<J, K>;
  arrows: Map<L, M>;
  arrs: Map<N, O>;
  paps: Map<P, Q>;
  globals: Map<R, S>;
  eqs: Map<T, U>;
  cmps: Map<V, W>;
  shows: Map<X, Y>;
  tojs: Map<Z, T26>;
  froms: Map<T27, T28>;
  cbs: Map<T29, T30>;
  failed: Set<T31>;
} & T32 = <
  A,
  B,
  C,
  D,
  E,
  F,
  G,
  H,
  I,
  J,
  K,
  L,
  M,
  N,
  O,
  P,
  Q,
  R,
  S,
  T,
  U,
  V,
  W,
  X,
  Y,
  Z,
  T26,
  T27,
  T28,
  T29,
  T30,
  T31,
  T32,
>(
  shared: {
    rt: A;
    fns: A;
    externs: Map<B, C>;
    ctors: Map<D, E>;
    recs: Map<F, G>;
    names: Map<H, I>;
    bases: Map<J, K>;
    arrows: Map<L, M>;
    arrs: Map<N, O>;
    paps: Map<P, Q>;
    globals: Map<R, S>;
    eqs: Map<T, U>;
    cmps: Map<V, W>;
    shows: Map<X, Y>;
    tojs: Map<Z, T26>;
    froms: Map<T27, T28>;
    cbs: Map<T29, T30>;
    failed: Set<T31>;
  } & T32,
) => ({
  ...shared,
  fns: shared.rt,
  externs: new Map<B, C>(),
  ctors: new Map<D, E>(),
  recs: new Map<F, G>(),
  names: new Map<H, I>(),
  bases: new Map<J, K>(),
  arrows: new Map<L, M>(),
  arrs: new Map<N, O>(),
  paps: new Map<P, Q>(),
  globals: new Map<R, S>(),
  eqs: new Map<T, U>(),
  cmps: new Map<V, W>(),
  shows: new Map<X, Y>(),
  tojs: new Map<Z, T26>(),
  froms: new Map<T27, T28>(),
  cbs: new Map<T29, T30>(),
  failed: new Set<T31>(),
});
const fnDefs: <A, B>(
  fns: WasmFn[],
  bodies: Result<A, B>[],
) => { name: string; sig: WasmFnTy; body: A }[] = _curry(
  2,
  <A, B>(fns: WasmFn[], bodies: Result<A, B>[]) =>
    _Array_flatMap(
      (jf: [number, WasmFn]) =>
        (([j, f]: [number, WasmFn]) =>
          ((_v) =>
            _v._tag === "Some" && _v.value._tag === "Ok"
              ? (({ value: { value: body } }) => [
                  {
                    name: f.name,
                    sig: OwnTy(
                      concat(
                        concat(concat([96], vec(map(valType, f.sig.params))), [1]),
                        valType(f.sig.result),
                      ),
                    ),
                    body: body,
                  },
                ])(
                  _v as Extract<Option<Result<A, B>>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<Result<A, B>>, { _tag: "Some" }>["value"],
                      { _tag: "Ok" }
                    >;
                  },
                )
              : ([] as { name: string; sig: WasmFnTy; body: A }[]))(_Array_get(j, bodies)))(jf),
      indexed(fns),
    ),
);
const emitWasm$ = (
  stmts: Stmt[],
  env0: Map<string, Scheme>,
  typedIn: TypeAt[],
  rtStmts: Stmt[],
  rtEnv: Map<string, Scheme>,
  lib0: MonoLib,
): Result<number[], HookErr[]> => {
  const low: {
    items: LiftItem[];
    env: Map<string, Scheme>;
    declEnv: Map<string, Scheme>;
    lib: MonoLib;
    types: Ty[];
    dicts: boolean;
    generic: string[];
    errs: HookErr[];
    taskErrs: HookErr[];
  } = lowerProgram(stmts, env0, typedIn, lib0);
  const laid: {
    ctors: Map<string, WasmCtor>;
    byBase: Map<number, WasmCtor[]>;
    recs: Map<string, WasmRec>;
    arrows: Map<number, WasmArrow>;
    arrs: Map<number, WasmArr>;
    bases: Map<string, number>;
    repSeen: (a: Ty) => Option<WasmRep>;
    names: Map<number, string>;
    types: number[][];
    errs: HookErr[];
    capped: boolean;
    payloads: Ty[];
    roots: number[];
    dicts: boolean;
  } = collectTypes(stmts, low.lib.stmts, low.env, low.lib.env, low.types, low.dicts);
  const showIds: number[] = showTypes(low.items, laid);
  const tys: {
    recs: Map<string, WasmRec>;
    types: number[][];
    ctors: Map<string, WasmCtor>;
    byBase: Map<number, WasmCtor[]>;
    arrows: Map<number, WasmArrow>;
    arrs: Map<number, WasmArr>;
    bases: Map<string, number>;
    repSeen: (a: Ty) => Option<WasmRep>;
    names: Map<number, string>;
    errs: HookErr[];
    capped: boolean;
    payloads: Ty[];
    roots: number[];
    dicts: boolean;
  } = withOrd(laid, showIds);
  const ext: {
    ok: {
      name: string;
      params: WasmXPos[];
      result: WasmXPos;
      sig: WasmSig;
      imp: Option<WasmImport>;
      op: number[];
      val: Option<WasmImport>;
    }[];
    errs: HookErr[];
    failed: string[];
    tasks: boolean;
  } = externsOf(stmts, low, tys);
  const cross: {
    ids: number[];
    wrapped: Set<string>;
    callbacks: number[];
    toJs: number[];
    fromJs: number[];
    values: boolean;
    unions: boolean;
    units: boolean;
    order: boolean;
  } = crossings(low, ext.ok, tys);
  const strs: { names: string[]; errs: HookErr[]; used: boolean } = stringsOf(
    low,
    tys,
    concat(
      crossText(cross.ids, tys),
      _Array_flatMap((i: number) => showText(eqShape(tys, i)), showIds),
    ),
  );
  const host: WasmImport[] = hostImports({
    strings: strs.used,
    values: cross.values,
    unions: cross.unions,
    shows: length(showIds) > 0,
    tasks: ext.tasks,
    callbacks: length(cross.callbacks) > 0,
    units: cross.units,
    order: cross.order,
  });
  const imports: WasmImport[] = concat(
    host,
    map(
      (ni: [string, WasmImport]) => (([, i]: [string, WasmImport]) => i)(ni),
      externImports(ext.ok),
    ),
  );
  const vals: WasmImport[] = map(
    (nv: [string, WasmImport]) => (([, v]: [string, WasmImport]) => v)(nv),
    externVals(ext.ok),
  );
  const firstFn: number = length(imports);
  const user: { fns: WasmFn[]; failed: string[]; errs: HookErr[]; globals: WasmGlobal[] } =
    collectFns(
      low.items,
      low.env,
      _curry(2, (ty: Ty, arity: number) => sigIn(ty, arity, tys)),
      tys.bases,
      firstFn,
      true,
      cross.wrapped,
    );
  const firstHelper: number = firstFn + length(user.fns);
  const helpers: { fns: WasmFn[]; failed: string[]; errs: HookErr[]; globals: WasmGlobal[] } =
    collectFns(
      map((st: Stmt) => ({ stmt: st, tys: new Map<string, Ty>() }), rtStmts),
      rtEnv,
      _curry(2, (ty: Ty, arity: number) => sigOf(ty, arity, new Map<string, number>())),
      new Map<string, number>(),
      firstHelper,
      false,
      new Set<string>(),
    );
  const firstGlobal: number = length(strs.names) + length(vals);
  const globals: WasmGlobal[] = map(
    (ig: [number, WasmGlobal]) =>
      (([i, g]: [number, WasmGlobal]) => ({ ...g, index: firstGlobal + i }))(ig),
    indexed(user.globals),
  );
  const firstStub: number = firstHelper + length(helpers.fns);
  const made: { stubs: WasmStub[]; errs: HookErr[] } = stubsOf(
    user.fns,
    map((g: WasmGlobal) => g.body, globals),
    low.env,
    tys,
    length(tys.types),
    firstStub,
  );
  const startAt: number = firstStub + length(made.stubs);
  const hasInit: boolean = !tys.capped && length(globals) > 0;
  const eqIds: number[] = eqTypes(user.fns, globals, low.env, tys, strs.used);
  const cmpIds: number[] = cmpTypes(user.fns, globals, low.env, tys, strs.used);
  const firstEq: number = startAt + (hasInit ? 1 : 0);
  const firstCmp: number = firstEq + length(eqIds);
  const firstShow: number = firstCmp + length(cmpIds);
  const slots: {
    toJs: Map<number, number>;
    fromJs: Map<number, number>;
    wraps: [string, number][];
    callbacks: Map<number, number>;
    next: number;
  } = crossSlots(cross, user.fns, firstShow + length(showIds));
  const eqs: Map<number, number> = slotsOf(firstEq, eqIds);
  const cmps: Map<number, number> = slotsOf(firstCmp, cmpIds);
  const shows: Map<number, number> = slotsOf(firstShow, showIds);
  const bnd: WasmBnd = {
    imports: _Map_fromEntries(
      map(
        (im: [number, WasmImport]) => (([i, m]: [number, WasmImport]) => _tuple(m.name, i))(im),
        indexed(host),
      ),
    ),
    strs: _Map_fromEntries(
      map(
        (iv: [number, string]) => (([i, v]: [number, string]) => _tuple(v, i))(iv),
        indexed(strs.names),
      ),
    ),
    toJs: slots.toJs,
    fromJs: slots.fromJs,
  };
  const convertersOf: (a: number[], b: Map<number, number>) => Map<number, number> = _curry(
    2,
    (ids: number[], m: Map<number, number>) =>
      _Map_fromEntries(map((i: number) => _tuple(i, _Option_unwrapOr(0, _Map_get(i, m))), ids)),
  );
  const shared: {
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
    cbs: Map<number, number>;
  } = {
    fns: tableOf(user.fns),
    rt: tableOf(helpers.fns),
    ctors: tys.ctors,
    byBase: tys.byBase,
    recs: tys.recs,
    names: tys.names,
    bases: tys.bases,
    arrows: tys.arrows,
    arrs: tys.arrs,
    paps: papsOf(made.stubs, firstStub),
    failed: _Set_fromArray(concat(concat(user.failed, low.generic), ext.failed)),
    strs: bnd.strs,
    imports: bnd.imports,
    externs: externCalls(ext.ok, bnd, length(host), length(strs.names)),
    globals: _Map_fromEntries(map((g: WasmGlobal) => _tuple(g.name, g), globals)),
    eqs: eqs,
    cmps: cmps,
    shows: shows,
    tojs: convertersOf(cross.toJs, bnd.toJs),
    froms: convertersOf(cross.fromJs, bnd.fromJs),
    cbs: slots.callbacks,
  };
  const userBodies: Result<number[], HookErr[]>[] = tys.capped
    ? ([] as Result<number[], HookErr[]>[])
    : map((f: WasmFn) => fnBody(shared, f), user.fns);
  const helperBodies: Result<number[], HookErr[]>[] = tys.capped
    ? ([] as Result<number[], HookErr[]>[])
    : map((f: WasmFn) => fnBody(helperCtx(shared), f), helpers.fns);
  const inits: Result<WasmGen[], HookErr[]> = hasInit
    ? initParts(shared, globals)
    : (Ok([] as WasmGen[]) as Result<WasmGen[], HookErr[]>);
  const parts: WasmGen[] = _Result_unwrapOr([] as WasmGen[], inits);
  const laterParts: WasmGen[] = _Array_drop(1, parts);
  const startFns: { name: string; sig: WasmFnTy; body: number[] }[] = _Option_mapOr(
    [] as { name: string; sig: WasmFnTy; body: number[] }[],
    (p: WasmGen) => [
      {
        name: "__wasm_init",
        sig: OwnTy([96, 0, 0]),
        body: entry(
          p.extra,
          concat(
            p.code,
            flat(
              map(
                (jp: [number, WasmGen]) =>
                  (([j, ,]: [number, WasmGen]) => concat([16], uleb(slots.next + j)))(jp),
                indexed(laterParts),
              ),
            ),
          ),
        ),
      },
    ],
    _Array_head(parts),
  );
  const anyImport: (a: string, b: string) => number = _curry(2, (any: string, str: string) => {
    const $match = _Map_get(any, bnd.imports);
    switch ($match._tag) {
      case "Some": {
        const { value: i } = $match;
        return i;
      }
      case "None": {
        return _Option_unwrapOr(0, _Map_get(str, bnd.imports));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
  const roots: Map<number, number> = collRoots(user.fns);
  return ((_v) =>
    _v.length === 0
      ? (Ok(
          encodeModule({
            types: concat(tys.types, map(envType, made.stubs)),
            imports: imports,
            strs: strs.names,
            vals: vals,
            fns: concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(
                        concat(
                          concat(fnDefs(user.fns, userBodies), fnDefs(helpers.fns, helperBodies)),
                          stubFns(made.stubs),
                        ),
                        startFns,
                      ),
                      eqFns(eqIds, tys, eqs, anyImport("eqAny", "equals"), roots),
                    ),
                    cmpFns(cmpIds, tys, cmps, anyImport("compareAny", "compare"), roots),
                  ),
                  showFns(showIds, tys, bnd, shows, roots),
                ),
                crossFns(cross, user.fns, tys, bnd),
              ),
              map(
                (jp: [number, WasmGen]) =>
                  (([j, p]: [number, WasmGen]) => ({
                    name: `__wasm_init${show(j + 1)}`,
                    sig: OwnTy([96, 0, 0]),
                    body: entry(p.extra, p.code),
                  }))(jp),
                indexed(laterParts),
              ),
            ),
            globals: map((g: WasmGlobal) => g.rep, globals),
            exports: concat(
              map(
                (f: WasmFn) => _tuple(f.name, f.index),
                filter((f: WasmFn) => f.exported && !_Set_has(f.name, cross.wrapped), user.fns),
              ),
              slots.wraps,
            ),
            start: hasInit ? (Some(startAt) as Option<number>) : (None as Option<number>),
            refs: concat(
              map((st: WasmStub) => st.index, made.stubs),
              _Array_flatMap(
                (i: number) =>
                  _Option_mapOr([] as number[], (n: number) => [n], _Map_get(i, slots.callbacks)),
                cross.callbacks,
              ),
            ),
          }),
        ) as Result<number[], HookErr[]>)
      : ((errs) => Err(errs) as Result<number[], HookErr[]>)(_v))(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(concat(concat(low.errs, tys.errs), strs.errs), low.taskErrs),
                  ext.errs,
                ),
                user.errs,
              ),
              helpers.errs,
            ),
            made.errs,
          ),
          _Array_flatMap(errsOf, concat(userBodies, helperBodies)),
        ),
        earlyReads(user.fns, globals, topOrder(stmts)),
      ),
      errsOf(inits),
    ),
  );
};
/**
 * A program's module, or a diagnostic for each construct outside the
 * backend's subset. `rtStmts` are the runtime helpers of `runtime.mochi` and
 * `lib0` the helpers in Mochi of `arrays.mochi` and `strings.mochi`.
 */
export const emitWasm: _Curry<
  [
    stmts: Stmt[],
    env0: Map<string, Scheme>,
    typedIn: TypeAt[],
    rtStmts: Stmt[],
    rtEnv: Map<string, Scheme>,
    lib0: MonoLib,
  ],
  Result<number[], HookErr[]>
> = _curry(6, emitWasm$);
