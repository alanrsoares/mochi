import type {
  Ctor,
  CtorField,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  Name,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { PErr } from "../parser/parser";
import type { TSt } from "../infer/scc";

/**
 * What a typed ctor factory carries (TS's `CtorFactoryTs`).
 */
export type CtorFactoryTs = {
  generics: string;
  paramTypes: string[];
  ret: string;
  retMono: string;
};
/**
 * A lambda's generic head plus one annotation per collapsed param (`None` =
 * leave it bare, i.e. generic or JS mode).
 */
export type ParamAnnots = { generics: string; params: Option<string>[] };
/**
 * Structural stand-ins for a ctor and its fields. NOT `Ast.Ctor`: naming the
 * imported alias makes the record nominal across the module boundary, and the
 * frozen stage-1 seed cannot expand a cross-module record alias against an
 * open row (ADR 0046 landed after it was frozen). Declared here, these expand
 * locally and still unify structurally with the real AST values.
 */
export type CtorFieldLike = { name: Option<string>; fieldType: TypeExpr };
export type CtorLike = {
  name: string;
  fields: CtorField[];
  tagKey: string;
  tagLit: string;
  span: SpanAt;
};
export type GenOpts = {
  annotateLet: Option<(a: string, b: Expr) => Option<string>>;
  annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
  annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
  annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
  annotateEmpty: Option<(a: Expr) => Option<string>>;
  annotateLetin: Option<(a: Expr) => Option<string>>;
  annotateCall: Option<(a: Expr) => Option<string>>;
  guardBaseType: Option<(a: Expr) => Option<string>>;
  flattenPipe: boolean;
  tupleHelper: boolean;
  preserveInfix: boolean;
  preserveJsx: boolean;
  primOperand: Option<(a: Expr) => boolean>;
  fnResult: Option<(a: SpanAt) => boolean>;
  moduleExt: string;
  docs: boolean;
};
/**
 * Everything threaded through the generators: the `GenOpts` knobs, flattened,
 * plus the ctor field-key registry, the namespace runtime table, and the
 * value-reference set. Declared and annotated at every `ctx` parameter for the
 * reason scc.mochi pins `TSt` (ADR 0044) — each generator generalizes the
 * record's open tail on its own, so the emitted TS reprinted the whole shape
 * once per function instead of naming it.
 */
export type GCtx = {
  keys: Map<string, string[]>;
  customCtorKeys: Map<string, string[]>;
  ns: Map<string, Map<string, string>>;
  annotateLet: Option<(a: string, b: Expr) => Option<string>>;
  annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
  annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
  annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
  annotateEmpty: Option<(a: Expr) => Option<string>>;
  annotateLetin: Option<(a: Expr) => Option<string>>;
  annotateCall: Option<(a: Expr) => Option<string>>;
  guardBaseType: Option<(a: Expr) => Option<string>>;
  flattenPipe: boolean;
  tupleHelper: boolean;
  preserveInfix: boolean;
  preserveJsx: boolean;
  primOperand: Option<(a: Expr) => boolean>;
  fnResult: Option<(a: SpanAt) => boolean>;
  moduleExt: string;
  rawNames: Map<string, string>;
  rawArity: Map<string, number>;
  arity: Map<string, number>;
  valueRefs: Set<string>;
  publicRefs: Set<string>;
  userNames: Set<string>;
  localBinders: Set<string>;
  opAliases: Map<string, string>;
  docs: boolean;
};
export type OptionalMatch = { binding: string; present: Expr; absent: Expr };
export type BuiltinMatchPlan = {
  helper: string;
  leftBinding: string;
  left: Expr;
  rightBinding: string;
  right: Expr;
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_drop,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_prepend,
  _Array_sort,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_contains,
  _Option_exists,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _Str_chars,
  _Str_codeAt,
  _Str_concat,
  _Str_endsWith,
  _Str_join,
  _Str_length,
  _Str_replace,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _done,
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
  _pOrder,
  _pPut,
  _pSame,
  _recur,
  _setAdd,
  _tuple,
  add,
  compare,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { arrTempKey, patSlot, patReads, patConds, patTarget, splitOrArms } from "./pattern";
import { jsStringLit, litValue } from "./literals";
import { localBinderNames } from "../infer/local-names";
import { exprSpan, mapKids } from "../infer/infer";
import { TyCon, TyFn, TySingleton, TyOneOf } from "../infer/types";
import { keysOf, ctorKeysFromStmts, tagOf, ctorKeyOf, seedBuiltinCtorKeys } from "../ast/ctors";

/**
 * The JS backend's knobs: no annotation, no rewriting, `.js` siblings.
 * Annotated so the emitted TS keeps the hook types instead of widening the
 * bare `None`s to `Option<unknown>` (ADR 0044).
 */
export const jsGenOpts: GenOpts = {
  annotateLet: None as Option<(a: string, b: Expr) => Option<string>>,
  annotateRaw: None as Option<(a: string, b: Expr) => Option<string>>,
  annotateCtor: None as Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>,
  annotateParams: None as Option<(a: SpanAt, b: number) => ParamAnnots>,
  annotateEmpty: None as Option<(a: Expr) => Option<string>>,
  annotateLetin: None as Option<(a: Expr) => Option<string>>,
  annotateCall: None as Option<(a: Expr) => Option<string>>,
  guardBaseType: None as Option<(a: Expr) => Option<string>>,
  flattenPipe: false,
  tupleHelper: false,
  preserveInfix: false,
  preserveJsx: false,
  primOperand: None as Option<(a: Expr) => boolean>,
  fnResult: None as Option<(a: SpanAt) => boolean>,
  moduleExt: ".js",
  docs: true,
};
/**
 * Per-node types are keyed by span text, so a lookup is one Map hit.
 */
export const spanKey: <A, B, C>(sp: { start: A; end: B } & C) => string = <A, B, C>(
  sp: { start: A; end: B } & C,
) => `${show(sp.start)}:${show(sp.end)}`;
/**
 * Later records win when two nodes share a span — `zonkRecorded` already put
 * them in source order, and `Map.fromEntries` keeps the last value per key.
 */
export const typeAtTable: <A, B, C, D, E>(
  types: ({ span: { start: A; end: B } & D; ty: C } & E)[],
) => Map<string, C> = <A, B, C, D, E>(types: ({ span: { start: A; end: B } & D; ty: C } & E)[]) =>
  _Map_fromEntries(
    map((r: { span: { start: A; end: B } & D; ty: C } & E) => _tuple(spanKey(r.span), r.ty), types),
  );
/**
 * A string, number or bool type, or a union of their literals.
 */
const isPrimTy: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "number" && _v.args.length === 0
      ? true
      : _v._tag === "TyCon" && _v.name === "string" && _v.args.length === 0
        ? true
        : _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
          ? true
          : _v._tag === "TySingleton"
            ? true
            : _v._tag === "TyOneOf"
              ? (({ members }) => _Option_isNone(_Array_find((m: Ty) => !isPrimTy(m), members)))(_v)
              : false)(t);
/**
 * `isPrimTy` without `bool`. TypeScript narrows a `bool` operand to `true`
 * or `false` inside a branch, and `===` on two disjoint literal types fails
 * strict `tsc` (TS2367), so the TS backend keeps `eq` for bools.
 */
export const isTsPrimTy: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "bool" && _v.args.length === 0
      ? false
      : _v._tag === "TySingleton" && _v.base === "bool"
        ? false
        : _v._tag === "TyOneOf"
          ? (({ members }) => _Option_isNone(_Array_find((m: Ty) => !isTsPrimTy(m), members)))(_v)
          : isPrimTy(t))(t);
/**
 * The `primOperand` hook (ADR 0171): does inference type the node at this
 * expression's span as `prim`? Every record at the span must agree, so two
 * nodes that share a span (a plugin may build them) keep the structural `eq`.
 * Two key sets, not a `Map.set` fold: `Map.set` copies the map, which made
 * the fold quadratic in a module's records.
 */
export const primOperandAt: <A, B, C, D, E>(
  prim: (a: A) => boolean,
  types: ({ ty: A; span: { start: B; end: C } & D } & E)[],
) => Option<(a: Expr) => boolean> = _curry(
  2,
  <A, B, C, D, E>(
    prim: (a: A) => boolean,
    types: ({ ty: A; span: { start: B; end: C } & D } & E)[],
  ) => {
    const keysWhere = (p: (a: A) => boolean) =>
      _Set_fromArray(
        map(
          (r: { span: { start: B; end: C } & D; ty: A } & E) => spanKey(r.span),
          filter((r: { ty: A; span: { start: B; end: C } & D } & E) => p(r.ty), types),
        ),
      );
    const prims: Set<string> = keysWhere(prim);
    const others: Set<string> = keysWhere((t: A) => !prim(t));
    return Some((e: Expr) => {
      const key: string = spanKey(exprSpan(e));
      return _Set_has(key, prims) && !_Set_has(key, others);
    }) as Option<(a: Expr) => boolean>;
  },
);
/**
 * The `fnResult` hook (ADR 0200): does inference type the lambda at this
 * span as a function whose result is a function? Such a lambda with one JS
 * parameter is wrapped in `_curry(1, …)`, so a call with more arguments
 * applies the result to the rest.
 */
export const fnResultAt: <A, B, C, D, E, F, G>(
  types: ({ ty: Ty; span: { start: A; end: B } & E } & F)[],
) => Option<(a: { start: C; end: D } & G) => boolean> = <A, B, C, D, E, F, G>(
  types: ({ ty: Ty; span: { start: A; end: B } & E } & F)[],
) => {
  const keys: Set<string> = _Set_fromArray(
    map(
      (r: { span: { start: A; end: B } & E; ty: Ty } & F) => spanKey(r.span),
      filter(
        (r: { ty: Ty; span: { start: A; end: B } & E } & F) =>
          ((_v) => (_v._tag === "TyFn" && _v.to._tag === "TyFn" ? true : false))(r.ty),
        types,
      ),
    ),
  );
  return Some((sp: { start: C; end: D } & G) => _Set_has(spanKey(sp), keys)) as Option<
    (a: { start: C; end: D } & G) => boolean
  >;
};
/**
 * The JS backend's options, with `==` on proven strings, numbers and bools
 * lowered to `===` from the module's inferred `types` (ADR 0171).
 */
export const typedJsGenOpts: <A, B, C, D>(
  types: ({ ty: Ty; span: { start: A; end: B } & C } & D)[],
) => GenOpts = <A, B, C, D>(types: ({ ty: Ty; span: { start: A; end: B } & C } & D)[]) => ({
  ...jsGenOpts,
  primOperand: primOperandAt(isPrimTy, types),
  fnResult: fnResultAt(types) as Option<(a: SpanAt) => boolean>,
});
/**
 * Apply a one-argument `Option<fn>` hook, flattening "no hook" and "hook
 * declined" into the same `None` — TS's `ctx.hook?.(x) ?? null`.
 */
const hook1: <A, B>(h: Option<(a: A) => Option<B>>, x: A) => Option<B> = _curry(
  2,
  <A, B>(h: Option<(a: A) => Option<B>>, x: A) =>
    _Option_match(
      h,
      () => None,
      (f) => f(x),
    ),
);
/**
 * `hook1` for the two-argument hooks.
 */
const hook2: <A, B, C>(h: Option<(a: A, b: B) => Option<C>>, x: A, y: B) => Option<C> = _curry(
  3,
  <A, B, C>(h: Option<(a: A, b: B) => Option<C>>, x: A, y: B) =>
    _Option_match(
      h,
      () => None,
      (f) => f(x, y),
    ),
);
/**
 * `new Map<K, V>()` when annotated, `new Map()` otherwise.
 */
const emptyNsCtor = (con: string, ann: Option<string>): string =>
  _Option_match(
    ann,
    () => `new ${con}()`,
    (t) => `new ${t}()`,
  );
/**
 * Uppercase-initial name — a constructor, not an ordinary binding.
 * A record field name emits BARE only when it is a valid JS identifier;
 * anything else (`data-testid`, `aria-label`) must be quoted or the object
 * literal is a syntax error. Mirrors JavaScript's identifier shape.
 */
const isIdentStart: (c: number) => boolean = (c: number) =>
  (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
const isIdentPart: (c: number) => boolean = (c: number) => isIdentStart(c) || (c >= 48 && c <= 57);
const identPartsFrom = (s: string, i: number): boolean =>
  _Option_match(
    _Str_codeAt(i, s),
    () => true,
    (c) => isIdentPart(c) && identPartsFrom(s, i + 1),
  );
const isJsIdent: (s: string) => boolean = (s: string) =>
  _Option_match(
    _Str_codeAt(0, s),
    () => false,
    (c) => isIdentStart(c) && identPartsFrom(s, 1),
  );
export const isUpperStart: (s: string) => boolean = (s: string) =>
  _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(0, s));
/**
 * A 0-field ctor reference (`None`), per this program's ctor-key table.
 */
const isNullaryCtor: <A, B>(name: A, keys: Map<A, B[]>) => boolean = _curry(
  2,
  <A, B>(name: A, keys: Map<A, B[]>) =>
    _Option_exists((ks: B[]) => length(ks) === 0, _Map_get(name, keys)),
);
/**
 * Callee that is a bare ref — gates the call cast; the hook picks which refs.
 */
const isRefCallee: (fn: Expr) => boolean = (fn: Expr) => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    default: {
      return false;
    }
  }
};
/**
 * `name: T` when annotated, bare name otherwise.
 */
const suffixOr = (name: string, ann: Option<string>): string =>
  _Option_match(
    ann,
    () => name,
    (t) => `${name}: ${t}`,
  );
/**
 * No annotations at all — the JS backend's shape for every lambda.
 */
const bareParamAnnots: ParamAnnots = { generics: "", params: [] as Option<string>[] };
const paramAnnotsFor: <A, B>(
  h: Option<(a: A, b: B) => ParamAnnots>,
  sp: A,
  arity: B,
) => ParamAnnots = _curry(3, <A, B>(h: Option<(a: A, b: B) => ParamAnnots>, sp: A, arity: B) =>
  _Option_match(
    h,
    () => bareParamAnnots,
    (f) => f(sp, arity),
  ),
);
/**
 * Zip collapsed params with their annotations; a missing or `None` entry
 * leaves the param bare (generic position, or JS mode).
 */
const annotatedParams = (cparams: LamParam[], annots: Option<string>[], i: number): string[] =>
  _Option_match(
    _Array_get(i, cparams),
    () => [] as string[],
    (p) =>
      _Array_prepend(
        suffixOr(genParam(p), _Option_unwrapOr(None as Option<string>, _Array_get(i, annots))),
        annotatedParams(cparams, annots, i + 1),
      ),
  );
/**
 * `expr as T` when annotated, bare otherwise.
 */
const castOr = (js: string, ann: Option<string>): string =>
  _Option_match(
    ann,
    () => js,
    (t) => `(${js} as ${t})`,
  );
const bindRuntime: (monad: string) => string = (monad: string) =>
  monad === "Option" ? "_Option_flatMap" : monad === "Result" ? "_Result_flatMap" : "_Task_andThen";
const allOfFrom: <A>(f: (a: A) => boolean, xs: A[], i: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i: number) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, xs);
        if ($loopMatch._tag === "None") {
          return true;
        }
        if ($loopMatch._tag === "Some") {
          const { value: x } = $loopMatch;
          if (f(x)) {
            const $recur0 = f;
            const $recur1 = xs;
            const $recur2 = i + 1;
            f = $recur0;
            xs = $recur1;
            i = $recur2;
            continue;
          } else {
            return false;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const allOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => allOfFrom(f, xs, 0),
);
const someOfFrom: <A>(f: (a: A) => boolean, xs: A[], i: number) => boolean = _curry(
  3,
  <A>(f: (a: A) => boolean, xs: A[], i: number) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, xs);
        if ($loopMatch._tag === "None") {
          return false;
        }
        if ($loopMatch._tag === "Some") {
          const { value: x } = $loopMatch;
          if (f(x)) {
            return true;
          } else {
            const $recur0 = f;
            const $recur1 = xs;
            const $recur2 = i + 1;
            f = $recur0;
            xs = $recur1;
            i = $recur2;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const someOf: <A>(f: (a: A) => boolean, xs: A[]) => boolean = _curry(
  2,
  <A>(f: (a: A) => boolean, xs: A[]) => someOfFrom(f, xs, 0),
);
const isPrimLitKey: (k: Expr) => boolean = (k: Expr) => {
  const $match = k;
  switch ($match._tag) {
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
const escTemplateLoop = (chars: string[], i0: number, acc0: string): string => {
  let i: number = i0;
  let acc: string = acc0;
  while (true) {
    const _step = ((_v) =>
      _v._tag === "None"
        ? _done(acc)
        : _v._tag === "Some" && _v.value === "\\"
          ? _recur(i + 1, `${acc}\\\\`)
          : _v._tag === "Some" && _v.value === "`"
            ? _recur(i + 1, `${acc}\\\``)
            : _v._tag === "Some" &&
                _v.value === "$" &&
                _Option_contains("{", _Array_get(i + 1, chars))
              ? _recur(i + 2, `${acc}\\\${`)
              : _v._tag === "Some"
                ? (({ value: c }) => _recur(i + 1, `${acc}${c}`))(_v)
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(_Array_get(i, chars));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const escapeTemplateLiteral: (s: string) => string = (s: string) =>
  escTemplateLoop(_Str_chars(s), 0, "");
const keyAt = (ctx: GCtx, ctor: string, i: number): string =>
  _Option_match(
    _Map_get(ctor, ctx.keys),
    () => `_${show(i)}`,
    (ks) => _Option_unwrapOr(`_${show(i)}`, _Array_get(i, ks)),
  );
const nsRuntimeId = (ctx: GCtx, target: Expr, name: string): Option<string> => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: refName } = $match;
      return _Option_match(
        _Map_get(refName, ctx.ns),
        () => None as Option<string>,
        (members) => _Map_get(name, members),
      );
    }
    default: {
      return None as Option<string>;
    }
  }
};
/**
 * `Set.empty` / `Map.empty` / `List.empty` lower to the same runtime as
 * `@{}` / `#{}` (ADR 0080). `ann` is the resolved element typing when the TS
 * backend supplies one — a bare `new Set()` infers `Set<never>` (ADR 0035).
 */
const emptyNsEmit = (target: Expr, name: string, ann: Option<string>): Option<string> => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: refName } = $match;
      return name === "empty"
        ? refName === "Set"
          ? (Some(emptyNsCtor("Set", ann)) as Option<string>)
          : refName === "Map"
            ? (Some(emptyNsCtor("Map", ann)) as Option<string>)
            : refName === "List"
              ? (Some("_list(function* () {})") as Option<string>)
              : (None as Option<string>)
        : (None as Option<string>);
    }
    default: {
      return None as Option<string>;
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
const absorbParams = (
  params: LamParam[],
  acc: LamParam[],
  fills: { labVar: string; labs: LamParam[] }[],
  labN: number,
): [LamParam[], { labVar: string; labs: LamParam[] }[], number] =>
  (([positional, labeled]: [LamParam[], LamParam[]]) => {
    const acc1: LamParam[] = _Array_concat(acc, positional);
    return ((_v) =>
      _v.length === 0
        ? _tuple(acc1, fills, labN)
        : ((labVar: string) =>
            _tuple(
              _Array_append(Ast.LPName(labVar, None as Option<TypeExpr>), acc1),
              _Array_append({ labVar: labVar, labs: labeled }, fills),
              labN + 1,
            ))(labN === 0 ? "$lab" : `$lab${show(labN)}`))(labeled);
  })(splitLamParams(params, [] as LamParam[], [] as LamParam[]));
const collapseLambdaFrom = (
  params: LamParam[],
  body: Expr,
  acc: LamParam[],
  fills: { labVar: string; labs: LamParam[] }[],
  labN: number,
): [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]] =>
  (([acc1, fills1, labN1]: [LamParam[], { labVar: string; labs: LamParam[] }[], number]) =>
    ((_v) =>
      _v._tag === "ELambda" &&
      (({ params: params2, body: body2 }) => length(params) > 0 && length(params2) > 0)(_v)
        ? (({ params: params2, body: body2 }) =>
            collapseLambdaFrom(params2, body2, acc1, fills1, labN1))(_v)
        : _tuple(acc1, body, fills1))(body))(absorbParams(params, acc, fills, labN));
const collapseLambda = (
  params: LamParam[],
  body: Expr,
): [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]] =>
  collapseLambdaFrom(
    params,
    body,
    [] as LamParam[],
    [] as { labVar: string; labs: LamParam[] }[],
    0,
  );
/**
 * A string, number or bool literal.
 */
const isPrimLit: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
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
/**
 * Operands whose `==` is JavaScript's `===`: a string, number or bool
 * literal on either side, or both nodes typed as one by inference
 * (`primOperand`, ADR 0171). Both, so one stale span cannot turn a
 * structural comparison into `===`. The runtime `eq` returns `x === y`
 * whenever either side is not an object.
 */
const primOperands = (ctx: GCtx, left: Expr, right: Expr): boolean =>
  isPrimLit(left) ||
  isPrimLit(right) ||
  _Option_exists((f: (a: Expr) => boolean) => f(left) && f(right), ctx.primOperand);
/**
 * A nullary ctor that no local binder shadows: `(Off: Flag, x) => x == Off`
 * compares against the parameter, so it keeps the structural `eq`.
 */
const isFreeNullaryCtor = (ctx: GCtx, c: string): boolean =>
  isNullaryCtor(c, ctx.keys) && !_Set_has(c, ctx.localBinders);
/**
 * Structural `eq` as a JavaScript comparison, where the two agree exactly
 * (ADR 0115): against a primitive operand it is `===`, and against a nullary
 * ctor (a bare `{ _tag }`) it is a tag test. `op` is `===` or `!==`.
 */
const eqTest = (ctx: GCtx, left: Expr, right: Expr, op: string): Option<string> =>
  ((_v) =>
    _v[1]._tag === "ERef" &&
    (([, { name: c }]) => isFreeNullaryCtor(ctx, c))(
      _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
    )
      ? (([, { name: c }]) =>
          (([key, lit]: [string, string]) =>
            Some(`(${genMember(ctx, left)}.${key} ${op} ${jsStringLit(lit)})`) as Option<string>)(
            tagOf(ctx.keys, c),
          ))(_v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>])
      : _v[0]._tag === "ERef" &&
          (([{ name: c }]) => isFreeNullaryCtor(ctx, c))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        ? (([{ name: c }]) =>
            (([key, lit]: [string, string]) =>
              Some(
                `(${genMember(ctx, right)}.${key} ${op} ${jsStringLit(lit)})`,
              ) as Option<string>)(tagOf(ctx.keys, c)))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        : primOperands(ctx, left, right)
          ? (Some(`(${genExpr(ctx, left)} ${op} ${genExpr(ctx, right)})`) as Option<string>)
          : (None as Option<string>))(_tuple(left, right));
