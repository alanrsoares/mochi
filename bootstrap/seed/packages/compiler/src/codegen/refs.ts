import type {
  Ctor,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  Name,
  SeqElem,
  Stmt,
} from "../ast/ast";
import type { GCtx } from "./gen-ctx";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_get,
  _Map_get,
  _Map_has,
  _Option_match,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_union,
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
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  add,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Gen from "./gen-ctx";
import { allOf, someOf } from "./pattern";
import { collapseLambda } from "./lam-params";
import { loopNeedsStep } from "./loops";
import {
  bindRuntime,
  builtinMatchPlan,
  curries,
  emptyNsEmit,
  folds,
  fusesOptionalMatch,
  hasPipeHole,
  isListMatch,
  isPrimLitKey,
  isShortCircuit,
  isTwinCall,
  nsRuntimeId,
  primMembers,
} from "./forms";
import { typeExprArity } from "./decls";
/**
 * Marks a use of an aliased operator in the reference set. Not an identifier,
 * so it cannot be mistaken for a source name.
 */
export const opMarker: string = "@op:";
const loopInitRefsFrom = (
  ctx: GCtx,
  params: LoopParam[],
  i: number,
  acc: Set<string>,
): Set<string> =>
  _Option_match(
    _Array_get(i, params),
    () => acc,
    (p) => loopInitRefsFrom(ctx, params, i + 1, exprRefs$(ctx, p.init, acc)),
  );
const exprRefsListFrom = (ctx: GCtx, xs: Expr[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, xs),
    () => acc,
    (x) => exprRefsListFrom(ctx, xs, i + 1, exprRefs$(ctx, x, acc)),
  );
