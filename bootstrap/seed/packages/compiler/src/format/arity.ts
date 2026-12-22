import type {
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
} from "../ast/ast";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "./format-api";

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Map_delete,
  _Map_get,
  _Map_keys,
  _Map_set,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_has,
  _Str_codeAt,
  _Str_fromCode,
  _Str_get,
  _Str_length,
  _Str_slice,
  _Str_toNumber,
  _Str_trim,
  _curry,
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
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { slotExpr } from "../ast/walk";
import { namespaceRuntime, preludeJsDefs } from "../prelude/prelude.gen";
import * as Comments from "./comments";
import { unspan } from "./text";
/**
 * Digits of the leading `_curry(N,` in an emitted definition, or None.
 */
const curryArityFrom = (def: string, i: number, acc: string): string => {
  while (true) {
    {
      const $loopMatch = _Str_codeAt(i, def);
      if ($loopMatch._tag === "None") {
        return acc;
      }
      if ($loopMatch._tag === "Some") {
        const { value: code } = $loopMatch;
        if (code >= 48 && code <= 57) {
          const $recur0 = def;
          const $recur1 = i + 1;
          const $recur2 = `${acc}${_Str_fromCode(code)}`;
          def = $recur0;
          i = $recur1;
          acc = $recur2;
          continue;
        } else {
          return acc;
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Count the parameters of a bare `const name = (a, b) => …` definition.
 */
const commaCountFrom = (s: string, i: number, acc: number): number =>
  ((_v) =>
    _v._tag === "None"
      ? acc
      : _v._tag === "Some" && _v.value === ","
        ? commaCountFrom(s, i + 1, acc + 1)
        : _v._tag === "Some"
          ? commaCountFrom(s, i + 1, acc)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(_Str_get(i, s));
const indexOfFrom = (needle: string, s: string, i: number): number => {
  while (true) {
    if (i + _Str_length(needle) > _Str_length(s)) {
      return -1;
    } else {
      if (_Str_slice(i, i + _Str_length(needle), s) === needle) {
        return i;
      } else {
        const $recur0 = needle;
        const $recur1 = s;
        const $recur2 = i + 1;
        needle = $recur0;
        s = $recur1;
        i = $recur2;
        continue;
      }
    }
  }
};
/**
 * The emitted arity of one runtime definition: `_curry(N, …)` states it, a
 * bare `(a, b) => …` counts its outer params, anything else (a value like
 * `pi`, a nullary ctor) is 0. Mirrors `arityOfDef` in prelude.ts.
 */
const arityOfDef: (def: string) => number = (def: string) => {
  const curried: number = indexOfFrom("_curry(", def, 0);
  return curried >= 0
    ? ((digits: string) =>
        _Str_length(digits) === 0 ? 0 : _Option_unwrapOr(0, _Str_toNumber(digits)))(
        curryArityFrom(def, curried + 7, ""),
      )
    : ((open: number) =>
        open < 0
          ? 0
          : ((close: number) =>
              close < 0
                ? 0
                : ((params: string) =>
                    _Str_length(params) === 0 ? 0 : commaCountFrom(params, 0, 1))(
                    _Str_trim(_Str_slice(open + 3, close, def)),
                  ))(indexOfFrom(") =>", def, open)))(indexOfFrom("= (", def, 0));
};
const runtimeArityOf: (jsId: string) => Option<number> = (jsId: string) =>
  _Option_match(
    _Map_get(jsId, preludeJsDefs),
    () => None as Option<number>,
    (def) => {
      const n: number = arityOfDef(def);
      return n >= 2 ? (Some(n) as Option<number>) : (None as Option<number>);
    },
  );
/**
 * `Array.map` -> its runtime's flat arity, or None when the namespace is
 * shadowed by a local binding or the member is unknown.
 */
const namespaceArity = (shadowed: Set<string>, target: Expr, member: string): Option<number> => {
  const $match = target;
  switch ($match._tag) {
    case "ERef": {
      const { name: nsName } = $match;
      return _Set_has(nsName, shadowed)
        ? (None as Option<number>)
        : _Option_match(
            _Map_get(nsName, namespaceRuntime),
            () => None as Option<number>,
            (members) =>
              _Option_match(
                _Map_get(member, members),
                () => None as Option<number>,
                (jsId) => runtimeArityOf(jsId),
              ),
          );
    }
    default: {
      return None as Option<number>;
    }
  }
};
/**
 * Params codegen collapses into ONE flat JS function — `x => y => e` and
 * `(x, y) => e` alike.
 */
const labeledCount: (params: LamParam[]) => number = (params: LamParam[]) =>
  length(
    filter((p: LamParam) => {
      const $match = unspan(p);
      switch ($match._tag) {
        case "LPLabeled": {
          return true;
        }
        default: {
          return false;
        }
      }
    }, params),
  );
/**
 * A trailing labeled group folds into ONE record parameter (ADR 0098 §2).
 */
const jsArity: (params: LamParam[]) => number = (params: LamParam[]) => {
  const labs: number = labeledCount(params);
  return length(params) - labs + (labs > 0 ? 1 : 0);
};
const collapsedArity: (e: Expr) => number = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return jsArity(params) + collapsedArity(body);
    }
    default: {
      return 0;
    }
  }
};
/**
 * Every name a pattern binds.
 */
const patNames: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return _Array_append(name, patNames(inner));
    }
    case "PTuple": {
      const { elems } = $match;
      return _Array_flatMap(patNames, elems);
    }
    case "PRecord": {
      const { fields } = $match;
      return _Array_flatMap((f: PatField) => patNames(f.pat), fields);
    }
    case "PCtor": {
      const { args } = $match;
      return _Array_flatMap(patNames, args);
    }
    case "PArr": {
      const { elems, rest } = $match;
      return _Array_concat(
        _Array_flatMap(patNames, elems),
        _Option_match(
          rest,
          () => [] as string[],
          (r) => patNames(r),
        ),
      );
    }
    case "PList": {
      const { elems, rest } = $match;
      return _Array_concat(
        _Array_flatMap(patNames, elems),
        _Option_match(
          rest,
          () => [] as string[],
          (r) => patNames(r),
        ),
      );
    }
    case "POr": {
      const { alts } = $match;
      return _Array_flatMap(patNames, alts);
    }
    default: {
      return [] as string[];
    }
  }
};
const paramNames: (p: LamParam) => string[] = (p: LamParam) => {
  const $match = unspan(p);
  switch ($match._tag) {
    case "LPName": {
      const { name } = $match;
      return [name];
    }
    case "LPLabeled": {
      const { name } = $match;
      return [name];
    }
    case "LPTuple": {
      const { names } = $match;
      return names;
    }
    case "LPRecord": {
      const { fields } = $match;
      return fields;
    }
    default: {
      return [] as string[];
    }
  }
};
/**
 * Every name the file binds anywhere OTHER than a top-level `let` — the
 * over-approximation that guards against regrouping a shadowed callable.
 */