/**
 * Does `eqTest` lower this comparison?
 */
const eqFolds = (ctx: GCtx, left: Expr, right: Expr): boolean =>
  ((_v) =>
    _v[1]._tag === "ERef" &&
    (([, { name: c }]) => isFreeNullaryCtor(ctx, c))(
      _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
    )
      ? (([, { name: c }]) => true)(
          _v as [[Expr, Expr][0], Extract<[Expr, Expr][1], { _tag: "ERef" }>],
        )
      : _v[0]._tag === "ERef" &&
          (([{ name: c }]) => isFreeNullaryCtor(ctx, c))(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        ? (([{ name: c }]) => true)(
            _v as [Extract<[Expr, Expr][0], { _tag: "ERef" }>, [Expr, Expr][1]],
          )
        : primOperands(ctx, left, right))(_tuple(left, right));
/**
 * A call to a name the module binds itself, not the prelude function.
 */
const isUserCall = (ctx: GCtx, fn: Expr): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Set_has(name, ctx.userNames);
    }
    default: {
      return false;
    }
  }
};
/**
 * The calls whose saturated runtime behavior is exactly JavaScript's infix
 * behavior: the numeric operators, `not`, and the `eq` / `!=` cases of
 * `eqTest`. Both backends emit them as JavaScript's own (ADR 0171). General
 * `eq` is structural and `mod` is true modulo, so neither belongs here.
 * `and` / `or` evaluate both sides, unlike `&&` / `||`; the operators
 * `&&` / `||` are `shortCircuit`'s. An operator call (`origin` is
 * `Some("op")`, ADR 0161) is the prelude function even where the module
 * binds the name, so a user binding does not stop the re-fold.
 */
const nativeInfix = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  !eq(origin, Some("op") as Option<string>) && isUserCall(ctx, fn)
    ? (None as Option<string>)
    : ((_v) =>
        _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2
          ? (([, [left, right]]) => eqTest(ctx, left, right, "==="))(
              _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
            )
          : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1
            ? (([, [operand]]) =>
                ((_v) =>
                  _v._tag === "ECall" &&
                  _v.fn._tag === "ERef" &&
                  _v.fn.name === "eq" &&
                  _v.args.length === 2 &&
                  (({ args: [left, right], origin: eqOrigin }) =>
                    eq(eqOrigin, Some("op") as Option<string>) || !_Set_has("eq", ctx.userNames))(
                    _v as Extract<Expr, { _tag: "ECall" }> & {
                      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                    },
                  )
                    ? (({ args: [left, right], origin: eqOrigin }) =>
                        _Option_match(
                          eqTest(ctx, left, right, "!=="),
                          () => Some(`!(${genExpr(ctx, operand)})`) as Option<string>,
                          (test) => Some(test) as Option<string>,
                        ))(
                        _v as Extract<Expr, { _tag: "ECall" }> & {
                          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                        },
                      )
                    : (Some(`!(${genExpr(ctx, operand)})`) as Option<string>))(operand))(
                _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
              )
            : _v[0]._tag === "ERef" && _v[1].length === 2
              ? (([{ name }, [left, right]]) =>
                  ((_v) =>
                    _v === "add"
                      ? (Some(`(${genExpr(ctx, left)} + ${genExpr(ctx, right)})`) as Option<string>)
                      : _v === "sub"
                        ? (Some(
                            `(${genExpr(ctx, left)} - ${genExpr(ctx, right)})`,
                          ) as Option<string>)
                        : _v === "mul"
                          ? (Some(
                              `(${genExpr(ctx, left)} * ${genExpr(ctx, right)})`,
                            ) as Option<string>)
                          : _v === "div"
                            ? (Some(
                                `(${genExpr(ctx, left)} / ${genExpr(ctx, right)})`,
                              ) as Option<string>)
                            : _v === "lt"
                              ? (Some(
                                  `(${genExpr(ctx, left)} < ${genExpr(ctx, right)})`,
                                ) as Option<string>)
                              : _v === "lte"
                                ? (Some(
                                    `(${genExpr(ctx, left)} <= ${genExpr(ctx, right)})`,
                                  ) as Option<string>)
                                : _v === "gt"
                                  ? (Some(
                                      `(${genExpr(ctx, left)} > ${genExpr(ctx, right)})`,
                                    ) as Option<string>)
                                  : _v === "gte"
                                    ? (Some(
                                        `(${genExpr(ctx, left)} >= ${genExpr(ctx, right)})`,
                                      ) as Option<string>)
                                    : (None as Option<string>))(name))(
                  _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
                )
              : (None as Option<string>))(_tuple(fn, args));
const numericOps: Set<string> = _Set_fromArray([
  "add",
  "sub",
  "mul",
  "div",
  "lt",
  "lte",
  "gt",
  "gte",
]);
/**
 * Does `nativeInfix` lower this call? Then the call names no prelude helper.
 */
const folds = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): boolean =>
  !(!eq(origin, Some("op") as Option<string>) && isUserCall(ctx, fn)) &&
  ((_v) =>
    _v[0]._tag === "ERef" && _v[0].name === "eq" && _v[1].length === 2
      ? (([, [left, right]]) => eqFolds(ctx, left, right))(
          _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
        )
      : _v[0]._tag === "ERef" && _v[0].name === "not" && _v[1].length === 1
        ? true
        : _v[0]._tag === "ERef" && _v[1].length === 2
          ? (([{ name }]) => _Set_has(name, numericOps))(
              _v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]],
            )
          : false)(_tuple(fn, args));
/**
 * The `&&` / `||` operators, lowered to JavaScript's own so the right operand
 * runs only when the left does not decide (ADR 0161). Only the operator form:
 * a written `and(a, b)` and a bare `and` / `or` value stay the eager curried
 * helpers.
 */
const shortCircuit = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  ((_v) =>
    _v[0]._tag === "Some" &&
    _v[0].value === "op" &&
    _v[1]._tag === "ERef" &&
    _v[1].name === "and" &&
    _v[2].length === 2
      ? (([, , [left, right]]) =>
          Some(`(${genExpr(ctx, left)} && ${genExpr(ctx, right)})`) as Option<string>)(
          _v as [
            Extract<[Option<string>, Expr, Expr[]][0], { _tag: "Some" }>,
            Extract<[Option<string>, Expr, Expr[]][1], { _tag: "ERef" }>,
            [Option<string>, Expr, Expr[]][2],
          ],
        )
      : _v[0]._tag === "Some" &&
          _v[0].value === "op" &&
          _v[1]._tag === "ERef" &&
          _v[1].name === "or" &&
          _v[2].length === 2
        ? (([, , [left, right]]) =>
            Some(`(${genExpr(ctx, left)} || ${genExpr(ctx, right)})`) as Option<string>)(
            _v as [
              Extract<[Option<string>, Expr, Expr[]][0], { _tag: "Some" }>,
              Extract<[Option<string>, Expr, Expr[]][1], { _tag: "ERef" }>,
              [Option<string>, Expr, Expr[]][2],
            ],
          )
        : (None as Option<string>))(_tuple(origin, fn, args));
/**
 * Is this call an operator whose JS lowering never names its prelude helper?
 */
const isShortCircuit: <A>(fn: Expr, args: A[], origin: Option<string>) => boolean = _curry(
  3,
  <A>(fn: Expr, args: A[], origin: Option<string>) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value === "op" &&
      _v[1]._tag === "ERef" &&
      _v[1].name === "and" &&
      _v[2].length === 2
        ? true
        : _v[0]._tag === "Some" &&
            _v[0].value === "op" &&
            _v[1]._tag === "ERef" &&
            _v[1].name === "or" &&
            _v[2].length === 2
          ? true
          : false)(_tuple(origin, fn, args)),
);
/**
 * The prelude helper an operator call names. When the module binds the same
 * name at any scope, the helper goes by a generated alias instead (ADR 0161):
 * the JS preamble defines it self-contained, the TS import line renames it.
 */
const opCallee = (ctx: GCtx, fn: Expr): string => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Option_unwrapOr(name, _Map_get(name, ctx.opAliases));
    }
    default: {
      return genCallee(ctx, fn);
    }
  }
};
/**
 * `base`, or `base_2`, `base_3`, ... : the first no source binding and no
 * prelude helper uses. A `$` suffix would meet the raw twins (`f$`, ADR 0149).
 */
const freshName: <A>(
  taken: Set<string>,
  jsDefs: Map<string, A>,
  base: string,
  k: number,
) => string = _curry(
  4,
  <A>(taken: Set<string>, jsDefs: Map<string, A>, base: string, k: number) => {
    while (true) {
      {
        const n: string = k === 1 ? base : `${base}_${show(k)}`;
        if (_Set_has(n, taken) || _Map_has(n, jsDefs)) {
          const $recur0 = taken;
          const $recur1 = jsDefs;
          const $recur2 = base;
          const $recur3 = k + 1;
          taken = $recur0;
          jsDefs = $recur1;
          base = $recur2;
          k = $recur3;
          continue;
        } else {
          return n;
        }
      }
    }
  },
);
/**
 * Each prelude helper the module binds or reaches through a binding, with
 * the alias an operator call uses for it. An inlined helper that calls a
 * bound name (`_Map_fromEntries` -> `eq`) would call the binding, so it gets
 * a self-contained alias too. `taken` is every name the source binds or
 * reads: an open module may read a free host global spelled like an alias.
 * `caller` is the JS backend with `runtime: false`, where the alias reads the
 * caller's helper at the top of the module: a top-level binding of the same
 * name would shadow it there, so that name gets no alias. The caller's
 * helpers are not inlined, so only a direct binding counts there.
 */
const noOpAliases: Map<string, string> = new Map<string, string>();
const opAliasMap: <A>(
  userNames: Set<string>,
  taken: Set<string>,
  topNames: Set<string>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
  caller: boolean,
) => Map<string, string> = _curry(
  6,
  <A>(
    userNames: Set<string>,
    taken: Set<string>,
    topNames: Set<string>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
    caller: boolean,
  ) => {
    const bound: string[] = filter((n: string) => _Map_has(n, jsDefs), _Set_toArray(userNames));
    const reaches: (a: string) => boolean = (n: string) =>
      caller
        ? _Set_has(n, userNames)
        : someOf(
            (d: string) => _Set_has(d, userNames),
            _Set_toArray(closeRefsFrom([n], 0, _Set_fromArray([n]), runtimeDeps)),
          );
    return length(bound) === 0
      ? noOpAliases
      : reduce(
          _curry(2, (m: Map<string, string>, n: string) =>
            reaches(n) && !(caller && _Set_has(n, topNames))
              ? _Map_set(n, freshName(taken, jsDefs, `_op_${n}`, 1), m)
              : m,
          ),
          noOpAliases,
          _Map_keys(jsDefs),
        );
  },
);
/**
 * Marks a use of an aliased operator in the reference set. Not an identifier,
 * so it cannot be mistaken for a source name.
 */
const opMarker: string = "@op:";
const jsxHasSpread: (children: SeqElem[]) => boolean = (children: SeqElem[]) =>
  ((_v) =>
    _v.length === 0
      ? false
      : _v.length >= 1 && _v[0]._tag === "SESpread"
        ? true
        : _v.length >= 1
          ? (([, ...rest]) => jsxHasSpread(rest))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(children);
const jsxAttrs = (ctx: GCtx, fields: Field[], spread: Option<Expr>): string => {
  const head: string = _Option_match(
    spread,
    () => "",
    (value) => ` {...${genExpr(ctx, value)}}`,
  );
  return `${head}${_Str_join(
    "",
    map(
      (f: Field) =>
        ((_v) =>
          _v._tag === "EBool" && _v.value === true
            ? ` ${f.name}`
            : ((value) => ` ${f.name}={${genExpr(ctx, value)}}`)(_v))(f.value),
      fields,
    ),
  )}`;
};
/**
 * Re-fold only the parser's provenance-tagged `h(tag, props, children)`.
 * A source-written `h(...)` remains a call, and child spreads retain that
 * call form because JSX has no equivalent spread-child syntax.
 */
const tsxArgs = (ctx: GCtx, args: Expr[]): Option<string> =>
  ((_v) =>
    _v.length === 3 && _v[1]._tag === "ERecord" && _v[2]._tag === "EArr"
      ? (([tag, { fields, spread }, { elements: children }]) =>
          jsxHasSpread(children)
            ? (None as Option<string>)
            : ((fragment: boolean) =>
                ((name: string) =>
                  ((attrs: string) =>
                    length(children) === 0 && !fragment
                      ? (Some(`<${name}${attrs} />`) as Option<string>)
                      : ((body: string) =>
                          fragment
                            ? (Some(`<>${body}</>`) as Option<string>)
                            : (Some(`<${name}${attrs}>${body}</${name}>`) as Option<string>))(
                          _Str_join(
                            "",
                            map((child: SeqElem) => {
                              const $match = child;
                              switch ($match._tag) {
                                case "SEExpr": {
                                  const { expr: value } = $match;
                                  return `{${genExpr(ctx, value)}}`;
                                }
                                case "SESpread": {
                                  return "";
                                }
                                default: {
                                  throw new Error("non-exhaustive match");
                                }
                              }
                            }, children),
                          ),
                        ))(jsxAttrs(ctx, fields, spread)))(
                  fragment
                    ? ""
                    : ((_v) =>
                        _v._tag === "EStr" ? (({ value }) => value)(_v) : genMember(ctx, tag))(tag),
                ))(((_v) => (_v._tag === "EStr" && _v.value === "Fragment" ? true : false))(tag)))(
          _v as [
            Expr[][number],
            Extract<Expr[][number], { _tag: "ERecord" }>,
            Extract<Expr[][number], { _tag: "EArr" }>,
          ],
        )
      : (None as Option<string>))(args);
const tsxCall = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  !ctx.preserveJsx
    ? (None as Option<string>)
    : ((_v) =>
        _v._tag === "Some" && _v.value === "jsx"
          ? ((_v) =>
              _v._tag === "ERef" && _v.name === "h"
                ? tsxArgs(ctx, args)
                : (None as Option<string>))(fn)
          : (None as Option<string>))(origin);
/**
 * The arrow for a lambda, collapsed over its curried spine, and its collapsed
 * arity. Shared by the `_curry`-wrapped expression form and a top-level raw
 * twin (ADR 0149).
 */
const genArrow = (
  ctx: GCtx,
  params: LamParam[],
  body: Expr,
  sp: SpanAt,
  ret: string,
): [string, number] =>
  (([cparams, cbody, fills]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) => {
    const bound: Set<string> = fillNames(
      fills,
      paramNameSet(cparams, 0, _Set_fromArray([] as string[])),
    );
    const annots: ParamAnnots = paramAnnotsFor(ctx.annotateParams, sp, length(cparams));
    const bodyJs: string = hoistsDefaults(ctx, fills, cbody)
      ? genHoistedBody(ctx, fills, cbody, bound, "")
      : genLambdaBodyIn(ctx, cbody, bound, genFillDecls(ctx, fills));
    return _tuple(
      `${annots.generics}(${_Str_join(", ", annotatedParams(cparams, annots.params, 0))})${ret} => ${bodyJs}`,
      length(cparams),
    );
  })(collapseLambda(params, body));
/**
 * Does a lambda of this JS arity lower to `_curry(…)`? Arity >= 2 always;
 * arity 0 or 1 when its result is a function, so an over-application through
 * an unknown callee still applies the result (ADR 0200).
 */
const curries = (ctx: GCtx, arity: number, sp: SpanAt): boolean =>
  arity >= 2 || (arity <= 1 && _Option_exists((f: (a: SpanAt) => boolean) => f(sp), ctx.fnResult));
/**
 * The arguments one call level of a function takes: a nullary function takes
 * the unit argument.
 */
const callLevel: (arity: number) => number = (arity: number) => (arity < 1 ? 1 : arity);
/**
 * Whether a nullary callee's call level gets the `()` literal: it passes
 * none, since TS types the callee `() => …`. Any other unit argument still
 * evaluates.
 */
const nullaryUnit = (arity: Option<number>, args: Expr[]): boolean =>
  eq(arity, Some(0) as Option<number>) &&
  ((_v) => (_v._tag === "Some" && _v.value._tag === "EUnit" ? true : false))(_Array_head(args));
/**
 * A call with more arguments than its top-level callee takes (ADR 0200):
 * the callee gets its own arguments, and each one left applies the result,
 * one at a time, so a result of any arity sees all of them.
 */
const overApplied = (ctx: GCtx, fn: Expr, args: Expr[], origin: Option<string>): Option<string> =>
  ((_v) =>
    _v[0]._tag === "ERef" && _v[1]._tag === "None"
      ? (([{ name }]) =>
          ((_v) =>
            _v._tag === "Some" && (({ value: n }) => length(args) > n)(_v)
              ? (({ value: n }) =>
                  ((own: string) =>
                    ((first: string) =>
                      Some(
                        reduce(
                          _curry(2, (acc: string, a: Expr) => `${acc}(${genExpr(ctx, a)})`),
                          first,
                          _Array_drop(n, args),
                        ),
                      ) as Option<string>)(`${genCalleeFor(ctx, fn, n)}(${own})`))(
                    nullaryUnit(_Map_get(name, ctx.arity), args)
                      ? ""
                      : _Str_join(
                          ", ",
                          map((a: Expr) => genExpr(ctx, a), _Array_take(n, args)),
                        ),
                  ))(_v)
              : (None as Option<string>))(_Option_map(callLevel, _Map_get(name, ctx.arity))))(
          _v as [
            Extract<[Expr, Option<string>][0], { _tag: "ERef" }>,
            Extract<[Expr, Option<string>][1], { _tag: "None" }>,
          ],
        )
      : (None as Option<string>))(_tuple(fn, origin));
/**
 * The callee text for a call with `argc` arguments: the raw twin when the
 * callee is a top-level function of exactly that arity (ADR 0149), else the
 * ordinary callee.
 */
const genCalleeFor = (ctx: GCtx, fn: Expr, argc: number): string => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return ((_v) =>
        _v[0]._tag === "Some" &&
        _v[1]._tag === "Some" &&
        (([{ value: n }, { value: raw }]) => n === argc)(
          _v as [
            Extract<[Option<number>, Option<string>][0], { _tag: "Some" }>,
            Extract<[Option<number>, Option<string>][1], { _tag: "Some" }>,
          ],
        )
          ? (([{ value: n }, { value: raw }]) => raw)(
              _v as [
                Extract<[Option<number>, Option<string>][0], { _tag: "Some" }>,
                Extract<[Option<number>, Option<string>][1], { _tag: "Some" }>,
              ],
            )
          : genCallee(ctx, fn))(_tuple(_Map_get(name, ctx.rawArity), _Map_get(name, ctx.rawNames)));
    }
    default: {
      return genCallee(ctx, fn);
    }
  }
};
const isPipeHole: (a: Expr) => boolean = (a: Expr) =>
  ((_v) => (_v._tag === "ERef" && _v.name === "_" ? true : false))(a);
