import type { Stmt } from "../ast/ast";
import type { HostPlugin } from "../extensions/plugin";
import type { StageErr } from "../compile/compile";

/**
 * One loaded module. The source rides along so every module can honour its own
 * `"use open"`.
 */
export type Loaded = { path: string; src: string; stmts: Stmt[] };
/**
 * A graph diagnostic. `kind` is the stage that raised it (lex, parse, check or
 * type); one with no place in a source has both offsets at 0.
 */
export type MErr = { kind: string; message: string; start: number; end: number };
export type Acc = { state: Map<string, string>; order: Loaded[] };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_flatMap,
  _Map_get,
  _Map_set,
  _PMap,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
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
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { lex } from "../lexer/lexer";
import { parseWith } from "../parser/parser";
import * as Plugins from "../extensions/plugin";

import { readFile } from "./host.mjs";
import { resolveImport as $hostResolve } from "./host.mjs";
const hostResolve = _curry(2, $hostResolve);
import { absPath as hostAbsPath } from "./host.mjs";
const resolveImport$ = (importer: string, from: string): string => hostResolve(importer, from);
/**
 * The path that `from` names in the module at `importer`.
 */
export const resolveImport: _Curry<[importer: string, from: string], string> = _curry(
  2,
  resolveImport$,
);
const mErr: (message: string) => MErr = (message: string) => ({
  kind: "check",
  message: message,
  start: 0,
  end: 0,
});
/**
 * A stage's error, tagged with its kind and its module's path. `kind: string`,
 * so the TypeScript emit widens it instead of narrowing to each call's literal.
 */
export const atPath: <C>(
  kind: string,
  path: string,
  e: { end: number; start: number; message: string } & C,
) => MErr = _curry(
  3,
  <C>(kind: string, path: string, e: { end: number; start: number; message: string } & C) => ({
    kind: kind,
    message: `module '${path}': ${e.message}`,
    start: e.start,
    end: e.end,
  }),
);
const parseModule = (
  path: string,
  src: string,
  plugins: Option<HostPlugin[]>,
): Result<Stmt[], MErr> => {
  const $match = lex(src);
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Err(atPath("lex", path, e)) as Result<Stmt[], MErr>;
    }
    case "Ok": {
      const { value: toks } = $match;
      return _Result_mapErr((e: StageErr) => atPath("parse", path, e), parseWith(toks, plugins));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The `from` specs of a module's imports, in source order.
 */
export const importFroms: (stmts: Stmt[]) => string[] = (stmts: Stmt[]) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SImport": {
        const { from } = $match;
        return [from];
      }
      case "SImportNs": {
        const { from } = $match;
        return [from];
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);

const visit = (path: string, acc: Acc, plugins: Option<HostPlugin[]>): Result<Acc, MErr> =>
  ((_v) =>
    _v._tag === "Some" && _v.value === "done"
      ? (Ok(acc) as Result<Acc, MErr>)
      : _v._tag === "Some" && _v.value === "loading"
        ? (Err(mErr(`import cycle through '${path}'`)) as Result<Acc, MErr>)
        : _Result_match(
            readFile(path),
            () => Err(mErr(`cannot read module '${path}'`)) as Result<Acc, MErr>,
            (src) =>
              _Result_flatMap(
                (stmts) =>
                  _Result_flatMap(
                    (deps) =>
                      Ok({
                        state: _Map_set(path, "done", deps.state),
                        order: _Array_append({ path: path, src: src, stmts: stmts }, deps.order),
                      }) as Result<Acc, MErr>,
                    visitAll(
                      importFroms(stmts),
                      path,
                      { ...acc, state: _Map_set(path, "loading", acc.state) },
                      plugins,
                    ),
                  ),
                parseModule(path, src, plugins),
              ),
          ))(_Map_get(path, acc.state));
const visitAll = (
  froms: string[],
  importer: string,
  acc: Acc,
  plugins: Option<HostPlugin[]>,
): Result<Acc, MErr> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(acc) as Result<Acc, MErr>)
      : _v.length >= 1
        ? (([from, ...rest]) =>
            _Result_flatMap(
              (next) => visitAll(rest, importer, next, plugins),
              visit(resolveImport$(importer, from), acc, plugins),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(froms);
const loadGraphWith$ = (entry: string, plugins: Option<HostPlugin[]>): Result<Loaded[], MErr> =>
  _Result_map(
    (acc: Acc) => acc.order,
    visit(hostAbsPath(entry), { state: new Map<string, string>(), order: [] as Loaded[] }, plugins),
  );
/**
 * loadGraphWith : string -> Option [Plugin] -> Result [Loaded] MErr
 * Every module reachable from `entry`, in dependency order with `entry` last,
 * parsed under the host's plugin list (ADR 0109).
 */
export const loadGraphWith: _Curry<
  [entry: string, plugins: Option<HostPlugin[]>],
  Result<Loaded[], MErr>
> = _curry(2, loadGraphWith$);
/**
 * loadGraph : string -> Result [Loaded] MErr, with the default plugins.
 */
export const loadGraph: (entry: string) => Result<Loaded[], MErr> = (entry: string) =>
  loadGraphWith$(entry, None as Option<HostPlugin[]>);
