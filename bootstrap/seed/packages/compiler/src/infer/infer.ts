import type { LocTok, Tok } from "../lexer/lexer";
import type {
  AliasField,
  CtorField,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { Row, SpanAt, St, Ty, TypeAt } from "./types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { AliasInfo, Scheme, VarSets } from "./schemes";
import type { PErr } from "../parser/parser";
import type { TSt } from "./scc";

export type Suggestion = { title: string; start: number; end: number; replaceWith: string };
export type IErr = {
  message: string;
  start: number;
  end: number;
  help: Option<string>;
  suggestions: Suggestion[];
};
/**
 * A group member that failed to type: its diagnostic, and the state the rest
 * of the group resumes from. src/infer.ts mutates its substitution in place,
 * so whatever a member solved before failing stays solved; carrying the
 * state back is the same thing, done functionally.
 */
export type MemberErr = { err: IErr; st: St };
export type QualScope = { aliases: Map<string, AliasInfo> };
/**
 * The API an `inferCall` plugin hook is handed (ADR 0011 6).
 */
export type InferApi = {
  inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
  unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
};
/**
 * A located token as the PARSE hook sees it. Inference never inspects one, so
 * `tok` stays a type parameter — that keeps the record nameable here without
 * importing parser.mochi (which declares the real `Tok`) just to spell it.
 * Structural, so it still unifies with the parser's own `LocTok`.
 */
export type HookTok<A> = { tok: A; start: number; end: number; doc: Option<string> };
/**
 * Parse-hook failure. Not `IErr`: parse has no help or suggestions, and an
 * inline record is not a legal type argument here.
 */
export type HookErr = { message: string; start: number; end: number };
/**
 * What a `bindingType` hook renders with (ADR 0055): the TS text of a type,
 * and the record alias a closed row prints as, if the module declared one.
 */
export type TsApi = { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> };
/**
 * A plugin as every pass sees it (ADR 0011, 0109). `format` rewrites a node
 * before the printer lays it out; `formatDoc` lays a node out itself, for sugar
 * no node can spell (JSX, ADR 0112); `dtsBinding` supplies a binding's `.d.ts`
 * type text from its name, value, and inferred type. The parse hook is written INLINE rather than
 * behind its own alias: a parameterized alias whose body is an arrow emits as
 * an opaque brand, not a transparent type.
 */
export type Plugin<A> = {
  name: string;
  parse: Option<
    (
      a: { tok: A; start: number; end: number; doc: Option<string> }[],
      b: number,
      c: (
        a: { tok: A; start: number; end: number; doc: Option<string> }[],
        b: number,
      ) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>
  >;
  inferCall: Option<
    (a: Expr, b: Expr[], c: Option<string>, d: St, e: InferApi) => Result<Option<[Ty, St]>, IErr>
  >;
  format: Option<(a: Expr) => Option<Expr>>;
  formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
  dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
  bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
};
/**
 * `Plugin` at the lexer's token type: the list a host hands the compile and
 * module drivers (ADR 0109). Spelled out rather than `Plugin<Lexer.Tok>`
 * because only a parameterless alias folds to its name in the TS backend.
 */
export type HostPlugin = {
  name: string;
  parse: Option<
    (
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>
  >;
  inferCall: Option<
    (a: Expr, b: Expr[], c: Option<string>, d: St, e: InferApi) => Result<Option<[Ty, St]>, IErr>
  >;
  format: Option<(a: Expr) => Option<Expr>>;
  formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
  dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
  bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
};
/**
 * The context threaded through Algorithm W. Declared and annotated at every
 * `ctx` parameter for the same reason scc.mochi pins `TSt` (ADR 0044): each
 * reader generalizes the record's open tail on its own, so the emitted TS
 * reprinted `{ ns: Map<string, Map<string, { ty; rvars; vars } & C>>; ... }`
 * once per function instead of naming it.
 */
export type Ctx<A> = {
  env: Map<string, Scheme>;
  open: boolean;
  ns: Map<string, Map<string, Scheme>>;
  aliasMap: Map<string, AliasInfo>;
  plugins: {
    name: string;
    parse: Option<
      (
        a: { tok: A; start: number; end: number; doc: Option<string> }[],
        b: number,
        c: (
          a: { tok: A; start: number; end: number; doc: Option<string> }[],
          b: number,
        ) => Result<[Expr, number], PErr>,
      ) => Result<Option<[Expr, number]>, PErr>
    >;
    inferCall: Option<
      (a: Expr, b: Expr[], c: Option<string>, d: St, e: InferApi) => Result<Option<[Ty, St]>, IErr>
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
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Map_delete,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Option_map,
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
  _Set_size,
  _Set_toArray,
  _Str_length,
  _Str_replace,
  _Str_split,
  _Str_startsWith,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pDel,
  _pDrop,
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
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import {
  TyVar,
  TyCon,
  TyFn,
  TyRecord,
  RowEmpty,
  RowVar,
  RowExtend,
  tCon,
  tArrow,
  tRecord,
  tTuple,
  tUnit,
  tLit,
  rVar,
  rExtend,
  rField,
  showType,
  mkSt,
  recordAt,
  recordBinder,
  noteLet,
  noteUse,
  freshVar,
  freshRowVar,
  resolve,
  zonk,
  recordedTypes,
  unify,
  fits,
  lazyListMsg,
} from "./types";
import * as Ast from "../ast/ast";
import * as Layout from "../doc/doc";
import * as Fmt from "../format/format-api";
import { localBinderNames } from "./local-names";
import { closestName } from "../errors/suggest";
import * as Types from "./types";
import * as Lexer from "../lexer/lexer";
import {
  inferCallHooksOf,
  resolvePluginsDefault,
  runInferCallHooks,
} from "../extensions/extensions";
import { builtinDeclsFor } from "../ast/ctors";
import {
  mono,
  tNumber,
  tBool,
  tString,
  generalize,
  generalizeOver,
  instantiate,
  typeExprToType,
  ctorScheme,
  variantArm,
  freeInType,
  widenLits,
} from "./schemes";
import * as Schemes from "./schemes";
import { stronglyConnected } from "./scc";
/**
 * Exported for the TS backend: hooks look node types up by span.
 */
export const exprSpan: (e: Expr) => SpanAt = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { span: sp } = $match;
      return sp;
    }
    case "EUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "EBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "EStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERef": {
      const { span: sp } = $match;
      return sp;
    }
    case "ECall": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELambda": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetIn": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELetBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "EPipe": {
      const { span: sp } = $match;
      return sp;
    }
    case "EDo": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETernary": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMatch": {
      const { span: sp } = $match;
      return sp;
    }
    case "ELoop": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecur": {
      const { span: sp } = $match;
      return sp;
    }
    case "ERecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "EField": {
      const { span: sp } = $match;
      return sp;
    }
    case "ETuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "EArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "EList": {
      const { span: sp } = $match;
      return sp;
    }
    case "ESet": {
      const { span: sp } = $match;
      return sp;
    }
    case "EMap": {
      const { span: sp } = $match;
      return sp;
    }
    case "EInterp": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const patSpan: (p: Pattern) => SpanAt = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};

const noSuggestions: Suggestion[] = [] as Suggestion[];

const noErrs: IErr[] = [] as IErr[];
const annotSpan: (t: TypeExpr) => SpanAt = (t: TypeExpr) => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyArrow": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyApp": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyList": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyQual": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "TyUnion": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const typeErr = (msg: string, sp: SpanAt): IErr => ({
  message: msg,
  start: sp.start,
  end: sp.end,
  help: None as Option<string>,
  suggestions: noSuggestions,
});
const typeErrHelp = (msg: string, sp: SpanAt, help: string): IErr => ({
  message: msg,
  start: sp.start,
  end: sp.end,
  help: Some(help) as Option<string>,
  suggestions: noSuggestions,
});
const typeErrSuggest = (msg: string, sp: SpanAt, help: string, hint: string): IErr => ({
  message: msg,
  start: sp.start,
  end: sp.end,
  help: Some(help) as Option<string>,
  suggestions: [
    { title: `Did you mean '${hint}'?`, start: sp.start, end: sp.end, replaceWith: hint },
  ],
});
const lastSeg: (name: string) => string = (name: string) => {
  const parts: string[] = _Str_split(".", name);
  return _Option_unwrapOr(name, _Array_get(length(parts) - 1, parts));
};
const aliasRowFrom: <A>(
  fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & A)[],
  aliases: Map<string, AliasInfo>,
  i: number,
) => Row = _curry(
  3,
  <A>(
    fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & A)[],
    aliases: Map<string, AliasInfo>,
    i: number,
  ) =>
    _Option_match(
      _Array_get(i, fields),
      () => RowEmpty as Row,
      (f) =>
        (([t, _vars, _st]: [Ty, Map<string, Ty>, St]) =>
          rField(f.name, t, aliasRowFrom(fields, aliases, i + 1), f.optional))(
          typeExprToType(
            f.fieldType,
            new Map<string, Ty>(),
            mkSt(0),
            aliases,
            _Set_fromArray([] as string[]),
          ),
        ),
    ),
);
const shownOfAlias: <A, B, C, D>(
  info: {
    params: A[];
    expr: Option<B>;
    fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & C)[];
  } & D,
  aliases: Map<string, AliasInfo>,
) => Option<string> = _curry(
  2,
  <A, B, C, D>(
    info: {
      params: A[];
      expr: Option<B>;
      fields: ({ fieldType: TypeExpr; name: string; optional: boolean } & C)[];
    } & D,
    aliases: Map<string, AliasInfo>,
  ) =>
    length(info.params) !== 0
      ? (None as Option<string>)
      : _Option_match(
          info.expr,
          () =>
            length(info.fields) === 0
              ? (None as Option<string>)
              : (Some(showType(tRecord(aliasRowFrom(info.fields, aliases, 0)))) as Option<string>),
          () => None as Option<string>,
        ),
);
const longerPrint: <A, B>(p: { shown: string } & A, q: { shown: string } & B) => boolean = _curry(
  2,
  <A, B>(p: { shown: string } & A, q: { shown: string } & B) =>
    _Str_length(p.shown) >= _Str_length(q.shown),
);
const insertPrint: <A>(
  p: { shown: string } & A,
  xs: ({ shown: string } & A)[],
) => ({ shown: string } & A)[] = _curry(
  2,
  <A>(p: { shown: string } & A, xs: ({ shown: string } & A)[]) =>
    ((_v) =>
      _v.length === 0
        ? [p]
        : _v.length >= 1
          ? (([q, ...rest]) =>
              longerPrint(p, q) ? _Array_prepend(p, xs) : _Array_prepend(q, insertPrint(p, rest)))(
              _v,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(xs),
);
const printsFrom = (
  keys: string[],
  aliases: Map<string, AliasInfo>,
  i: number,
  acc: { shown: string; name: string }[],
): { shown: string; name: string }[] => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, keys);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: key } = $loopMatch;
        {
          const $loopMatch = _Map_get(key, aliases);
          if ($loopMatch._tag === "None") {
            const $recur0 = keys;
            const $recur1 = aliases;
            const $recur2 = i + 1;
            const $recur3 = acc;
            keys = $recur0;
            aliases = $recur1;
            i = $recur2;
            acc = $recur3;
            continue;
          }
          if ($loopMatch._tag === "Some") {
            const { value: info } = $loopMatch;
            {
              const $loopMatch = shownOfAlias(info, aliases);
              if ($loopMatch._tag === "None") {
                const $recur0 = keys;
                const $recur1 = aliases;
                const $recur2 = i + 1;
                const $recur3 = acc;
                keys = $recur0;
                aliases = $recur1;
                i = $recur2;
                acc = $recur3;
                continue;
              }
              if ($loopMatch._tag === "Some") {
                const { value: shown } = $loopMatch;
                const $recur0 = keys;
                const $recur1 = aliases;
                const $recur2 = i + 1;
                const $recur3 = insertPrint({ shown: shown, name: lastSeg(key) }, acc);
                keys = $recur0;
                aliases = $recur1;
                i = $recur2;
                acc = $recur3;
                continue;
              }
              throw new Error("non-exhaustive match");
            }
          }
          throw new Error("non-exhaustive match");
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const applyPrints: <A>(
  msg: string,
  prints: ({ shown: string; name: string } & A)[],
  i: number,
) => string = _curry(
  3,
  <A>(msg: string, prints: ({ shown: string; name: string } & A)[], i: number) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, prints);
        if ($loopMatch._tag === "None") {
          return msg;
        }
        if ($loopMatch._tag === "Some") {
          const { value: p } = $loopMatch;
          const $recur0 = _Str_replace(p.shown, p.name, msg);
          const $recur1 = prints;
          const $recur2 = i + 1;
          msg = $recur0;
          prints = $recur1;
          i = $recur2;
          continue;
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const nameAliases = (msg: string, aliases: Map<string, AliasInfo>): string =>
  applyPrints(
    msg,
    printsFrom(_Map_keys(aliases), aliases, 0, [] as { shown: string; name: string }[]),
    0,
  );
const u = (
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
  left: Ty,
  right: Ty,
  st: St,
  sp: SpanAt,
): Result<St, IErr> =>
  _Result_match(
    unify(left, right, st),
    (e) =>
      e.message === lazyListMsg
        ? (Err(typeErrHelp(e.message, sp, "force it first with `List.toArray`")) as Result<
            St,
            IErr
          >)
        : (Err(typeErr(nameAliases(e.message, ctx.aliasMap), sp)) as Result<St, IErr>),
    (newSt) => Ok(newSt) as Result<St, IErr>,
  );
/**
 * `actual` may be used as `expected` (ADR 0098 optional fields).
 */
const checkFits = (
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
  actual: Ty,
  expected: Ty,
  st: St,
  sp: SpanAt,
): Result<St, IErr> =>
  _Result_match(
    fits(actual, expected, st),
    (e) => Err(typeErr(nameAliases(e.message, ctx.aliasMap), sp)) as Result<St, IErr>,
    (newSt) => Ok(newSt) as Result<St, IErr>,
  );
const bindParamNamesFrom: <A>(
  names: A[],
  env: Map<A, Scheme>,
  st: St,
) => [Ty[], Map<A, Scheme>, St] = _curry(3, <A>(names: A[], env: Map<A, Scheme>, st: St) =>
  ((_v) =>
    _v.length === 0
      ? _tuple([] as Ty[], env, st)
      : _v.length >= 1
        ? (([n, ...rest]) =>
            (([t, st1]: [Ty, St]) =>
              (([restTs, env2, st2]: [Ty[], Map<A, Scheme>, St]) =>
                _tuple(_Array_prepend(t, restTs), env2, st2))(
                bindParamNamesFrom(rest, _Map_set(n, mono(t), env), st1),
              ))(freshVar(st)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(names),
);
const bindParamFieldsFrom = (
  fields: string[],
  env: Map<string, Scheme>,
  row: Row,
  st: St,
): [Row, Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(row, env, st)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            (([ft, st1]: [Ty, St]) =>
              bindParamFieldsFrom(rest, _Map_set(f, mono(ft), env), rExtend(f, ft, row), st1))(
              freshVar(st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const recordParamNamesFrom = (
  names: string[],
  spans: SpanAt[],
  types: Ty[],
  i: number,
  st: St,
): St =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some" && _v[2]._tag === "Some"
      ? (([{ value: n }, { value: sp }, { value: t }]) =>
          recordParamNamesFrom(
            names,
            spans,
            types,
            i + 1,
            recordBinder(sp, t, "parameter", n, None as Option<string>, st),
          ))(
          _v as [
            Extract<[Option<string>, Option<SpanAt>, Option<Ty>][0], { _tag: "Some" }>,
            Extract<[Option<string>, Option<SpanAt>, Option<Ty>][1], { _tag: "Some" }>,
            Extract<[Option<string>, Option<SpanAt>, Option<Ty>][2], { _tag: "Some" }>,
          ],
        )
      : st)(_tuple(_Array_get(i, names), _Array_get(i, spans), _Array_get(i, types)));
const envTypesOf: <A, B, C>(names: A[], env: Map<A, { ty: B } & C>) => B[] = _curry(
  2,
  <A, B, C>(names: A[], env: Map<A, { ty: B } & C>) =>
    _Array_flatMap(
      (n: A) =>
        _Option_match(
          _Map_get(n, env),
          () => [] as B[],
          (sc) => [sc.ty],
        ),
      names,
    ),
);
const bindParam = (
  p: LamParam,
  env: Map<string, Scheme>,
  st: St,
): [Ty, Map<string, Scheme>, St] => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      return (([t, env1, st1]: [Ty, Map<string, Scheme>, St]) => {
        const $match$ = inner;
        switch ($match$._tag) {
          case "LPTuple": {
            const { names } = $match$;
            const elems: Ty[] = ((_v) =>
              _v._tag === "TyCon" ? (({ args: ts }) => ts)(_v) : ([] as Ty[]))(t);
            return _tuple(t, env1, recordParamNamesFrom(names, spans, elems, 0, st1));
          }
          case "LPRecord": {
            const { fields } = $match$;
            return _tuple(
              t,
              env1,
              recordParamNamesFrom(fields, spans, envTypesOf(fields, env1), 0, st1),
            );
          }
          default: {
            return _tuple(t, env1, st1);
          }
        }
      })(bindParam(inner, env, st));
    }
    case "LPName": {
      const { name } = $match;
      return (([t, st1]: [Ty, St]) => _tuple(t, _Map_set(name, mono(t), env), st1))(freshVar(st));
    }
    case "LPTuple": {
      const { names } = $match;
      return (([elems, env1, st1]: [Ty[], Map<string, Scheme>, St]) =>
        _tuple(tTuple(elems), env1, st1))(bindParamNamesFrom(names, env, st));
    }
    case "LPRecord": {
      const { fields } = $match;
      return (([rowBase, st1]: [Row, St]) =>
        (([row, env1, st2]: [Row, Map<string, Scheme>, St]) => _tuple(tRecord(row), env1, st2))(
          bindParamFieldsFrom(fields, env, rowBase, st1),
        ))(freshRowVar(st));
    }
    case "LPLabeled": {
      const { name } = $match;
      return (([t, st1]: [Ty, St]) => _tuple(t, _Map_set(name, mono(t), env), st1))(freshVar(st));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const bindParamsFrom = (
  params: LamParam[],
  env: Map<string, Scheme>,
  st: St,
): [Ty[], Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple([] as Ty[], env, st)
      : _v.length >= 1
        ? (([p, ...rest]) =>
            (([t, env1, st1]: [Ty, Map<string, Scheme>, St]) =>
              (([restTs, env2, st2]: [Ty[], Map<string, Scheme>, St]) =>
                _tuple(_Array_prepend(t, restTs), env2, st2))(bindParamsFrom(rest, env1, st1)))(
              bindParam(p, env, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const constrainParamAnnotsFrom = (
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
  params: LamParam[],
  paramTypes: Ty[],
  vars: Map<string, Ty>,
  st: St,
): Result<[Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(vars, st)) as Result<[Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([param, ...rest]) =>
            ((_v) =>
              _v.length === 0
                ? (Ok(_tuple(vars, st)) as Result<[Map<string, Ty>, St], IErr>)
                : _v.length >= 1
                  ? (([paramT, ...restTypes]) =>
                      ((_v) =>
                        _v._tag === "LPSpanned" &&
                        _v.param._tag === "LPName" &&
                        _v.param.annot._tag === "Some"
                          ? (({
                              param: {
                                annot: { value: te },
                              },
                            }) =>
                              (([annotT, vars1, st1]: [Ty, Map<string, Ty>, St]) =>
                                _Result_flatMap(
                                  (st2) =>
                                    constrainParamAnnotsFrom(ctx, rest, restTypes, vars1, st2),
                                  checkFits(ctx, paramT, annotT, st1, annotSpan(te)),
                                ))(
                                typeExprToType(
                                  te,
                                  vars,
                                  st,
                                  ctx.aliasMap,
                                  _Set_fromArray([] as string[]),
                                ),
                              ))(
                              _v as Extract<LamParam, { _tag: "LPSpanned" }> & {
                                param: Extract<
                                  Extract<LamParam, { _tag: "LPSpanned" }>["param"],
                                  { _tag: "LPName" }
                                > & {
                                  annot: Extract<
                                    Extract<
                                      Extract<LamParam, { _tag: "LPSpanned" }>["param"],
                                      { _tag: "LPName" }
                                    >["annot"],
                                    { _tag: "Some" }
                                  >;
                                };
                              },
                            )
                          : constrainParamAnnotsFrom(ctx, rest, restTypes, vars, st))(param))(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(paramTypes))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const arrowChain = (paramTypes: Ty[], resultT: Ty): Ty =>
  ((_v) =>
    _v.length === 0
      ? tArrow(tUnit, resultT)
      : _v.length === 1
        ? (([p]) => tArrow(p, resultT))(_v)
        : _v.length >= 1
          ? (([p, ...rest]) => tArrow(p, arrowChain(rest, resultT)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(paramTypes);
const ctxWithEnv: <B>(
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
  env: B,
) => {
  env: B;
  open: boolean;
  ns: Map<string, Map<string, Scheme>>;
  aliasMap: Map<string, AliasInfo>;
  plugins: HostPlugin[];
  ops: Map<string, Scheme>;
  loopStack: Ty[][];
  letOwner: Map<string, SpanAt>;
  localNames: Set<string>;
  scopeNames: string[];
} = _curry(
  2,
  <B>(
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
    env: B,
  ) => ({
    env: env,
    open: ctx.open,
    ns: ctx.ns,
    aliasMap: ctx.aliasMap,
    plugins: ctx.plugins,
    ops: ctx.ops,
    loopStack: ctx.loopStack,
    letOwner: ctx.letOwner,
    localNames: ctx.localNames,
    scopeNames: ctx.scopeNames,
  }),
);
const ctxWithGroup: <B>(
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
  env: B,
  names: string[],
) => {
  env: B;
  open: boolean;
  ns: Map<string, Map<string, Scheme>>;
  aliasMap: Map<string, AliasInfo>;
  plugins: HostPlugin[];
  ops: Map<string, Scheme>;
  loopStack: Ty[][];
  letOwner: Map<string, SpanAt>;
  localNames: Set<string>;
  scopeNames: string[];
} = _curry(
  3,
  <B>(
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
    env: B,
    names: string[],
  ) => ({
    env: env,
    open: ctx.open,
    ns: ctx.ns,
    aliasMap: ctx.aliasMap,
    plugins: ctx.plugins,
    ops: ctx.ops,
    loopStack: ctx.loopStack,
    letOwner: ctx.letOwner,
    localNames: ctx.localNames,
    scopeNames: _Array_concat(names, ctx.scopeNames),
  }),
);
const ctxWithLets: <B, C>(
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
  env: B,
  letOwner: C,
) => {
  env: B;
  open: boolean;
  ns: Map<string, Map<string, Scheme>>;
  aliasMap: Map<string, AliasInfo>;
  plugins: HostPlugin[];
  ops: Map<string, Scheme>;
  loopStack: Ty[][];
  letOwner: C;
  localNames: Set<string>;
  scopeNames: string[];
} = _curry(
  3,
  <B, C>(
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
    env: B,
    letOwner: C,
  ) => ({
    env: env,
    open: ctx.open,
    ns: ctx.ns,
    aliasMap: ctx.aliasMap,
    plugins: ctx.plugins,
    ops: ctx.ops,
    loopStack: ctx.loopStack,
    letOwner: letOwner,
    localNames: ctx.localNames,
    scopeNames: ctx.scopeNames,
  }),
);
const ctxWithLoop: <B, C>(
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
  env: B,
  frame: Ty[],
  letOwner: C,
) => {
  env: B;
  open: boolean;
  ns: Map<string, Map<string, Scheme>>;
  aliasMap: Map<string, AliasInfo>;
  plugins: HostPlugin[];
  ops: Map<string, Scheme>;
  loopStack: Ty[][];
  letOwner: C;
  localNames: Set<string>;
  scopeNames: string[];
} = _curry(
  4,
  <B, C>(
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
    env: B,
    frame: Ty[],
    letOwner: C,
  ) => ({
    env: env,
    open: ctx.open,
    ns: ctx.ns,
    aliasMap: ctx.aliasMap,
    plugins: ctx.plugins,
    ops: ctx.ops,
    loopStack: _Array_prepend(frame, ctx.loopStack),
    letOwner: letOwner,
    localNames: ctx.localNames,
    scopeNames: ctx.scopeNames,
  }),
);
const inferLoopParamsFrom = (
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
  params: LoopParam[],
  i: number,
  envAcc: Map<string, Scheme>,
  frameAcc: Ty[],
  ownerAcc: Map<string, SpanAt>,
  st: St,
): Result<[Ty[], Map<string, Scheme>, Map<string, SpanAt>, St], IErr> =>
  _Option_match(
    _Array_get(i, params),
    () =>
      Ok(_tuple(frameAcc, envAcc, ownerAcc, st)) as Result<
        [Ty[], Map<string, Scheme>, Map<string, SpanAt>, St],
        IErr
      >,
    (p) =>
      _Result_flatMap(
        ([t, st1]) =>
          ((sp: SpanAt) =>
            inferLoopParamsFrom(
              ctx,
              params,
              i + 1,
              _Map_set(p.name, mono(t), envAcc),
              _Array_append(t, frameAcc),
              _Map_set(p.name, sp, ownerAcc),
              noteLet(sp, recordBinder(p.nameSpan, t, "let", p.name, None as Option<string>, st1)),
            ))(exprSpan(p.init)),
        inferExpr(ctx, p.init, st),
      ),
  );
const unifyRecurArgsFrom = (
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
  args: Expr[],
  frame: Ty[],
  i: number,
  st: St,
): Result<St, IErr> =>
  _Option_match(
    _Array_get(i, args),
    () => Ok(st) as Result<St, IErr>,
    (a) =>
      _Result_flatMap(
        ([at, st1]) =>
          _Option_match(
            _Array_get(i, frame),
            () => unifyRecurArgsFrom(ctx, args, frame, i + 1, st1),
            (pt) =>
              _Result_flatMap(
                (st2) => unifyRecurArgsFrom(ctx, args, frame, i + 1, st2),
                u(ctx, at, pt, st1, exprSpan(a)),
              ),
          ),
        inferExpr(ctx, a, st),
      ),
  );
const inferRecur = (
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
  args: Expr[],
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Err(typeErr("'recur' is only legal inside a loop body", sp)) as Result<[Ty, St], IErr>)
      : _v.length >= 1
        ? (([frame]) =>
            _Result_flatMap(
              (st1) =>
                (([t, st2]: [Ty, St]) => Ok(_tuple(t, st2)) as Result<[Ty, St], IErr>)(
                  freshVar(st1),
                ),
              unifyRecurArgsFrom(ctx, args, frame, 0, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(ctx.loopStack);
const rowHasOptional: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional || rowHasOptional(rest);
    }
    default: {
      return false;
    }
  }
};
const domainNeedsFits = (t: Ty, st: St): boolean => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowHasOptional(row);
    }
    default: {
      return false;
    }
  }
};
/**
 * True when every known field is optional. This is what makes `f()` legal:
 * the nullary call applies `{}`, which only `fits` an all-optional domain.
 */
const rowAllOptional: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { optional, rest } = $match;
      return optional && rowAllOptional(rest);
    }
    default: {
      return true;
    }
  }
};
const domainIsOmittableRecord = (t: Ty, st: St): boolean => {
  const $match = zonk(t, st);
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return rowAllOptional(row);
    }
    default: {
      return false;
    }
  }
};
const isLabeledParam: (p: LamParam) => boolean = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPLabeled") {
        return true;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return false;
    }
  }
};
const splitLamParams = (
  params: LamParam[],
  positional: LamParam[],
  labeled: LamParam[],
): [LamParam[], LamParam[]] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(positional, labeled)
      : _v.length >= 1
        ? (([p, ...rest]) =>
            isLabeledParam(p)
              ? splitLamParams(rest, positional, _Array_append(p, labeled))
              : splitLamParams(rest, _Array_append(p, positional), labeled))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
/**
 * One pass per label, threading `st` but NOT `env`: a default is inferred in
 * the positional-only scope, so one label's default cannot read another's.
 */
const labFieldsFrom = (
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
  labs: LamParam[],
  env: Map<string, Scheme>,
  vars: Map<string, Ty>,
  st: St,
): Result<[{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(
          _tuple([] as { name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], st),
        ) as Result<
          [{ name: string; fieldType: Ty; omittable: boolean; bodyType: Ty }[], St],
          IErr
        >)
      : _v.length >= 1
        ? (([lab, ...rest]) =>
            ((_v) =>
              _v._tag === "LPSpanned"
                ? (({ param: inner }) => labFieldsFrom(ctx, [inner, ...rest], env, vars, st))(_v)
                : _v._tag === "LPLabeled"
                  ? (({ name, annot, optional, defaultValue }) =>
                      (([fieldT, vars1, st1]: [Ty, Map<string, Ty>, St]) =>
                        _Result_flatMap(
                          ([fieldT1, st2]) =>
                            ((bodyT: Ty) =>
                              ((omittable: boolean) =>
                                _Result_flatMap(
                                  ([fields, stN]) =>
                                    Ok(
                                      _tuple(
                                        _Array_prepend(
                                          {
                                            name: name,
                                            fieldType: fieldT1,
                                            omittable: omittable,
                                            bodyType: bodyT,
                                          },
                                          fields,
                                        ),
                                        stN,
                                      ),
                                    ) as Result<
                                      [
                                        {
                                          name: string;
                                          fieldType: Ty;
                                          omittable: boolean;
                                          bodyType: Ty;
                                        }[],
                                        St,
                                      ],
                                      IErr
                                    >,
                                  labFieldsFrom(ctx, rest, env, vars1, st2),
                                ))(
                                optional ||
                                  _Option_match(
                                    defaultValue,
                                    () => false,
                                    () => true,
                                  ),
                              ))(
                              _Option_match(
                                defaultValue,
                                () => (optional ? tCon("Option", [fieldT1]) : fieldT1),
                                () => fieldT1,
                              ),
                            ),
                          _Option_match(
                            defaultValue,
                            () => Ok(_tuple(fieldT, st1)) as Result<[Ty, St], IErr>,
                            (d) =>
                              _Result_flatMap(
                                ([dt, s2]) =>
                                  _Option_match(
                                    annot,
                                    () => {
                                      const widened: Ty = widenLits(zonk(dt, s2));
                                      return _Result_flatMap(
                                        (s3) => Ok(_tuple(widened, s3)) as Result<[Ty, St], IErr>,
                                        u(ctx, fieldT, widened, s2, exprSpan(d)),
                                      );
                                    },
                                    () =>
                                      _Result_flatMap(
                                        (s3) => Ok(_tuple(fieldT, s3)) as Result<[Ty, St], IErr>,
                                        checkFits(ctx, dt, fieldT, s2, exprSpan(d)),
                                      ),
                                  ),
                                inferExpr(ctxWithEnv(ctx, env), d, st1),
                              ),
                          ),
                        ))(
                        _Option_match(
                          annot,
                          () => (([t, s1]: [Ty, St]) => _tuple(t, vars, s1))(freshVar(st)),
                          (te) =>
                            typeExprToType(
                              te,
                              vars,
                              st,
                              ctx.aliasMap,
                              _Set_fromArray([] as string[]),
                            ),
                        ),
                      ))(_v)
                  : labFieldsFrom(ctx, rest, env, vars, st))(lab))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(labs);
const rowOfLabFields: <A>(
  fields: ({ name: string; fieldType: Ty; omittable: boolean } & A)[],
) => Row = <A>(fields: ({ name: string; fieldType: Ty; omittable: boolean } & A)[]) =>
  ((_v) =>
    _v.length === 0
      ? (RowEmpty as Row)
      : _v.length >= 1
        ? (([f, ...rest]) => rField(f.name, f.fieldType, rowOfLabFields(rest), f.omittable))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const envWithLabFields: <A, I>(
  fields: ({ name: A; bodyType: Ty } & I)[],
  env: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(
  2,
  <A, I>(fields: ({ name: A; bodyType: Ty } & I)[], env: Map<A, Scheme>) =>
    ((_v) =>
      _v.length === 0
        ? env
        : _v.length >= 1
          ? (([f, ...rest]) => envWithLabFields(rest, _Map_set(f.name, mono(f.bodyType), env)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(fields),
);
/**
 * Each labeled param at its name span, typed as the body sees it.
 */
const recordLabParamsFrom: <A>(
  labs: LamParam[],
  fields: ({ name: string; bodyType: Ty } & A)[],
  st: St,
) => St = _curry(3, <A>(labs: LamParam[], fields: ({ name: string; bodyType: Ty } & A)[], st: St) =>
  ((_v) =>
    _v.length === 0
      ? st
      : _v.length >= 1 &&
          _v[0]._tag === "LPSpanned" &&
          _v[0].param._tag === "LPLabeled" &&
          _v[0].nameSpans.length >= 1
        ? (([
            {
              param: { name },
              nameSpans: [sp],
            },
            ...rest
          ]) =>
            recordLabParamsFrom(
              rest,
              fields,
              _Option_match(
                _Array_find((f: { name: string; bodyType: Ty } & A) => f.name === name, fields),
                () => st,
                (f) => recordBinder(sp, f.bodyType, "parameter", name, None as Option<string>, st),
              ),
            ))(
            _v as [
              Extract<LamParam[][number], { _tag: "LPSpanned" }> & {
                param: Extract<
                  Extract<LamParam[][number], { _tag: "LPSpanned" }>["param"],
                  { _tag: "LPLabeled" }
                >;
              },
              ...LamParam[],
            ],
          )
        : _v.length >= 1
          ? (([, ...rest]) => recordLabParamsFrom(rest, fields, st))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(labs),
);
/**
 * Each plain positional name at its span, after the body has constrained it.
 */
const recordNameParamsFrom = (params: LamParam[], types: Ty[], st: St): St =>
  ((_v) =>
    _v[0].length >= 1 &&
    _v[0][0]._tag === "LPSpanned" &&
    _v[0][0].param._tag === "LPName" &&
    _v[0][0].nameSpans.length >= 1 &&
    _v[1].length >= 1
      ? (([
          [
            {
              param: { name },
              nameSpans: [sp],
            },
            ...rest
          ],
          [t, ...ts],
        ]) =>
          recordNameParamsFrom(
            rest,
            ts,
            recordBinder(sp, t, "parameter", name, None as Option<string>, st),
          ))(
          _v as [
            [
              Extract<[LamParam[], Ty[]][0][number], { _tag: "LPSpanned" }> & {
                param: Extract<
                  Extract<[LamParam[], Ty[]][0][number], { _tag: "LPSpanned" }>["param"],
                  { _tag: "LPName" }
                >;
              },
              ...[LamParam[], Ty[]][0],
            ],
            [LamParam[], Ty[]][1],
          ],
        )
      : _v[0].length >= 1 && _v[1].length >= 1
        ? (([[, ...rest], [, ...ts]]) => recordNameParamsFrom(rest, ts, st))(_v)
        : st)(_tuple(params, types));
const inferCallArgs = (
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
  fnT: Ty,
  args: Expr[],
  st: St,
  callSpan: SpanAt,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(fnT, st)) as Result<[Ty, St], IErr>)
      : _v.length >= 1
        ? (([arg, ...rest]) =>
            _Result_flatMap(
              ([argT, st1]) =>
                ((_v) =>
                  _v._tag === "TyFn"
                    ? (({ from: fromT, to: toT }) =>
                        domainNeedsFits(fromT, st1)
                          ? _Result_flatMap(
                              (st2) => inferCallArgs(ctx, toT, rest, st2, callSpan),
                              checkFits(ctx, argT, fromT, st1, exprSpan(arg)),
                            )
                          : (([resultT, st2]: [Ty, St]) =>
                              _Result_flatMap(
                                (st3) => inferCallArgs(ctx, resultT, rest, st3, callSpan),
                                u(ctx, fnT, tArrow(argT, resultT), st2, exprSpan(arg)),
                              ))(freshVar(st1)))(_v)
                    : (([resultT, st2]: [Ty, St]) =>
                        _Result_flatMap(
                          (st3) => inferCallArgs(ctx, resultT, rest, st3, callSpan),
                          u(ctx, fnT, tArrow(argT, resultT), st2, exprSpan(arg)),
                        ))(freshVar(st1)))(resolve(fnT, st1)),
              inferExpr(ctx, arg, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(args);
const isBuiltinCall = (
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
  name: string,
): boolean => _Map_has(name, ctx.letOwner) === false && _Set_has(name, ctx.localNames) === false;
const reachesList: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "List"
      ? true
      : _v._tag === "TyCon" && _v.name === "Task"
        ? false
        : _v._tag === "TyCon" && _v.name === "Promise"
          ? false
          : _v._tag === "TyCon"
            ? (({ args: targs }) => length(filter(reachesList, targs)) > 0)(_v)
            : _v._tag === "TyRecord"
              ? (({ row }) => rowReachesList(row))(_v)
              : false)(t);
const rowReachesList: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: ft, rest } = $match;
      return reachesList(ft) || rowReachesList(rest);
    }
    default: {
      return false;
    }
  }
};
const checkEqEligible = (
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
  fn: Expr,
  fnT: Ty,
  st: St,
  builtin: boolean,
): Result<undefined, IErr> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return (name === "eq" || name === "compare") && (builtin || isBuiltinCall(ctx, name))
        ? ((_v) =>
            _v._tag === "TyFn"
              ? (({ from: operandT }) =>
                  reachesList(zonk(operandT, st))
                    ? (Err(
                        typeErrHelp(
                          lazyListMsg,
                          exprSpan(fn),
                          "force it first with `List.toArray`",
                        ),
                      ) as Result<undefined, IErr>)
                    : (Ok(undefined) as Result<undefined, IErr>))(_v)
              : (Ok(undefined) as Result<undefined, IErr>))(resolve(fnT, st))
        : (Ok(undefined) as Result<undefined, IErr>);
    }
    default: {
      return Ok(undefined) as Result<undefined, IErr>;
    }
  }
};
const isTupleParam: (p: LamParam) => boolean = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPTuple") {
        return true;
      }
      return false;
    }
  }
};
const inferTupleLet = (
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
  param: LamParam,
  body: Expr,
  lamSpan: SpanAt,
  value: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([valueT, st1]) =>
      (([paramT, bodyEnv, st2]: [Ty, Map<string, Scheme>, St]) =>
        _Result_flatMap(
          (st3) =>
            _Result_flatMap(
              ([bodyT, st4]) =>
                Ok(_tuple(bodyT, recordAt(lamSpan, tArrow(paramT, bodyT), st4))) as Result<
                  [Ty, St],
                  IErr
                >,
              inferExpr(ctxWithEnv(ctx, bodyEnv), body, st3),
            ),
          u(ctx, paramT, valueT, st2, exprSpan(value)),
        ))(bindParam(param, ctx.env, st1)),
    inferExpr(ctx, value, st),
  );
const inferAppliedAt = (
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
  fn: Expr,
  fnT: Ty,
  args: Expr[],
  builtin: boolean,
  st1: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? ((_v) =>
          _v._tag === "TyFn"
            ? (({ from: fromT, to: toT }) =>
                domainIsOmittableRecord(fromT, st1)
                  ? _Result_flatMap(
                      (st2) => Ok(_tuple(toT, st2)) as Result<[Ty, St], IErr>,
                      checkFits(ctx, tRecord(RowEmpty as Row), fromT, st1, exprSpan(fn)),
                    )
                  : (([resultT, st2]: [Ty, St]) =>
                      _Result_flatMap(
                        (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
                        u(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan(fn)),
                      ))(freshVar(st1)))(_v)
            : (([resultT, st2]: [Ty, St]) =>
                _Result_flatMap(
                  (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
                  u(ctx, fnT, tArrow(tUnit, resultT), st2, exprSpan(fn)),
                ))(freshVar(st1)))(resolve(fnT, st1))
      : _Result_flatMap(
          ([resultT, st2]) =>
            _Result_map(
              (_: undefined) => _tuple(resultT, st2),
              checkEqEligible(ctx, fn, fnT, st2, builtin),
            ),
          inferCallArgs(ctx, fnT, args, st1, exprSpan(fn)),
        ))(args);
const inferApplied = (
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
  fn: Expr,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([fnT, st1]) => inferAppliedAt(ctx, fn, fnT, args, false, st1),
    inferExpr(ctx, fn, st),
  );
const inferOpCall = (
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
  fn: Expr,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_match(
        _Map_get(name, ctx.ops),
        () => inferApplied(ctx, fn, args, st),
        (sc) =>
          (([t, st1]: [Ty, St]) =>
            inferAppliedAt(ctx, fn, t, args, true, recordAt(exprSpan(fn), t, st1)))(
            instantiate(sc, st),
          ),
      );
    }
    default: {
      return inferApplied(ctx, fn, args, st);
    }
  }
};
const inferNormalCall = (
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
  fn: Expr,
  args: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v[0]._tag === "ELambda" && _v[0].params.length === 1 && _v[1].length === 1
      ? (([
          {
            params: [param],
            body,
            span: lamSpan,
          },
          [value],
        ]) =>
          isTupleParam(param)
            ? inferTupleLet(ctx, param, body, lamSpan, value, st)
            : inferApplied(ctx, fn, args, st))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ELambda" }>, [Expr, Expr[]][1]],
        )
      : inferApplied(ctx, fn, args, st))(_tuple(fn, args));
const inferTernary = (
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
  cond: Expr,
  thenE: Expr,
  elseE: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([condT, st1]) =>
      _Result_flatMap(
        (st2) =>
          _Result_flatMap(
            ([thenT, st3]) =>
              _Result_flatMap(
                ([elseT, st4]) =>
                  _Result_flatMap(
                    (st5) => Ok(_tuple(thenT, st5)) as Result<[Ty, St], IErr>,
                    u(ctx, thenT, elseT, st4, exprSpan(elseE)),
                  ),
                inferExpr(ctx, elseE, st3),
              ),
            inferExpr(ctx, thenE, st2),
          ),
        u(ctx, condT, tBool, st1, exprSpan(cond)),
      ),
    inferExpr(ctx, cond, st),
  );
const bindNameOf: (p: LamParam) => Option<string> = (p: LamParam) => {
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
        return Some(name) as Option<string>;
      }
      return None as Option<string>;
    }
  }
};
const inferBindBody = (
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
  param: LamParam,
  paramSpan: SpanAt,
  body: Expr,
  payloadT: Ty,
  mkBody: (a: Ty) => Ty,
  st: St,
): Result<[Ty, St], IErr> =>
  (([paramT, bodyEnv, st1]: [Ty, Map<string, Scheme>, St]) =>
    _Result_flatMap(
      (st2) =>
        ((stNamed: St) =>
          _Result_flatMap(
            ([bodyT, st3]) =>
              (([resT, st4]: [Ty, St]) => {
                const wantBody: Ty = mkBody(resT);
                return _Result_flatMap(
                  (st5) => Ok(_tuple(wantBody, st5)) as Result<[Ty, St], IErr>,
                  u(ctx, bodyT, wantBody, st4, exprSpan(body)),
                );
              })(freshVar(st3)),
            inferExpr(ctxWithEnv(ctx, bodyEnv), body, stNamed),
          ))(
          _Option_match(
            bindNameOf(param),
            () => st2,
            (name) => recordBinder(paramSpan, payloadT, "let", name, None as Option<string>, st2),
          ),
        ),
      u(ctx, paramT, payloadT, st1, paramSpan),
    ))(bindParam(param, ctx.env, st));
