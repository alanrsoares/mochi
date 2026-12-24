import type {
  Expr,
  Field,
  LamParam,
  LoopParam,
  MatchArm,
  PatField,
  Pattern,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";
import type { Subst } from "../wasm/mono";
import type { GlslClosure, GlslMember, GlslState, GlslValue } from "./glsl-state";

/**
 * A module of the graph. `tops` has the statement of each top-level name, `named` the
 * module of each imported name, `quals` the module of each `import * as`, and `types`
 * the type of each node.
 */
export type GlslModule = {
  path: string;
  gpu: boolean;
  tops: Map<string, Stmt>;
  named: Map<string, string>;
  quals: Map<string, string>;
  types: Map<string, Ty>;
};
/**
 * Where the walk is. `hint` is a name for the next local variable, and `loopVars` the
 * variables that a `recur` writes.
 */
export type GlslCtx = {
  mods: Map<string, GlslModule>;
  mod: GlslModule;
  env: Map<string, GlslValue>;
  tv: Map<number, Ty>;
  rv: Map<number, Row>;
  loopVars: string[];
  hint: string;
};
export type GlslSink = { to: Option<string>; leave: boolean };
export type GlslArg = { v: GlslValue; sp: SpanAt };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_drop,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_mapIndexed,
  _Array_range,
  _Array_some,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_values,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _Str_slice,
  _Str_split,
  _Str_toUpper,
  _curry,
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
  _push,
  _pushAll,
  _setAdd,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  max,
  mod,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { freeRefs, groupLambda, localGroup, paramBinds, patBinds } from "../ast/names";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan, patSpan, spanKey } from "../ast/spans";
import { children, unblocked } from "../ast/walk";
import { showType, takeArrows } from "../infer/types";
import * as Types from "../infer/types";
import { applyTy, matchTy } from "../wasm/mono";
import {
  allOf,
  callCode,
  choiceCode,
  fieldCode,
  fieldsCall,
  ifLines,
  isPath,
  numberCode,
  numberText,
  opCode,
  pathCode,
  reachOf,
  termCode,
  textOf,
} from "./glsl-code";
import { fieldName } from "./glsl-names";
import {
  addLine,
  cannotUse,
  closeBlock,
  GlslArray,
  GlslBad,
  GlslBuiltin,
  GlslCode,
  GlslFn,
  GlslRecord,
  glslType,
  indented,
  isStruct,
  newGlobal,
  newLocal,
  openBlock,
  structLabels,
} from "./glsl-state";
import * as Glsl from "./glsl-state";

const topCtx$ = (mods: Map<string, GlslModule>, mod: GlslModule, hint: string): GlslCtx => ({
  mods: mods,
  mod: mod,
  env: new Map<string, GlslValue>(),
  tv: new Map<number, Ty>(),
  rv: new Map<number, Row>(),
  loopVars: [] as string[],
  hint: hint,
});
/**
 * A place in no function of `mod`.
 */
export const topCtx: _Curry<
  [mods: Map<string, GlslModule>, mod: GlslModule, hint: string],
  GlslCtx
> = _curry(3, topCtx$);