const innerNames: (e: Expr) => string[] = (e: Expr) => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ELambda") {
        const { params, body } = $loopMatch;
        return _Array_concat(
          _Array_flatMap(paramNames, params),
          _Array_concat(
            innerNames(body),
            _Array_flatMap(
              (p: LamParam) =>
                ((_v) =>
                  _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
                    ? (({ defaultValue: { value: d } }) => innerNames(d))(
                        _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
                          defaultValue: Extract<
                            Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
                            { _tag: "Some" }
                          >;
                        },
                      )
                    : ([] as string[]))(unspan(p)),
              params,
            ),
          ),
        );
      }
      if ($loopMatch._tag === "ELetIn") {
        const { name, value, body } = $loopMatch;
        return _Array_append(name, _Array_concat(innerNames(value), innerNames(body)));
      }
      if ($loopMatch._tag === "ELetBind") {
        const { param, value, body } = $loopMatch;
        return _Array_concat(paramNames(param), _Array_concat(innerNames(value), innerNames(body)));
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee, arms } = $loopMatch;
        return _Array_concat(
          innerNames(scrutinee),
          _Array_flatMap(
            (a: MatchArm) =>
              _Array_concat(
                patNames(a.pattern),
                _Array_concat(
                  _Option_match(
                    a.guard,
                    () => [] as string[],
                    (g) => innerNames(g),
                  ),
                  innerNames(a.body),
                ),
              ),
            arms,
          ),
        );
      }
      if ($loopMatch._tag === "ELoop") {
        const { params, body } = $loopMatch;
        return _Array_concat(
          map((p: LoopParam) => p.name, params),
          _Array_concat(
            _Array_flatMap((p: LoopParam) => innerNames(p.init), params),
            innerNames(body),
          ),
        );
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return _Array_concat(innerNames(fn), _Array_flatMap(innerNames, args));
      }
      if ($loopMatch._tag === "EPipe") {
        const { left: l, right: r } = $loopMatch;
        return _Array_concat(innerNames(l), innerNames(r));
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return _Array_flatMap(innerNames, exprs);
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond: c, thenE: t, elseE: f } = $loopMatch;
        return _Array_concat(innerNames(c), _Array_concat(innerNames(t), innerNames(f)));
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return _Array_concat(
          _Option_match(
            spread,
            () => [] as string[],
            (s) => innerNames(s),
          ),
          _Array_flatMap((f: Field) => innerNames(f.value), fields),
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        e = target;
        continue;
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements: els } = $loopMatch;
        return _Array_flatMap(innerNames, els);
      }
      if ($loopMatch._tag === "EArr") {
        const { elements: els } = $loopMatch;
        return _Array_flatMap((el: SeqElem) => innerNames(slotExpr(el)), els);
      }
      if ($loopMatch._tag === "EList") {
        const { elements: els } = $loopMatch;
        return _Array_flatMap((el: SeqElem) => innerNames(slotExpr(el)), els);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements: els } = $loopMatch;
        return _Array_flatMap((el: SeqElem) => innerNames(slotExpr(el)), els);
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return _Array_flatMap(
          (en: MapEntry) => _Array_concat(innerNames(en.key), innerNames(en.value)),
          entries,
        );
      }
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return _Array_flatMap(innerNames, args);
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return _Array_flatMap((p: InterpPart) => {
          const $match = p;
          switch ($match._tag) {
            case "IPLit": {
              return [] as string[];
            }
            case "IPExpr": {
              const { expr: ex } = $match;
              return innerNames(ex);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts);
      }
      return [] as string[];
    }
  }
};
export const stmtInnerNames: (s: Stmt) => string[] = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return innerNames(value);
    }
    case "SExpr": {
      const { value } = $match;
      return innerNames(value);
    }
    case "SImport": {
      const { names } = $match;
      return map((n: Name) => n.name, names);
    }
    case "SImportNs": {
      const { alias } = $match;
      return [alias.name];
    }
    default: {
      return [] as string[];
    }
  }
};
export const topLevelNames: (stmts: Stmt[]) => string[] = (stmts: Stmt[]) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name } = $match;
        return [name];
      }
      case "SExtern": {
        const { name } = $match;
        return [name];
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
/**
 * Prelude builtins first — their arity is fixed by the emitted runtime — then
 * top-level lambda bindings, which shadow the prelude entry either way: with
 * their own arity, or with nothing when the binding is a value. An extern's
 * host arity is a seam fact the printer must not guess at.
 */
const preludeArity: (innerBound: Set<string>) => Map<string, number> = (innerBound: Set<string>) =>
  reduce(
    _curry(2, (acc: Map<string, number>, name: string) =>
      _Set_has(name, innerBound)
        ? acc
        : _Option_match(
            runtimeArityOf(name),
            () => acc,
            (n) => _Map_set(name, n, acc),
          ),
    ),
    new Map<string, number>(),
    _Map_keys(preludeJsDefs),
  );
const withLetArities = (
  stmts: Stmt[],
  innerBound: Set<string>,
  base: Map<string, number>,
): Map<string, number> =>
  reduce(
    _curry(2, (acc: Map<string, number>, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name, value } = $match;
          return _Set_has(name, innerBound)
            ? _Map_delete(name, acc)
            : ((n: number) => (n >= 2 ? _Map_set(name, n, acc) : _Map_delete(name, acc)))(
                collapsedArity(value),
              );
        }
        case "SExtern": {
          const { name } = $match;
          return _Map_delete(name, acc);
        }
        default: {
          return acc;
        }
      }
    }),
    base,
    stmts,
  );
