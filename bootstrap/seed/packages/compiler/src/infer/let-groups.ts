import type { Expr, Stmt } from "../ast/ast";
import type { SpanAt, St, Ty } from "./types";
import type { Scheme, VarSets } from "./schemes";
import type { IErr } from "./infer-err";
import type { Ctx, LetOwner } from "./infer-ctx";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Some,
  _Array_concat,
  _Array_every,
  _Array_flatMap,
  _Array_get,
  _Map_delete,
  _Map_get,
  _Map_set,
  _Option_mapOr,
  _Option_match,
  _Set_fromArray,
  _Set_intersect,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _curry,
  _tuple,
  concat,
  eq,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { freeRefs, isInner } from "../ast/names";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan } from "../ast/spans";
import { children } from "../ast/walk";
import { isUpper } from "../parser/cursor";
import * as Env from "./infer-ctx";
import { withLets } from "./infer-ctx";
import { stronglyConnected } from "./scc";
import { typeErrHelp } from "./infer-err";
import {
  closedScheme,
  emptyVarSets,
  generalizeOver,
  givenVars,
  heldVars,
  mono,
  openVars,
  readVars,
} from "./schemes";
import { freshVar, noteLet, showType, zonk } from "./types";
import * as Types from "./types";
const idxOfFrom = (lets: Stmt[], i0: number, acc0: Map<string, number>): Map<string, number> => {
  let i: number = i0;
  let acc: Map<string, number> = acc0;
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < lets.length) {
      {
        const $loopMatch = lets[i];
        if (typeof $loopMatch === "object" && $loopMatch._tag === "SLet") {
          const { name } = $loopMatch;
          const $recur0: number = i + 1;
          const $recur1: Map<string, number> = _Map_set(name, i, acc);
          i = $recur0;
          acc = $recur1;
          continue;
        }
        const $recur0: number = i + 1;
        const $recur1: Map<string, number> = acc;
        i = $recur0;
        acc = $recur1;
        continue;
      }
    } else {
      return acc;
    }
  }
};
const depsOf: <A>(letStmt: Stmt, idxOf: Map<string, A>) => A[] = _curry(
  2,
  <A>(letStmt: Stmt, idxOf: Map<string, A>) => {
    const $match = letStmt;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return _Array_flatMap(
          (r: string) => {
            const $match$ = _Map_get(r, idxOf);
            switch ($match$._tag) {
              case "Some": {
                const { value: j } = $match$;
                return [j];
              }
              case "None": {
                return [] as A[];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          },
          _Set_toArray(
            _Set_fromArray(
              map(([name, ,]: [string, SpanAt]) => name, freeRefs(value, new Set<string>())),
            ),
          ),
        );
      }
      default: {
        return [] as A[];
      }
    }
  },
);
/**
 * `lets` in groups that refer to each other. A group comes after every group
 * that it uses.
 */