const substOf: (cx: GlslCtx) => Subst = (cx: GlslCtx) => ({ tv: cx.tv, rv: cx.rv });
const typeAt = (cx: GlslCtx, sp: SpanAt): Ty => {
  const $match = _Map_get(spanKey(sp), cx.mod.types);
  switch ($match._tag) {
    case "Some": {
      const { value: t } = $match;
      return applyTy(substOf(cx), t);
    }
    case "None": {
      return Types.tVar(-1);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const bad = (
  what: string,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => ({
  v: GlslBad as GlslValue,
  st: cannotUse(what, cx.mod.path, sp, st),
});
const atRuntime: string = "a function that is known only when the program runs";
const asCode = (
  v: GlslValue,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = v;
  switch ($match._tag) {
    case "GlslFn": {
      return bad(atRuntime, cx, sp, st);
    }
    case "GlslBuiltin": {
      return bad(atRuntime, cx, sp, st);
    }
    case "GlslRecord": {
      return bad("a record of functions or of uniforms as a value", cx, sp, st);
    }
    case "GlslArray": {
      return bad("an array as a value: read one item with 'Array.get'", cx, sp, st);
    }
    default: {
      return { v: v, st: st };
    }
  }
};
const bind = (name: string, v: GlslValue, cx: GlslCtx): GlslCtx => ({
  ...cx,
  env: _Map_set(name, v, cx.env),
});
const bindBad = (names: string[], cx: GlslCtx): GlslCtx =>
  reduce(
    _curry(2, (acc: GlslCtx, name: string) => bind(name, GlslBad as GlslValue, acc)),
    cx,
    names,
  );
const closureOf = (
  name: string,
  params: LamParam[],
  body: Expr,
  span: SpanAt,
  group: GlslMember[],
  cx: GlslCtx,
): GlslValue =>
  ((_v) =>
    _v._tag === "ELambda" &&
    _v.params.length >= 1 &&
    (({ params: more, body: inner }) => !eq(params, [] as LamParam[]))(
      _v as Extract<Expr, { _tag: "ELambda" }>,
    )
      ? (({ params: more, body: inner }) =>
          closureOf(name, concat(params, more), inner, span, group, cx))(
          _v as Extract<Expr, { _tag: "ELambda" }>,
        )
      : GlslFn({
          path: cx.mod.path,
          name: name,
          params: params,
          body: body,
          span: span,
          env: cx.env,
          group: group,
          tv: cx.tv,
          rv: cx.rv,
        }))(unblocked(body));
const topValue = (
  name: string,
  mod: GlslModule,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } =>
  mod.gpu
    ? { v: GlslBuiltin(name, true), st: st }
    : ((_v) =>
        _v._tag === "Some" && _v.value._tag === "SLet"
          ? (({ value: { value } }) =>
              letValue(name, value, topCtx$(cx.mods, mod, name), cx, sp, st))(
              _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
              },
            )
          : _v._tag === "Some" && _v.value._tag === "SExtern"
            ? bad(`the extern '${name}'`, cx, sp, st)
            : bad(`'${name}'`, cx, sp, st))(_Map_get(name, mod.tops));
const letValue = (
  name: string,
  value: Expr,
  at: GlslCtx,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const key: string = `${at.mod.path}#${name}`;
  return ((_v) =>
    _v[0]._tag === "ELambda"
      ? (([{ params, body, span }]) => ({
          v: closureOf(name, params, body, span, [] as GlslMember[], at),
          st: st,
        }))(
          _v as [
            Extract<[Expr, Option<GlslValue>][0], { _tag: "ELambda" }>,
            [Expr, Option<GlslValue>][1],
          ],
        )
      : _v[1]._tag === "Some"
        ? (([, { value: v }]) => ({ v: v, st: st }))(
            _v as [
              [Expr, Option<GlslValue>][0],
              Extract<[Expr, Option<GlslValue>][1], { _tag: "Some" }>,
            ],
          )
        : _Array_contains(key, st.inWork)
          ? bad(recursion(name), cx, sp, st)
          : ((started: GlslState) =>
              ((r: { v: GlslValue; st: GlslState }) =>
                ((made: { v: GlslValue; st: GlslState }) => ({
                  v: made.v,
                  st: {
                    ...closeBlock(st, made.st),
                    own: st.own,
                    inWork: st.inWork,
                    made: _Map_set(key, made.v, made.st.made),
                  },
                }))(
                  ((_v) =>
                    _v._tag === "GlslCode"
                      ? eq(r.st.lines, [] as string[]) && reachOf(r.v) === 0
                        ? constValue(name, r.v, value, at, r.st)
                        : valueFunction(name, value, at, r.st)
                      : _v._tag === "GlslBad"
                        ? r
                        : eq(r.st.lines, [] as string[])
                          ? r
                          : bad(
                              "a function next to a value that needs statements: give the value its own name at the top level",
                              at,
                              exprSpan(value),
                              r.st,
                            ))(r.v),
                ))(evalExpr$(value, at, started)))({
              ...openBlock(st),
              own: _Set_fromArray([] as string[]),
              inWork: _Array_append(key, st.inWork),
            }))(_tuple(value, _Map_get(key, st.made)));
};
const valueFunction = (
  name: string,
  value: Expr,
  at: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const made: { name: string; st: GlslState } = makeFunction(
    name,
    [] as string[],
    value,
    typeAt(at, exprSpan(value)),
    at,
    { ...st, own: _Set_fromArray([] as string[]) },
  );
  return { v: callCode(made.name, [] as GlslValue[], 1), st: made.st };
};
const constValue = (
  name: string,
  v: GlslValue,
  value: Expr,
  at: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const sp: SpanAt = exprSpan(value);
  const type_: { name: string; zero: string; st: GlslState } = glslType(
    typeAt(at, sp),
    at.mod.path,
    sp,
    st,
  );
  const named: { name: string; st: GlslState } = newGlobal(name, type_.st);
  return {
    v: pathCode(named.name, 0),
    st: {
      ...named.st,
      consts: _Array_append(`const ${type_.name} ${named.name} = ${textOf(v)};`, named.st.consts),
    },
  };
};
const recursion: (name: string) => string = (name: string) => `recursion: '${name}' needs itself`;
const refValue = (
  name: string,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = _Map_get(name, cx.env);
  switch ($match._tag) {
    case "Some": {
      const { value: v } = $match;
      return { v: v, st: st };
    }
    case "None": {
      return _Map_has(name, cx.mod.tops)
        ? topValue(name, cx.mod, cx, sp, st)
        : _Option_match(
            _Map_get(name, cx.mod.named),
            () => builtin(name, cx, sp, st),
            (path) => fromModule(name, path, cx, sp, st),
          );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const builtin = (
  name: string,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = typeAt(cx, sp);
  switch ($match._tag) {
    case "TyCon": {
      return bad(`'${name}'`, cx, sp, st);
    }
    default: {
      return { v: GlslBuiltin(name, false), st: st };
    }
  }
};
const fromModule = (
  name: string,
  path: string,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = _Map_get(path, cx.mods);
  switch ($match._tag) {
    case "Some": {
      const { value: mod } = $match;
      return topValue(name, mod, cx, sp, st);
    }
    case "None": {
      return bad(`'${name}'`, cx, sp, st);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const isLocal = (name: string, cx: GlslCtx): boolean => _Map_has(name, cx.env);
const captures: (fn: GlslClosure) => string[] = (fn: GlslClosure) =>
  filter(
    (name: string) =>
      _Map_has(name, fn.env) ||
      (name !== fn.name && _Array_some((g: GlslMember) => g.name === name, fn.group)),
    map(
      ([name, ,]: [string, SpanAt]) => name,
      freeRefs(Ast.ELambda(fn.params, fn.body, fn.span), _Set_fromArray([] as string[])),
    ),
  );
const capturedIn: (v: GlslValue) => Option<string> = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslFn": {
      const { fn } = $match;
      return _Array_head(captures(fn));
    }
    case "GlslRecord": {
      const { fields } = $match;
      return _Array_head(
        _Array_flatMap((f: GlslValue) => {
          const $match$ = capturedIn(f);
          switch ($match$._tag) {
            case "Some": {
              const { value: name } = $match$;
              return [name];
            }
            case "None": {
              return [] as string[];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, _Map_values(fields)),
      );
    }
    default: {
      return None as Option<string>;
    }
  }
};
const staticKey: (v: GlslValue) => string = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslFn": {
      const { fn } = $match;
      return fnKey(fn);
    }
    case "GlslBuiltin": {
      const { name } = $match;
      return name;
    }
    case "GlslRecord": {
      const { fields } = $match;
      const parts: string[] = map(
        (k: string) => `${k}:${staticKey(_Map_getOr(GlslBad as GlslValue, k, fields))}`,
        _Map_keys(fields),
      );
      return `{${_Str_join(",", parts)}}`;
    }
    case "GlslArray": {
      const { name } = $match;
      return name;
    }
    case "GlslCode": {
      const { text } = $match;
      return text;
    }
    case "GlslBad": {
      return "?";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const fnKey: (fn: GlslClosure) => string = (fn: GlslClosure) => {
  const types: string[] = map(showType, _Map_values(fn.tv));
  const rows: string[] = map((row: Row) => showType(Types.TyRecord(row)), _Map_values(fn.rv));
  return `${fn.path}:${spanKey(fn.span)}<${_Str_join(",", concat(types, rows))}>`;
};
const callKey = (fn: GlslClosure, args: GlslArg[], inner: GlslCtx): string => {
  const statics: string[] = map((a: GlslArg) => (isStatic(a.v) ? staticKey(a.v) : "_"), args);
  return `${fnKey({ ...fn, tv: inner.tv, rv: inner.rv })}(${_Str_join(",", statics)})`;
};
const staticError: (v: GlslValue) => Option<string> = (v: GlslValue) =>
  ((_v) =>
    _v[0]._tag === "Some"
      ? (([{ value: name }]) =>
          Some(`a function argument that uses the local name '${name}'`) as Option<string>)(
          _v as [
            Extract<[Option<string>, GlslValue][0], { _tag: "Some" }>,
            [Option<string>, GlslValue][1],
          ],
        )
      : _v[0]._tag === "None" && _v[1]._tag === "GlslRecord" && readsLocal(v)
        ? (Some(
            "a record of functions or of uniforms that also has a local value",
          ) as Option<string>)
        : (None as Option<string>))(_tuple(capturedIn(v), v));
const readsLocal: (v: GlslValue) => boolean = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslRecord": {
      const { fields } = $match;
      return _Array_some(readsLocal, _Map_values(fields));
    }
    default: {
      return reachOf(v) === 2;
    }
  }
};
const isStatic: (v: GlslValue) => boolean = (v: GlslValue) => {
  const $match = v;
  switch ($match._tag) {
    case "GlslCode": {
      return false;
    }
    case "GlslBad": {
      return false;
    }
    default: {
      return true;
    }
  }
};

const evalArgs = (args: Expr[], cx: GlslCtx, st: GlslState): { st: GlslState; args: GlslArg[] } =>
  args.reduce(
    (acc: { st: GlslState; args: GlslArg[] }, a: Expr) => {
      const r: { v: GlslValue; st: GlslState } = evalExpr$(a, cx, acc.st);
      return { args: _push(acc.args, { v: r.v, sp: exprSpan(a) }), st: r.st };
    },
    { args: [] as GlslArg[], st: st },
  );
const evalCodes = (es: Expr[], cx: GlslCtx, st: GlslState): { st: GlslState; vs: GlslValue[] } =>
  es.reduce(
    (acc: { st: GlslState; vs: GlslValue[] }, e: Expr) => {
      const r: { st: GlslState; v: GlslValue } = evalCode(e, cx, acc.st);
      return { vs: _push(acc.vs, r.v), st: r.st };
    },
    { vs: [] as GlslValue[], st: st },
  );
const evalCode = (e: Expr, cx: GlslCtx, st: GlslState): { v: GlslValue; st: GlslState } => {
  const r: { v: GlslValue; st: GlslState } = evalExpr$(e, cx, st);
  return asCode(r.v, cx, exprSpan(e), r.st);
};
const callFn$ = (
  fn: GlslClosure,
  args: GlslArg[],
  fnTy: Ty,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const count: number = length(fn.params);
  return length(args) < count
    ? bad("a function that gets only a part of its arguments", cx, sp, st)
    : length(args) > count
      ? bad("a function as the result of a function", cx, sp, st)
      : ((at: GlslCtx) =>
          ((own: Ty) =>
            ((subst: Subst) =>
              ((inner: GlslCtx) =>
                (([types, result]: [Ty[], Ty]) =>
                  eq(captures(fn), [] as string[])
                    ? callCopy(fn, args, types, result, inner, cx, sp, st)
                    : callInPlace(fn, args, types, inner, cx, sp, st))(
                  takeArrows(typeAt(inner, fn.span), max(count, 1)),
                ))({ ...at, tv: subst.tv, rv: subst.rv }))(
              _Option_unwrapOr(substOf(at), matchTy(own, fnTy, substOf(at))),
            ))(typeAt(at, fn.span)))({ ...ctxOf(fn, cx), hint: cx.hint });
};
/**
 * A call of `fn`, which has the type `fnTy` at this place.
 */
export const callFn: _Curry<
  [fn: GlslClosure, args: GlslArg[], fnTy: Ty, cx: GlslCtx, sp: SpanAt, st: GlslState],
  { v: GlslValue; st: GlslState }
> = _curry(6, callFn$);
const ctxOf = (fn: GlslClosure, cx: GlslCtx): GlslCtx =>
  bindGroup(fn.group, {
    ...cx,
    mod: _Map_getOr(cx.mod, fn.path, cx.mods),
    env: fn.env,
    tv: fn.tv,
    rv: fn.rv,
    loopVars: [] as string[],
  });
const bindGroup = (group: GlslMember[], cx: GlslCtx): GlslCtx =>
  reduce(
    _curry(2, (acc: GlslCtx, g: GlslMember) => {
      const $match = g.lambda;
      switch ($match._tag) {
        case "ELambda": {
          const { params, body, span } = $match;
          return bind(g.name, closureOf(g.name, params, body, span, group, cx), acc);
        }
        default: {
          return acc;
        }
      }
    }),
    cx,
    group,
  );
const callInPlace = (
  fn: GlslClosure,
  args: GlslArg[],
  types: Ty[],
  inner: GlslCtx,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const key: string = callKey(fn, args, inner);
  return _Array_contains(key, st.inWork)
    ? bad(recursion(fn.name), cx, sp, st)
    : ((bound: { st: GlslState; cx: GlslCtx }) =>
        ((r: { v: GlslValue; st: GlslState }) => ({ v: r.v, st: { ...r.st, inWork: st.inWork } }))(
          evalExpr$(fn.body, bound.cx, bound.st),
        ))(
        reduce(
          _curry(2, (acc: { st: GlslState; cx: GlslCtx }, i: number) =>
            ((_v) =>
              _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
                ? (([{ value: param }, { value: arg }, { value: t }]) =>
                    ((kept: { v: GlslValue; st: GlslState }) =>
                      bindParam(param, kept.v, arg.sp, acc.cx, kept.st))(
                      keep(arg.v, paramHint(param), t, arg.sp, cx, acc.st),
                    ))(
                    _v as [
                      Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][0], { _tag: "Some" }>,
                      Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][1], { _tag: "Some" }>,
                      Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][2], { _tag: "Some" }>,
                    ],
                  )
                : acc)(_tuple(_Array_get(i, fn.params), _Array_get(i, args), _Array_get(i, types))),
          ),
          { cx: inner, st: { ...st, inWork: _Array_append(key, st.inWork) } },
          _Array_range(0, length(fn.params)),
        ),
      );
};
const callCopy = (
  fn: GlslClosure,
  args: GlslArg[],
  types: Ty[],
  result: Ty,
  inner: GlslCtx,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const key: string = callKey(fn, args, inner);
  const running: GlslValue[] = map(
    (a: GlslArg) => a.v,
    filter((a: GlslArg) => !isStatic(a.v), args),
  );
  const $match = _Array_find((a: GlslArg) => _Option_isSome(staticError(a.v)), args);
  switch ($match._tag) {
    case "Some": {
      const { value: arg } = $match;
      return bad(_Option_unwrapOr("", staticError(arg.v)), cx, arg.sp, st);
    }
    case "None": {
      return _Array_contains(key, st.inWork)
        ? bad(recursion(fn.name), cx, sp, st)
        : ((made: { v: GlslValue; st: GlslState }) => ({
            v: callCode(textOf(made.v), running, 1),
            st: made.st,
          }))(
            _Option_match(
              _Map_get(key, st.made),
              () => makeCopy(key, fn, args, types, result, inner, st),
              (v) => ({ v: v, st: st }),
            ),
          );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const makeCopy = (
  key: string,
  fn: GlslClosure,
  args: GlslArg[],
  types: Ty[],
  result: Ty,
  inner: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const start: GlslState = {
    ...openBlock(st),
    own: _Set_fromArray([] as string[]),
    inWork: _Array_append(key, st.inWork),
  };
  return ((bound: { cx: GlslCtx; st: GlslState; params: string[] }) =>
    ((made: { name: string; st: GlslState }) =>
      ((name: GlslValue) => ({
        v: name,
        st: {
          ...closeBlock(st, made.st),
          own: st.own,
          inWork: st.inWork,
          made: _Map_set(key, name, made.st.made),
        },
      }))(pathCode(made.name, 1)))(
      makeFunction(fn.name, bound.params, fn.body, result, bound.cx, bound.st),
    ))(
    _Array_range(0, length(fn.params)).reduce(
      (acc: { cx: GlslCtx; st: GlslState; params: string[] }, i: number) =>
        ((_v) =>
          _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
            ? (([{ value: param }, { value: arg }, { value: t }]) =>
                isStatic(arg.v)
                  ? ((bound: { cx: GlslCtx; st: GlslState }) => ({
                      cx: bound.cx,
                      st: bound.st,
                      params: acc.params,
                    }))(bindParam(param, arg.v, fn.span, acc.cx, acc.st))
                  : ((type_: { name: string; zero: string; st: GlslState }) =>
                      ((local: { name: string; st: GlslState }) =>
                        ((bound: { cx: GlslCtx; st: GlslState }) => ({
                          cx: bound.cx,
                          st: bound.st,
                          params: _push(acc.params, `${type_.name} ${local.name}`),
                        }))(bindParam(param, pathCode(local.name, 2), fn.span, acc.cx, local.st)))(
                        newLocal(paramHint(param), type_.st),
                      ))(glslType(t, fn.path, paramSpan(param, fn.span), acc.st)))(
                _v as [
                  Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][0], { _tag: "Some" }>,
                  Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][1], { _tag: "Some" }>,
                  Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][2], { _tag: "Some" }>,
                ],
              )
            : acc)(_tuple(_Array_get(i, fn.params), _Array_get(i, args), _Array_get(i, types))),
      { cx: inner, st: start, params: [] as string[] },
    ),
  );
};
const makeFunction = (
  hint: string,
  params: string[],
  body: Expr,
  result: Ty,
  cx: GlslCtx,
  st: GlslState,
): { name: string; st: GlslState } => {
  const type_: { name: string; zero: string; st: GlslState } = glslType(
    result,
    cx.mod.path,
    exprSpan(body),
    st,
  );
  const named: { name: string; st: GlslState } = newGlobal(hint, type_.st);
  const end_: GlslState = evalInto(
    body,
    { to: None as Option<string>, leave: false },
    { ...cx, hint: "result" },
    openBlock(named.st),
  );
  return {
    name: named.name,
    st: {
      ...end_,
      functions: _Array_append(
        _Str_join("\n", [
          `${type_.name} ${named.name}(${_Str_join(", ", params)}) {`,
          ...indented(end_.lines),
          "}",
        ]),
        end_.functions,
      ),
    },
  };
};
const paramHint: (p: LamParam) => string = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return name;
      }
      return "v";
    }
  }
};
const paramSpan = (p: LamParam, whole: SpanAt): SpanAt =>
  ((_v) =>
    _v._tag === "LPSpanned" && _v.nameSpans.length >= 1
      ? (({ nameSpans: [sp] }) => sp)(_v as Extract<LamParam, { _tag: "LPSpanned" }>)
      : whole)(p);
