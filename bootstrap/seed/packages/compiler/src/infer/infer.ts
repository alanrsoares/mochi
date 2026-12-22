import type { LocTok } from "../lexer/lexer";
import type { Expr, Stmt } from "../ast/ast";
import type { SpanAt, St, Ty, TypeAt } from "./types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { AliasInfo, Scheme, VarSets } from "./schemes";
import type { IErr } from "./infer-err";
import type { HookErr, HostPlugin, InferApi, TsApi } from "../extensions/plugin";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_get,
  _Array_prepend,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Result_map,
  _Result_match,
  _Set_size,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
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
  _tuple,
  filter,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { resolvePluginsDefault } from "../extensions/extensions";
import * as Plugins from "../extensions/plugin";
import * as Env from "./infer-ctx";
import { unifyAt } from "./infer-ctx";
import * as Errors from "./infer-err";
import { noErrs } from "./infer-err";
import { inferExpr, inferGroups } from "./infer-expr";
import { initialCtx } from "./initial-env";
import { letGroups } from "./let-groups";
import { applyMarks } from "./marks";
import { freeInType } from "./schemes";
import { recordedTypes, showType, tUnit, zonk } from "./types";
import * as Types from "./types";
const inferExprStmtsFrom = (
  ctx: {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
    plugins: HostPlugin[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, SpanAt>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  stmts: Stmt[],
  st: St,
  errs: IErr[],
): [St, IErr[]] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(st, errs)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SExpr"
                ? (({ value, span }) =>
                    ((_v) =>
                      _v._tag === "Err"
                        ? (({ error: e }) =>
                            inferExprStmtsFrom(ctx, rest, st, _Array_append(e, errs)))(_v)
                        : _v._tag === "Ok"
                          ? (({ value: [t, st1] }) =>
                              _Result_match(
                                unifyAt(ctx, t, tUnit, st1, span),
                                (e) => inferExprStmtsFrom(ctx, rest, st1, _Array_append(e, errs)),
                                (st2) => inferExprStmtsFrom(ctx, rest, st2, errs),
                              ))(_v as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>)
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(inferExpr(ctx, value, st)))(_v)
                : inferExprStmtsFrom(ctx, rest, st, errs))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
/**
 * Zonk every recorded node type against the FINAL state and restore source
 * order (`recordAt` prepends). Mirrors src/infer.ts: types are only resolved
 * once the whole program's substitution is settled, and later records win when
 * two nodes share a span.
 */
const zonkRecorded: (st: St) => TypeAt[] = (st: St) =>
  map((r: TypeAt) => ({ span: r.span, ty: zonk(r.ty, st), sym: r.sym }), recordedTypes(st));
/**
 * A type with no free type OR row vars — the only kind worth annotating from:
 * a generic position has nowhere to bind letters at a `const` / IIFE param.
 */
const isConcrete: (t: Ty) => boolean = (t: Ty) => {
  const f: VarSets = freeInType(t);
  return _Set_size(f.tv) === 0 && _Set_size(f.rv) === 0;
};
const allSameConcreteFrom = (shown: string, uses: Ty[], i: number): boolean => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, uses);
      if ($loopMatch._tag === "None") {
        return true;
      }
      if ($loopMatch._tag === "Some") {
        const { value: t } = $loopMatch;
        if (isConcrete(t) && showType(t) === shown) {
          const $recur0 = shown;
          const $recur1 = uses;
          const $recur2 = i + 1;
          shown = $recur0;
          uses = $recur1;
          i = $recur2;
          continue;
        } else {
          return false;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const allSameConcrete = (shown: string, uses: Ty[]): boolean => allSameConcreteFrom(shown, uses, 0);
/**
 * Resolve `letParams` for TS emit (ADR 0035): a noted `let` is annotated only
 * when its body instantiated it at ONE fully-concrete type. Uses zonk against
 * the FINAL state, like `zonkRecorded` — a use recorded mid-inference is still
 * full of unsolved vars.
 */
const resolveLetParamsFrom = (keys: string[], st: St): TypeAt[] =>
  ((_v) =>
    _v.length === 0
      ? ([] as TypeAt[])
      : _v.length >= 1
        ? (([k, ...rest]) =>
            ((tail) =>
              ((uses: Ty[]) =>
                _Option_match(
                  _Array_get(0, uses),
                  () => tail,
                  (first) =>
                    allSameConcrete(showType(first), uses)
                      ? _Option_match(
                          _Map_get(k, st.letSpans),
                          () => tail,
                          (span) => _Array_prepend({ span: span, ty: first, sym: None }, tail),
                        )
                      : tail,
                ))(map((t: Ty) => zonk(t, st), _Map_getOr([] as Ty[], k, st.letUses))))(
              resolveLetParamsFrom(rest, st) as TypeAt[],
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(keys);
const resolveLetParams: (st: St) => TypeAt[] = (st: St) =>
  resolveLetParamsFrom(_Map_keys(st.letSpans), st) as TypeAt[];
const isLet: (s: Stmt) => boolean = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const runInferImports = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  nsTable: Map<string, Map<string, Ty>>,
  openMode: boolean,
  values: Map<string, Scheme>,
  namespaces: Map<string, Map<string, Scheme>>,
  quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
  pluginsOpt: Option<HostPlugin[]>,
  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
): Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
  },
  IErr[]
> =>
  (([ctx, st]: [
    {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
      plugins: {
        name: string;
        parse: Option<
          (
            a: LocTok[],
            b: number,
            c: (a: LocTok[], b: number) => Result<[Expr, number], HookErr>,
          ) => Result<Option<[Expr, number]>, HookErr>
        >;
        inferCall: Option<
          (
            a: Expr,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: InferApi,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<(a: Expr) => Option<Expr>>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
        bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
      }[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, SpanAt>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    St,
  ]) =>
    (([after, st1, errs]: [
      {
        env: Map<string, Scheme>;
        open: boolean;
        ns: Map<string, Map<string, Scheme>>;
        aliasMap: Map<string, AliasInfo>;
        plugins: HostPlugin[];
        ops: Map<string, Scheme>;
        loopStack: Ty[][];
        letOwner: Map<string, SpanAt>;
        localNames: Set<string>;
        scopeNames: string[];
      },
      St,
      IErr[],
    ]) =>
      (([st2, errs1]: [St, IErr[]]) =>
        ((_v) =>
          _v.length === 0
            ? (Ok({
                env: after.env,
                types: zonkRecorded(st2),
                stmts: applyMarks(stmts, st2.marks),
                aliases: after.aliasMap,
                letParams: resolveLetParams(st2),
                variants: st2.variants,
              }) as Result<
                {
                  env: Map<string, Scheme>;
                  types: TypeAt[];
                  stmts: Stmt[];
                  aliases: Map<string, AliasInfo>;
                  letParams: TypeAt[];
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                },
                IErr[]
              >)
            : (Err(errs1) as Result<
                {
                  env: Map<string, Scheme>;
                  types: TypeAt[];
                  stmts: Stmt[];
                  aliases: Map<string, AliasInfo>;
                  letParams: TypeAt[];
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                },
                IErr[]
              >))(errs1))(inferExprStmtsFrom(after, stmts, st1, errs)))(
      inferGroups(ctx, letGroups(filter(isLet, stmts)), st, noErrs),
    ))(
    initialCtx(
      stmts,
      builtins,
      nsTable,
      openMode,
      { values: values, namespaces: namespaces, quals: quals, variants: variants },
      resolvePluginsDefault(pluginsOpt),
    ) as [
      {
        env: Map<string, Scheme>;
        open: boolean;
        ns: Map<string, Map<string, Scheme>>;
        aliasMap: Map<string, AliasInfo>;
        plugins: {
          name: string;
          parse: Option<
            (
              a: LocTok[],
              b: number,
              c: (a: LocTok[], b: number) => Result<[Expr, number], HookErr>,
            ) => Result<Option<[Expr, number]>, HookErr>
          >;
          inferCall: Option<
            (
              a: Expr,
              b: Expr[],
              c: Option<string>,
              d: St,
              e: InferApi,
            ) => Result<Option<[Ty, St]>, IErr>
          >;
          format: Option<(a: Expr) => Option<Expr>>;
          formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
          dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
          bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
        }[];
        ops: Map<string, Scheme>;
        loopStack: Ty[][];
        letOwner: Map<string, SpanAt>;
        localNames: Set<string>;
        scopeNames: string[];
      },
      St,
    ],
  );
const inferProgramImports$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  imports: Map<string, Scheme>,
  nsImports: Map<string, Map<string, Scheme>>,
  quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
  pluginsOpt: Option<HostPlugin[]>,
  importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
): Result<Map<string, Scheme>, IErr[]> =>
  _Result_map(
    (r: {
      env: Map<string, Scheme>;
      types: TypeAt[];
      stmts: Stmt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
    }) => r.env,
    runInferImports(
      stmts,
      builtins,
      namespaces,
      openMode,
      imports,
      nsImports,
      quals,
      pluginsOpt,
      importedVariants,
    ),
  );
/**
 * Env-only view — the shape every existing caller (compile.mochi,
 * module.mochi) and the host façades expect.
 */
export const inferProgramImports: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    imports: Map<string, Scheme>,
    nsImports: Map<string, Map<string, Scheme>>,
    quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
    pluginsOpt: Option<HostPlugin[]>,
    importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
  ],
  Result<Map<string, Scheme>, IErr[]>
> = _curry(9, inferProgramImports$);
const inferProgram$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
): Result<Map<string, Scheme>, IErr[]> =>
  inferProgramImports$(
    stmts,
    builtins,
    namespaces,
    openMode,
    new Map<string, Scheme>(),
    new Map<string, Map<string, Scheme>>(),
    new Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>(),
    None as Option<HostPlugin[]>,
    new Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>(),
  );
export const inferProgram: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
  ],
  Result<Map<string, Scheme>, IErr[]>
> = _curry(4, inferProgram$);
const inferProgramImportsTypes$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  imports: Map<string, Scheme>,
  nsImports: Map<string, Map<string, Scheme>>,
  quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
  pluginsOpt: Option<HostPlugin[]>,
  importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
): Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
  },
  IErr[]
> =>
  runInferImports(
    stmts,
    builtins,
    namespaces,
    openMode,
    imports,
    nsImports,
    quals,
    pluginsOpt,
    importedVariants,
  );
/**
 * The imports-aware full result — what the TS GRAPH driver needs (ADR 0090).
 * `inferProgramImports` throws away everything but `env`; a module in a graph
 * still has to annotate from its span -> type table, so the driver calls this
 * instead and reads `env` off the record itself.
 */
export const inferProgramImportsTypes: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    imports: Map<string, Scheme>,
    nsImports: Map<string, Map<string, Scheme>>,
    quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>,
    pluginsOpt: Option<HostPlugin[]>,
    importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
  ],
  Result<
    {
      env: Map<string, Scheme>;
      types: TypeAt[];
      stmts: Stmt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
    },
    IErr[]
  >
