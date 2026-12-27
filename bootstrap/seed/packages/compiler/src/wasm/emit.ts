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
import type { WasmBnd, WasmGiven, WasmJsClo } from "./boundary";
import type { LiftItem } from "./lift";
import type { WasmStub } from "./closures";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_dedupe,
  _Array_drop,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_some,
  _Array_take,
  _Map_fromEntries,
  _Map_get,
  _Map_set,
  _Map_values,
  _Option_exists,
  _Option_flatMap,
  _Option_isSome,
  _Option_mapOr,
  _Option_unwrapOr,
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
  _push,
  _pushAll,
  _recur,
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
import { exprSpan } from "../ast/spans";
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
import { looseHolders, optTy, widenLits, repOf } from "./keys";
import { sigOf, sigIn, collectTypes } from "./layout";
import { collRoots, globalGet } from "./context";
import { eqShape, eqParts, eqReach, eqTypes, cmpTypes, eqFns, cmpFns } from "./compare";
import { hostImports } from "./imports";
import * as Boundary from "./boundary";
import {
  crossings,
  crossText,
  crossSlots,
  crossFns,
  givenRep,
  givenCode,
  jsArrowsOf,
  jsCloType,
} from "./boundary";
import { growths, orderTypes, orderErrs, withOrd, showText, showTypes, showFns } from "./show";
import { externsOf, externImports, externVals, externCalls } from "./extern";
import { lowerProgram } from "./lower";
import { envType, stubsOf, stubFns, papsOf, heldStubs, heldGlobal } from "./closures";
import { both, fitAt, gen, ctxOf } from "./gen";
import { encodeModule } from "./binary";
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return Some(name) as Option<string>;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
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
  tys: Map<number, Ty>,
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
    tys: Map<number, Ty>;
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
    tys: Map<number, Ty>,
    convertible: Set<string>,
    sp: SpanAt,
  ) => {
    const names: string[] = _Array_flatMap(
      (p: LamParam) => _Option_mapOr([] as string[], (n: string) => [n], paramName(p)),
      params,
    );
    if (length(params) === 0) {
      return unsupported(`nullary function '${name}'`, sp) as Result<
        {
          name: string;
          index: B;
          sig: { result: WasmRep; params: WasmRep[] } & C;
          params: string[];
          body: A;
          exported: boolean;
          tys: Map<number, Ty>;
        },
        HookErr[]
      >;
    } else {
      if (length(names) !== length(params)) {
        return unsupported(`parameter pattern in '${name}'`, sp) as Result<
          {
            name: string;
            index: B;
            sig: { result: WasmRep; params: WasmRep[] } & C;
            params: string[];
            body: A;
            exported: boolean;
            tys: Map<number, Ty>;
          },
          HookErr[]
        >;
      } else {
        const $match = _Option_flatMap(
          (s: Scheme) => sigFor(s.ty, length(names)),
          _Map_get(name, env),
        );
        if (typeof $match === "object" && $match._tag === "Some") {
          const { value: sig } = $match;
          if (
            exported &&
            !_Set_has(name, convertible) &&
            _Array_some(isRef, concat([sig.result], sig.params))
          ) {
            return unsupported(noExport("signature", name), sp) as Result<
              {
                name: string;
                index: B;
                sig: { result: WasmRep; params: WasmRep[] } & C;
                params: string[];
                body: A;
                exported: boolean;
                tys: Map<number, Ty>;
              },
              HookErr[]
            >;
          }
        }
        if (typeof $match === "object" && $match._tag === "Some") {
          const { value: sig } = $match;
          return Ok({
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
              tys: Map<number, Ty>;
            },
            HookErr[]
          >;
        }
        if (typeof $match === "object" && $match._tag === "None") {
          return unsupported(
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
              tys: Map<number, Ty>;
            },
            HookErr[]
          >;
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const noExport = (part: string, name: string): string =>
  `Set, Map or Task in the ${part} of exported '${name}' (exports convert number, bool, string, records, variants, arrays and functions)`;
const globalOf = (
  name: string,
  body: Expr,
  exported: boolean,
  env: Map<string, Scheme>,
  bases: Map<string, number>,
  tys: Map<number, Ty>,
  convertible: Set<string>,
  sp: SpanAt,
): Result<WasmGlobal, HookErr[]> => {
  const $match = _Option_flatMap((s: Scheme) => repOf(s.ty, bases), _Map_get(name, env));
  if (typeof $match === "object" && $match._tag === "Some") {
    if (exported && !_Set_has(name, convertible)) {
      return unsupported(noExport("type", name), sp) as Result<WasmGlobal, HookErr[]>;
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: rep } = $match;
    return Ok({ name: name, index: 0, rep: rep, body: body, tys: tys, sp: sp }) as Result<
      WasmGlobal,
      HookErr[]
    >;
  }
  if (typeof $match === "object" && $match._tag === "None") {
    return unsupported(
      `type of '${name}' (only number, bool, string, closed records and variants of these, monomorphic)`,
      sp,
    ) as Result<WasmGlobal, HookErr[]>;
  }
  throw new Error("non-exhaustive match");
};
const collectFns: <A, B>(
  items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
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
    tys: Map<number, Ty>;
  }[];
  failed: string[];
  errs: HookErr[];
  globals: WasmGlobal[];
} = _curry(
  7,
  <A, B>(
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[],
    env: Map<string, Scheme>,
    sigFor: (a: Ty, b: number) => Option<{ result: WasmRep; params: WasmRep[] } & B>,
    bases: Map<string, number>,
    first: number,
    exportable: boolean,
    convertible: Set<string>,
  ) =>
    items.reduce(
      (
        acc: {
          fns: {
            name: string;
            index: number;
            sig: { result: WasmRep; params: WasmRep[] } & B;
            params: string[];
            body: Expr;
            exported: boolean;
            tys: Map<number, Ty>;
          }[];
          failed: string[];
          errs: HookErr[];
          globals: WasmGlobal[];
        },
        item: { stmt: Stmt; tys: Map<number, Ty> } & A,
      ) => {
        const $match = item.stmt;
        if (
          typeof $match === "object" &&
          $match._tag === "SLet" &&
          typeof $match.value === "object" &&
          $match.value._tag === "ELambda"
        ) {
          const {
            name,
            value: { params, body },
            exported,
            span: sp,
          } = $match as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          };
          const $match$ = fnOf(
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
          );
          switch ($match$._tag) {
            case "Ok": {
              const { value: f } = $match$;
              return { ...acc, fns: _push(acc.fns, f) };
            }
            case "Err": {
              const { error: es } = $match$;
              return { ...acc, errs: _pushAll(acc.errs, es), failed: _push(acc.failed, name) };
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        if (typeof $match === "object" && $match._tag === "SLet") {
          const { name, value, exported, span: sp } = $match;
          const $match$ = globalOf(
            name,
            value,
            exported && exportable,
            env,
            bases,
            item.tys,
            convertible,
            sp,
          );
          switch ($match$._tag) {
            case "Ok": {
              const { value: g } = $match$;
              return { ...acc, globals: _push(acc.globals, g) };
            }
            case "Err": {
              const { error: es } = $match$;
              return { ...acc, errs: _pushAll(acc.errs, es), failed: _push(acc.failed, name) };
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        if (typeof $match === "object" && $match._tag === "SType") {
          return acc;
        }
        if (typeof $match === "object" && $match._tag === "SExtern") {
          return acc;
        }
        {
          const other = $match;
          return {
            ...acc,
            errs: _pushAll(acc.errs, unsupportedAt(stmtKind(other), Ast.stmtSpan(other))),
          };
        }
      },
      {
        fns: [] as {
          name: string;
          index: number;
          sig: { result: WasmRep; params: WasmRep[] } & B;
          params: string[];
          body: Expr;
          exported: boolean;
          tys: Map<number, Ty>;
        }[],
        globals: [] as WasmGlobal[],
        errs: [] as HookErr[],
        failed: [] as string[],
      },
    ),
);
const fnBody: <A>(
  shared: {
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
          typeof _v[0] === "object" &&
          _v[0]._tag === "Some" &&
          typeof _v[1] === "object" &&
          _v[1]._tag === "Some"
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
      (fit: WasmGen) => entry(fit.extra, fit.code),
      _Result_flatMap(
        (g: WasmGen) => fitAt(ctx, g, f.sig.result, exprSpan(f.body)),
        gen(ctx, f.body, [] as WasmRep[]),
      ),
    );
  },
);
const maxInitLocals: number = 10000;
const maxLocals: number = 50000;
const initParts: <A>(
  shared: {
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
) => Result<{ code: number[]; extra: WasmRep[] }[], HookErr[]> = _curry(
  2,
  <A>(
    shared: {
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
    _Result_map(
      (ps: { extra: WasmRep[]; codes: number[][] }[]) =>
        map(
          (p: { extra: WasmRep[]; codes: number[][] }) => ({ code: flat(p.codes), extra: p.extra }),
          ps,
        ),
      reduce(
        _curry(
          2,
          (acc: Result<{ extra: WasmRep[]; codes: number[][] }[], HookErr[]>, g: WasmGlobal) => {
            const ctx: WasmCtx = ctxOf(shared, g.tys, new Map<string, WasmLocal>(), 0, false);
            const fresh: { codes: number[][]; extra: WasmRep[] } = { codes: [], extra: [] };
            const genIn: (a: WasmRep[]) => Result<WasmGen, HookErr[]> = (extra: WasmRep[]) =>
              _Result_flatMap(
                (b: WasmGen) => fitAt(ctx, b, g.rep, exprSpan(g.body)),
                gen(ctx, g.body, extra),
              );
            const parts: { extra: WasmRep[]; codes: number[][] }[] = _Result_match(
              acc,
              () => [] as { extra: WasmRep[]; codes: number[][] }[],
              (ps) => ps,
            );
            const last: Option<{ extra: WasmRep[]; codes: number[][] }> = _Array_get(
              length(parts) - 1,
              parts,
            );
            const full: boolean = _Option_exists(
              (p: { extra: WasmRep[]; codes: number[][] }) => length(p.extra) >= maxInitLocals,
              last,
            );
            const prev: { extra: WasmRep[]; codes: number[][] }[] = full
              ? parts
              : _Array_take(length(parts) - 1, parts);
            const cur: { codes: number[][]; extra: WasmRep[] } = full
              ? fresh
              : _Option_unwrapOr(fresh, last);
            const placed: Result<
              [
                { extra: WasmRep[]; codes: number[][] }[],
                { codes: number[][]; extra: WasmRep[] },
                WasmGen,
              ],
              HookErr[]
            > = _Result_flatMap(
              (b: WasmGen) =>
                length(b.extra) > maxLocals && length(cur.codes) > 0
                  ? _Result_map((b2: WasmGen) => _tuple(parts, fresh, b2), genIn([] as WasmRep[]))
                  : (Ok(_tuple(prev, cur, b)) as Result<
                      [
                        { extra: WasmRep[]; codes: number[][] }[],
                        { codes: number[][]; extra: WasmRep[] },
                        WasmGen,
                      ],
                      HookErr[]
                    >),
              genIn(cur.extra),
            );
            return both(
              acc,
              placed,
              _curry(
                2,
                (
                  _: { extra: WasmRep[]; codes: number[][] }[],
                  p: [
                    { codes: number[][]; extra: WasmRep[] }[],
                    { codes: number[][]; extra: WasmRep[] },
                    WasmGen,
                  ],
                ) => {
                  const [before, into, b] = p;
                  return concat(before, [
                    { codes: concat(into.codes, [b.code, [36], uleb(g.index)]), extra: b.extra },
                  ]);
                },
              ),
            );
          },
        ),
        Ok([] as { extra: WasmRep[]; codes: number[][] }[]) as Result<
          { extra: WasmRep[]; codes: number[][] }[],
          HookErr[]
        >,
        globals,
      ),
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
            (r: [string, SpanAt]) => {
              const [n, ,] = r;
              return n;
            },
            freeRefs(f.body, _Set_fromArray(f.params)),
          ),
        ),
      fns,
    ),
  );
  const isGlobal: Set<string> = _Set_fromArray(map((g: WasmGlobal) => g.name, globals));
  return _Array_flatMap((ig: [number, WasmGlobal]) => {
    const [i, g] = ig;
    const later: Set<string> = _Set_fromArray(
      map((x: WasmGlobal) => x.name, _Array_drop(i, globals)),
    );
    const reached: Set<string> = (() => {
      let todo: string[] = map(
        (r: [string, SpanAt]) => {
          const [n, ,] = r;
          return n;
        },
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
  }, indexed(globals));
};
const tableOf: <A, B>(fns: ({ name: A } & B)[]) => Map<A, { name: A } & B> = <A, B>(
  fns: ({ name: A } & B)[],
) => _Map_fromEntries(map((f: { name: A } & B) => _tuple(f.name, f), fns));
const topOrder: (stmts: Stmt[]) => Map<string, number> = (stmts: Stmt[]) =>
  _Map_fromEntries(
    _Array_flatMap((is: [number, Stmt]) => {
      const $match = is;
      if (typeof $match[1] === "object" && $match[1]._tag === "SLet") {
        const [i, { name }] = $match as [
          [number, Stmt][0],
          Extract<[number, Stmt][1], { _tag: "SLet" }>,
        ];
        return [_tuple(name, i)];
      }
      return [] as [string, number][];
    }, indexed(stmts)),
  );
const patStrs: (p: Pattern) => [string, SpanAt][] = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PStr") {
        const { value: v, span: sp } = $loopMatch;
        return [_tuple(v, sp)];
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PTuple") {
        const { elems: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PRecord") {
        const { fields: fs } = $loopMatch;
        return _Array_flatMap((f: PatField) => patStrs(f.pat), fs);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PCtor") {
        const { args: ps } = $loopMatch;
        return _Array_flatMap(patStrs, ps);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PArr") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PList") {
        const { elems: ps, rest } = $loopMatch;
        return concat(
          _Array_flatMap(patStrs, ps),
          _Option_mapOr([] as [string, SpanAt][], patStrs, rest),
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "POr") {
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
const hasStr: (ty: Ty) => boolean = (ty: Ty) => {
  const $match = widenLits(ty);
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "string" &&
    $match.args.length === 0
  ) {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "TyCon") {
    const { args: xs } = $match;
    return _Array_some(hasStr, xs);
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { from: a, to: b } = $match;
    return hasStr(a) || hasStr(b);
  }
  if (typeof $match === "object" && $match._tag === "TyRecord") {
    const { row } = $match;
    return rowHasStr(row);
  }
  return false;
};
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
      _Array_flatMap((it: { stmt: Stmt } & A) => {
        const $match = it.stmt;
        if (
          typeof $match === "object" &&
          $match._tag === "SLet" &&
          typeof $match.value === "object" &&
          $match.value._tag === "ELambda"
        ) {
          const {
            value: { body },
          } = $match as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          };
          return strLits(body);
        }
        if (typeof $match === "object" && $match._tag === "SLet") {
          const { value } = $match;
          return strLits(value);
        }
        return [] as [string, SpanAt][];
      }, low.items),
      map((k: string) => _tuple(k, { start: 0, end: 0 }), text),
    );
    const inStruct: boolean = _Array_some(
      (i: number) => _Array_contains(RStr as WasmRep, eqParts(eqShape(tys, i))),
      _Array_flatMap((i: number) => eqReach(tys, i), _Array_dedupe(tys.roots)),
    );
    return {
      names: _Array_dedupe(
        map((ls: [string, SpanAt]) => {
          const [v, ,] = ls;
          return v;
        }, lits),
      ),
      errs: _Array_flatMap((ls: [string, SpanAt]) => {
        const [v, sp] = ls;
        return _Option_isSome(utf8(v))
          ? ([] as HookErr[])
          : unsupportedAt("string literal with a lone surrogate", sp);
      }, lits),
      used: length(lits) > 0 || _Array_some(hasStr, low.types) || inStruct,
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
    failed: Set<T29>;
  } & T30,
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
  failed: Set<T29>;
} & T30 = <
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
    failed: Set<T29>;
  } & T30,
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
  failed: new Set<T29>(),
});
const fnDefs: <A, B>(
  fns: WasmFn[],
  bodies: Result<A, B>[],
) => { name: string; sig: WasmFnTy; body: A }[] = _curry(
  2,
  <A, B>(fns: WasmFn[], bodies: Result<A, B>[]) =>
    _Array_flatMap((jf: [number, WasmFn]) => {
      const [j, f] = jf;
      const $match = _Array_get(j, bodies);
      if (
        typeof $match === "object" &&
        $match._tag === "Some" &&
        typeof $match.value === "object" &&
        $match.value._tag === "Ok"
      ) {
        const {
          value: { value: body },
        } = $match as Extract<Option<Result<A, B>>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Result<A, B>>, { _tag: "Some" }>["value"], { _tag: "Ok" }>;
        };
        return [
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
        ];
      }
      return [] as { name: string; sig: WasmFnTy; body: A }[];
    }, indexed(fns)),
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
    tasks: boolean;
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
    payloadAt: Map<number, Ty[]>;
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
    payloadAt: Map<number, Ty[]>;
    roots: number[];
    dicts: boolean;
    jsArrows: Map<number, WasmArrow>;
  } = {
    ...withOrd(laid, concat(showIds, orderTypes(low.items, laid)), growths(low.items, laid)),
    jsArrows: jsArrowsOf(laid.arrows, laid.names, low.tasks),
  };
  const ext: {
    ok: {
      name: string;
      params: WasmXPos[];
      result: WasmXPos;
      sig: WasmSig;
      imp: Option<WasmImport>;
      op: number[];
      val: Option<WasmImport>;
      field: Option<string>;
      callbacks: number[];
    }[];
    errs: HookErr[];
    failed: string[];
    tasks: boolean;
  } = externsOf(stmts, low, tys);
  const emit: (a: Ty[]) => Result<number[], HookErr[]> = (holders: Ty[]) =>
    emitWith(stmts, low, tys, showIds, ext, rtStmts, rtEnv, holders);
  const $match = emit([] as Ty[]);
  switch ($match._tag) {
    case "Err": {
      const { error: errs } = $match;
      const holders: Ty[] = looseHolders(low.types);
      return eq(holders, [] as Ty[]) ? (Err(errs) as Result<number[], HookErr[]>) : emit(holders);
    }
    default: {
      const done = $match;
      return done;
    }
  }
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
const emitWith: <A, B, C, D, E, F>(
  stmts: Stmt[],
  low: {
    env: Map<string, Scheme>;
    items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[];
    types: Ty[];
    generic: string[];
    errs: HookErr[];
    taskErrs: HookErr[];
  } & B,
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
    roots: number[];
    types: number[][];
    capped: boolean;
    ctors: Map<string, WasmCtor>;
    errs: HookErr[];
    payloadAt: Map<number, Ty[]>;
  } & C,
  showIds: number[],
  ext: {
    ok: ({
      sig: WasmSig;
      params: WasmXPos[];
      result: WasmXPos;
      val: Option<{ module: string; name: string; ty: number[] } & D>;
      name: string;
      imp: Option<WasmImport>;
      callbacks: number[];
      field: Option<string>;
      op: number[];
    } & E)[];
    tasks: boolean;
    failed: string[];
    errs: HookErr[];
  } & F,
  rtStmts: Stmt[],
  rtEnv: Map<string, Scheme>,
  holders: Ty[],
) => Result<number[], HookErr[]> = _curry(
  8,
  <A, B, C, D, E, F>(
    stmts: Stmt[],
    low: {
      env: Map<string, Scheme>;
      items: ({ stmt: Stmt; tys: Map<number, Ty> } & A)[];
      types: Ty[];
      generic: string[];
      errs: HookErr[];
      taskErrs: HookErr[];
    } & B,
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
      roots: number[];
      types: number[][];
      capped: boolean;
      ctors: Map<string, WasmCtor>;
      errs: HookErr[];
      payloadAt: Map<number, Ty[]>;
    } & C,
    showIds: number[],
    ext: {
      ok: ({
        sig: WasmSig;
        params: WasmXPos[];
        result: WasmXPos;
        val: Option<{ module: string; name: string; ty: number[] } & D>;
        name: string;
        imp: Option<WasmImport>;
        callbacks: number[];
        field: Option<string>;
        op: number[];
      } & E)[];
      tasks: boolean;
      failed: string[];
      errs: HookErr[];
    } & F,
    rtStmts: Stmt[],
    rtEnv: Map<string, Scheme>,
    holders: Ty[],
  ) => {
    const cross: {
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
    } = crossings(low, ext.ok, tys, holders);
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
      closures: length(cross.clos) > 0,
      units: cross.units,
      optional: cross.optional,
      order: cross.order,
      colls: cross.colls,
    });
    const imports: WasmImport[] = concat(
      host,
      map((ni: [string, WasmImport]) => {
        const [, i] = ni;
        return i;
      }, externImports(ext.ok)),
    );
    const vals = map((nv: [string, { module: string; name: string; ty: number[] } & D]) => {
      const [, v] = nv;
      return v;
    }, externVals(ext.ok));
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
        map((st: Stmt) => ({ stmt: st, tys: new Map<number, Ty>() }), rtStmts),
        rtEnv,
        _curry(2, (ty: Ty, arity: number) => sigOf(ty, arity, new Map<string, number>())),
        new Map<string, number>(),
        firstHelper,
        false,
        new Set<string>(),
      );
    const firstGlobal: number = length(strs.names) + length(vals);
    const globals: WasmGlobal[] = map((ig: [number, WasmGlobal]) => {
      const [i, g] = ig;
      return { ...g, index: firstGlobal + i };
    }, indexed(user.globals));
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
      clos: Map<number, WasmJsClo>;
      next: number;
    } = crossSlots(
      cross,
      user.fns,
      firstShow + length(showIds),
      length(tys.types) + length(made.stubs),
    );
    const eqs: Map<number, number> = slotsOf(firstEq, eqIds);
    const cmps: Map<number, number> = slotsOf(firstCmp, cmpIds);
    const shows: Map<number, number> = slotsOf(firstShow, showIds);
    const bnd: WasmBnd = {
      imports: _Map_fromEntries(
        map((im: [number, WasmImport]) => {
          const [i, m] = im;
          return _tuple(m.name, i);
        }, indexed(host)),
      ),
      strs: _Map_fromEntries(
        map((iv: [number, string]) => {
          const [i, v] = iv;
          return _tuple(v, i);
        }, indexed(strs.names)),
      ),
      toJs: slots.toJs,
      fromJs: slots.fromJs,
      clos: slots.clos,
    };
    const convertersOf: (a: number[], b: Map<number, number>) => Map<number, number> = (
      ids: number[],
      m: Map<number, number>,
    ) => _Map_fromEntries(map((i: number) => _tuple(i, _Option_unwrapOr(0, _Map_get(i, m))), ids));
    const given: WasmGiven[] = filter((g: WasmGiven) => length(g.calls) === 0, cross.given);
    const firstGiven: number = firstGlobal + length(globals);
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
      paps: papsOf(made.stubs, firstStub, firstGiven + length(given)),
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
    };
    const userBodies: Result<number[], HookErr[]>[] = tys.capped
      ? ([] as Result<number[], HookErr[]>[])
      : map((f: WasmFn) => fnBody(shared, f), user.fns);
    const helperBodies: Result<number[], HookErr[]>[] = tys.capped
      ? ([] as Result<number[], HookErr[]>[])
      : map((f: WasmFn) => fnBody(helperCtx(shared), f), helpers.fns);
    const loadValue: (a: string) => number[] = (name: string) =>
      _Option_mapOr([] as number[], globalGet, _Map_get(name, shared.globals));
    const inits: Result<{ code: number[]; extra: WasmRep[] }[], HookErr[]> = hasInit
      ? initParts(shared, globals)
      : (Ok([] as { code: number[]; extra: WasmRep[] }[]) as Result<
          { code: number[]; extra: WasmRep[] }[],
          HookErr[]
        >);
    const parts: { code: number[]; extra: WasmRep[] }[] = _Result_unwrapOr(
      [] as { code: number[]; extra: WasmRep[] }[],
      inits,
    );
    const laterParts: { code: number[]; extra: WasmRep[] }[] = _Array_drop(1, parts);
    const startFns: { name: string; sig: WasmFnTy; body: number[] }[] = _Option_mapOr(
      [] as { name: string; sig: WasmFnTy; body: number[] }[],
      (p: { extra: WasmRep[]; code: number[] }) => [
        {
          name: "__wasm_init",
          sig: OwnTy([96, 0, 0]),
          body: entry(
            p.extra,
            concat(
              concat(
                p.code,
                flat(
                  map((jp: [number, { code: number[]; extra: WasmRep[] }]) => {
                    const [j, ,] = jp;
                    return concat([16], uleb(slots.next + j));
                  }, indexed(laterParts)),
                ),
              ),
              flat(
                map((jg: [number, WasmGiven]) => {
                  const [j, g] = jg;
                  return concat(
                    concat(givenCode(g, bnd, loadValue(g.name)), [36]),
                    uleb(firstGiven + j),
                  );
                }, indexed(given)),
              ),
            ),
          ),
        },
      ],
      _Array_head(parts),
    );
    const anyImport: (a: string, b: string) => number = (any: string, str: string) => {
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
    };
    const roots: Map<number, number> = collRoots(user.fns);
    const $match = concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(low.errs, tys.errs), strs.errs),
                      orderErrs(low.items, tys),
                    ),
                    low.taskErrs,
                  ),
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
    );
    if ($match.length === 0) {
      return Ok(
        encodeModule({
          types: concat(concat(tys.types, map(envType, made.stubs)), map(jsCloType, cross.clos)),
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
                    eqFns(
                      eqIds,
                      tys,
                      eqs,
                      anyImport("eqAny", "equals"),
                      anyImport("sameKey", "equals"),
                      roots,
                    ),
                  ),
                  cmpFns(cmpIds, tys, cmps, anyImport("compareAny", "compare"), roots),
                ),
                showFns(showIds, tys, bnd, shows, roots),
              ),
              crossFns(cross, user.fns, tys, bnd, loadValue, roots),
            ),
            map((jp: [number, { extra: WasmRep[]; code: number[] }]) => {
              const [j, p] = jp;
              return {
                name: `__wasm_init${show(j + 1)}`,
                sig: OwnTy([96, 0, 0]),
                body: entry(p.extra, p.code),
              };
            }, indexed(laterParts)),
          ),
          globals: concat(
            map((g: WasmGlobal) => g.rep, globals),
            map(givenRep, given),
          ),
          exports: concat(
            map(
              (f: WasmFn) => _tuple(f.name, f.index),
              filter((f: WasmFn) => f.exported && !_Set_has(f.name, cross.wrapped), user.fns),
            ),
            slots.wraps,
          ),
          consts: map(heldGlobal, heldStubs(made.stubs)),
          values: map((jg: [number, WasmGiven]) => {
            const [j, g] = jg;
            return _tuple(g.name, firstGiven + j);
          }, indexed(given)),
          start: hasInit ? (Some(startAt) as Option<number>) : (None as Option<number>),
          refs: concat(
            map((st: WasmStub) => st.index, made.stubs),
            _Array_flatMap((c: WasmJsClo) => [c.wrapper, c.stub], _Map_values(slots.clos)),
          ),
        }),
      ) as Result<number[], HookErr[]>;
    }
    {
      const errs = $match;
      return Err(errs) as Result<number[], HookErr[]>;
    }
  },
);
