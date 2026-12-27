import type { Ctor, Stmt } from "../ast/ast";
import type { Row, Ty } from "../infer/types";

import type { Result } from "@mochi-lang/compiler/runtime";

import {
  _Array_flatMap,
  _Map_get,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Str_contains,
  _curry,
  filter,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls } from "../ast/ctors";
import { declaredTypeNames, isInner } from "../ast/names";
import { RowExtend, TyCon, TyFn, TyOneOf, TyRecord } from "../infer/types";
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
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
      if (
        typeof $loopMatch === "object" &&
        $loopMatch._tag === "TyCon" &&
        $loopMatch.name === "Task"
      ) {
        const { args } = $loopMatch;
        return namesInAll(args, _Set_add("Result", _Set_add("Task", acc)));
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyCon") {
        const { name, args } = $loopMatch;
        return namesInAll(args, _Set_add(name, acc));
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyFn") {
        const { from: fromT, to: toT } = $loopMatch;
        const $recur0 = toT;
        const $recur1 = namesInType(fromT, acc);
        t = $recur0;
        acc = $recur1;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyRecord") {
        const { row } = $loopMatch;
        return namesInRow(row, acc);
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyOneOf") {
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
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        if (typeof $match === "object" && $match._tag === "SLet") {
          const { name } = $match;
          if (!isInner(name)) {
            const $match$ = _Map_get(name, env);
            switch ($match$._tag) {
              case "Some": {
                const { value: sc } = $match$;
                return [sc.ty];
              }
              case "None": {
                return [] as Ty[];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
        }
        return [] as Ty[];
      }, stmts),
    );
    return filter(
      (name: string) =>
        !_Set_has(name, declared) &&
        (_Set_has(name, inTypes) || _Str_contains(`${name}<`, header) || _Str_contains(name, body)),
      map((bt: { name: string; params: string[]; ctors: Ctor[] }) => bt.name, builtinTypeDecls),
    );
  },
);
