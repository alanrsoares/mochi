import type { LocTok } from "../lexer/lexer";
import type { Expr } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi, FormatHooks } from "../format/format-api";
import type { PErr } from "../parser/cursor";
import type { IErr } from "../infer/infer-err";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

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
  _Array_some,
  _Map_has,
  _Map_set,
  _PMap,
  _P_MIN,
  _Set_has,
  _Str_contains,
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
  _pRead,
  _pSame,
  _pTrieOf,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import { jsxPlugin } from "./plugins/jsx";
import { preactPlugin } from "./plugins/preact";
import { reReducedPlugin } from "./plugins/re-reduced";
import { styledCvaPlugin } from "./plugins/styled-cva";
const DEFAULT_PLUGINS = [jsxPlugin];
/**
 * Vendor adapters remain opt-in. Exporting them from the self-hosted graph
 * makes their hooks available to hosts without making the hooks part of the
 * language's default surface.
 */
export const PREACT_PLUGIN = preactPlugin;
export const RE_REDUCED_PLUGIN = reReducedPlugin;
export const STYLED_CVA_PLUGIN = styledCvaPlugin;
/**
 * A caller plugin named like builtin `b` takes its slot (ADR 0049).
 */
const shadowing: <A, B>(ps: ({ name: A } & B)[], b: { name: A } & B) => { name: A } & B = _curry(
  2,
  <A, B>(ps: ({ name: A } & B)[], b: { name: A } & B) => {
    const $match = _Array_find((p: { name: A } & B) => eq(p.name, b.name), ps);
    switch ($match._tag) {
      case "Some": {
        const { value: p } = $match;
        return p;
      }
      case "None": {
        return b;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
/**
 * `pluginsOpt` is Option [LanguagePlugin]: None = default, Some([]) = opt-out.
 * Otherwise builtins first, each replaced in place by a same-named caller
 * plugin (a hook-less stub disables it), then the rest of the caller list.
 */
export const resolvePlugins: <A, B>(
  pluginsOpt: Option<({ name: A } & B)[]>,
  builtins: ({ name: A } & B)[],
) => ({ name: A } & B)[] = _curry(
  2,
  <A, B>(pluginsOpt: Option<({ name: A } & B)[]>, builtins: ({ name: A } & B)[]) => {
    const $match = pluginsOpt;
    switch ($match._tag) {
      case "None": {
        return builtins;
      }
      case "Some": {
        const { value: ps } = $match;
        return length(ps) === 0
          ? ([] as ({ name: A } & B)[])
          : _Array_concat(
              map((b: { name: A } & B) => shadowing(ps, b), builtins),
              filter(
                (p: { name: A } & B) =>
                  !_Array_some((b: { name: A } & B) => eq(b.name, p.name), builtins),
                ps,
              ),
            );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
export const resolvePluginsDefault: <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => {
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
      a: B,
      b: Expr[],
      c: Option<string>,
      d: St,
      e: {
        passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
        inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
        inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
      } & E,
    ) => Result<Option<[Ty, St]>, IErr>
  >;
  format: Option<C>;
  formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
  dtsBinding: Option<D>;
  bindingType: Option<
    (
      a: Expr,
      b: Ty,
      c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
    ) => Option<string>
  >;
  typeNames: [string, string][];
}[] = <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => resolvePlugins(pluginsOpt, DEFAULT_PLUGINS);
/**
 * Collect parse hooks (skip plugins with None parse).
 */
const parseHooksFrom: <A, B>(plugins: ({ parse: Option<A> } & B)[], i: number, acc: A[]) => A[] =
  _curry(3, <A, B>(plugins: ({ parse: Option<A> } & B)[], i: number, acc: A[]) => {
    const $match = _Array_get(i, plugins);
    if ($match._tag === "None") {
      return acc;
    }
    if ($match._tag === "Some") {
      const {
        value: { parse },
      } = $match as Extract<Option<{ parse: Option<A> } & B>, { _tag: "Some" }>;
      const $match$ = parse;
      switch ($match$._tag) {
        case "Some": {
          const { value: hook } = $match$;
          return parseHooksFrom(plugins, i + 1, _Array_append(hook, acc));
        }
        case "None": {
          return parseHooksFrom(plugins, i + 1, acc);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  });
export const parseHooksOf: <A, B>(plugins: ({ parse: Option<A> } & B)[]) => A[] = <A, B>(
  plugins: ({ parse: Option<A> } & B)[],
) => parseHooksFrom(plugins, 0, [] as A[]);
const inferHooksFrom: <A, B>(
  plugins: ({ inferCall: Option<A> } & B)[],
  i: number,
  acc: A[],
) => A[] = _curry(3, <A, B>(plugins: ({ inferCall: Option<A> } & B)[], i: number, acc: A[]) => {
  const $match = _Array_get(i, plugins);
  switch ($match._tag) {
    case "None": {
      return acc;
    }
    case "Some": {
      const { value: p } = $match;
      const $match$ = p.inferCall;
      switch ($match$._tag) {
        case "Some": {
          const { value: hook } = $match$;
          return inferHooksFrom(plugins, i + 1, _Array_append(hook, acc));
        }
        case "None": {
          return inferHooksFrom(plugins, i + 1, acc);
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
});
export const inferCallHooksOf: <A, B>(plugins: ({ inferCall: Option<A> } & B)[]) => A[] = <A, B>(
  plugins: ({ inferCall: Option<A> } & B)[],
) => inferHooksFrom(plugins, 0, [] as A[]);
/**
 * First hook to claim wins. Ok(None) = fall through; Ok(Some((e, pos))) =
 * claimed; Err = parse diagnostic. `parseExpr` is (toks, pos) -> Result.
 */
export const runParseHooks: <A, B, C, D, E>(
  hooks: ((a: A, b: B, c: C) => Result<Option<D>, E>)[],
  toks: A,
  pos: B,
  parseExpr: C,
) => Result<Option<D>, E> = _curry(
  4,
  <A, B, C, D, E>(
    hooks: ((a: A, b: B, c: C) => Result<Option<D>, E>)[],
    toks: A,
    pos: B,
    parseExpr: C,
  ) => {
    const $match = hooks;
    if ($match.length === 0) {
      return Ok(None) as Result<Option<D>, E>;
    }
    if ($match.length >= 1) {
      const [hook, ...rest] = $match;
      const $match$ = hook(toks, pos, parseExpr);
      switch ($match$._tag) {
        case "Err": {
          const { error: e } = $match$;
          return Err(e) as Result<Option<D>, E>;
        }
        case "Ok": {
          const { value: v } = $match$;
          const $match$$ = v;
          switch ($match$$._tag) {
            case "None": {
              return runParseHooks(rest, toks, pos, parseExpr);
            }
            case "Some": {
              const { value: claim } = $match$$;
              return Ok(Some(claim) as Option<D>) as Result<Option<D>, E>;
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
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * First hook to claim wins. Ok(None) = fall through to core call inference.
 */
export const runInferCallHooks: <A, B, C, D, E, F, G>(
  hooks: ((a: A, b: B, c: C, d: D, e: E) => Result<Option<F>, G>)[],
  fn: A,
  args: B,
  origin: C,
  st: D,
  api: E,
) => Result<Option<F>, G> = _curry(
  6,
  <A, B, C, D, E, F, G>(
    hooks: ((a: A, b: B, c: C, d: D, e: E) => Result<Option<F>, G>)[],
    fn: A,
    args: B,
    origin: C,
    st: D,
    api: E,
  ) => {
    const $match = hooks;
    if ($match.length === 0) {
      return Ok(None) as Result<Option<F>, G>;
    }
    if ($match.length >= 1) {
      const [hook, ...rest] = $match;
      const $match$ = hook(fn, args, origin, st, api);
      switch ($match$._tag) {
        case "Err": {
          const { error: e } = $match$;
          return Err(e) as Result<Option<F>, G>;
        }
        case "Ok": {
          const { value: v } = $match$;
          const $match$$ = v;
          switch ($match$$._tag) {
            case "None": {
              return runInferCallHooks(rest, fn, args, origin, st, api);
            }
            case "Some": {
              const { value: claim } = $match$$;
              return Ok(Some(claim) as Option<F>) as Result<Option<F>, G>;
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
    }
    throw new Error("non-exhaustive match");
  },
);
const formatHooksFrom: <A, B>(plugins: ({ format: Option<A> } & B)[], i: number, acc: A[]) => A[] =
  _curry(3, <A, B>(plugins: ({ format: Option<A> } & B)[], i: number, acc: A[]) => {
    const $match = _Array_get(i, plugins);
    switch ($match._tag) {
      case "None": {
        return acc;
      }
      case "Some": {
        const { value: p } = $match;
        const $match$ = p.format;
        switch ($match$._tag) {
          case "Some": {
            const { value: hook } = $match$;
            return formatHooksFrom(plugins, i + 1, _Array_append(hook, acc));
          }
          case "None": {
            return formatHooksFrom(plugins, i + 1, acc);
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
  });
const formatDocHooksFrom: <A, B>(
  plugins: ({ formatDoc: Option<A> } & B)[],
  i: number,
  acc: A[],
) => A[] = _curry(3, <A, B>(plugins: ({ formatDoc: Option<A> } & B)[], i: number, acc: A[]) => {
  const $match = _Array_get(i, plugins);
  switch ($match._tag) {
    case "None": {
      return acc;
    }
    case "Some": {
      const { value: p } = $match;
      const $match$ = p.formatDoc;
      switch ($match$._tag) {
        case "Some": {
          const { value: hook } = $match$;
          return formatDocHooksFrom(plugins, i + 1, _Array_append(hook, acc));
        }
        case "None": {
          return formatDocHooksFrom(plugins, i + 1, acc);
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
});
/**
 * Both kinds of format hook (ADR 0112): `rewrite` swaps a node for another
 * before layout, `layout` prints a node itself.
 */
const formatHooksOf: <C>(
  plugins: ({
    formatDoc: Option<
      (
        a: Expr,
        b: {
          exprD: (a: Expr) => Doc;
          memberD: (a: Expr) => Doc;
          flat: (a: Doc) => string;
          strLit: (a: string) => string;
          sourceText: (a: number, b: number) => string;
          commented: (a: Expr) => boolean;
        },
      ) => Option<Doc>
    >;
    format: Option<(a: Expr) => Option<Expr>>;
  } & C)[],
) => FormatHooks = <C>(
  plugins: ({
    formatDoc: Option<
      (
        a: Expr,
        b: {
          exprD: (a: Expr) => Doc;
          memberD: (a: Expr) => Doc;
          flat: (a: Doc) => string;
          strLit: (a: string) => string;
          sourceText: (a: number, b: number) => string;
          commented: (a: Expr) => boolean;
        },
      ) => Option<Doc>
    >;
    format: Option<(a: Expr) => Option<Expr>>;
  } & C)[],
) => ({
  rewrite: formatHooksFrom(plugins, 0, [] as ((a: Expr) => Option<Expr>)[]),
  layout: formatDocHooksFrom(
    plugins,
    0,
    [] as ((
      a: Expr,
      b: {
        exprD: (a: Expr) => Doc;
        memberD: (a: Expr) => Doc;
        flat: (a: Doc) => string;
        strLit: (a: string) => string;
        sourceText: (a: number, b: number) => string;
        commented: (a: Expr) => boolean;
      },
    ) => Option<Doc>)[],
  ),
});
/**
 * The format hooks a caller's `pluginsOpt` resolves to (builtins included).
 */
export const formatHooksFor: <B, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<(a: Expr) => Option<Expr>>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => FormatHooks = <B, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<(a: Expr) => Option<Expr>>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => formatHooksOf(resolvePluginsDefault(pluginsOpt));
const dtsHooksFrom: <A, B>(plugins: ({ dtsBinding: Option<A> } & B)[], i: number, acc: A[]) => A[] =
  _curry(3, <A, B>(plugins: ({ dtsBinding: Option<A> } & B)[], i: number, acc: A[]) => {
    const $match = _Array_get(i, plugins);
    switch ($match._tag) {
      case "None": {
        return acc;
      }
      case "Some": {
        const { value: p } = $match;
        const $match$ = p.dtsBinding;
        switch ($match$._tag) {
          case "Some": {
            const { value: hook } = $match$;
            return dtsHooksFrom(plugins, i + 1, _Array_append(hook, acc));
          }
          case "None": {
            return dtsHooksFrom(plugins, i + 1, acc);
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
  });
export const dtsHooksFor: <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => D[] = <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => dtsHooksFrom(resolvePluginsDefault(pluginsOpt), 0, [] as D[]);
/**
 * First hook to claim wins: `Some(rewritten)` replaces the node for printing.
 */
export const runFormatHooks: <A, B>(hooks: ((a: A) => Option<B>)[], e: A) => Option<B> = _curry(
  2,
  <A, B>(hooks: ((a: A) => Option<B>)[], e: A) => {
    const $match = hooks;
    if ($match.length === 0) {
      return None;
    }
    if ($match.length >= 1) {
      const [hook, ...rest] = $match;
      const $match$ = hook(e);
      switch ($match$._tag) {
        case "Some": {
          const { value: out } = $match$;
          return Some(out) as Option<B>;
        }
        case "None": {
          return runFormatHooks(rest, e);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * First hook to claim wins: `Some(doc)` is the node's layout.
 */
export const runFormatDocHooks: <A, B, C>(
  hooks: ((a: A, b: B) => Option<C>)[],
  e: A,
  api: B,
) => Option<C> = _curry(3, <A, B, C>(hooks: ((a: A, b: B) => Option<C>)[], e: A, api: B) => {
  const $match = hooks;
  if ($match.length === 0) {
    return None;
  }
  if ($match.length >= 1) {
    const [hook, ...rest] = $match;
    const $match$ = hook(e, api);
    switch ($match$._tag) {
      case "Some": {
        const { value: doc } = $match$;
        return Some(doc) as Option<C>;
      }
      case "None": {
        return runFormatDocHooks(rest, e, api);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  throw new Error("non-exhaustive match");
});
/**
 * First hook to claim wins: `Some(ts)` is the binding's declared type text.
 */
export const runDtsHooks: <A, B, C, D, E>(
  hooks: ((a: A, b: B, c: C, d: D) => Option<E>)[],
  name: A,
  value: B,
  ty: C,
  api: D,
) => Option<E> = _curry(
  5,
  <A, B, C, D, E>(
    hooks: ((a: A, b: B, c: C, d: D) => Option<E>)[],
    name: A,
    value: B,
    ty: C,
    api: D,
  ) => {
    const $match = hooks;
    if ($match.length === 0) {
      return None;
    }
    if ($match.length >= 1) {
      const [hook, ...rest] = $match;
      const $match$ = hook(name, value, ty, api);
      switch ($match$._tag) {
        case "Some": {
          const { value: ts } = $match$;
          return Some(ts) as Option<E>;
        }
        case "None": {
          return runDtsHooks(rest, name, value, ty, api);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const bindingHooksFrom: <A, B>(
  plugins: ({ bindingType: Option<A> } & B)[],
  i: number,
  acc: A[],
) => A[] = _curry(3, <A, B>(plugins: ({ bindingType: Option<A> } & B)[], i: number, acc: A[]) => {
  const $match = _Array_get(i, plugins);
  switch ($match._tag) {
    case "None": {
      return acc;
    }
    case "Some": {
      const { value: p } = $match;
      const $match$ = p.bindingType;
      switch ($match$._tag) {
        case "Some": {
          const { value: hook } = $match$;
          return bindingHooksFrom(plugins, i + 1, _Array_append(hook, acc));
        }
        case "None": {
          return bindingHooksFrom(plugins, i + 1, acc);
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
});
/**
 * `names` with the TypeScript of each type that the plugins make. A name in
 * `declared` is left out: a module declares a type of that name too, and inference
 * does not keep which one a value has (ADR 0326). The same is true for a name that two
 * plugins spell in two ways. A text with a space, such as a union, gets parentheses.
 */
export const withPluginTypes: <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
  declared: Set<string>,
  names: Map<string, string>,
) => Map<string, string> = _curry(
  3,
  <B, C, D, E, F>(
    pluginsOpt: Option<
      {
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
            a: B,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: {
              passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
              inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
              inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
            } & E,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<C>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<D>;
        bindingType: Option<
          (
            a: Expr,
            b: Ty,
            c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
          ) => Option<string>
        >;
        typeNames: [string, string][];
      }[]
    >,
    declared: Set<string>,
    names: Map<string, string>,
  ) => {
    const made: [string, string][] = _Array_flatMap(
      (p: {
        typeNames: [string, string][];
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
            a: B,
            b: Expr[],
            c: Option<string>,
            d: St,
            e: {
              passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
              inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
              inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
            } & E,
          ) => Result<Option<[Ty, St]>, IErr>
        >;
        format: Option<C>;
        formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
        dtsBinding: Option<D>;
        bindingType: Option<
          (
            a: Expr,
            b: Ty,
            c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
          ) => Option<string>
        >;
      }) => p.typeNames,
      resolvePluginsDefault(pluginsOpt),
    );
    return reduce(
      _curry(2, (acc: Map<string, string>, [name, text]: [string, string]) =>
        _Set_has(name, declared) ||
        _Map_has(name, acc) ||
        _Array_some(([n, other]: [string, string]) => n === name && other !== text, made)
          ? acc
          : _Map_set(name, _Str_contains(" ", text) ? `(${text})` : text, acc),
      ),
      names,
      made,
    );
  },
);
export const bindingHooksFor: <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) => ((
  a: Expr,
  b: Ty,
  c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
) => Option<string>)[] = <B, C, D, E, F>(
  pluginsOpt: Option<
    {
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
          a: B,
          b: Expr[],
          c: Option<string>,
          d: St,
          e: {
            passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
            inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
            inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
          } & E,
        ) => Result<Option<[Ty, St]>, IErr>
      >;
      format: Option<C>;
      formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
      dtsBinding: Option<D>;
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
        ) => Option<string>
      >;
      typeNames: [string, string][];
    }[]
  >,
) =>
  bindingHooksFrom(
    resolvePluginsDefault(pluginsOpt),
    0,
    [] as ((
      a: Expr,
      b: Ty,
      c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & F,
    ) => Option<string>)[],
  );
/**
 * First hook to claim wins: `Some(ts)` replaces the binding's TS type.
 */
export const runBindingHooks: <A, B, C, D>(
  hooks: ((a: A, b: B, c: C) => Option<D>)[],
  value: A,
  ty: B,
  api: C,
) => Option<D> = _curry(
  4,
  <A, B, C, D>(hooks: ((a: A, b: B, c: C) => Option<D>)[], value: A, ty: B, api: C) => {
    const $match = hooks;
    if ($match.length === 0) {
      return None;
    }
    if ($match.length >= 1) {
      const [hook, ...rest] = $match;
      const $match$ = hook(value, ty, api);
      switch ($match$._tag) {
        case "Some": {
          const { value: ts } = $match$;
          return Some(ts) as Option<D>;
        }
        case "None": {
          return runBindingHooks(rest, value, ty, api);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