export const letGroups: (lets: Stmt[]) => Stmt[][] = (lets: Stmt[]) => {
  const idxOf: Map<string, number> = idxOfFrom(lets, 0, new Map<string, number>());
  return map(
    _Array_flatMap((i: number) => {
      const $match = _Array_get(i, lets);
      switch ($match._tag) {
        case "Some": {
          const { value: s } = $match;
          return [s];
        }
        case "None": {
          return [] as Stmt[];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }),
    stronglyConnected(map((s: Stmt) => depsOf(s, idxOf), lets)),
  );
};
const preBindGroupFrom = (
  group: Stmt[],
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] => {
  const $match = group;
  if ($match.length === 0) {
    return _tuple(env, st);
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    switch ($match$._tag) {
      case "SLet": {
        const { name } = $match$;
        const [v, st1] = freshVar(st);
        return preBindGroupFrom(rest, _Map_set(name, mono(v), env), st1);
      }
      default: {
        return preBindGroupFrom(rest, env, st);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const openGroup$ = (ctx: Ctx, group: Stmt[], st: St): [Ctx, St] => {
  const [env, st1] = preBindGroupFrom(group, ctx.env, st);
  const names: string[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name } = $match;
        return [name];
      }
      default: {
        return [] as string[];
      }
    }
  }, group);
  return _tuple({ ...ctx, env: env, scopeNames: _Array_concat(names, ctx.scopeNames) }, st1);
};
/**
 * The scope inside a group. Its names are in `scopeNames` because a `let … in`
 * inside a member must see their free variables.
 */
export const openGroup: _Curry<[ctx: Ctx, group: Stmt[], st: St], [Ctx, St]> = _curry(
  3,
  openGroup$,
);
const dropGroupFrom: <A>(group: Stmt[], env: Map<string, A>) => Map<string, A> = _curry(
  2,
  <A>(group: Stmt[], env: Map<string, A>) => {
    const $match = group;
    if ($match.length === 0) {
      return env;
    }
    if ($match.length >= 1) {
      const [s, ...rest] = $match;
      const $match$ = s;
      switch ($match$._tag) {
        case "SLet": {
          const { name } = $match$;
          return dropGroupFrom(rest, _Map_delete(name, env));
        }
        default: {
          return dropGroupFrom(rest, env);
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
export const isCtor: (fn: Expr) => boolean = (fn: Expr) => {
  const $match = fn;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    return isUpper(name);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EField" &&
    typeof $match.target === "object" &&
    $match.target._tag === "ERef"
  ) {
    const { name } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    return isUpper(name);
  }
  return false;
};
/**
 * Whether `e` calls no function when it runs, except constructors and operators.
 */
export const isValue: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ELambda") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "ECall") {
        const { fn, args, origin } = $loopMatch;
        return (
          (eq(origin, Some("op") as Option<string>) || isCtor(fn)) && _Array_every(isValue, args)
        );
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "EPipe") {
        const { left, right, fast, span: sp } = $loopMatch;
        e = pipeAsCall(left, right, fast, sp);
        continue;
      }
      return _Array_every(isValue, children(e));
    }
  }
};
/**
 * The variables that no member of the group quantifies: the value of a member is
 * made once, so all uses of a place in it have one type (ADR 0303).
 */
const heldInGroup = (group: Stmt[], bodyTypes: Map<string, Ty>, st: St): VarSets =>
  reduce(
    _curry(2, (acc: VarSets, s: Stmt) => {
      const $match = s;
      if (typeof $match === "object" && $match._tag === "SLet") {
        const { name, value } = $match;
        if (!isValue(value)) {
          const $match$ = _Map_get(name, bodyTypes);
          switch ($match$._tag) {
            case "Some": {
              const { value: t } = $match$;
              return heldVars(t, st, acc);
            }
            case "None": {
              return acc;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
      return acc;
    }),
    emptyVarSets,
    group,
  );
const openIn: <A, B>(
  name: A,
  env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
  st: St,
) => VarSets = _curry(
  3,
  <A, B>(name: A, env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>, st: St) =>
    _Option_mapOr(
      emptyVarSets,
      (sc: { ty: Ty; rvars: number[]; vars: number[] } & B) => openVars(sc, st),
      _Map_get(name, env),
    ),
);
/**
 * The members that have an open variable because of `heldInGroup`.
 */
const openPlaces: <A>(
  stmts: Stmt[],
  env: Map<string, { ty: Ty; rvars: number[]; vars: number[] } & A>,
  st: St,
) => { name: string; span: SpanAt; open: Set<number> }[] = _curry(
  3,
  <A>(stmts: Stmt[], env: Map<string, { ty: Ty; rvars: number[]; vars: number[] } & A>, st: St) =>
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      if (typeof $match === "object" && $match._tag === "SLet") {
        const { name, nameSpan: span, value } = $match;
        if (!isValue(value)) {
          const open: VarSets = openIn(name, env, st);
          return _Set_size(open.tv) + _Set_size(open.rv) > 0
            ? [{ name: name, span: span, open: open.tv }]
            : ([] as { name: string; span: SpanAt; open: Set<number> }[]);
        }
      }
      return [] as { name: string; span: SpanAt; open: Set<number> }[];
    }, stmts),
);
const closeScope$ = (stmts: Stmt[], env: Map<string, Scheme>, st: St): Map<string, Scheme> =>
  reduce(
    _curry(2, (acc: Map<string, Scheme>, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name } = $match;
          const $match$ = _Map_get(name, acc);
          switch ($match$._tag) {
            case "Some": {
              const { value: sc } = $match$;
              return _Map_set(name, closedScheme(sc.ty, st), acc);
            }
            case "None": {
              return acc;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        default: {
          return acc;
        }
      }
    }),
    env,
    stmts,
  );
/**
 * The scope that the module ends with: what the module solved is in each type, and
 * what it did not solve is quantified, so no variable of this module gets out.
 */
export const closeScope: _Curry<
  [stmts: Stmt[], env: Map<string, Scheme>, st: St],
  Map<string, Scheme>
> = _curry(3, closeScope$);
/**
 * An error for each place whose type the module does not solve and an export can
 * give out: two importers could give it two types.
 */
export const openPlaceErrs: <A>(
  stmts: Stmt[],
  env: Map<string, { ty: Ty; rvars: number[]; vars: number[] } & A>,
  st: St,
) => IErr[] = _curry(
  3,
  <A>(stmts: Stmt[], env: Map<string, { ty: Ty; rvars: number[]; vars: number[] } & A>, st: St) => {
    const exported: Set<number> = reduce(
      _curry(2, (acc: Set<number>, s: Stmt) => {
        const $match = s;
        if (typeof $match === "object" && $match._tag === "SLet" && $match.exported === true) {
          const { name } = $match;
          const $match$ = _Map_get(name, env);
          switch ($match$._tag) {
            case "Some": {
              const { value: sc } = $match$;
              return _Set_union(
                acc,
                _Set_intersect(givenVars(zonk(sc.ty, st), emptyVarSets.tv), openVars(sc, st).tv),
              );
            }
            case "None": {
              return acc;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        return acc;
      }),
      emptyVarSets.tv,
      stmts,
    );
    return _Array_flatMap(
      (p: { name: string; open: Set<number>; span: SpanAt }) => {
        const $match = _Map_get(p.name, env);
        switch ($match._tag) {
          case "Some": {
            const { value: sc } = $match;
            const t: Ty = zonk(sc.ty, st);
            const read: Set<number> = _Set_intersect(readVars(t, emptyVarSets.tv), p.open);
            return _Set_size(_Set_intersect(read, exported)) > 0
              ? [
                  typeErrHelp(
                    `the type of '${p.name}' is not complete: ${showType(t)}`,
                    p.span,
                    `an export uses it, so write its type: \`let ${p.name} : T = …\``,
                  ),
                ]
              : ([] as IErr[]);
          }
          case "None": {
            return [] as IErr[];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
      openPlaces(stmts, env, st),
    );
  },
);
const generalizeGroupFrom = (
  group: Stmt[],
  bodyTypes: Map<string, Ty>,
  preEnv: Map<string, Scheme>,
  env: Map<string, Scheme>,
  names: string[],
  held: VarSets,
  st: St,
): Map<string, Scheme> => {
  const $match = group;
  if ($match.length === 0) {
    return env;
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    switch ($match$._tag) {
      case "SLet": {
        const { name, annot } = $match$;
        const $match$$ = _Map_get(name, bodyTypes);
        switch ($match$$._tag) {
          case "Some": {
            const { value: t } = $match$$;
            const widen: boolean = _Option_match(
              annot,
              () => true,
              () => false,
            );
            return generalizeGroupFrom(
              rest,
              bodyTypes,
              preEnv,
              _Map_set(name, generalizeOver(env, names, held, t, st, widen), env),
              names,
              held,
              st,
            );
          }
          case "None": {
            return generalizeGroupFrom(
              rest,
              bodyTypes,
              preEnv,
              _Option_match(
                _Map_get(name, preEnv),
                () => env,
                (sc) => _Map_set(name, sc, env),
              ),
              names,
              held,
              st,
            );
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      default: {
        return generalizeGroupFrom(rest, bodyTypes, preEnv, env, names, held, st);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const noteGroupLets = (
  group: Stmt[],
  env: Map<
    string,
    {
      eq: number[];
      eqRows: number[];
      gpu: boolean;
      ord: number[];
      ordRows: number[];
      rvars: number[];
      ty: Ty;
      vars: number[];
    }
  >,
  letOwner: Map<string, LetOwner>,
  st: St,
): [Map<string, LetOwner>, St] => {
  const $match = group;
  if ($match.length === 0) {
    return _tuple(letOwner, st);
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    if (typeof $match$ === "object" && $match$._tag === "SLet") {
      const { name, value } = $match$;
      if (!isInner(name)) {
        const sp: SpanAt = exprSpan(value);
        return noteGroupLets(
          rest,
          env,
          _Option_mapOr(
            letOwner,
            (sc: {
              eq: number[];
              eqRows: number[];
              gpu: boolean;
              ord: number[];
              ordRows: number[];
              rvars: number[];
              ty: Ty;
              vars: number[];
            }) => _Map_set(name, { letAt: sp, letScheme: sc }, letOwner),
            _Map_get(name, env),
          ),
          noteLet(sp, st),
        );
      }
    }
    return noteGroupLets(rest, env, letOwner, st);
  }
  throw new Error("non-exhaustive match");
};
const closeGroup$ = (
  ctx: Ctx,
  inner: Ctx,
  group: Stmt[],
  bodyTypes: Map<string, Ty>,
  st: St,
): [Ctx, St] => {
  const env: Map<string, Scheme> = generalizeGroupFrom(
    group,
    bodyTypes,
    inner.env,
    dropGroupFrom(group, inner.env),
    ctx.scopeNames,
    heldInGroup(group, bodyTypes, st),
    st,
  );
  const [letOwner, st1] = noteGroupLets(group, env, ctx.letOwner, st);
  const scopeNames: string[] = concat(
    map(
      (p: { name: string; span: SpanAt; open: Set<number> }) => p.name,
      openPlaces(group, env, st),
    ),
    ctx.scopeNames,
  );
  return _tuple({ ...ctx, env: env, letOwner: letOwner, scopeNames: scopeNames }, st1);
};
/**
 * The scope after a group: `ctx` with each member generalized. `inner` is the
 * scope inside the group, and `bodyTypes` has the type of each member that
 * typed.
 */
export const closeGroup: _Curry<
  [ctx: Ctx, inner: Ctx, group: Stmt[], bodyTypes: Map<string, Ty>, st: St],
  [Ctx, St]
> = _curry(5, closeGroup$);
