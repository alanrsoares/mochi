import type { Row, Ty } from "../infer/types";
import type { TsEnv } from "../dts/ts-types";

/**
 * A host parameter as `name: T`. A `unit` parameter that is alone in its call is
 * optional in `alone`: `f()` passes no argument, and `f(())` passes `undefined`.
 */
export type HostParam = { text: string; alone: string };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_dedupeBy,
  _Array_drop,
  _Array_flatMap,
  _Array_head,
  _Array_prepend,
  _Array_range,
  _Array_reverse,
  _Array_sortBy,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_set,
  _Map_size,
  _Map_values,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Str_join,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareKinds,
  _compareListError,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _eqHash,
  _hashStr,
  _isLazyList,
  _keyOf,
  _list,
  _own,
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
  _push,
  _setAdd,
  _tuple,
  compare,
  concat,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import { letterAt, paramLetter, plainEnv, tsOf } from "../dts/ts-types";
import {
  isUnit,
  RowExtend,
  tCon,
  takeArrows,
  TyCon,
  TyFn,
  TyOneOf,
  TyRecord,
  TyVar,
} from "../infer/types";
import { builtinDeclsTs } from "./ts-decls";
import { typeNamesIn } from "./ts-names";
/**
 * The type variables in order of first use, which is the order of their
 * letters. A row variable is not one: no head binds it, so the row prints closed.
 */
const freeVars = (t: Ty, acc: number[]): number[] => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyVar") {
        const { id } = $loopMatch;
        return _Array_contains(id, acc) ? acc : _Array_append(id, acc);
      }
      if ($loopMatch._tag === "TyCon") {
        const { args } = $loopMatch;
        return freeVarsInAll(args, acc);
      }
      if ($loopMatch._tag === "TyFn") {
        const { from: fromT, to: toT } = $loopMatch;
        const $recur0 = toT;
        const $recur1 = freeVars(fromT, acc);
        t = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "TyRecord") {
        const { row } = $loopMatch;
        return freeVarsInRow(row, acc);
      }
      if ($loopMatch._tag === "TyOneOf") {
        const { members } = $loopMatch;
        return freeVarsInAll(members, acc);
      }
      return acc;
    }
  }
};
const freeVarsInAll = (ts: Ty[], acc: number[]): number[] =>
  reduce(
    _curry(2, (a: number[], t: Ty) => freeVars(t, a)),
    acc,
    ts,
  );
const freeVarsInRow = (row: Row, acc: number[]): number[] => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType: t, rest } = $loopMatch;
        const $recur0 = rest;
        const $recur1 = freeVars(t, acc);
        row = $recur0;
        acc = $recur1;
        continue;
      }
      return acc;
    }
  }
};
const lettersFor: <A>(ids: A[]) => Map<A, string> = <A>(ids: A[]) =>
  reduce(
    _curry(2, (acc: Map<A, string>, id: A) => _Map_set(id, letterAt(_Map_size(acc)), acc)),
    new Map<A, string>(),
    ids,
  );

/**
 * The arguments of one call.
 */
const callText: (group: HostParam[]) => string = (group: HostParam[]) => {
  const $match = group;
  if ($match.length === 1) {
    const [p] = $match;
    return `(${p.alone})`;
  }
  return groupText(group);
};
const groupText: (group: HostParam[]) => string = (group: HostParam[]) =>
  `(${_Str_join(
    ", ",
    map((p: HostParam) => p.text, group),
  )})`;
/**
 * The generic head, parameters and result of a host function of `arity`.
 */
const hostParts = (t: Ty, arity: number): { head: string; params: HostParam[]; ret: string } => {
  const names: Map<number, string> = lettersFor(freeVars(t, [] as number[]));
  const env: TsEnv = plainEnv(names);
  const [args, ret] = takeArrows(t, arity);
  return {
    head: _Map_size(names) === 0 ? "" : `<${_Str_join(", ", _Map_values(names))}>`,
    params: args.reduce((acc: HostParam[], a: Ty) => {
      const name: string = paramLetter(length(acc));
      const text: string = `${name}: ${tsOf(a, env)}`;
      return _push(acc, { text: text, alone: isUnit(a) ? `${name}?: undefined` : text });
    }, [] as HostParam[]),
    ret: tsOf(ret, env),
  };
};
/**
 * `(b: B) => (c: C) => R`, one arrow for each call.
 */