const hasPipeHole: (right: Expr) => boolean = (right: Expr) => {
  const $match = right;
  switch ($match._tag) {
    case "ECall": {
      const { args: rargs } = $match;
      return someOf(isPipeHole, rargs);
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
const genExpr = (ctx: GCtx, e: Expr): string =>
  ((_v) =>
    _v._tag === "ENum"
      ? (({ raw }) => raw)(_v)
      : _v._tag === "EUnit"
        ? "undefined"
        : _v._tag === "EBool"
          ? (({ value }) => (value ? "true" : "false"))(_v)
          : _v._tag === "EStr"
            ? (({ value }) => jsStringLit(value))(_v)
            : _v._tag === "ERef"
              ? (({ name }) =>
                  castOr(
                    name,
                    isNullaryCtor(name, ctx.keys)
                      ? hook1(ctx.annotateEmpty, e)
                      : (None as Option<string>),
                  ))(_v)
              : _v._tag === "ECall"
                ? (({ fn, args, origin }) =>
                    _Option_match(
                      tsxCall(ctx, fn, args, origin),
                      () =>
                        _Option_match(
                          shortCircuit(ctx, fn, args, origin),
                          () =>
                            _Option_match(
                              nativeInfix(ctx, fn, args, origin),
                              () =>
                                _Option_match(
                                  overApplied(ctx, fn, args, origin),
                                  () => {
                                    const callee: string = eq(origin, Some("op") as Option<string>)
                                      ? opCallee(ctx, fn)
                                      : genCalleeFor(ctx, fn, length(args));
                                    const inner: string = `${callee}(${_Str_join(
                                      ", ",
                                      map((a: Expr) => genExpr(ctx, a), args),
                                    )})`;
                                    return castOr(
                                      inner,
                                      isRefCallee(fn)
                                        ? hook1(ctx.annotateCall, e)
                                        : (None as Option<string>),
                                    );
                                  },
                                  (split) => split,
                                ),
                              (infix) => infix,
                            ),
                          (logic) => logic,
                        ),
                      (jsx) => jsx,
                    ))(_v)
                : _v._tag === "ELambda"
                  ? (({ params, body, span: sp }) =>
                      (([arrow, arity]: [string, number]) =>
                        curries(ctx, arity, sp)
                          ? `_curry(${show(callLevel(arity))}, ${arrow})`
                          : arrow)(genArrow(ctx, params, body, sp, "")))(_v)
                  : _v._tag === "ELetIn" && _v.value._tag === "ELambda" && groupNamesItself(ctx, e)
                    ? `(() => ${genLambdaBodyIn(ctx, e, _Set_fromArray([] as string[]), "")})()`
                    : _v._tag === "ELetIn"
                      ? (({ name, value, body }) =>
                          ((param: string) =>
                            `((${param}) => ${genLambdaBody(ctx, body)})(${genExpr(ctx, value)})`)(
                            suffixOr(name, hook1(ctx.annotateLetin, value)),
                          ))(_v)
                      : _v._tag === "ELetBind"
                        ? (({ param, monad, value, body }) =>
                            ((rt: string) =>
                              ((f: string) =>
                                ((v: string) =>
                                  ctx.flattenPipe ? `${rt}(${f}, ${v})` : `${rt}(${f})(${v})`)(
                                  genExpr(ctx, value),
                                ))(`(${genParam(param)}) => ${genLambdaBody(ctx, body)}`))(
                              bindRuntime(monad),
                            ))(_v)
                        : _v._tag === "EPipe"
                          ? (({ left, right, fast, span: sp }) =>
                              hasPipeHole(right)
                                ? genExpr(ctx, fillPipeHole(left, right, sp))
                                : fast
                                  ? ((_v) =>
                                      _v._tag === "ECall"
                                        ? (({ fn: rfn, args: rargs, origin }) =>
                                            genExpr(
                                              ctx,
                                              Ast.ECall(
                                                rfn,
                                                _Array_prepend(left, rargs),
                                                origin,
                                                sp,
                                              ),
                                            ))(_v)
                                        : genExpr(
                                            ctx,
                                            Ast.ECall(right, [left], None as Option<string>, sp),
                                          ))(right)
                                  : ((_v) =>
                                      _v._tag === "ECall" &&
                                      (({ fn: rfn, args: rargs }) => ctx.flattenPipe)(_v)
                                        ? (({ fn: rfn, args: rargs }) =>
                                            `${genCalleeFor(ctx, rfn, length(rargs) + 1)}(${_Str_join(
                                              ", ",
                                              map(
                                                (a: Expr) => genExpr(ctx, a),
                                                _Array_append(left, rargs),
                                              ),
                                            )})`)(_v)
                                        : `${genCallee(ctx, right)}(${genExpr(ctx, left)})`)(
                                      right,
                                    ))(_v)
                          : _v._tag === "EDo"
                            ? (({ exprs }) => genDo(ctx, exprs))(_v)
                            : _v._tag === "ETernary"
                              ? (({ cond, thenE, elseE }) =>
                                  `(${genExpr(ctx, cond)} ? ${genExpr(ctx, thenE)} : ${genExpr(ctx, elseE)})`)(
                                  _v,
                                )
                              : _v._tag === "EMatch"
                                ? (({ scrutinee, arms }) => genMatch(ctx, scrutinee, arms))(_v)
                                : _v._tag === "ELoop"
                                  ? (({ params, body }) =>
                                      `(() => { ${genLoopBlock(ctx, params, body)} })()`)(_v)
                                  : _v._tag === "ERecur"
                                    ? (({ args }) =>
                                        `_recur(${_Str_join(
                                          ", ",
                                          map((a: Expr) => genExpr(ctx, a), args),
                                        )})`)(_v)
                                    : _v._tag === "ERecord"
                                      ? (({ fields, spread }) =>
                                          ((fieldStrs: string) =>
                                            _Option_match(
                                              spread,
                                              () =>
                                                length(fields) === 0 ? "{}" : `{ ${fieldStrs} }`,
                                              (s) => {
                                                const spreadStr: string = `...${genExpr(ctx, s)}`;
                                                return length(fields) === 0
                                                  ? `{ ${spreadStr} }`
                                                  : `{ ${spreadStr}, ${fieldStrs} }`;
                                              },
                                            ))(
                                            _Str_join(
                                              ", ",
                                              map(
                                                (f: Field) =>
                                                  `${isJsIdent(f.name) ? f.name : jsStringLit(f.name)}: ${genExpr(ctx, f.value)}`,
                                                fields,
                                              ),
                                            ),
                                          ))(_v)
                                      : _v._tag === "EField"
                                        ? (({ target, name, optional }) =>
                                            _Option_match(
                                              emptyNsEmit(
                                                target,
                                                name,
                                                hook1(ctx.annotateEmpty, e),
                                              ),
                                              () =>
                                                _Option_match(
                                                  nsRuntimeId(ctx, target, name),
                                                  () => {
                                                    const member: string = `${genMember(ctx, target)}.${name}`;
                                                    return optional ? `_opt(${member})` : member;
                                                  },
                                                  (rt) => rt,
                                                ),
                                              (js) => js,
                                            ))(_v)
                                        : _v._tag === "ETuple"
                                          ? (({ elements }) =>
                                              ((elems: string) =>
                                                ctx.tupleHelper
                                                  ? `_tuple(${elems})`
                                                  : `[${elems}]`)(
                                                _Str_join(
                                                  ", ",
                                                  map((el: Expr) => genExpr(ctx, el), elements),
                                                ),
                                              ))(_v)
                                          : _v._tag === "EArr"
                                            ? (({ elements }) =>
                                                ((body: string) =>
                                                  castOr(
                                                    body,
                                                    length(elements) === 0
                                                      ? hook1(ctx.annotateEmpty, e)
                                                      : (None as Option<string>),
                                                  ))(
                                                  `[${_Str_join(
                                                    ", ",
                                                    map(
                                                      (el: SeqElem) => genSeqSlot(ctx, el),
                                                      elements,
                                                    ),
                                                  )}]`,
                                                ))(_v)
                                            : _v._tag === "EList"
                                              ? (({ elements }) => genList(ctx, elements))(_v)
                                              : _v._tag === "ESet"
                                                ? (({ elements }) =>
                                                    ((items: string) =>
                                                      primMembers(ctx, elements)
                                                        ? `new Set([${items}])`
                                                        : `${_Map_getOr("_Set_fromArray", "_Set_fromArray", ctx.opAliases)}([${items}])`)(
                                                      _Str_join(
                                                        ", ",
                                                        map(
                                                          (el: SeqElem) => genSeqSlot(ctx, el),
                                                          elements,
                                                        ),
                                                      ),
                                                    ))(_v)
                                                : _v._tag === "EMap"
                                                  ? (({ entries }) =>
                                                      _Option_match(
                                                        length(entries) === 0
                                                          ? hook1(ctx.annotateEmpty, e)
                                                          : (None as Option<string>),
                                                        () => {
                                                          const prim: boolean = allOf(
                                                            (en: MapEntry) => isPrimLitKey(en.key),
                                                            entries,
                                                          );
                                                          const pairs: string = _Str_join(
                                                            ", ",
                                                            map((en: MapEntry) => {
                                                              const kv: string = `${genExpr(ctx, en.key)}, ${genExpr(ctx, en.value)}`;
                                                              return ctx.tupleHelper && !prim
                                                                ? `_tuple(${kv})`
                                                                : `[${kv}]`;
                                                            }, entries),
                                                          );
                                                          return prim
                                                            ? `new Map([${pairs}])`
                                                            : `${_Map_getOr("_Map_fromEntries", "_Map_fromEntries", ctx.opAliases)}([${pairs}])`;
                                                        },
                                                        (t) => `new ${t}()`,
                                                      ))(_v)
                                                  : _v._tag === "EInterp"
                                                    ? (({ parts }) =>
                                                        ((body: string) => `\`${body}\``)(
                                                          _Str_join(
                                                            "",
                                                            map((p: InterpPart) => {
                                                              const $match = p;
                                                              switch ($match._tag) {
                                                                case "IPLit": {
                                                                  const { value } = $match;
                                                                  return escapeTemplateLiteral(
                                                                    value,
                                                                  );
                                                                }
                                                                case "IPExpr": {
                                                                  const { expr: ex } = $match;
                                                                  return `\${${genExpr(ctx, ex)}}`;
                                                                }
                                                                default: {
                                                                  throw new Error(
                                                                    "non-exhaustive match",
                                                                  );
                                                                }
                                                              }
                                                            }, parts),
                                                          ),
                                                        ))(_v)
                                                    : (() => {
                                                        throw new Error("non-exhaustive match");
                                                      })())(e);
const genDo = (ctx: GCtx, exprs: Expr[]): string => `(() => { ${genDoSteps(ctx, exprs)} })()`;
const genDoSteps = (ctx: GCtx, exprs: Expr[]): string =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => `return ${genExpr(ctx, last)};`)(_v)
      : _v.length >= 1
        ? (([first, ...rest]) => `${genExpr(ctx, first)}; ${genDoSteps(ctx, rest)}`)(_v)
        : _v.length === 0
          ? 'throw new Error("empty do block");'
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
const primMembers = (ctx: GCtx, elements: SeqElem[]): boolean =>
  allOf((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: ex } = $match;
        return (
          isPrimLitKey(ex) || _Option_exists((f: (a: Expr) => boolean) => f(ex), ctx.primOperand)
        );
      }
      case "SESpread": {
        return false;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elements);
const genSeqSlot = (ctx: GCtx, el: SeqElem): string => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: ex } = $match;
      return genExpr(ctx, ex);
    }
    case "SESpread": {
      const { expr: ex } = $match;
      return `...${genExpr(ctx, ex)}`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genList = (ctx: GCtx, elements: SeqElem[]): string => {
  const yields: string = _Str_join(
    " ",
    map((el: SeqElem) => {
      const $match = el;
      switch ($match._tag) {
        case "SEExpr": {
          const { expr: ex } = $match;
          return `yield (${genExpr(ctx, ex)});`;
        }
        case "SESpread": {
          const { expr: ex } = $match;
          return `yield* (${genExpr(ctx, ex)});`;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, elements),
  );
  return `_list(function* () {${yields === "" ? "" : ` ${yields} `}})`;
};
const genParam: (p: LamParam) => string = (p: LamParam) => {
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
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return ((slots: string) =>
          ((tail: string) => `[${slots}${tail}]`)(
            ((_v) => (_v._tag === "Some" && _v.value === "_" ? "," : ""))(
              _Array_get(length(names) - 1, names),
            ),
          ))(
          _Str_join(
            ", ",
            map((name: string) => (name === "_" ? "" : name), names),
          ),
        );
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return `{ ${_Str_join(", ", fields)} }`;
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return name;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const genCallee = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return `(${genExpr(ctx, e)})`;
    }
    default: {
      return genExpr(ctx, e);
    }
  }
};
const genMember = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      return `(${genExpr(ctx, e)})`;
    }
    case "ELambda": {
      return `(${genExpr(ctx, e)})`;
    }
    default: {
      return genExpr(ctx, e);
    }
  }
};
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
const hasRecur: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERecur") {
        return true;
      }
      if ($loopMatch._tag === "ELoop") {
        return false;
      }
      if ($loopMatch._tag === "ELambda") {
        return false;
      }
      if ($loopMatch._tag === "ELetBind") {
        return false;
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return someOf((p: InterpPart) => {
          const $match = p;
          switch ($match._tag) {
            case "IPExpr": {
              const { expr: x } = $match;
              return hasRecur(x);
            }
            case "IPLit": {
              return false;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts);
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return hasRecur(fn) || someOf(hasRecur, args);
      }
      if ($loopMatch._tag === "ELetIn") {
        const { value, body } = $loopMatch;
        return hasRecur(value) || hasRecur(body);
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return hasRecur(left) || hasRecur(right);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return someOf(hasRecur, exprs);
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        return hasRecur(cond) || hasRecur(thenE) || hasRecur(elseE);
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee, arms } = $loopMatch;
        return (
          hasRecur(scrutinee) ||
          someOf(
            (a: MatchArm) =>
              _Option_match(
                a.guard,
                () => false,
                (g) => hasRecur(g),
              ) || hasRecur(a.body),
            arms,
          )
        );
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return (
          _Option_match(
            spread,
            () => false,
            (sp) => hasRecur(sp),
          ) || someOf((f: Field) => hasRecur(f.value), fields)
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        e = target;
        continue;
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return someOf(hasRecur, elements);
      }
      if ($loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => hasRecur(seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return someOf((en: MapEntry) => hasRecur(en.key) || hasRecur(en.value), entries);
      }
      return false;
    }
  }
};
const loopNeedsStep: <A>(e: Expr, params: ({ name: string } & A)[]) => boolean = _curry(
  2,
  <A>(e: Expr, params: ({ name: string } & A)[]) => {
    let $e = e;
    let $params = params;
    while (true) {
      const e = $e,
        params = $params;
      {
        const $loopMatch = e;
        if ($loopMatch._tag === "ETernary") {
          const { thenE, elseE } = $loopMatch;
          return loopNeedsStep(thenE, params) || loopNeedsStep(elseE, params);
        }
        if ($loopMatch._tag === "ELetIn") {
          const { body } = $loopMatch;
          const $recur0 = body;
          const $recur1 = params;
          $e = $recur0;
          $params = $recur1;
          continue;
        }
        if ($loopMatch._tag === "EDo") {
          const { exprs } = $loopMatch;
          const $recur0 = lastDoExpr(exprs);
          const $recur1 = params;
          $e = $recur0;
          $params = $recur1;
          continue;
        }
        if ($loopMatch._tag === "EMatch") {
          const { arms } = $loopMatch;
          return (
            hasRecur(e) &&
            (!canStatementMatch(arms, params) ||
              someOf((a: MatchArm) => loopNeedsStep(a.body, params), arms))
          );
        }
        return false;
      }
    }
  },
);
const loopBindingSafe: <A, B>(name: A, params: ({ name: A } & B)[]) => boolean = _curry(
  2,
  <A, B>(name: A, params: ({ name: A } & B)[]) =>
    !someOf((p: { name: A } & B) => eq(p.name, name), params),
);
const loopPayloadSafe: <A>(pattern: Pattern, params: ({ name: string } & A)[]) => boolean = _curry(
  2,
  <A>(pattern: Pattern, params: ({ name: string } & A)[]) => {
    const $match = pattern;
    switch ($match._tag) {
      case "PBind": {
        const { name } = $match;
        return loopBindingSafe(name, params);
      }
      case "PWild": {
        return true;
      }
      default: {
        return false;
      }
    }
  },
);
const loopPatternSafe: <A>(pattern: Pattern, params: ({ name: string } & A)[]) => boolean = _curry(
  2,
  <A>(pattern: Pattern, params: ({ name: string } & A)[]) => {
    const $match = pattern;
    switch ($match._tag) {
      case "PCtor": {
        const { args } = $match;
        return allOf((p: Pattern) => loopPayloadSafe(p, params), args);
      }
      case "PBind": {
        const { name } = $match;
        return loopBindingSafe(name, params);
      }
      case "PWild": {
        return true;
      }
      case "PBool": {
        return true;
      }
      case "PLit": {
        return true;
      }
      case "PStr": {
        return true;
      }
      case "PUnit": {
        return true;
      }
      default: {
        return false;
      }
    }
  },
);
const canStatementMatch: <A, B, C>(
  arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
  params: ({ name: string } & C)[],
) => boolean = _curry(
  2,
  <A, B, C>(
    arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
    params: ({ name: string } & C)[],
  ) =>
    allOf(
      (a: { guard: Option<A>; pattern: Pattern } & B) =>
        _Option_isNone(a.guard) && loopPatternSafe(a.pattern, params),
      arms,
    ),
);
const genLoopMatchArms = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
  root: string,
  params: LoopParam[],
): string =>
  _Option_match(
    _Array_get(i, arms),
    () => 'throw new Error("non-exhaustive match");',
    (a) => {
      const slot: string = patSlot(ctx.keys, a.pattern);
      const bind: string = slot === "" ? "" : `const ${slot} = ${root}; `;
      const tail: string = genLoopTail(ctx, a.body, params);
      const body: string = `{ ${bind}${tail} }`;
      return isCatchAll(a.pattern)
        ? bind === ""
          ? tail
          : body
        : ((conds: string[]) =>
            `if (${_Str_join(" && ", conds)}) ${body} ${genLoopMatchArms(ctx, arms, i + 1, root, params)}`)(
            patConds(ctx.keys, a.pattern, root),
          );
    },
  );
const genLoopMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[], params: LoopParam[]): string =>
  _Option_match(
    genOptionalLoopMatch(ctx, scrutinee, arms, params),
    () => {
      const root: string = tempName(ctx, "$loopMatch");
      return `{ const ${root} = ${genExpr(ctx, scrutinee)}; ${genLoopMatchArms(ctx, arms, 0, root, params)} }`;
    },
    (fused) => fused,
  );
const genOptionalLoopMatch = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  params: LoopParam[],
): Option<string> =>
  ((_v) =>
    _v._tag === "EField" && _v.optional === true
      ? (({ target, name }) =>
          ((_v) =>
            _v[0]._tag === "Some" &&
            _v[0].value.length === 1 &&
            _v[0].value[0] === "value" &&
            _v[1]._tag === "Some" &&
            _v[1].value.length === 0
              ? _Option_match(
                  optionalMatch(arms),
                  () => None as Option<string>,
                  (plan) => {
                    const value: string = tempName(ctx, "$optional");
                    const bind: string =
                      plan.binding === "" ? "" : `const ${plan.binding} = ${value}; `;
                    return Some(
                      `{ const ${value} = ${genMember(ctx, target)}.${name}; if (${value} != null) { ${bind}${genLoopTail(ctx, plan.present, params)} } else { ${genLoopTail(ctx, plan.absent, params)} } }`,
                    ) as Option<string>;
                  },
                )
              : (None as Option<string>))(
            _tuple(_Map_get("Some", ctx.keys), _Map_get("None", ctx.keys)),
          ))(_v)
      : (None as Option<string>))(scrutinee);
const alwaysRecur: (e: Expr) => boolean = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERecur") {
        return true;
      }
      if ($loopMatch._tag === "ETernary") {
        const { thenE: a, elseE: b } = $loopMatch;
        return alwaysRecur(a) && alwaysRecur(b);
      }
      if ($loopMatch._tag === "ELetIn") {
        const { body } = $loopMatch;
        e = body;
        continue;
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        e = lastDoExpr(exprs);
        continue;
      }
      if ($loopMatch._tag === "EMatch") {
        const { arms } = $loopMatch;
        return length(arms) > 0 && allOf((a: MatchArm) => alwaysRecur(a.body), arms);
      }
      return false;
    }
  }
};
const lastDoExpr: (exprs: Expr[]) => Expr = (exprs: Expr[]) =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => last)(_v)
      : _v.length >= 1
        ? (([, ...rest]) => lastDoExpr(rest))(_v)
        : _v.length === 0
          ? Ast.EUnit({ start: 0, end: 0 })
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
const wrapStepTails = (e: Expr, sp: SpanAt): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      return e;
    }
    case "ETernary": {
      const { cond, thenE, elseE, span: tsp } = $match;
      return Ast.ETernary(cond, wrapStepTails(thenE, sp), wrapStepTails(elseE, sp), tsp);
    }
    case "ELetIn": {
      const { name, nameSpan, annot, value, body, span: lsp } = $match;
      return Ast.ELetIn(name, nameSpan, annot, value, wrapStepTails(body, sp), lsp);
    }
    case "EDo": {
      const { exprs, span: dsp } = $match;
      return Ast.EDo(wrapDoStepTail(exprs, sp), dsp);
    }
    case "EMatch": {
      const { scrutinee, arms, span: msp } = $match;
      return Ast.EMatch(
        scrutinee,
        map(
          (a: MatchArm) => ({
            pattern: a.pattern,
            guard: a.guard,
            body: wrapStepTails(a.body, sp),
          }),
          arms,
        ),
        msp,
      );
    }
    default: {
      return Ast.ECall(Ast.ERef("_done", sp), [e], None as Option<string>, sp);
    }
  }
};
const wrapDoStepTail = (exprs: Expr[], sp: SpanAt): Expr[] =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => [wrapStepTails(last, sp)])(_v)
      : _v.length >= 1
        ? (([first, ...rest]) => [first, ...wrapDoStepTail(rest, sp)])(_v)
        : _v.length === 0
          ? ([] as Expr[])
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
const loopParamNames: <A>(params: ({ name: string } & A)[]) => string = <A>(
  params: ({ name: string } & A)[],
) =>
  _Str_join(
    ", ",
    map((p: { name: string } & A) => p.name, params),
  );