> = _curry(9, inferProgramImportsTypes$);
const inferProgramTypes$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
): Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
  },
  IErr[]
> =>
  runInferImports(
    stmts,
    builtins,
    namespaces,
    openMode,
    new Map<string, Scheme>(),
    new Map<string, Map<string, Scheme>>(),
    new Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>(),
    None as Option<HostPlugin[]>,
    new Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>(),
  );
/**
 * Like `inferProgram`, but also returns the span -> type map and alias scope
 * the TS backend drives annotation from (ADR 0090).
 */
export const inferProgramTypes: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
  ],
  Result<
    {
      env: Map<string, Scheme>;
      types: TypeAt[];
      stmts: Stmt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
    },
    IErr[]
  >
> = _curry(4, inferProgramTypes$);
const inferProgramTypesWith$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  pluginsOpt: Option<HostPlugin[]>,
): Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
  },
  IErr[]
> =>
  runInferImports(
    stmts,
    builtins,
    namespaces,
    openMode,
    new Map<string, Scheme>(),
    new Map<string, Map<string, Scheme>>(),
    new Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>(),
    pluginsOpt,
    new Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>(),
  );
/**
 * `inferProgramTypes` under a host plugin list (ADR 0109).
 */
export const inferProgramTypesWith: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    pluginsOpt: Option<HostPlugin[]>,
  ],
  Result<
    {
      env: Map<string, Scheme>;
      types: TypeAt[];
      stmts: Stmt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
    },
    IErr[]
  >