const exprRefsInterpPartsFrom = (
  ctx: GCtx,
  parts: InterpPart[],
  i: number,
  acc: Set<string>,
): Set<string> =>
  _Option_match(
    _Array_get(i, parts),
    () => acc,
    (p) =>
      exprRefsInterpPartsFrom(
        ctx,
        parts,
        i + 1,
        ((_v) =>
          _v._tag === "IPLit"
            ? acc
            : _v._tag === "IPExpr"
              ? (({ expr: ex }) => exprRefs$(ctx, ex, acc))(_v)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(p),
      ),
  );
const exprRefsArmsFrom = (ctx: GCtx, arms: MatchArm[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, arms),
    () => acc,
    (a) => {
      const acc1: Set<string> = _Option_match(
        a.guard,
        () => acc,
        (g) => exprRefs$(ctx, g, acc),
      );
      return exprRefsArmsFrom(ctx, arms, i + 1, exprRefs$(ctx, a.body, acc1));
    },
  );
const exprRefsFieldsFrom = (ctx: GCtx, fields: Field[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, fields),
    () => acc,
    (f) => exprRefsFieldsFrom(ctx, fields, i + 1, exprRefs$(ctx, f.value, acc)),
  );
const exprRefsEntriesFrom = (
  ctx: GCtx,
  entries: MapEntry[],
  i: number,
  acc: Set<string>,
): Set<string> =>
  _Option_match(
    _Array_get(i, entries),
    () => acc,
    (en) =>
      exprRefsEntriesFrom(
        ctx,
        entries,
        i + 1,
        exprRefs$(ctx, en.value, exprRefs$(ctx, en.key, acc)),
      ),
  );
const exprRefs$ = (ctx: GCtx, e: Expr, acc: Set<string>): Set<string> =>
  ((_v) =>
    _v._tag === "ENum"
      ? acc
      : _v._tag === "EUnit"
        ? acc
        : _v._tag === "EBool"
          ? acc
          : _v._tag === "EStr"
            ? acc
            : _v._tag === "ERef"
              ? (({ name }) => _Set_add(name, acc))(_v)
              : _v._tag === "ECall" &&
                  (({ fn, args, origin }) => isShortCircuit(fn, args, origin))(_v)
                ? (({ fn, args, origin }) => exprRefsListFrom(ctx, args, 0, acc))(_v)
                : _v._tag === "ECall" &&
                    (({ fn, args, origin }) => folds(ctx, fn, args, origin))(_v)
                  ? (({ fn, args, origin }) => exprRefsListFrom(ctx, args, 0, acc))(_v)
                  : _v._tag === "ECall" &&
                      _v.fn._tag === "ERef" &&
                      _v.origin._tag === "Some" &&
                      _v.origin.value === "op" &&
                      (({ fn: { name }, args }) => _Map_has(name, ctx.opAliases))(
                        _v as Extract<Expr, { _tag: "ECall" }> & {
                          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                          origin: Extract<
                            Extract<Expr, { _tag: "ECall" }>["origin"],
                            { _tag: "Some" }
                          >;
                        },
                      )
                    ? (({ fn: { name }, args }) =>
                        exprRefsListFrom(ctx, args, 0, _Set_add(`${opMarker}${name}`, acc)))(
                        _v as Extract<Expr, { _tag: "ECall" }> & {
                          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                          origin: Extract<
                            Extract<Expr, { _tag: "ECall" }>["origin"],
                            { _tag: "Some" }
                          >;
                        },
                      )
                    : _v._tag === "ECall"
                      ? (({ fn, args, origin }) =>
                          isTwinCall(ctx, fn, length(args), origin)
                            ? exprRefsListFrom(ctx, args, 0, acc)
                            : exprRefsListFrom(ctx, args, 0, exprRefs$(ctx, fn, acc)))(_v)
                      : _v._tag === "ELambda"
                        ? (({ params, body, span: lsp }) =>
                            (([cparams, cbody, fills]: [
                              LamParam[],
                              Expr,
                              { labVar: string; labs: LamParam[] }[],
                            ]) => {
                              const acc2: Set<string> = curries(ctx, length(cparams), lsp)
                                ? _Set_add("_curry", acc)
                                : acc;
                              const acc3: Set<string> = reduce(
                                _curry(
                                  2,
                                  (a: Set<string>, g: { labs: LamParam[]; labVar: string }) =>
                                    reduce(
                                      _curry(2, (b: Set<string>, lab: LamParam) =>
                                        ((_v) =>
                                          _v._tag === "LPSpanned" &&
                                          _v.param._tag === "LPLabeled" &&
                                          _v.param.defaultValue._tag === "Some"
                                            ? (({
                                                param: {
                                                  defaultValue: { value: d },
                                                },
                                              }) => exprRefs$(ctx, d, b))(
                                                _v as Extract<LamParam, { _tag: "LPSpanned" }> & {
                                                  param: Extract<
                                                    Extract<
                                                      LamParam,
                                                      { _tag: "LPSpanned" }
                                                    >["param"],
                                                    { _tag: "LPLabeled" }
                                                  > & {
                                                    defaultValue: Extract<
                                                      Extract<
                                                        Extract<
                                                          LamParam,
                                                          { _tag: "LPSpanned" }
                                                        >["param"],
                                                        { _tag: "LPLabeled" }
                                                      >["defaultValue"],
                                                      { _tag: "Some" }
                                                    >;
                                                  };
                                                },
                                              )
                                            : _v._tag === "LPLabeled" &&
                                                _v.defaultValue._tag === "Some"
                                              ? (({ defaultValue: { value: d } }) =>
                                                  exprRefs$(ctx, d, b))(
                                                  _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
                                                    defaultValue: Extract<
                                                      Extract<
                                                        LamParam,
                                                        { _tag: "LPLabeled" }
                                                      >["defaultValue"],
                                                      { _tag: "Some" }
                                                    >;
                                                  },
                                                )
                                              : b)(lab),
                                      ),
                                      a,
                                      g.labs,
                                    ),
                                ),
                                acc2,
                                fills,
                              );
                              return exprRefs$(ctx, cbody, acc3);
                            })(collapseLambda(params, body)))(_v)
                        : _v._tag === "ELetIn"
                          ? (({ value, body }) => exprRefs$(ctx, body, exprRefs$(ctx, value, acc)))(
                              _v,
                            )
                          : _v._tag === "ELetBind"
                            ? (({ monad, value, body }) =>
                                exprRefs$(
                                  ctx,
                                  body,
                                  exprRefs$(ctx, value, _Set_add(bindRuntime(monad), acc)),
                                ))(_v)
                            : _v._tag === "EPipe"
                              ? (({ left, right, fast }) =>
                                  ((acc1: Set<string>) =>
                                    ((_v) =>
                                      _v._tag === "ECall" &&
                                      (({ fn: rfn, args: rargs, origin }) =>
                                        !hasPipeHole(right) &&
                                        (fast || ctx.flattenPipe) &&
                                        isTwinCall(ctx, rfn, length(rargs) + 1, origin))(_v)
                                        ? (({ fn: rfn, args: rargs, origin }) =>
                                            exprRefsListFrom(ctx, rargs, 0, acc1))(_v)
                                        : exprRefs$(ctx, right, acc1))(right))(
                                    exprRefs$(ctx, left, acc),
                                  ))(_v)
                              : _v._tag === "EDo"
                                ? (({ exprs }) => exprRefsListFrom(ctx, exprs, 0, acc))(_v)
                                : _v._tag === "ETernary"
                                  ? (({ cond, thenE, elseE }) =>
                                      exprRefs$(
                                        ctx,
                                        elseE,
                                        exprRefs$(ctx, thenE, exprRefs$(ctx, cond, acc)),
                                      ))(_v)
                                  : _v._tag === "EMatch"
                                    ? (({ scrutinee, arms }) =>
                                        ((acc1: Set<string>) =>
                                          ((acc2: Set<string>) =>
                                            exprRefsArmsFrom(
                                              ctx,
                                              arms,
                                              0,
                                              _Option_match(
                                                builtinMatchPlan(ctx, scrutinee, arms),
                                                () => acc2,
                                                (plan) => _Set_add(plan.helper, acc2),
                                              ),
                                            ))(
                                            someOf(
                                              (a: MatchArm) =>
                                                ((_v) =>
                                                  _v._tag === "PList" &&
                                                  _v.rest._tag === "Some" &&
                                                  _v.rest.value._tag === "PBind"
                                                    ? true
                                                    : _v._tag === "PBind"
                                                      ? isListMatch(arms)
                                                      : false)(a.pattern),
                                              arms,
                                            )
                                              ? _Set_add("_list", acc1)
                                              : acc1,
                                          ))(
                                          ((_v) =>
                                            _v._tag === "EField" &&
                                            _v.optional === true &&
                                            (({ target }) => fusesOptionalMatch(ctx, arms))(_v)
                                              ? (({ target }) => exprRefs$(ctx, target, acc))(_v)
                                              : exprRefs$(ctx, scrutinee, acc))(scrutinee),
                                        ))(_v)
                                    : _v._tag === "ERecord"
                                      ? (({ fields, spread }) =>
                                          exprRefsFieldsFrom(
                                            ctx,
                                            fields,
                                            0,
                                            _Option_match(
                                              spread,
                                              () => acc,
                                              (s) => exprRefs$(ctx, s, acc),
                                            ),
                                          ))(_v)
                                      : _v._tag === "EField"
                                        ? (({ target, name, optional }) =>
                                            _Option_match(
                                              emptyNsEmit(target, name, None as Option<string>),
                                              () =>
                                                _Option_match(
                                                  nsRuntimeId(ctx, target, name),
                                                  () =>
                                                    exprRefs$(
                                                      ctx,
                                                      target,
                                                      optional ? _Set_add("_opt", acc) : acc,
                                                    ),
                                                  (rt) => _Set_add(rt, acc),
                                                ),
                                              () =>
                                                ((_v) =>
                                                  _v._tag === "ERef" && _v.name === "List"
                                                    ? _Set_add("_list", acc)
                                                    : acc)(target),
                                            ))(_v)
                                        : _v._tag === "ELoop"
                                          ? (({ params, body }) =>
                                              ((acc1: Set<string>) =>
                                                ((acc2: Set<string>) => exprRefs$(ctx, body, acc2))(
                                                  loopInitRefsFrom(ctx, params, 0, acc1),
                                                ))(
                                                loopNeedsStep(body, params)
                                                  ? _Set_add("_recur", _Set_add("_done", acc))
                                                  : acc,
                                              ))(_v)
                                          : _v._tag === "ERecur"
                                            ? (({ args }) => exprRefsListFrom(ctx, args, 0, acc))(
                                                _v,
                                              )
                                            : _v._tag === "ETuple"
                                              ? (({ elements }) =>
                                                  exprRefsListFrom(ctx, elements, 0, acc))(_v)
                                              : _v._tag === "EArr"
                                                ? (({ elements }) =>
                                                    exprRefsListFrom(
                                                      ctx,
                                                      map((el: SeqElem) => {
                                                        const $match = el;
                                                        switch ($match._tag) {
                                                          case "SEExpr": {
                                                            const { expr: e } = $match;
                                                            return e;
                                                          }
                                                          case "SESpread": {
                                                            const { expr: e } = $match;
                                                            return e;
                                                          }
                                                          default: {
                                                            throw new Error("non-exhaustive match");
                                                          }
                                                        }
                                                      }, elements),
                                                      0,
                                                      acc,
                                                    ))(_v)
                                                : _v._tag === "EList"
                                                  ? (({ elements }) =>
                                                      exprRefsListFrom(
                                                        ctx,
                                                        map((el: SeqElem) => {
                                                          const $match = el;
                                                          switch ($match._tag) {
                                                            case "SEExpr": {
                                                              const { expr: e } = $match;
                                                              return e;
                                                            }
                                                            case "SESpread": {
                                                              const { expr: e } = $match;
                                                              return e;
                                                            }
                                                            default: {
                                                              throw new Error(
                                                                "non-exhaustive match",
                                                              );
                                                            }
                                                          }
                                                        }, elements),
                                                        0,
                                                        _Set_add("_list", acc),
                                                      ))(_v)
                                                  : _v._tag === "ESet"
                                                    ? (({ elements }) =>
                                                        exprRefsListFrom(
                                                          ctx,
                                                          map((el: SeqElem) => {
                                                            const $match = el;
                                                            switch ($match._tag) {
                                                              case "SEExpr": {
                                                                const { expr: e } = $match;
                                                                return e;
                                                              }
                                                              case "SESpread": {
                                                                const { expr: e } = $match;
                                                                return e;
                                                              }
                                                              default: {
                                                                throw new Error(
                                                                  "non-exhaustive match",
                                                                );
                                                              }
                                                            }
                                                          }, elements),
                                                          0,
                                                          primMembers(ctx, elements)
                                                            ? acc
                                                            : _Map_has(
                                                                  "_Set_fromArray",
                                                                  ctx.opAliases,
                                                                )
                                                              ? _Set_add(
                                                                  `${opMarker}_Set_fromArray`,
                                                                  acc,
                                                                )
                                                              : _Set_add("_Set_fromArray", acc),
                                                        ))(_v)
                                                    : _v._tag === "EMap"
                                                      ? (({ entries }) =>
                                                          exprRefsEntriesFrom(
                                                            ctx,
                                                            entries,
                                                            0,
                                                            allOf(
                                                              (en: MapEntry) =>
                                                                isPrimLitKey(en.key),
                                                              entries,
                                                            )
                                                              ? acc
                                                              : _Map_has(
                                                                    "_Map_fromEntries",
                                                                    ctx.opAliases,
                                                                  )
                                                                ? _Set_add(
                                                                    `${opMarker}_Map_fromEntries`,
                                                                    acc,
                                                                  )
                                                                : _Set_add("_Map_fromEntries", acc),
                                                          ))(_v)
                                                      : _v._tag === "EInterp"
                                                        ? (({ parts }) =>
                                                            exprRefsInterpPartsFrom(
                                                              ctx,
                                                              parts,
                                                              0,
                                                              acc,
                                                            ))(_v)
                                                        : (() => {
                                                            throw new Error("non-exhaustive match");
                                                          })())(e);