const inferTwoSlotBind = (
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
  param: LamParam,
  paramSpan: SpanAt,
  value: Expr,
  body: Expr,
  valT: Ty,
  ctor: string,
  st: St,
): Result<[Ty, St], IErr> =>
  (([payloadT, st1]: [Ty, St]) =>
    (([errT, st2]: [Ty, St]) =>
      _Result_flatMap(
        (st3) =>
          inferBindBody(
            ctx,
            param,
            paramSpan,
            body,
            payloadT,
            (resT: Ty) => tCon(ctor, [resT, errT]),
            st3,
          ),
        u(ctx, valT, tCon(ctor, [payloadT, errT]), st2, exprSpan(value)),
      ))(freshVar(st1)))(freshVar(st));
const markKey: (sp: SpanAt) => string = (sp: SpanAt) => `${show(sp.start)}:${show(sp.end)}`;
const mark = (e: Expr, value: string, st: St): St => ({
  ...st,
  marks: _Map_set(markKey(exprSpan(e)), value, st.marks),
});
const mapSeq = (elems: SeqElem[], f: (a: Expr) => Expr): SeqElem[] =>
  map((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: x } = $match;
        return Ast.SEExpr(f(x));
      }
      case "SESpread": {
        const { expr: x } = $match;
        return Ast.SESpread(f(x));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elems);