const tempName = (ctx: GCtx, name: string): string =>
  _Set_has(name, ctx.userNames) || _Set_has(name, ctx.valueRefs) ? tempName(ctx, `${name}$`) : name;
const genRecurTemps = (ctx: GCtx, args: Expr[], params: LoopParam[], i: number): string =>
  ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some"
      ? (([{ value: a }, { value: p }]) =>
          ((name: string) =>
            `const ${suffixOr(name, hook1(ctx.annotateLetin, p.init))} = ${genExpr(ctx, a)}; ${genRecurTemps(ctx, args, params, i + 1)}`)(
            tempName(ctx, `$recur${show(i)}`),
          ))(
          _v as [
            Extract<[Option<Expr>, Option<LoopParam>][0], { _tag: "Some" }>,
            Extract<[Option<Expr>, Option<LoopParam>][1], { _tag: "Some" }>,
          ],
        )
      : "")(_tuple(_Array_get(i, args), _Array_get(i, params)));
const genRecurAssignments: <A>(ctx: GCtx, params: ({ name: string } & A)[], i: number) => string =
  _curry(3, <A>(ctx: GCtx, params: ({ name: string } & A)[], i: number) =>
    _Option_match(
      _Array_get(i, params),
      () => "",
      (p) =>
        `${p.name} = ${tempName(ctx, `$recur${show(i)}`)}; ${genRecurAssignments(ctx, params, i + 1)}`,
    ),
  );
const genLoopTail = (ctx: GCtx, e: Expr, params: LoopParam[]): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecur": {
      const { args } = $match;
      return ((_v) =>
        _v[0].length === 1 && _v[1].length === 1
          ? (([[p], [a]]) => `${p.name} = ${genExpr(ctx, a)}; continue;`)(_v)
          : `${genRecurTemps(ctx, args, params, 0)}${genRecurAssignments(ctx, params, 0)}continue;`)(
        _tuple(params, args),
      );
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return hasRecur(e)
        ? `if (${genExpr(ctx, cond)}) { ${genLoopTail(ctx, thenE, params)} } else { ${genLoopTail(ctx, elseE, params)} }`
        : `return ${genExpr(ctx, e)};`;
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return hasRecur(e)
        ? `{ const ${suffixOr(name, hook1(ctx.annotateLetin, value))} = ${genExpr(ctx, value)}; ${genLoopTail(ctx, body, params)} }`
        : `return ${genExpr(ctx, e)};`;
    }
    case "EDo": {
      const { exprs } = $match;
      return hasRecur(e)
        ? `{ ${genDoLoopTail(ctx, exprs, params)} }`
        : `return ${genExpr(ctx, e)};`;
    }
    case "EMatch": {
      const { scrutinee, arms, span: sp } = $match;
      return hasRecur(e)
        ? canStatementMatch(arms, params)
          ? genLoopMatch(ctx, scrutinee, arms, params)
          : ((step: string) =>
              ((rebind: string) =>
                alwaysRecur(e)
                  ? `const _step = ${step}; ${rebind} continue;`
                  : `const _step = ${step}; if (_step._tag === ${jsStringLit("recur")}) { ${rebind} continue; } return _step.value;`)(
                ((_v) =>
                  _v.length === 1
                    ? (([p]) => `${p.name} = _step.args[0];`)(_v)
                    : `[${loopParamNames(params)}] = _step.args;`)(params),
              ))(genExpr(ctx, wrapStepTails(e, sp)))
        : `return ${genExpr(ctx, e)};`;
    }
    default: {
      return `return ${genExpr(ctx, e)};`;
    }
  }
};
const genDoLoopTail = (ctx: GCtx, exprs: Expr[], params: LoopParam[]): string =>
  ((_v) =>
    _v.length === 1
      ? (([last]) => genLoopTail(ctx, last, params))(_v)
      : _v.length >= 1
        ? (([first, ...rest]) => `${genExpr(ctx, first)}; ${genDoLoopTail(ctx, rest, params)}`)(_v)
        : _v.length === 0
          ? "return undefined;"
          : (() => {
              throw new Error("non-exhaustive match");
            })())(exprs);
const capturesAny = (names: string[], inLam: boolean, e: Expr): boolean => {
  let $names = names;
  let $inLam = inLam;
  let $e = e;
  while (true) {
    const names = $names,
      inLam = $inLam,
      e = $e;
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name: n } = $loopMatch;
        return inLam && _Array_contains(n, names);
      }
      if ($loopMatch._tag === "ELambda") {
        const { params: ps, body } = $loopMatch;
        return (
          capturesAny(names, true, body) || someOf((p: LamParam) => defaultCaptures(names, p), ps)
        );
      }
      if ($loopMatch._tag === "ELetBind") {
        const { value, body } = $loopMatch;
        return capturesAny(names, inLam, value) || capturesAny(names, true, body);
      }
      if ($loopMatch._tag === "ELoop") {
        const { params: ps, body } = $loopMatch;
        return (
          someOf((p: LoopParam) => capturesAny(names, inLam, p.init), ps) ||
          capturesAny(names, inLam, body)
        );
      }
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), args);
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return someOf((p: InterpPart) => {
          const $match = p;
          switch ($match._tag) {
            case "IPExpr": {
              const { expr: x } = $match;
              return capturesAny(names, inLam, x);
            }
            case "IPLit": {
              return false;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts);
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return (
          capturesAny(names, inLam, fn) || someOf((x: Expr) => capturesAny(names, inLam, x), args)
        );
      }
      if ($loopMatch._tag === "ELetIn") {
        const { value, body } = $loopMatch;
        return capturesAny(names, inLam, value) || capturesAny(names, inLam, body);
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return capturesAny(names, inLam, left) || capturesAny(names, inLam, right);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), exprs);
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        return (
          capturesAny(names, inLam, cond) ||
          capturesAny(names, inLam, thenE) ||
          capturesAny(names, inLam, elseE)
        );
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee, arms } = $loopMatch;
        return (
          capturesAny(names, inLam, scrutinee) ||
          someOf(
            (a: MatchArm) =>
              _Option_match(
                a.guard,
                () => false,
                (g) => capturesAny(names, inLam, g),
              ) || capturesAny(names, inLam, a.body),
            arms,
          )
        );
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return (
          _Option_match(
            spread,
            () => false,
            (sp) => capturesAny(names, inLam, sp),
          ) || someOf((f: Field) => capturesAny(names, inLam, f.value), fields)
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        const $recur0 = names;
        const $recur1 = inLam;
        const $recur2 = target;
        $names = $recur0;
        $inLam = $recur1;
        $e = $recur2;
        continue;
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return someOf((x: Expr) => capturesAny(names, inLam, x), elements);
      }
      if ($loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, true, seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return someOf((el: SeqElem) => capturesAny(names, inLam, seqElemExpr(el)), elements);
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return someOf(
          (en: MapEntry) =>
            capturesAny(names, inLam, en.key) || capturesAny(names, inLam, en.value),
          entries,
        );
      }
      return false;
    }
  }
};
const defaultCaptures = (names: string[], p: LamParam): boolean =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => defaultCaptures(names, inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
        ? (({ defaultValue: { value: d } }) => capturesAny(names, true, d))(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "Some" }
              >;
            },
          )
        : false)(p);
const plainParam: (p: LamParam) => Option<[string, SpanAt]> = (p: LamParam) =>
  ((_v) =>
    _v._tag === "LPSpanned" && _v.param._tag === "LPName" && _v.nameSpans.length === 1
      ? (({ param: { name }, nameSpans: [nsp] }) =>
          Some(_tuple(name, nsp)) as Option<[string, SpanAt]>)(
          _v as Extract<LamParam, { _tag: "LPSpanned" }> & {
            param: Extract<Extract<LamParam, { _tag: "LPSpanned" }>["param"], { _tag: "LPName" }>;
          },
        )
      : (None as Option<[string, SpanAt]>))(p);
const plainParams: (ps: LamParam[]) => Option<[string, SpanAt][]> = (ps: LamParam[]) => {
  const named: [string, SpanAt][] = _Array_flatMap(
    (p: LamParam) =>
      _Option_mapOr([] as [string, SpanAt][], (n: [string, SpanAt]) => [n], plainParam(p)),
    ps,
  );
  return length(named) === length(ps)
    ? (Some(named) as Option<[string, SpanAt][]>)
    : (None as Option<[string, SpanAt][]>);
};
const toRecur = (f: string, ps: string[], e: Expr): [Expr, boolean] =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.fn._tag === "ERef" &&
    _v.origin._tag === "None" &&
    (({ fn: { name: g }, args, span: sp }) => g === f && length(args) === length(ps))(
      _v as Extract<Expr, { _tag: "ECall" }> & {
        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
      },
    )
      ? (({ fn: { name: g }, args, span: sp }) => _tuple(Ast.ERecur(args, sp), true))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
          },
        )
      : _v._tag === "ETernary"
        ? (({ cond: c, thenE: t, elseE: x, span: sp }) =>
            (([t2, a]: [Expr, boolean]) =>
              (([x2, b]: [Expr, boolean]) => _tuple(Ast.ETernary(c, t2, x2, sp), a || b))(
                toRecur(f, ps, x),
              ))(toRecur(f, ps, t)))(_v)
        : _v._tag === "ELetIn"
          ? (({ name, nameSpan: ns, annot, value, body, span: sp }) =>
              name === f || _Array_contains(name, ps)
                ? _tuple(e, false)
                : (([b2, a]: [Expr, boolean]) =>
                    _tuple(Ast.ELetIn(name, ns, annot, value, b2, sp), a))(toRecur(f, ps, body)))(
              _v,
            )
          : _v._tag === "EDo"
            ? (({ exprs: es, span: sp }) =>
                ((last: number) =>
                  _Option_match(
                    _Array_get(last, es),
                    () => _tuple(e, false),
                    (x) =>
                      (([x2, a]: [Expr, boolean]) =>
                        _tuple(Ast.EDo(concat(_Array_take(last, es), [x2]), sp), a))(
                        toRecur(f, ps, x),
                      ),
                  ))(length(es) - 1))(_v)
            : _v._tag === "EMatch"
              ? (({ scrutinee: scrut, arms, span: sp }) =>
                  ((done: [MatchArm, boolean][]) =>
                    _tuple(
                      Ast.EMatch(
                        scrut,
                        map(
                          (d: [MatchArm, boolean]) => (([arm, ,]: [MatchArm, boolean]) => arm)(d),
                          done,
                        ),
                        sp,
                      ),
                      someOf(
                        (d: [MatchArm, boolean]) => (([, a]: [MatchArm, boolean]) => a)(d),
                        done,
                      ),
                    ))(
                    map(
                      (arm: MatchArm) =>
                        someOf(
                          (nm: string) => nm === f || _Array_contains(nm, ps),
                          boundIn(arm.pattern),
                        )
                          ? _tuple(arm, false)
                          : (([b2, a]: [Expr, boolean]) => _tuple({ ...arm, body: b2 }, a))(
                              toRecur(f, ps, arm.body),
                            ),
                      arms,
                    ),
                  ))(_v)
              : _tuple(e, false))(e);
const boundIn: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat([name], boundIn(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap(boundIn, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap((f: PatField) => boundIn(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap(boundIn, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(boundIn, ps), _Option_mapOr([] as string[], boundIn, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(boundIn, ps), _Option_mapOr([] as string[], boundIn, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([] as string[], boundIn, _Array_head(alts));
    }
    default: {
      return [] as string[];
    }
  }
};
const tailLoop = (f: string, lam: Expr): Expr => {
  const $match = lam;
  switch ($match._tag) {
    case "ELambda": {
      const { params: ps, body, span: sp } = $match;
      return ((_v) =>
        _v._tag === "Some" &&
        (({ value: named }) =>
          !someOf((nn: [string, SpanAt]) => (([nm, ,]: [string, SpanAt]) => nm === f)(nn), named))(
          _v,
        )
          ? (({ value: named }) =>
              (([b2, found]: [Expr, boolean]) => {
                const params: LoopParam[] = map(
                  (nn: [string, SpanAt]) =>
                    (([nm, nsp]: [string, SpanAt]) => ({
                      name: nm,
                      nameSpan: nsp,
                      init: Ast.ERef(nm, nsp),
                    }))(nn),
                  named,
                );
                return found && !loopNeedsStep(b2, params)
                  ? Ast.ELambda(ps, Ast.ELoop(params, b2, sp), sp)
                  : lam;
              })(
                toRecur(
                  f,
                  map((nn: [string, SpanAt]) => (([nm, ,]: [string, SpanAt]) => nm)(nn), named),
                  body,
                ),
              ))(_v)
          : lam)(plainParams(ps));
    }
    default: {
      return lam;
    }
  }
};
const tailLoopsIn: (e: Expr) => Expr = (e: Expr) => {
  const $match = mapKids(e, tailLoopsIn);
  switch ($match._tag) {
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, ns, annot, tailLoop(name, value), body, sp);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const tailLoops: (stmts: Stmt[]) => Stmt[] = (stmts: Stmt[]) =>
  map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan: ns, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(name, ns, annot, tailLoop(name, tailLoopsIn(value)), exported, doc, sp);
      }
      case "SExpr": {
        const { value, span: sp } = $match;
        return Ast.SExpr(tailLoopsIn(value), sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
const identityLoop: <A>(params: ({ init: Expr; name: string; nameSpan: SpanAt } & A)[]) => boolean =
  <A>(params: ({ init: Expr; name: string; nameSpan: SpanAt } & A)[]) =>
    allOf((p: { init: Expr; name: string; nameSpan: SpanAt } & A) => {
      const $match = p.init;
      switch ($match._tag) {
        case "ERef": {
          const { name: n, span: sp } = $match;
          return n === p.name && eq(sp, p.nameSpan);
        }
        default: {
          return false;
        }
      }
    }, params);
const genLoopBlock = (ctx: GCtx, params: LoopParam[], body: Expr): string => {
  const snap: boolean = capturesAny(
    map((p: LoopParam) => p.name, params),
    false,
    body,
  );
  const state: LoopParam[] = snap
    ? map((p: LoopParam) => ({ ...p, name: tempName(ctx, `$${p.name}`) }), params)
    : params;
  const tailCtx: GCtx = snap
    ? {
        ...ctx,
        userNames: _Set_union(ctx.userNames, _Set_fromArray(map((p: LoopParam) => p.name, state))),
      }
    : ctx;
  const same: boolean = identityLoop(params);
  const outer: boolean =
    !snap &&
    !same &&
    someOf(
      (p: LoopParam) =>
        capturesAny(
          map((q: LoopParam) => q.name, params),
          true,
          p.init,
        ),
      params,
    );
  const typed: (a: LoopParam) => string = (p) =>
    same ? p.name : suffixOr(p.name, hook1(ctx.annotateLetin, p.init));
  const decls: string =
    same && !snap
      ? ""
      : _Str_join(
          " ",
          map((p: LoopParam) => `let ${typed(p)} = ${genExpr(ctx, p.init)};`, state),
        );
  const binds: string = snap
    ? `const ${_Str_join(
        ", ",
        map((p: LoopParam) => `${p.name} = ${tempName(ctx, `$${p.name}`)}`, params),
      )}; `
    : "";
  const run: string = `while (true) { ${binds}${genLoopTail(tailCtx, body, state)} }`;
  return outer
    ? `return ((${_Str_join(", ", map(typed, state))}) => { ${run} })(${_Str_join(
        ", ",
        map((p: LoopParam) => genExpr(ctx, p.init), state),
      )});`
    : `${decls} ${run}`;
};
const loopParamFree: <A, B>(params: ({ name: A } & B)[], i: number, seen: Set<A>) => boolean =
  _curry(3, <A, B>(params: ({ name: A } & B)[], i: number, seen: Set<A>) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, params);
        if ($loopMatch._tag === "None") {
          return true;
        }
        if ($loopMatch._tag === "Some") {
          const { value: p } = $loopMatch;
          if (_Set_has(p.name, seen)) {
            return false;
          } else {
            const $recur0 = params;
            const $recur1 = i + 1;
            const $recur2 = seen;
            params = $recur0;
            i = $recur1;
            seen = $recur2;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  });
const genLambdaBody = (ctx: GCtx, e: Expr): string => {
  const $match = e;
  switch ($match._tag) {
    case "ERecord": {
      return `(${genExpr(ctx, e)})`;
    }
    default: {
      return genExpr(ctx, e);
    }
  }
};
const paramNames: (p: LamParam) => string[] = (p: LamParam) => {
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
        return [name];
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return names;
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return fields;
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return [name];
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const genLabeledFill = (ctx: GCtx, labVar: string, hoist: boolean, lab: LamParam): string => {
  const $match = lab;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner } = $match;
      return genLabeledFill(ctx, labVar, hoist, inner);
    }
    case "LPLabeled": {
      const { name, optional, defaultValue } = $match;
      const access: string = `(${labVar} ?? {}).${name}`;
      return _Option_match(
        defaultValue,
        () =>
          optional
            ? `const ${name} = ${access} != null ? { _tag: "Some", value: ${access} } : { _tag: "None" };`
            : `const ${name} = ${access};`,
        (d) =>
          hoist
            ? `const ${name} = ${tempName(ctx, `${labVar}_${name}`)};`
            : `const ${name} = ${access} != null ? ${access} : ${genExpr(ctx, d)};`,
      );
    }
    default: {
      return "";
    }
  }
};
const genFillDecls = (ctx: GCtx, fills: { labVar: string; labs: LamParam[] }[]): string =>
  ((_v) =>
    _v.length === 0
      ? ""
      : `${_Str_join(
          " ",
          map(
            (g: { labVar: string; labs: LamParam[] }) =>
              _Str_join(
                " ",
                map((lab: LamParam) => genLabeledFill(ctx, g.labVar, false, lab), g.labs),
              ),
            fills,
          ),
        )} `)(fills);
const genHoistedDefault = (ctx: GCtx, labVar: string, lab: LamParam): string =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => genHoistedDefault(ctx, labVar, inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
        ? (({ name, defaultValue: { value: d } }) =>
            ((access: string) =>
              `const ${tempName(ctx, `${labVar}_${name}`)} = ${access} != null ? ${access} : ${genExpr(ctx, d)};`)(
              `(${labVar} ?? {}).${name}`,
            ))(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "Some" }
              >;
            },
          )
        : "")(lab);
const blockNames = (e: Expr, acc: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ELetIn") {
        const { name, body } = $loopMatch;
        const $recur0 = body;
        const $recur1 = _Set_add(name, acc);
        e = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "ELoop") {
        const { params } = $loopMatch;
        return reduce(
          _curry(2, (s: Set<string>, p: LoopParam) => _Set_add(p.name, s)),
          acc,
          params,
        );
      }
      return acc;
    }
  }
};
const labelDefaults: (lab: LamParam) => Expr[] = (lab: LamParam) =>
  ((_v) =>
    _v._tag === "LPSpanned"
      ? (({ param: inner }) => labelDefaults(inner))(_v)
      : _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
        ? (({ defaultValue: { value: d } }) => [d])(
            _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
              defaultValue: Extract<
                Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                { _tag: "Some" }
              >;
            },
          )
        : ([] as Expr[]))(lab);
const hoistsDefaults: <A>(ctx: GCtx, fills: ({ labs: LamParam[] } & A)[], body: Expr) => boolean =
  _curry(3, <A>(ctx: GCtx, fills: ({ labs: LamParam[] } & A)[], body: Expr) => {
    const declared: Set<string> = fillNames(
      fills,
      blockNames(body, _Set_fromArray([] as string[])),
    );
    const refs: Set<string> = reduce(
      _curry(2, (s: Set<string>, d: Expr) => exprRefs(ctx, d, s)),
      _Set_fromArray([] as string[]),
      _Array_flatMap((g: { labs: LamParam[] } & A) => _Array_flatMap(labelDefaults, g.labs), fills),
    );
    return someOf((n: string) => _Set_has(n, declared), _Set_toArray(refs));
  });
