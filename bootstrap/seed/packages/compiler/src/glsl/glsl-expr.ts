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
  types: Map<number, Ty>;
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
export type GlslCounter = { name: string; start: number; end: number };

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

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
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_values,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Str_join,
  _Str_slice,
  _Str_split,
  _Str_toUpper,
  _curry,
  _push,
  _pushAll,
  _tuple,
  concat,
  eq,
  filter,
  floor,
  length,
  map,
  max,
  mod,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { binders, freeRefs, groupLambda, localGroup, paramBinds, patBinds } from "../ast/names";
import { pipeAsCall } from "../ast/pipe";
import { exprSpan, patSpan, spanKey } from "../ast/spans";
import { children, unblocked } from "../ast/walk";
import { hasRecur } from "../codegen/loops";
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
  GlslTexture,
  closedFields,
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
    case "GlslTexture": {
      return bad("a texture as a value: read a color with 'texture'", cx, sp, st);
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
): GlslValue => {
  const $match = unblocked(body);
  if (typeof $match === "object" && $match._tag === "ELambda" && $match.params.length >= 1) {
    const { params: more, body: inner } = $match as Extract<Expr, { _tag: "ELambda" }>;
    if (!eq(params, [] as LamParam[])) {
      return closureOf(name, concat(params, more), inner, span, group, cx);
    }
  }
  return GlslFn({
    path: cx.mod.path,
    name: name,
    params: params,
    body: body,
    span: span,
    env: cx.env,
    group: group,
    tv: cx.tv,
    rv: cx.rv,
  });
};
const topValue = (
  name: string,
  mod: GlslModule,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  if (mod.gpu) {
    return { v: GlslBuiltin(name, true), st: st };
  } else {
    const $match = _Map_get(name, mod.tops);
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value === "object" &&
      $match.value._tag === "SLet"
    ) {
      const {
        value: { value },
      } = $match as Extract<Option<Stmt>, { _tag: "Some" }> & {
        value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
      };
      return letValue(name, value, topCtx$(cx.mods, mod, name), cx, sp, st);
    }
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value === "object" &&
      $match.value._tag === "SExtern"
    ) {
      return bad(`the extern '${name}'`, cx, sp, st);
    }
    return bad(`'${name}'`, cx, sp, st);
  }
};
const letValue = (
  name: string,
  value: Expr,
  at: GlslCtx,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const key: string = `${at.mod.path}#${name}`;
  const $match = _tuple(value, _Map_get(key, st.made));
  if (typeof $match[0] === "object" && $match[0]._tag === "ELambda") {
    const [{ params, body, span }] = $match as [
      Extract<[Expr, Option<GlslValue>][0], { _tag: "ELambda" }>,
      [Expr, Option<GlslValue>][1],
    ];
    return { v: closureOf(name, params, body, span, [] as GlslMember[], at), st: st };
  }
  if (typeof $match[1] === "object" && $match[1]._tag === "Some") {
    const [, { value: v }] = $match as [
      [Expr, Option<GlslValue>][0],
      Extract<[Expr, Option<GlslValue>][1], { _tag: "Some" }>,
    ];
    return { v: v, st: st };
  }
  if (_Array_contains(key, st.inWork)) {
    return bad(recursion(name), cx, sp, st);
  } else {
    const started: GlslState = {
      ...openBlock(st),
      own: _Set_fromArray([] as string[]),
      inWork: _Array_append(key, st.inWork),
    };
    const r: { v: GlslValue; st: GlslState } = evalExpr$(value, at, started);
    const made: { v: GlslValue; st: GlslState } = ((_v) =>
      typeof _v === "object" && _v._tag === "GlslCode"
        ? eq(r.st.lines, [] as string[]) && reachOf(r.v) === 0
          ? constValue(name, r.v, value, at, r.st)
          : valueFunction(name, value, at, r.st)
        : typeof _v === "object" && _v._tag === "GlslBad"
          ? r
          : eq(r.st.lines, [] as string[])
            ? r
            : bad(
                "a function next to a value that needs statements: give the value its own name at the top level",
                at,
                exprSpan(value),
                r.st,
              ))(r.v);
    return {
      v: made.v,
      st: {
        ...closeBlock(st, made.st),
        own: st.own,
        inWork: st.inWork,
        made: _Map_set(key, made.v, made.st.made),
      },
    };
  }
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
      if (_Map_has(name, cx.mod.tops)) {
        return topValue(name, cx.mod, cx, sp, st);
      } else {
        const $match$ = _Map_get(name, cx.mod.named);
        switch ($match$._tag) {
          case "Some": {
            const { value: path } = $match$;
            return fromModule(name, path, cx, sp, st);
          }
          case "None": {
            return builtin(name, cx, sp, st);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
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
    case "GlslTexture": {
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
  return `${fn.path}:${show(spanKey(fn.span))}<${_Str_join(",", concat(types, rows))}>`;
};
const callKey = (fn: GlslClosure, args: GlslArg[], inner: GlslCtx): string => {
  const statics: string[] = map((a: GlslArg) => (isStatic(a.v) ? staticKey(a.v) : "_"), args);
  return `${fnKey({ ...fn, tv: inner.tv, rv: inner.rv })}(${_Str_join(",", statics)})`;
};
const staticError: (v: GlslValue) => Option<string> = (v: GlslValue) => {
  const $match = _tuple(capturedIn(v), v);
  if (typeof $match[0] === "object" && $match[0]._tag === "Some") {
    const [{ value: name }] = $match as [
      Extract<[Option<string>, GlslValue][0], { _tag: "Some" }>,
      [Option<string>, GlslValue][1],
    ];
    return Some(`a function argument that uses the local name '${name}'`) as Option<string>;
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "None" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "GlslRecord"
  ) {
    if (readsLocal(v)) {
      return Some(
        "a record of functions or of uniforms that also has a local value",
      ) as Option<string>;
    }
  }
  return None as Option<string>;
};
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
  if (length(args) < count) {
    return bad("a function that gets only a part of its arguments", cx, sp, st);
  } else {
    if (length(args) > count) {
      return bad("a function as the result of a function", cx, sp, st);
    } else {
      const at: GlslCtx = { ...ctxOf(fn, cx), hint: cx.hint };
      const own: Ty = typeAt(at, fn.span);
      const subst: Subst = _Option_unwrapOr(substOf(at), matchTy(own, fnTy, substOf(at)));
      const inner: GlslCtx = { ...at, tv: subst.tv, rv: subst.rv };
      const [types, result] = takeArrows(typeAt(inner, fn.span), max(count, 1));
      return eq(captures(fn), [] as string[])
        ? callCopy(fn, args, types, result, inner, cx, sp, st)
        : callInPlace(fn, args, types, inner, cx, sp, st);
    }
  }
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
  if (_Array_contains(key, st.inWork)) {
    return bad(recursion(fn.name), cx, sp, st);
  } else {
    const bound: { st: GlslState; cx: GlslCtx } = reduce(
      _curry(2, (acc: { st: GlslState; cx: GlslCtx }, i: number) => {
        const $match = _tuple(_Array_get(i, fn.params), _Array_get(i, args), _Array_get(i, types));
        if (
          typeof $match[0] === "object" &&
          $match[0]._tag === "Some" &&
          typeof $match[1] === "object" &&
          $match[1]._tag === "Some" &&
          typeof $match[2] === "object" &&
          $match[2]._tag === "Some"
        ) {
          const [{ value: param }, { value: arg }, { value: t }] = $match as [
            Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][0], { _tag: "Some" }>,
            Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][1], { _tag: "Some" }>,
            Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][2], { _tag: "Some" }>,
          ];
          const kept: { v: GlslValue; st: GlslState } = keep(
            arg.v,
            paramHint(param),
            t,
            arg.sp,
            cx,
            acc.st,
          );
          return bindParam(param, kept.v, arg.sp, acc.cx, kept.st);
        }
        return acc;
      }),
      { cx: inner, st: { ...st, inWork: _Array_append(key, st.inWork) } },
      _Array_range(0, length(fn.params)),
    );
    const r: { v: GlslValue; st: GlslState } = evalExpr$(fn.body, bound.cx, bound.st);
    return { v: r.v, st: { ...r.st, inWork: st.inWork } };
  }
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
      if (_Array_contains(key, st.inWork)) {
        return bad(recursion(fn.name), cx, sp, st);
      } else {
        const made: { v: GlslValue; st: GlslState } = _Option_match(
          _Map_get(key, st.made),
          () => makeCopy(key, fn, args, types, result, inner, st),
          (v) => ({ v: v, st: st }),
        );
        return { v: callCode(textOf(made.v), running, 1), st: made.st };
      }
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
      (acc: { cx: GlslCtx; st: GlslState; params: string[] }, i: number) => {
        const $match = _tuple(_Array_get(i, fn.params), _Array_get(i, args), _Array_get(i, types));
        if (
          typeof $match[0] === "object" &&
          $match[0]._tag === "Some" &&
          typeof $match[1] === "object" &&
          $match[1]._tag === "Some" &&
          typeof $match[2] === "object" &&
          $match[2]._tag === "Some"
        ) {
          const [{ value: param }, { value: arg }, { value: t }] = $match as [
            Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][0], { _tag: "Some" }>,
            Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][1], { _tag: "Some" }>,
            Extract<[Option<LamParam>, Option<GlslArg>, Option<Ty>][2], { _tag: "Some" }>,
          ];
          if (isStatic(arg.v)) {
            const bound: { cx: GlslCtx; st: GlslState } = bindParam(
              param,
              arg.v,
              fn.span,
              acc.cx,
              acc.st,
            );
            return { cx: bound.cx, st: bound.st, params: acc.params };
          } else {
            const type_: { name: string; zero: string; st: GlslState } = glslType(
              t,
              fn.path,
              paramSpan(param, fn.span),
              acc.st,
            );
            const local: { name: string; st: GlslState } = newLocal(paramHint(param), type_.st);
            const bound: { cx: GlslCtx; st: GlslState } = bindParam(
              param,
              pathCode(local.name, 2),
              fn.span,
              acc.cx,
              local.st,
            );
            return {
              cx: bound.cx,
              st: bound.st,
              params: _push(acc.params, `${type_.name} ${local.name}`),
            };
          }
        }
        return acc;
      },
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return name;
      }
      return "v";
    }
  }
};
const paramSpan = (p: LamParam, whole: SpanAt): SpanAt => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "LPSpanned" && $match.nameSpans.length >= 1) {
    const {
      nameSpans: [sp],
    } = $match as Extract<LamParam, { _tag: "LPSpanned" }>;
    return sp;
  }
  return whole;
};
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return { cx: bind(name, v, cx), st: st };
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPRecord") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return { cx: bindBad(names, cx), st: cannotUse("a tuple", cx.mod.path, sp, st) };
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPLabeled") {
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
const isPlain = (e: Expr, cx: GlslCtx): boolean => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ELambda") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    return false;
  }
  if (typeof $match === "object" && $match._tag === "ELetBind") {
    return false;
  }
  if (typeof $match === "object" && $match._tag === "EMatch") {
    return false;
  }
  if (typeof $match === "object" && $match._tag === "ELoop") {
    return false;
  }
  if (typeof $match === "object" && $match._tag === "ERecur") {
    return false;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ERecord" &&
    typeof $match.spread === "object" &&
    $match.spread._tag === "Some"
  ) {
    return false;
  }
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { span: sp } = $match;
    if (isStruct(typeAt(cx, sp))) {
      return false;
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EField" &&
    typeof $match.target === "object" &&
    $match.target._tag === "ERef" &&
    $match.target.name === "Array"
  ) {
    return isLocal("Array", cx);
  }
  if (typeof $match === "object" && $match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return isPlain(pipeAsCall(left, right, fast, sp), cx);
  }
  if (typeof $match === "object" && $match._tag === "ECall") {
    const { fn, args } = $match;
    return isPlainCallee(fn, cx) && _Array_every((a: Expr) => isPlain(a, cx), args);
  }
  return _Array_every((c: Expr) => isPlain(c, cx), children(e));
};
const isPlainCallee = (fn: Expr, cx: GlslCtx): boolean => {
  const $match = fn;
  if (typeof $match === "object" && $match._tag === "ELambda") {
    return false;
  }
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name } = $match;
    return isLocal(name, cx)
      ? _Option_isNone(capturedIn(_Map_getOr(GlslBad as GlslValue, name, cx.env)))
      : true;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EField" &&
    typeof $match.target === "object" &&
    $match.target._tag === "ERef"
  ) {
    const {
      target: { name },
    } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    if (isLocal(name, cx)) {
      return _Option_isNone(capturedIn(_Map_getOr(GlslBad as GlslValue, name, cx.env)));
    }
  }
  return isPlain(fn, cx);
};
const evalExpr$ = (e: Expr, cx: GlslCtx, st: GlslState): { v: GlslValue; st: GlslState } => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ENum") {
    const { value: n } = $match;
    return { v: numberCode(n), st: st };
  }
  if (typeof $match === "object" && $match._tag === "EBool") {
    const { value: b } = $match;
    return { v: termCode(b ? "true" : "false", 0), st: st };
  }
  if (typeof $match === "object" && $match._tag === "ERef" && $match.name === "None") {
    const { span: sp } = $match;
    if (!isRedeclared("None", cx)) {
      const type_: { name: string; zero: string; st: GlslState } = glslType(
        typeAt(cx, sp),
        cx.mod.path,
        sp,
        st,
      );
      return { v: termCode(type_.zero, 0), st: type_.st };
    }
  }
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name, span: sp } = $match;
    return refValue(name, cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { params, body, span: sp } = $match;
    return { v: closureOf("lambda", params, body, sp, [] as GlslMember[], cx), st: st };
  }
  if (typeof $match === "object" && $match._tag === "ECall") {
    const { fn, args, origin, span: sp } = $match;
    return evalCall(fn, args, origin, cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return evalExpr$(pipeAsCall(left, right, fast, sp), cx, st);
  }
  if (typeof $match === "object" && $match._tag === "EField") {
    const { target, name, optional, span: sp } = $match;
    return evalField(target, name, optional, cx, sp, st);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ERecord" &&
    typeof $match.spread === "object" &&
    $match.spread._tag === "None"
  ) {
    const { fields, span: sp } = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
    };
    return evalRecord(fields, cx, sp, st);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ERecord" &&
    typeof $match.spread === "object" &&
    $match.spread._tag === "Some"
  ) {
    const {
      fields,
      spread: { value: base },
      span: sp,
    } = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "Some" }>;
    };
    return evalUpdate(fields, base, cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    const bound: { body: Expr; cx: GlslCtx; st: GlslState } = bindLet(e, cx, st);
    return evalExpr$(bound.body, { ...bound.cx, hint: cx.hint }, bound.st);
  }
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { cond, thenE: yes, elseE: no } = $match;
    if (isPlain(e, cx)) {
      const c: { st: GlslState; v: GlslValue } = evalCode(cond, cx, st);
      const y: { st: GlslState; v: GlslValue } = evalCode(yes, cx, c.st);
      const n: { st: GlslState; v: GlslValue } = evalCode(no, cx, y.st);
      return { v: choiceCode(c.v, y.v, n.v), st: n.st };
    } else {
      return evalByLines(e, cx, st);
    }
  }
  if (typeof $match === "object" && $match._tag === "EMatch") {
    return evalByLines(e, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "ELoop") {
    return evalByLines(e, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "ELetBind" && $match.monad === "Option") {
    return evalByLines(e, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "ELetBind") {
    const { monad, span: sp } = $match;
    return bad(`a 'let' on a ${monad}`, cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EDo" && $match.exprs.length === 1) {
    const {
      exprs: [only],
    } = $match as Extract<Expr, { _tag: "EDo" }>;
    return evalExpr$(only, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "EDo") {
    const { span: sp } = $match;
    return bad("a block of more than one expression", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "ERecur") {
    const { span: sp } = $match;
    return bad("this 'recur'", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EUnit") {
    const { span: sp } = $match;
    return bad("the value ()", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EStr") {
    const { span: sp } = $match;
    return bad("a string", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EInterp") {
    const { span: sp } = $match;
    return bad("a string", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "ETuple") {
    const { span: sp } = $match;
    return bad("a tuple", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EArr") {
    const { span: sp } = $match;
    return bad("an array that is not a uniform", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EList") {
    const { span: sp } = $match;
    return bad("a List", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "ESet") {
    const { span: sp } = $match;
    return bad("a Set", cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "EMap") {
    const { span: sp } = $match;
    return bad("a Map", cx, sp, st);
  }
  throw new Error("non-exhaustive match");
};
/**
 * The value of `e`. The statements that it needs go into the lines of the state.
 */
export const evalExpr: _Curry<
  [e: Expr, cx: GlslCtx, st: GlslState],
  { v: GlslValue; st: GlslState }
> = _curry(3, evalExpr$);
const isRedeclared = (name: string, cx: GlslCtx): boolean =>
  isLocal(name, cx) || _Map_has(name, cx.mod.tops) || _Map_has(name, cx.mod.named);
const bindLet = (
  e: Expr,
  cx: GlslCtx,
  st: GlslState,
): { body: Expr; cx: GlslCtx; st: GlslState } => {
  const $match = _tuple(localGroup(e), e);
  if ($match[0][0].length >= 1) {
    const [{ 0: group, 1: rest }] = $match;
    const members: GlslMember[] = map(
      (g: {
        fn: { params: LamParam[]; body: Expr; sp: SpanAt };
        name: string;
        ns: SpanAt;
        annot: Option<TypeExpr>;
        sp: SpanAt;
      }) => ({ name: g.name, lambda: groupLambda(g) }),
      group,
    );
    return { body: rest, cx: bindGroup(members, cx), st: st };
  }
  if (typeof $match[1] === "object" && $match[1]._tag === "ELetIn") {
    const [, { name, value, body }] = $match as [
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
    ];
    const r: { v: GlslValue; st: GlslState } = evalKept(value, name, cx, st);
    return { body: body, cx: bind(name, r.v, cx), st: r.st };
  }
  return { body: e, cx: cx, st: st };
};
const evalField = (
  target: Expr,
  name: string,
  optional: boolean,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = target;
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: alias } = $match;
    if (!isLocal(alias, cx) && _Map_has(alias, cx.mod.quals)) {
      return fromModule(name, _Map_getOr("", alias, cx.mod.quals), cx, sp, st);
    }
  }
  if (typeof $match === "object" && $match._tag === "ERef") {
    const { name: ns } = $match;
    if (isNamespace(ns, cx)) {
      return builtin(`${ns}.${name}`, cx, sp, st);
    }
  }
  {
    const r: { v: GlslValue; st: GlslState } = evalExpr$(target, cx, st);
    return optional ? bad("an optional field", cx, sp, r.st) : readField(r.v, name, cx, sp, r.st);
  }
};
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
const fieldLabels: (t: Ty) => string[] = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return map(
        (f: { label: string; ty: Ty }) => f.label,
        _Option_unwrapOr([] as { label: string; ty: Ty }[], closedFields(row)),
      );
    }
    default: {
      return [] as string[];
    }
  }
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
        typeAt(cx, exprSpan(base)),
        sp,
        cx,
        values.st,
      );
      const made: [string, GlslValue][] = _Array_mapIndexed(
        _curry(2, (f: Field, i: number) =>
          _tuple(f.name, _Option_unwrapOr(GlslBad as GlslValue, _Array_get(i, values.vs))),
        ),
        fields,
      );
      const labels: string[] = fieldLabels(typeAt(cx, exprSpan(base)));
      const adds: boolean = length(fieldLabels(typeAt(cx, sp))) > length(labels);
      const writes: string[] = _Array_mapIndexed(
        _curry(2, (f: Field, i: number) => {
          const v: GlslValue = _Option_unwrapOr(GlslBad as GlslValue, _Array_get(i, values.vs));
          return `${textOf(copy.v)}.${fieldName(f.name)} = ${textOf(v)};`;
        }),
        fields,
      );
      return adds
        ? makeRecord(
            _Map_fromEntries(
              concat(
                map((l: string) => _tuple(l, fieldCode(copy.v, fieldName(l))), labels),
                made,
              ),
            ),
            cx,
            sp,
            copy.st,
          )
        : { v: copy.v, st: addLines(writes, copy.st) };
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
): { v: GlslValue; st: GlslState } => {
  const $match = _tuple(fn, _Option_mapOr([] as string[], _Str_split(" "), origin));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "ERef" &&
    $match[1].length === 1 &&
    $match[1][0] === "swizzle"
  ) {
    const [{ name }] = $match as [
      Extract<[Expr, string[]][0], { _tag: "ERef" }>,
      [Expr, string[]][1],
    ];
    const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
    return {
      v: fieldCode(_Option_unwrapOr(GlslBad as GlslValue, _Array_head(r.vs)), name),
      st: r.st,
    };
  }
  if ($match[1].length === 1 && $match[1][0] === "update") {
    const $match$ = args;
    if ($match$.length >= 1) {
      const [record] = $match$;
      return evalExpr$(record, cx, st);
    }
    if ($match$.length === 0) {
      return { v: GlslBad as GlslValue, st: st };
    }
    throw new Error("non-exhaustive match");
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "ERef" &&
    $match[1].length >= 1 &&
    $match[1][0] === "op"
  ) {
    const [{ name: op }] = $match as [
      Extract<[Expr, string[]][0], { _tag: "ERef" }>,
      [Expr, string[]][1],
    ];
    return evalOp(op, args, cx, sp, st);
  }
  if ($match[1].length === 1 && $match[1][0] === "shader") {
    return bad("another shader", cx, sp, st);
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "ECall" &&
    typeof $match[0].origin === "object" &&
    $match[0].origin._tag === "None" &&
    $match[1].length === 0
  ) {
    const [{ fn: inner, args: first }] = $match as [
      Extract<[Expr, string[]][0], { _tag: "ECall" }> & {
        origin: Extract<
          Extract<[Expr, string[]][0], { _tag: "ECall" }>["origin"],
          { _tag: "None" }
        >;
      },
      [Expr, string[]][1],
    ];
    return evalCall(inner, concat(first, args), None as Option<string>, cx, sp, st);
  }
  {
    const [, mark] = $match;
    const callee: { v: GlslValue; st: GlslState } = evalExpr$(fn, cx, st);
    const $match$ = callee.v;
    switch ($match$._tag) {
      case "GlslFn": {
        const { fn: known } = $match$;
        const r: { args: GlslArg[]; st: GlslState } = evalArgs(args, cx, callee.st);
        return callFn$(known, r.args, typeAt(cx, exprSpan(fn)), cx, sp, r.st);
      }
      case "GlslBuiltin": {
        const { name, gpu } = $match$;
        const [types, ,] = takeArrows(typeAt(cx, exprSpan(fn)), 9);
        return length(args) < length(types)
          ? bad("a function that gets only a part of its arguments", cx, sp, callee.st)
          : gpu
            ? callGpu(name, args, mark, cx, sp, callee.st)
            : callPrelude(name, args, cx, sp, callee.st);
      }
      case "GlslBad": {
        return callee;
      }
      default: {
        return bad(atRuntime, cx, exprSpan(fn), callee.st);
      }
    }
  }
};
const callGpu = (
  name: string,
  args: Expr[],
  mark: string[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = _tuple(name, args);
  if ($match[0] === "texture" && $match[1].length === 2) {
    const [, [image, at]] = $match;
    return evalTexture(image, at, cx, st);
  }
  if ($match[0] === "textureOf") {
    return bad("'textureOf': it is only for a test on the CPU", cx, sp, st);
  }
  return callVectors(name, args, mark, cx, st);
};
const evalTexture = (
  image: Expr,
  at: Expr,
  cx: GlslCtx,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const found: { v: GlslValue; st: GlslState } = evalExpr$(image, cx, st);
  const $match = found.v;
  switch ($match._tag) {
    case "GlslTexture": {
      const { name } = $match;
      const r: { st: GlslState; vs: GlslValue[] } = evalCodes([at], cx, found.st);
      return { v: callCode("texture", [termCode(name, 1), ...r.vs], 0), st: r.st };
    }
    case "GlslBad": {
      return found;
    }
    default: {
      return bad(
        "a texture that is known only when the program runs",
        cx,
        exprSpan(image),
        found.st,
      );
    }
  }
};
const callVectors = (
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
              : _v[0] === "withZ"
                ? callCode("vec3", r.vs, 0)
                : _v[0] === "withW"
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
  "sin",
  "cos",
  "atan",
  "exp",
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
): { v: GlslValue; st: GlslState } => {
  if (name === "Some") {
    const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
    const type_: { name: string; zero: string; st: GlslState } = glslType(
      typeAt(cx, sp),
      cx.mod.path,
      sp,
      r.st,
    );
    return { v: callCode(type_.name, [termCode("true", 0), ...r.vs], 0), st: type_.st };
  } else {
    if (name === "Array.get") {
      return evalItem(args, cx, sp, st);
    } else {
      if (_Set_has(name, sameInGlsl)) {
        const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
        return { v: callCode(name, r.vs, 0), st: r.st };
      } else {
        return _Set_has(name, operators)
          ? evalOp(name, args, cx, sp, st)
          : bad(`'${name}'`, cx, sp, st);
      }
    }
  }
};
const evalOp = (
  op: string,
  args: Expr[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = _tuple(op, args);
  if (
    $match[0] === "not" &&
    $match[1].length === 1 &&
    typeof $match[1][0] === "object" &&
    $match[1][0]._tag === "ECall" &&
    typeof $match[1][0].fn === "object" &&
    $match[1][0].fn._tag === "ERef" &&
    $match[1][0].fn.name === "eq" &&
    typeof $match[1][0].origin === "object" &&
    $match[1][0].origin._tag === "Some" &&
    $match[1][0].origin.value === "op"
  ) {
    const [, [{ args: both }]] = $match as [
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
    ];
    const r: { st: GlslState; vs: GlslValue[] } = evalCodes(both, cx, st);
    return { v: opCode("neq", r.vs), st: r.st };
  }
  if ($match[0] === "and" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    if (!isPlain(b, cx)) {
      return evalByLines(Ast.ETernary(a, b, Ast.EBool(false, sp), sp), cx, st);
    }
  }
  if ($match[0] === "or" && $match[1].length === 2) {
    const [, [a, b]] = $match;
    if (!isPlain(b, cx)) {
      return evalByLines(Ast.ETernary(a, Ast.EBool(true, sp), b, sp), cx, st);
    }
  }
  if ($match[0] === "mod") {
    const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
    return { v: callCode("mod", r.vs, 0), st: r.st };
  }
  if ($match[0] === "concat") {
    return bad("'++'", cx, sp, st);
  }
  {
    const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
    return { v: opCode(op, r.vs), st: r.st };
  }
};
const evalItem = (
  args: Expr[],
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): { v: GlslValue; st: GlslState } => {
  const $match = args;
  if ($match.length === 2) {
    const [index, items] = $match;
    const found: { v: GlslValue; st: GlslState } = evalExpr$(items, cx, st);
    const $match$ = found.v;
    switch ($match$._tag) {
      case "GlslArray": {
        const { name, size } = $match$;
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
  }
  return bad("'Array.get'", cx, sp, st);
};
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
const evalInto = (e: Expr, sink: GlslSink, cx: GlslCtx, st: GlslState): GlslState => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "EDo" && $match.exprs.length === 1) {
    const {
      exprs: [only],
    } = $match as Extract<Expr, { _tag: "EDo" }>;
    return evalInto(only, sink, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "EPipe") {
    const { left, right, fast, span: sp } = $match;
    return evalInto(pipeAsCall(left, right, fast, sp), sink, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "ELetIn") {
    const bound: { body: Expr; cx: GlslCtx; st: GlslState } = bindLet(e, cx, st);
    return evalInto(bound.body, sink, { ...bound.cx, hint: cx.hint }, bound.st);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ELambda" &&
    $match.fn.params.length === 1 &&
    $match.args.length === 1 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const {
      fn: {
        params: [param],
        body,
        span: sp,
      },
      args: [value],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    const r: { v: GlslValue; st: GlslState } = evalKept(value, paramHint(param), cx, st);
    const bound: { cx: GlslCtx; st: GlslState } = bindParam(param, r.v, sp, cx, r.st);
    return evalInto(body, sink, bound.cx, bound.st);
  }
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { cond, thenE: yes, elseE: no } = $match;
    if (!isPlain(e, cx)) {
      const c: { st: GlslState; v: GlslValue } = evalCode(cond, cx, st);
      const y: GlslState = evalInto(yes, sink, cx, openBlock(c.st));
      const n: GlslState = evalInto(no, sink, cx, openBlock(y));
      return addLines(ifLines(textOf(c.v), y.lines, n.lines), closeBlock(c.st, n));
    }
  }
  if (typeof $match === "object" && $match._tag === "EMatch") {
    const { scrutinee, arms } = $match;
    const hint: string = _Option_unwrapOr(
      "subject",
      _Array_head(_Array_flatMap((a: MatchArm) => patBinds(a.pattern), arms)),
    );
    const subject: { v: GlslValue; st: GlslState } = evalKept(scrutinee, hint, cx, st);
    const code: { v: GlslValue; st: GlslState } = asCode(
      subject.v,
      cx,
      exprSpan(scrutinee),
      subject.st,
    );
    return evalArms(arms, code.v, sink, cx, code.st);
  }
  if (typeof $match === "object" && $match._tag === "ELetBind" && $match.monad === "Option") {
    const { param, value, body, span: sp } = $match;
    const r: { v: GlslValue; st: GlslState } = evalKept(value, paramHint(param), cx, st);
    const type_: { name: string; zero: string; st: GlslState } = glslType(
      typeAt(cx, sp),
      cx.mod.path,
      sp,
      r.st,
    );
    const none: GlslState = finish(termCode(type_.zero, 0), sink, openBlock(type_.st));
    const bound: { cx: GlslCtx; st: GlslState } = bindParam(
      param,
      fieldCode(r.v, "value"),
      exprSpan(value),
      cx,
      openBlock(none),
    );
    const some: GlslState = evalInto(body, sink, bound.cx, bound.st);
    return addLines(
      ifLines(`!${textOf(r.v)}.some`, none.lines, some.lines),
      closeBlock(type_.st, some),
    );
  }
  if (typeof $match === "object" && $match._tag === "ELoop") {
    const { params, body, span: sp } = $match;
    return evalLoop(params, body, sink, cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "ERecur") {
    const { args } = $match;
    return evalRecur(args, cx, st);
  }
  {
    const r: { st: GlslState; v: GlslValue } = evalCode(e, cx, st);
    return finish(r.v, sink, r.st);
  }
};

const maxCount: number = 32766;
const isCount: (n: number) => boolean = (n: number) => n === floor(n) && n >= 0 && n <= maxCount;
const recursOf: (e: Expr) => Expr[][] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      const { args } = $match;
      return [args];
    }
    case "ELoop": {
      return [] as Expr[][];
    }
    default: {
      return _Array_flatMap(recursOf, children(e));
    }
  }
};
const addsOne = (name: string, e: Expr): boolean => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "add" &&
    $match.args.length === 2 &&
    typeof $match.args[0] === "object" &&
    $match.args[0]._tag === "ERef" &&
    typeof $match.args[1] === "object" &&
    $match.args[1]._tag === "ENum" &&
    $match.args[1].value === 1 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    const {
      args: [{ name: n }],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      args: [
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERef" }>,
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ENum" }>,
      ];
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return n === name;
  }
  return false;
};
const endIn = (name: string, cond: Expr): Option<number> => {
  const $match = cond;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "or" &&
    $match.args.length === 2 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    const {
      args: [a, b],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    const $match$ = endIn(name, a);
    switch ($match$._tag) {
      case "Some": {
        const { value: end_ } = $match$;
        return Some(end_) as Option<number>;
      }
      case "None": {
        return endIn(name, b);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.args.length === 2 &&
    typeof $match.args[0] === "object" &&
    $match.args[0]._tag === "ERef" &&
    typeof $match.args[1] === "object" &&
    $match.args[1]._tag === "ENum" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "op"
  ) {
    const {
      fn: { name: op },
      args: [{ name: n }, { value: end_ }],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      args: [
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERef" }>,
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ENum" }>,
      ];
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    if (n === name && isCount(end_)) {
      return op === "eq" || op === "gte"
        ? (Some(end_) as Option<number>)
        : op === "gt"
          ? (Some(end_ + 1) as Option<number>)
          : (None as Option<number>);
    }
  }
  return None as Option<number>;
};
const endOf = (name: string, body: Expr, cx: GlslCtx, st: GlslState): Option<number> => {
  const $match = unblocked(body);
  if (typeof $match === "object" && $match._tag === "ETernary") {
    const { cond, thenE: done } = $match;
    if (!hasRecur(done)) {
      return endIn(name, cond);
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EMatch" &&
    typeof $match.scrutinee === "object" &&
    $match.scrutinee._tag === "ECall" &&
    $match.scrutinee.args.length === 2 &&
    typeof $match.scrutinee.args[0] === "object" &&
    $match.scrutinee.args[0]._tag === "ERef" &&
    typeof $match.scrutinee.origin === "object" &&
    $match.scrutinee.origin._tag === "None"
  ) {
    const {
      scrutinee: {
        fn,
        args: [{ name: n }, items],
      },
      arms,
    } = $match as Extract<Expr, { _tag: "EMatch" }> & {
      scrutinee: Extract<Extract<Expr, { _tag: "EMatch" }>["scrutinee"], { _tag: "ECall" }> & {
        args: [
          Extract<
            Extract<
              Extract<Expr, { _tag: "EMatch" }>["scrutinee"],
              { _tag: "ECall" }
            >["args"][number],
            { _tag: "ERef" }
          >,
          Extract<
            Extract<Expr, { _tag: "EMatch" }>["scrutinee"],
            { _tag: "ECall" }
          >["args"][number],
        ];
        origin: Extract<
          Extract<Extract<Expr, { _tag: "EMatch" }>["scrutinee"], { _tag: "ECall" }>["origin"],
          { _tag: "None" }
        >;
      };
    };
    if (n === name && _Array_every((a: MatchArm) => isSome(a.pattern) || !hasRecur(a.body), arms)) {
      const $match$ = _tuple(evalExpr$(fn, cx, st).v, evalExpr$(items, cx, st).v);
      if (
        typeof $match$[0] === "object" &&
        $match$[0]._tag === "GlslBuiltin" &&
        $match$[0].name === "Array.get" &&
        $match$[0].gpu === false &&
        typeof $match$[1] === "object" &&
        $match$[1]._tag === "GlslArray"
      ) {
        const [, { size }] = $match$ as [
          Extract<[GlslValue, GlslValue][0], { _tag: "GlslBuiltin" }>,
          Extract<[GlslValue, GlslValue][1], { _tag: "GlslArray" }>,
        ];
        return Some(size) as Option<number>;
      }
      return None as Option<number>;
    }
  }
  return None as Option<number>;
};
const isSome: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "PCtor" && $match.ctor === "Some") {
    return true;
  }
  return false;
};
const counterOf = (
  params: LoopParam[],
  body: Expr,
  cx: GlslCtx,
  st: GlslState,
): Option<GlslCounter> => {
  const recurs: Expr[][] = recursOf(body);
  const inner: string[] = binders(body);
  return _Option_flatMap(
    (c: Option<GlslCounter>) => c,
    _Array_find(
      _Option_isSome,
      _Array_mapIndexed(
        _curry(2, (p: LoopParam, i: number) => {
          const $match = p.init;
          if (typeof $match === "object" && $match._tag === "ENum") {
            const { value: start } = $match;
            if (
              isCount(start) &&
              !_Array_contains(p.name, inner) &&
              _Array_every(
                (args: Expr[]) =>
                  _Option_mapOr(false, (e: Expr) => addsOne(p.name, e), _Array_get(i, args)),
                recurs,
              )
            ) {
              return _Option_flatMap(
                (end_: number) =>
                  start <= end_
                    ? (Some({ name: p.name, start: start, end: end_ }) as Option<GlslCounter>)
                    : (None as Option<GlslCounter>),
                endOf(p.name, body, cx, st),
              );
            }
          }
          return None as Option<GlslCounter>;
        }),
        params,
      ),
    ),
  );
};
const evalLoop = (
  params: LoopParam[],
  body: Expr,
  sink: GlslSink,
  cx: GlslCtx,
  sp: SpanAt,
  st: GlslState,
): GlslState => {
  const counter: Option<GlslCounter> = counterOf(params, body, cx, st);
  const start: { st: GlslState; names: string[]; cx: GlslCtx; head: string; own: string[] } =
    params.reduce(
      (
        acc: { st: GlslState; names: string[]; cx: GlslCtx; head: string; own: string[] },
        p: LoopParam,
      ) => {
        const $match = counter;
        if (typeof $match === "object" && $match._tag === "Some") {
          const { value: c } = $match;
          if (c.name === p.name) {
            const count: { name: string; st: GlslState } = newLocal("count", acc.st);
            const local: { name: string; st: GlslState } = newLocal(p.name, count.st);
            const v: GlslValue = pathCode(local.name, 2);
            return {
              cx: bind(p.name, v, acc.cx),
              names: _push(acc.names, textOf(opCode("add", [v, numberCode(1)]))),
              head: `for (int ${count.name} = ${show(c.start)}; ${count.name} <= ${show(c.end)}; ${count.name}++) {`,
              own: [`float ${local.name} = float(${count.name});`],
              st: local.st,
            };
          }
        }
        {
          const r: { st: GlslState; v: GlslValue } = evalCode(
            p.init,
            { ...cx, hint: p.name },
            acc.st,
          );
          const local: { v: GlslValue; st: GlslState } = declare(
            r.v,
            p.name,
            typeAt(cx, p.nameSpan),
            p.nameSpan,
            cx,
            r.st,
          );
          return {
            ...acc,
            cx: bind(p.name, local.v, acc.cx),
            names: _push(acc.names, textOf(local.v)),
            st: local.st,
          };
        }
      },
      { cx: cx, names: [] as string[], head: "while (true) {", own: [] as string[], st: st },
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
    addLines(
      [start.head, ...indented(concat(start.own, end_.lines)), "}"],
      closeBlock(result.st, end_),
    ),
  );
};
const evalRecur = (args: Expr[], cx: GlslCtx, st: GlslState): GlslState => {
  const r: { st: GlslState; vs: GlslValue[] } = evalCodes(args, cx, st);
  const writes: { name: string; v: GlslValue; sp: SpanAt }[] = _Array_flatMap(
    (i: number) => {
      const $match = _tuple(_Array_get(i, cx.loopVars), _Array_get(i, args), _Array_get(i, r.vs));
      if (
        typeof $match[0] === "object" &&
        $match[0]._tag === "Some" &&
        typeof $match[1] === "object" &&
        $match[1]._tag === "Some" &&
        typeof $match[2] === "object" &&
        $match[2]._tag === "Some"
      ) {
        const [{ value: name }, { value: arg }, { value: v }] = $match as [
          Extract<[Option<string>, Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
          Extract<[Option<string>, Option<Expr>, Option<GlslValue>][1], { _tag: "Some" }>,
          Extract<[Option<string>, Option<Expr>, Option<GlslValue>][2], { _tag: "Some" }>,
        ];
        return textOf(v) === name
          ? ([] as { name: string; v: GlslValue; sp: SpanAt }[])
          : [{ name: name, v: v, sp: exprSpan(arg) }];
      }
      return [] as { name: string; v: GlslValue; sp: SpanAt }[];
    },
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
): GlslState => {
  const $match = arms;
  if ($match.length === 0) {
    return st;
  }
  if ($match.length >= 1) {
    const [arm, ...rest] = $match;
    const t: { conds: GlslValue[]; cx: GlslCtx; st: GlslState } = matchPattern(
      arm.pattern,
      subject,
      cx,
      st,
    );
    const guard: { conds: GlslValue[]; st: GlslState } = evalGuard(arm.guard, t.conds, t.cx, t.st);
    const $match$ = allOf(guard.conds);
    if (typeof $match$ === "object" && $match$._tag === "Some") {
      const { value: cond } = $match$;
      if (!eq(rest, [] as MatchArm[])) {
        const yes: GlslState = evalInto(arm.body, sink, t.cx, openBlock(guard.st));
        const no: GlslState = evalArms(rest, subject, sink, cx, openBlock(yes));
        return addLines(ifLines(textOf(cond), yes.lines, no.lines), closeBlock(guard.st, no));
      }
    }
    return evalInto(arm.body, sink, t.cx, guard.st);
  }
  throw new Error("non-exhaustive match");
};
const evalGuard = (
  guard: Option<Expr>,
  conds: GlslValue[],
  cx: GlslCtx,
  st: GlslState,
): { conds: GlslValue[]; st: GlslState } => {
  const $match = _tuple(guard, allOf(conds));
  if (typeof $match[0] === "object" && $match[0]._tag === "None") {
    return { conds: conds, st: st };
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some"
  ) {
    const [{ value: g }, { value: fits }] = $match as [
      Extract<[Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
      Extract<[Option<Expr>, Option<GlslValue>][1], { _tag: "Some" }>,
    ];
    if (!isPlain(g, cx)) {
      const sp: SpanAt = exprSpan(g);
      const ok: { v: GlslValue; st: GlslState } = declare(
        termCode("false", 0),
        "guard",
        typeAt(cx, sp),
        sp,
        cx,
        st,
      );
      const sink: GlslSink = { to: Some(textOf(ok.v)) as Option<string>, leave: false };
      const test: GlslState = evalInto(g, sink, cx, openBlock(ok.st));
      return {
        conds: [ok.v],
        st: addLines(ifLines(textOf(fits), test.lines, [] as string[]), closeBlock(ok.st, test)),
      };
    }
  }
  if (typeof $match[0] === "object" && $match[0]._tag === "Some") {
    const [{ value: g }] = $match as [
      Extract<[Option<Expr>, Option<GlslValue>][0], { _tag: "Some" }>,
      [Option<Expr>, Option<GlslValue>][1],
    ];
    const r: { st: GlslState; v: GlslValue } = evalCode(g, cx, st);
    return { conds: _Array_append(r.v, conds), st: r.st };
  }
  throw new Error("non-exhaustive match");
};
const matchPattern = (
  p: Pattern,
  v: GlslValue,
  cx: GlslCtx,
  st: GlslState,
): { conds: GlslValue[]; cx: GlslCtx; st: GlslState } => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "PWild") {
    return { conds: [] as GlslValue[], cx: cx, st: st };
  }
  if (typeof $match === "object" && $match._tag === "PBind") {
    const { name } = $match;
    return { conds: [] as GlslValue[], cx: bind(name, v, cx), st: st };
  }
  if (typeof $match === "object" && $match._tag === "PAs") {
    const { pat: inner, name } = $match;
    return matchPattern(inner, v, bind(name, v, cx), st);
  }
  if (typeof $match === "object" && $match._tag === "PLit") {
    const { value: n } = $match;
    return { conds: [opCode("eq", [v, numberCode(n)])], cx: cx, st: st };
  }
  if (typeof $match === "object" && $match._tag === "PBool") {
    const { value: want } = $match;
    return { conds: [want ? v : opCode("not", [v])], cx: cx, st: st };
  }
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    $match.ctor === "None" &&
    $match.args.length === 0 &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "None"
  ) {
    if (!isRedeclared("None", cx)) {
      return { conds: [opCode("not", [fieldCode(v, "some")])], cx: cx, st: st };
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    $match.ctor === "Some" &&
    $match.args.length === 1 &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "None"
  ) {
    const {
      args: [inner],
    } = $match as Extract<Pattern, { _tag: "PCtor" }> & {
      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
    };
    if (!isRedeclared("Some", cx)) {
      const r: { conds: GlslValue[]; cx: GlslCtx; st: GlslState } = matchPattern(
        inner,
        fieldCode(v, "value"),
        cx,
        st,
      );
      return { ...r, conds: [fieldCode(v, "some"), ...r.conds] };
    }
  }
  if (typeof $match === "object" && $match._tag === "PRecord") {
    const { fields } = $match;
    return fields.reduce(
      (acc: { cx: GlslCtx; st: GlslState; conds: GlslValue[] }, f: PatField) => {
        const r: { conds: GlslValue[]; cx: GlslCtx; st: GlslState } = matchPattern(
          f.pat,
          fieldCode(v, fieldName(f.label)),
          acc.cx,
          acc.st,
        );
        return { ...r, conds: _pushAll(acc.conds, r.conds) };
      },
      { conds: [] as GlslValue[], cx: cx, st: st },
    );
  }
  if (typeof $match === "object" && $match._tag === "POr") {
    const { alts, span: sp } = $match;
    return matchAny(alts, v, cx, sp, st);
  }
  if (typeof $match === "object" && $match._tag === "PCtor") {
    const { ctor: name } = $match;
    return noPattern(`the variant '${name}'`, p, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "PStr") {
    return noPattern("a string", p, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "PUnit") {
    return noPattern("the value ()", p, cx, st);
  }
  if (typeof $match === "object" && $match._tag === "PTuple") {
    return noPattern("a tuple", p, cx, st);
  }
  return noPattern("a pattern of an array or a List", p, cx, st);
};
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
): { conds: GlslValue[]; cx: GlslCtx; st: GlslState } => {
  const $match = alts;
  if ($match.length === 0) {
    return { conds: [] as GlslValue[], cx: cx, st: st };
  }
  if ($match.length === 1) {
    const [only] = $match;
    return matchPattern(only, v, cx, st);
  }
  if ($match.length >= 1) {
    const [first, ...rest] = $match;
    const a: { conds: GlslValue[]; cx: GlslCtx; st: GlslState } = matchPattern(first, v, cx, st);
    const b: { conds: GlslValue[]; cx: GlslCtx; st: GlslState } = matchAny(rest, v, cx, sp, a.st);
    const placeOf: (a: string, b: Map<string, GlslValue>) => string = (name, env) =>
      textOf(_Map_getOr(GlslBad as GlslValue, name, env));
    const moved: Option<string> = _Array_find(
      (name: string) => placeOf(name, a.cx.env) !== placeOf(name, b.cx.env),
      patBinds(first),
    );
    const $match$ = _tuple(allOf(a.conds), allOf(b.conds), moved);
    if (typeof $match$[2] === "object" && $match$[2]._tag === "Some") {
      const [, , { value: name }] = $match$ as [
        [Option<GlslValue>, Option<GlslValue>, Option<string>][0],
        [Option<GlslValue>, Option<GlslValue>, Option<string>][1],
        Extract<[Option<GlslValue>, Option<GlslValue>, Option<string>][2], { _tag: "Some" }>,
      ];
      return noPattern(
        `a pattern that takes '${name}' from two places`,
        Ast.POr(alts, sp),
        cx,
        b.st,
      );
    }
    if (
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "Some" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "Some"
    ) {
      const [{ value: ca }, { value: cb }] = $match$ as [
        Extract<[Option<GlslValue>, Option<GlslValue>, Option<string>][0], { _tag: "Some" }>,
        Extract<[Option<GlslValue>, Option<GlslValue>, Option<string>][1], { _tag: "Some" }>,
        [Option<GlslValue>, Option<GlslValue>, Option<string>][2],
      ];
      return { conds: [opCode("or", [ca, cb])], cx: a.cx, st: b.st };
    }
    return { conds: [] as GlslValue[], cx: a.cx, st: b.st };
  }
  throw new Error("non-exhaustive match");
};