const mapParam = (p: LamParam, f: (a: Expr) => Expr): LamParam => {
  const $match = p;
  switch ($match._tag) {
    case "LPLabeled": {
      const { name, annot, optional, defaultValue: dv } = $match;
      return Ast.LPLabeled(name, annot, optional, _Option_map(f, dv));
    }
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      return Ast.LPSpanned(mapParam(inner, f), spans);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const mapKids$ = (e: Expr, f: (a: Expr) => Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return e;
    }
    case "ENum": {
      return e;
    }
    case "EUnit": {
      return e;
    }
    case "EBool": {
      return e;
    }
    case "EStr": {
      return e;
    }
    case "ECall": {
      const { fn, args, origin, span: sp } = $match;
      return Ast.ECall(f(fn), map(f, args), origin, sp);
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return Ast.ELambda(
        map((p: LamParam) => mapParam(p, f), params),
        f(body),
        sp,
      );
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, ns, annot, f(value), f(body), sp);
    }
    case "ELetBind": {
      const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
      return Ast.ELetBind(param, psp, monad, f(value), f(body), sp);
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return Ast.EPipe(f(left), f(right), fast, sp);
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: x, span: sp } = $match;
      return Ast.ETernary(f(c), f(t), f(x), sp);
    }
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return Ast.EMatch(
        f(scrut),
        map((a: MatchArm) => ({ ...a, guard: _Option_map(f, a.guard), body: f(a.body) }), arms),
        sp,
      );
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return Ast.ERecord(
        map((x: Field) => ({ ...x, value: f(x.value) }), fields),
        _Option_map(f, spread),
        sp,
      );
    }
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return Ast.EField(f(target), name, optional, sp);
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(
        map((p: LoopParam) => ({ ...p, init: f(p.init) }), params),
        f(body),
        sp,
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return Ast.ERecur(map(f, args), sp);
    }
    case "ETuple": {
      const { elements: es, span: sp } = $match;
      return Ast.ETuple(map(f, es), sp);
    }
    case "EDo": {
      const { exprs: es, span: sp } = $match;
      return Ast.EDo(map(f, es), sp);
    }
    case "EArr": {
      const { elements: elems, span: sp } = $match;
      return Ast.EArr(mapSeq(elems, f), sp);
    }
    case "EList": {
      const { elements: elems, span: sp } = $match;
      return Ast.EList(mapSeq(elems, f), sp);
    }
    case "ESet": {
      const { elements: elems, span: sp } = $match;
      return Ast.ESet(mapSeq(elems, f), sp);
    }
    case "EMap": {
      const { entries, span: sp } = $match;
      return Ast.EMap(
        map((x: MapEntry) => ({ key: f(x.key), value: f(x.value) }), entries),
        sp,
      );
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return Ast.EInterp(
        map((p: InterpPart) => {
          const $match$ = p;
          switch ($match$._tag) {
            case "IPExpr": {
              const { expr: x } = $match$;
              return Ast.IPExpr(f(x));
            }
            default: {
              const lit = $match$;
              return lit;
            }
          }
        }, parts),
        sp,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * An expression with `f` applied to each direct subexpression. One arm per
 * node kind, so a new kind is a compile error here.
 */
export const mapKids: _Curry<[e: Expr, f: (a: Expr) => Expr], Expr> = _curry(2, mapKids$);
const withMarks = (marks: Map<string, string>, e: Expr): Expr => {
  const $match = mapKids$(e, (x: Expr) => withMarks(marks, x));
  switch ($match._tag) {
    case "ELetBind": {
      const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
      return Ast.ELetBind(
        param,
        psp,
        _Option_unwrapOr(monad, _Map_get(markKey(sp), marks)),
        value,
        body,
        sp,
      );
    }
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return Ast.EField(target, name, optional || _Map_has(markKey(sp), marks), sp);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const applyMarks = (stmts: Stmt[], marks: Map<string, string>): Stmt[] =>
  _Map_size(marks) === 0
    ? stmts
    : map((st: Stmt) => {
        const $match = st;
        switch ($match._tag) {
          case "SLet": {
            const { name, nameSpan: ns, annot, value, exported, doc, span: sp } = $match;
            return Ast.SLet(name, ns, annot, withMarks(marks, value), exported, doc, sp);
          }
          case "SExpr": {
            const { value, span: sp } = $match;
            return Ast.SExpr(withMarks(marks, value), sp);
          }
          default: {
            const other = $match;
            return other;
          }
        }
      }, stmts);
const inferQuestionBind = (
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
  bind: Expr,
  param: LamParam,
  paramSpan: SpanAt,
  value: Expr,
  body: Expr,
  valT: Ty,
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = resolve(valT, st);
  switch ($match._tag) {
    case "TyVar": {
      return inferTwoSlotBind(
        ctx,
        param,
        paramSpan,
        value,
        body,
        valT,
        "Result",
        mark(bind, "Result", st),
      );
    }
    case "TyCon": {
      const { name } = $match;
      return name === "Option"
        ? (([payloadT, st1]: [Ty, St]) =>
            _Result_flatMap(
              (st2) =>
                inferBindBody(
                  ctx,
                  param,
                  paramSpan,
                  body,
                  payloadT,
                  (resT: Ty) => tCon("Option", [resT]),
                  st2,
                ),
              u(ctx, valT, tCon("Option", [payloadT]), st1, exprSpan(value)),
            ))(freshVar(mark(bind, "Option", st)))
        : name === "Result"
          ? inferTwoSlotBind(
              ctx,
              param,
              paramSpan,
              value,
              body,
              valT,
              "Result",
              mark(bind, "Result", st),
            )
          : (Err(
              typeErr(
                `let? requires Option or Result, got ${showType(zonk(valT, st))}`,
                exprSpan(value),
              ),
            ) as Result<[Ty, St], IErr>);
    }
    default: {
      return Err(
        typeErr(`let? requires Option or Result, got ${showType(zonk(valT, st))}`, exprSpan(value)),
      ) as Result<[Ty, St], IErr>;
    }
  }
};
const inferLetBind = (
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
  bind: Expr,
  param: LamParam,
  paramSpan: SpanAt,
  monad: string,
  value: Expr,
  body: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([valT, st1]) =>
      monad === "Task"
        ? inferTwoSlotBind(ctx, param, paramSpan, value, body, valT, "Task", st1)
        : inferQuestionBind(ctx, bind, param, paramSpan, value, body, valT, st1),
    inferExpr(ctx, value, st),
  );
const inferRecordRow = (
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
  fields: Field[],
  st: St,
): Result<[Row, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(RowEmpty as Row, st)) as Result<[Row, St], IErr>)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            _Result_flatMap(
              ([restRow, st1]) =>
                _Result_flatMap(
                  ([ft, st2]) =>
                    Ok(_tuple(rExtend(f.name, ft, restRow), st2)) as Result<[Row, St], IErr>,
                  inferExpr(ctx, f.value, st1),
                ),
              inferRecordRow(ctx, rest, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const rWithTail = (row: Row, tail: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowEmpty": {
      return tail;
    }
    case "RowVar": {
      const { id } = $match;
      return rVar(id);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField(label, fieldType, rWithTail(rest, tail), optional);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const lookupField = (row: Row, name: string): Option<[Ty, boolean]> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType, optional, rest } = $loopMatch;
        if (label === name) {
          return Some(_tuple(fieldType, optional)) as Option<[Ty, boolean]>;
        } else {
          const $recur0 = rest;
          const $recur1 = name;
          row = $recur0;
          name = $recur1;
          continue;
        }
      }
      return None as Option<[Ty, boolean]>;
    }
  }
};
const rowEndsEmpty: (row: Row) => boolean = (row: Row) => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowEmpty") {
        return true;
      }
      if ($loopMatch._tag === "RowExtend") {
        const { rest } = $loopMatch;
        row = rest;
        continue;
      }
      if ($loopMatch._tag === "RowVar") {
        return false;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const inferFieldAccess = (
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
  field: Expr,
  target: Expr,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([targetT, st1]) =>
      ((zonked: Ty) =>
        ((_v) =>
          _v._tag === "TyRecord"
            ? (({ row }) =>
                ((_v) =>
                  _v._tag === "Some"
                    ? (({ value: [ft, optional] }) =>
                        optional
                          ? (Ok(
                              _tuple(tCon("Option", [ft]), mark(field, "optional", st1)),
                            ) as Result<[Ty, St], IErr>)
                          : (Ok(_tuple(ft, st1)) as Result<[Ty, St], IErr>))(
                        _v as Extract<Option<[Ty, boolean]>, { _tag: "Some" }>,
                      )
                    : _v._tag === "None"
                      ? rowEndsEmpty(row)
                        ? (Err(typeErr(`record missing field '${name}'`, sp)) as Result<
                            [Ty, St],
                            IErr
                          >)
                        : inferDuckField(ctx, targetT, name, sp, st1)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(lookupField(row, name)))(_v)
            : inferDuckField(ctx, targetT, name, sp, st1))(zonked))(zonk(targetT, st1)),
    inferExpr(ctx, target, st),
  );
const inferDuckField = (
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
  targetT: Ty,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  (([fieldT, st2]: [Ty, St]) =>
    (([restRow, st3]: [Row, St]) =>
      _Result_flatMap(
        (st4) => Ok(_tuple(fieldT, st4)) as Result<[Ty, St], IErr>,
        u(ctx, targetT, tRecord(rExtend(name, fieldT, restRow)), st3, sp),
      ))(freshRowVar(st2)))(freshVar(st));
const inferNsField = (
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
  tname: string,
  name: string,
  sp: SpanAt,
  st: St,
): Result<[Ty, St], IErr> =>
  _Option_match(
    _Map_get(name, _Map_getOr(new Map<string, Scheme>(), tname, ctx.ns)),
    () => Err(typeErr(`'${tname}' has no member '${name}'`, sp)) as Result<[Ty, St], IErr>,
    (sc) =>
      (([t, st1]: [Ty, St]) => Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>)(instantiate(sc, st)),
  );
const inferInterpParts = (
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
  parts: InterpPart[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1 && _v[0]._tag === "IPLit"
        ? (([, ...rest]) => inferInterpParts(ctx, rest, st))(
            _v as [Extract<InterpPart[][number], { _tag: "IPLit" }>, ...InterpPart[]],
          )
        : _v.length >= 1 && _v[0]._tag === "IPExpr"
          ? (([{ expr: ex }, ...rest]) =>
              _Result_flatMap(
                ([t, st1]) =>
                  _Result_flatMap(
                    (st2) => inferInterpParts(ctx, rest, st2),
                    u(ctx, t, tString, st1, exprSpan(ex)),
                  ),
                inferExpr(ctx, ex, st),
              ))(_v as [Extract<InterpPart[][number], { _tag: "IPExpr" }>, ...InterpPart[]])
          : (() => {
              throw new Error("non-exhaustive match");
            })())(parts);
const inferTupleElems = (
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
  elements: Expr[],
  st: St,
): Result<[Ty[], St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple([] as Ty[], st)) as Result<[Ty[], St], IErr>)
      : _v.length >= 1
        ? (([el, ...rest]) =>
            _Result_flatMap(
              ([t, st1]) =>
                _Result_flatMap(
                  ([restTs, st2]) =>
                    Ok(_tuple(_Array_prepend(t, restTs), st2)) as Result<[Ty[], St], IErr>,
                  inferTupleElems(ctx, rest, st1),
                ),
              inferExpr(ctx, el, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elements);
const seqElemExpr: (el: SeqElem) => Expr = (el: SeqElem) => {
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
};
const inferSeqSlotsElems = (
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
  con: string,
  elem: Ty,
  elements: SeqElem[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([slot, ...rest]) =>
            ((ex: Expr) =>
              _Result_flatMap(
                ([et, st1]) =>
                  ((want: Ty) =>
                    _Result_flatMap(
                      (st2) => inferSeqSlotsElems(ctx, con, elem, rest, st2),
                      u(ctx, want, et, st1, exprSpan(ex)),
                    ))(
                    ((_v) =>
                      _v._tag === "SEExpr"
                        ? elem
                        : _v._tag === "SESpread"
                          ? tCon(con, [elem])
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(slot),
                  ),
                inferExpr(ctx, ex, st),
              ))(seqElemExpr(slot)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elements);
const inferSeqSlots = (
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
  con: string,
  elements: SeqElem[],
  st: St,
): Result<[Ty, St], IErr> =>
  (([elem, st1]: [Ty, St]) =>
    _Result_flatMap(
      (st2) => Ok(_tuple(tCon(con, [elem]), st2)) as Result<[Ty, St], IErr>,
      inferSeqSlotsElems(ctx, con, elem, elements, st1),
    ))(freshVar(st));
const inferMapEntries = (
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
  k: Ty,
  v: Ty,
  entries: MapEntry[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([ent, ...rest]) =>
            _Result_flatMap(
              ([kt, st1]) =>
                _Result_flatMap(
                  (st2) =>
                    _Result_flatMap(
                      ([vt, st3]) =>
                        _Result_flatMap(
                          (st4) => inferMapEntries(ctx, k, v, rest, st4),
                          u(ctx, v, vt, st3, exprSpan(ent.value)),
                        ),
                      inferExpr(ctx, ent.value, st2),
                    ),
                  u(ctx, k, kt, st1, exprSpan(ent.key)),
                ),
              inferExpr(ctx, ent.key, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(entries);
const inferMapExpr = (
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
  entries: MapEntry[],
  st: St,
): Result<[Ty, St], IErr> =>
  (([k, st1]: [Ty, St]) =>
    (([v, st2]: [Ty, St]) =>
      _Result_flatMap(
        (st3) => Ok(_tuple(tCon("Map", [k, v]), st3)) as Result<[Ty, St], IErr>,
        inferMapEntries(ctx, k, v, entries, st2),
      ))(freshVar(st1)))(freshVar(st));
const mergeBindingMapsFrom: <A, B>(keys: A[], src: Map<A, B>, dest: Map<A, B>) => Map<A, B> =
  _curry(3, <A, B>(keys: A[], src: Map<A, B>, dest: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? dest
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Option_match(
                _Map_get(k, src),
                () => mergeBindingMapsFrom(rest, src, dest),
                (v) => mergeBindingMapsFrom(rest, src, _Map_set(k, v, dest)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
  );
const mergeBindingMaps: <A, B>(dest: Map<A, B>, src: Map<A, B>) => Map<A, B> = _curry(
  2,
  <A, B>(dest: Map<A, B>, src: Map<A, B>) => mergeBindingMapsFrom(_Map_keys(src), src, dest),
);
const mergeEnvBindingsFrom: <A>(
  keys: A[],
  bindings: Map<A, Ty>,
  env: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(3, <A>(keys: A[], bindings: Map<A, Ty>, env: Map<A, Scheme>) =>
  ((_v) =>
    _v.length === 0
      ? env
      : _v.length >= 1
        ? (([k, ...rest]) =>
            _Option_match(
              _Map_get(k, bindings),
              () => mergeEnvBindingsFrom(rest, bindings, env),
              (t) => mergeEnvBindingsFrom(rest, bindings, _Map_set(k, mono(t), env)),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(keys),
);
const mergeEnvBindings: <A>(bindings: Map<A, Ty>, env: Map<A, Scheme>) => Map<A, Scheme> = _curry(
  2,
  <A>(bindings: Map<A, Ty>, env: Map<A, Scheme>) =>
    mergeEnvBindingsFrom(_Map_keys(bindings), bindings, env),
);
const inferArms = (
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
  scrutT: Ty,
  resultT: Ty,
  arms: MatchArm[],
  st: St,
): Result<St, IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(st) as Result<St, IErr>)
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            _Result_flatMap(
              ([patT, bindings, st1]) =>
                _Result_flatMap(
                  (st2) =>
                    ((armCtx) =>
                      _Result_flatMap(
                        (st3) =>
                          _Result_flatMap(
                            ([bodyT, st4]) =>
                              _Result_flatMap(
                                (st5) => inferArms(ctx, scrutT, resultT, rest, st5),
                                u(ctx, resultT, bodyT, st4, exprSpan(arm.body)),
                              ),
                            inferExpr(armCtx, arm.body, st3),
                          ),
                        _Option_match(
                          arm.guard,
                          () => Ok(st2) as Result<St, IErr>,
                          (g) =>
                            _Result_flatMap(
                              ([guardT, stg]) => u(ctx, tBool, guardT, stg, exprSpan(g)),
                              inferExpr(armCtx, g, st2),
                            ),
                        ),
                      ))(ctxWithEnv(ctx, mergeEnvBindings(bindings, ctx.env))),
                  u(ctx, scrutT, patT, st1, patSpan(arm.pattern)),
                ),
              inferPat(ctx, arm.pattern, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const isPipeHole: (a: Expr) => boolean = (a: Expr) =>
  ((_v) => (_v._tag === "ERef" && _v.name === "_" ? true : false))(a);
const hasPipeHole: (right: Expr) => boolean = (right: Expr) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { args: rargs } = $match;
      return length(filter(isPipeHole, rargs)) > 0;
    }
    default: {
      return false;
    }
  }
};
const isPipeAtom: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    case "ENum": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const fillPipeHole = (left: Expr, right: Expr, sp: SpanAt): Expr => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { fn: rfn, args: rargs, origin } = $match;
      const v: Expr = isPipeAtom(left) ? left : Ast.ERef("$pipe", sp);
      const call: Expr = Ast.ECall(
        rfn,
        map((a: Expr) => (isPipeHole(a) ? v : a), rargs),
        origin,
        sp,
      );
      return isPipeAtom(left)
        ? call
        : Ast.ELetIn("$pipe", sp, None as Option<TypeExpr>, left, call, sp);
    }
    default: {
      return right;
    }
  }
};
const inferMatch = (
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
  scrutinee: Expr,
  arms: MatchArm[],
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([scrutT, st1]) =>
      (([resultT, st2]: [Ty, St]) =>
        _Result_flatMap(
          (st3) => Ok(_tuple(resultT, st3)) as Result<[Ty, St], IErr>,
          inferArms(ctx, scrutT, resultT, arms, st2),
        ))(freshVar(st1)),
    inferExpr(ctx, scrutinee, st),
  );
/**
 * Recording wrapper over `inferExprRaw` (mirrors src/infer.ts's `infer`):
 * every expression node's inferred type lands in `st.recorded`, keyed by span,
 * so the TS backend can annotate lambda params and empty literals (ADR 0090).
 */
const inferExpr = (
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
  e: Expr,
  st: St,
): Result<[Ty, St], IErr> =>
  _Result_flatMap(
    ([t, st1]) =>
      Ok(
        _tuple(
          t,
          ((_v) =>
            _v._tag === "EField"
              ? (({ name, span: sp }) =>
                  recordBinder(sp, t, "property", name, None as Option<string>, st1))(_v)
              : recordAt(exprSpan(e), t, st1))(e),
        ),
      ) as Result<[Ty, St], IErr>,
    inferExprRaw(ctx, e, st),
  );
const inferExprRaw = (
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
  e: Expr,
  st: St,
): Result<[Ty, St], IErr> => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return Ok(_tuple(tNumber, st)) as Result<[Ty, St], IErr>;
    }
    case "EUnit": {
      return Ok(_tuple(tUnit, st)) as Result<[Ty, St], IErr>;
    }
    case "EBool": {
      return Ok(_tuple(tBool, st)) as Result<[Ty, St], IErr>;
    }
    case "EStr": {
      const { value } = $match;
      return Ok(_tuple(tLit(value), st)) as Result<[Ty, St], IErr>;
    }
    case "ERef": {
      const { name, span: sp } = $match;
      return _Option_match(
        _Map_get(name, ctx.env),
        () =>
          ctx.open
            ? _Set_has(name, ctx.localNames)
              ? (Err(
                  typeErrHelp(
                    `'${name}' is not in scope here`,
                    sp,
                    "it is bound elsewhere in this file, but not around this use — check the binder's extent",
                  ),
                ) as Result<[Ty, St], IErr>)
              : (([t, st1]: [Ty, St]) => Ok(_tuple(t, st1)) as Result<[Ty, St], IErr>)(freshVar(st))
            : _Option_match(
                closestName(name, _Map_keys(ctx.env)),
                () =>
                  Err(
                    typeErrHelp(
                      `unbound variable '${name}'`,
                      sp,
                      "bind the name before using it, or check the spelling",
                    ),
                  ) as Result<[Ty, St], IErr>,
                (hint) =>
                  Err(
                    typeErrSuggest(
                      `unbound variable '${name}'`,
                      sp,
                      `did you mean '${hint}'?`,
                      hint,
                    ),
                  ) as Result<[Ty, St], IErr>,
              ),
        (sc) =>
          (([t, st1]: [Ty, St]) =>
            Ok(
              _tuple(
                t,
                _Option_match(
                  _Map_get(name, ctx.letOwner),
                  () => st1,
                  (vsp) => noteUse(vsp, t, st1),
                ),
              ),
            ) as Result<[Ty, St], IErr>)(instantiate(sc, st)),
      );
    }
    case "ELambda": {
      const { params, body } = $match;
      return (([posParams, labParams]: [LamParam[], LamParam[]]) =>
        (([paramTypes, bodyEnv, st1]: [Ty[], Map<string, Scheme>, St]) =>
          _Result_flatMap(
            ([annotVars, st2]) =>
              _Result_flatMap(
                ([labFields, st3]) =>
                  ((allTypes: Ty[]) =>
                    ((st3Labs: St) =>
                      _Result_flatMap(
                        ([bodyT, st4]) =>
                          Ok(
                            _tuple(
                              arrowChain(allTypes, bodyT),
                              recordNameParamsFrom(posParams, paramTypes, st4),
                            ),
                          ) as Result<[Ty, St], IErr>,
                        inferExpr(
                          ctxWithEnv(ctx, envWithLabFields(labFields, bodyEnv)),
                          body,
                          st3Labs,
                        ),
                      ))(recordLabParamsFrom(labParams, labFields, st3)))(
                    ((_v) =>
                      _v.length === 0
                        ? paramTypes
                        : _Array_append(tRecord(rowOfLabFields(labFields)), paramTypes))(labParams),
                  ),
                labFieldsFrom(ctx, labParams, bodyEnv, annotVars, st2),
              ),
            constrainParamAnnotsFrom(ctx, posParams, paramTypes, new Map<string, Ty>(), st1),
          ))(bindParamsFrom(posParams, ctx.env, st)))(
        splitLamParams(params, [] as LamParam[], [] as LamParam[]),
      );
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: _span } = $match;
      const $match$ = value;
      switch ($match$._tag) {
        case "ELambda": {
          const lets: Stmt[] = localLetsFrom(e);
          const idxOf: Map<string, number> = idxOfMap(lets);
          const tail: Expr = localTail(e);
          return (([localCtx, localSt, localErrs]: [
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
            _Option_match(
              _Array_get(0, localErrs),
              () => inferExpr(localCtx, tail, localSt),
              (firstErr) => Err(firstErr) as Result<[Ty, St], IErr>,
            ))(processGroupsFrom(ctx, stronglyConnected(adjOf(lets, idxOf)), lets, st, noErrs));
        }
        default: {
          return _Result_flatMap(
            ([valT, st1]) =>
              _Result_flatMap(
                ([pinned, st2]) =>
                  ((widen: boolean) =>
                    ((sc: Scheme) =>
                      ((vsp: SpanAt) =>
                        (($ctx) =>
                          inferExpr(
                            $ctx,
                            body,
                            noteLet(
                              vsp,
                              recordBinder(
                                nameSpan,
                                pinned,
                                "let",
                                name,
                                None as Option<string>,
                                st2,
                              ),
                            ),
                          ))(
                          ctxWithLets(
                            ctx,
                            _Map_set(name, sc, ctx.env),
                            _Map_set(name, vsp, ctx.letOwner),
                          ),
                        ))(exprSpan(value)))(
                      generalizeOver(ctx.env, ctx.scopeNames, pinned, st2, widen),
                    ))(
                    _Option_match(
                      annot,
                      () => true,
                      () => false,
                    ),
                  ),
                _Option_match(
                  annot,
                  () => Ok(_tuple(valT, st1)) as Result<[Ty, St], IErr>,
                  (te) =>
                    (([at, , stA]: [Ty, Map<string, Ty>, St]) =>
                      _Result_map(
                        (stB: St) => _tuple(at, stB),
                        checkFits(ctx, valT, at, stA, annotSpan(te)),
                      ))(
                      typeExprToType(
                        te,
                        new Map<string, Ty>(),
                        st1,
                        ctx.aliasMap,
                        _Set_fromArray([] as string[]),
                      ),
                    ),
                ),
              ),
            inferExpr(ctx, value, st),
          );
        }
      }
    }
    case "ELetBind": {
      const { param, paramSpan, monad, value, body } = $match;
      return inferLetBind(ctx, e, param, paramSpan, monad, value, body, st);
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      const api: InferApi = {
        inferExpr: _curry(2, (e: Expr, st0: St) => inferExpr(ctx, e, st0)),
        unify: _curry(4, (left: Ty, right: Ty, st0: St, sp: SpanAt) =>
          u(ctx, left, right, st0, sp),
        ),
      };
      return _Result_flatMap(
        (claimed) =>
          _Option_match(
            claimed,
            () =>
              eq(origin, Some("op") as Option<string>)
                ? inferOpCall(ctx, fn, args, st)
                : inferNormalCall(ctx, fn, args, st),
            (r) => Ok(r) as Result<[Ty, St], IErr>,
          ),
        runInferCallHooks(inferCallHooksOf(ctx.plugins), fn, args, origin, st, api),
      );
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return inferExpr(
        ctx,
        hasPipeHole(right)
          ? fillPipeHole(left, right, sp)
          : fast
            ? ((_v) =>
                _v._tag === "ECall"
                  ? (({ fn: rfn, args: rargs, origin }) =>
                      Ast.ECall(rfn, _Array_prepend(left, rargs), origin, sp))(_v)
                  : Ast.ECall(right, [left], None as Option<string>, sp))(right)
            : Ast.ECall(right, [left], None as Option<string>, sp),
        st,
      );
    }
    case "EDo": {
      const { exprs } = $match;
      return inferDo(ctx, exprs, st);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return inferTernary(ctx, cond, thenE, elseE, st);
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return _Option_match(
        spread,
        () =>
          _Result_flatMap(
            ([row, st1]) => Ok(_tuple(tRecord(row), st1)) as Result<[Ty, St], IErr>,
            inferRecordRow(ctx, fields, st),
          ),
        (spreadExpr) =>
          _Result_flatMap(
            ([row, st1]) =>
              _Result_flatMap(
                ([baseT, st2]) =>
                  (([tailVar, st3]: [Row, St]) =>
                    _Result_flatMap(
                      (st4) => Ok(_tuple(baseT, st4)) as Result<[Ty, St], IErr>,
                      u(ctx, baseT, tRecord(rWithTail(row, tailVar)), st3, sp),
                    ))(freshRowVar(st2)),
                inferExpr(ctx, spreadExpr, st1),
              ),
            inferRecordRow(ctx, fields, st),
          ),
      );
    }
    case "EField": {
      const { target, name, span: sp } = $match;
      const $match$ = target;
      switch ($match$._tag) {
        case "ERef": {
          const { name: tname } = $match$;
          return _Map_has(tname, ctx.ns) && !_Map_has(tname, ctx.env)
            ? inferNsField(ctx, tname, name, sp, st)
            : inferFieldAccess(ctx, e, target, name, sp, st);
        }
        default: {
          return inferFieldAccess(ctx, e, target, name, sp, st);
        }
      }
    }
    case "ETuple": {
      const { elements } = $match;
      return _Result_flatMap(
        ([elems, st1]) => Ok(_tuple(tTuple(elems), st1)) as Result<[Ty, St], IErr>,
        inferTupleElems(ctx, elements, st),
      );
    }
    case "EArr": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "Array", elements, st);
    }
    case "EList": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "List", elements, st);
    }
    case "ESet": {
      const { elements } = $match;
      return inferSeqSlots(ctx, "Set", elements, st);
    }
    case "EMap": {
      const { entries } = $match;
      return inferMapExpr(ctx, entries, st);
    }
    case "EMatch": {
      const { scrutinee, arms } = $match;
      return inferMatch(ctx, scrutinee, arms, st);
    }
    case "ELoop": {
      const { params, body } = $match;
      return _Result_flatMap(
        ([frame, bodyEnv, bodyOwner, st1]) =>
          inferExpr(ctxWithLoop(ctx, bodyEnv, frame, bodyOwner), body, st1),
        inferLoopParamsFrom(ctx, params, 0, ctx.env, [] as Ty[], ctx.letOwner, st),
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return inferRecur(ctx, args, sp, st);
    }
    case "EInterp": {
      const { parts } = $match;
      return _Result_flatMap(
        (st1) => Ok(_tuple(tString, st1)) as Result<[Ty, St], IErr>,
        inferInterpParts(ctx, parts, st),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const inferDo = (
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
  exprs: Expr[],
  st: St,
): Result<[Ty, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Err(typeErr("internal: empty do block", { start: 0, end: 0 })) as Result<[Ty, St], IErr>)
      : _v.length === 1
        ? (([last]) => inferExpr(ctx, last, st))(_v)
        : _v.length >= 1
          ? (([first, ...rest]) =>
              _Result_flatMap(([, st1]) => inferDo(ctx, rest, st1), inferExpr(ctx, first, st)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
const inferPatRecordFrom = (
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
  fields: PatField[],
  row: Row,
  bindings: Map<string, Ty>,
  st: St,
): Result<[Row, Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(row, bindings, st)) as Result<[Row, Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([f, ...rest]) =>
            _Result_flatMap(
              ([subT, subBindings, st1]) =>
                inferPatRecordFrom(
                  ctx,
                  rest,
                  rExtend(f.label, subT, row),
                  mergeBindingMaps(bindings, subBindings),
                  recordBinder(f.labelSpan, subT, "property", f.label, None as Option<string>, st1),
                ),
              inferPat(ctx, f.pat, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const inferPatRecord = (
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
  fields: PatField[],
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  (([rowBase, st1]: [Row, St]) =>
    _Result_flatMap(
      ([row, bindings, st2]) =>
        Ok(_tuple(tRecord(row), bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
      inferPatRecordFrom(ctx, fields, rowBase, new Map<string, Ty>(), st1),
    ))(freshRowVar(st));
const inferPatCtorArgs = (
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
  ctor: string,
  curT: Ty,
  args: Pattern[],
  st: St,
  bindings: Map<string, Ty>,
  sp: SpanAt,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(curT, bindings, st)) as Result<[Ty, Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([argPat, ...rest]) =>
            ((_v) =>
              _v._tag === "TyFn"
                ? (({ from: fromT, to: toT }) =>
                    _Result_flatMap(
                      ([subT, subBindings, st1]) =>
                        _Result_flatMap(
                          (st2) =>
                            inferPatCtorArgs(
                              ctx,
                              ctor,
                              toT,
                              rest,
                              st2,
                              mergeBindingMaps(bindings, subBindings),
                              sp,
                            ),
                          u(ctx, fromT, subT, st1, patSpan(argPat)),
                        ),
                      inferPat(ctx, argPat, st),
                    ))(_v)
                : (Err(
                    typeErr(`constructor '${ctor}' applied to too many arguments`, sp),
                  ) as Result<[Ty, Map<string, Ty>, St], IErr>))(resolve(curT, st)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(args);
const inferPatTupleFrom = (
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
  elems: Pattern[],
  st: St,
): Result<[Ty[], Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple([] as Ty[], new Map<string, Ty>(), st)) as Result<
          [Ty[], Map<string, Ty>, St],
          IErr
        >)
      : _v.length >= 1
        ? (([ep, ...rest]) =>
            _Result_flatMap(
              ([t, bindings, st1]) =>
                _Result_flatMap(
                  ([restTs, restBindings, st2]) =>
                    Ok(
                      _tuple(
                        _Array_prepend(t, restTs),
                        mergeBindingMaps(restBindings, bindings),
                        st2,
                      ),
                    ) as Result<[Ty[], Map<string, Ty>, St], IErr>,
                  inferPatTupleFrom(ctx, rest, st1),
                ),
              inferPat(ctx, ep, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elems);
const inferPatTuple = (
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
  elems: Pattern[],
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([elemTs, bindings, st1]) =>
      Ok(_tuple(tTuple(elemTs), bindings, st1)) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatTupleFrom(ctx, elems, st),
  );
const inferSeqPatElems = (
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
  elem: Ty,
  elems: Pattern[],
  st: St,
): Result<[Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(_tuple(new Map<string, Ty>(), st)) as Result<[Map<string, Ty>, St], IErr>)
      : _v.length >= 1
        ? (([ep, ...rest]) =>
            _Result_flatMap(
              ([subT, subBindings, st1]) =>
                _Result_flatMap(
                  (st2) =>
                    _Result_flatMap(
                      ([restBindings, st3]) =>
                        Ok(_tuple(mergeBindingMaps(restBindings, subBindings), st3)) as Result<
                          [Map<string, Ty>, St],
                          IErr
                        >,
                      inferSeqPatElems(ctx, elem, rest, st2),
                    ),
                  u(ctx, elem, subT, st1, patSpan(ep)),
                ),
              inferPat(ctx, ep, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(elems);
const inferSeqPat = (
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
  con: string,
  elems: Pattern[],
  restPat: Option<Pattern>,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  (([elem, st1]: [Ty, St]) => {
    const seqT: Ty = tCon(con, [elem]);
    return _Result_flatMap(
      ([bindings, st2]) =>
        _Option_match(
          restPat,
          () => Ok(_tuple(seqT, bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
          (r) =>
            _Result_flatMap(
              ([subT, subBindings, st3]) =>
                _Result_flatMap(
                  (st4) =>
                    Ok(_tuple(seqT, mergeBindingMaps(bindings, subBindings), st4)) as Result<
                      [Ty, Map<string, Ty>, St],
                      IErr
                    >,
                  u(ctx, subT, seqT, st3, patSpan(r)),
                ),
              inferPat(ctx, r, st2),
            ),
        ),
      inferSeqPatElems(ctx, elem, elems, st1),
    );
  })(freshVar(st));
/**
 * Pattern-side analogue of `inferExpr` — records every pattern node's span
 * and type, so a pattern-bound param can be annotated by span.
 */
const inferPat = (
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
  p: Pattern,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  _Result_flatMap(
    ([t, bindings, st1]) =>
      Ok(
        _tuple(
          t,
          bindings,
          ((_v) =>
            _v._tag === "PBind"
              ? (({ name, span: sp }) =>
                  recordBinder(sp, t, "parameter", name, None as Option<string>, st1))(_v)
              : recordAt(patSpan(p), t, st1))(p),
        ),
      ) as Result<[Ty, Map<string, Ty>, St], IErr>,
    inferPatRaw(ctx, p, st),
  );
const inferPatRaw = (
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
  p: Pattern,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name, nameSpan } = $match;
      return _Result_flatMap(
        ([t, bindings, st1]) =>
          Ok(
            _tuple(
              t,
              _Map_set(name, t, bindings),
              recordBinder(nameSpan, t, "parameter", name, None as Option<string>, st1),
            ),
          ) as Result<[Ty, Map<string, Ty>, St], IErr>,
        inferPat(ctx, pat, st),
      );
    }
    case "PWild": {
      return (([t, st1]: [Ty, St]) =>
        Ok(_tuple(t, new Map<string, Ty>(), st1)) as Result<[Ty, Map<string, Ty>, St], IErr>)(
        freshVar(st),
      );
    }
    case "PUnit": {
      return Ok(_tuple(tUnit, new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PLit": {
      return Ok(_tuple(tNumber, new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PBool": {
      return Ok(_tuple(tBool, new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PStr": {
      const { value } = $match;
      return Ok(_tuple(tLit(value), new Map<string, Ty>(), st)) as Result<
        [Ty, Map<string, Ty>, St],
        IErr
      >;
    }
    case "PBind": {
      const { name } = $match;
      return (([t, st1]: [Ty, St]) =>
        Ok(_tuple(t, _Map_set(name, t, new Map<string, Ty>()), st1)) as Result<
          [Ty, Map<string, Ty>, St],
          IErr
        >)(freshVar(st));
    }
    case "PRecord": {
      const { fields } = $match;
      return inferPatRecord(ctx, fields, st);
    }
    case "PCtor": {
      const { ctor, args, ns, span: sp } = $match;
      return _Option_match(
        ns,
        () =>
          _Option_match(
            _Map_get(ctor, ctx.env),
            () =>
              Err(typeErr(`unknown constructor '${ctor}'`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >,
            (sc) =>
              (([curT, st1]: [Ty, St]) =>
                inferPatCtorArgs(ctx, ctor, curT, args, st1, new Map<string, Ty>(), sp))(
                instantiate(sc, st),
              ),
          ),
        (alias) =>
          _Option_match(
            _Map_get(ctor, _Map_getOr(new Map<string, Scheme>(), alias, ctx.ns)),
            () =>
              Err(typeErr(`'${alias}' has no member '${ctor}'`, sp)) as Result<
                [Ty, Map<string, Ty>, St],
                IErr
              >,
            (sc) =>
              (([curT, st1]: [Ty, St]) =>
                inferPatCtorArgs(ctx, ctor, curT, args, st1, new Map<string, Ty>(), sp))(
                instantiate(sc, st),
              ),
          ),
      );
    }
    case "PTuple": {
      const { elems } = $match;
      return inferPatTuple(ctx, elems, st);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "Array", elems, rest, st);
    }
    case "PList": {
      const { elems, rest } = $match;
      return inferSeqPat(ctx, "List", elems, rest, st);
    }
    case "POr": {
      const { alts, span: sp } = $match;
      return inferOrPat(ctx, alts, sp, st);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const unifyOrPatBinding: <B>(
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
  name: B,
  altBindings: Map<B, Ty>,
  bindings: Map<B, Ty>,
  st: St,
  sp: SpanAt,
) => Result<St, IErr> = _curry(
  6,
  <B>(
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
    name: B,
    altBindings: Map<B, Ty>,
    bindings: Map<B, Ty>,
    st: St,
    sp: SpanAt,
  ) =>
    _Option_match(
      _Map_get(name, bindings),
      () => Ok(st) as Result<St, IErr>,
      (prevT) =>
        _Option_match(
          _Map_get(name, altBindings),
          () => Ok(st) as Result<St, IErr>,
          (ty) => u(ctx, prevT, ty, st, sp),
        ),
    ),
);
const unifyOrPatBindings: <B>(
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
  names: B[],
  altBindings: Map<B, Ty>,
  bindings: Map<B, Ty>,
  st: St,
  sp: SpanAt,
) => Result<St, IErr> = _curry(
  6,
  <B>(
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
    names: B[],
    altBindings: Map<B, Ty>,
    bindings: Map<B, Ty>,
    st: St,
    sp: SpanAt,
  ) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(st) as Result<St, IErr>)
        : _v.length >= 1
          ? (([name, ...rest]) =>
              _Result_flatMap(
                (st1) => unifyOrPatBindings(ctx, rest, altBindings, bindings, st1, sp),
                unifyOrPatBinding(ctx, name, altBindings, bindings, st, sp),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(names),
);
const inferOrPatAlts = (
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
  alts: Pattern[],
  i: number,
  t: Ty,
  bindings: Map<string, Ty>,
  st: St,
): Result<St, IErr> =>
  _Option_match(
    _Array_get(i, alts),
    () => Ok(st) as Result<St, IErr>,
    (alt) =>
      _Result_flatMap(
        ([altT, altBindings, st1]) =>
          _Result_flatMap(
            (st2) =>
              _Result_flatMap(
                (st3) => inferOrPatAlts(ctx, alts, i + 1, t, bindings, st3),
                unifyOrPatBindings(
                  ctx,
                  _Map_keys(altBindings),
                  altBindings,
                  bindings,
                  st2,
                  patSpan(alt),
                ),
              ),
            u(ctx, t, altT, st1, patSpan(alt)),
          ),
        inferPat(ctx, alt, st),
      ),
  );
const inferOrPat = (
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
  alts: Pattern[],
  sp: SpanAt,
  st: St,
): Result<[Ty, Map<string, Ty>, St], IErr> =>
  ((_v) =>
    _v.length === 0
      ? (Err(typeErr("or-pattern needs at least one alternative", sp)) as Result<
          [Ty, Map<string, Ty>, St],
          IErr
        >)
      : _v.length >= 1
        ? (([first, ...rest]) =>
            _Result_flatMap(
              ([t, bindings, st1]) =>
                _Result_flatMap(
                  (st2) => Ok(_tuple(t, bindings, st2)) as Result<[Ty, Map<string, Ty>, St], IErr>,
                  inferOrPatAlts(ctx, rest, 0, t, bindings, st1),
                ),
              inferPat(ctx, first, st),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(alts);
const patternBindsOpt: (rest: Option<Pattern>) => string[] = (rest: Option<Pattern>) =>
  _Option_match(
    rest,
    () => [] as string[],
    (r) => patternBinds(r),
  );
const patternBinds: (p: Pattern) => string[] = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat, name } = $loopMatch;
        return _Array_append(name, patternBinds(pat));
      }
      if ($loopMatch._tag === "PBind") {
        const { name } = $loopMatch;
        return [name];
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return _Array_flatMap((f: PatField) => patternBinds(f.pat), fields);
      }
      if ($loopMatch._tag === "PCtor") {
        const { args } = $loopMatch;
        return _Array_flatMap(patternBinds, args);
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return _Array_flatMap(patternBinds, elems);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return _Array_concat(_Array_flatMap(patternBinds, elems), patternBindsOpt(rest));
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest } = $loopMatch;
        return _Array_concat(_Array_flatMap(patternBinds, elems), patternBindsOpt(rest));
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        {
          const $loopMatch = _Array_head(alts);
          if ($loopMatch._tag === "Some") {
            const { value: first } = $loopMatch;
            p = first;
            continue;
          }
          if ($loopMatch._tag === "None") {
            return [] as string[];
          }
          throw new Error("non-exhaustive match");
        }
      }
      return [] as string[];
    }
  }
};
const addAllFrom: <A>(names: A[], set: Set<A>) => Set<A> = _curry(2, <A>(names: A[], set: Set<A>) =>
  ((_v) =>
    _v.length === 0
      ? set
      : _v.length >= 1
        ? (([n, ...rest]) => addAllFrom(rest, _Set_add(n, set)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(names),
);
const paramBound = (p: LamParam, bound: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        const $recur0 = inner;
        const $recur1 = bound;
        p = $recur0;
        bound = $recur1;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return _Set_add(name, bound);
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return addAllFrom(names, bound);
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return addAllFrom(fields, bound);
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return _Set_add(name, bound);
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const lambdaBound = (params: LamParam[], bound: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? bound
      : _v.length >= 1
        ? (([p, ...rest]) => lambdaBound(rest, paramBound(p, bound)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
/**
 * A labeled default names the enclosing scope, not the lambda's own params,
 * so its refs are free in the lambda — the SCC needs that edge (ADR 0098 §2).
 */
const labeledDefaultRefs = (
  params: LamParam[],
  bound: Set<string>,
  acc: Set<string>,
): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([p, ...rest]) =>
            ((_v) =>
              _v._tag === "LPSpanned"
                ? (({ param: inner }) => labeledDefaultRefs([inner, ...rest], bound, acc))(_v)
                : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
                  ? (({ defaultValue: { value: d } }) =>
                      labeledDefaultRefs(rest, bound, freeRefs(d, bound, acc)))(
                      _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
                        defaultValue: Extract<
                          Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                          { _tag: "Some" }
                        >;
                      },
                    )
                  : labeledDefaultRefs(rest, bound, acc))(p))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const loopBound: <A, B>(params: ({ name: A } & B)[], bound: Set<A>) => Set<A> = _curry(
  2,
  <A, B>(params: ({ name: A } & B)[], bound: Set<A>) =>
    reduce(
      _curry(2, (b: Set<A>, p: { name: A } & B) => _Set_add(p.name, b)),
      bound,
      params,
    ),
);
const loopInitRefsFrom = (
  params: LoopParam[],
  i: number,
  bound: Set<string>,
  acc: Set<string>,
): Set<string> => {
  while (true) {
    {
      const $loopMatch = _Array_get(i, params);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: p } = $loopMatch;
        const $recur0 = params;
        const $recur1 = i + 1;
        const $recur2 = bound;
        const $recur3 = freeRefs(p.init, bound, acc);
        params = $recur0;
        i = $recur1;
        bound = $recur2;
        acc = $recur3;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const freeRefsList = (es: Expr[], bound: Set<string>, acc: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([e, ...rest]) => freeRefsList(rest, bound, freeRefs(e, bound, acc)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(es);
const freeRefsFields = (fields: Field[], bound: Set<string>, acc: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([f, ...rest]) => freeRefsFields(rest, bound, freeRefs(f.value, bound, acc)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const freeRefsEntries = (entries: MapEntry[], bound: Set<string>, acc: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([ent, ...rest]) =>
            freeRefsEntries(
              rest,
              bound,
              freeRefs(ent.value, bound, freeRefs(ent.key, bound, acc)),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(entries);
const freeRefsInterpParts = (
  parts: InterpPart[],
  bound: Set<string>,
  acc: Set<string>,
): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1 && _v[0]._tag === "IPLit"
        ? (([, ...rest]) => freeRefsInterpParts(rest, bound, acc))(
            _v as [Extract<InterpPart[][number], { _tag: "IPLit" }>, ...InterpPart[]],
          )
        : _v.length >= 1 && _v[0]._tag === "IPExpr"
          ? (([{ expr: ex }, ...rest]) =>
              freeRefsInterpParts(rest, bound, freeRefs(ex, bound, acc)))(
              _v as [Extract<InterpPart[][number], { _tag: "IPExpr" }>, ...InterpPart[]],
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(parts);
const freeRefsArms = (arms: MatchArm[], bound: Set<string>, acc: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            ((armBound: Set<string>) =>
              ((acc1: Set<string>) =>
                freeRefsArms(rest, bound, freeRefs(arm.body, armBound, acc1)))(
                _Option_match(
                  arm.guard,
                  () => acc,
                  (g) => freeRefs(g, armBound, acc),
                ),
              ))(addAllFrom(patternBinds(arm.pattern), bound)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const freeRefs = (e: Expr, bound: Set<string>, acc: Set<string>): Set<string> =>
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
              ? (({ name }) => (_Set_has(name, bound) ? acc : _Set_add(name, acc)))(_v)
              : _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "op"
                ? (({ args }) => freeRefsList(args, bound, acc))(
                    _v as Extract<Expr, { _tag: "ECall" }> & {
                      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
                    },
                  )
                : _v._tag === "ECall"
                  ? (({ fn, args }) => freeRefsList(args, bound, freeRefs(fn, bound, acc)))(_v)
                  : _v._tag === "ELambda"
                    ? (({ params, body }) =>
                        freeRefs(
                          body,
                          lambdaBound(params, bound),
                          labeledDefaultRefs(params, bound, acc),
                        ))(_v)
                    : _v._tag === "ELetIn"
                      ? (({ name, value, body }) =>
                          ((valueBound: Set<string>) =>
                            ((acc1: Set<string>) => freeRefs(body, _Set_add(name, bound), acc1))(
                              freeRefs(value, valueBound, acc),
                            ))(
                            ((_v) => (_v._tag === "ELambda" ? _Set_add(name, bound) : bound))(
                              value,
                            ),
                          ))(_v)
                      : _v._tag === "ELetBind"
                        ? (({ param, value, body }) =>
                            ((acc1: Set<string>) => freeRefs(body, paramBound(param, bound), acc1))(
                              freeRefs(value, bound, acc),
                            ))(_v)
                        : _v._tag === "EPipe"
                          ? (({ left, right }) =>
                              freeRefs(right, bound, freeRefs(left, bound, acc)))(_v)
                          : _v._tag === "EDo"
                            ? (({ exprs }) => freeRefsList(exprs, bound, acc))(_v)
                            : _v._tag === "ETernary"
                              ? (({ cond, thenE, elseE }) =>
                                  freeRefs(
                                    elseE,
                                    bound,
                                    freeRefs(thenE, bound, freeRefs(cond, bound, acc)),
                                  ))(_v)
                              : _v._tag === "EMatch"
                                ? (({ scrutinee, arms }) =>
                                    freeRefsArms(arms, bound, freeRefs(scrutinee, bound, acc)))(_v)
                                : _v._tag === "ELoop"
                                  ? (({ params, body }) =>
                                      freeRefs(
                                        body,
                                        loopBound(params, bound),
                                        loopInitRefsFrom(params, 0, bound, acc),
                                      ))(_v)
                                  : _v._tag === "ERecur"
                                    ? (({ args }) => freeRefsList(args, bound, acc))(_v)
                                    : _v._tag === "ERecord"
                                      ? (({ fields, spread }) =>
                                          freeRefsFields(
                                            fields,
                                            bound,
                                            _Option_match(
                                              spread,
                                              () => acc,
                                              (s) => freeRefs(s, bound, acc),
                                            ),
                                          ))(_v)
                                      : _v._tag === "EField"
                                        ? (({ target }) => freeRefs(target, bound, acc))(_v)
                                        : _v._tag === "ETuple"
                                          ? (({ elements }) => freeRefsList(elements, bound, acc))(
                                              _v,
                                            )
                                          : _v._tag === "EArr"
                                            ? (({ elements }) =>
                                                freeRefsList(
                                                  map(seqElemExpr, elements),
                                                  bound,
                                                  acc,
                                                ))(_v)
                                            : _v._tag === "EList"
                                              ? (({ elements }) =>
                                                  freeRefsList(
                                                    map(seqElemExpr, elements),
                                                    bound,
                                                    acc,
                                                  ))(_v)
                                              : _v._tag === "ESet"
                                                ? (({ elements }) =>
                                                    freeRefsList(
                                                      map(seqElemExpr, elements),
                                                      bound,
                                                      acc,
                                                    ))(_v)
                                                : _v._tag === "EMap"
                                                  ? (({ entries }) =>
                                                      freeRefsEntries(entries, bound, acc))(_v)
                                                  : _v._tag === "EInterp"
                                                    ? (({ parts }) =>
                                                        freeRefsInterpParts(parts, bound, acc))(_v)
                                                    : (() => {
                                                        throw new Error("non-exhaustive match");
                                                      })())(e);
/**
 * `eq` / `compare` are born obligated: every quantified variable is the
 * operand the runtime walks (ADR 0138). The flag lives on the scheme, not on
 * the shared prelude var id, which other builtins reuse.
 */
const obligateBuiltin: <A, B, C>(
  name: string,
  sc: { rvars: A; vars: B; eq: B; eqRows: A; ord: B; ordRows: A } & C,
) => { rvars: A; vars: B; eq: B; eqRows: A; ord: B; ordRows: A } & C = _curry(
  2,
  <A, B, C>(name: string, sc: { rvars: A; vars: B; eq: B; eqRows: A; ord: B; ordRows: A } & C) =>
    name === "eq"
      ? { ...sc, eq: sc.vars, eqRows: sc.rvars }
      : name === "compare"
        ? { ...sc, ord: sc.vars, ordRows: sc.rvars }
        : sc,
);
const seedBuiltinsFrom = (
  keys: string[],
  builtins: Map<string, Ty>,
  env: Map<string, Scheme>,
  st: St,
): Map<string, Scheme> =>
  ((_v) =>
    _v.length === 0
      ? env
      : _v.length >= 1
        ? (([n, ...rest]) =>
            _Option_match(
              _Map_get(n, builtins),
              () => seedBuiltinsFrom(rest, builtins, env, st),
              (t) =>
                seedBuiltinsFrom(
                  rest,
                  builtins,
                  _Map_set(n, obligateBuiltin(n, generalize(env, t, st, true)), env),
                  st,
                ),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(keys);
const seedBuiltins = (
  builtins: Map<string, Ty>,
  env: Map<string, Scheme>,
  st: St,
): Map<string, Scheme> => seedBuiltinsFrom(_Map_keys(builtins), builtins, env, st);
const seedNsMembersFrom: <A, B, C>(
  keys: A[],
  members: Map<A, Ty>,
  env: Map<B, { ty: Ty; rvars: number[]; vars: number[] } & C>,
  st: St,
  acc: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(
  5,
  <A, B, C>(
    keys: A[],
    members: Map<A, Ty>,
    env: Map<B, { ty: Ty; rvars: number[]; vars: number[] } & C>,
    st: St,
    acc: Map<A, Scheme>,
  ) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([m, ...rest]) =>
              _Option_match(
                _Map_get(m, members),
                () => seedNsMembersFrom(rest, members, env, st, acc),
                (t) =>
                  seedNsMembersFrom(
                    rest,
                    members,
                    env,
                    st,
                    _Map_set(m, generalize(env, t, st, true), acc),
                  ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
);
const seedNsFrom: <A, B, C, D>(
  nsNames: A[],
  namespaces: Map<A, Map<B, Ty>>,
  env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
  st: St,
  acc: Map<A, Map<B, Scheme>>,
) => Map<A, Map<B, Scheme>> = _curry(
  5,
  <A, B, C, D>(
    nsNames: A[],
    namespaces: Map<A, Map<B, Ty>>,
    env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
    st: St,
    acc: Map<A, Map<B, Scheme>>,
  ) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([nsName, ...rest]) =>
              _Option_match(
                _Map_get(nsName, namespaces),
                () => seedNsFrom(rest, namespaces, env, st, acc),
                (members) =>
                  seedNsFrom(
                    rest,
                    namespaces,
                    env,
                    st,
                    _Map_set(
                      nsName,
                      seedNsMembersFrom(_Map_keys(members), members, env, st, new Map<B, Scheme>()),
                      acc,
                    ),
                  ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(nsNames),
);
const seedNs: <A, B, C, D>(
  namespaces: Map<A, Map<B, Ty>>,
  env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
  st: St,
) => Map<A, Map<B, Scheme>> = _curry(
  3,
  <A, B, C, D>(
    namespaces: Map<A, Map<B, Ty>>,
    env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
    st: St,
  ) => seedNsFrom(_Map_keys(namespaces), namespaces, env, st, new Map<A, Map<B, Scheme>>()),
);
const seedNsImportsFrom: <A, B>(aliases: A[], nsImports: Map<A, B>, ns: Map<A, B>) => Map<A, B> =
  _curry(3, <A, B>(aliases: A[], nsImports: Map<A, B>, ns: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? ns
        : _v.length >= 1
          ? (([alias, ...rest]) =>
              _Option_match(
                _Map_get(alias, nsImports),
                () => seedNsImportsFrom(rest, nsImports, ns),
                (members) => seedNsImportsFrom(rest, nsImports, _Map_set(alias, members, ns)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(aliases),
  );
const seedNsImports: <A, B>(nsImports: Map<A, B>, ns: Map<A, B>) => Map<A, B> = _curry(
  2,
  <A, B>(nsImports: Map<A, B>, ns: Map<A, B>) =>
    seedNsImportsFrom(_Map_keys(nsImports), nsImports, ns),
);
const aliasMapFrom = (stmts: Stmt[], acc: Map<string, AliasInfo>): Map<string, AliasInfo> =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SType" && _v.alias._tag === "Some"
                ? (({ name, params, alias: { value: fields } }) =>
                    aliasMapFrom(
                      rest,
                      _Map_set(
                        name,
                        { params: params, fields: fields, expr: None as Option<TypeExpr> },
                        acc,
                      ),
                    ))(
                    _v as Extract<Stmt, { _tag: "SType" }> & {
                      alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
                    },
                  )
                : _v._tag === "SType" && _v.aliasType._tag === "Some"
                  ? (({ name, params, aliasType: { value: te } }) =>
                      aliasMapFrom(
                        rest,
                        _Map_set(
                          name,
                          {
                            params: params,
                            fields: [] as AliasField[],
                            expr: Some(te) as Option<TypeExpr>,
                          },
                          acc,
                        ),
                      ))(
                      _v as Extract<Stmt, { _tag: "SType" }> & {
                        aliasType: Extract<
                          Extract<Stmt, { _tag: "SType" }>["aliasType"],
                          { _tag: "Some" }
                        >;
                      },
                    )
                  : aliasMapFrom(rest, acc))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
/**
 * Remember a variant's payloads so `==` can see a `List` that is not a type
 * argument (ADR 0138). Aliases and opaque types have no constructors.
 */
const noteVariant: <A, B>(
  name: string,
  params: string[],
  ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
  aliasMap: Map<string, AliasInfo>,
  st: St,
) => St = _curry(
  5,
  <A, B>(
    name: string,
    params: string[],
    ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
    aliasMap: Map<string, AliasInfo>,
    st: St,
  ) =>
    ((_v) =>
      _v.length === 0
        ? st
        : (([arm, st1]: [{ params: Ty[]; fields: Ty[] }, St]) => ({
            ...st1,
            variants: _Map_set(name, { arms: [arm] }, st1.variants),
          }))(variantArm(params, ctors, st, aliasMap)))(ctors),
);
/**
 * Local arms win: a type this module declares keeps the payloads it built,
 * and a dep's arm fills in only when this module has none (ADR 0138).
 */
const mergeVariantFrom: <A, B>(keys: A[], extra: Map<A, B>, acc: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], extra: Map<A, B>, acc: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Map_has(k, acc)
                ? mergeVariantFrom(rest, extra, acc)
                : _Option_match(
                    _Map_get(k, extra),
                    () => mergeVariantFrom(rest, extra, acc),
                    (info) => mergeVariantFrom(rest, extra, _Map_set(k, info, acc)),
                  ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
);
const registerCtorsFrom: <A, F>(
  ctors: ({ fields: CtorField[]; name: A } & F)[],
  typeName: string,
  params: string[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<A, Scheme>,
  st: St,
) => [Map<A, Scheme>, St] = _curry(
  6,
  <A, F>(
    ctors: ({ fields: CtorField[]; name: A } & F)[],
    typeName: string,
    params: string[],
    aliasMap: Map<string, AliasInfo>,
    env: Map<A, Scheme>,
    st: St,
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(env, st)
        : _v.length >= 1
          ? (([c, ...rest]) =>
              (([sc, st1]: [Scheme, St]) =>
                registerCtorsFrom(
                  rest,
                  typeName,
                  params,
                  aliasMap,
                  _Map_set(c.name, sc, env),
                  st1,
                ))(ctorScheme(typeName, params, c, st, aliasMap) as [Scheme, St]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(ctors),
);
const registerUserCtorsFrom = (
  stmts: Stmt[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(env, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SType"
                ? (({ name, params, ctors }) =>
                    (([env1, st1]: [Map<string, Scheme>, St]) => {
                      const st2: St = noteVariant(name, params, ctors, aliasMap, st1);
                      return registerUserCtorsFrom(rest, aliasMap, env1, st2);
                    })(registerCtorsFrom(ctors, name, params, aliasMap, env, st)))(_v)
                : registerUserCtorsFrom(rest, aliasMap, env, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
const registerBuiltinCtorGroup: <A, F>(
  ctors: ({ name: A; fields: CtorField[] } & F)[],
  typeName: string,
  params: string[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<A, Scheme>,
  st: St,
) => [Map<A, Scheme>, St] = _curry(
  6,
  <A, F>(
    ctors: ({ name: A; fields: CtorField[] } & F)[],
    typeName: string,
    params: string[],
    aliasMap: Map<string, AliasInfo>,
    env: Map<A, Scheme>,
    st: St,
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(env, st)
        : _v.length >= 1
          ? (([c, ...rest]) =>
              _Map_has(c.name, env)
                ? registerBuiltinCtorGroup(rest, typeName, params, aliasMap, env, st)
                : (([sc, st1]: [Scheme, St]) =>
                    registerBuiltinCtorGroup(
                      rest,
                      typeName,
                      params,
                      aliasMap,
                      _Map_set(c.name, sc, env),
                      st1,
                    ))(ctorScheme(typeName, params, c, st, aliasMap) as [Scheme, St]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(ctors),
);
const registerBuiltinCtorsFrom: <A, F, G>(
  decls: ({
    ctors: ({ name: A; fields: CtorField[] } & F)[];
    name: string;
    params: string[];
  } & G)[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<A, Scheme>,
  st: St,
) => [Map<A, Scheme>, St] = _curry(
  4,
  <A, F, G>(
    decls: ({
      ctors: ({ name: A; fields: CtorField[] } & F)[];
      name: string;
      params: string[];
    } & G)[],
    aliasMap: Map<string, AliasInfo>,
    env: Map<A, Scheme>,
    st: St,
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(env, st)
        : _v.length >= 1
          ? (([d, ...rest]) =>
              (([env1, st1]: [Map<A, Scheme>, St]) =>
                registerBuiltinCtorsFrom(rest, aliasMap, env1, st1))(
                registerBuiltinCtorGroup(d.ctors, d.name, d.params, aliasMap, env, st),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(decls),
);
const registerExternsFrom = (
  stmts: Stmt[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(env, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SExtern"
                ? (({ name, nameSpan, params, typeExpr, doc }) =>
                    (([vars, st0]: [Map<string, Ty>, St]) =>
                      (([t, , st1]: [Ty, Map<string, Ty>, St]) => {
                        const sc: Scheme = generalize(env, t, st1, false);
                        return registerExternsFrom(
                          rest,
                          aliasMap,
                          _Map_set(name, sc, env),
                          recordBinder(nameSpan, sc.ty, "extern", name, doc, st1),
                        );
                      })(
                        typeExprToType(
                          typeExpr,
                          vars,
                          st0,
                          aliasMap,
                          _Set_fromArray([] as string[]),
                        ),
                      ))(
                      reduce(
                        _curry(2, ([vs, s]: [Map<string, Ty>, St], param: string) =>
                          (([v, s1]: [Ty, St]) => _tuple(_Map_set(param, v, vs), s1))(freshVar(s)),
                        ),
                        _tuple(new Map<string, Ty>(), st),
                        params,
                      ),
                    ))(_v)
                : registerExternsFrom(rest, aliasMap, env, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
const letsOfFrom: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) =>
  ((_v) =>
    _v.length === 0
      ? ([] as Stmt[])
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) => (_v._tag === "SLet" ? _Array_prepend(s, letsOfFrom(rest)) : letsOfFrom(rest)))(
              s,
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
const localLetsFrom: (e: Expr) => Stmt[] = (e: Expr) => {
  const collect: (a: Expr, b: Stmt[], c: Set<string>) => Stmt[] = _curry(
    3,
    (current: Expr, acc: Stmt[], seen: Set<string>) => {
      const $match = current;
      switch ($match._tag) {
        case "ELetIn": {
          const { name, nameSpan, annot, value, body, span } = $match;
          return ((_v) =>
            _v._tag === "ELambda" && !_Set_has(name, seen)
              ? collect(
                  body,
                  _Array_append(
                    Ast.SLet(name, nameSpan, annot, value, false, None as Option<string>, span),
                    acc,
                  ),
                  _Set_add(name, seen),
                )
              : acc)(value);
        }
        default: {
          return acc;
        }
      }
    },
  );
  return collect(e, [] as Stmt[], _Set_fromArray([] as string[]));
};
const localTailFrom = (e: Expr, seen: Set<string>): Expr =>
  ((_v) =>
    _v._tag === "ELetIn" &&
    _v.value._tag === "ELambda" &&
    (({ name, body }) => !_Set_has(name, seen))(
      _v as Extract<Expr, { _tag: "ELetIn" }> & {
        value: Extract<Extract<Expr, { _tag: "ELetIn" }>["value"], { _tag: "ELambda" }>;
      },
    )
      ? (({ name, body }) => localTailFrom(body, _Set_add(name, seen)))(
          _v as Extract<Expr, { _tag: "ELetIn" }> & {
            value: Extract<Extract<Expr, { _tag: "ELetIn" }>["value"], { _tag: "ELambda" }>;
          },
        )
      : e)(e);
const localTail: (e: Expr) => Expr = (e: Expr) => localTailFrom(e, _Set_fromArray([] as string[]));
const idxOfFrom = (lets: Stmt[], i0: number, acc0: Map<string, number>): Map<string, number> => {
  let i: number = i0;
  let acc: Map<string, number> = acc0;
  while (true) {
    const _step = ((_v) =>
      _v._tag === "None"
        ? _done(acc)
        : _v._tag === "Some" && _v.value._tag === "SLet"
          ? (({ value: { name } }) => _recur(i + 1, _Map_set(name, i, acc)))(
              _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
              },
            )
          : _v._tag === "Some"
            ? _recur(i + 1, acc)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, lets));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const idxOfMap: (lets: Stmt[]) => Map<string, number> = (lets: Stmt[]) =>
  idxOfFrom(lets, 0, new Map<string, number>());
const depsOf: <A>(letStmt: Stmt, idxOf: Map<string, A>) => A[] = _curry(
  2,
  <A>(letStmt: Stmt, idxOf: Map<string, A>) => {
    const $match = letStmt;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return _Array_flatMap(
          (r: string) =>
            _Option_match(
              _Map_get(r, idxOf),
              () => [] as A[],
              (j) => [j],
            ),
          _Set_toArray(
            freeRefs(value, _Set_fromArray([] as string[]), _Set_fromArray([] as string[])),
          ),
        );
      }
      default: {
        return [] as A[];
      }
    }
  },
);
const adjOf: <A>(lets: Stmt[], idxOf: Map<string, A>) => A[][] = _curry(
  2,
  <A>(lets: Stmt[], idxOf: Map<string, A>) => map((s: Stmt) => depsOf(s, idxOf), lets),
);
const groupOfFrom: <A>(idxs: number[], lets: A[]) => A[] = _curry(
  2,
  <A>(idxs: number[], lets: A[]) =>
    ((_v) =>
      _v.length === 0
        ? ([] as A[])
        : _v.length >= 1
          ? (([i, ...rest]) =>
              _Option_match(
                _Array_get(i, lets),
                () => groupOfFrom(rest, lets),
                (s) => _Array_prepend(s, groupOfFrom(rest, lets)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(idxs),
);
const preBindGroupFrom = (
  group: Stmt[],
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(env, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name }) =>
                    (([v, st1]: [Ty, St]) =>
                      preBindGroupFrom(rest, _Map_set(name, mono(v), env), st1))(freshVar(st)))(_v)
                : preBindGroupFrom(rest, env, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);

const inferMember = (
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
  name: string,
  annot: Option<TypeExpr>,
  value: Expr,
  span: SpanAt,
  st: St,
): Result<[Ty, St], MemberErr> =>
  ((_v) =>
    _v._tag === "Err"
      ? (({ error: e }) => Err({ err: e, st: st }) as Result<[Ty, St], MemberErr>)(_v)
      : _v._tag === "Ok"
        ? (({ value: [t, st1] }) =>
            _Option_match(
              _Map_get(name, ctx.env),
              () =>
                Err({
                  err: typeErr(`internal: missing self-binding for '${name}'`, span),
                  st: st1,
                }) as Result<[Ty, St], MemberErr>,
              (selfSc) =>
                _Result_match(
                  u(ctx, selfSc.ty, t, st1, span),
                  (e) => Err({ err: e, st: st1 }) as Result<[Ty, St], MemberErr>,
                  (st2) =>
                    _Option_match(
                      annot,
                      () => Ok(_tuple(t, st2)) as Result<[Ty, St], MemberErr>,
                      (te) =>
                        (([at, , stA]: [Ty, Map<string, Ty>, St]) =>
                          _Result_match(
                            checkFits(ctx, t, at, stA, annotSpan(te)),
                            (e) => Err({ err: e, st: stA }) as Result<[Ty, St], MemberErr>,
                            (stB) => Ok(_tuple(at, stB)) as Result<[Ty, St], MemberErr>,
                          ))(
                          typeExprToType(
                            te,
                            new Map<string, Ty>(),
                            st2,
                            ctx.aliasMap,
                            _Set_fromArray([] as string[]),
                          ),
                        ),
                    ),
                ),
            ))(_v as Extract<Result<[Ty, St], IErr>, { _tag: "Ok" }>)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(inferExpr(ctx, value, st));
const inferGroupFrom = (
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
  group: Stmt[],
  st: St,
  errs: IErr[],
): [Map<string, Ty>, St, IErr[]] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(new Map<string, Ty>(), st, errs)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name, nameSpan, annot, value, doc, span }) =>
                    ((_v) =>
                      _v._tag === "Err"
                        ? (({ error: me }) =>
                            inferGroupFrom(ctx, rest, me.st, _Array_append(me.err, errs)))(_v)
                        : _v._tag === "Ok"
                          ? (({ value: [pinned, st3] }) =>
                              ((stNamed: St) =>
                                (([restTypes, st4, errs1]: [Map<string, Ty>, St, IErr[]]) =>
                                  _tuple(_Map_set(name, pinned, restTypes), st4, errs1))(
                                  inferGroupFrom(ctx, rest, stNamed, errs),
                                ))(
                                _Str_startsWith("$", name)
                                  ? st3
                                  : recordBinder(nameSpan, pinned, "let", name, doc, st3),
                              ))(_v as Extract<Result<[Ty, St], MemberErr>, { _tag: "Ok" }>)
                          : (() => {
                              throw new Error("non-exhaustive match");
                            })())(inferMember(ctx, name, annot, value, span, st)))(_v)
                : inferGroupFrom(ctx, rest, st, errs))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const dropGroupFrom: <A>(group: Stmt[], env: Map<string, A>) => Map<string, A> = _curry(
  2,
  <A>(group: Stmt[], env: Map<string, A>) =>
    ((_v) =>
      _v.length === 0
        ? env
        : _v.length >= 1
          ? (([s, ...rest]) =>
              ((_v) =>
                _v._tag === "SLet"
                  ? (({ name }) => dropGroupFrom(rest, _Map_delete(name, env)))(_v)
                  : dropGroupFrom(rest, env))(s))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(group),
);
const groupNamesFrom = (group: Stmt[], acc: string[]): string[] =>
  ((_v) =>
    _v.length === 0
      ? acc
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name }) => groupNamesFrom(rest, _Array_append(name, acc)))(_v)
                : groupNamesFrom(rest, acc))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const generalizeGroupFrom = (
  group: Stmt[],
  bodyTypes: Map<string, Ty>,
  preEnv: Map<string, Scheme>,
  env: Map<string, Scheme>,
  names: string[],
  st: St,
): Map<string, Scheme> =>
  ((_v) =>
    _v.length === 0
      ? env
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet"
                ? (({ name, annot }) =>
                    _Option_match(
                      _Map_get(name, bodyTypes),
                      () =>
                        generalizeGroupFrom(
                          rest,
                          bodyTypes,
                          preEnv,
                          _Option_match(
                            _Map_get(name, preEnv),
                            () => env,
                            (sc) => _Map_set(name, sc, env),
                          ),
                          names,
                          st,
                        ),
                      (t) => {
                        const widen: boolean = _Option_match(
                          annot,
                          () => true,
                          () => false,
                        );
                        return generalizeGroupFrom(
                          rest,
                          bodyTypes,
                          preEnv,
                          _Map_set(name, generalizeOver(env, names, t, st, widen), env),
                          names,
                          st,
                        );
                      },
                    ))(_v)
                : generalizeGroupFrom(rest, bodyTypes, preEnv, env, names, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const noteGroupLets = (
  group: Stmt[],
  letOwner: Map<string, SpanAt>,
  st: St,
): [Map<string, SpanAt>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(letOwner, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SLet" && (({ name, value }) => !_Str_startsWith("$", name))(_v)
                ? (({ name, value }) =>
                    ((sp: SpanAt) =>
                      noteGroupLets(rest, _Map_set(name, sp, letOwner), noteLet(sp, st)))(
                      exprSpan(value),
                    ))(_v)
                : noteGroupLets(rest, letOwner, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(group);
const processGroupsFrom = (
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
  sccs: number[][],
  lets: Stmt[],
  st: St,
  errs: IErr[],
): [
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
] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(ctx, st, errs)
      : _v.length >= 1
        ? (([comp, ...restSccs]) =>
            ((group: Stmt[]) =>
              (([preEnv, st1]: [Map<string, Scheme>, St]) => {
                const preCtx = ctxWithGroup(ctx, preEnv, groupNamesFrom(group, [] as string[]));
                return (([bodyTypes, st2, errs1]: [Map<string, Ty>, St, IErr[]]) => {
                  const finalEnv: Map<string, Scheme> = generalizeGroupFrom(
                    group,
                    bodyTypes,
                    preEnv,
                    dropGroupFrom(group, preEnv),
                    ctx.scopeNames,
                    st2,
                  );
                  return (([finalOwner, st3]: [Map<string, SpanAt>, St]) =>
                    processGroupsFrom(
                      ctxWithLets(ctx, finalEnv, finalOwner),
                      restSccs,
                      lets,
                      st3,
                      errs1,
                    ))(noteGroupLets(group, ctx.letOwner, st2));
                })(inferGroupFrom(preCtx, group, st1, errs));
              })(preBindGroupFrom(group, ctx.env, st)))(groupOfFrom(comp, lets)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(sccs);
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
                                u(ctx, t, tUnit, st1, span),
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
const seedImportsFrom: <A, B>(keys: A[], imports: Map<A, B>, env: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], imports: Map<A, B>, env: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? env
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Option_match(
                _Map_get(k, imports),
                () => seedImportsFrom(rest, imports, env),
                (sc) => seedImportsFrom(rest, imports, _Map_set(k, sc, env)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
);
/**
 * Re-point a dep alias's OWN type references at the dep. A field written in
 * the dep names a sibling alias BARE (`letSpans: Map<string, SpanAt>`), but the
 * seeded table lives in the IMPORTER, where that bare name means nothing — so
 * `SpanAt` would lower nominally and then refuse to unify with the row it
 * stands for. src/schemes.ts has no such problem: it expands an alias in the
 * DECLARING module's scope (`TypeScope`), where the sibling is in plain sight.
 * Qualifying the reference at seed time is that same resolution, done once and
 * carried in the TypeExpr, so nothing downstream needs a scope threaded
 * through it.
 *
 * Only names the dep declares as ALIASES move: a variant crosses under its
 * bare name already, and a type PARAM is lowercase and never an alias key.
 */
const qualifyTe: <A>(te: TypeExpr, alias: string, from: Map<string, A>) => TypeExpr = _curry(
  3,
  <A>(te: TypeExpr, alias: string, from: Map<string, A>) => {
    const $match = te;
    switch ($match._tag) {
      case "TyName": {
        const { name, span: sp } = $match;
        return _Map_has(name, from) ? Ast.TyQual(alias, name, sp, [] as TypeExpr[], sp) : te;
      }
      case "TyApp": {
        const { ctor, args, span: sp } = $match;
        const args1: TypeExpr[] = map((a: TypeExpr) => qualifyTe(a, alias, from), args);
        return _Map_has(ctor, from)
          ? Ast.TyQual(alias, ctor, sp, args1, sp)
          : Ast.TyApp(ctor, args1, sp);
      }
      case "TyArrow": {
        const { from: fromTe, to: toTe, span: sp } = $match;
        return Ast.TyArrow(qualifyTe(fromTe, alias, from), qualifyTe(toTe, alias, from), sp);
      }
      case "TyTuple": {
        const { elems, span: sp } = $match;
        return Ast.TyTuple(
          map((e: TypeExpr) => qualifyTe(e, alias, from), elems),
          sp,
        );
      }
      case "TyList": {
        const { elem, span: sp } = $match;
        return Ast.TyList(qualifyTe(elem, alias, from), sp);
      }
      case "TyUnion": {
        const { members, span: sp } = $match;
        return Ast.TyUnion(
          map((m: TypeExpr) => qualifyTe(m, alias, from), members),
          sp,
        );
      }
      case "TyQual": {
        const { alias: inner, name, nameSpan: nsp, args, span: sp } = $match;
        const args1: TypeExpr[] = map((a: TypeExpr) => qualifyTe(a, alias, from), args);
        return _Map_has(`${inner}.${name}`, from)
          ? Ast.TyQual(alias, `${inner}.${name}`, nsp, args1, sp)
          : Ast.TyQual(inner, name, nsp, args1, sp);
      }
      default: {
        return te;
      }
    }
  },
);
const qualifyField: <A, B>(
  fld: { fieldType: TypeExpr } & B,
  alias: string,
  from: Map<string, A>,
) => { fieldType: TypeExpr } & B = _curry(
  3,
  <A, B>(fld: { fieldType: TypeExpr } & B, alias: string, from: Map<string, A>) => ({
    ...fld,
    fieldType: qualifyTe(fld.fieldType, alias, from),
  }),
);
const qualifyInfo: <A, B, C, D>(
  info: { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & C)[]; params: A } & D,
  alias: string,
  from: Map<string, B>,
) => { params: A; fields: ({ fieldType: TypeExpr } & C)[]; expr: Option<TypeExpr> } = _curry(
  3,
  <A, B, C, D>(
    info: { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & C)[]; params: A } & D,
    alias: string,
    from: Map<string, B>,
  ) => ({
    params: info.params,
    fields: map((f: { fieldType: TypeExpr } & C) => qualifyField(f, alias, from), info.fields),
    expr: _Option_map((te: TypeExpr) => qualifyTe(te, alias, from), info.expr),
  }),
);
const qualAliasSeedFrom: <A, B, C>(
  names: string[],
  alias: string,
  from: Map<
    string,
    { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & B)[]; params: A } & C
  >,
  acc: Map<string, { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }>,
) => Map<string, { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }> =
  _curry(
    4,
    <A, B, C>(
      names: string[],
      alias: string,
      from: Map<
        string,
        { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & B)[]; params: A } & C
      >,
      acc: Map<
        string,
        { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }
      >,
    ) =>
      ((_v) =>
        _v.length === 0
          ? acc
          : _v.length >= 1
            ? (([n, ...rest]) =>
                qualAliasSeedFrom(
                  rest,
                  alias,
                  from,
                  _Option_match(
                    _Map_get(n, from),
                    () => acc,
                    (info) => _Map_set(`${alias}.${n}`, qualifyInfo(info, alias, from), acc),
                  ),
                ))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(names),
  );
const qualAliasSeed: <A, B, C, D>(
  stmts: Stmt[],
  quals: Map<
    string,
    {
      aliases: Map<
        string,
        { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & B)[]; params: A } & C
      >;
    } & D
  >,
  acc: Map<string, { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }>,
) => Map<string, { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }> =
  _curry(
    3,
    <A, B, C, D>(
      stmts: Stmt[],
      quals: Map<
        string,
        {
          aliases: Map<
            string,
            { expr: Option<TypeExpr>; fields: ({ fieldType: TypeExpr } & B)[]; params: A } & C
          >;
        } & D
      >,
      acc: Map<
        string,
        { params: A; fields: ({ fieldType: TypeExpr } & B)[]; expr: Option<TypeExpr> }
      >,
    ) =>
      ((_v) =>
        _v.length === 0
          ? acc
          : _v.length >= 1
            ? (([s, ...rest]) =>
                qualAliasSeed(
                  rest,
                  quals,
                  ((_v) =>
                    _v._tag === "SImportNs"
                      ? (({ alias }) =>
                          _Option_match(
                            _Map_get(alias.name, quals),
                            () => acc,
                            (dep) =>
                              qualAliasSeedFrom(
                                _Map_keys(dep.aliases),
                                alias.name,
                                dep.aliases,
                                acc,
                              ),
                          ))(_v)
                      : acc)(s),
                ))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(stmts),
  );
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
/**
 * Full inference result — the metadata the TS backend needs on top of `env`
 * (ADR 0090), including `letParams` (ADR 0035).
 */
const runInferImports: <A, B>(
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  imports: Map<string, Scheme>,
  nsImports: Map<string, Map<string, Scheme>>,
  quals: Map<
    string,
    {
      aliases: Map<string, { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A>;
    } & B
  >,
  pluginsOpt: Option<HostPlugin[]>,
  importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
) => Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
  },
  IErr[]
> = _curry(
  9,
  <A, B>(
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    imports: Map<string, Scheme>,
    nsImports: Map<string, Map<string, Scheme>>,
    quals: Map<
      string,
      {
        aliases: Map<
          string,
          { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A
        >;
      } & B
    >,
    pluginsOpt: Option<HostPlugin[]>,
    importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
  ) => {
    const plugins: {
      name: string;
      parse: Option<
        (
          a: LocTok[],
          b: number,
          c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
        ) => Result<Option<[Expr, number]>, PErr>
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
    }[] = resolvePluginsDefault(pluginsOpt);
    const st0: St = mkSt(1000);
    const env0: Map<string, Scheme> = seedBuiltins(builtins, new Map<string, Scheme>(), st0);
    const ns0: Map<string, Map<string, Scheme>> = seedNsImports(
      nsImports,
      seedNs(namespaces, env0, st0),
    );
    const aliasMap: Map<string, AliasInfo> = aliasMapFrom(
      stmts,
      qualAliasSeed(stmts, quals, new Map<string, AliasInfo>()),
    );
    return (([env1, st1]: [Map<string, Scheme>, St]) =>
      (([env2, st2]: [Map<string, Scheme>, St]) =>
        (([env3, st3]: [Map<string, Scheme>, St]) => {
          const env4: Map<string, Scheme> = seedImportsFrom(_Map_keys(imports), imports, env3);
          const st3b: St = {
            ...st3,
            variants: mergeVariantFrom(_Map_keys(importedVariants), importedVariants, st3.variants),
          };
          const lets: Stmt[] = letsOfFrom(stmts);
          const idxOf: Map<string, number> = idxOfMap(lets);
          const sccs: number[][] = stronglyConnected(adjOf(lets, idxOf));
          const localNames: Set<string> = localBinderNames(stmts);
          return (([finalCtx, st4, errs]: [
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
            (([st5, errs1]: [St, IErr[]]) =>
              ((_v) =>
                _v.length === 0
                  ? (Ok({
                      env: finalCtx.env,
                      types: zonkRecorded(st5),
                      stmts: applyMarks(stmts, st5.marks),
                      aliases: aliasMap,
                      letParams: resolveLetParams(st5),
                      variants: st5.variants,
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
                    >))(errs1))(inferExprStmtsFrom(finalCtx, stmts, st4, errs)))(
            processGroupsFrom(
              {
                env: env4,
                open: openMode,
                ns: ns0,
                aliasMap: aliasMap,
                plugins: plugins,
                ops: env0,
                loopStack: [] as Ty[][],
                letOwner: new Map<string, SpanAt>(),
                localNames: localNames,
                scopeNames: _Set_toArray(localNames),
              },
              sccs,
              lets,
              st3b,
              noErrs,
            ),
          );
        })(registerExternsFrom(stmts, aliasMap, env2, st2)))(
        registerBuiltinCtorsFrom(builtinDeclsFor(stmts), aliasMap, env1, st1),
      ))(registerUserCtorsFrom(stmts, aliasMap, env0, st0));
  },
);
/**
 * Every record alias a module's own type expressions can name: its
 * declarations plus each namespace import's, qualified (`Types.St`). An
 * importer seeds from THIS map rather than the dep's declarations alone, so a
 * qualified name inside a dep's alias still expands (`Infer.Types.St`).
 */
export const scopeAliases: <A, B>(
  stmts: Stmt[],
  quals: Map<
    string,
    {
      aliases: Map<string, { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A>;
    } & B
  >,
) => Map<string, AliasInfo> = _curry(
  2,
  <A, B>(
    stmts: Stmt[],
    quals: Map<
      string,
      {
        aliases: Map<
          string,
          { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A
        >;
      } & B
    >,
  ) => aliasMapFrom(stmts, qualAliasSeed(stmts, quals, new Map<string, AliasInfo>())),
);
/**
 * Env-only view — the shape every existing caller (compile.mochi,
 * module.mochi) and the host façades expect.
 */
export const inferProgramImports: <A, B>(
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  imports: Map<string, Scheme>,
  nsImports: Map<string, Map<string, Scheme>>,
  quals: Map<
    string,
    {
      aliases: Map<string, { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A>;
    } & B
  >,
  pluginsOpt: Option<HostPlugin[]>,
  importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
) => Result<Map<string, Scheme>, IErr[]> = _curry(
  9,
  <A, B>(
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    imports: Map<string, Scheme>,
    nsImports: Map<string, Map<string, Scheme>>,
    quals: Map<
      string,
      {
        aliases: Map<
          string,
          { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A
        >;
      } & B
    >,
    pluginsOpt: Option<HostPlugin[]>,
    importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
  ) =>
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
    ),
);

const emptyQuals: Map<string, QualScope> = new Map<string, QualScope>();
/**
 * Variant payloads published by imported modules (ADR 0138). Pinned so an
 * empty map does not generalize to `Map<unknown, unknown>`.
 */
const noVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }> = new Map<
  string,
  { arms: { params: Ty[]; fields: Ty[] }[] }
>();
const inferProgram$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
): Result<Map<string, Scheme>, IErr[]> =>
  inferProgramImports(
    stmts,
    builtins,
    namespaces,
    openMode,
    new Map<string, Scheme>(),
    new Map<string, Map<string, Scheme>>(),
    emptyQuals,
    None as Option<HostPlugin[]>,
    noVariants,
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
/**
 * The imports-aware full result — what the TS GRAPH driver needs (ADR 0090).
 * `inferProgramImports` throws away everything but `env`; a module in a graph
 * still has to annotate from its span -> type table, so the driver calls this
 * instead and reads `env` off the record itself.
 */
export const inferProgramImportsTypes: <A, B>(
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  openMode: boolean,
  imports: Map<string, Scheme>,
  nsImports: Map<string, Map<string, Scheme>>,
  quals: Map<
    string,
    {
      aliases: Map<string, { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A>;
    } & B
  >,
  pluginsOpt: Option<HostPlugin[]>,
  importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
) => Result<
  {
    env: Map<string, Scheme>;
    types: TypeAt[];
    stmts: Stmt[];
    aliases: Map<string, AliasInfo>;
    letParams: TypeAt[];
    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
  },
  IErr[]
> = _curry(
  9,
  <A, B>(
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    openMode: boolean,
    imports: Map<string, Scheme>,
    nsImports: Map<string, Map<string, Scheme>>,
    quals: Map<
      string,
      {
        aliases: Map<
          string,
          { expr: Option<TypeExpr>; fields: AliasField[]; params: string[] } & A
        >;
      } & B
    >,
    pluginsOpt: Option<HostPlugin[]>,
    importedVariants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>,
  ) =>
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
    emptyQuals,
    None as Option<HostPlugin[]>,
    noVariants,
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
    emptyQuals,
    pluginsOpt,
    noVariants,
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
  inferProgramImports(
    stmts,
    builtins,
    namespaces,
    openMode,
    new Map<string, Scheme>(),
    new Map<string, Map<string, Scheme>>(),
    emptyQuals,
    pluginsOpt,
    noVariants,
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