> = _curry(5, inferProgramTypesWith$);
const inferProgramWith$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  pluginsOpt: Option<HostPlugin[]>,
): Result<Map<string, Scheme>, IErr[]> =>
  inferProgramImports$(
    stmts,
    builtins,
    namespaces,
    openMode,
    new Map<string, Scheme>(),
    new Map<string, Map<string, Scheme>>(),
    new Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>(),
    pluginsOpt,
    new Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>(),
  );
export const inferProgramWith: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    pluginsOpt: Option<HostPlugin[]>,
  ],
  Result<Map<string, Scheme>, IErr[]>
> = _curry(5, inferProgramWith$);
const takeScheme: <A, B>(name: A, env: Map<A, B>, acc: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(name: A, env: Map<A, B>, acc: Map<A, B>) =>
    _Option_match(
      _Map_get(name, env),
      () => acc,
      (sc) => _Map_set(name, sc, acc),
    ),
);
const exportCtorsInto: <A, B, C>(
  ctors: ({ name: A } & C)[],
  i: number,
  env: Map<A, B>,
  acc: Map<A, B>,
) => Map<A, B> = _curry(
  4,
  <A, B, C>(ctors: ({ name: A } & C)[], i: number, env: Map<A, B>, acc: Map<A, B>) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, ctors);
        if ($loopMatch._tag === "None") {
          return acc;
        }
        if ($loopMatch._tag === "Some") {
          const { value: c } = $loopMatch;
          const $recur0 = ctors;
          const $recur1 = i + 1;
          const $recur2 = env;
          const $recur3 = takeScheme(c.name, env, acc);
          ctors = $recur0;
          i = $recur1;
          env = $recur2;
          acc = $recur3;
          continue;
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const exportedSchemesFrom: <A>(
  stmts: Stmt[],
  i0: number,
  env: Map<string, A>,
  acc0: Map<string, A>,
) => Map<string, A> = _curry(
  4,
  <A>(stmts: Stmt[], i0: number, env: Map<string, A>, acc0: Map<string, A>) => {
    let i: number = i0;
    let acc = acc0;
    while (true) {
      const _step = ((_v) =>
        _v._tag === "None"
          ? _done(acc)
          : _v._tag === "Some" && _v.value._tag === "SLet" && _v.value.exported === true
            ? (({ value: { name } }) => _recur(i + 1, takeScheme(name, env, acc)))(
                _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                  value: Extract<
                    Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                    { _tag: "SLet" }
                  >;
                },
              )
            : _v._tag === "Some" && _v.value._tag === "SExtern" && _v.value.exported === true
              ? (({ value: { name } }) => _recur(i + 1, takeScheme(name, env, acc)))(
                  _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                      { _tag: "SExtern" }
                    >;
                  },
                )
              : _v._tag === "Some" && _v.value._tag === "SType" && _v.value.exported === true
                ? (({ value: { ctors } }) => _recur(i + 1, exportCtorsInto(ctors, 0, env, acc)))(
                    _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<Stmt>, { _tag: "Some" }>["value"],
                        { _tag: "SType" }
                      >;
                    },
                  )
                : _v._tag === "Some"
                  ? _recur(i + 1, acc)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(_Array_get(i, stmts));
      if (_step._tag === "recur") {
        [i, acc] = _step.args;
        continue;
      }
      return _step.value;
    }
  },
);
export const exportedSchemes: <A>(stmts: Stmt[], env: Map<string, A>) => Map<string, A> = _curry(
  2,
  <A>(stmts: Stmt[], env: Map<string, A>) =>
    exportedSchemesFrom(stmts, 0, env, new Map<string, A>()),
);
