import type { Stmt } from "../ast/ast";
import type { PErr } from "../parser/cursor";
import type { CtorInfo, Registry } from "../ast/ctors";

export type QualScope = { types: Set<string> };

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Result_match,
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
  _pSame,
  length,
} from "@mochi/compiler/runtime";

import { buildRegistry, labelBuiltins } from "../ast/ctors";
import { loopErrs } from "./loop-rules";
import { matchErrs } from "./match-rules";
import { nameErrs } from "./name-rules";
import { typeErrs } from "./type-rules";

const emptyQuals: Map<string, QualScope> = new Map<string, QualScope>();
const mergeMissing: <A, B>(keys: A[], from: Map<A, B>, into: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], from: Map<A, B>, into: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? into
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Option_match(
                _Map_get(k, from),
                () => mergeMissing(rest, from, into),
                (v) => mergeMissing(rest, from, _Map_has(k, into) ? into : _Map_set(k, v, into)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
);
const mergeRegistry: <E, F>(
  own: { types: Map<string, string[]>; ctors: Map<string, { arity: number; owner: string }> } & E,
  imported: {
    types: Map<string, string[]>;
    ctors: Map<string, { arity: number; owner: string }>;
  } & F,
) => Registry = _curry(
  2,
  <E, F>(
    own: { types: Map<string, string[]>; ctors: Map<string, { arity: number; owner: string }> } & E,
    imported: {
      types: Map<string, string[]>;
      ctors: Map<string, { arity: number; owner: string }>;
    } & F,
  ) => ({
    ctors: mergeMissing(_Map_keys(imported.ctors), imported.ctors, own.ctors),
    types: mergeMissing(_Map_keys(imported.types), imported.types, own.types),
  }),
);
/**
 * Every error of a module. `imported` holds the exported variant types of its
 * dependencies, so a `switch` on one must cover every constructor, also those
 * the module never names. `quals` maps each namespace alias to the types its
 * module exports. The registry stops at its first duplicate, and then the
 * `switch` rules, which read it, do not run. The program it returns has the
 * builtin's payload labels on a module's own `Option` or `Result` (ADR 0257), so
 * every later pass must read that one.
 */
export const checkAllWith: <A, B>(
  stmts: Stmt[],
  imported: { types: Map<string, string[]>; ctors: Map<string, CtorInfo> } & A,
  quals: Map<string, { types: Set<string> } & B>,
) => Result<Stmt[], PErr[]> = _curry(
  3,
  <A, B>(
    stmts: Stmt[],
    imported: { types: Map<string, string[]>; ctors: Map<string, CtorInfo> } & A,
    quals: Map<string, { types: Set<string> } & B>,
  ) => {
    const errors: PErr[] = [
      ...nameErrs(stmts),
      ...typeErrs(stmts, quals),
      ...loopErrs(stmts),
      ..._Result_match(
        buildRegistry(stmts),
        (e) => [e],
        (own) => matchErrs(stmts, mergeRegistry(own, imported)),
      ),
    ];
    return length(errors) === 0
      ? (Ok(labelBuiltins(stmts)) as Result<Stmt[], PErr[]>)
      : (Err(errors) as Result<Stmt[], PErr[]>);
  },
);
/**
 * The first error of `checkAllWith`.
 */
export const checkWith: <A, B>(
  stmts: Stmt[],
  imported: { types: Map<string, string[]>; ctors: Map<string, CtorInfo> } & A,
  quals: Map<string, { types: Set<string> } & B>,
) => Result<Stmt[], PErr> = _curry(
  3,
  <A, B>(
    stmts: Stmt[],
    imported: { types: Map<string, string[]>; ctors: Map<string, CtorInfo> } & A,
    quals: Map<string, { types: Set<string> } & B>,
  ) =>
    ((_v) =>
      _v._tag === "Err" && _v.error.length >= 1
        ? (({ error: [e] }) => Err(e) as Result<Stmt[], PErr>)(
            _v as Extract<Result<Stmt[], PErr[]>, { _tag: "Err" }>,
          )
        : _v._tag === "Err"
          ? (Ok(stmts) as Result<Stmt[], PErr>)
          : _v._tag === "Ok"
            ? (({ value: checked }) => Ok(checked) as Result<Stmt[], PErr>)(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(checkAllWith(stmts, imported, quals)),
);
export const checkAll: (stmts: Stmt[]) => Result<Stmt[], PErr[]> = (stmts: Stmt[]) =>
  checkAllWith(
    stmts,
    { ctors: new Map<string, CtorInfo>(), types: new Map<string, string[]>() },
    emptyQuals,
  );
export const check: (stmts: Stmt[]) => Result<Stmt[], PErr> = (stmts: Stmt[]) =>
  checkWith(
    stmts,
    { ctors: new Map<string, CtorInfo>(), types: new Map<string, string[]>() },
    emptyQuals,
  );