const callChain = (calls: string[], ret: string): string =>
  reduce(
    _curry(2, (acc: string, c: string) => `${c} => ${acc}`),
    ret,
    _Array_reverse(calls),
  );
/**
 * Each way to split the parameters into the arguments of successive calls.
 */
const groupings: (params: HostParam[]) => HostParam[][][] = (params: HostParam[]) =>
  length(params) === 0
    ? [[] as HostParam[][]]
    : _Array_flatMap(
        (n: number) =>
          map(
            (rest: HostParam[][]) => _Array_prepend(_Array_take(n, params), rest),
            groupings(_Array_drop(n, params)),
          ),
        _Array_range(1, length(params) + 1),
      );
const overload = (head: string, ret: string, groups: HostParam[][]): string => {
  const calls: string[] = map(groupText, groups);
  return `${head}${_Option_unwrapOr("()", _Array_head(calls))}: ${callChain(_Array_drop(1, calls), ret)};`;
};
const helperType$ = (t: Ty, arity: number): string => {
  const host: { head: string; params: HostParam[]; ret: string } = hostParts(t, arity);
  return length(host.params) <= 1
    ? flatHostType(t, arity)
    : `{ ${_Str_join(
        " ",
        map(
          (g: HostParam[][]) => overload(host.head, host.ret, g),
          _Array_sortBy((g: HostParam[][]) => 0 - length(g), groupings(host.params)),
        ),
      )} }`;
};
/**
 * The type of a runtime helper, which `_curry` wraps already. A call can pass
 * its arguments in any grouping, so there is an overload for each one, with the
 * flat call last (ADR 0037).
 */
export const helperType: _Curry<[t: Ty, arity: number], string> = _curry(2, helperType$);
/**
 * The type of an uncurried host function: all the arguments in one call. The
 * emitted code wraps the host in `_curry`, and only the wrapper takes a part of
 * them.
 */
const flatHostType = (t: Ty, arity: number): string => {
  const host: { head: string; params: HostParam[]; ret: string } = hostParts(t, arity);
  return arity === 0
    ? `${host.head}${host.ret}`
    : `${host.head}${callText(host.params)} => ${host.ret}`;
};
/**
 * The type of a curried host: one argument for each call, and no overloads.
 */
const curriedHostType = (t: Ty, arity: number): string => {
  const host: { head: string; params: HostParam[]; ret: string } = hostParts(t, arity);
  return `${host.head}${callChain(
    map((p: HostParam) => callText([p]), host.params),
    host.ret,
  )}`;
};
/**
 * A host value has no generic head to bind its variables, and the host is
 * untyped JS, so they print as `any`.
 */
const hostValueType: (t: Ty) => string = (t: Ty) =>
  tsOf(
    t,
    plainEnv(_Map_fromEntries(map((id: number) => _tuple(id, "any"), freeVars(t, [] as number[])))),
  );
const arrowCount: (t: Ty) => number = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { to } = $match;
      return 1 + arrowCount(to);
    }
    default: {
      return 0;
    }
  }
};
/**
 * The type of an extern in a module, for a call with any grouping of its arguments.
 * `_Curry` states that once, but it cannot bind type variables, so a function that
 * has some gets an overload for each grouping.
 */
export const externType: (t: Ty) => string = (t: Ty) => {
  const arity: number = arrowCount(t);
  const host: { head: string; params: HostParam[]; ret: string } = hostParts(t, arity);
  return arity === 0
    ? hostValueType(t)
    : arity === 1 || host.head !== ""
      ? helperType$(t, arity)
      : `_Curry<[${_Str_join(
          ", ",
          map((p: HostParam) => p.text, host.params),
        )}], ${host.ret}>`;
};
/**
 * The type of the host itself, before `try` and `nullable` change what it
 * returns (ADR 0278).
 */
