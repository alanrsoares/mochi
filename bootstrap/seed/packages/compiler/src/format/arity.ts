import type { Expr, LamParam, Name, Stmt } from "../ast/ast";

/**
 * `arities` has the top-level lambdas that take two or more arguments.
 */
export type FmtNames = { arities: Map<string, number>; bound: Set<string> };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Map_delete,
  _Map_get,
  _Map_has,
  _Map_set,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Set_union,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { localBinderNames, splitParams } from "../ast/names";
import { namespaceRuntime, runtimeArity } from "../prelude/prelude.gen";

const importedNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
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
    }, stmts),
  );
const topLevelNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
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
    }, stmts),
  );
/**
 * The parameters that codegen collapses into one JS function: `x => y => e`
 * and `(x, y) => e` alike. A labeled group is one parameter (ADR 0098).
 */
const collapsedArity: (e: Expr) => number = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      return (([positional, labeled]: [LamParam[], LamParam[]]) =>
        length(positional) + (length(labeled) > 0 ? 1 : 0) + collapsedArity(body))(
        splitParams(params),
      );
    }
    default: {
      return 0;
    }
  }
};
const letArities = (stmts: Stmt[], inner: Set<string>): Map<string, number> =>
  reduce(
    _curry(2, (acc: Map<string, number>, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name, value } = $match;
          const n: number = collapsedArity(value);
          return n >= 2 && !_Set_has(name, inner) ? _Map_set(name, n, acc) : _Map_delete(name, acc);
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
    new Map<string, number>(),
    stmts,
  );
export const namesOf: (stmts: Stmt[]) => FmtNames = (stmts: Stmt[]) => {
  const inner: Set<string> = _Set_union(localBinderNames(stmts), importedNames(stmts));
  return { arities: letArities(stmts, inner), bound: _Set_union(inner, topLevelNames(stmts)) };
};
const isPrelude$ = (names: FmtNames, name: string): boolean => !_Set_has(name, names.bound);
/**
 * Whether `name` can only be the prelude's.
 */
export const isPrelude: _Curry<[names: FmtNames, name: string], boolean> = _curry(2, isPrelude$);
const preludeArity$ = (names: FmtNames, fn: Expr): Option<number> => {
  const $match = fn;
  if ($match._tag === "ERef") {
    const { name } = $match;
    return isPrelude$(names, name) ? _Map_get(name, runtimeArity) : (None as Option<number>);
  }
  if ($match._tag === "EField" && $match.target._tag === "ERef") {
    const {
      target: { name: ns },
      name: member,
    } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    if (isPrelude$(names, ns)) {
      const $match$ = _Map_get(ns, namespaceRuntime);
      switch ($match$._tag) {
        case "None": {
          return None as Option<number>;
        }
        case "Some": {
          const { value: members } = $match$;
          const $match$$ = _Map_get(member, members);
          switch ($match$$._tag) {
            case "None": {
              return None as Option<number>;
            }
            case "Some": {
              const { value: jsId } = $match$$;
              return _Map_get(jsId, runtimeArity);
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
    } else {
      return None as Option<number>;
    }
  }
  return None as Option<number>;
};
/**
 * The flat arity of a prelude function or namespace member: two or more, or
 * `None`.
 */
export const preludeArity: _Curry<[names: FmtNames, fn: Expr], Option<number>> = _curry(
  2,
  preludeArity$,
);
const calleeArity$ = (names: FmtNames, fn: Expr): Option<number> => {
  const $match = fn;
  if ($match._tag === "ERef") {
    const { name } = $match;
    if (_Map_has(name, names.arities)) {
      return _Map_get(name, names.arities);
    }
  }
  return preludeArity$(names, fn);
};
/**
 * The flat arity of any callee that this file or the prelude defines.
 */
export const calleeArity: _Curry<[names: FmtNames, fn: Expr], Option<number>> = _curry(
  2,
  calleeArity$,
);
