import type { Ctor, Stmt } from "../ast/ast";
import type { Row, Ty } from "../infer/types";

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Map_get,
  _Option_match,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Str_contains,
  _Str_startsWith,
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
  _setAdd,
  add,
  filter,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls } from "../ast/ctors";
import { RowExtend, TyCon, TyFn, TyOneOf, TyRecord } from "../infer/types";
/**
 * The type names that a module declares.
 */
export const declaredTypeNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SType": {
          const { name } = $match;
          return [name];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
const namesInAll = (ts: Ty[], acc: Set<string>): Set<string> =>
  reduce(
    _curry(2, (a: Set<string>, t: Ty) => namesInType(t, a)),
    acc,
    ts,
  );
const namesInRow = (row: Row, acc: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType: t, rest } = $loopMatch;
        const $recur0 = rest;
        const $recur1 = namesInType(t, acc);
        row = $recur0;
        acc = $recur1;
        continue;
      }
      return acc;
    }
  }
};
const namesInType = (t: Ty, acc: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyCon" && $loopMatch.name === "Task") {
        const { args } = $loopMatch;
        return namesInAll(args, _Set_add("Result", _Set_add("Task", acc)));
      }
      if ($loopMatch._tag === "TyCon") {
        const { name, args } = $loopMatch;
        return namesInAll(args, _Set_add(name, acc));
      }
      if ($loopMatch._tag === "TyFn") {
        const { from: fromT, to: toT } = $loopMatch;
        const $recur0 = toT;
        const $recur1 = namesInType(fromT, acc);
        t = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "TyRecord") {
        const { row } = $loopMatch;
        return namesInRow(row, acc);
      }
      if ($loopMatch._tag === "TyOneOf") {
        const { members } = $loopMatch;
        return namesInAll(members, acc);
      }
      return acc;
    }
  }
};
/**
 * Every type name that the types mention.
 */
export const typeNamesIn: (types: Ty[]) => Set<string> = (types: Ty[]) =>
  namesInAll(types, _Set_fromArray([] as string[]));
/**
 * The builtin variants that a module's text needs and that it does not declare.
 * The binding types name most of them. A guard's predicate can name one that no
 * binding type has (ADR 0031), and a type declaration can be the only text that
 * names one, so `body` and `header` are searched too.
 */
export const builtinTypesUsed: <A>(
  stmts: Stmt[],
  env: Map<string, { ty: Ty } & A>,
  header: string,
  body: string,
) => string[] = _curry(
  4,
  <A>(stmts: Stmt[], env: Map<string, { ty: Ty } & A>, header: string, body: string) => {
    const declared: Set<string> = declaredTypeNames(stmts);
    const inTypes: Set<string> = typeNamesIn(
      _Array_flatMap(
        (s: Stmt) =>
          ((_v) =>
            _v._tag === "SLet" && (({ name }) => !_Str_startsWith("$", name))(_v)
              ? (({ name }) =>
                  _Option_match(
                    _Map_get(name, env),
                    () => [] as Ty[],
                    (sc) => [sc.ty],
                  ))(_v)
              : ([] as Ty[]))(s),
        stmts,
      ),
    );
    return filter(
      (name: string) =>
        !_Set_has(name, declared) &&
        (_Set_has(name, inTypes) || _Str_contains(`${name}<`, header) || _Str_contains(name, body)),
      map((bt: { name: string; params: string[]; ctors: Ctor[] }) => bt.name, builtinTypeDecls),
    );
  },
);
