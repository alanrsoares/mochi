import type { LocTok } from "../lexer/lexer";
import type { Expr, Stmt } from "../ast/ast";
import type { SpanAt, St, Ty, TypeAt, VariantInfo } from "./types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { AliasInfo, Scheme, VarSets } from "./schemes";
import type { IErr } from "./infer-err";
import type { HookErr, HostPlugin, InferApi, TsApi } from "../extensions/plugin";
import type { Ctx } from "./infer-ctx";
import type { ModuleImports } from "./initial-env";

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
  _PMap,
  _P_MIN,
  _Set_size,
  _curry,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _tuple,
  filter,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { resolvePluginsDefault } from "../extensions/extensions";
import * as Plugins from "../extensions/plugin";
import * as Env from "./infer-ctx";
import { unifyAt } from "./infer-ctx";
import * as Errors from "./infer-err";
import { inferExpr, inferGroups } from "./infer-expr";
import { initialCtx } from "./initial-env";
import * as Start from "./initial-env";
import { literalErrs } from "./literal-switches";
import { letGroups } from "./let-groups";
import { applyMarks } from "./marks";
import { freeInType } from "./schemes";
import { sizedArrayErrs } from "./sized-arrays";
import { recordedTypes, showType, tUnit, zonk } from "./types";
import * as Types from "./types";
const inferExprStmtsFrom = (ctx: Ctx, stmts: Stmt[], st: St, errs: IErr[]): [St, IErr[]] => {
  const $match = stmts;
  if ($match.length === 0) {
    return _tuple(st, errs);
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    switch ($match$._tag) {
      case "SExpr": {
        const { value, span } = $match$;
        const $match$$ = inferExpr(ctx, value, st);
        if ($match$$._tag === "Err") {
          const { error: e } = $match$$;
          return inferExprStmtsFrom(ctx, rest, st, _Array_append(e, errs));
        }
        if ($match$$._tag === "Ok") {
          const {
            value: [t, st1],
          } = $match$$ as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>;
          const $match$$$ = unifyAt(ctx, t, tUnit, st1, span);
          switch ($match$$$._tag) {
            case "Err": {
              const { error: e } = $match$$$;
              return inferExprStmtsFrom(ctx, rest, st1, _Array_append(e, errs));
            }
            case "Ok": {
              const { value: st2 } = $match$$$;
              return inferExprStmtsFrom(ctx, rest, st2, errs);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        throw new Error("non-exhaustive match");
      }
      default: {
        return inferExprStmtsFrom(ctx, rest, st, errs);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
/**
 * Zonk every recorded node type against the FINAL state and restore source
 * order (`recordAt` prepends). Types are only resolved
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
const allShowFrom = (shown: string, uses: Ty[], i: number, st: St): boolean => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < uses.length) {
      {
        const $loopMatch = uses[i];
        {
          const use = $loopMatch;
          {
            const t: Ty = zonk(use, st);
            if (isConcrete(t) && showType(t) === shown) {
              const $recur0 = shown;
              const $recur1 = uses;
              const $recur2 = i + 1;
              const $recur3 = st;
              shown = $recur0;
              uses = $recur1;
              i = $recur2;
              st = $recur3;
              continue;
            } else {
              return false;
            }
          }
        }
      }
    } else {
      return true;
    }
  }
};
const agreedType = (uses: Ty[], st: St): Option<Ty> => {
  const $match = _Array_get(0, uses);
  switch ($match._tag) {
    case "None": {
      return None as Option<Ty>;
    }
    case "Some": {
      const { value: use } = $match;
      const first: Ty = zonk(use, st);
      return isConcrete(first) && allShowFrom(showType(first), uses, 1, st)
        ? (Some(first) as Option<Ty>)
        : (None as Option<Ty>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Resolve `letParams` for TS emit (ADR 0035): a noted `let` is annotated only
 * when its body instantiated it at ONE fully-concrete type. Uses zonk against
 * the FINAL state, like `zonkRecorded` — a use recorded mid-inference is still
 * full of unsolved vars.
 */
const resolveLetParamsFrom = (keys: string[], st: St): TypeAt[] => {
  const $match = keys;
  if ($match.length === 0) {
    return [] as TypeAt[];
  }
  if ($match.length >= 1) {
    const [k, ...rest] = $match;
    const tail = resolveLetParamsFrom(rest, st) as TypeAt[];
    const $match$ = _tuple(
      agreedType(_Map_getOr([] as Ty[], k, st.letUses), st),
      _Map_get(k, st.letSpans),
    );
    if ($match$[0]._tag === "Some" && $match$[1]._tag === "Some") {
      const [{ value: ty }, { value: span }] = $match$ as [
        Extract<[Option<Ty>, Option<SpanAt>][0], { _tag: "Some" }>,
        Extract<[Option<Ty>, Option<SpanAt>][1], { _tag: "Some" }>,
      ];
      return _Array_prepend({ span: span, ty: ty, sym: None }, tail);
    }
    return tail;
  }
  throw new Error("non-exhaustive match");
};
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
const inferProgram$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  open: boolean,
  imports: ModuleImports,
  plugins: Option<HostPlugin[]>,
): Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, VariantInfo>;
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
    (([after, st1, errs]: [Ctx, St, IErr[]]) =>
      (([st2, errs1]: [St, IErr[]]) => {
        const errs2: IErr[] =
          length(errs1) === 0 ? literalErrs(after, stmts, imports.reg, st2) : errs1;
        const $match = errs2;
        if ($match.length === 0) {
          return Ok({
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
              variants: Map<string, VariantInfo>;
            },
            IErr[]
          >;
        }
        return Err(errs2) as Result<
          {
            env: Map<string, Scheme>;
            types: TypeAt[];
            stmts: Stmt[];
            aliases: Map<string, AliasInfo>;
            letParams: TypeAt[];
            variants: Map<string, VariantInfo>;
          },
          IErr[]
        >;
      })(inferExprStmtsFrom(after, stmts, st1, errs)))(
      inferGroups(
        ctx,
        letGroups(filter(isLet, stmts)),
        st,
        sizedArrayErrs(stmts, imports, ctx.aliasMap),
      ),
    ))(
    initialCtx(stmts, builtins, namespaces, open, imports, resolvePluginsDefault(plugins)) as [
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
/**
 * Infer a module: `builtins` and `namespaces` are the prelude's types, `open`
 * lets an unbound name be a host global, and `plugins` is `None` for the
 * default list. The result has the final `env`; the program with its marks
 * (ADR 0204); the type of each node and `let` parameter (ADR 0035, 0090); and
 * what an importer needs. A failure has every type error (ADR 0004 §3).
 */
export const inferProgram: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    open: boolean,
    imports: ModuleImports,
    plugins: Option<HostPlugin[]>,
  ],
  Result<
    {
      env: Map<string, Scheme>;
      types: TypeAt[];
      stmts: Stmt[];
      aliases: Map<string, AliasInfo>;
      letParams: TypeAt[];
      variants: Map<string, VariantInfo>;
    },
    IErr[]
  >
> = _curry(6, inferProgram$);
const takeScheme: <A, B>(name: A, env: Map<A, B>, acc: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(name: A, env: Map<A, B>, acc: Map<A, B>) => {
    const $match = _Map_get(name, env);
    switch ($match._tag) {
      case "Some": {
        const { value: sc } = $match;
        return _Map_set(name, sc, acc);
      }
      case "None": {
        return acc;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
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
      if (Number.isInteger(i) && i >= 0 && i < ctors.length) {
        {
          const $loopMatch = ctors[i];
          {
            const c = $loopMatch;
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
        }
      } else {
        return acc;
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
      if (Number.isInteger(i) && i >= 0 && i < stmts.length) {
        {
          const $loopMatch = stmts[i];
          if ($loopMatch._tag === "SLet" && $loopMatch.exported === true) {
            const { name } = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1 = takeScheme(name, env, acc);
            i = $recur0;
            acc = $recur1;
            continue;
          }
          if ($loopMatch._tag === "SExtern" && $loopMatch.exported === true) {
            const { name } = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1 = takeScheme(name, env, acc);
            i = $recur0;
            acc = $recur1;
            continue;
          }
          if ($loopMatch._tag === "SType" && $loopMatch.exported === true) {
            const { ctors } = $loopMatch;
            const $recur0: number = i + 1;
            const $recur1 = exportCtorsInto(ctors, 0, env, acc);
            i = $recur0;
            acc = $recur1;
            continue;
          }
          const $recur0: number = i + 1;
          const $recur1 = acc;
          i = $recur0;
          acc = $recur1;
          continue;
        }
      } else {
        return acc;
      }
    }
  },
);
export const exportedSchemes: <A>(stmts: Stmt[], env: Map<string, A>) => Map<string, A> = _curry(
  2,
  <A>(stmts: Stmt[], env: Map<string, A>) =>
    exportedSchemesFrom(stmts, 0, env, new Map<string, A>()),
);