const buildFlatArity$ = (stmts: Stmt[], innerBound: Set<string>): Map<string, number> =>
  withLetArities(stmts, innerBound, preludeArity(innerBound));
export const buildFlatArity: _Curry<
  [stmts: Stmt[], innerBound: Set<string>],
  Map<string, number>
> = _curry(2, buildFlatArity$);
const calleeArity$ = (
  ctx: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  fn: Expr,
): Option<number> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Map_get(name, ctx.flatArity);
    }
    case "EField": {
      const { target, name: member } = $match;
      return namespaceArity(ctx.shadowed, target, member);
    }
    default: {
      return None as Option<number>;
    }
  }
};
/**
 * Flat arity of a ref or namespace member, or None when ADR 0065 cannot see it.
 */
export const calleeArity: _Curry<
  [
    ctx: {
      leading: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      trailing: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      flatArity: Map<string, number>;
      shadowed: Set<string>;
      etaSkip: boolean;
      formatHooks: ((a: Expr) => Option<Expr>)[];
      formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
      commentStarts: number[];
      src: string;
    },
    fn: Expr,
  ],
  Option<number>
> = _curry(2, calleeArity$);
const etaCalleeArity$ = (
  ctx: {
    leading: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    trailing: Map<
      string,
      { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
    >;
    flatArity: Map<string, number>;
    shadowed: Set<string>;
    etaSkip: boolean;
    formatHooks: ((a: Expr) => Option<Expr>)[];
    formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
    commentStarts: number[];
    src: string;
  },
  fn: Expr,
): Option<number> => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return _Set_has(name, ctx.shadowed) ? (None as Option<number>) : runtimeArityOf(name);
    }
    case "EField": {
      const { target, name: member } = $match;
      return namespaceArity(ctx.shadowed, target, member);
    }
    default: {
      return None as Option<number>;
    }
  }
};
/**
 * Prelude and namespace arity ONLY. Same-file lets are fine for ADR 0065
 * flattening, but eta of a generic user binding is tsc-unclean: ADR 0037 emits
 * partial-application overloads for concrete functions only, and `fmt` cannot
 * see schemes.
 */
export const etaCalleeArity: _Curry<
  [
    ctx: {
      leading: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      trailing: Map<
        string,
        { start: number; end: number; text: string; blankAfter: boolean; trailing: boolean }[]
      >;
      flatArity: Map<string, number>;
      shadowed: Set<string>;
      etaSkip: boolean;
      formatHooks: ((a: Expr) => Option<Expr>)[];
      formatDocHooks: ((a: Expr, b: FormatApi) => Option<Doc>)[];
      commentStarts: number[];
      src: string;
    },
    fn: Expr,
  ],
  Option<number>
> = _curry(2, etaCalleeArity$);