export const exprRefs: _Curry<[ctx: GCtx, e: Expr, acc: Set<string>], Set<string>> = _curry(
  3,
  exprRefs$,
);
const boundNamesFrom = (
  valueRefs: Set<string>,
  stmts: Stmt[],
  i: number,
  acc: Set<string>,
): Set<string> => {
  let $valueRefs = valueRefs;
  let $stmts = stmts;
  let $i = i;
  let $acc = acc;
  while (true) {
    const valueRefs = $valueRefs,
      stmts = $stmts,
      i = $i,
      acc = $acc;
    {
      const $loopMatch = _Array_get(i, stmts);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: s } = $loopMatch;
        const $recur0 = valueRefs;
        const $recur1 = stmts;
        const $recur2 = i + 1;
        const $recur3 = ((_v) =>
          _v._tag === "SLet"
            ? (({ name }) => _Set_add(name, acc))(_v)
            : _v._tag === "SExtern"
              ? (({ name }) => _Set_add(name, acc))(_v)
              : _v._tag === "SType"
                ? (({ ctors, exported }) =>
                    _Set_union(
                      acc,
                      _Set_fromArray(
                        map(
                          (c: Ctor) => c.name,
                          filter((c: Ctor) => exported || _Set_has(c.name, valueRefs), ctors),
                        ),
                      ),
                    ))(_v)
                : _v._tag === "SImport"
                  ? (({ names }) =>
                      _Set_union(acc, _Set_fromArray(map((n: Name) => n.name, names))))(_v)
                  : _v._tag === "SImportNs"
                    ? (({ alias }) => _Set_add(alias.name, acc))(_v)
                    : _v._tag === "SError"
                      ? acc
                      : _v._tag === "SExpr"
                        ? acc
                        : (() => {
                            throw new Error("non-exhaustive match");
                          })())(s);
        $valueRefs = $recur0;
        $stmts = $recur1;
        $i = $recur2;
        $acc = $recur3;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const boundNames$ = (valueRefs: Set<string>, stmts: Stmt[]): Set<string> =>
  boundNamesFrom(valueRefs, stmts, 0, _Set_fromArray([] as string[]));
export const boundNames: _Curry<[valueRefs: Set<string>, stmts: Stmt[]], Set<string>> = _curry(
  2,
  boundNames$,
);
const collectValueRefs$ = (ctx: GCtx, stmts: Stmt[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, stmts),
    () => acc,
    (s) =>
      collectValueRefs$(
        ctx,
        stmts,
        i + 1,
        ((_v) =>
          _v._tag === "SLet"
            ? (({ value }) => exprRefs$(ctx, value, acc))(_v)
            : _v._tag === "SExpr"
              ? (({ value }) => exprRefs$(ctx, value, acc))(_v)
              : acc)(s),
      ),
  );
/**
 * Names referenced in let/expr values — not patterns. `| TLet =>` does not
 * count, so a local unused ctor factory can be dropped.
 */
export const collectValueRefs: _Curry<
  [ctx: GCtx, stmts: Stmt[], i: number, acc: Set<string>],
  Set<string>
> = _curry(4, collectValueRefs$);
const refsForStmt = (ctx: GCtx, s: Stmt): Set<string> =>
  ((_v) =>
    _v._tag === "SLet" &&
    _v.value._tag === "ELambda" &&
    (({ name, value: { params, body } }) =>
      eq(_Map_get(name, ctx.rawNames), Some(name) as Option<string>))(
      _v as Extract<Stmt, { _tag: "SLet" }> & {
        value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
      },
    )
      ? (({ name, value: { params, body } }) =>
          (([, cbody, ,]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
            exprRefs$(ctx, cbody, _Set_fromArray([] as string[])))(collapseLambda(params, body)))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
      : _v._tag === "SLet"
        ? (({ value }) => exprRefs$(ctx, value, _Set_fromArray([] as string[])))(_v)
        : _v._tag === "SExpr"
          ? (({ value }) => exprRefs$(ctx, value, _Set_fromArray([] as string[])))(_v)
          : _v._tag === "SType"
            ? (({ ctors, exported }) =>
                someOf(
                  (c: Ctor) =>
                    length(c.fields) >= 2 && (exported || _Set_has(c.name, ctx.valueRefs)),
                  ctors,
                )
                  ? _Set_add("_curry", _Set_fromArray([] as string[]))
                  : _Set_fromArray([] as string[]))(_v)
            : _v._tag === "SExtern"
              ? (({ typeExpr }) =>
                  typeExprArity(typeExpr) >= 2
                    ? _Set_add("_curry", _Set_fromArray([] as string[]))
                    : _Set_fromArray([] as string[]))(_v)
              : _Set_fromArray([] as string[]))(s);
const collectRefsFrom$ = (ctx: GCtx, stmts: Stmt[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, stmts),
    () => acc,
    (s) => collectRefsFrom$(ctx, stmts, i + 1, _Set_union(acc, refsForStmt(ctx, s))),
  );
export const collectRefsFrom: _Curry<
  [ctx: GCtx, stmts: Stmt[], i: number, acc: Set<string>],
  Set<string>
> = _curry(4, collectRefsFrom$);
