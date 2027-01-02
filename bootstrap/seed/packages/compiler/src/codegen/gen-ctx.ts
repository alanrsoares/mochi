import type { Ctor, Expr, Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { TSt } from "../infer/scc";
import type { CtorFactoryTs, EqField, GenOpts, ParamAnnots } from "./gen-opts";

/**
 * Everything threaded through the generators: the `GenOpts` knobs, flattened,
 * plus the ctor field-key registry, the namespace runtime table, and the
 * value-reference set. Declared and annotated at every `ctx` parameter for the
 * reason scc.mochi pins `TSt` (ADR 0044) — each generator generalizes the
 * record's open tail on its own, so the emitted TS reprinted the whole shape
 * once per function instead of naming it. `helperDefs` holds the definitions that
 * the JS backend inlines, and is empty when the helpers come from an import or
 * from the caller.
 */
export type GCtx = {
  keys: Map<string, string[]>;
  customCtorKeys: Map<string, string[]>;
  ns: Map<string, Map<string, string>>;
  annotateLet: Option<(a: string, b: Expr) => Option<string>>;
  annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
  annotateExtern: Option<(a: string) => Option<string>>;
  annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
  annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
  annotateEmpty: Option<(a: Expr) => Option<string>>;
  annotateLetin: Option<(a: SpanAt) => Option<string>>;
  annotateBind: Option<(a: SpanAt) => Option<string>>;
  annotateUnion: Option<(a: SpanAt, b: Expr) => Option<string>>;
  annotateCall: Option<(a: Expr) => Option<string>>;
  annotatePartial: Option<(a: Expr) => Option<string>>;
  annotateArgs: Option<(a: Expr) => Option<string>>;
  guardBaseType: Option<(a: Expr) => Option<string>>;
  hiddenTags: Option<(a: Expr) => boolean>;
  listBuffer: Option<(a: Expr) => Option<string>>;
  flattenPipe: boolean;
  tupleHelper: boolean;
  preserveInfix: boolean;
  preserveJsx: boolean;
  primOperand: Option<(a: Expr) => boolean>;
  unionOperand: Option<(a: Expr) => boolean>;
  recordOperand: Option<(a: Expr) => Option<EqField[]>>;
  nativeKeys: Option<(a: Expr) => Option<string>>;
  fnResult: Option<(a: SpanAt) => boolean>;
  moduleExt: string;
  rawNames: Map<string, string>;
  rawArity: Map<string, number>;
  arity: Map<string, number>;
  givesUnary: Set<string>;
  bareFns: Set<number>;
  bareCallees: Set<number>;
  valueRefs: Set<string>;
  publicRefs: Set<string>;
  userNames: Set<string>;
  localBinders: Set<string>;
  opAliases: Map<string, string>;
  jsxAlias: Option<string>;
  helperDefs: Map<string, string>;
  docs: boolean;
};

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  _Map_has,
  _Set_has,
  _Str_length,
  _Str_slice,
  _curry,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Hooks from "./gen-opts";

/**
 * Apply a one-argument `Option<fn>` hook, flattening "no hook" and "hook
 * declined" into the same `None` — TS's `ctx.hook?.(x) ?? null`.
 */
export const hook1: <A, B>(h: Option<(a: A) => Option<B>>, x: A) => Option<B> = _curry(
  2,
  <A, B>(h: Option<(a: A) => Option<B>>, x: A) => {
    const $match = h;
    switch ($match._tag) {
      case "None": {
        return None;
      }
      case "Some": {
        const { value: f } = $match;
        return f(x);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * `hook1` for the two-argument hooks.
 */
export const hook2: <A, B, C>(h: Option<(a: A, b: B) => Option<C>>, x: A, y: B) => Option<C> =
  _curry(3, <A, B, C>(h: Option<(a: A, b: B) => Option<C>>, x: A, y: B) => {
    const $match = h;
    switch ($match._tag) {
      case "None": {
        return None;
      }
      case "Some": {
        const { value: f } = $match;
        return f(x, y);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
const hostName$ = (ctx: GCtx, name: string): string =>
  _Set_has(name, ctx.userNames) ? `globalThis.${name}` : name;
/**
 * A global of the JavaScript host in the emitted code. A module may bind the
 * same name, for example as a constructor of `type Json = Number(number) | …`.
 */
export const hostName: _Curry<[ctx: GCtx, name: string], string> = _curry(2, hostName$);
const newOf$ = (ctx: GCtx, text: string): string =>
  `new ${hostName$(ctx, _Str_slice(0, 3, text))}${_Str_slice(3, _Str_length(text), text)}`;
/**
 * `new` before `text`, which is a `Set` or `Map` type.
 */
export const newOf: _Curry<[ctx: GCtx, text: string], string> = _curry(2, newOf$);
const throwError$ = (ctx: GCtx, message: string): string =>
  `throw new ${hostName$(ctx, "Error")}("${message}");`;
/**
 * `throw new Error("…")`, as a statement.
 */
export const throwError: _Curry<[ctx: GCtx, message: string], string> = _curry(2, throwError$);
const tempName$ = (ctx: GCtx, name: string): string =>
  _Set_has(name, ctx.userNames) || _Set_has(name, ctx.valueRefs) || _Map_has(name, ctx.helperDefs)
    ? tempName$(ctx, `${name}$`)
    : name;
export const tempName: _Curry<[ctx: GCtx, name: string], string> = _curry(2, tempName$);