const bindParam = (
  p: LamParam,
  v: GlslValue,
  sp: SpanAt,
  cx: GlslCtx,
  st: GlslState,
): { cx: GlslCtx; st: GlslState } => {
  let $p = p;
  let $v = v;
  let $sp = sp;
  let $cx = cx;
  let $st = st;
  while (true) {
    const p = $p,
      v = $v,
      sp = $sp,
      cx = $cx,
      st = $st;
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner, nameSpans: spans } = $loopMatch;
        const $recur0 = inner;
        const $recur1 = v;
        const $recur2 = _Option_unwrapOr(sp, _Array_head(spans));
        const $recur3 = cx;
        const $recur4 = st;
        $p = $recur0;
        $v = $recur1;
        $sp = $recur2;
        $cx = $recur3;
        $st = $recur4;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return { cx: bind(name, v, cx), st: st };
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields: names } = $loopMatch;
        return reduce(
          _curry(2, (acc: { st: GlslState; cx: GlslCtx }, name: string) => {
            const field: { v: GlslValue; st: GlslState } = readField(v, name, cx, sp, acc.st);
            return { cx: bind(name, field.v, acc.cx), st: field.st };
          }),
          { cx: cx, st: st },
          names,
        );
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return { cx: bindBad(names, cx), st: cannotUse("a tuple", cx.mod.path, sp, st) };
      }
      if ($loopMatch._tag === "LPLabeled") {
        return {
          cx: bindBad(paramBinds(p), cx),
          st: cannotUse("a labeled parameter", cx.mod.path, sp, st),
        };
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const keep = (
  v: GlslValue,
  hint: string,
  t: Ty,
  sp: SpanAt,
  cx: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = v;
  switch ($match._tag) {
    case "GlslCode": {
      return isPath(v) ? { v: v, st: st } : declare(v, hint, t, sp, cx, st);
    }
    default: {
      return { v: v, st: st };
    }
  }
};
const declare = (
  v: GlslValue,
  hint: string,
  t: Ty,
  sp: SpanAt,
  cx: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const type_: { name: string; zero: string; st: GlslState } = glslType(t, cx.mod.path, sp, st);
  const local: { name: string; st: GlslState } = newLocal(hint, type_.st);
  return {
    v: pathCode(local.name, 2),
    st: addLine(`${type_.name} ${local.name} = ${textOf(v)};`, local.st),
  };
};
const evalKept = (
  e: Expr,
  hint: string,
  cx: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const r: { v: GlslValue; st: GlslState } = evalExpr$(e, { ...cx, hint: hint }, st);
  return keep(r.v, hint, typeAt(cx, exprSpan(e)), exprSpan(e), cx, r.st);
};
const evalByLines = (e: Expr, cx: GlslCtx, st: GlslState): { v: GlslValue; st: GlslState } => {
  const sp: SpanAt = exprSpan(e);
  const type_: { name: string; zero: string; st: GlslState } = glslType(
    typeAt(cx, sp),
    cx.mod.path,
    sp,
    st,
  );
  const local: { name: string; st: GlslState } = newLocal(cx.hint, type_.st);
  return {
    v: pathCode(local.name, 2),
    st: evalInto(
      e,
      { to: Some(local.name) as Option<string>, leave: false },
      cx,
      addLine(`${type_.name} ${local.name};`, local.st),
    ),
  };
};
const isPlain = (e: Expr, cx: GlslCtx): boolean =>
  ((_v) =>
    _v._tag === "ELambda"
      ? true
      : _v._tag === "ELetIn"
        ? false
        : _v._tag === "ELetBind"
          ? false
          : _v._tag === "EMatch"
            ? false
            : _v._tag === "ELoop"
              ? false
              : _v._tag === "ERecur"
                ? false
                : _v._tag === "ERecord" && _v.spread._tag === "Some"
                  ? false
                  : _v._tag === "ETernary" && (({ span: sp }) => isStruct(typeAt(cx, sp)))(_v)
                    ? (({ span: sp }) => false)(_v)
                    : _v._tag === "EField" &&
                        _v.target._tag === "ERef" &&
                        _v.target.name === "Array"
                      ? isLocal("Array", cx)
                      : _v._tag === "EPipe"
                        ? (({ left, right, fast, span: sp }) =>
                            isPlain(pipeAsCall(left, right, fast, sp), cx))(_v)
                        : _v._tag === "ECall"
                          ? (({ fn, args }) =>
                              isPlainCallee(fn, cx) &&
                              _Array_every((a: Expr) => isPlain(a, cx), args))(_v)
                          : _Array_every((c: Expr) => isPlain(c, cx), children(e)))(e);
const isPlainCallee = (fn: Expr, cx: GlslCtx): boolean =>
  ((_v) =>
    _v._tag === "ELambda"
      ? false
      : _v._tag === "ERef"
        ? (({ name }) =>
            isLocal(name, cx)
              ? _Option_isNone(capturedIn(_Map_getOr(GlslBad as GlslValue, name, cx.env)))
              : true)(_v)
        : _v._tag === "EField" &&
            _v.target._tag === "ERef" &&
            (({ target: { name } }) => isLocal(name, cx))(
              _v as Extract<Expr, { _tag: "EField" }> & {
                target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
              },
            )
          ? (({ target: { name } }) =>
              _Option_isNone(capturedIn(_Map_getOr(GlslBad as GlslValue, name, cx.env))))(
              _v as Extract<Expr, { _tag: "EField" }> & {
                target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
              },
            )
          : isPlain(fn, cx))(fn);
const evalExpr$ = (e: Expr, cx: GlslCtx, st: GlslState): { v: GlslValue; st: GlslState } =>
  ((_v) =>
    _v._tag === "ENum"
      ? (({ value: n }) => ({ v: numberCode(n), st: st }))(_v)
      : _v._tag === "EBool"
        ? (({ value: b }) => ({ v: termCode(b ? "true" : "false", 0), st: st }))(_v)
        : _v._tag === "ERef" &&
            _v.name === "None" &&
            (({ span: sp }) => !isRedeclared("None", cx))(_v)
          ? (({ span: sp }) =>
              ((type_: { name: string; zero: string; st: GlslState }) => ({
                v: termCode(type_.zero, 0),
                st: type_.st,
              }))(glslType(typeAt(cx, sp), cx.mod.path, sp, st)))(_v)
          : _v._tag === "ERef"
            ? (({ name, span: sp }) => refValue(name, cx, sp, st))(_v)
            : _v._tag === "ELambda"
              ? (({ params, body, span: sp }) => ({
                  v: closureOf("lambda", params, body, sp, [] as GlslMember[], cx),
                  st: st,
                }))(_v)
              : _v._tag === "ECall"
                ? (({ fn, args, origin, span: sp }) => evalCall(fn, args, origin, cx, sp, st))(_v)
                : _v._tag === "EPipe"
                  ? (({ left, right, fast, span: sp }) =>
                      evalExpr$(pipeAsCall(left, right, fast, sp), cx, st))(_v)
                  : _v._tag === "EField"
                    ? (({ target, name, optional, span: sp }) =>
                        evalField(target, name, optional, cx, sp, st))(_v)
                    : _v._tag === "ERecord" && _v.spread._tag === "None"
                      ? (({ fields, span: sp }) => evalRecord(fields, cx, sp, st))(
                          _v as Extract<Expr, { _tag: "ERecord" }> & {
                            spread: Extract<
                              Extract<Expr, { _tag: "ERecord" }>["spread"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      : _v._tag === "ERecord" && _v.spread._tag === "Some"
                        ? (({ fields, spread: { value: base }, span: sp }) =>
                            evalUpdate(fields, base, cx, sp, st))(
                            _v as Extract<Expr, { _tag: "ERecord" }> & {
                              spread: Extract<
                                Extract<Expr, { _tag: "ERecord" }>["spread"],
                                { _tag: "Some" }
                              >;
                            },
                          )
                        : _v._tag === "ELetIn"
                          ? ((bound: { body: Expr; cx: GlslCtx; st: GlslState }) =>
                              evalExpr$(bound.body, { ...bound.cx, hint: cx.hint }, bound.st))(
                              bindLet(e, cx, st),
                            )
                          : _v._tag === "ETernary"
                            ? (({ cond, thenE: yes, elseE: no }) =>
                                isPlain(e, cx)
                                  ? ((c: { st: GlslState; v: GlslValue }) =>
                                      ((y: { st: GlslState; v: GlslValue }) =>
                                        ((n: { st: GlslState; v: GlslValue }) => ({
                                          v: choiceCode(c.v, y.v, n.v),
                                          st: n.st,
                                        }))(evalCode(no, cx, y.st)))(evalCode(yes, cx, c.st)))(
                                      evalCode(cond, cx, st),
                                    )
                                  : evalByLines(e, cx, st))(_v)
                            : _v._tag === "EMatch"
                              ? evalByLines(e, cx, st)
                              : _v._tag === "ELoop"
                                ? evalByLines(e, cx, st)
                                : _v._tag === "ELetBind" && _v.monad === "Option"
                                  ? evalByLines(e, cx, st)
                                  : _v._tag === "ELetBind"
                                    ? (({ monad, span: sp }) =>
                                        bad(`a 'let' on a ${monad}`, cx, sp, st))(_v)
                                    : _v._tag === "EDo" && _v.exprs.length === 1
                                      ? (({ exprs: [only] }) => evalExpr$(only, cx, st))(
                                          _v as Extract<Expr, { _tag: "EDo" }>,
                                        )
                                      : _v._tag === "EDo"
                                        ? (({ span: sp }) =>
                                            bad("a block of more than one expression", cx, sp, st))(
                                            _v,
                                          )
                                        : _v._tag === "ERecur"
                                          ? (({ span: sp }) => bad("this 'recur'", cx, sp, st))(_v)
                                          : _v._tag === "EUnit"
                                            ? (({ span: sp }) => bad("the value ()", cx, sp, st))(
                                                _v,
                                              )
                                            : _v._tag === "EStr"
                                              ? (({ span: sp }) => bad("a string", cx, sp, st))(_v)
                                              : _v._tag === "EInterp"
                                                ? (({ span: sp }) => bad("a string", cx, sp, st))(
                                                    _v,
                                                  )
                                                : _v._tag === "ETuple"
                                                  ? (({ span: sp }) => bad("a tuple", cx, sp, st))(
                                                      _v,
                                                    )
                                                  : _v._tag === "EArr"
                                                    ? (({ span: sp }) =>
                                                        bad(
                                                          "an array that is not a uniform",
                                                          cx,
                                                          sp,
                                                          st,
                                                        ))(_v)
                                                    : _v._tag === "EList"
                                                      ? (({ span: sp }) =>
                                                          bad("a List", cx, sp, st))(_v)
                                                      : _v._tag === "ESet"
                                                        ? (({ span: sp }) =>
                                                            bad("a Set", cx, sp, st))(_v)
                                                        : _v._tag === "EMap"
                                                          ? (({ span: sp }) =>
                                                              bad("a Map", cx, sp, st))(_v)
                                                          : (() => {
                                                              throw new Error(
                                                                "non-exhaustive match",
                                                              );
                                                            })())(e);
/**
 * The value of `e`. The statements that it needs go into the lines of the state.
 */
export const evalExpr: _Curry<
  [e: Expr, cx: GlslCtx, st: GlslState],
  { v: GlslValue; st: GlslState }
> = _curry(3, evalExpr$);
const isRedeclared = (name: string, cx: GlslCtx): boolean =>
  isLocal(name, cx) || _Map_has(name, cx.mod.tops) || _Map_has(name, cx.mod.named);
const bindLet = (e: Expr, cx: GlslCtx, st: GlslState): { body: Expr; cx: GlslCtx; st: GlslState } =>
  ((_v) =>
    _v[0][0].length >= 1
      ? (([{ 0: group, 1: rest }]) =>
          ((members: GlslMember[]) => ({ body: rest, cx: bindGroup(members, cx), st: st }))(
            map(
              (g: {
                fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                name: string;
                ns: SpanAt;
                annot: Option<TypeExpr>;
                sp: SpanAt;
              }) => ({ name: g.name, lambda: groupLambda(g) }),
              group,
            ),
          ))(_v)
      : _v[1]._tag === "ELetIn"
        ? (([, { name, value, body }]) =>
            ((r: { v: GlslValue; st: GlslState }) => ({
              body: body,
              cx: bind(name, r.v, cx),
              st: r.st,
            }))(evalKept(value, name, cx, st)))(
            _v as [
              [
                [
                  {
                    name: string;
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                    sp: SpanAt;
                  }[],
                  Expr,
                ],
                Expr,
              ][0],
              Extract<
                [
                  [
                    {
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      sp: SpanAt;
                    }[],
                    Expr,
                  ],
                  Expr,
                ][1],
                { _tag: "ELetIn" }
              >,
            ],
          )
        : { body: e, cx: cx, st: st })(_tuple(localGroup(e), e));
const evalField = (
  target: Expr,
  name: string,
  optional: boolean,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } =>
  ((_v) =>
    _v._tag === "ERef" &&
    (({ name: alias }) => !isLocal(alias, cx) && _Map_has(alias, cx.mod.quals))(_v)
      ? (({ name: alias }) => fromModule(name, _Map_getOr("", alias, cx.mod.quals), cx, sp, st))(_v)
      : _v._tag === "ERef" && (({ name: ns }) => isNamespace(ns, cx))(_v)
        ? (({ name: ns }) => builtin(`${ns}.${name}`, cx, sp, st))(_v)
        : ((r: { v: GlslValue; st: GlslState }) =>
            optional ? bad("an optional field", cx, sp, r.st) : readField(r.v, name, cx, sp, r.st))(
            evalExpr$(target, cx, st),
          ))(target);
const isNamespace = (name: string, cx: GlslCtx): boolean =>
  !isRedeclared(name, cx) &&
  _Str_toUpper(_Str_slice(0, 1, name)) === _Str_slice(0, 1, name) &&
  name !== "_";
const readField = (
  target: GlslValue,
  name: string,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = target;
  switch ($match._tag) {
    case "GlslCode": {
      return { v: fieldCode(target, fieldName(name)), st: st };
    }
    case "GlslRecord": {
      const { fields } = $match;
      const $match$ = _Map_get(name, fields);
      switch ($match$._tag) {
        case "Some": {
          const { value: v } = $match$;
          return { v: v, st: st };
        }
        case "None": {
          return bad(`the field '${name}'`, cx, sp, st);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "GlslBad": {
      return { v: GlslBad as GlslValue, st: st };
    }
    default: {
      return asCode(target, cx, sp, st);
    }
  }
};
const evalRecord = (
  fields: Field[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const r: { args: GlslArg[]; st: GlslState } = evalArgs(
    map((f: Field) => f.value, fields),
    cx,
    st,
  );
  const named: [string, GlslValue][] = _Array_mapIndexed(
    _curry(2, (f: Field, i: number) => _tuple(f.name, argAt(i, r.args))),
    fields,
  );
  return _Array_some((a: GlslArg) => isStatic(a.v), r.args)
    ? { v: GlslRecord(_Map_fromEntries(named)), st: r.st }
    : makeRecord(_Map_fromEntries(named), cx, sp, r.st);
};
const makeRecord = (
  fields: Map<string, GlslValue>,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const t: Ty = typeAt(cx, sp);
  const type_: { name: string; zero: string; st: GlslState } = glslType(t, cx.mod.path, sp, st);
  const labels: string[] = ((_v) =>
    _v.length === 0
      ? filter((label: string) => _Map_has(label, fields), _Str_split("", "xyzw"))
      : ((known) => known)(_v))(structLabels(t, type_.st));
  return {
    v: callCode(
      type_.name,
      map((label: string) => _Map_getOr(GlslBad as GlslValue, label, fields), labels),
      0,
    ),
    st: type_.st,
  };
};
const evalUpdate = (
  fields: Field[],
  base: Expr,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const old: { v: GlslValue; st: GlslState } = evalExpr$(base, cx, st);
  const $match = old.v;
  switch ($match._tag) {
    case "GlslRecord": {
      const { fields: known } = $match;
      const values: { args: GlslArg[]; st: GlslState } = evalArgs(
        map((f: Field) => f.value, fields),
        cx,
        old.st,
      );
      return {
        v: GlslRecord(
          reduce(
            _curry(2, (acc: Map<string, GlslValue>, [name, v]: [string, GlslValue]) =>
              _Map_set(name, v, acc),
            ),
            known,
            _Array_mapIndexed(
              _curry(2, (f: Field, i: number) => _tuple(f.name, argAt(i, values.args))),
              fields,
            ),
          ),
        ),
        st: values.st,
      };
    }
    case "GlslCode": {
      const values: { st: GlslState; vs: GlslValue[] } = evalCodes(
        map((f: Field) => f.value, fields),
        cx,
        old.st,
      );
      const copy: { v: GlslValue; st: GlslState } = declare(
        old.v,
        cx.hint,
        typeAt(cx, sp),
        sp,
        cx,
        values.st,
      );
      const writes: string[] = _Array_mapIndexed(
        _curry(2, (f: Field, i: number) => {
          const v: GlslValue = _Option_unwrapOr(GlslBad as GlslValue, _Array_get(i, values.vs));
          return `${textOf(copy.v)}.${fieldName(f.name)} = ${textOf(v)};`;
        }),
        fields,
      );
      return { v: copy.v, st: addLines(writes, copy.st) };
    }
    default: {
      return asCode(old.v, cx, sp, old.st);
    }
  }
};
const argAt = (i: number, args: GlslArg[]): GlslValue =>
  _Option_mapOr(GlslBad as GlslValue, (a: GlslArg) => a.v, _Array_get(i, args));
const evalCall = (
  fn: Expr,
  args: Expr[],
  origin: Option<string>,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } =>
  ((_v) =>
    _v[0]._tag === "ERef" && _v[1].length === 1 && _v[1][0] === "swizzle"
      ? (([{ name }]) =>
          ((r: { st: GlslState; vs: GlslValue[] }) => ({
            v: fieldCode(_Option_unwrapOr(GlslBad as GlslValue, _Array_head(r.vs)), name),
            st: r.st,
          }))(evalCodes(args, cx, st)))(
          _v as [Extract<[Expr, string[]][0], { _tag: "ERef" }>, [Expr, string[]][1]],
        )
      : _v[1].length === 1 && _v[1][0] === "update"
        ? ((_v) =>
            _v.length >= 1
              ? (([record]) => evalExpr$(record, cx, st))(_v)
              : _v.length === 0
                ? { v: GlslBad as GlslValue, st: st }
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(args)
        : _v[0]._tag === "ERef" && _v[1].length >= 1 && _v[1][0] === "op"
          ? (([{ name: op }]) => evalOp(op, args, cx, sp, st))(
              _v as [Extract<[Expr, string[]][0], { _tag: "ERef" }>, [Expr, string[]][1]],
            )
          : _v[1].length === 1 && _v[1][0] === "shader"
            ? bad("another shader", cx, sp, st)
            : _v[0]._tag === "ECall" && _v[0].origin._tag === "None" && _v[1].length === 0
              ? (([{ fn: inner, args: first }]) =>
                  evalCall(inner, concat(first, args), None as Option<string>, cx, sp, st))(
                  _v as [
                    Extract<[Expr, string[]][0], { _tag: "ECall" }> & {
                      origin: Extract<
                        Extract<[Expr, string[]][0], { _tag: "ECall" }>["origin"],
                        { _tag: "None" }
                      >;
                    },
                    [Expr, string[]][1],
                  ],
                )
              : (([, mark]) =>
                  ((callee: { v: GlslValue; st: GlslState }) => {
                    const $match = callee.v;
                    switch ($match._tag) {
                      case "GlslFn": {
                        const { fn: known } = $match;
                        const r: { args: GlslArg[]; st: GlslState } = evalArgs(args, cx, callee.st);
                        return callFn$(known, r.args, typeAt(cx, exprSpan(fn)), cx, sp, r.st);
                      }
                      case "GlslBuiltin": {
                        const { name, gpu } = $match;
                        return (([types, ,]: [Ty[], Ty]) =>
                          length(args) < length(types)
                            ? bad(
                                "a function that gets only a part of its arguments",
                                cx,
                                sp,
                                callee.st,
                              )
                            : gpu
                              ? callGpu(name, args, mark, cx, callee.st)
                              : callPrelude(name, args, cx, sp, callee.st))(
                          takeArrows(typeAt(cx, exprSpan(fn)), 9),
                        );
                      }
                      case "GlslBad": {
                        return callee;
                      }
                      default: {
                        return bad(atRuntime, cx, exprSpan(fn), callee.st);
                      }
                    }
                  })(evalExpr$(fn, cx, st)))(_v))(
    _tuple(fn, _Option_mapOr([] as string[], _Str_split(" "), origin)),
  );
const callGpu = (
  name: string,
  args: Expr[],
  mark: string[],
  cx: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
  return {
    v: ((_v) =>
      _v[1].length === 3 && _v[1][0] === "fn"
        ? (([, [, fields, operands]]) => fieldsCall(name, fields, operands, r.vs))(_v)
        : _v[0] === "v2"
          ? callCode("vec2", r.vs, 0)
          : _v[0] === "v3"
            ? callCode("vec3", r.vs, 0)
            : _v[0] === "v4"
              ? callCode("vec4", r.vs, 0)
              : callCode(name, r.vs, 0))(_tuple(name, mark)),
    st: r.st,
  };
};
const sameInGlsl: Set<string> = _Set_fromArray([
  "abs",
  "floor",
  "ceil",
  "sqrt",
  "pow",
  "min",
  "max",
  "sign",
  "mod",
]);
const operators: Set<string> = _Set_fromArray([
  "add",
  "sub",
  "mul",
  "div",
  "negate",
  "lt",
  "lte",
  "gt",
  "gte",
  "eq",
  "and",
  "or",
  "not",
]);
const callPrelude = (
  name: string,
  args: Expr[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } =>
  name === "Some"
    ? ((r: { st: GlslState; vs: GlslValue[] }) =>
        ((type_: { name: string; zero: string; st: GlslState }) => ({
          v: callCode(type_.name, [termCode("true", 0), ...r.vs], 0),
          st: type_.st,
        }))(glslType(typeAt(cx, sp), cx.mod.path, sp, r.st)))(evalCodes(args, cx, st))
    : name === "Array.get"
      ? evalItem(args, cx, sp, st)
      : _Set_has(name, sameInGlsl)
        ? ((r: { st: GlslState; vs: GlslValue[] }) => ({ v: callCode(name, r.vs, 0), st: r.st }))(
            evalCodes(args, cx, st),
          )
        : _Set_has(name, operators)
          ? evalOp(name, args, cx, sp, st)
          : bad(`'${name}'`, cx, sp, st);
const evalOp = (
  op: string,
  args: Expr[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } =>
  ((_v) =>
    _v[0] === "not" &&
    _v[1].length === 1 &&
    _v[1][0]._tag === "ECall" &&
    _v[1][0].fn._tag === "ERef" &&
    _v[1][0].fn.name === "eq" &&
    _v[1][0].origin._tag === "Some" &&
    _v[1][0].origin.value === "op"
      ? (([, [{ args: both }]]) =>
          ((r: { st: GlslState; vs: GlslValue[] }) => ({ v: opCode("neq", r.vs), st: r.st }))(
            evalCodes(both, cx, st),
          ))(
          _v as [
            [string, Expr[]][0],
            [
              Extract<[string, Expr[]][1][number], { _tag: "ECall" }> & {
                fn: Extract<
                  Extract<[string, Expr[]][1][number], { _tag: "ECall" }>["fn"],
                  { _tag: "ERef" }
                >;
                origin: Extract<
                  Extract<[string, Expr[]][1][number], { _tag: "ECall" }>["origin"],
                  { _tag: "Some" }
                >;
              },
            ],
          ],
        )
      : _v[0] === "and" && _v[1].length === 2 && (([, [a, b]]) => !isPlain(b, cx))(_v)
        ? (([, [a, b]]) => evalByLines(Ast.ETernary(a, b, Ast.EBool(false, sp), sp), cx, st))(_v)
        : _v[0] === "or" && _v[1].length === 2 && (([, [a, b]]) => !isPlain(b, cx))(_v)
          ? (([, [a, b]]) => evalByLines(Ast.ETernary(a, Ast.EBool(true, sp), b, sp), cx, st))(_v)
          : _v[0] === "mod"
            ? ((r: { st: GlslState; vs: GlslValue[] }) => ({
                v: callCode("mod", r.vs, 0),
                st: r.st,
              }))(evalCodes(args, cx, st))
            : _v[0] === "concat"
              ? bad("'++'", cx, sp, st)
              : ((r: { st: GlslState; vs: GlslValue[] }) => ({ v: opCode(op, r.vs), st: r.st }))(
                  evalCodes(args, cx, st),
                ))(_tuple(op, args));
const evalItem = (
  args: Expr[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } =>
  ((_v) =>
    _v.length === 2
      ? (([index, items]) =>
          ((found: { v: GlslValue; st: GlslState }) => {
            const $match = found.v;
            switch ($match._tag) {
              case "GlslArray": {
                const { name, size } = $match;
                const i: { v: GlslValue; st: GlslState } = evalKept(index, "i", cx, found.st);
                const at: string = textOf(i.v);
                const type_: { name: string; zero: string; st: GlslState } = glslType(
                  typeAt(cx, sp),
                  cx.mod.path,
                  sp,
                  i.st,
                );
                const item: { v: GlslValue; st: GlslState } = declare(
                  termCode(type_.zero, 0),
                  cx.hint,
                  typeAt(cx, sp),
                  sp,
                  cx,
                  type_.st,
                );
                const read: string = `${textOf(item.v)} = ${type_.name}(true, ${name}[int(${at})]);`;
                return {
                  v: item.v,
                  st: reduce(
                    _curry(2, (acc: GlslState, line: string) => addLine(line, acc)),
                    item.st,
                    ifLines(
                      `${at} >= 0.0 && ${at} < ${numberText(size)} && ${at} == floor(${at})`,
                      [read],
                      [] as string[],
                    ),
                  ),
                };
              }
              case "GlslBad": {
                return found;
              }
              default: {
                return bad("an array that is not a uniform", cx, exprSpan(items), found.st);
              }
            }
          })(evalExpr$(items, cx, st)))(_v)
      : bad("'Array.get'", cx, sp, st))(args);
const addLines = (lines: string[], st: GlslState): GlslState =>
  reduce(
    _curry(2, (acc: GlslState, line: string) => addLine(line, acc)),
    st,
    lines,
  );
const finish = (v: GlslValue, sink: GlslSink, st: GlslState): GlslState => {
  const $match = sink.to;
  switch ($match._tag) {
    case "None": {
      return addLine(`return ${textOf(v)};`, st);
    }
    case "Some": {
      const { value: name } = $match;
      const written: GlslState = textOf(v) === name ? st : addLine(`${name} = ${textOf(v)};`, st);
      return sink.leave ? addLine("break;", written) : written;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const evalInto = (e: Expr, sink: GlslSink, cx: GlslCtx, st: GlslState): GlslState =>
  ((_v) =>
    _v._tag === "EDo" && _v.exprs.length === 1
      ? (({ exprs: [only] }) => evalInto(only, sink, cx, st))(_v as Extract<Expr, { _tag: "EDo" }>)
      : _v._tag === "EPipe"
        ? (({ left, right, fast, span: sp }) =>
            evalInto(pipeAsCall(left, right, fast, sp), sink, cx, st))(_v)
        : _v._tag === "ELetIn"
          ? ((bound: { body: Expr; cx: GlslCtx; st: GlslState }) =>
              evalInto(bound.body, sink, { ...bound.cx, hint: cx.hint }, bound.st))(
              bindLet(e, cx, st),
            )
          : _v._tag === "ECall" &&
              _v.fn._tag === "ELambda" &&
              _v.fn.params.length === 1 &&
              _v.args.length === 1 &&
              _v.origin._tag === "None"
            ? (({
                fn: {
                  params: [param],
                  body,
                  span: sp,
                },
                args: [value],
              }) =>
                ((r: { v: GlslValue; st: GlslState }) =>
                  ((bound: { cx: GlslCtx; st: GlslState }) =>
                    evalInto(body, sink, bound.cx, bound.st))(bindParam(param, r.v, sp, cx, r.st)))(
                  evalKept(value, paramHint(param), cx, st),
                ))(
                _v as Extract<Expr, { _tag: "ECall" }> & {
                  fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
                  origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
                },
              )
            : _v._tag === "ETernary" && (({ cond, thenE: yes, elseE: no }) => !isPlain(e, cx))(_v)
              ? (({ cond, thenE: yes, elseE: no }) =>
                  ((c: { st: GlslState; v: GlslValue }) =>
                    ((y: GlslState) =>
                      ((n: GlslState) =>
                        addLines(ifLines(textOf(c.v), y.lines, n.lines), closeBlock(c.st, n)))(
                        evalInto(no, sink, cx, openBlock(y)),
                      ))(evalInto(yes, sink, cx, openBlock(c.st))))(evalCode(cond, cx, st)))(_v)
              : _v._tag === "EMatch"
                ? (({ scrutinee, arms }) =>
                    ((hint: string) =>
                      ((subject: { v: GlslValue; st: GlslState }) =>
                        ((code: { v: GlslValue; st: GlslState }) =>
                          evalArms(arms, code.v, sink, cx, code.st))(
                          asCode(subject.v, cx, exprSpan(scrutinee), subject.st),
                        ))(evalKept(scrutinee, hint, cx, st)))(
                      _Option_unwrapOr(
                        "subject",
                        _Array_head(_Array_flatMap((a: MatchArm) => patBinds(a.pattern), arms)),
                      ),
                    ))(_v)
                : _v._tag === "ELetBind" && _v.monad === "Option"
                  ? (({ param, value, body, span: sp }) =>
                      ((r: { v: GlslValue; st: GlslState }) =>
                        ((type_: { name: string; zero: string; st: GlslState }) =>
                          ((none: GlslState) =>
                            ((bound: { cx: GlslCtx; st: GlslState }) =>
                              ((some: GlslState) =>
                                addLines(
                                  ifLines(`!${textOf(r.v)}.some`, none.lines, some.lines),
                                  closeBlock(type_.st, some),
                                ))(evalInto(body, sink, bound.cx, bound.st)))(
                              bindParam(
                                param,
                                fieldCode(r.v, "value"),
                                exprSpan(value),
                                cx,
                                openBlock(none),
                              ),
                            ))(finish(termCode(type_.zero, 0), sink, openBlock(type_.st))))(
                          glslType(typeAt(cx, sp), cx.mod.path, sp, r.st),
                        ))(evalKept(value, paramHint(param), cx, st)))(_v)
                  : _v._tag === "ELoop"
                    ? (({ params, body, span: sp }) => evalLoop(params, body, sink, cx, sp, st))(_v)
                    : _v._tag === "ERecur"
                      ? (({ args }) => evalRecur(args, cx, st))(_v)
                      : ((r: { st: GlslState; v: GlslValue }) => finish(r.v, sink, r.st))(
                          evalCode(e, cx, st),
                        ))(e);
const evalLoop = (
  params: LoopParam[],
  body: Expr,
  sink: GlslSink,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): GlslState => {
  const start: { st: GlslState; names: string[]; cx: GlslCtx } = params.reduce(
    (acc: { st: GlslState; names: string[]; cx: GlslCtx }, p: LoopParam) => {
      const r: { st: GlslState; v: GlslValue } = evalCode(p.init, { ...cx, hint: p.name }, acc.st);
      const local: { v: GlslValue; st: GlslState } = declare(
        r.v,
        p.name,
        typeAt(cx, p.nameSpan),
        p.nameSpan,
        cx,
        r.st,
      );
      return {
        cx: bind(p.name, local.v, acc.cx),
        names: _push(acc.names, textOf(local.v)),
        st: local.st,
      };
    },
    { cx: cx, names: [] as string[], st: st },
  );
  const result: { name: string; st: GlslState } = _Option_match(
    sink.to,
    () => {
      const type_: { name: string; zero: string; st: GlslState } = glslType(
        typeAt(cx, sp),
        cx.mod.path,
        sp,
        start.st,
      );
      const local: { name: string; st: GlslState } = newLocal("result", type_.st);
      return { name: local.name, st: addLine(`${type_.name} ${local.name};`, local.st) };
    },
    (name) => ({ name: name, st: start.st }),
  );
  const end_: GlslState = evalInto(
    body,
    { to: Some(result.name) as Option<string>, leave: true },
    { ...start.cx, loopVars: start.names },
    openBlock(result.st),
  );
  return finish(
    pathCode(result.name, 2),
    sink,
    addLines(["while (true) {", ...indented(end_.lines), "}"], closeBlock(result.st, end_)),
  );
};
const evalRecur = (args: Expr[], cx: GlslCtx, st: GlslState): GlslState => {
  const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
  const writes: { name: string; v: GlslValue; sp: SpanAt }[] = _Array_flatMap(
    (i: number) =>
      ((_v) =>
        _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
          ? (([{ value: name }, { value: arg }, { value: v }]) =>
              textOf(v) === name
                ? ([] as { name: string; v: GlslValue; sp: SpanAt }[])
                : [{ name: name, v: v, sp: exprSpan(arg) }])(
              _v as [
                Extract<[Option<string>, Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
                Extract<[Option<string>, Option<Expr>, Option<GlslValue>][1], { _tag: "Some" }>,
                Extract<[Option<string>, Option<Expr>, Option<GlslValue>][2], { _tag: "Some" }>,
              ],
            )
          : ([] as { name: string; v: GlslValue; sp: SpanAt }[]))(
        _tuple(_Array_get(i, cx.loopVars), _Array_get(i, args), _Array_get(i, r.vs)),
      ),
    _Array_range(0, length(args)),
  );
  const last: number = length(writes) - 1;
  const first: { st: GlslState; lines: string[] } = reduce(
    _curry(
      2,
      (acc: { st: GlslState; lines: string[] }, w: { v: GlslValue; name: string; sp: SpanAt }) => {
        const next: { v: GlslValue; st: GlslState } = declare(
          w.v,
          `next_${w.name}`,
          typeAt(cx, w.sp),
          w.sp,
          cx,
          acc.st,
        );
        return { lines: _push(acc.lines, `${w.name} = ${textOf(next.v)};`), st: next.st };
      },
    ),
    { lines: [] as string[], st: r.st },
    _Array_take(last, writes),
  );
  const own: string[] = map(
    (w: { name: string; v: GlslValue; sp: SpanAt }) => `${w.name} = ${textOf(w.v)};`,
    _Array_drop(last, writes),
  );
  return addLines(concat(own, first.lines), first.st);
};
const evalArms = (
  arms: MatchArm[],
  subject: GlslValue,
  sink: GlslSink,
  cx: GlslCtx,
  st: GlslState,
): GlslState =>
  ((_v) =>
    _v.length === 0
      ? st
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            ((t: { conds: GlslValue[]; cx: GlslCtx; st: GlslState }) =>
              ((guard: { conds: GlslValue[]; st: GlslState }) =>
                ((_v) =>
                  _v._tag === "Some" && (({ value: cond }) => !eq(rest, [] as MatchArm[]))(_v)
                    ? (({ value: cond }) =>
                        ((yes: GlslState) =>
                          ((no: GlslState) =>
                            addLines(
                              ifLines(textOf(cond), yes.lines, no.lines),
                              closeBlock(guard.st, no),
                            ))(evalArms(rest, subject, sink, cx, openBlock(yes))))(
                          evalInto(arm.body, sink, t.cx, openBlock(guard.st)),
                        ))(_v)
                    : evalInto(arm.body, sink, t.cx, guard.st))(allOf(guard.conds)))(
                evalGuard(arm.guard, t.conds, t.cx, t.st),
              ))(matchPattern(arm.pattern, subject, cx, st)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const evalGuard = (
  guard: Option<Expr>,
  conds: GlslValue[],
  cx: GlslCtx,
  st: GlslState,
): { conds: GlslValue[]; st: GlslState } =>
  ((_v) =>
    _v[0]._tag === "None"
      ? { conds: conds, st: st }
      : _v[0]._tag === "Some" &&
          _v[1]._tag === "Some" &&
          (([{ value: g }, { value: fits }]) => !isPlain(g, cx))(
            _v as [
              Extract<[Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
              Extract<[Option<Expr>, Option<GlslValue>][1], { _tag: "Some" }>,
            ],
          )
        ? (([{ value: g }, { value: fits }]) =>
            ((sp: SpanAt) =>
              ((ok: { v: GlslValue; st: GlslState }) =>
                ((sink: GlslSink) =>
                  ((test: GlslState) => ({
                    conds: [ok.v],
                    st: addLines(
                      ifLines(textOf(fits), test.lines, [] as string[]),
                      closeBlock(ok.st, test),
                    ),
                  }))(evalInto(g, sink, cx, openBlock(ok.st))))({
                  to: Some(textOf(ok.v)) as Option<string>,
                  leave: false,
                }))(declare(termCode("false", 0), "guard", typeAt(cx, sp), sp, cx, st)))(
              exprSpan(g),
            ))(
            _v as [
              Extract<[Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
              Extract<[Option<Expr>, Option<GlslValue>][1], { _tag: "Some" }>,
            ],
          )
        : _v[0]._tag === "Some"
          ? (([{ value: g }]) =>
              ((r: { st: GlslState; v: GlslValue }) => ({
                conds: _Array_append(r.v, conds),
                st: r.st,
              }))(evalCode(g, cx, st)))(
              _v as [
                Extract<[Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
                [Option<Expr>, Option<GlslValue>][1],
              ],
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_tuple(guard, allOf(conds)));
const matchPattern = (
  p: Pattern,
  v: GlslValue,
  cx: GlslCtx,
  st: GlslState,
): { conds: GlslValue[]; cx: GlslCtx; st: GlslState } =>
  ((_v) =>
    _v._tag === "PWild"
      ? { conds: [] as GlslValue[], cx: cx, st: st }
      : _v._tag === "PBind"
        ? (({ name }) => ({ conds: [] as GlslValue[], cx: bind(name, v, cx), st: st }))(_v)
        : _v._tag === "PAs"
          ? (({ pat: inner, name }) => matchPattern(inner, v, bind(name, v, cx), st))(_v)
          : _v._tag === "PLit"
            ? (({ value: n }) => ({ conds: [opCode("eq", [v, numberCode(n)])], cx: cx, st: st }))(
                _v,
              )
            : _v._tag === "PBool"
              ? (({ value: want }) => ({ conds: [want ? v : opCode("not", [v])], cx: cx, st: st }))(
                  _v,
                )
              : _v._tag === "PCtor" &&
                  _v.ctor === "None" &&
                  _v.args.length === 0 &&
                  _v.ns._tag === "None" &&
                  !isRedeclared("None", cx)
                ? { conds: [opCode("not", [fieldCode(v, "some")])], cx: cx, st: st }
                : _v._tag === "PCtor" &&
                    _v.ctor === "Some" &&
                    _v.args.length === 1 &&
                    _v.ns._tag === "None" &&
                    (({ args: [inner] }) => !isRedeclared("Some", cx))(
                      _v as Extract<Pattern, { _tag: "PCtor" }> & {
                        ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                      },
                    )
                  ? (({ args: [inner] }) =>
                      ((r: { conds: GlslValue[]; cx: GlslCtx; st: GlslState }) => ({
                        ...r,
                        conds: [fieldCode(v, "some"), ...r.conds],
                      }))(matchPattern(inner, fieldCode(v, "value"), cx, st)))(
                      _v as Extract<Pattern, { _tag: "PCtor" }> & {
                        ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                      },
                    )
                  : _v._tag === "PRecord"
                    ? (({ fields }) =>
                        fields.reduce(
                          (
                            acc: { cx: GlslCtx; st: GlslState; conds: GlslValue[] },
                            f: PatField,
                          ) => {
                            const r: { conds: GlslValue[]; cx: GlslCtx; st: GlslState } =
                              matchPattern(f.pat, fieldCode(v, fieldName(f.label)), acc.cx, acc.st);
                            return { ...r, conds: _pushAll(acc.conds, r.conds) };
                          },
                          { conds: [] as GlslValue[], cx: cx, st: st },
                        ))(_v)
                    : _v._tag === "POr"
                      ? (({ alts, span: sp }) => matchAny(alts, v, cx, sp, st))(_v)
                      : _v._tag === "PCtor"
                        ? (({ ctor: name }) => noPattern(`the variant '${name}'`, p, cx, st))(_v)
                        : _v._tag === "PStr"
                          ? noPattern("a string", p, cx, st)
                          : _v._tag === "PUnit"
                            ? noPattern("the value ()", p, cx, st)
                            : _v._tag === "PTuple"
                              ? noPattern("a tuple", p, cx, st)
                              : noPattern("a pattern of an array or a List", p, cx, st))(p);
const noPattern: <A>(
  what: string,
  p: Pattern,
  cx: GlslCtx,
  st: GlslState,
) => { conds: A[]; cx: GlslCtx; st: GlslState } = _curry(
  4,
  <A>(what: string, p: Pattern, cx: GlslCtx, st: GlslState) => ({
    conds: [] as A[],
    cx: bindBad(patBinds(p), cx),
    st: cannotUse(what, cx.mod.path, patSpan(p), st),
  }),
);
const matchAny = (
  alts: Pattern[],
  v: GlslValue,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { conds: GlslValue[]; cx: GlslCtx; st: GlslState } =>
  ((_v) =>
    _v.length === 0
      ? { conds: [] as GlslValue[], cx: cx, st: st }
      : _v.length === 1
        ? (([only]) => matchPattern(only, v, cx, st))(_v)
        : _v.length >= 1
          ? (([first, ...rest]) =>
              ((a: { conds: GlslValue[]; cx: GlslCtx; st: GlslState }) =>
                ((b: { conds: GlslValue[]; cx: GlslCtx; st: GlslState }) =>
                  ((placeOf: (a: string, b: Map<string, GlslValue>) => string) =>
                    ((moved: Option<string>) =>
                      ((_v) =>
                        _v[2]._tag === "Some"
                          ? (([, , { value: name }]) =>
                              noPattern(
                                `a pattern that takes '${name}' from two places`,
                                Ast.POr(alts, sp),
                                cx,
                                b.st,
                              ))(
                              _v as [
                                [Option<GlslValue>, Option<GlslValue>, Option<string>][0],
                                [Option<GlslValue>, Option<GlslValue>, Option<string>][1],
                                Extract<
                                  [Option<GlslValue>, Option<GlslValue>, Option<string>][2],
                                  { _tag: "Some" }
                                >,
                              ],
                            )
                          : _v[0]._tag === "Some" && _v[1]._tag === "Some"
                            ? (([{ value: ca }, { value: cb }]) => ({
                                conds: [opCode("or", [ca, cb])],
                                cx: a.cx,
                                st: b.st,
                              }))(
                                _v as [
                                  Extract<
                                    [Option<GlslValue>, Option<GlslValue>, Option<string>][0],
                                    { _tag: "Some" }
                                  >,
                                  Extract<
                                    [Option<GlslValue>, Option<GlslValue>, Option<string>][1],
                                    { _tag: "Some" }
                                  >,
                                  [Option<GlslValue>, Option<GlslValue>, Option<string>][2],
                                ],
                              )
                            : { conds: [] as GlslValue[], cx: a.cx, st: b.st })(
                        _tuple(allOf(a.conds), allOf(b.conds), moved),
                      ))(
                      _Array_find(
                        (name: string) => placeOf(name, a.cx.env) !== placeOf(name, b.cx.env),
                        patBinds(first),
                      ),
                    ))(
                    _curry(2, (name, env) => textOf(_Map_getOr(GlslBad as GlslValue, name, env))),
                  ))(matchAny(rest, v, cx, sp, a.st)))(matchPattern(first, v, cx, st)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(alts);