const rawType = (words: string[], t: Ty, arity: number): Ty => {
  const $match = _tuple(t, arity);
  if ($match[0]._tag === "TyFn") {
    const [{ from, to }, n] = $match as [
      Extract<[Ty, number][0], { _tag: "TyFn" }>,
      [Ty, number][1],
    ];
    if (n > 0) {
      return TyFn(from, rawType(words, to, n - 1));
    }
  }
  if ($match[0]._tag === "TyCon" && $match[0].name === "Result" && $match[0].args.length === 2) {
    const [
      {
        args: [ok],
      },
    ] = $match as [Extract<[Ty, number][0], { _tag: "TyCon" }>, [Ty, number][1]];
    if (_Array_contains("try", words)) {
      return rawType(
        filter((w: string) => w !== "try", words),
        ok,
        0,
      );
    }
  }
  if ($match[0]._tag === "TyCon" && $match[0].name === "Option" && $match[0].args.length === 1) {
    const [
      {
        args: [value],
      },
    ] = $match as [Extract<[Ty, number][0], { _tag: "TyCon" }>, [Ty, number][1]];
    if (_Array_contains("nullable", words)) {
      return TyOneOf([value, tCon("null", [] as Ty[]), tCon("undefined", [] as Ty[])]);
    }
  }
  return t;
};
/**
 * `imported` is the name that the JS module exports, not the Mochi one, and
 * `arity` the number of arguments that the host takes. `default` is a word of
 * TypeScript, so that export needs another name for its declaration.
 */
const externDecl: <A, B>(
  defaultName: string,
  e: { arity: number; words: string[]; scheme: { ty: Ty } & A; imported: string } & B,
) => string = _curry(
  2,
  <A, B>(
    defaultName: string,
    e: { arity: number; words: string[]; scheme: { ty: Ty } & A; imported: string } & B,
  ) => {
    const arity: number = e.arity;
    const t: Ty = rawType(e.words, e.scheme.ty, arity);
    const ts: string =
      arity === 0
        ? hostValueType(t)
        : _Array_contains("curried", e.words)
          ? curriedHostType(t, arity)
          : flatHostType(t, arity);
    return e.imported === "default"
      ? `declare const ${defaultName}: ${ts};
export default ${defaultName};`
      : `export declare const ${e.imported}: ${ts};`;
  },
);
const freeName = (name: string, taken: string[]): string => {
  while (true) {
    if (_Array_contains(name, taken)) {
      const $recur0 = `_${name}`;
      const $recur1 = taken;
      name = $recur0;
      taken = $recur1;
      continue;
    } else {
      return name;
    }
  }
};
/**
 * The declaration file of one JS host, with the builtin variants it names. Two
 * Mochi names can bind one export; a second declaration would be a TS2323.
 */
export const externModuleDts: <A, B>(
  externs: ({ scheme: { ty: Ty } & A; imported: string; arity: number; words: string[] } & B)[],
) => string = <A, B>(
  externs: ({ scheme: { ty: Ty } & A; imported: string; arity: number; words: string[] } & B)[],
) => {
  const names: Set<string> = typeNamesIn(
    map(
      (e: { scheme: { ty: Ty } & A; imported: string; arity: number; words: string[] } & B) =>
        e.scheme.ty,
      externs,
    ),
  );
  const defaultName: string = freeName(
    "_default",
    map(
      (e: { imported: string; scheme: { ty: Ty } & A; arity: number; words: string[] } & B) =>
        e.imported,
      externs,
    ),
  );
  const decls: string[] = map(
    (e: { arity: number; words: string[]; scheme: { ty: Ty } & A; imported: string } & B) =>
      externDecl(defaultName, e),
    _Array_dedupeBy(
      (e: { imported: string; scheme: { ty: Ty } & A; arity: number; words: string[] } & B) =>
        e.imported,
      externs,
    ),
  );
  return `${_Str_join("\n", concat(builtinDeclsTs(names), decls))}
`;
};
