import type { Expr, LamParam, Stmt } from "../ast/ast";
import type { SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { PErr } from "../parser/parser";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { LiftItem, Lifted } from "./lift";
import type { MonoLib } from "./mono";
import type { WasmArrow, WasmCtor, WasmSig } from "./layout";
import type {
  WasmCtx,
  WasmExtern,
  WasmFn,
  WasmGen,
  WasmGlobal,
  WasmInline,
  WasmLocal,
  WasmPap,
  WasmXPos,
} from "./context";
import type { WasmEqShape } from "./compare";
import type { WasmBnd } from "./boundary";
import type { WasmMapLit } from "./lower";
import type { WasmStub } from "./closures";
import type { WasmImport } from "./binary";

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
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_exists,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_match,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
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
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Code from "./code";
import * as Context from "./context";
import {
  freeRefs,
  liftProgram,
  unpattern,
  paramNames,
  etaCtors,
  lowerLists,
  lowerMaps,
  uniqueLocals,
  spanKey,
  uses,
} from "./lift";
import { monomorphize, refKey } from "./mono";
import {
  RF64,
  RI32,
  RNever,
  RRef,
  RStr,
  RUnit,
  arity,
  entry,
  errsOf,
  f64Bytes,
  flat,
  indexed,
  isRef,
  nameBytes,
  sleb,
  strName,
  uleb,
  unsupported,
  unsupportedAt,
  upTo,
  utf8,
  valType,
  vec,
} from "./code";
import {
  aliasNames,
  aliasTys,
  distinctTys,
  mentions,
  mixedMembers,
  opaqueTys,
  repOf,
} from "./keys";
import { collectTypes, sigIn, sigOf } from "./layout";
import { InlineCall, XAny, XRep, calls, collRoots, helperStem, inlineCalls } from "./context";
import {
  EqRecord,
  cmpBody,
  cmpLocal,
  cmpRoots,
  eqBody,
  eqLocal,
  eqParts,
  eqReach,
  eqRoots,
  eqShape,
  tyRoots,
} from "./compare";
import {
  anyReachOf,
  anyTys,
  bndImports,
  bndKeys,
  bndReach,
  callbackBody,
  callbackImport,
  fromJsBody,
  fromJsVal,
  hostCall,
  orderImport,
  outerRep,
  taskImport,
  taskResults,
  toJsBody,
  toJsVal,
  unionImports,
  unitImport,
  valueReach,
  wrapBody,
} from "./boundary";
import { showBody, showImport, showImports, showRoots, showText, withOrd } from "./show";
import { externOf, jsParam } from "./extern";
import {
  bareTaskRefs,
  ctorArity,
  ctorCalls,
  hasStr,
  isListAt,
  listTys,
  lowerTaskCalls,
  mapAt,
  mapTys,
  strLits,
  taskArity,
  taskCallTys,
  taskRaw,
  taskRefSpans,
  taskTys,
  withJsxProps,
  withSetRefs,
  zipItems,
} from "./lower";
import { envType, stubBody, stubsOf } from "./closures";
import { both, ctxOf, fitTo, gen } from "./gen";
import { nameSection, section, strImports } from "./binary";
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
  PErr[]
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
          PErr[]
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
            PErr[]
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
                    PErr[]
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
                      PErr[]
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
                      PErr[]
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
): Result<WasmGlobal, PErr[]> =>
  exported
    ? (unsupported(`exported top-level value '${name}' (exports are functions)`, sp) as Result<
        WasmGlobal,
        PErr[]
      >)
    : _Option_match(
        _Option_flatMap((s: Scheme) => repOf(s.ty, bases), _Map_get(name, env)),
        () =>
          unsupported(
            `type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`,
            sp,
          ) as Result<WasmGlobal, PErr[]>,
        (rep) =>
          Ok({ name: name, index: 0, rep: rep, body: body, tys: tys, sp: sp }) as Result<
            WasmGlobal,
            PErr[]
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
  errs: PErr[];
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
            errs: PErr[];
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
        errs: [] as PErr[],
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
) => Result<number[], PErr[]> = _curry(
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
) => Result<WasmGen[], PErr[]> = _curry(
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
      _curry(2, (acc: Result<WasmGen[], PErr[]>, g: WasmGlobal) => {
        const ctx: WasmCtx = ctxOf(shared, g.tys, new Map<string, WasmLocal>(), 0, false);
        const fresh: WasmGen = { code: [], rep: RNever as WasmRep, extra: [] };
        const genIn: (a: WasmRep[]) => Result<WasmGen, PErr[]> = (extra: WasmRep[]) =>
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
        const placed: Result<[WasmGen[], WasmGen, WasmGen], PErr[]> = _Result_flatMap(
          (b: WasmGen) =>
            length(b.extra) > maxLocals && length(cur.code) > 0
              ? _Result_map((b2: WasmGen) => _tuple(parts, fresh, b2), genIn([] as WasmRep[]))
              : (Ok(_tuple(prev, cur, b)) as Result<[WasmGen[], WasmGen, WasmGen], PErr[]>),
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
      Ok([] as WasmGen[]) as Result<WasmGen[], PErr[]>,
      globals,
    ),
);
const globalType: (rep: WasmRep) => number[] = (rep: WasmRep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return concat([99], sleb(i));
    }
    default: {
      const r = $match;
      return valType(r);
    }
  }
};
const globalInit: (rep: WasmRep) => number[] = (rep: WasmRep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat([68], f64Bytes(0));
    }
    case "RStr": {
      return [208, 111];
    }
    case "RRef": {
      const { base: i } = $match;
      return concat([208], sleb(i));
    }
    default: {
      return [65, 0];
    }
  }
};
const earlyReads = (fns: WasmFn[], globals: WasmGlobal[], order: Map<string, number>): PErr[] => {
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
        return _Option_match(
          _Array_head(
            filter(
              (n: string) => _Set_has(n, isGlobal) && _Set_has(n, later),
              _Set_toArray(reached),
            ),
          ),
          () =>
            _Option_match(
              _Array_head(filter(laterFn, _Set_toArray(reached))),
              () => [] as PErr[],
              (n) =>
                unsupportedAt(
                  `top-level value '${g.name}' that reaches '${_Option_unwrapOr(n, _Array_head(_Str_split("#", n)))}' before it is defined`,
                  g.sp,
                ),
            ),
          (n) =>
            unsupportedAt(`top-level value '${g.name}' that reads '${n}' before it is set`, g.sp),
        );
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
const emitWasm$ = (
  stmts: Stmt[],
  env0: Map<string, Scheme>,
  typedIn: TypeAt[],
  rtStmts: Stmt[],
  rtEnv: Map<string, Scheme>,
  lib0: MonoLib,
): Result<number[], PErr[]> => {
  const lib: MonoLib = {
    ...lib0,
    stmts: map((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
          return Ast.SLet(n, nsp, annot, unpattern(value), exported, doc, sp);
        }
        default: {
          const other = $match;
          return other;
        }
      }
    }, lib0.stmts),
  };
  const declared: string[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name: n } = $match;
        return [n];
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
  const opaque: Set<string> = _Set_fromArray(
    concat(
      _Array_flatMap(
        (s: Stmt) =>
          ((_v) =>
            _v._tag === "SType" &&
            _v.params.length === 0 &&
            _v.ctors.length === 0 &&
            _v.alias._tag === "None" &&
            _v.aliasType._tag === "None"
              ? (({ name: n }) => [n])(
                  _v as Extract<Stmt, { _tag: "SType" }> & {
                    alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                    aliasType: Extract<
                      Extract<Stmt, { _tag: "SType" }>["aliasType"],
                      { _tag: "None" }
                    >;
                  },
                )
              : ([] as string[]))(s),
        stmts,
      ),
      _Array_contains("VNode", declared) ? ([] as string[]) : ["VNode"],
    ),
  );
  const replaced: Set<string> = _Set_union(opaque, _Set_fromArray(aliasNames));
  const typed0: TypeAt[] = map(
    (t: TypeAt) => (mentions(replaced, t.ty) ? { ...t, ty: opaqueTys(opaque, aliasTys(t.ty)) } : t),
    typedIn,
  );
  const taskExts: Map<string, number> = _Map_fromEntries(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SExtern": {
          const { name } = $match;
          return _Option_mapOr(
            [] as [string, number][],
            (n: number) => [_tuple(name, n)],
            _Option_flatMap((sc: Scheme) => taskArity(sc.ty), _Map_get(name, env0)),
          );
        }
        default: {
          return [] as [string, number][];
        }
      }
    }, stmts),
  );
  const env: Map<string, Scheme> = _Map_fromEntries(
    _Array_flatMap(
      (n: string) =>
        _Option_mapOr(
          [] as [string, Scheme][],
          (sc: Scheme) => [
            _tuple(n, {
              ...sc,
              ty: opaqueTys(opaque, aliasTys(_Map_has(n, taskExts) ? taskRaw(sc.ty) : sc.ty)),
            }),
          ],
          _Map_get(n, env0),
        ),
      _Map_keys(env0),
    ),
  );
  const typed1: TypeAt[] = withJsxProps(stmts, withSetRefs(stmts, typed0));
  const tyAt: Map<string, Ty> = reduce(
    _curry(2, (m: Map<string, Ty>, t: TypeAt) => _Map_set(spanKey(t.span), t.ty, m)),
    new Map<string, Ty>(),
    typed1,
  );
  const lets: Set<string> = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n } = $match;
          return [n];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
  const plain: Stmt[] = map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
        const low: Expr = unpattern(
          lowerMaps(
            lowerLists(
              uniqueLocals(
                lowerTaskCalls(value, taskExts, taskRefSpans(value, taskExts)),
                new Map<string, string>(),
              ),
              (lsp: SpanAt) => isListAt(tyAt, lsp),
            ),
            (msp: SpanAt) => _Option_map((mk: WasmMapLit) => mk.ns, mapAt(tyAt, msp)),
          ),
        );
        const free: Set<string> = _Set_fromArray(
          map(
            (r: [string, SpanAt]) => (([f, rsp]: [string, SpanAt]) => refKey(f, rsp))(r),
            freeRefs(low, new Set<string>()),
          ),
        );
        return Ast.SLet(
          n,
          nsp,
          annot,
          etaCtors(low, ctorArity(tyAt, lets, free)),
          exported,
          doc,
          sp,
        );
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
  const typed: TypeAt[] = concat(
    concat(typed1, ctorCalls(plain, tyAt) as TypeAt[]),
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return concat(
            concat(
              concat(listTys(value, tyAt) as TypeAt[], mapTys(value, tyAt) as TypeAt[]),
              taskTys(value, tyAt) as TypeAt[],
            ),
            taskCallTys(value, taskExts, taskRefSpans(value, taskExts), env0, tyAt) as TypeAt[],
          );
        }
        default: {
          return [] as TypeAt[];
        }
      }
    }, stmts),
  );
  const mono: {
    items: LiftItem[];
    env: Map<string, Scheme>;
    errs: PErr[];
    generic: string[];
    instTys: Ty[];
  } = monomorphize(plain, env, typed, lib);
  const lifted: { stmts: Stmt[]; lifted: Lifted[] } = liftProgram(mono.items);
  const progItems: LiftItem[] = concat(
    zipItems(lifted.stmts, mono.items),
    map((l: Lifted) => ({ stmt: l.stmt, tys: l.tys }), lifted.lifted),
  );
  const progEnv: Map<string, Scheme> = reduce(
    _curry(2, (m: Map<string, Scheme>, l: Lifted) =>
      _Map_set(
        l.name,
        {
          vars: [] as number[],
          rvars: [] as number[],
          ty: l.ty,
          eq: [] as number[],
          ord: [] as number[],
          eqRows: [] as number[],
          ordRows: [] as number[],
        },
        m,
      ),
    ),
    mono.env,
    lifted.lifted,
  );
  const allTys: Ty[] = distinctTys(
    concat(
      concat(
        map((t: TypeAt) => t.ty, typed),
        mono.instTys,
      ),
      map((l: Lifted) => l.ty, lifted.lifted),
    ),
  );
  const dictName: Set<string> = _Set_fromArray(["Dict"]);
  const dicts: boolean = _Option_isSome(
    _Array_find((t: TypeAt) => mentions(dictName, t.ty), typedIn),
  );
  const tys0: {
    ctors: Map<string, WasmCtor>;
    byBase: Map<number, WasmCtor[]>;
    recs: Map<string, WasmRec>;
    arrows: Map<number, WasmArrow>;
    arrs: Map<number, WasmArr>;
    bases: Map<string, number>;
    repSeen: (a: Ty) => Option<WasmRep>;
    names: Map<number, string>;
    types: number[][];
    errs: PErr[];
    capped: boolean;
    payloads: Ty[];
    roots: number[];
    dicts: boolean;
  } = collectTypes(stmts, lib.stmts, progEnv, lib.env, allTys, dicts);
  const distinct: (a: number[]) => number[] = _Array_dedupe;
  const called: Set<string> = _Set_fromArray(
    _Array_flatMap(
      (n: string) =>
        ((_v) =>
          _v._tag === "Some" && _v.value[1]._tag === "InlineCall"
            ? (({ value: [, { to }] }) => [n, to])(
                _v as Extract<Option<[number, WasmInline]>, { _tag: "Some" }> & {
                  value: [
                    Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][0],
                    Extract<
                      Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][1],
                      { _tag: "InlineCall" }
                    >,
                  ];
                },
              )
            : [n])(_Map_get(helperStem(n), inlineCalls)),
      _Array_flatMap(
        (it: LiftItem) =>
          ((_v) =>
            _v._tag === "SLet" && _v.value._tag === "ELambda"
              ? (({ value: { params, body } }) =>
                  map(
                    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
                    freeRefs(body, _Set_fromArray(paramNames(params))),
                  ))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "SLet"
                ? (({ value }) =>
                    map(
                      (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
                      freeRefs(value, new Set<string>()),
                    ))(_v)
                : ([] as string[]))(it.stmt),
        progItems,
      ),
    ),
  );
  const externs: [
    string,
    Result<
      {
        name: string;
        params: WasmXPos[];
        result: WasmXPos;
        sig: WasmSig;
        imp: Option<WasmImport>;
        op: number[];
        val: Option<WasmImport>;
      },
      PErr[]
    >,
  ][] = _Array_flatMap(
    (se: [Stmt, Map<string, Scheme>]) =>
      (([st, e]: [Stmt, Map<string, Scheme>]) =>
        ((_v) =>
          _v._tag === "SExtern" &&
          (({ name, module: modName, imported, curried, span: sp }) =>
            modName !== "wasm" && _Set_has(name, called))(_v)
            ? (({ name, module: modName, imported, curried, span: sp }) => [
                _tuple(
                  name,
                  curried
                    ? (unsupported(`curried extern '${name}'`, sp) as Result<
                        {
                          name: string;
                          params: WasmXPos[];
                          result: WasmXPos;
                          sig: WasmSig;
                          imp: Option<WasmImport>;
                          op: number[];
                          val: Option<WasmImport>;
                        },
                        PErr[]
                      >)
                    : externOf(name, modName, imported, e, tys0, sp),
                ),
              ])(_v)
            : ([] as [
                string,
                Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<WasmImport>;
                    op: number[];
                    val: Option<WasmImport>;
                  },
                  PErr[]
                >,
              ][]))(st))(se),
    concat(
      map((st: Stmt) => _tuple(st, env), stmts),
      map((st: Stmt) => _tuple(st, lib.env), lib.stmts),
    ),
  );
  const bndRoots: [string, number[]][] = _Array_flatMap(
    (it: LiftItem) =>
      ((_v) =>
        _v._tag === "SLet" && _v.value._tag === "ELambda"
          ? (({ name, value: { params }, exported }) =>
              _Option_mapOr(
                [] as [string, number[]][],
                (reach: number[]) => [_tuple(name, reach)],
                _Option_flatMap(
                  (sig: WasmSig) =>
                    length(filter(isRef, concat([sig.result], sig.params))) === 0
                      ? sig.result._tag === "RUnit"
                        ? (Some([] as number[]) as Option<number[]>)
                        : (None as Option<number[]>)
                      : bndReach(tys0, sig),
                  _Option_flatMap(
                    (s: Scheme) => sigIn(s.ty, length(params), tys0),
                    exported ? _Map_get(name, progEnv) : (None as Option<Scheme>),
                  ),
                ),
              ))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : ([] as [string, number[]][]))(it.stmt),
    progItems,
  );
  const convertible: Set<string> = _Set_fromArray(
    map((nr: [string, number[]]) => (([n, ,]: [string, number[]]) => n)(nr), bndRoots),
  );
  const externReach: number[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            sig: WasmSig;
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      ((_v) =>
        _v[1]._tag === "Ok"
          ? (([, { value: x }]) => _Option_unwrapOr([] as number[], bndReach(tys0, x.sig)))(
              _v as [
                [
                  string,
                  Result<
                    {
                      sig: WasmSig;
                      name: string;
                      params: WasmXPos[];
                      result: WasmXPos;
                      imp: Option<WasmImport>;
                      op: number[];
                      val: Option<WasmImport>;
                    },
                    PErr[]
                  >,
                ][0],
                Extract<
                  [
                    string,
                    Result<
                      {
                        sig: WasmSig;
                        name: string;
                        params: WasmXPos[];
                        result: WasmXPos;
                        imp: Option<WasmImport>;
                        op: number[];
                        val: Option<WasmImport>;
                      },
                      PErr[]
                    >,
                  ][1],
                  { _tag: "Ok" }
                >,
              ],
            )
          : ([] as number[]))(nr),
    externs,
  );
  const externBool: boolean = _Option_isSome(
    _Array_find(
      (
        nr: [
          string,
          Result<
            {
              sig: WasmSig;
              params: WasmXPos[];
              result: WasmXPos;
              val: Option<WasmImport>;
              name: string;
              imp: Option<WasmImport>;
              op: number[];
            },
            PErr[]
          >,
        ],
      ) =>
        ((_v) =>
          _v[1]._tag === "Ok"
            ? (([, { value: x }]) =>
                _Array_contains(RI32 as WasmRep, x.sig.params) ||
                _Array_contains(XAny as WasmXPos, x.params) ||
                x.result._tag === "XAny" ||
                (_Option_isSome(x.val) && eq(x.result, XRep(RI32 as WasmRep))))(
                _v as [
                  [
                    string,
                    Result<
                      {
                        sig: WasmSig;
                        params: WasmXPos[];
                        result: WasmXPos;
                        val: Option<WasmImport>;
                        name: string;
                        imp: Option<WasmImport>;
                        op: number[];
                      },
                      PErr[]
                    >,
                  ][0],
                  Extract<
                    [
                      string,
                      Result<
                        {
                          sig: WasmSig;
                          params: WasmXPos[];
                          result: WasmXPos;
                          val: Option<WasmImport>;
                          name: string;
                          imp: Option<WasmImport>;
                          op: number[];
                        },
                        PErr[]
                      >,
                    ][1],
                    { _tag: "Ok" }
                  >,
                ],
              )
            : false)(nr),
      externs,
    ),
  );
  const showIdxs: number[] = distinct(
    _Array_flatMap(
      (i: number) => eqReach(tys0, i),
      distinct(
        _Array_flatMap((it: LiftItem) => {
          const $match = it.stmt;
          switch ($match._tag) {
            case "SLet": {
              const { value } = $match;
              return showRoots(value, it.tys, tys0);
            }
            default: {
              return [] as number[];
            }
          }
        }, progItems),
      ),
    ),
  );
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
    errs: PErr[];
    capped: boolean;
    payloads: Ty[];
    roots: number[];
    dicts: boolean;
  } = withOrd(tys0, showIdxs);
  const taskIdxs: number[] = distinct(
    _Array_flatMap((t: Ty) => valueReach(tys, t), _Array_flatMap(taskResults, allTys)),
  );
  const usesTask: boolean = _Set_has("__wasm_jsTask", called);
  const unionMembers: Ty[] = _Array_flatMap(mixedMembers, allTys);
  const usesUnion: boolean = length(unionMembers) > 0;
  const unionIdxs: number[] = distinct(_Array_flatMap((t: Ty) => valueReach(tys, t), unionMembers));
  const anyFlags: Map<string, boolean[]> = _Map_fromEntries(
    _Array_flatMap(
      (
        nr: [
          string,
          Result<
            {
              params: WasmXPos[];
              name: string;
              result: WasmXPos;
              sig: WasmSig;
              imp: Option<WasmImport>;
              op: number[];
              val: Option<WasmImport>;
            },
            PErr[]
          >,
        ],
      ) =>
        ((_v) =>
          _v[1]._tag === "Ok"
            ? (([n, { value: x }]) =>
                _Array_contains(XAny as WasmXPos, x.params)
                  ? [
                      _tuple(
                        n,
                        map((p: WasmXPos) => p._tag === "XAny", x.params),
                      ),
                    ]
                  : ([] as [string, boolean[]][]))(
                _v as [
                  [
                    string,
                    Result<
                      {
                        params: WasmXPos[];
                        name: string;
                        result: WasmXPos;
                        sig: WasmSig;
                        imp: Option<WasmImport>;
                        op: number[];
                        val: Option<WasmImport>;
                      },
                      PErr[]
                    >,
                  ][0],
                  Extract<
                    [
                      string,
                      Result<
                        {
                          params: WasmXPos[];
                          name: string;
                          result: WasmXPos;
                          sig: WasmSig;
                          imp: Option<WasmImport>;
                          op: number[];
                          val: Option<WasmImport>;
                        },
                        PErr[]
                      >,
                    ][1],
                    { _tag: "Ok" }
                  >,
                ],
              )
            : ([] as [string, boolean[]][]))(nr),
      externs,
    ),
  );
  const anyAt: Ty[] = _Array_flatMap((it: LiftItem) => {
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
  }, progItems);
  const anyReach: number[] = distinct(_Array_flatMap((t: Ty) => anyReachOf(tys, t), anyAt));
  const cbIdxs: number[] = distinct(
    _Array_flatMap(
      (t: Ty) =>
        ((_v) =>
          _v[0]._tag === "TyFn" &&
          _v[1]._tag === "Some" &&
          _v[1].value._tag === "RRef" &&
          (([
            { from: a, to: b },
            {
              value: { base: i },
            },
          ]) => _Map_has(i, tys.arrows))(
            _v as [
              Extract<[Ty, Option<WasmRep>][0], { _tag: "TyFn" }>,
              Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }> & {
                value: Extract<
                  Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }>["value"],
                  { _tag: "RRef" }
                >;
              },
            ],
          )
            ? (([
                { from: a, to: b },
                {
                  value: { base: i },
                },
              ]) =>
                ((ok: (a: Ty) => boolean) => (ok(a) && ok(b) ? [i] : ([] as number[])))((u: Ty) =>
                  ((_v) =>
                    _v._tag === "Some" && _v.value._tag === "RRef"
                      ? length(valueReach(tys, u)) > 0
                      : _v._tag === "Some"
                        ? true
                        : _v._tag === "None"
                          ? false
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(repOf(u, tys.bases)),
                ))(
                _v as [
                  Extract<[Ty, Option<WasmRep>][0], { _tag: "TyFn" }>,
                  Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }> & {
                    value: Extract<
                      Extract<[Ty, Option<WasmRep>][1], { _tag: "Some" }>["value"],
                      { _tag: "RRef" }
                    >;
                  },
                ],
              )
            : ([] as number[]))(_tuple(t, repOf(t, tys.bases))),
      anyAt,
    ),
  );
  const bndIdxs: number[] = distinct(
    concat(
      concat(
        concat(
          concat(
            _Array_flatMap(
              (nr: [string, number[]]) => (([, r]: [string, number[]]) => r)(nr),
              bndRoots,
            ),
            externReach,
          ),
          anyReach,
        ),
        taskIdxs,
      ),
      unionIdxs,
    ),
  );
  const bndLits: [string, SpanAt][] = map(
    (k: string) => _tuple(k, { start: 0, end: 0 }),
    concat(
      _Array_flatMap((i: number) => bndKeys(eqShape(tys, i)), bndIdxs),
      _Array_flatMap((i: number) => showText(eqShape(tys, i)), showIdxs),
    ),
  );
  const lits: [string, SpanAt][] = concat(
    _Array_flatMap(
      (it: LiftItem) =>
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
      progItems,
    ),
    bndLits,
  );
  const litNames: string[] = _Array_dedupe(
    map((ls: [string, SpanAt]) => (([v, ,]: [string, SpanAt]) => v)(ls), lits),
  );
  const litErrs: PErr[] = _Array_flatMap(
    (ls: [string, SpanAt]) =>
      (([v, sp]: [string, SpanAt]) =>
        _Option_isSome(utf8(v))
          ? ([] as PErr[])
          : unsupportedAt("string literal with a lone surrogate", sp))(ls),
    lits,
  );
  const structStr: boolean = _Option_isSome(
    _Array_find(
      (i: number) => _Array_contains(RStr as WasmRep, eqParts(eqShape(tys, i))),
      _Array_flatMap((i: number) => eqReach(tys, i), distinct(tys.roots)),
    ),
  );
  const usesStr: boolean =
    length(lits) > 0 || _Option_isSome(_Array_find(hasStr, allTys)) || structStr;
  const externOk: {
    name: string;
    params: WasmXPos[];
    result: WasmXPos;
    sig: WasmSig;
    imp: Option<WasmImport>;
    op: number[];
    val: Option<WasmImport>;
  }[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      (([, r]: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ]) =>
        _Result_match(
          r,
          () =>
            [] as {
              name: string;
              params: WasmXPos[];
              result: WasmXPos;
              sig: WasmSig;
              imp: Option<WasmImport>;
              op: number[];
              val: Option<WasmImport>;
            }[],
          (x) => [x],
        ))(nr),
    externs,
  );
  const taskRefErrs: PErr[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return bareTaskRefs(value, taskExts, taskRefSpans(value, taskExts));
      }
      default: {
        return [] as PErr[];
      }
    }
  }, stmts);
  const externErrs: PErr[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      (([, r]: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ]) => errsOf(r))(nr),
    externs,
  );
  const externFailed: string[] = _Array_flatMap(
    (
      nr: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ],
    ) =>
      (([n, r]: [
        string,
        Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
          },
          PErr[]
        >,
      ]) =>
        _Result_match(
          r,
          () => [n],
          () => [] as string[],
        ))(nr),
    externs,
  );
  const unitJs: boolean =
    _Option_isSome(
      _Array_find(
        (i: number) => _Array_contains(RUnit as WasmRep, eqParts(eqShape(tys, i))),
        bndIdxs,
      ),
    ) ||
    _Option_isSome(
      _Array_find(
        (t: Ty) => {
          const $match = t;
          switch ($match._tag) {
            case "TyFn": {
              const { to: u } = $match;
              return eq(repOf(u, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>);
            }
            default: {
              const u = $match;
              return eq(repOf(u, tys.bases), Some(RUnit as WasmRep) as Option<WasmRep>);
            }
          }
        },
        concat(anyAt, unionMembers),
      ),
    );
  const strImported: WasmImport[] = concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  usesStr ? strImports : ([] as WasmImport[]),
                  length(bndIdxs) > 0 || externBool || usesUnion
                    ? bndImports
                    : ([] as WasmImport[]),
                ),
                usesUnion ? [showImport] : ([] as WasmImport[]),
              ),
              length(showIdxs) > 0 ? showImports : ([] as WasmImport[]),
            ),
            usesUnion ? unionImports : ([] as WasmImport[]),
          ),
          usesTask ? [taskImport] : ([] as WasmImport[]),
        ),
        length(cbIdxs) > 0 ? [callbackImport] : ([] as WasmImport[]),
      ),
      unitJs ? [unitImport] : ([] as WasmImport[]),
    ),
    _Option_isSome(
      _Array_find((i: number) => {
        const $match = eqShape(tys, i);
        switch ($match._tag) {
          case "EqRecord": {
            const { r } = $match;
            return r.ord;
          }
          default: {
            return false;
          }
        }
      }, bndIdxs),
    )
      ? [orderImport]
      : ([] as WasmImport[]),
  );
  const externVals: [string, WasmImport][] = _Array_flatMap(
    (x: {
      name: string;
      val: Option<WasmImport>;
      params: WasmXPos[];
      result: WasmXPos;
      sig: WasmSig;
      imp: Option<WasmImport>;
      op: number[];
    }) =>
      _Option_mapOr([] as [string, WasmImport][], (v: WasmImport) => [_tuple(x.name, v)], x.val),
    externOk,
  );
  const externImps: [string, WasmImport][] = _Array_flatMap(
    (x: {
      name: string;
      imp: Option<WasmImport>;
      params: WasmXPos[];
      result: WasmXPos;
      sig: WasmSig;
      op: number[];
      val: Option<WasmImport>;
    }) =>
      _Option_mapOr([] as [string, WasmImport][], (i: WasmImport) => [_tuple(x.name, i)], x.imp),
    externOk,
  );
  return ((imported: WasmImport[]) =>
    ((k: number) =>
      ((user: { fns: WasmFn[]; failed: string[]; errs: PErr[]; globals: WasmGlobal[] }) =>
        ((helpers: { fns: WasmFn[]; failed: string[]; errs: PErr[]; globals: WasmGlobal[] }) =>
          ((all: WasmFn[]) =>
            ((globals: WasmGlobal[]) =>
              ((stubFirst: number) =>
                ((made: { stubs: WasmStub[]; errs: PErr[] }) =>
                  ((stubs: WasmStub[]) =>
                    ((hasInit: boolean) =>
                      ((eqIdxs: number[]) =>
                        ((eqFirst: number) =>
                          ((eqs: Map<number, number>) =>
                            ((cmpIdxs: number[]) =>
                              ((cmpFirst: number) =>
                                ((cmps: Map<number, number>) =>
                                  ((paps: Map<string, WasmPap>) =>
                                    ((showFirst: number) =>
                                      ((shows: Map<number, number>) =>
                                        ((cvFirst: number) =>
                                          ((cbFirst: number) =>
                                            ((cbs: Map<number, number>) =>
                                              ((bnd: WasmBnd) =>
                                                ((shared: {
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
                                                }) =>
                                                  ((bodies: Result<number[], PErr[]>[]) =>
                                                    ((stubBodies: number[][]) =>
                                                      ((initRes: Result<WasmGen[], PErr[]>) =>
                                                        ((laterInits: WasmGen[]) =>
                                                          ((
                                                            anyImport: (
                                                              a: string,
                                                              b: string,
                                                            ) => number,
                                                          ) =>
                                                            ((equals: number) =>
                                                              ((roots: Map<number, number>) =>
                                                                ((eqBodies: number[][]) =>
                                                                  ((strCmp: number) =>
                                                                    ((
                                                                      cmpFns: [
                                                                        string,
                                                                        number[],
                                                                        number[],
                                                                      ][],
                                                                    ) =>
                                                                      ((wrapped: WasmFn[]) =>
                                                                        ((
                                                                          extraFns0: [
                                                                            string,
                                                                            number[],
                                                                            number[],
                                                                          ][],
                                                                        ) =>
                                                                          ((wrapFirst: number) =>
                                                                            ((initFirst: number) =>
                                                                              ((
                                                                                initFns: [
                                                                                  string,
                                                                                  number[],
                                                                                  number[],
                                                                                ][],
                                                                              ) =>
                                                                                ((
                                                                                  init: Result<
                                                                                    number[],
                                                                                    PErr[]
                                                                                  >[],
                                                                                ) =>
                                                                                  ((
                                                                                    extraFns: [
                                                                                      string,
                                                                                      number[],
                                                                                      number[],
                                                                                    ][],
                                                                                  ) =>
                                                                                    ((
                                                                                      startFn: number,
                                                                                    ) =>
                                                                                      ((
                                                                                        structTys: number[][],
                                                                                      ) =>
                                                                                        ((
                                                                                          structs: number,
                                                                                        ) =>
                                                                                          ((
                                                                                            recGroup: number[][],
                                                                                          ) =>
                                                                                            ((
                                                                                              _v,
                                                                                            ) =>
                                                                                              _v.length ===
                                                                                              0
                                                                                                ? (Ok(
                                                                                                    concat(
                                                                                                      concat(
                                                                                                        concat(
                                                                                                          concat(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                concat(
                                                                                                                  concat(
                                                                                                                    concat(
                                                                                                                      [
                                                                                                                        0,
                                                                                                                        97,
                                                                                                                        115,
                                                                                                                        109,
                                                                                                                        1,
                                                                                                                        0,
                                                                                                                        0,
                                                                                                                        0,
                                                                                                                      ],
                                                                                                                      section(
                                                                                                                        1,
                                                                                                                        vec(
                                                                                                                          concat(
                                                                                                                            concat(
                                                                                                                              concat(
                                                                                                                                concat(
                                                                                                                                  concat(
                                                                                                                                    recGroup,
                                                                                                                                    map(
                                                                                                                                      (
                                                                                                                                        im: WasmImport,
                                                                                                                                      ) =>
                                                                                                                                        im.ty,
                                                                                                                                      imported,
                                                                                                                                    ),
                                                                                                                                  ),
                                                                                                                                  map(
                                                                                                                                    (
                                                                                                                                      f: WasmFn,
                                                                                                                                    ) =>
                                                                                                                                      concat(
                                                                                                                                        concat(
                                                                                                                                          concat(
                                                                                                                                            [
                                                                                                                                              96,
                                                                                                                                            ],
                                                                                                                                            vec(
                                                                                                                                              map(
                                                                                                                                                valType,
                                                                                                                                                f
                                                                                                                                                  .sig
                                                                                                                                                  .params,
                                                                                                                                              ),
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                          [
                                                                                                                                            1,
                                                                                                                                          ],
                                                                                                                                        ),
                                                                                                                                        valType(
                                                                                                                                          f
                                                                                                                                            .sig
                                                                                                                                            .result,
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                    all,
                                                                                                                                  ),
                                                                                                                                ),
                                                                                                                                hasInit
                                                                                                                                  ? [
                                                                                                                                      [
                                                                                                                                        96,
                                                                                                                                        0,
                                                                                                                                        0,
                                                                                                                                      ],
                                                                                                                                    ]
                                                                                                                                  : ([] as number[][]),
                                                                                                                              ),
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  i: number,
                                                                                                                                ) =>
                                                                                                                                  concat(
                                                                                                                                    concat(
                                                                                                                                      concat(
                                                                                                                                        [
                                                                                                                                          96,
                                                                                                                                          2,
                                                                                                                                        ],
                                                                                                                                        valType(
                                                                                                                                          RRef(
                                                                                                                                            i,
                                                                                                                                          ),
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                      valType(
                                                                                                                                        RRef(
                                                                                                                                          i,
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                    ),
                                                                                                                                    [
                                                                                                                                      1,
                                                                                                                                      127,
                                                                                                                                    ],
                                                                                                                                  ),
                                                                                                                                eqIdxs,
                                                                                                                              ),
                                                                                                                            ),
                                                                                                                            map(
                                                                                                                              (
                                                                                                                                x: [
                                                                                                                                  string,
                                                                                                                                  number[],
                                                                                                                                  number[],
                                                                                                                                ],
                                                                                                                              ) =>
                                                                                                                                (([
                                                                                                                                  ,
                                                                                                                                  ty,
                                                                                                                                  ,
                                                                                                                                ]: [
                                                                                                                                  string,
                                                                                                                                  number[],
                                                                                                                                  number[],
                                                                                                                                ]) =>
                                                                                                                                  ty)(
                                                                                                                                  x,
                                                                                                                                ),
                                                                                                                              extraFns,
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                    k ===
                                                                                                                      0 &&
                                                                                                                      length(
                                                                                                                        externVals,
                                                                                                                      ) ===
                                                                                                                        0
                                                                                                                      ? ([] as number[])
                                                                                                                      : section(
                                                                                                                          2,
                                                                                                                          vec(
                                                                                                                            concat(
                                                                                                                              concat(
                                                                                                                                map(
                                                                                                                                  (
                                                                                                                                    im: [
                                                                                                                                      number,
                                                                                                                                      WasmImport,
                                                                                                                                    ],
                                                                                                                                  ) =>
                                                                                                                                    (([
                                                                                                                                      i,
                                                                                                                                      m,
                                                                                                                                    ]: [
                                                                                                                                      number,
                                                                                                                                      WasmImport,
                                                                                                                                    ]) =>
                                                                                                                                      concat(
                                                                                                                                        concat(
                                                                                                                                          concat(
                                                                                                                                            strName(
                                                                                                                                              m.module,
                                                                                                                                            ),
                                                                                                                                            strName(
                                                                                                                                              m.name,
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                          [
                                                                                                                                            0,
                                                                                                                                          ],
                                                                                                                                        ),
                                                                                                                                        uleb(
                                                                                                                                          structs +
                                                                                                                                            i,
                                                                                                                                        ),
                                                                                                                                      ))(
                                                                                                                                      im,
                                                                                                                                    ),
                                                                                                                                  indexed(
                                                                                                                                    imported,
                                                                                                                                  ),
                                                                                                                                ),
                                                                                                                                map(
                                                                                                                                  (
                                                                                                                                    v: string,
                                                                                                                                  ) =>
                                                                                                                                    concat(
                                                                                                                                      concat(
                                                                                                                                        nameBytes(
                                                                                                                                          "'",
                                                                                                                                        ),
                                                                                                                                        vec(
                                                                                                                                          map(
                                                                                                                                            (
                                                                                                                                              b: number,
                                                                                                                                            ) => [
                                                                                                                                              b,
                                                                                                                                            ],
                                                                                                                                            _Option_unwrapOr(
                                                                                                                                              [] as number[],
                                                                                                                                              utf8(
                                                                                                                                                v,
                                                                                                                                              ),
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                        ),
                                                                                                                                      ),
                                                                                                                                      [
                                                                                                                                        3,
                                                                                                                                        111,
                                                                                                                                        0,
                                                                                                                                      ],
                                                                                                                                    ),
                                                                                                                                  litNames,
                                                                                                                                ),
                                                                                                                              ),
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  nv: [
                                                                                                                                    string,
                                                                                                                                    WasmImport,
                                                                                                                                  ],
                                                                                                                                ) =>
                                                                                                                                  (([
                                                                                                                                    ,
                                                                                                                                    v,
                                                                                                                                  ]: [
                                                                                                                                    string,
                                                                                                                                    WasmImport,
                                                                                                                                  ]) =>
                                                                                                                                    concat(
                                                                                                                                      concat(
                                                                                                                                        concat(
                                                                                                                                          concat(
                                                                                                                                            strName(
                                                                                                                                              v.module,
                                                                                                                                            ),
                                                                                                                                            strName(
                                                                                                                                              v.name,
                                                                                                                                            ),
                                                                                                                                          ),
                                                                                                                                          [
                                                                                                                                            3,
                                                                                                                                          ],
                                                                                                                                        ),
                                                                                                                                        v.ty,
                                                                                                                                      ),
                                                                                                                                      [
                                                                                                                                        0,
                                                                                                                                      ],
                                                                                                                                    ))(
                                                                                                                                    nv,
                                                                                                                                  ),
                                                                                                                                externVals,
                                                                                                                              ),
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                  ),
                                                                                                                  section(
                                                                                                                    3,
                                                                                                                    vec(
                                                                                                                      concat(
                                                                                                                        concat(
                                                                                                                          concat(
                                                                                                                            concat(
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  f: WasmFn,
                                                                                                                                ) =>
                                                                                                                                  uleb(
                                                                                                                                    structs +
                                                                                                                                      f.index,
                                                                                                                                  ),
                                                                                                                                all,
                                                                                                                              ),
                                                                                                                              map(
                                                                                                                                (
                                                                                                                                  st: WasmStub,
                                                                                                                                ) =>
                                                                                                                                  uleb(
                                                                                                                                    st
                                                                                                                                      .arrow
                                                                                                                                      .code,
                                                                                                                                  ),
                                                                                                                                stubs,
                                                                                                                              ),
                                                                                                                            ),
                                                                                                                            hasInit
                                                                                                                              ? [
                                                                                                                                  uleb(
                                                                                                                                    structs +
                                                                                                                                      k +
                                                                                                                                      length(
                                                                                                                                        all,
                                                                                                                                      ),
                                                                                                                                  ),
                                                                                                                                ]
                                                                                                                              : ([] as number[][]),
                                                                                                                          ),
                                                                                                                          map(
                                                                                                                            (
                                                                                                                              ji: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ],
                                                                                                                            ) =>
                                                                                                                              (([
                                                                                                                                j,
                                                                                                                                ,
                                                                                                                              ]: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ]) =>
                                                                                                                                uleb(
                                                                                                                                  structs +
                                                                                                                                    k +
                                                                                                                                    length(
                                                                                                                                      all,
                                                                                                                                    ) +
                                                                                                                                    (hasInit
                                                                                                                                      ? 1
                                                                                                                                      : 0) +
                                                                                                                                    j,
                                                                                                                                ))(
                                                                                                                                ji,
                                                                                                                              ),
                                                                                                                            indexed(
                                                                                                                              eqIdxs,
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                        map(
                                                                                                                          (
                                                                                                                            jx: [
                                                                                                                              number,
                                                                                                                              [
                                                                                                                                string,
                                                                                                                                number[],
                                                                                                                                number[],
                                                                                                                              ],
                                                                                                                            ],
                                                                                                                          ) =>
                                                                                                                            (([
                                                                                                                              j,
                                                                                                                              ,
                                                                                                                            ]: [
                                                                                                                              number,
                                                                                                                              [
                                                                                                                                string,
                                                                                                                                number[],
                                                                                                                                number[],
                                                                                                                              ],
                                                                                                                            ]) =>
                                                                                                                              uleb(
                                                                                                                                structs +
                                                                                                                                  k +
                                                                                                                                  length(
                                                                                                                                    all,
                                                                                                                                  ) +
                                                                                                                                  (hasInit
                                                                                                                                    ? 1
                                                                                                                                    : 0) +
                                                                                                                                  length(
                                                                                                                                    eqIdxs,
                                                                                                                                  ) +
                                                                                                                                  j,
                                                                                                                              ))(
                                                                                                                              jx,
                                                                                                                            ),
                                                                                                                          indexed(
                                                                                                                            extraFns,
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                  ),
                                                                                                                ),
                                                                                                                length(
                                                                                                                  globals,
                                                                                                                ) ===
                                                                                                                  0
                                                                                                                  ? ([] as number[])
                                                                                                                  : section(
                                                                                                                      6,
                                                                                                                      vec(
                                                                                                                        map(
                                                                                                                          (
                                                                                                                            g: WasmGlobal,
                                                                                                                          ) =>
                                                                                                                            concat(
                                                                                                                              concat(
                                                                                                                                concat(
                                                                                                                                  globalType(
                                                                                                                                    g.rep,
                                                                                                                                  ),
                                                                                                                                  [
                                                                                                                                    1,
                                                                                                                                  ],
                                                                                                                                ),
                                                                                                                                globalInit(
                                                                                                                                  g.rep,
                                                                                                                                ),
                                                                                                                              ),
                                                                                                                              [
                                                                                                                                11,
                                                                                                                              ],
                                                                                                                            ),
                                                                                                                          globals,
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                              ),
                                                                                                              section(
                                                                                                                7,
                                                                                                                vec(
                                                                                                                  concat(
                                                                                                                    map(
                                                                                                                      (
                                                                                                                        f: WasmFn,
                                                                                                                      ) =>
                                                                                                                        concat(
                                                                                                                          concat(
                                                                                                                            nameBytes(
                                                                                                                              f.name,
                                                                                                                            ),
                                                                                                                            [
                                                                                                                              0,
                                                                                                                            ],
                                                                                                                          ),
                                                                                                                          uleb(
                                                                                                                            f.index,
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      filter(
                                                                                                                        (
                                                                                                                          f: WasmFn,
                                                                                                                        ) =>
                                                                                                                          f.exported &&
                                                                                                                          !_Set_has(
                                                                                                                            f.name,
                                                                                                                            convertible,
                                                                                                                          ),
                                                                                                                        all,
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                    map(
                                                                                                                      (
                                                                                                                        jf: [
                                                                                                                          number,
                                                                                                                          WasmFn,
                                                                                                                        ],
                                                                                                                      ) =>
                                                                                                                        (([
                                                                                                                          j,
                                                                                                                          f,
                                                                                                                        ]: [
                                                                                                                          number,
                                                                                                                          WasmFn,
                                                                                                                        ]) =>
                                                                                                                          concat(
                                                                                                                            concat(
                                                                                                                              nameBytes(
                                                                                                                                f.name,
                                                                                                                              ),
                                                                                                                              [
                                                                                                                                0,
                                                                                                                              ],
                                                                                                                            ),
                                                                                                                            uleb(
                                                                                                                              wrapFirst +
                                                                                                                                j,
                                                                                                                            ),
                                                                                                                          ))(
                                                                                                                          jf,
                                                                                                                        ),
                                                                                                                      indexed(
                                                                                                                        wrapped,
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                  ),
                                                                                                                ),
                                                                                                              ),
                                                                                                            ),
                                                                                                            hasInit
                                                                                                              ? section(
                                                                                                                  8,
                                                                                                                  uleb(
                                                                                                                    startFn,
                                                                                                                  ),
                                                                                                                )
                                                                                                              : ([] as number[]),
                                                                                                          ),
                                                                                                          length(
                                                                                                            stubs,
                                                                                                          ) +
                                                                                                            length(
                                                                                                              cbIdxs,
                                                                                                            ) ===
                                                                                                            0
                                                                                                            ? ([] as number[])
                                                                                                            : section(
                                                                                                                9,
                                                                                                                vec(
                                                                                                                  [
                                                                                                                    concat(
                                                                                                                      [
                                                                                                                        3,
                                                                                                                        0,
                                                                                                                      ],
                                                                                                                      vec(
                                                                                                                        concat(
                                                                                                                          map(
                                                                                                                            (
                                                                                                                              st: WasmStub,
                                                                                                                            ) =>
                                                                                                                              uleb(
                                                                                                                                st.index,
                                                                                                                              ),
                                                                                                                            stubs,
                                                                                                                          ),
                                                                                                                          map(
                                                                                                                            (
                                                                                                                              ji: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ],
                                                                                                                            ) =>
                                                                                                                              (([
                                                                                                                                j,
                                                                                                                                ,
                                                                                                                              ]: [
                                                                                                                                number,
                                                                                                                                number,
                                                                                                                              ]) =>
                                                                                                                                uleb(
                                                                                                                                  cbFirst +
                                                                                                                                    j,
                                                                                                                                ))(
                                                                                                                                ji,
                                                                                                                              ),
                                                                                                                            indexed(
                                                                                                                              cbIdxs,
                                                                                                                            ),
                                                                                                                          ),
                                                                                                                        ),
                                                                                                                      ),
                                                                                                                    ),
                                                                                                                  ],
                                                                                                                ),
                                                                                                              ),
                                                                                                        ),
                                                                                                        section(
                                                                                                          10,
                                                                                                          vec(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                concat(
                                                                                                                  concat(
                                                                                                                    _Array_flatMap(
                                                                                                                      (
                                                                                                                        b: Result<
                                                                                                                          number[],
                                                                                                                          PErr[]
                                                                                                                        >,
                                                                                                                      ) =>
                                                                                                                        _Result_match(
                                                                                                                          b,
                                                                                                                          () =>
                                                                                                                            [] as number[][],
                                                                                                                          (
                                                                                                                            x,
                                                                                                                          ) => [
                                                                                                                            x,
                                                                                                                          ],
                                                                                                                        ),
                                                                                                                      bodies,
                                                                                                                    ),
                                                                                                                    stubBodies,
                                                                                                                  ),
                                                                                                                  _Array_flatMap(
                                                                                                                    (
                                                                                                                      b: Result<
                                                                                                                        number[],
                                                                                                                        PErr[]
                                                                                                                      >,
                                                                                                                    ) =>
                                                                                                                      _Result_match(
                                                                                                                        b,
                                                                                                                        () =>
                                                                                                                          [] as number[][],
                                                                                                                        (
                                                                                                                          x,
                                                                                                                        ) => [
                                                                                                                          x,
                                                                                                                        ],
                                                                                                                      ),
                                                                                                                    init,
                                                                                                                  ),
                                                                                                                ),
                                                                                                                eqBodies,
                                                                                                              ),
                                                                                                              map(
                                                                                                                (
                                                                                                                  x: [
                                                                                                                    string,
                                                                                                                    number[],
                                                                                                                    number[],
                                                                                                                  ],
                                                                                                                ) =>
                                                                                                                  (([
                                                                                                                    ,
                                                                                                                    ,
                                                                                                                    body,
                                                                                                                  ]: [
                                                                                                                    string,
                                                                                                                    number[],
                                                                                                                    number[],
                                                                                                                  ]) =>
                                                                                                                    body)(
                                                                                                                    x,
                                                                                                                  ),
                                                                                                                extraFns,
                                                                                                              ),
                                                                                                            ),
                                                                                                          ),
                                                                                                        ),
                                                                                                      ),
                                                                                                      nameSection(
                                                                                                        concat(
                                                                                                          concat(
                                                                                                            concat(
                                                                                                              concat(
                                                                                                                map(
                                                                                                                  (
                                                                                                                    f: WasmFn,
                                                                                                                  ) =>
                                                                                                                    _tuple(
                                                                                                                      f.index,
                                                                                                                      f.name,
                                                                                                                    ),
                                                                                                                  all,
                                                                                                                ),
                                                                                                                map(
                                                                                                                  (
                                                                                                                    st: WasmStub,
                                                                                                                  ) =>
                                                                                                                    _tuple(
                                                                                                                      st.index,
                                                                                                                      st.name,
                                                                                                                    ),
                                                                                                                  stubs,
                                                                                                                ),
                                                                                                              ),
                                                                                                              hasInit
                                                                                                                ? [
                                                                                                                    _tuple(
                                                                                                                      startFn,
                                                                                                                      "__wasm_init",
                                                                                                                    ),
                                                                                                                  ]
                                                                                                                : ([] as [
                                                                                                                    number,
                                                                                                                    string,
                                                                                                                  ][]),
                                                                                                            ),
                                                                                                            map(
                                                                                                              (
                                                                                                                ji: [
                                                                                                                  number,
                                                                                                                  number,
                                                                                                                ],
                                                                                                              ) =>
                                                                                                                (([
                                                                                                                  j,
                                                                                                                  i,
                                                                                                                ]: [
                                                                                                                  number,
                                                                                                                  number,
                                                                                                                ]) =>
                                                                                                                  _tuple(
                                                                                                                    eqFirst +
                                                                                                                      j,
                                                                                                                    `__eq@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                                                                  ))(
                                                                                                                  ji,
                                                                                                                ),
                                                                                                              indexed(
                                                                                                                eqIdxs,
                                                                                                              ),
                                                                                                            ),
                                                                                                          ),
                                                                                                          map(
                                                                                                            (
                                                                                                              jx: [
                                                                                                                number,
                                                                                                                [
                                                                                                                  string,
                                                                                                                  number[],
                                                                                                                  number[],
                                                                                                                ],
                                                                                                              ],
                                                                                                            ) =>
                                                                                                              (([
                                                                                                                j,
                                                                                                                x,
                                                                                                              ]: [
                                                                                                                number,
                                                                                                                [
                                                                                                                  string,
                                                                                                                  number[],
                                                                                                                  number[],
                                                                                                                ],
                                                                                                              ]) =>
                                                                                                                (([
                                                                                                                  name,
                                                                                                                  ,
                                                                                                                  ,
                                                                                                                ]: [
                                                                                                                  string,
                                                                                                                  number[],
                                                                                                                  number[],
                                                                                                                ]) =>
                                                                                                                  _tuple(
                                                                                                                    cmpFirst +
                                                                                                                      j,
                                                                                                                    name,
                                                                                                                  ))(
                                                                                                                  x,
                                                                                                                ))(
                                                                                                                jx,
                                                                                                              ),
                                                                                                            indexed(
                                                                                                              extraFns,
                                                                                                            ),
                                                                                                          ),
                                                                                                        ),
                                                                                                      ),
                                                                                                    ),
                                                                                                  ) as Result<
                                                                                                    number[],
                                                                                                    PErr[]
                                                                                                  >)
                                                                                                : ((
                                                                                                    errs,
                                                                                                  ) =>
                                                                                                    Err(
                                                                                                      errs,
                                                                                                    ) as Result<
                                                                                                      number[],
                                                                                                      PErr[]
                                                                                                    >)(
                                                                                                    _v,
                                                                                                  ))(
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
                                                                                                                  mono.errs,
                                                                                                                  tys.errs,
                                                                                                                ),
                                                                                                                litErrs,
                                                                                                              ),
                                                                                                              taskRefErrs,
                                                                                                            ),
                                                                                                            externErrs,
                                                                                                          ),
                                                                                                          user.errs,
                                                                                                        ),
                                                                                                        helpers.errs,
                                                                                                      ),
                                                                                                      made.errs,
                                                                                                    ),
                                                                                                    _Array_flatMap(
                                                                                                      errsOf,
                                                                                                      bodies,
                                                                                                    ),
                                                                                                  ),
                                                                                                  earlyReads(
                                                                                                    user.fns,
                                                                                                    globals,
                                                                                                    topOrder(
                                                                                                      stmts,
                                                                                                    ),
                                                                                                  ),
                                                                                                ),
                                                                                                _Array_flatMap(
                                                                                                  errsOf,
                                                                                                  init,
                                                                                                ),
                                                                                              ),
                                                                                            ))(
                                                                                            structs ===
                                                                                              0
                                                                                              ? ([] as number[][])
                                                                                              : [
                                                                                                  concat(
                                                                                                    [
                                                                                                      78,
                                                                                                    ],
                                                                                                    vec(
                                                                                                      structTys,
                                                                                                    ),
                                                                                                  ),
                                                                                                ],
                                                                                          ))(
                                                                                          length(
                                                                                            structTys,
                                                                                          ),
                                                                                        ))(
                                                                                        concat(
                                                                                          tys.types,
                                                                                          map(
                                                                                            envType,
                                                                                            stubs,
                                                                                          ),
                                                                                        ),
                                                                                      ))(
                                                                                      k +
                                                                                        length(
                                                                                          all,
                                                                                        ) +
                                                                                        length(
                                                                                          stubs,
                                                                                        ),
                                                                                    ))(
                                                                                    concat(
                                                                                      extraFns0,
                                                                                      initFns,
                                                                                    ),
                                                                                  ))(
                                                                                  hasInit
                                                                                    ? [
                                                                                        _Result_map(
                                                                                          (
                                                                                            ps: WasmGen[],
                                                                                          ) => {
                                                                                            const first: WasmGen =
                                                                                              _Option_unwrapOr(
                                                                                                {
                                                                                                  code: [] as number[],
                                                                                                  rep: RNever as WasmRep,
                                                                                                  extra:
                                                                                                    [] as WasmRep[],
                                                                                                },
                                                                                                _Array_head(
                                                                                                  ps,
                                                                                                ),
                                                                                              );
                                                                                            return entry(
                                                                                              first.extra,
                                                                                              concat(
                                                                                                first.code,
                                                                                                flat(
                                                                                                  map(
                                                                                                    (
                                                                                                      jp: [
                                                                                                        number,
                                                                                                        WasmGen,
                                                                                                      ],
                                                                                                    ) =>
                                                                                                      (([
                                                                                                        j,
                                                                                                        ,
                                                                                                      ]: [
                                                                                                        number,
                                                                                                        WasmGen,
                                                                                                      ]) =>
                                                                                                        concat(
                                                                                                          [
                                                                                                            16,
                                                                                                          ],
                                                                                                          uleb(
                                                                                                            initFirst +
                                                                                                              j,
                                                                                                          ),
                                                                                                        ))(
                                                                                                        jp,
                                                                                                      ),
                                                                                                    indexed(
                                                                                                      laterInits,
                                                                                                    ),
                                                                                                  ),
                                                                                                ),
                                                                                              ),
                                                                                            );
                                                                                          },
                                                                                          initRes,
                                                                                        ),
                                                                                      ]
                                                                                    : ([] as Result<
                                                                                        number[],
                                                                                        PErr[]
                                                                                      >[]),
                                                                                ))(
                                                                                map(
                                                                                  (
                                                                                    jp: [
                                                                                      number,
                                                                                      WasmGen,
                                                                                    ],
                                                                                  ) =>
                                                                                    (([j, p]: [
                                                                                      number,
                                                                                      WasmGen,
                                                                                    ]) =>
                                                                                      _tuple(
                                                                                        `__wasm_init${show(j + 1)}`,
                                                                                        [96, 0, 0],
                                                                                        entry(
                                                                                          p.extra,
                                                                                          p.code,
                                                                                        ),
                                                                                      ))(jp),
                                                                                  indexed(
                                                                                    laterInits,
                                                                                  ),
                                                                                ),
                                                                              ))(
                                                                              cbFirst +
                                                                                length(cbIdxs),
                                                                            ))(
                                                                            cvFirst +
                                                                              2 * length(bndIdxs),
                                                                          ))(
                                                                          concat(
                                                                            concat(
                                                                              concat(
                                                                                concat(
                                                                                  cmpFns,
                                                                                  map(
                                                                                    (i: number) =>
                                                                                      _tuple(
                                                                                        `__show@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                                        concat(
                                                                                          concat(
                                                                                            [96, 1],
                                                                                            valType(
                                                                                              RRef(
                                                                                                i,
                                                                                              ),
                                                                                            ),
                                                                                          ),
                                                                                          [1, 111],
                                                                                        ),
                                                                                        showBody(
                                                                                          eqShape(
                                                                                            tys,
                                                                                            i,
                                                                                          ),
                                                                                          bnd,
                                                                                          shows,
                                                                                          roots,
                                                                                        ),
                                                                                      ),
                                                                                    showIdxs,
                                                                                  ),
                                                                                ),
                                                                                _Array_flatMap(
                                                                                  (i: number) => {
                                                                                    const key: string =
                                                                                      _Option_unwrapOr(
                                                                                        "",
                                                                                        _Map_get(
                                                                                          i,
                                                                                          tys.names,
                                                                                        ),
                                                                                      );
                                                                                    const shape: WasmEqShape =
                                                                                      eqShape(
                                                                                        tys,
                                                                                        i,
                                                                                      );
                                                                                    return [
                                                                                      _tuple(
                                                                                        `__toJs@${key}`,
                                                                                        concat(
                                                                                          concat(
                                                                                            [96, 1],
                                                                                            valType(
                                                                                              RRef(
                                                                                                i,
                                                                                              ),
                                                                                            ),
                                                                                          ),
                                                                                          [1, 111],
                                                                                        ),
                                                                                        toJsBody(
                                                                                          shape,
                                                                                          bnd,
                                                                                        ),
                                                                                      ),
                                                                                      _tuple(
                                                                                        `__fromJs@${key}`,
                                                                                        concat(
                                                                                          [
                                                                                            96, 1,
                                                                                            111, 1,
                                                                                          ],
                                                                                          valType(
                                                                                            RRef(i),
                                                                                          ),
                                                                                        ),
                                                                                        fromJsBody(
                                                                                          shape,
                                                                                          bnd,
                                                                                        ),
                                                                                      ),
                                                                                    ];
                                                                                  },
                                                                                  bndIdxs,
                                                                                ),
                                                                              ),
                                                                              map(
                                                                                (f: WasmFn) =>
                                                                                  _tuple(
                                                                                    `${f.name}@export`,
                                                                                    concat(
                                                                                      concat(
                                                                                        [96],
                                                                                        vec(
                                                                                          map(
                                                                                            (
                                                                                              r: WasmRep,
                                                                                            ) =>
                                                                                              valType(
                                                                                                outerRep(
                                                                                                  r,
                                                                                                ),
                                                                                              ),
                                                                                            f.sig
                                                                                              .params,
                                                                                          ),
                                                                                        ),
                                                                                      ),
                                                                                      f.sig.result
                                                                                        ._tag ===
                                                                                        "RUnit"
                                                                                        ? [0]
                                                                                        : concat(
                                                                                            [1],
                                                                                            valType(
                                                                                              outerRep(
                                                                                                f
                                                                                                  .sig
                                                                                                  .result,
                                                                                              ),
                                                                                            ),
                                                                                          ),
                                                                                    ),
                                                                                    wrapBody(
                                                                                      f,
                                                                                      bnd,
                                                                                    ),
                                                                                  ),
                                                                                wrapped,
                                                                              ),
                                                                            ),
                                                                            _Array_flatMap(
                                                                              (i: number) =>
                                                                                _Option_match(
                                                                                  _Map_get(
                                                                                    i,
                                                                                    tys.arrows,
                                                                                  ),
                                                                                  () =>
                                                                                    [] as [
                                                                                      string,
                                                                                      number[],
                                                                                      number[],
                                                                                    ][],
                                                                                  (a) => [
                                                                                    _tuple(
                                                                                      `__callback@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                                      [
                                                                                        96, 2, 111,
                                                                                        111, 1, 111,
                                                                                      ],
                                                                                      callbackBody(
                                                                                        a,
                                                                                        bnd,
                                                                                      ),
                                                                                    ),
                                                                                  ],
                                                                                ),
                                                                              cbIdxs,
                                                                            ),
                                                                          ),
                                                                        ))(
                                                                        filter(
                                                                          (f: WasmFn) =>
                                                                            f.exported &&
                                                                            _Set_has(
                                                                              f.name,
                                                                              convertible,
                                                                            ),
                                                                          user.fns,
                                                                        ),
                                                                      ))(
                                                                      map(
                                                                        (i: number) =>
                                                                          _tuple(
                                                                            `__cmp@${_Option_unwrapOr("", _Map_get(i, tys.names))}`,
                                                                            concat(
                                                                              concat(
                                                                                concat(
                                                                                  [96, 2],
                                                                                  valType(RRef(i)),
                                                                                ),
                                                                                valType(RRef(i)),
                                                                              ),
                                                                              [1, 127],
                                                                            ),
                                                                            cmpBody(
                                                                              eqShape(tys, i),
                                                                              cmps,
                                                                              strCmp,
                                                                              roots,
                                                                            ),
                                                                          ),
                                                                        cmpIdxs,
                                                                      ),
                                                                    ))(
                                                                    anyImport(
                                                                      "compareAny",
                                                                      "compare",
                                                                    ),
                                                                  ))(
                                                                  map(
                                                                    (i: number) =>
                                                                      eqBody(
                                                                        eqShape(tys, i),
                                                                        eqs,
                                                                        equals,
                                                                        roots,
                                                                      ),
                                                                    eqIdxs,
                                                                  ),
                                                                ))(collRoots(user.fns)))(
                                                              anyImport("eqAny", "equals"),
                                                            ))(
                                                            _curry(2, (any: string, str: string) =>
                                                              _Option_match(
                                                                _Map_get(any, shared.imports),
                                                                () =>
                                                                  _Option_unwrapOr(
                                                                    0,
                                                                    _Map_get(str, shared.imports),
                                                                  ),
                                                                (i) => i,
                                                              ),
                                                            ),
                                                          ))(
                                                          _Result_match(
                                                            initRes,
                                                            () => [] as WasmGen[],
                                                            (ps) => _Array_drop(1, ps),
                                                          ),
                                                        ))(
                                                        hasInit
                                                          ? initParts(shared, globals)
                                                          : (Ok([] as WasmGen[]) as Result<
                                                              WasmGen[],
                                                              PErr[]
                                                            >),
                                                      ))(
                                                      map(
                                                        (is: [number, WasmStub]) =>
                                                          (([i, st]: [number, WasmStub]) =>
                                                            stubBody(
                                                              st,
                                                              _Option_flatMap(
                                                                (n: WasmStub) =>
                                                                  n.f.name === st.f.name
                                                                    ? (Some(n) as Option<WasmStub>)
                                                                    : (None as Option<WasmStub>),
                                                                _Array_get(i + 1, stubs),
                                                              ),
                                                            ))(is),
                                                        indexed(stubs),
                                                      ),
                                                    ))(
                                                    tys.capped
                                                      ? ([] as Result<number[], PErr[]>[])
                                                      : concat(
                                                          map(
                                                            (f: WasmFn) => fnBody(shared, f),
                                                            user.fns,
                                                          ),
                                                          map(
                                                            (f: WasmFn) =>
                                                              fnBody(
                                                                {
                                                                  ...shared,
                                                                  fns: shared.rt,
                                                                  externs: new Map<
                                                                    string,
                                                                    WasmExtern
                                                                  >(),
                                                                  ctors: new Map<
                                                                    string,
                                                                    WasmCtor
                                                                  >(),
                                                                  recs: new Map<string, WasmRec>(),
                                                                  names: new Map<number, string>(),
                                                                  bases: new Map<string, number>(),
                                                                  arrows: new Map<
                                                                    number,
                                                                    WasmArrow
                                                                  >(),
                                                                  arrs: new Map<number, WasmArr>(),
                                                                  paps: new Map<string, WasmPap>(),
                                                                  globals: new Map<
                                                                    string,
                                                                    WasmGlobal
                                                                  >(),
                                                                  eqs: new Map<number, number>(),
                                                                  cmps: new Map<number, number>(),
                                                                  shows: new Map<number, number>(),
                                                                  tojs: new Map<number, number>(),
                                                                  froms: new Map<number, number>(),
                                                                  cbs: new Map<number, number>(),
                                                                  failed: new Set<string>(),
                                                                },
                                                                f,
                                                              ),
                                                            helpers.fns,
                                                          ),
                                                        ),
                                                  ))({
                                                  fns: tableOf(user.fns),
                                                  rt: tableOf(helpers.fns),
                                                  ctors: tys.ctors,
                                                  byBase: tys.byBase,
                                                  recs: tys.recs,
                                                  names: tys.names,
                                                  bases: tys.bases,
                                                  arrows: tys.arrows,
                                                  arrs: tys.arrs,
                                                  paps: paps,
                                                  failed: _Set_fromArray(
                                                    concat(
                                                      concat(user.failed, mono.generic),
                                                      externFailed,
                                                    ),
                                                  ),
                                                  strs: bnd.strs,
                                                  imports: bnd.imports,
                                                  externs: _Map_fromEntries(
                                                    map(
                                                      (x: {
                                                        name: string;
                                                        result: WasmXPos;
                                                        params: WasmXPos[];
                                                        op: number[];
                                                        sig: WasmSig;
                                                        imp: Option<WasmImport>;
                                                        val: Option<WasmImport>;
                                                      }) => {
                                                        const at: Option<number> = _Option_map(
                                                          (ji: [number, [string, WasmImport]]) =>
                                                            (([j, ,]: [
                                                              number,
                                                              [string, WasmImport],
                                                            ]) => length(strImported) + j)(ji),
                                                          _Array_find(
                                                            (ji: [number, [string, WasmImport]]) =>
                                                              (([, ni]: [
                                                                number,
                                                                [string, WasmImport],
                                                              ]) =>
                                                                (([n, ,]: [string, WasmImport]) =>
                                                                  n === x.name)(ni))(ji),
                                                            indexed(externImps),
                                                          ),
                                                        );
                                                        const glob: Option<number> = _Option_map(
                                                          (ji: [number, [string, WasmImport]]) =>
                                                            (([j, ,]: [
                                                              number,
                                                              [string, WasmImport],
                                                            ]) => length(litNames) + j)(ji),
                                                          _Array_find(
                                                            (ji: [number, [string, WasmImport]]) =>
                                                              (([, nv]: [
                                                                number,
                                                                [string, WasmImport],
                                                              ]) =>
                                                                (([n, ,]: [string, WasmImport]) =>
                                                                  n === x.name)(nv))(ji),
                                                            indexed(externVals),
                                                          ),
                                                        );
                                                        return _tuple(x.name, {
                                                          call: ((_v) =>
                                                            _v[0]._tag === "Some"
                                                              ? (([{ value: i }]) =>
                                                                  concat([16], uleb(i)))(
                                                                  _v as [
                                                                    Extract<
                                                                      [
                                                                        Option<number>,
                                                                        Option<number>,
                                                                      ][0],
                                                                      { _tag: "Some" }
                                                                    >,
                                                                    [
                                                                      Option<number>,
                                                                      Option<number>,
                                                                    ][1],
                                                                  ],
                                                                )
                                                              : _v[1]._tag === "Some"
                                                                ? (([, { value: g }]) =>
                                                                    concat([35], uleb(g)))(
                                                                    _v as [
                                                                      [
                                                                        Option<number>,
                                                                        Option<number>,
                                                                      ][0],
                                                                      Extract<
                                                                        [
                                                                          Option<number>,
                                                                          Option<number>,
                                                                        ][1],
                                                                        { _tag: "Some" }
                                                                      >,
                                                                    ],
                                                                  )
                                                                : x.op)(_tuple(at, glob)),
                                                          params: x.params,
                                                          result: x.result,
                                                          args: map(
                                                            (p: WasmXPos) =>
                                                              ((_v) =>
                                                                _v._tag === "XRep" &&
                                                                (({ rep: r }) =>
                                                                  _Option_isSome(at) &&
                                                                  !eq(jsParam(r), r))(_v)
                                                                  ? (({ rep: r }) =>
                                                                      toJsVal(
                                                                        bnd,
                                                                        r,
                                                                        [] as number[],
                                                                      ))(_v)
                                                                  : ([] as number[]))(p),
                                                            x.params,
                                                          ),
                                                          back: ((_v) =>
                                                            _v._tag === "XRep" &&
                                                            _v.rep._tag === "RI32" &&
                                                            _Option_isSome(glob)
                                                              ? hostCall(bnd, "unboxBool")
                                                              : _v._tag === "XRep" &&
                                                                  (({ rep: r }) =>
                                                                    (_Option_isSome(at) ||
                                                                      _Option_isSome(glob)) &&
                                                                    isRef(r))(_v)
                                                                ? (({ rep: r }) =>
                                                                    fromJsVal(
                                                                      bnd,
                                                                      r,
                                                                      [] as number[],
                                                                    ))(_v)
                                                                : ([] as number[]))(x.result),
                                                        });
                                                      },
                                                      externOk,
                                                    ),
                                                  ),
                                                  globals: _Map_fromEntries(
                                                    map(
                                                      (g: WasmGlobal) => _tuple(g.name, g),
                                                      globals,
                                                    ),
                                                  ),
                                                  eqs: eqs,
                                                  cmps: cmps,
                                                  shows: shows,
                                                  tojs: _Map_fromEntries(
                                                    map(
                                                      (i: number) =>
                                                        _tuple(
                                                          i,
                                                          _Option_unwrapOr(
                                                            0,
                                                            _Map_get(i, bnd.toJs),
                                                          ),
                                                        ),
                                                      concat(concat(taskIdxs, unionIdxs), anyReach),
                                                    ),
                                                  ),
                                                  froms: _Map_fromEntries(
                                                    map(
                                                      (i: number) =>
                                                        _tuple(
                                                          i,
                                                          _Option_unwrapOr(
                                                            0,
                                                            _Map_get(i, bnd.fromJs),
                                                          ),
                                                        ),
                                                      taskIdxs,
                                                    ),
                                                  ),
                                                  cbs: cbs,
                                                }))({
                                                imports: _Map_fromEntries(
                                                  map(
                                                    (im: [number, WasmImport]) =>
                                                      (([i, m]: [number, WasmImport]) =>
                                                        _tuple(m.name, i))(im),
                                                    indexed(strImported),
                                                  ),
                                                ),
                                                strs: _Map_fromEntries(
                                                  map(
                                                    (iv: [number, string]) =>
                                                      (([i, v]: [number, string]) => _tuple(v, i))(
                                                        iv,
                                                      ),
                                                    indexed(litNames),
                                                  ),
                                                ),
                                                toJs: _Map_fromEntries(
                                                  map(
                                                    (ji: [number, number]) =>
                                                      (([j, i]: [number, number]) =>
                                                        _tuple(i, cvFirst + 2 * j))(ji),
                                                    indexed(bndIdxs),
                                                  ),
                                                ),
                                                fromJs: _Map_fromEntries(
                                                  map(
                                                    (ji: [number, number]) =>
                                                      (([j, i]: [number, number]) =>
                                                        _tuple(i, cvFirst + 2 * j + 1))(ji),
                                                    indexed(bndIdxs),
                                                  ),
                                                ),
                                              }))(
                                              _Map_fromEntries(
                                                map(
                                                  (ji: [number, number]) =>
                                                    (([j, i]: [number, number]) =>
                                                      _tuple(i, cbFirst + j))(ji),
                                                  indexed(cbIdxs),
                                                ),
                                              ),
                                            ))(
                                            cvFirst +
                                              2 * length(bndIdxs) +
                                              length(
                                                filter(
                                                  (f: WasmFn) =>
                                                    f.exported && _Set_has(f.name, convertible),
                                                  user.fns,
                                                ),
                                              ),
                                          ))(showFirst + length(showIdxs)))(
                                        _Map_fromEntries(
                                          map(
                                            (ji: [number, number]) =>
                                              (([j, i]: [number, number]) =>
                                                _tuple(i, showFirst + j))(ji),
                                            indexed(showIdxs),
                                          ),
                                        ),
                                      ))(cmpFirst + length(cmpIdxs)))(
                                    _Map_fromEntries(
                                      map(
                                        (st: WasmStub) => {
                                          const own: WasmStub[] = _Array_flatMap(
                                            (k: number) =>
                                              _Option_mapOr(
                                                [] as WasmStub[],
                                                (x: WasmStub) => [x],
                                                _Array_get(st.index - stubFirst + k, stubs),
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
                                    ),
                                  ))(
                                  _Map_fromEntries(
                                    map(
                                      (ji: [number, number]) =>
                                        (([j, i]: [number, number]) => _tuple(i, cmpFirst + j))(ji),
                                      indexed(cmpIdxs),
                                    ),
                                  ),
                                ))(eqFirst + length(eqIdxs)))(
                              distinct(
                                _Array_flatMap(
                                  (root: number) => {
                                    const reach: number[] = eqReach(tys, root);
                                    return _Option_isSome(
                                      _Array_find((i: number) => !cmpLocal(tys, i, usesStr), reach),
                                    )
                                      ? ([] as number[])
                                      : reach;
                                  },
                                  distinct(
                                    concat(
                                      concat(
                                        _Array_flatMap(
                                          (f: WasmFn) => cmpRoots(f.body, f.tys, tys.bases),
                                          user.fns,
                                        ),
                                        _Array_flatMap(
                                          (g: WasmGlobal) => cmpRoots(g.body, g.tys, tys.bases),
                                          globals,
                                        ),
                                      ),
                                      _Array_flatMap(
                                        (f: WasmFn) =>
                                          _Option_mapOr(
                                            [] as number[],
                                            (sc: Scheme) => tyRoots(sc.ty, tys.bases),
                                            _Map_get(f.name, progEnv),
                                          ),
                                        filter((f: WasmFn) => calls("__wasm_lt", f.body), user.fns),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ))(
                            _Map_fromEntries(
                              map(
                                (ji: [number, number]) =>
                                  (([j, i]: [number, number]) => _tuple(i, eqFirst + j))(ji),
                                indexed(eqIdxs),
                              ),
                            ),
                          ))(k + length(all) + length(stubs) + (hasInit ? 1 : 0)))(
                        distinct(
                          _Array_flatMap(
                            (root: number) => {
                              const reach: number[] = eqReach(tys, root);
                              return _Option_isSome(
                                _Array_find(
                                  (i: number) => !eqLocal(eqShape(tys, i), usesStr),
                                  reach,
                                ),
                              )
                                ? ([] as number[])
                                : reach;
                            },
                            distinct(
                              concat(
                                concat(
                                  _Array_flatMap(
                                    (f: WasmFn) => eqRoots(f.body, f.tys, tys.bases),
                                    user.fns,
                                  ),
                                  _Array_flatMap(
                                    (g: WasmGlobal) => eqRoots(g.body, g.tys, tys.bases),
                                    globals,
                                  ),
                                ),
                                _Array_flatMap(
                                  (f: WasmFn) =>
                                    _Option_mapOr(
                                      [] as number[],
                                      (sc: Scheme) => tyRoots(sc.ty, tys.bases),
                                      _Map_get(f.name, progEnv),
                                    ),
                                  filter(
                                    (f: WasmFn) =>
                                      calls("__wasm_eq", f.body) || calls("__wasm_keyEq", f.body),
                                    user.fns,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ))(!tys.capped && length(globals) > 0))(made.stubs))(
                  stubsOf(
                    user.fns,
                    concat(
                      _Array_flatMap((f: WasmFn) => uses(f.body), user.fns),
                      _Array_flatMap((g: WasmGlobal) => uses(g.body), globals),
                    ),
                    progEnv,
                    tys,
                    length(tys.types),
                    stubFirst,
                  ),
                ))(k + length(all)))(
              map(
                (ig: [number, WasmGlobal]) =>
                  (([i, g]: [number, WasmGlobal]) => ({
                    ...g,
                    index: length(litNames) + length(externVals) + i,
                  }))(ig),
                indexed(user.globals),
              ),
            ))(concat(user.fns, helpers.fns)))(
          collectFns(
            map((st: Stmt) => ({ stmt: st, tys: new Map<string, Ty>() }), rtStmts),
            rtEnv,
            _curry(2, (ty: Ty, arity: number) => sigOf(ty, arity, new Map<string, number>())),
            new Map<string, number>(),
            k + length(user.fns),
            false,
            new Set<string>(),
          ),
        ))(
        collectFns(
          progItems,
          progEnv,
          _curry(2, (ty: Ty, arity: number) => sigIn(ty, arity, tys)),
          tys.bases,
          k,
          true,
          convertible,
        ),
      ))(length(imported)))(
    concat(
      strImported,
      map((ni: [string, WasmImport]) => (([, i]: [string, WasmImport]) => i)(ni), externImps),
    ),
  );
};
export const emitWasm: _Curry<
  [
    stmts: Stmt[],
    env0: Map<string, Scheme>,
    typedIn: TypeAt[],
    rtStmts: Stmt[],
    rtEnv: Map<string, Scheme>,
    lib0: MonoLib,
  ],
  Result<number[], PErr[]>
> = _curry(6, emitWasm$);