const genHoistedBody = (
  ctx: GCtx,
  fills: { labVar: string; labs: LamParam[] }[],
  body: Expr,
  bound: Set<string>,
  prefix: string,
): string =>
  ((_v) =>
    _v.length === 0
      ? genLambdaBodyIn(ctx, body, bound, prefix)
      : _v.length >= 1
        ? (([g, ...rest]) =>
            ((defaults: string) =>
              ((labels: string) =>
                `{ ${prefix}${defaults} ${genHoistedBody(ctx, rest, body, bound, `${labels} `)} }`)(
                _Str_join(
                  " ",
                  map((lab: LamParam) => genLabeledFill(ctx, g.labVar, true, lab), g.labs),
                ),
              ))(
              _Str_join(
                " ",
                map((lab: LamParam) => genHoistedDefault(ctx, g.labVar, lab), g.labs),
              ),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fills);
const fillNames: <A>(fills: ({ labs: LamParam[] } & A)[], acc: Set<string>) => Set<string> = _curry(
  2,
  <A>(fills: ({ labs: LamParam[] } & A)[], acc: Set<string>) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([g, ...rest]) =>
              fillNames(
                rest,
                reduce(
                  _curry(2, (s: Set<string>, lab: LamParam) => {
                    const $match = lab;
                    switch ($match._tag) {
                      case "LPSpanned": {
                        const { param: inner } = $match;
                        const $match$ = inner;
                        switch ($match$._tag) {
                          case "LPLabeled": {
                            const { name } = $match$;
                            return _Set_add(name, s);
                          }
                          default: {
                            return s;
                          }
                        }
                      }
                      case "LPLabeled": {
                        const { name } = $match;
                        return _Set_add(name, s);
                      }
                      default: {
                        return s;
                      }
                    }
                  }),
                  acc,
                  g.labs,
                ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(fills),
);
const addNames: <A>(names: A[], i: number, acc: Set<A>) => Set<A> = _curry(
  3,
  <A>(names: A[], i: number, acc: Set<A>) => {
    while (true) {
      {
        const $loopMatch = _Array_get(i, names);
        if ($loopMatch._tag === "None") {
          return acc;
        }
        if ($loopMatch._tag === "Some") {
          const { value: n } = $loopMatch;
          const $recur0 = names;
          const $recur1 = i + 1;
          const $recur2 = _Set_add(n, acc);
          names = $recur0;
          i = $recur1;
          acc = $recur2;
          continue;
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const paramNameSet = (params: LamParam[], i: number, acc: Set<string>): Set<string> => {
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
        const $recur2 = addNames(paramNames(p), 0, acc);
        params = $recur0;
        i = $recur1;
        acc = $recur2;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const isLambdaExpr: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const groupNamesItself = (ctx: GCtx, e: Expr): boolean => {
  let cur: Expr = e;
  let names: string[] = [] as string[];
  let values: Expr[] = [] as Expr[];
  while (true) {
    const _step = ((_v) =>
      _v._tag === "ELetIn" &&
      (({ name, value, body: rest }) => isLambdaExpr(value) && !_Array_contains(name, names))(_v)
        ? (({ name, value, body: rest }) =>
            _recur(rest, concat(names, [name]), concat(values, [value])))(_v)
        : ((refs: Set<string>) =>
            _done(_Option_isSome(_Array_find((n: string) => _Set_has(n, refs), names))))(
            reduce(
              _curry(2, (acc: Set<string>, v: Expr) => exprRefs(ctx, v, acc)),
              _Set_fromArray([] as string[]),
              values,
            ),
          ))(cur);
    if (_step._tag === "recur") {
      [cur, names, values] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const letBlockLoop = (
  ctx: GCtx,
  e: Expr,
  seen: Set<string>,
  decls: string[],
): [string[], Expr, Set<string>] =>
  letBlockGo(
    ctx,
    e,
    seen,
    decls,
    _Set_fromArray([] as string[]),
    _Set_fromArray([] as string[]),
    false,
  );
const letBlockGo = (
  ctx: GCtx,
  e: Expr,
  seen: Set<string>,
  decls: string[],
  outer: Set<string>,
  group: Set<string>,
  inGroup: boolean,
): [string[], Expr, Set<string>] => {
  const $match = e;
  switch ($match._tag) {
    case "ELetIn": {
      const { name, value, body } = $match;
      const isLam: boolean = ((_v) => (_v._tag === "ELambda" ? true : false))(value);
      const joins: boolean = isLam && inGroup;
      const refs: Set<string> = exprRefs(ctx, value, _Set_fromArray([] as string[]));
      return _Set_has(name, seen) ||
        _Set_has(name, outer) ||
        (!joins && _Set_has(name, group)) ||
        (!isLam && _Set_has(name, refs))
        ? _tuple(decls, e, seen)
        : letBlockGo(
            ctx,
            body,
            _Set_add(name, seen),
            _Array_append(
              `const ${suffixOr(name, hook1(ctx.annotateLetin, value))} = ${genExpr(ctx, value)};`,
              decls,
            ),
            joins
              ? outer
              : isLam
                ? _Set_union(outer, group)
                : _Set_union(_Set_union(outer, group), refs),
            joins ? _Set_union(group, refs) : isLam ? refs : _Set_fromArray([] as string[]),
            isLam,
          );
    }
    default: {
      return _tuple(decls, e, seen);
    }
  }
};
const genLambdaBodyIn = (ctx: GCtx, e: Expr, bound: Set<string>, prefix: string): string =>
  (([decls, rest, seen]: [string[], Expr, Set<string>]) =>
    length(decls) === 0
      ? ((_v) =>
          _v._tag === "ELoop"
            ? (({ params, body }) =>
                loopParamFree(params, 0, bound) || identityLoop(params)
                  ? `{ ${prefix}${genLoopBlock(ctx, params, body)} }`
                  : prefix === ""
                    ? genLambdaBody(ctx, e)
                    : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(_v)
            : _v._tag === "EMatch"
              ? (({ scrutinee, arms }) =>
                  canFunctionMatch(ctx, scrutinee, arms)
                    ? `{ ${prefix}${genFunctionMatch(ctx, scrutinee, arms)} }`
                    : prefix === ""
                      ? genLambdaBody(ctx, e)
                      : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(_v)
              : prefix === ""
                ? genLambdaBody(ctx, e)
                : `{ ${prefix}return ${genLambdaBody(ctx, e)}; }`)(e)
      : ((block: string) =>
          ((_v) =>
            _v._tag === "ELoop"
              ? (({ params, body }) =>
                  loopParamFree(params, 0, seen)
                    ? `{ ${prefix}${block} ${genLoopBlock(ctx, params, body)} }`
                    : `{ ${prefix}${block} return ${genExpr(ctx, rest)}; }`)(_v)
              : _v._tag === "EMatch"
                ? (({ scrutinee, arms }) =>
                    canFunctionMatch(ctx, scrutinee, arms)
                      ? `{ ${prefix}${block} ${genFunctionMatch(ctx, scrutinee, arms)} }`
                      : `{ ${prefix}${block} return ${genExpr(ctx, rest)}; }`)(_v)
                : `{ ${prefix}${block} return ${genExpr(ctx, rest)}; }`)(rest))(
          _Str_join(" ", decls),
        ))(letBlockLoop(ctx, e, bound, [] as string[]));
const functionMatchArms: <A, B>(
  arms: ({ guard: Option<A>; pattern: Pattern } & B)[],
  tags: Set<string>,
) => boolean = _curry(
  2,
  <A, B>(arms: ({ guard: Option<A>; pattern: Pattern } & B)[], tags: Set<string>) =>
    ((_v) =>
      _v.length === 0
        ? _Set_size(tags) > 0
        : _v.length >= 1
          ? (([a, ...rest]) =>
              _Option_isNone(a.guard) &&
              ((_v) =>
                _v._tag === "PCtor"
                  ? (({ ctor: name, args }) =>
                      !_Set_has(name, tags) &&
                      allOf((p: Pattern) => {
                        const $match = p;
                        switch ($match._tag) {
                          case "PBind": {
                            return true;
                          }
                          case "PWild": {
                            return true;
                          }
                          default: {
                            return false;
                          }
                        }
                      }, args) &&
                      functionMatchArms(rest, _Set_add(name, tags)))(_v)
                  : _v._tag === "PBind"
                    ? length(rest) === 0 && _Set_size(tags) > 0
                    : _v._tag === "PWild"
                      ? length(rest) === 0 && _Set_size(tags) > 0
                      : false)(a.pattern))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(arms),
);
const canFunctionMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): boolean =>
  _Option_isNone(builtinMatchPlan(ctx, scrutinee, arms)) &&
  ((_v) =>
    _v._tag === "EField" && _v.optional === true
      ? false
      : functionMatchArms(arms, _Set_fromArray([] as string[])))(scrutinee);
const functionPatternNames: (pattern: Pattern) => string[] = (pattern: Pattern) => {
  const $match = pattern;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap((p: Pattern) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "PBind": {
            const { name } = $match$;
            return [name];
          }
          default: {
            return [] as string[];
          }
        }
      }, args);
    }
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    default: {
      return [] as string[];
    }
  }
};
const genFunctionTail = (ctx: GCtx, e: Expr, bound: Set<string>): string =>
  (([decls, rest, seen]: [string[], Expr, Set<string>]) => {
    const prefix: string = _Str_join(" ", decls);
    const $match = rest;
    switch ($match._tag) {
      case "EMatch": {
        const { scrutinee, arms } = $match;
        return canFunctionMatch(ctx, scrutinee, arms)
          ? `${prefix} ${genFunctionMatch(ctx, scrutinee, arms)}`
          : `${prefix} return ${genExpr(ctx, rest)};`;
      }
      case "ELoop": {
        const { params, body } = $match;
        return loopParamFree(params, 0, seen)
          ? `${prefix} ${genLoopBlock(ctx, params, body)}`
          : `${prefix} return ${genExpr(ctx, rest)};`;
      }
      default: {
        return `${prefix} return ${genExpr(ctx, rest)};`;
      }
    }
  })(letBlockLoop(ctx, e, bound, [] as string[]));
const genFunctionCases = (ctx: GCtx, arms: MatchArm[], root: string): string =>
  _Str_join(
    " ",
    map((a: MatchArm) => {
      const label: string = ((_v) =>
        _v._tag === "PCtor"
          ? (({ ctor: name, ns }) =>
              (([, lit]: [string, string]) => `case ${jsStringLit(lit)}:`)(
                tagOf(ctx.keys, ctorKeyOf(name, ns)),
              ))(_v)
          : "default:")(a.pattern);
      const slot: string = patSlot(ctx.keys, a.pattern);
      const bind: string = slot === "" ? "" : `const ${slot} = ${root}; `;
      const bound: Set<string> = _Set_fromArray(functionPatternNames(a.pattern));
      return `${label} { ${bind}${genFunctionTail(ctx, a.body, bound)} }`;
    }, arms),
  );
/**
 * The discriminant key a ctor `switch` reads: every arm names a ctor of one
 * type (ADR 0156), so the first ctor arm decides.
 */
const switchKey: <A>(ctx: GCtx, arms: ({ pattern: Pattern } & A)[]) => string = _curry(
  2,
  <A>(ctx: GCtx, arms: ({ pattern: Pattern } & A)[]) =>
    ((_v) =>
      _v.length === 0
        ? "_tag"
        : _v.length >= 1
          ? (([a, ...rest]) =>
              ((_v) =>
                _v._tag === "PCtor"
                  ? (({ ctor: name, ns }) =>
                      (([key, ,]: [string, string]) => key)(tagOf(ctx.keys, ctorKeyOf(name, ns))))(
                      _v,
                    )
                  : switchKey(ctx, rest))(a.pattern))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(arms),
);
const genFunctionMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string => {
  const root: string = tempName(ctx, "$match");
  const nestedCtx: GCtx = { ...ctx, userNames: _Set_add(root, ctx.userNames) };
  const fallback: string = someOf((a: MatchArm) => isCatchAll(a.pattern), arms)
    ? ""
    : 'default: { throw new Error("non-exhaustive match"); }';
  return `const ${root} = ${genExpr(ctx, scrutinee)}; switch (${root}.${switchKey(ctx, arms)}) { ${genFunctionCases(nestedCtx, arms, root)} ${fallback} }`;
};
const isCatchAll: (p: Pattern) => boolean = (p: Pattern) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat } = $loopMatch;
        p = pat;
        continue;
      }
      if ($loopMatch._tag === "PWild") {
        return true;
      }
      if ($loopMatch._tag === "PUnit") {
        return true;
      }
      if ($loopMatch._tag === "PBind") {
        return true;
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return allOf((f: PatField) => isCatchAll(f.pat), fields);
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return allOf(isCatchAll, elems);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest } = $loopMatch;
        return length(elems) === 0 && _Option_isSome(rest);
      }
      return false;
    }
  }
};
const isPList: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const catchAllParam = (ctx: GCtx, p: Pattern): string => {
  const $match = p;
  switch ($match._tag) {
    case "PArr": {
      const { rest } = $match;
      return ((_v) =>
        _v._tag === "Some" && _v.value._tag === "PBind"
          ? (({ value: { name } }) => `(${name})`)(
              _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                  { _tag: "PBind" }
                >;
              },
            )
          : "()")(rest);
    }
    case "PList": {
      const { rest } = $match;
      return ((_v) =>
        _v._tag === "Some" && _v.value._tag === "PBind"
          ? (({ value: { name } }) => `(${name})`)(
              _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                  { _tag: "PBind" }
                >;
              },
            )
          : "()")(rest);
    }
    default: {
      const slot: string = patSlot(ctx.keys, p);
      return slot === "" ? "()" : `(${slot})`;
    }
  }
};
const isListMatch: <A>(arms: ({ pattern: Pattern } & A)[]) => boolean = <A>(
  arms: ({ pattern: Pattern } & A)[],
) => someOf((a: { pattern: Pattern } & A) => isPList(a.pattern) && !isCatchAll(a.pattern), arms);
const listTail: <A>(from: A) => string = <A>(from: A) =>
  concat(
    concat(
      concat("_list(function* () { for (let _i = ", show(from)),
      "; _i < _b.length; _i++) yield _b[_i]; ",
    ),
    "if (!_done) { let _s; while (!(_s = _it.next()).done) yield _s.value; } })",
  );
const listArmGuards = (ctx: GCtx, elems: Pattern[], i: number): string[] =>
  _Option_match(
    _Array_get(i, elems),
    () => [] as string[],
    (el) =>
      _Array_concat(patConds(ctx.keys, el, `_b[${show(i)}]`), listArmGuards(ctx, elems, i + 1)),
  );
const listArmBinds = (ctx: GCtx, elems: Pattern[], i: number): [string[], string[]] =>
  _Option_match(
    _Array_get(i, elems),
    () => _tuple([] as string[], [] as string[]),
    (el) =>
      (([restParams, restArgs]: [string[], string[]]) => {
        const reads: string[] = patReads(ctx.keys, el);
        return _tuple(
          concat(reads, restParams),
          concat(
            map((_: string) => `_b[${show(i)}]`, reads),
            restArgs,
          ),
        );
      })(listArmBinds(ctx, elems, i + 1)),
  );
const genListArm = (ctx: GCtx, p: Pattern, body: Expr): string => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      const { elems, rest } = $match;
      const n: number = length(elems);
      const guards: string[] = listArmGuards(ctx, elems, 0);
      const head: string = _Option_isSome(rest)
        ? `_pull(${show(n)})`
        : `!_pull(${show(n + 1)}) && _b.length === ${show(n)}`;
      const cond: string = _Str_join(" && ", _Array_prepend(head, guards));
      return (([params0, args0]: [string[], string[]]) =>
        (([params, args]: [string[], string[]]) =>
          `  if (${cond}) return ((${_Str_join(", ", params)}) => ${genLambdaBody(ctx, body)})(${_Str_join(", ", args)});`)(
          ((_v) =>
            _v._tag === "Some" && _v.value._tag === "PBind"
              ? (({ value: { name } }) =>
                  _tuple(_Array_append(name, params0), _Array_append(listTail(n), args0)))(
                  _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                    value: Extract<
                      Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                      { _tag: "PBind" }
                    >;
                  },
                )
              : _tuple(params0, args0))(rest),
        ))(listArmBinds(ctx, elems, 0));
    }
    default: {
      return "";
    }
  }
};
const listMatchLoop = (ctx: GCtx, arms: MatchArm[], i: number): [string[], string] =>
  _Option_match(
    _Array_get(i, arms),
    () =>
      _tuple([] as string[], '(() => { throw new Error("non-exhaustive lazy-list switch"); })()'),
    (a) =>
      isPList(a.pattern) && !isCatchAll(a.pattern)
        ? (([restLines, fallback]: [string[], string]) =>
            _tuple(_Array_prepend(genListArm(ctx, a.pattern, a.body), restLines), fallback))(
            listMatchLoop(ctx, arms, i + 1),
          )
        : isCatchAll(a.pattern)
          ? ((restName: Option<string>) =>
              ((fallback: string) => _tuple([] as string[], fallback))(
                _Option_match(
                  restName,
                  () => genExpr(ctx, a.body),
                  (name) => `((${name}) => ${genLambdaBody(ctx, a.body)})(${listTail(0)})`,
                ),
              ))(
              ((_v) =>
                _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
                  ? (({
                      rest: {
                        value: { name },
                      },
                    }) => Some(name) as Option<string>)(
                      _v as Extract<Pattern, { _tag: "PList" }> & {
                        rest: Extract<
                          Extract<Pattern, { _tag: "PList" }>["rest"],
                          { _tag: "Some" }
                        > & {
                          value: Extract<
                            Extract<
                              Extract<Pattern, { _tag: "PList" }>["rest"],
                              { _tag: "Some" }
                            >["value"],
                            { _tag: "PBind" }
                          >;
                        };
                      },
                    )
                  : _v._tag === "PBind"
                    ? (({ name }) => Some(name) as Option<string>)(_v)
                    : (None as Option<string>))(a.pattern),
            )
          : listMatchLoop(ctx, arms, i + 1),
  );
const genListMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string =>
  (([armLines, fallback]: [string[], string]) =>
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    "((_it) => { const _b = []; let _done = false; ",
                    "const _pull = (_n) => { while (_b.length < _n && !_done) { const _s = _it.next(); ",
                  ),
                  "if (_s.done) _done = true; else _b.push(_s.value); } return _b.length >= _n; };\n",
                ),
                _Str_join("\n", armLines),
              ),
              "\n  return ",
            ),
            fallback,
          ),
          ";\n})(",
        ),
        genExpr(ctx, scrutinee),
      ),
      "[Symbol.iterator]())",
    ))(listMatchLoop(ctx, arms, 0));
const matchArmsLoop = (
  ctx: GCtx,
  arms: MatchArm[],
  i: number,
  base: Option<string>,
): [string[], Option<[Pattern, Expr]>] =>
  _Option_match(
    _Array_get(i, arms),
    () => _tuple([] as string[], None as Option<[Pattern, Expr]>),
    (a) =>
      (([restLines, restCatch]: [string[], Option<[Pattern, Expr]>]) =>
        _Option_match(
          a.guard,
          () =>
            isCatchAll(a.pattern)
              ? _tuple(restLines, Some(_tuple(a.pattern, a.body)) as Option<[Pattern, Expr]>)
              : _tuple(
                  _Array_prepend(`  ${genWithArm(ctx, a.pattern, a.body, base)}`, restLines),
                  restCatch,
                ),
          (g) =>
            _tuple(
              _Array_prepend(
                `  ${genGuardArm(ctx, a.pattern, a.body, Some(g) as Option<Expr>, base)}`,
                restLines,
              ),
              restCatch,
            ),
        ))(matchArmsLoop(ctx, arms, i + 1, base)),
  );
/**
 * Any eager-array arm? Decides the ADR 0038 close-out below.
 */
const hasArrArm: <A>(arms: ({ pattern: Pattern } & A)[]) => boolean = <A>(
  arms: ({ pattern: Pattern } & A)[],
) =>
  someOf((a: { pattern: Pattern } & A) => {
    const $match = a.pattern;
    switch ($match._tag) {
      case "PArr": {
        return true;
      }
      default: {
        return false;
      }
    }
  }, arms);
/**
 * Does TypeScript's own narrowing on `_v` type this arm's bindings? A
 * discriminant or literal test on `_v` itself does; a test on a nested field
 * narrows only that field, so a destructuring that reaches past it needs the
 * arm's `patTarget` (ADR 0031).
 */
const isShallowArm = (ctx: GCtx, p: Pattern): boolean => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat } = $match;
      return isShallowPat(pat);
    }
    default: {
      return isShallowPat(p) || patSlot(ctx.keys, p) === "";
    }
  }
};
const isShallowPat: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { args } = $match;
      return allOf(isFlatSub, args);
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf((f: PatField) => isFlatSub(f.pat), fields);
    }
    case "PLit": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PStr": {
      return true;
    }
    default: {
      return isCatchAll(p);
    }
  }
};
/**
 * `_v` as an arm's bindings see it: cast to the arm's narrowed type when the
 * tests do not narrow it themselves and that type refines the base. The tests just proved the cast, as they
 * prove the `_v is T` predicate of the `match()` form.
 */
const armView = (ctx: GCtx, p: Pattern, base: Option<string>): string =>
  ((_v) =>
    _v._tag === "Some" && (({ value: b }) => !isShallowArm(ctx, p))(_v)
      ? (({ value: b }) =>
          ((target: string) => (target === b ? "_v" : `(_v as ${target})`))(
            patTarget(ctx.keys, p, b),
          ))(_v)
      : "_v")(base);
