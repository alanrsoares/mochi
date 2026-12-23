import type { TypeExpr } from "../ast/ast";
import type { SpanAt, St, Ty } from "./types";
import type { AliasInfo, Scheme } from "./schemes";
import type { IErr } from "./infer-err";
import type { HostPlugin } from "../extensions/plugin";

/**
 * What the names of an expression mean. Annotate every `ctx` parameter with it,
 * so the emitted TypeScript names the type (ADR 0044).
 */
export type Ctx = {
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
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  Ok,
  _Result_map,
  _Set_fromArray,
  _curry,
  _keyOf,
  _setAdd,
  _tuple,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { typeSpan } from "../ast/spans";
import * as Plugins from "../extensions/plugin";
import { nameAliases, typeErr, typeErrHelp } from "./infer-err";
import { typeExprToType } from "./schemes";
import * as Schemes from "./schemes";
import { fits, lazyListMsg, unify } from "./types";
import * as Types from "./types";

const unifyAt$ = (ctx: Ctx, left: Ty, right: Ty, st: St, sp: SpanAt): Result<St, IErr> => {
  const $match = unify(left, right, st);
  switch ($match._tag) {
    case "Ok": {
      const { value: newSt } = $match;
      return Ok(newSt) as Result<St, IErr>;
    }
    case "Err": {
      const { error: e } = $match;
      return e.message === lazyListMsg
        ? (Err(typeErrHelp(e.message, sp, "force it first with `List.toArray`")) as Result<
            St,
            IErr
          >)
        : (Err(typeErr(nameAliases(e.message, ctx.aliasMap), sp)) as Result<St, IErr>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * An unbound name is a host global.
 * The prelude's schemes. An operator call finds its callee here even when the
 * module binds the name again (ADR 0161).
 * The parameter types of each loop around the expression, innermost first.
 * The value span of each `let` in scope, for its uses to be noted (ADR 0035).
 * Names whose entry in `env` may hold free type variables: every local binder
 * of the module, and the group being inferred. Every other entry is closed,
 * so `generalizeOver` reads only these.
 * `left` and `right` are the same type.
 */
export const unifyAt: _Curry<
  [ctx: Ctx, left: Ty, right: Ty, st: St, sp: SpanAt],
  Result<St, IErr>
> = _curry(5, unifyAt$);
const fitsAt$ = (ctx: Ctx, actual: Ty, expected: Ty, st: St, sp: SpanAt): Result<St, IErr> => {
  const $match = fits(actual, expected, st);
  switch ($match._tag) {
    case "Ok": {
      const { value: newSt } = $match;
      return Ok(newSt) as Result<St, IErr>;
    }
    case "Err": {
      const { error: e } = $match;
      return Err(typeErr(nameAliases(e.message, ctx.aliasMap), sp)) as Result<St, IErr>;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * `actual` may be used as `expected` (ADR 0098 optional fields).
 */
export const fitsAt: _Curry<
  [ctx: Ctx, actual: Ty, expected: Ty, st: St, sp: SpanAt],
  Result<St, IErr>
> = _curry(5, fitsAt$);
const lowerAnnot$ = (
  ctx: Ctx,
  te: TypeExpr,
  vars: Map<string, Ty>,
  st: St,
): [Ty, Map<string, Ty>, St] =>
  typeExprToType(te, vars, st, ctx.aliasMap, _Set_fromArray([] as string[]));
/**
 * The type that an annotation means. `vars` holds the type variables that the
 * annotations of one lambda share.
 */
export const lowerAnnot: _Curry<
  [ctx: Ctx, te: TypeExpr, vars: Map<string, Ty>, st: St],
  [Ty, Map<string, Ty>, St]
> = _curry(4, lowerAnnot$);
const pinTo$ = (ctx: Ctx, te: TypeExpr, t: Ty, st: St): Result<[Ty, St], IErr> =>
  (([annotT, , st1]: [Ty, Map<string, Ty>, St]) =>
    _Result_map((st2: St) => _tuple(annotT, st2), fitsAt$(ctx, t, annotT, st1, typeSpan(te))))(
    lowerAnnot$(ctx, te, new Map<string, Ty>(), st),
  );
/**
 * `t` pinned to a binding's annotation (ADR 0044, 0081). Do this before the
 * binding generalizes: a literal against a union then keeps the union and does
 * not widen to `string`.
 */
export const pinTo: _Curry<
  [ctx: Ctx, te: TypeExpr, t: Ty, st: St],
  Result<[Ty, St], IErr>
> = _curry(4, pinTo$);
const withEnv$ = (ctx: Ctx, env: Map<string, Scheme>): Ctx => ({ ...ctx, env: env });
/**
 * The same scope with another `env`.
 */
export const withEnv: _Curry<[ctx: Ctx, env: Map<string, Scheme>], Ctx> = _curry(2, withEnv$);
const withLets$ = (ctx: Ctx, env: Map<string, Scheme>, letOwner: Map<string, SpanAt>): Ctx => ({
  ...ctx,
  env: env,
  letOwner: letOwner,
});
/**
 * The scope inside bindings that `letOwner` notes too (ADR 0035). It is scoped
 * as `env` is, so a binding that shadows a name takes over its annotation.
 */
export const withLets: _Curry<
  [ctx: Ctx, env: Map<string, Scheme>, letOwner: Map<string, SpanAt>],
  Ctx
> = _curry(3, withLets$);
