import type { Stmt } from "../ast/ast";
import type { IErr, Suggestion } from "../infer/infer-err";
import type { HostPlugin } from "../extensions/plugin";
import type { StageErr, Stamped } from "../compile/compile";

/**
 * One loaded module. The source rides along so every module can honour its own
 * `"use open"`.
 */
export type Loaded = { path: string; src: string; stmts: Stmt[] };
/**
 * A graph diagnostic. `kind` is the stage that raised it (lex, parse, check or
 * type); one with no place in a source has both offsets at 0. Inference can add
 * a help text, and suggestions at offsets in the same source.
 */
export type MErr = {
  kind: string;
  message: string;
  start: number;
  end: number;
  help: Option<string>;
  suggestions: Suggestion[];
};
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
import * as Errors from "../infer/infer-err";

const noSuggestions: Suggestion[] = [] as Suggestion[];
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
const placeless$ = (kind: string, message: string): Stamped => ({
  kind: kind,
  message: message,
  start: 0,
  end: 0,
  help: None as Option<string>,
  suggestions: noSuggestions,
});
/**
 * An error with no place in a source.
 */
export const placeless: _Curry<[kind: string, message: string], Stamped> = _curry(2, placeless$);
/**
 * A stage's error, tagged with its kind and its module's path. `kind: string`,
 * so the TypeScript emit widens it instead of narrowing to each call's literal.
 */
export const atPath: <D>(
  kind: string,
  path: string,
  e: { end: number; start: number; message: string } & D,
) => Stamped = _curry(
  3,
  <D>(kind: string, path: string, e: { end: number; start: number; message: string } & D) => ({
    kind: kind,
    message: `module '${path}': ${e.message}`,
    start: e.start,
    end: e.end,
    help: None,
    suggestions: noSuggestions,
  }),
);
const typeErrAt$ = (path: string, e: IErr): Stamped => ({
  ...atPath("type", path, e),
  help: e.help,
  suggestions: e.suggestions,
});
/**
 * An inference error, tagged as `atPath` does, with its help and suggestions.
 */
export const typeErrAt: _Curry<[path: string, e: IErr], Stamped> = _curry(2, typeErrAt$);
const parseModule = (
  path: string,
  src: string,
  plugins: Option<HostPlugin[]>,
): Result<Stmt[], Stamped> => {
  const $match = lex(src);
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Err(atPath("lex", path, e)) as Result<Stmt[], Stamped>;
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

const visit = (path: string, acc: Acc, plugins: Option<HostPlugin[]>): Result<Acc, Stamped> =>
  ((_v) =>
    _v._tag === "Some" && _v.value === "done"
      ? (Ok(acc) as Result<Acc, Stamped>)
      : _v._tag === "Some" && _v.value === "loading"
        ? (Err(placeless$("check", `import cycle through '${path}'`)) as Result<Acc, Stamped>)
        : _Result_match(
            readFile(path),
            () => Err(placeless$("check", `cannot read module '${path}'`)) as Result<Acc, Stamped>,
            (src) =>
              _Result_flatMap(
                (stmts) =>
                  _Result_flatMap(
                    (deps) =>
                      Ok({
                        state: _Map_set(path, "done", deps.state),
                        order: _Array_append({ path: path, src: src, stmts: stmts }, deps.order),
                      }) as Result<Acc, Stamped>,
                    visitAll(
                      importFroms(stmts),
                      path,
                      { ...acc, state: _Map_set(path, "loading", acc.state) },
                      plugins,
                    ),
                  ),
                parseModule(path, src, plugins) as Result<Stmt[], Stamped>,
              ),
          ))(_Map_get(path, acc.state));
const visitAll = (
  froms: string[],
  importer: string,
  acc: Acc,
  plugins: Option<HostPlugin[]>,
): Result<Acc, Stamped> =>
  ((_v) =>
    _v.length === 0
      ? (Ok(acc) as Result<Acc, Stamped>)
      : _v.length >= 1
        ? (([from, ...rest]) =>
            _Result_flatMap(
              (next) => visitAll(rest, importer, next, plugins),
              visit(resolveImport$(importer, from), acc, plugins),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(froms);
const loadGraphWith$ = (entry: string, plugins: Option<HostPlugin[]>): Result<Loaded[], Stamped> =>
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
  Result<Loaded[], Stamped>
> = _curry(2, loadGraphWith$);
/**
 * loadGraph : string -> Result [Loaded] MErr, with the default plugins.
 */
export const loadGraph: (entry: string) => Result<Loaded[], Stamped> = (entry: string) =>
  loadGraphWith$(entry, None as Option<HostPlugin[]>);