/**
 * Run `body` under the pattern's bindings, destructured from `view`.
 */
const underBinds = (ctx: GCtx, p: Pattern, view: string, body: string): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name } = $match;
      const slot: string = patSlot(ctx.keys, pat);
      return slot === ""
        ? `((${name}) => ${body})(${view})`
        : `((${name}) => ((${slot}) => ${body})(${name}))(${view})`;
    }
    default: {
      const slot: string = patSlot(ctx.keys, p);
      return slot === "" ? body : `((${slot}) => ${body})(${view})`;
    }
  }
};
const ternArmTest = (
  ctx: GCtx,
  p: Pattern,
  guardOpt: Option<Expr>,
  base: Option<string>,
): string => {
  const conds: string[] = patConds(ctx.keys, p, "_v");
  const all: string[] = _Option_match(
    guardOpt,
    () => conds,
    (g) => _Array_append(underBinds(ctx, p, armView(ctx, p, base), `(${genExpr(ctx, g)})`), conds),
  );
  return length(all) === 0 ? "true" : _Str_join(" && ", all);
};
const ternArms = (ctx: GCtx, arms: MatchArm[], i: number, base: Option<string>): string =>
  _Option_match(
    _Array_get(i, arms),
    () => '(() => { throw new Error("non-exhaustive match"); })()',
    (a) => {
      const body: string = `(${genLambdaBody(ctx, a.body)})`;
      return _Option_isNone(a.guard) && isCatchAll(a.pattern)
        ? ((_v) => (_v === "()" ? body : ((param) => `(${param} => ${body})(_v)`)(_v)))(
            catchAllParam(ctx, a.pattern),
          )
        : `${ternArmTest(ctx, a.pattern, a.guard, base)}
    ? ${underBinds(ctx, a.pattern, armView(ctx, a.pattern, base), body)}
    : ${ternArms(ctx, arms, i + 1, base)}`;
    },
  );
/**
 * A match lowers to a ternary chain over `_v` (ADR 0113), except where the
 * TypeScript backend could not type an arm's bindings: a nested pattern on a
 * scrutinee whose type it cannot name keeps the `match()` form.
 */
const ternaryTypes: <A, B>(
  ctx: GCtx,
  arms: ({ pattern: Pattern } & B)[],
  base: Option<A>,
) => boolean = _curry(
  3,
  <A, B>(ctx: GCtx, arms: ({ pattern: Pattern } & B)[], base: Option<A>) =>
    _Option_isNone(ctx.guardBaseType) ||
    _Option_isSome(base) ||
    allOf((a: { pattern: Pattern } & B) => isShallowArm(ctx, a.pattern), arms),
);

const isOptionalNone: (pattern: Pattern) => boolean = (pattern: Pattern) =>
  ((_v) =>
    _v._tag === "PCtor" && _v.ctor === "None"
      ? (({ args, ns }) => length(args) === 0 && _Option_isNone(ns))(_v)
      : false)(pattern);
const optionalMatchPair: <A, C, E, F>(
  present: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  absent: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
) => Option<OptionalMatch> = _curry(
  2,
  <A, C, E, F>(
    present: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    absent: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  ) =>
    _Option_isSome(present.guard) || _Option_isSome(absent.guard) || !isOptionalNone(absent.pattern)
      ? None
      : ((_v) =>
          _v._tag === "PCtor" && _v.ctor === "Some"
            ? (({ args, ns }) =>
                length(args) === 1 && _Option_isNone(ns)
                  ? ((_v) =>
                      _v._tag === "Some" && _v.value._tag === "PBind"
                        ? (({ value: { name } }) =>
                            Some({
                              binding: name,
                              present: present.body,
                              absent: absent.body,
                            }) as Option<OptionalMatch>)(
                            _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                              value: Extract<
                                Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                                { _tag: "PBind" }
                              >;
                            },
                          )
                        : _v._tag === "Some" && _v.value._tag === "PWild"
                          ? (Some({
                              binding: "",
                              present: present.body,
                              absent: absent.body,
                            }) as Option<OptionalMatch>)
                          : None)(_Array_get(0, args))
                  : None)(_v)
            : None)(present.pattern),
);
const optionalMatch: <A, C>(
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<OptionalMatch> = <A, C>(
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) =>
  ((_v) =>
    _v.length === 2
      ? (([a, b]) =>
          _Option_match(
            optionalMatchPair(a, b),
            () => optionalMatchPair(b, a),
            (plan) => Some(plan) as Option<OptionalMatch>,
          ))(_v)
      : None)(arms);
/**
 * Whether an optional-field scrutinee lowers through the fused Some/None path
 * (builtin Option layout, two plain arms), so it never builds an Option.
 */
const fusesOptionalMatch = (ctx: GCtx, arms: MatchArm[]): boolean =>
  ((_v) =>
    _v[0]._tag === "Some" &&
    _v[0].value.length === 1 &&
    _v[0].value[0] === "value" &&
    _v[1]._tag === "Some" &&
    _v[1].value.length === 0
      ? _Option_isSome(optionalMatch(arms))
      : false)(_tuple(_Map_get("Some", ctx.keys), _Map_get("None", ctx.keys)));
const genOptionalMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): Option<string> =>
  ((_v) =>
    _v._tag === "EField" && _v.optional === true
      ? (({ target, name }) =>
          ((_v) =>
            _v[0]._tag === "Some" &&
            _v[0].value.length === 1 &&
            _v[0].value[0] === "value" &&
            _v[1]._tag === "Some" &&
            _v[1].value.length === 0
              ? _Option_match(
                  optionalMatch(arms),
                  () => None as Option<string>,
                  (plan) => Some(genOptionalBranches(ctx, target, name, plan)) as Option<string>,
                )
              : (None as Option<string>))(
            _tuple(_Map_get("Some", ctx.keys), _Map_get("None", ctx.keys)),
          ))(_v)
      : (None as Option<string>))(scrutinee);
const genOptionalBranches = (
  ctx: GCtx,
  target: Expr,
  name: string,
  plan: OptionalMatch,
): string => {
  const value: string = tempName(ctx, "$optional");
  const bind: string = plan.binding === "" ? "" : `const ${plan.binding} = ${value}; `;
  return `((${value}) => { if (${value} != null) { ${bind}return ${genExpr(ctx, plan.present)}; } return ${genExpr(ctx, plan.absent)}; })(${genMember(ctx, target)}.${name})`;
};
const genMatch = (ctx: GCtx, scrutinee: Expr, arms0: MatchArm[]): string => {
  const arms: MatchArm[] = splitOrArms(ctx.keys, arms0);
  return _Option_match(
    genOptionalMatch(ctx, scrutinee, arms),
    () => genOrdinaryMatch(ctx, scrutinee, arms),
    (fused) => fused,
  );
};
const genOrdinaryMatch = (ctx: GCtx, scrutinee: Expr, arms: MatchArm[]): string =>
  _Option_match(
    builtinMatchPlan(ctx, scrutinee, arms),
    () =>
      isListMatch(arms)
        ? genListMatch(ctx, scrutinee, arms)
        : ((base: Option<string>) =>
            ternaryTypes(ctx, arms, base)
              ? `((_v) => ${ternArms(ctx, arms, 0, base)})(${genExpr(ctx, scrutinee)})`
              : genMatchChain(ctx, scrutinee, arms, base))(hook1(ctx.guardBaseType, scrutinee)),
    (plan) => genBuiltinMatch(ctx, scrutinee, plan),
  );

const builtinPayload = (pattern: Pattern, ctor: string, arity: number): Option<string> =>
  ((_v) =>
    _v._tag === "PCtor" &&
    _v.ns._tag === "None" &&
    (({ ctor: name, args }) => name === ctor)(
      _v as Extract<Pattern, { _tag: "PCtor" }> & {
        ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
      },
    )
      ? (({ ctor: name, args }) =>
          ((_v) =>
            _v[0] === 0 && _v[1].length === 0
              ? (Some("") as Option<string>)
              : _v[0] === 1 && _v[1].length === 1 && _v[1][0]._tag === "PBind"
                ? (([, [{ name }]]) => Some(name) as Option<string>)(
                    _v as [
                      [number, Pattern[]][0],
                      [Extract<[number, Pattern[]][1][number], { _tag: "PBind" }>],
                    ],
                  )
                : _v[0] === 1 && _v[1].length === 1 && _v[1][0]._tag === "PWild"
                  ? (Some("") as Option<string>)
                  : (None as Option<string>))(_tuple(arity, args)))(
          _v as Extract<Pattern, { _tag: "PCtor" }> & {
            ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
          },
        )
      : (None as Option<string>))(pattern);
const builtinPair: <A, C, E, F>(
  ctx: GCtx,
  left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  helper: string,
  leftCtor: string,
  rightCtor: string,
  leftArity: number,
) => Option<BuiltinMatchPlan> = _curry(
  7,
  <A, C, E, F>(
    ctx: GCtx,
    left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
    helper: string,
    leftCtor: string,
    rightCtor: string,
    leftArity: number,
  ) =>
    _Option_isSome(left.guard) ||
    _Option_isSome(right.guard) ||
    _Map_has(leftCtor, ctx.customCtorKeys) ||
    _Map_has(rightCtor, ctx.customCtorKeys) ||
    _Set_has(helper, ctx.userNames)
      ? None
      : ((_v) =>
          _v[0]._tag === "Some" && _v[1]._tag === "Some"
            ? (([{ value: leftBinding }, { value: rightBinding }]) =>
                Some({
                  helper: helper,
                  leftBinding: leftBinding,
                  left: left.body,
                  rightBinding: rightBinding,
                  right: right.body,
                }) as Option<BuiltinMatchPlan>)(
                _v as [
                  Extract<[Option<string>, Option<string>][0], { _tag: "Some" }>,
                  Extract<[Option<string>, Option<string>][1], { _tag: "Some" }>,
                ],
              )
            : None)(
          _tuple(
            builtinPayload(left.pattern, leftCtor, leftArity),
            builtinPayload(right.pattern, rightCtor, 1),
          ),
        ),
);
const builtinMatchPair: <A, C, E, F>(
  ctx: GCtx,
  left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
) => Option<BuiltinMatchPlan> = _curry(
  3,
  <A, C, E, F>(
    ctx: GCtx,
    left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  ) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value.length === 1 &&
      _v[0].value[0] === "error" &&
      _v[1]._tag === "Some" &&
      _v[1].value.length === 1 &&
      _v[1].value[0] === "value"
        ? _Option_match(
            builtinPair(ctx, left, right, "_Result_match", "Err", "Ok", 1),
            () => builtinOptionPair(ctx, left, right),
            (plan) => Some(plan) as Option<BuiltinMatchPlan>,
          )
        : builtinOptionPair(ctx, left, right))(
      _tuple(_Map_get("Err", ctx.keys), _Map_get("Ok", ctx.keys)),
    ),
);
const builtinOptionPair: <A, C, E, F>(
  ctx: GCtx,
  left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
  right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
) => Option<BuiltinMatchPlan> = _curry(
  3,
  <A, C, E, F>(
    ctx: GCtx,
    left: { guard: Option<A>; pattern: Pattern; body: Expr } & E,
    right: { guard: Option<C>; pattern: Pattern; body: Expr } & F,
  ) =>
    ((_v) =>
      _v[0]._tag === "Some" &&
      _v[0].value.length === 0 &&
      _v[1]._tag === "Some" &&
      _v[1].value.length === 1 &&
      _v[1].value[0] === "value"
        ? builtinPair(ctx, left, right, "_Option_match", "None", "Some", 0)
        : None)(_tuple(_Map_get("None", ctx.keys), _Map_get("Some", ctx.keys))),
);
const builtinMatchPlan: <A, C>(
  ctx: GCtx,
  scrutinee: Expr,
  arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
) => Option<BuiltinMatchPlan> = _curry(
  3,
  <A, C>(
    ctx: GCtx,
    scrutinee: Expr,
    arms: ({ guard: Option<A>; pattern: Pattern; body: Expr } & C)[],
  ) =>
    ((_v) =>
      _v._tag === "EField" && _v.optional === true && _Option_isSome(optionalMatch(arms))
        ? None
        : ((_v) =>
            _v.length === 2
              ? (([left, right]) =>
                  _Option_match(
                    builtinMatchPair(ctx, left, right),
                    () => builtinMatchPair(ctx, right, left),
                    (plan) => Some(plan) as Option<BuiltinMatchPlan>,
                  ))(_v)
              : None)(arms))(scrutinee),
);
const genBuiltinHandler = (ctx: GCtx, binding: string, body: Expr): string => {
  const bound: Set<string> =
    binding === "" ? _Set_fromArray([] as string[]) : _Set_fromArray([binding]);
  return `(${binding}) => ${genLambdaBodyIn(ctx, body, bound, "")}`;
};
const genBuiltinMatch = (ctx: GCtx, scrutinee: Expr, plan: BuiltinMatchPlan): string =>
  `${plan.helper}(${genExpr(ctx, scrutinee)}, ${genBuiltinHandler(ctx, plan.leftBinding, plan.left)}, ${genBuiltinHandler(ctx, plan.rightBinding, plan.right)})`;
/**
 * The `@onrails/pattern` chain.
 */
const genMatchChain = (
  ctx: GCtx,
  scrutinee: Expr,
  arms: MatchArm[],
  base: Option<string>,
): string =>
  (([armLines, catchAll]: [string[], Option<[Pattern, Expr]>]) => {
    const tail: string = ((_v) =>
      _v._tag === "Some"
        ? (({ value: [p, body] }) =>
            `  .otherwise(${catchAllParam(ctx, p)} => ${genLambdaBody(ctx, body)})`)(
            _v as Extract<Option<[Pattern, Expr]>, { _tag: "Some" }>,
          )
        : _v._tag === "None"
          ? _Option_isSome(ctx.guardBaseType) && hasArrArm(arms)
            ? '  .otherwise(() => { throw new Error("non-exhaustive match"); })'
            : "  .exhaustive()"
          : (() => {
              throw new Error("non-exhaustive match");
            })())(catchAll);
    return _Str_join(
      "\n",
      _Array_concat(_Array_prepend(`match(${genExpr(ctx, scrutinee)})`, armLines), [tail]),
    );
  })(matchArmsLoop(ctx, arms, 0, base));
const genGuardArm = (
  ctx: GCtx,
  p: Pattern,
  body: Expr,
  guardOpt: Option<Expr>,
  base: Option<string>,
): string => {
  const root: string = _Option_isSome(base) ? "_g" : "_v";
  const conds0: string[] = patConds(ctx.keys, p, root);
  const slot: string = ((_v) =>
    _v._tag === "PAs" ? (({ pat }) => patSlot(ctx.keys, pat))(_v) : patSlot(ctx.keys, p))(p);
  const conds: string[] = _Option_match(
    guardOpt,
    () => conds0,
    (g) => {
      const $match = p;
      switch ($match._tag) {
        case "PAs": {
          const { name } = $match;
          return _Array_append(
            slot === ""
              ? `((${name}) => ${genExpr(ctx, g)})(${root})`
              : `((${name}) => ((${slot}) => ${genExpr(ctx, g)})(${name}))(${root})`,
            conds0,
          );
        }
        default: {
          return _Array_append(
            slot === "" ? `(${genExpr(ctx, g)})` : `((${slot}) => ${genExpr(ctx, g)})(${root})`,
            conds0,
          );
        }
      }
    },
  );
  const test: string = length(conds) === 0 ? "true" : _Str_join(" && ", conds);
  const handler: string = ((_v) =>
    _v._tag === "PAs"
      ? (({ name }) =>
          `(${name}) => ${slot === "" ? genLambdaBody(ctx, body) : `((${slot}) => ${genLambdaBody(ctx, body)})(${name})`}`)(
          _v,
        )
      : `${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)}`)(p);
  return _Option_match(
    base,
    () => `.with((_v) => ${test}, ${handler})`,
    (b) => {
      const target: string = patTarget(ctx.keys, p, b);
      return target === b
        ? `.with((_v) => { const _g: any = _v; return ${test}; }, ${handler})`
        : `.with((_v): _v is ${target} => { const _g: any = _v; return ${test}; }, ${handler})`;
    },
  );
};
const isFlatSub: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return false;
    }
    case "PBind": {
      return true;
    }
    case "PWild": {
      return true;
    }
    case "PLit": {
      return true;
    }
    case "PBool": {
      return true;
    }
    case "PStr": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const recordLits: <A>(fields: ({ pat: Pattern; label: string } & A)[], i: number) => string[] =
  _curry(2, <A>(fields: ({ pat: Pattern; label: string } & A)[], i: number) =>
    _Option_match(
      _Array_get(i, fields),
      () => [] as string[],
      (f) => {
        const rest: string[] = recordLits(fields, i + 1);
        const $match = f.pat;
        switch ($match._tag) {
          case "PLit": {
            return _Array_prepend(`${f.label}: ${litValue(f.pat)}`, rest);
          }
          case "PBool": {
            return _Array_prepend(`${f.label}: ${litValue(f.pat)}`, rest);
          }
          case "PStr": {
            return _Array_prepend(`${f.label}: ${litValue(f.pat)}`, rest);
          }
          default: {
            return rest;
          }
        }
      },
    ),
  );
const ctorArgParts = (ctx: GCtx, ctor: string, args: Pattern[], i: number): [string[], string[]] =>
  _Option_match(
    _Array_get(i, args),
    () => _tuple([] as string[], [] as string[]),
    (a) =>
      (([restBinds, restLits]: [string[], string[]]) => {
        const key: string = keyAt(ctx, ctor, i);
        const $match = a;
        switch ($match._tag) {
          case "PBind": {
            const { name } = $match;
            return _tuple(
              _Array_prepend(key === name ? key : `${key}: ${name}`, restBinds),
              restLits,
            );
          }
          case "PLit": {
            return _tuple(restBinds, _Array_prepend(`${key}: ${litValue(a)}`, restLits));
          }
          case "PBool": {
            return _tuple(restBinds, _Array_prepend(`${key}: ${litValue(a)}`, restLits));
          }
          case "PStr": {
            return _tuple(restBinds, _Array_prepend(`${key}: ${litValue(a)}`, restLits));
          }
          default: {
            return _tuple(restBinds, restLits);
          }
        }
      })(ctorArgParts(ctx, ctor, args, i + 1)),
  );
const genWithArm = (ctx: GCtx, p: Pattern, body: Expr, base: Option<string>): string => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "PArr": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "PTuple": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "POr": {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "PLit": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PBool": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PStr": {
      return `.with(${litValue(p)}, () => ${genLambdaBody(ctx, body)})`;
    }
    case "PRecord": {
      const { fields } = $match;
      return allOf((f: PatField) => isFlatSub(f.pat), fields)
        ? ((lits: string[]) =>
            ((slot: string) =>
              `.with({ ${_Str_join(", ", lits)} }, ${slot === "" ? "()" : `(${slot})`} => ${genLambdaBody(ctx, body)})`)(
              patSlot(ctx.keys, p),
            ))(recordLits(fields, 0))
        : genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    case "PCtor": {
      const { ctor: ctor0, args, ns } = $match;
      return allOf(isFlatSub, args)
        ? ((ctor: string) =>
            (([binds, litFields]: [string[], string[]]) =>
              (([key, lit]: [string, string]) => {
                const patObj: string = _Str_join(
                  ", ",
                  _Array_prepend(`${key}: ${jsStringLit(lit)}`, litFields),
                );
                const param: string =
                  length(binds) === 0 ? "()" : `({ ${_Str_join(", ", binds)} })`;
                return `.with({ ${patObj} }, ${param} => ${genLambdaBody(ctx, body)})`;
              })(tagOf(ctx.keys, ctor)))(ctorArgParts(ctx, ctor, args, 0)))(ctorKeyOf(ctor0, ns))
        : genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
    default: {
      return genGuardArm(ctx, p, body, None as Option<Expr>, base);
    }
  }
};
/**
 * `k0: T0, k1: T1` — a typed factory's parameter list.
 */
const typedCtorParams = (keys: string[], paramTypes: string[], i: number): string[] =>
  _Option_match(
    _Array_get(i, keys),
    () => [] as string[],
    (k) =>
      _Array_prepend(
        `${k}: ${_Option_unwrapOr("unknown", _Array_get(i, paramTypes))}`,
        typedCtorParams(keys, paramTypes, i + 1),
      ),
  );
const genCtor: <A, B, C>(
  c: { tagLit: string; fields: ({ name: Option<string> } & A)[]; name: string; tagKey: string } & B,
  ts: Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & C>,
) => string = _curry(
  2,
  <A, B, C>(
    c: {
      tagLit: string;
      fields: ({ name: Option<string> } & A)[];
      name: string;
      tagKey: string;
    } & B,
    ts: Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & C>,
  ) => {
    const tag: string = jsStringLit(c.tagLit);
    return length(c.fields) === 0
      ? _Option_match(
          ts,
          () => `const ${c.name} = { ${c.tagKey}: ${tag} };`,
          (t) => `const ${c.name}: ${t.retMono} = { ${c.tagKey}: ${tag} };`,
        )
      : ((keys: string[]) =>
          ((params: string) =>
            ((impl: string) =>
              length(c.fields) >= 2
                ? ((curried: string) =>
                    _Option_match(
                      ts,
                      () => `const ${c.name} = ${curried};`,
                      (t) =>
                        `const ${c.name} = ${curried} as ${t.generics}(${_Str_join(", ", typedCtorParams(keys, t.paramTypes, 0))}) => ${t.ret};`,
                    ))(`_curry(${show(length(c.fields))}, ${impl})`)
                : _Option_match(
                    ts,
                    () => `const ${c.name} = ${impl};`,
                    (t) =>
                      `const ${c.name} = ${t.generics}(${_Str_join(", ", typedCtorParams(keys, t.paramTypes, 0))}): ${t.ret} => ({ ${c.tagKey}: ${tag}, ${params} });`,
                  ))(`(${params}) => ({ ${c.tagKey}: ${tag}, ${params} })`))(
            _Str_join(", ", keys),
          ))(keysOf(c.fields));
  },
);
const genCtorsFrom: <A, B, C, D>(
  s: A,
  ctors: ({
    name: string;
    tagLit: string;
    fields: ({ name: Option<string> } & B)[];
    tagKey: string;
  } & C)[],
  h: Option<
    (
      a: A,
      b: {
        name: string;
        tagLit: string;
        fields: ({ name: Option<string> } & B)[];
        tagKey: string;
      } & C,
    ) => Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & D>
  >,
  refs: Set<string>,
  exported: boolean,
  i: number,
) => string[] = _curry(
  6,
  <A, B, C, D>(
    s: A,
    ctors: ({
      name: string;
      tagLit: string;
      fields: ({ name: Option<string> } & B)[];
      tagKey: string;
    } & C)[],
    h: Option<
      (
        a: A,
        b: {
          name: string;
          tagLit: string;
          fields: ({ name: Option<string> } & B)[];
          tagKey: string;
        } & C,
      ) => Option<{ retMono: string; generics: string; paramTypes: string[]; ret: string } & D>
    >,
    refs: Set<string>,
    exported: boolean,
    i: number,
  ) =>
    _Option_match(
      _Array_get(i, ctors),
      () => [] as string[],
      (c) => {
        const rest: string[] = genCtorsFrom(s, ctors, h, refs, exported, i + 1);
        return exported || _Set_has(c.name, refs)
          ? _Array_prepend(genCtor(c, hook2(h, s, c)), rest)
          : rest;
      },
    ),
);
const genType = (ctx: GCtx, s: Stmt): string => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { ctors, exported } = $match;
      return _Str_join("\n", genCtorsFrom(s, ctors, ctx.annotateCtor, ctx.valueRefs, exported, 0));
    }
    default: {
      return "";
    }
  }
};
/**
 * Top-level arrow spine length (`a -> b -> c` → 2).
 */
const typeExprArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + typeExprArity(to);
    }
    default: {
      return 0;
    }
  }
};
/**
 * `$a0, $a1, …` — must stay byte-for-byte aligned with TS codegen.
 */
const externArgs: (n: number) => string = (n: number) => {
  let i: number = 0;
  let acc: string = "";
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      const $recur0: number = i + 1;
      const $recur1: string = acc === "" ? `$a${show(i)}` : `${acc}, $a${show(i)}`;
      i = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
/**
 * `($a0)($a1)…` — one argument per call, for a `curried` host (ADR 0064).
 */
const externApplied: (n: number) => string = (n: number) => {
  let i: number = 0;
  let acc: string = "";
  while (true) {
    if (i >= n) {
      return acc;
    } else {
      const $recur0: number = i + 1;
      const $recur1: string = `${acc}($a${show(i)})`;
      i = $recur0;
      acc = $recur1;
      continue;
    }
  }
};
/**
 * extern → ESM import. Arity ≥ 2 wraps the host in `_curry` (ADR 0005 / #24).
 * `imported == "default"` emits a default import (ADR 0009 / styled-cva).
 */
const genExtern: (s: Stmt) => string = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, typeExpr, module: modName, imported, curried } = $match;
      return _Str_startsWith("mochi:global:", modName)
        ? ((target: string) =>
            ((base: string) =>
              `const ${name} = ${imported === "" ? base : `${base}[${jsStringLit(imported)}]`};`)(
              `globalThis[${jsStringLit(target)}]`,
            ))(_Str_slice(13, _Str_length(modName), modName))
        : _Str_startsWith("mochi:get:", modName)
          ? ((target: string) =>
              `const ${name} = ($receiver) => $receiver[${jsStringLit(target)}];`)(
              _Str_slice(10, _Str_length(modName), modName),
            )
          : _Str_startsWith("mochi:set:", modName)
            ? ((target: string) =>
                `const ${name} = _curry(2, ($receiver, $value) => ($receiver[${jsStringLit(target)}] = $value));`)(
                _Str_slice(10, _Str_length(modName), modName),
              )
            : _Str_startsWith("mochi:new:", modName)
              ? ((target: string) =>
                  ((arity: number) =>
                    ((args: string) =>
                      imported !== ""
                        ? ((raw: string) =>
                            ((importLine: string) =>
                              ((ctor: string) =>
                                arity === 0
                                  ? `${importLine}
const ${name} = () => ${ctor};`
                                  : `${importLine}
const ${name} = _curry(${show(arity)}, (${args}) => ${ctor});`)(`new ${raw}(${args})`))(
                              `import { ${imported} as ${raw} } from ${jsStringLit(target)};`,
                            ))(_Str_concat("$", name))
                        : arity === 0
                          ? `const ${name} = () => new globalThis[${jsStringLit(target)}]();`
                          : `const ${name} = _curry(${show(arity)}, (${args}) => new globalThis[${jsStringLit(target)}](${args}));`)(
                      externArgs(arity),
                    ))(typeExprArity(typeExpr)))(_Str_slice(10, _Str_length(modName), modName))
              : _Str_startsWith("mochi:variadic:", modName)
                ? ((target: string) =>
                    ((base: string) =>
                      ((callee: string) => `const ${name} = ($a0) => ${callee}(...$a0);`)(
                        imported === "" ? base : `${base}[${jsStringLit(imported)}]`,
                      ))(`globalThis[${jsStringLit(target)}]`))(
                    _Str_slice(15, _Str_length(modName), modName),
                  )
                : _Str_startsWith("mochi:get_index:", modName)
                  ? `const ${name} = _curry(2, ($receiver, $key) => $receiver[$key]);`
                  : _Str_startsWith("mochi:set_index:", modName)
                    ? `const ${name} = _curry(3, ($receiver, $key, $value) => ($receiver[$key] = $value));`
                    : _Str_startsWith("mochi:send:", modName)
                      ? ((target: string) =>
                          ((arity: number) =>
                            ((args: string) =>
                              ((fn: string) =>
                                arity < 2
                                  ? `const ${name} = ${fn};`
                                  : `const ${name} = _curry(${show(arity)}, ${fn});`)(
                                args === ""
                                  ? `($receiver) => $receiver[${jsStringLit(target)}]()`
                                  : `($receiver, ${args}) => $receiver[${jsStringLit(target)}](${args})`,
                              ))(externArgs(arity - 1)))(typeExprArity(typeExpr)))(
                          _Str_slice(11, _Str_length(modName), modName),
                        )
                      : imported === "default"
                        ? `import ${name} from ${jsStringLit(modName)};`
                        : ((arity: number) =>
                            arity <= 1
                              ? ((spec: string) =>
                                  `import { ${spec} } from ${jsStringLit(modName)};`)(
                                  imported === name ? name : `${imported} as ${name}`,
                                )
                              : ((raw: string) =>
                                  ((
                                    flat: string,
                                  ) => `import { ${imported} as ${raw} } from ${jsStringLit(modName)};
const ${name} = _curry(${show(arity)}, ${flat});`)(
                                    curried
                                      ? `(${externArgs(arity)}) => ${raw}${externApplied(arity)}`
                                      : raw,
                                  ))(_Str_concat("$", name)))(typeExprArity(typeExpr));
    }
    default: {
      return "";
    }
  }
};
const stripAlExt: (s: string) => string = (s: string) =>
  _Str_endsWith(".mochi", s) ? _Str_slice(0, _Str_length(s) - 6, s) : s;
/**
 * Relative `./` / `../` get `ext` (`.js` for the JS backend, `""` for TS —
 * tsc resolves the extensionless sibling); bare package specs keep their
 * name, since a suffix would break package `exports` (ADR 0015).
 */
const rewriteImportPath = (from: string, ext: string): string => {
  const bare: string = stripAlExt(from);
  return _Str_startsWith("./", bare) || _Str_startsWith("../", bare) ? `${bare}${ext}` : bare;
};
const genImport = (s: Stmt, ext: string): string => {
  const $match = s;
  switch ($match._tag) {
    case "SImport": {
      const { names, from } = $match;
      const nameList: string = _Str_join(
        ", ",
        map((n: Name) => n.name, names),
      );
      const path: string = rewriteImportPath(from, ext);
      return `import { ${nameList} } from ${jsStringLit(path)};`;
    }
    case "SImportNs": {
      const { alias, from } = $match;
      const path: string = rewriteImportPath(from, ext);
      return `import * as ${alias.name} from ${jsStringLit(path)};`;
    }
    default: {
      return "";
    }
  }
};
const exportLine: (l: string) => string = (l: string) => `export ${l}`;
const jsDocLine: (l: string) => string = (l: string) =>
  _Str_length(l) > 0 ? ` * ${_Str_replace("*/", "*\\/", l)}` : " *";
export const jsDoc: (docOpt: Option<string>) => string = (docOpt: Option<string>) =>
  _Option_match(
    docOpt,
    () => "",
    (doc) => {
      const lines: string[] = map(jsDocLine, _Str_split("\n", doc));
      return `/**
${_Str_join("\n", lines)}
 */
`;
    },
  );
/**
 * Arity of a top-level `let` that gets a raw twin (ADR 0149): a lambda whose
 * collapsed spine has >= 2 plain params, bound under a name no local binder
 * reuses anywhere in the module (so a call by that name is always this one).
 */
const rawArityOf = (locals: Set<string>, s: Stmt): Option<number> =>
  ((_v) =>
    _v._tag === "SLet" &&
    _v.value._tag === "ELambda" &&
    (({ name, value: { params, body } }) => !_Str_startsWith("$", name) && !_Set_has(name, locals))(
      _v as Extract<Stmt, { _tag: "SLet" }> & {
        value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
      },
    )
      ? (({ name, value: { params, body } }) =>
          (([cparams, , fills]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
            length(cparams) >= 2 && length(fills) === 0
              ? (Some(length(cparams)) as Option<number>)
              : (None as Option<number>))(collapseLambda(params, body)))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
      : (None as Option<number>))(s);
const arityTable = (locals: Set<string>, stmts: Stmt[]): Map<string, number> =>
  reduce(
    _curry(2, (acc: Map<string, number>, s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet" &&
        _v.value._tag === "ELambda" &&
        (({ name, value: { params, body } }) =>
          !_Str_startsWith("$", name) && !_Set_has(name, locals))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
          ? (({ name, value: { params, body } }) =>
              (([cparams, , fills]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
                length(fills) === 0 ? _Map_set(name, length(cparams), acc) : acc)(
                collapseLambda(params, body),
              ))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : _v._tag === "SLet" &&
              _v.value._tag === "ERef" &&
              (({ name, value: { name: target } }) =>
                !_Str_startsWith("$", name) && !_Set_has(name, locals))(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ERef" }>;
                },
              )
            ? (({ name, value: { name: target } }) =>
                _Option_match(
                  _Map_get(target, acc),
                  () => acc,
                  (n) => _Map_set(name, n, acc),
                ))(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ERef" }>;
                },
              )
            : acc)(s),
    ),
    new Map<string, number>(),
    stmts,
  );
/**
 * The backend may decline a twin: the JS backend has no `annotateRaw` hook
 * and takes every eligible function; the TS backend's hook answers `None` for
 * a binding it cannot annotate strict-clean.
 */
const rawTwinAllowed = (ctx: GCtx, name: string, value: Expr): boolean =>
  _Option_match(
    ctx.annotateRaw,
    () => true,
    (h) => _Option_isSome(h(name, value)),
  );
/**
 * Register a raw twin for every eligible top-level function. The raw name
 * goes through `tempName`, so it cannot capture a bound name or value ref.
 */
const withRawTwins = (ctx: GCtx, locals: Set<string>, stmts: Stmt[], i: number): GCtx =>
  _Option_match(
    _Array_get(i, stmts),
    () => ctx,
    (s) =>
      ((_v) =>
        _v[0]._tag === "SLet" &&
        _v[1]._tag === "Some" &&
        (([{ name, value }, { value: n }]) => rawTwinAllowed(ctx, name, value))(
          _v as [
            Extract<[Stmt, Option<number>][0], { _tag: "SLet" }>,
            Extract<[Stmt, Option<number>][1], { _tag: "Some" }>,
          ],
        )
          ? (([{ name, value }, { value: n }]) =>
              ((next: GCtx) => withRawTwins(next, locals, stmts, i + 1))({
                ...ctx,
                rawNames: _Map_set(name, tempName(ctx, `${name}$`), ctx.rawNames),
                rawArity: _Map_set(name, n, ctx.rawArity),
              }))(
              _v as [
                Extract<[Stmt, Option<number>][0], { _tag: "SLet" }>,
                Extract<[Stmt, Option<number>][1], { _tag: "Some" }>,
              ],
            )
          : withRawTwins(ctx, locals, stmts, i + 1))(_tuple(s, rawArityOf(locals, s))),
  );
const genStmt = (ctx: GCtx, s: Stmt): string => {
  const $match = s;
  switch ($match._tag) {
    case "SError": {
      const { span: sp } = $match;
      return `throw new Error("codegen invariant: error node reached codegen at ${show(sp.start)}");`;
    }
    case "SImport": {
      return genImport(s, ctx.moduleExt);
    }
    case "SImportNs": {
      return genImport(s, ctx.moduleExt);
    }
    case "SType": {
      const { exported } = $match;
      const decls: string = genType(ctx, s);
      return decls === ""
        ? ""
        : exported
          ? _Str_join("\n", map(exportLine, _Str_split("\n", decls)))
          : decls;
    }
    case "SExtern": {
      const { name, exported, doc } = $match;
      const docComment: string = ctx.docs ? jsDoc(doc) : "";
      return exported
        ? `${docComment}${genExtern(s)}
export { ${name} };`
        : `${docComment}${genExtern(s)}`;
    }
    case "SLet": {
      const { name, value, exported, doc } = $match;
      const doExport: boolean = exported && !_Str_startsWith("$", name);
      const docComment: string = ctx.docs && !_Str_startsWith("$", name) ? jsDoc(doc) : "";
      const annot: string = _Option_unwrapOr("", hook2(ctx.annotateLet, name, value));
      const head: string = `${docComment}${doExport ? "export " : ""}const ${name}${annot} = `;
      return ((_v) =>
        _v[0]._tag === "Some" && _v[1]._tag === "ELambda"
          ? (([{ value: raw }, { params, body, span: sp }]) =>
              (([arrow, arity]: [string, number]) =>
                !exported && !_Set_has(name, ctx.publicRefs)
                  ? `${docComment}const ${raw} = ${arrow};`
                  : `const ${raw} = ${arrow};
${head}_curry(${show(arity)}, ${raw});`)(
                genArrow(
                  ctx,
                  params,
                  body,
                  sp,
                  _Option_unwrapOr("", hook2(ctx.annotateRaw, name, value)),
                ),
              ))(
              _v as [
                Extract<[Option<string>, Expr][0], { _tag: "Some" }>,
                Extract<[Option<string>, Expr][1], { _tag: "ELambda" }>,
              ],
            )
          : `${head}${genExpr(ctx, value)};`)(_tuple(_Map_get(name, ctx.rawNames), value));
    }
    case "SExpr": {
      const { value } = $match;
      return `${genExpr(ctx, value)};`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const usesMatchLibArm = (ctx: GCtx, a: MatchArm): boolean =>
  _Option_match(
    a.guard,
    () => false,
    (g) => usesMatchLib(ctx, g),
  ) || usesMatchLib(ctx, a.body);
const usesMatchLib = (ctx: GCtx, e: Expr): boolean => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      return false;
    }
    case "EUnit": {
      return false;
    }
    case "EBool": {
      return false;
    }
    case "EStr": {
      return false;
    }
    case "ERef": {
      return false;
    }
    case "ECall": {
      const { fn, args } = $match;
      return usesMatchLib(ctx, fn) || someOf((x: Expr) => usesMatchLib(ctx, x), args);
    }
    case "ELambda": {
      const { body } = $match;
      return usesMatchLib(ctx, body);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return usesMatchLib(ctx, value) || usesMatchLib(ctx, body);
    }
    case "ELetBind": {
      const { value, body } = $match;
      return usesMatchLib(ctx, value) || usesMatchLib(ctx, body);
    }
    case "EPipe": {
      const { left, right } = $match;
      return usesMatchLib(ctx, left) || usesMatchLib(ctx, right);
    }
    case "EDo": {
      const { exprs } = $match;
      return someOf((x: Expr) => usesMatchLib(ctx, x), exprs);
    }
    case "ETernary": {
      const { cond, thenE, elseE } = $match;
      return usesMatchLib(ctx, cond) || usesMatchLib(ctx, thenE) || usesMatchLib(ctx, elseE);
    }
    case "EMatch": {
      const { scrutinee, arms: arms0 } = $match;
      const arms: MatchArm[] = splitOrArms(ctx.keys, arms0);
      return (
        (!isListMatch(arms) && !ternaryTypes(ctx, arms, hook1(ctx.guardBaseType, scrutinee))) ||
        usesMatchLib(ctx, scrutinee) ||
        someOf((a: MatchArm) => usesMatchLibArm(ctx, a), arms)
      );
    }
    case "ELoop": {
      const { params, body } = $match;
      return someOf((p: LoopParam) => usesMatchLib(ctx, p.init), params) || usesMatchLib(ctx, body);
    }
    case "ERecur": {
      const { args } = $match;
      return someOf((x: Expr) => usesMatchLib(ctx, x), args);
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return (
        _Option_match(
          spread,
          () => false,
          (s) => usesMatchLib(ctx, s),
        ) || someOf((f: Field) => usesMatchLib(ctx, f.value), fields)
      );
    }
    case "EField": {
      const { target } = $match;
      return usesMatchLib(ctx, target);
    }
    case "ETuple": {
      const { elements } = $match;
      return someOf((x: Expr) => usesMatchLib(ctx, x), elements);
    }
    case "EArr": {
      const { elements } = $match;
      return someOf(
        (el: SeqElem) =>
          usesMatchLib(
            ctx,
            ((_v) =>
              _v._tag === "SEExpr"
                ? (({ expr: e }) => e)(_v)
                : _v._tag === "SESpread"
                  ? (({ expr: e }) => e)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(el),
          ),
        elements,
      );
    }
    case "EList": {
      const { elements } = $match;
      return someOf(
        (el: SeqElem) =>
          usesMatchLib(
            ctx,
            ((_v) =>
              _v._tag === "SEExpr"
                ? (({ expr: e }) => e)(_v)
                : _v._tag === "SESpread"
                  ? (({ expr: e }) => e)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(el),
          ),
        elements,
      );
    }
    case "ESet": {
      const { elements } = $match;
      return someOf(
        (el: SeqElem) =>
          usesMatchLib(
            ctx,
            ((_v) =>
              _v._tag === "SEExpr"
                ? (({ expr: e }) => e)(_v)
                : _v._tag === "SESpread"
                  ? (({ expr: e }) => e)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(el),
          ),
        elements,
      );
    }
    case "EMap": {
      const { entries } = $match;
      return someOf(
        (en: MapEntry) => usesMatchLib(ctx, en.key) || usesMatchLib(ctx, en.value),
        entries,
      );
    }
    case "EInterp": {
      const { parts } = $match;
      return someOf((p: InterpPart) => {
        const $match$ = p;
        switch ($match$._tag) {
          case "IPLit": {
            return false;
          }
          case "IPExpr": {
            const { expr: ex } = $match$;
            return usesMatchLib(ctx, ex);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const loopInitRefsFrom = (
  ctx: GCtx,
  params: LoopParam[],
  i: number,
  acc: Set<string>,
): Set<string> =>
  _Option_match(
    _Array_get(i, params),
    () => acc,
    (p) => loopInitRefsFrom(ctx, params, i + 1, exprRefs(ctx, p.init, acc)),
  );
const exprRefsListFrom = (ctx: GCtx, xs: Expr[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, xs),
    () => acc,
    (x) => exprRefsListFrom(ctx, xs, i + 1, exprRefs(ctx, x, acc)),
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
              ? (({ expr: ex }) => exprRefs(ctx, ex, acc))(_v)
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
        (g) => exprRefs(ctx, g, acc),
      );
      return exprRefsArmsFrom(ctx, arms, i + 1, exprRefs(ctx, a.body, acc1));
    },
  );
const exprRefsFieldsFrom = (ctx: GCtx, fields: Field[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, fields),
    () => acc,
    (f) => exprRefsFieldsFrom(ctx, fields, i + 1, exprRefs(ctx, f.value, acc)),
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
      exprRefsEntriesFrom(ctx, entries, i + 1, exprRefs(ctx, en.value, exprRefs(ctx, en.key, acc))),
  );
/**
 * A call that lowers to the raw twin (`genCalleeFor`, ADR 0149) and so never
 * names the public binding. JSX calls (`origin`) go through `tsxCall` and do.
 */
const isTwinCall: <A>(ctx: GCtx, fn: Expr, argc: number, origin: Option<A>) => boolean = _curry(
  4,
  <A>(ctx: GCtx, fn: Expr, argc: number, origin: Option<A>) => {
    const $match = fn;
    switch ($match._tag) {
      case "ERef": {
        const { name } = $match;
        return _Option_match(
          origin,
          () =>
            _Option_match(
              _Map_get(name, ctx.rawArity),
              () => false,
              (n) => n === argc,
            ),
          () => false,
        );
      }
      default: {
        return false;
      }
    }
  },
);
const exprRefs = (ctx: GCtx, e: Expr, acc: Set<string>): Set<string> =>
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
                            : exprRefsListFrom(ctx, args, 0, exprRefs(ctx, fn, acc)))(_v)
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
                                              }) => exprRefs(ctx, d, b))(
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
                                                  exprRefs(ctx, d, b))(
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
                              return exprRefs(ctx, cbody, acc3);
                            })(collapseLambda(params, body)))(_v)
                        : _v._tag === "ELetIn"
                          ? (({ value, body }) => exprRefs(ctx, body, exprRefs(ctx, value, acc)))(
                              _v,
                            )
                          : _v._tag === "ELetBind"
                            ? (({ monad, value, body }) =>
                                exprRefs(
                                  ctx,
                                  body,
                                  exprRefs(ctx, value, _Set_add(bindRuntime(monad), acc)),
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
                                        : exprRefs(ctx, right, acc1))(right))(
                                    exprRefs(ctx, left, acc),
                                  ))(_v)
                              : _v._tag === "EDo"
                                ? (({ exprs }) => exprRefsListFrom(ctx, exprs, 0, acc))(_v)
                                : _v._tag === "ETernary"
                                  ? (({ cond, thenE, elseE }) =>
                                      exprRefs(
                                        ctx,
                                        elseE,
                                        exprRefs(ctx, thenE, exprRefs(ctx, cond, acc)),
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
                                              ? (({ target }) => exprRefs(ctx, target, acc))(_v)
                                              : exprRefs(ctx, scrutinee, acc))(scrutinee),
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
                                              (s) => exprRefs(ctx, s, acc),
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
                                                    exprRefs(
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
                                                ((acc2: Set<string>) => exprRefs(ctx, body, acc2))(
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
const boundNames = (valueRefs: Set<string>, stmts: Stmt[]): Set<string> =>
  boundNamesFrom(valueRefs, stmts, 0, _Set_fromArray([] as string[]));
/**
 * Names referenced in let/expr values — not patterns. `| TLet =>` does not
 * count, so a local unused ctor factory can be dropped.
 */
const collectValueRefs = (ctx: GCtx, stmts: Stmt[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, stmts),
    () => acc,
    (s) =>
      collectValueRefs(
        ctx,
        stmts,
        i + 1,
        ((_v) =>
          _v._tag === "SLet"
            ? (({ value }) => exprRefs(ctx, value, acc))(_v)
            : _v._tag === "SExpr"
              ? (({ value }) => exprRefs(ctx, value, acc))(_v)
              : acc)(s),
      ),
  );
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
            exprRefs(ctx, cbody, _Set_fromArray([] as string[])))(collapseLambda(params, body)))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
      : _v._tag === "SLet"
        ? (({ value }) => exprRefs(ctx, value, _Set_fromArray([] as string[])))(_v)
        : _v._tag === "SExpr"
          ? (({ value }) => exprRefs(ctx, value, _Set_fromArray([] as string[])))(_v)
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
const collectRefsFrom = (ctx: GCtx, stmts: Stmt[], i: number, acc: Set<string>): Set<string> =>
  _Option_match(
    _Array_get(i, stmts),
    () => acc,
    (s) => collectRefsFrom(ctx, stmts, i + 1, _Set_union(acc, refsForStmt(ctx, s))),
  );
const addDepsFrom: <A>(deps: A[], j: number, refs: Set<A>, queue: A[]) => [Set<A>, A[]] = _curry(
  4,
  <A>(deps: A[], j: number, refs: Set<A>, queue: A[]) => {
    while (true) {
      {
        const $loopMatch = _Array_get(j, deps);
        if ($loopMatch._tag === "None") {
          return _tuple(refs, queue);
        }
        if ($loopMatch._tag === "Some") {
          const { value: d } = $loopMatch;
          if (_Set_has(d, refs)) {
            const $recur0 = deps;
            const $recur1 = j + 1;
            const $recur2 = refs;
            const $recur3 = queue;
            deps = $recur0;
            j = $recur1;
            refs = $recur2;
            queue = $recur3;
            continue;
          } else {
            const $recur0 = deps;
            const $recur1 = j + 1;
            const $recur2 = _Set_add(d, refs);
            const $recur3 = _Array_append(d, queue);
            deps = $recur0;
            j = $recur1;
            refs = $recur2;
            queue = $recur3;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const closeRefsFrom: <A>(queue: A[], i: number, refs: Set<A>, runtimeDeps: Map<A, A[]>) => Set<A> =
  _curry(4, <A>(queue: A[], i: number, refs: Set<A>, runtimeDeps: Map<A, A[]>) =>
    _Option_match(
      _Array_get(i, queue),
      () => refs,
      (r) => {
        const deps = _Option_unwrapOr([] as A[], _Map_get(r, runtimeDeps));
        return (([refs2, queue2]: [Set<A>, A[]]) =>
          closeRefsFrom(queue2, i + 1, refs2, runtimeDeps))(addDepsFrom(deps, 0, refs, queue));
      },
    ),
  );
/**
 * The runtime helper names a program actually references, transitively closed
 * over `runtimeDeps` and minus anything the program binds itself. The JS
 * backend inlines their defs (`preludePreamble`); the TS backend imports them
 * from the typed runtime instead (ADR 0026 / 0075), so both start here.
 */
const runtimeRefNames: <A>(
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => string[] = _curry(
  4,
  <A>(ctx: GCtx, stmts: Stmt[], jsDefs: Map<string, A>, runtimeDeps: Map<string, string[]>) => {
    const refs0: Set<string> = collectRefsFrom(ctx, stmts, 0, _Set_fromArray([] as string[]));
    const refs: Set<string> = closeRefsFrom(_Set_toArray(refs0), 0, refs0, runtimeDeps);
    const bound: Set<string> = boundNames(ctx.valueRefs, stmts);
    return filter((n: string) => _Set_has(n, refs) && !_Set_has(n, bound), _Map_keys(jsDefs));
  },
);
const preludePreamble = (
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string => {
  const names: string[] = runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps);
  const defs: string[] = map((n: string) => _Map_getOr("", n, jsDefs), names);
  return length(defs) === 0
    ? ""
    : `${_Str_join("\n", defs)}

`;
};
/**
 * The helpers an aliased operator call names, by their prelude name.
 */
const opUses = (ctx: GCtx, stmts: Stmt[]): string[] =>
  _Array_sort(
    map(
      (n: string) => _Str_slice(_Str_length(opMarker), _Str_length(n), n),
      filter(
        _Str_startsWith(opMarker),
        _Set_toArray(collectRefsFrom(ctx, stmts, 0, _Set_fromArray([] as string[]))),
      ),
    ),
  );
/**
 * An alias's definition for the JS backend. Self-contained: the helper and
 * everything it reaches are defined inside the closure, so neither a user
 * binding nor a name the preamble leaves out (a user `_curry`, `eq`) can
 * change what the alias does (ADR 0161). With `runtime: false` the helper is
 * the caller's, read once from the enclosing scope.
 */
const opAliasDef = (
  ctx: GCtx,
  useRuntime: boolean,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  base: string,
): string => {
  const alias: string = _Map_getOr(base, base, ctx.opAliases);
  return useRuntime
    ? ((refs: Set<string>) =>
        ((defs: string[]) => `const ${alias} = (() => {
${_Str_join("\n", defs)}
return ${base};
})();`)(
          map(
            (n: string) => _Map_getOr("", n, jsDefs),
            filter((n: string) => _Set_has(n, refs), _Map_keys(jsDefs)),
          ),
        ))(closeRefsFrom([base], 0, _Set_fromArray([base]), runtimeDeps))
    : `const ${alias} = ${base};`;
};
/**
 * `ctx` with its operator aliases. The alias names avoid every source binder
 * and every source reference, so a free host global keeps its meaning.
 */
const withOpAliases: <A>(
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
  caller: boolean,
) => GCtx = _curry(
  5,
  <A>(
    ctx: GCtx,
    stmts: Stmt[],
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
    caller: boolean,
  ) => {
    const refs: Set<string> = collectValueRefs(
      { ...ctx, opAliases: noOpAliases },
      stmts,
      0,
      _Set_fromArray([] as string[]),
    );
    return {
      ...ctx,
      opAliases: opAliasMap(
        ctx.userNames,
        _Set_union(ctx.userNames, refs),
        boundNames(_Set_fromArray([] as string[]), stmts),
        jsDefs,
        runtimeDeps,
        caller,
      ),
    };
  },
);
const opAliasPreamble = (
  ctx: GCtx,
  stmts: Stmt[],
  useRuntime: boolean,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string => {
  const defs: string[] = ctx.preserveInfix
    ? ([] as string[])
    : map((b: string) => opAliasDef(ctx, useRuntime, jsDefs, runtimeDeps, b), opUses(ctx, stmts));
  return length(defs) === 0
    ? ""
    : `${_Str_join("\n", defs)}

`;
};
const genStmtAllFrom = (ctx: GCtx, stmts: Stmt[], i: number): string[] =>
  _Option_match(
    _Array_get(i, stmts),
    () => [] as string[],
    (s) => _Array_prepend(genStmt(ctx, s), genStmtAllFrom(ctx, stmts, i + 1)),
  );
/**
 * `useRuntime`: inline the prelude builtins the program uses, so the emitted
 * module runs standalone. `ns`/`jsDefs`/`runtimeDeps` are the TS prelude's
 * `namespaceRuntime`/`preludeJsDefs`/`runtimeDeps` tables, converted to
 * mochi Maps — the same tables the TS codegen consults, not a fork of them.
 * Emit one program under explicit backend options. The JS backend calls
 * `codegen` (all hooks `None`); the TS backend supplies annotation hooks and
 * the `flattenPipe` / `tupleHelper` / `moduleExt` switches (ADR 0026 / 0090).
 */
export const codegenWith: <A>(
  stmts0: Stmt[],
  imported: Map<string, string[]>,
  useRuntime: boolean,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  opts: {
    docs: boolean;
    moduleExt: string;
    fnResult: Option<(a: SpanAt) => boolean>;
    primOperand: Option<(a: Expr) => boolean>;
    preserveJsx: boolean;
    preserveInfix: boolean;
    tupleHelper: boolean;
    flattenPipe: boolean;
    guardBaseType: Option<(a: Expr) => Option<string>>;
    annotateCall: Option<(a: Expr) => Option<string>>;
    annotateLetin: Option<(a: Expr) => Option<string>>;
    annotateEmpty: Option<(a: Expr) => Option<string>>;
    annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
    annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
    annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
    annotateLet: Option<(a: string, b: Expr) => Option<string>>;
  } & A,
) => string = _curry(
  7,
  <A>(
    stmts0: Stmt[],
    imported: Map<string, string[]>,
    useRuntime: boolean,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
    opts: {
      docs: boolean;
      moduleExt: string;
      fnResult: Option<(a: SpanAt) => boolean>;
      primOperand: Option<(a: Expr) => boolean>;
      preserveJsx: boolean;
      preserveInfix: boolean;
      tupleHelper: boolean;
      flattenPipe: boolean;
      guardBaseType: Option<(a: Expr) => Option<string>>;
      annotateCall: Option<(a: Expr) => Option<string>>;
      annotateLetin: Option<(a: Expr) => Option<string>>;
      annotateEmpty: Option<(a: Expr) => Option<string>>;
      annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
      annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
      annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
      annotateLet: Option<(a: string, b: Expr) => Option<string>>;
    } & A,
  ) => {
    const stmts: Stmt[] = tailLoops(stmts0);
    const keys0: Map<string, string[]> = ctorKeysFromStmts(stmts, imported);
    const keys: Map<string, string[]> = seedBuiltinCtorKeys(stmts, keys0);
    const userNames0: Set<string> = _Set_union(
      boundNames(_Set_fromArray([] as string[]), stmts),
      localBinderNames(stmts),
    );
    const ctx0: GCtx = withOpAliases(
      {
        keys: keys,
        customCtorKeys: keys0,
        ns: ns,
        annotateLet: opts.annotateLet,
        annotateRaw: opts.annotateRaw,
        annotateCtor: opts.annotateCtor,
        annotateParams: opts.annotateParams,
        annotateEmpty: opts.annotateEmpty,
        annotateLetin: opts.annotateLetin,
        annotateCall: opts.annotateCall,
        guardBaseType: opts.guardBaseType,
        flattenPipe: opts.flattenPipe,
        tupleHelper: opts.tupleHelper,
        preserveInfix: opts.preserveInfix,
        preserveJsx: opts.preserveJsx,
        primOperand: opts.primOperand,
        fnResult: opts.fnResult,
        moduleExt: opts.moduleExt,
        rawNames: new Map<string, string>(),
        rawArity: new Map<string, number>(),
        arity: arityTable(localBinderNames(stmts), stmts),
        valueRefs: _Set_fromArray([] as string[]),
        publicRefs: _Set_fromArray([] as string[]),
        userNames: userNames0,
        localBinders: localBinderNames(stmts),
        opAliases: noOpAliases,
        docs: opts.docs,
      },
      stmts,
      jsDefs,
      runtimeDeps,
      !useRuntime && !opts.preserveInfix,
    );
    const valueRefs: Set<string> = collectValueRefs(ctx0, stmts, 0, _Set_fromArray([] as string[]));
    const userNames: Set<string> = _Set_union(
      boundNames(valueRefs, stmts),
      localBinderNames(stmts),
    );
    const named: GCtx = { ...ctx0, valueRefs: valueRefs, userNames: userNames };
    const ctx1: GCtx = withRawTwins(
      { ...named, keys: _Map_set(arrTempKey, [tempName(named, "$arr")], keys) },
      localBinderNames(stmts),
      stmts,
      0,
    );
    const publicRefs: Set<string> = collectValueRefs(
      ctx1,
      stmts,
      0,
      _Set_fromArray([] as string[]),
    );
    const exportedNames: Set<string> = reduce(
      _curry(2, (acc: Set<string>, s: Stmt) =>
        ((_v) =>
          _v._tag === "SLet" && _v.exported === true
            ? (({ name }) => _Set_add(name, acc))(_v)
            : acc)(s),
      ),
      _Set_fromArray([] as string[]),
      stmts,
    );
    const ctx: GCtx = {
      ...ctx1,
      publicRefs: publicRefs,
      rawNames: reduce(
        _curry(2, (m: Map<string, string>, n: string) =>
          _Set_has(n, exportedNames) || _Set_has(n, publicRefs) ? m : _Map_set(n, n, m),
        ),
        ctx1.rawNames,
        _Map_keys(ctx1.rawNames),
      ),
    };
    const needsMatch: boolean = someOf((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return usesMatchLib(ctx, value);
        }
        case "SExpr": {
          const { value } = $match;
          return usesMatchLib(ctx, value);
        }
        default: {
          return false;
        }
      }
    }, stmts);
    const header: string = needsMatch ? 'import { match } from "@onrails/pattern";\n\n' : "";
    const preamble: string = concat(
      useRuntime ? preludePreamble(ctx, stmts, jsDefs, runtimeDeps) : "",
      opAliasPreamble(ctx, stmts, useRuntime, jsDefs, runtimeDeps),
    );
    const body: string = _Str_join("\n", genStmtAllFrom(ctx, stmts, 0));
    return `${header}${preamble}${body}
`;
  },
);
/**
 * The ctx `runtimeDepNames` and `callerOpCollisions` read: the one
 * `codegenWith` builds, with every module-bound helper aliased.
 */
const opDepCtx: <A>(
  stmts: Stmt[],
  imported: Map<string, string[]>,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => GCtx = _curry(
  5,
  <A>(
    stmts: Stmt[],
    imported: Map<string, string[]>,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
  ) => {
    const keys0: Map<string, string[]> = ctorKeysFromStmts(stmts, imported);
    const keys: Map<string, string[]> = seedBuiltinCtorKeys(stmts, keys0);
    const userNames0: Set<string> = _Set_union(
      boundNames(_Set_fromArray([] as string[]), stmts),
      localBinderNames(stmts),
    );
    const ctx0: GCtx = withOpAliases(
      {
        keys: keys,
        customCtorKeys: keys0,
        ns: ns,
        annotateLet: None as Option<(a: string, b: Expr) => Option<string>>,
        annotateRaw: None as Option<(a: string, b: Expr) => Option<string>>,
        annotateCtor: None as Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>,
        annotateParams: None as Option<(a: SpanAt, b: number) => ParamAnnots>,
        annotateEmpty: None as Option<(a: Expr) => Option<string>>,
        annotateLetin: None as Option<(a: Expr) => Option<string>>,
        annotateCall: None as Option<(a: Expr) => Option<string>>,
        guardBaseType: None as Option<(a: Expr) => Option<string>>,
        flattenPipe: false,
        tupleHelper: false,
        preserveInfix: false,
        preserveJsx: false,
        primOperand: None as Option<(a: Expr) => boolean>,
        fnResult: None as Option<(a: SpanAt) => boolean>,
        moduleExt: ".js",
        rawNames: new Map<string, string>(),
        rawArity: new Map<string, number>(),
        arity: new Map<string, number>(),
        valueRefs: _Set_fromArray([] as string[]),
        publicRefs: _Set_fromArray([] as string[]),
        userNames: userNames0,
        localBinders: localBinderNames(stmts),
        opAliases: noOpAliases,
        docs: false,
      },
      stmts,
      jsDefs,
      runtimeDeps,
      false,
    );
    const valueRefs: Set<string> = collectValueRefs(ctx0, stmts, 0, _Set_fromArray([] as string[]));
    return { ...ctx0, valueRefs: valueRefs };
  },
);
/**
 * The runtime helpers a program references, for the TS backend's
 * `import { … } from "@mochi/runtime"` line. Builds the same ctx `codegenWith`
 * does, so the two agree on ctor keys and namespace ids.
 */
export const runtimeDepNames: <A>(
  stmts0: Stmt[],
  imported: Map<string, string[]>,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => string[] = _curry(
  5,
  <A>(
    stmts0: Stmt[],
    imported: Map<string, string[]>,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
  ) => {
    const stmts: Stmt[] = tailLoops(stmts0);
    const ctx: GCtx = opDepCtx(stmts, imported, ns, jsDefs, runtimeDeps);
    return _Array_concat(
      runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps),
      map((b: string) => `${b} as ${_Map_getOr(b, b, ctx.opAliases)}`, opUses(ctx, stmts)),
    );
  },
);
/**
 * The JS backend with `runtime: false` reads each prelude helper by name from
 * the caller's scope. A top-level binding of that name hides it, so an
 * operator on that helper could only call the binding (ADR 0161). One error
 * per such binding, at its statement; the compile drivers reject the program.
 * `types` are the inferred types, so an operation that codegen lowers without
 * its helper is no collision (ADR 0171).
 */
export const callerOpCollisions: <A, B, C, D, E>(
  stmts: Stmt[],
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  types: ({ ty: Ty; span: { start: B; end: C } & D } & E)[],
) => PErr[] = _curry(
  4,
  <A, B, C, D, E>(
    stmts: Stmt[],
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    types: ({ ty: Ty; span: { start: B; end: C } & D } & E)[],
  ) => {
    const ctx: GCtx = {
      ...opDepCtx(stmts, new Map<string, string[]>(), ns, jsDefs, new Map<string, string[]>()),
      primOperand: primOperandAt(isPrimTy, types),
    };
    const used: Set<string> = _Set_fromArray(opUses(ctx, stmts));
    return _Array_flatMap(
      (s: Stmt) =>
        map(
          (n: string) => ({
            message: `\`${n}\` hides the prelude helper an operator calls: with \`runtime: false\` the module cannot reach the caller's \`${n}\`. Rename the binding, or compile with the runtime`,
            start: Ast.stmtSpan(s).start,
            end: Ast.stmtSpan(s).end,
          }),
          filter(
            (n: string) => _Set_has(n, used),
            _Set_toArray(boundNames(_Set_fromArray([] as string[]), [s])),
          ),
        ),
      stmts,
    );
  },
);
const codegen$ = (
  stmts: Stmt[],
  imported: Map<string, string[]>,
  useRuntime: boolean,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string => codegenWith(stmts, imported, useRuntime, ns, jsDefs, runtimeDeps, jsGenOpts);
/**
 * The JS backend: no annotations, `.js` siblings — byte-identical to the
 * output before `codegenWith` existed.
 */
export const codegen: _Curry<
  [
    stmts: Stmt[],
    imported: Map<string, string[]>,
    useRuntime: boolean,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
  ],
  string
> = _curry(6, codegen$);
