import type { Name, Stmt } from "../ast/ast";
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

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_flatMap,
  _Map_get,
  _Map_set,
  _Option_mapOr,
  _PMap,
  _P_MIN,
  _Result_flatMap,
  _Result_map,
  _Result_mapErr,
  _Str_endsWith,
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
  _tuple,
  eq,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isHostFile } from "../ast/externs";
import { lex } from "../lexer/lexer";
import { parseWith } from "../parser/parser";
import * as Plugins from "../extensions/plugin";
import * as Errors from "../infer/infer-err";

const noSuggestions: Suggestion[] = [] as Suggestion[];
import { readFile } from "./host.mjs";
import { resolveImport as $hostResolve } from "./host.mjs";
const hostResolve: _Curry<[a: string, b: string], string> = _curry(2, $hostResolve);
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
const importPath$ = (importer: string, from: string, bare: boolean): Option<string> => {
  if (bare && isHostFile(from)) {
    return None as Option<string>;
  } else {
    const path: string = resolveImport$(importer, from);
    return bare && !_Str_endsWith(".mochi", path)
      ? (None as Option<string>)
      : (Some(path) as Option<string>);
  }
};
/**
 * The path of the Mochi module that an import names. `bare` is an import with no
 * names, and only that can name a host file, which gives `None` (ADR 0273).
 */
export const importPath: _Curry<
  [importer: string, from: string, bare: boolean],
  Option<string>
> = _curry(3, importPath$);
const importPaths$ = (importer: string, stmts: Stmt[]): [string, string][] =>
  _Array_flatMap(
    ([from, bare]: [string, boolean]) =>
      _Option_mapOr(
        [] as [string, string][],
        (path: string) => [_tuple(from, path)],
        importPath$(importer, from, bare),
      ),
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImport": {
          const { names, from } = $match;
          return [_tuple(from, eq(names, [] as Name[]))];
        }
        case "SImportNs": {
          const { from } = $match;
          return [_tuple(from, false)];
        }
        default: {
          return [] as [string, boolean][];
        }
      }
    }, stmts),
  );
/**
 * Each Mochi module that `stmts` import, as its `from` and its path, in source
 * order.
 */
export const importPaths: _Curry<[importer: string, stmts: Stmt[]], [string, string][]> = _curry(
  2,
  importPaths$,
);

const visit = (path: string, acc: Acc, plugins: Option<HostPlugin[]>): Result<Acc, Stamped> => {
  const $match = _Map_get(path, acc.state);
  if ($match._tag === "Some" && $match.value === "done") {
    return Ok(acc) as Result<Acc, Stamped>;
  }
  if ($match._tag === "Some" && $match.value === "loading") {
    return Err(placeless$("check", `import cycle through '${path}'`)) as Result<Acc, Stamped>;
  }
  const $match$ = readFile(path);
  switch ($match$._tag) {
    case "Err": {
      return Err(placeless$("check", `cannot read module '${path}'`)) as Result<Acc, Stamped>;
    }
    case "Ok": {
      const { value: src } = $match$;
      return _Result_flatMap(
        (stmts: Stmt[]) =>
          _Result_flatMap(
            (deps: Acc) =>
              Ok({
                state: _Map_set(path, "done", deps.state),
                order: _Array_append({ path: path, src: src, stmts: stmts }, deps.order),
              }) as Result<Acc, Stamped>,
            visitAll(
              map(([, dep]: [string, string]) => dep, importPaths$(path, stmts)),
              { ...acc, state: _Map_set(path, "loading", acc.state) },
              plugins,
            ),
          ),
        parseModule(path, src, plugins) as Result<Stmt[], Stamped>,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const visitAll = (
  paths: string[],
  acc: Acc,
  plugins: Option<HostPlugin[]>,
): Result<Acc, Stamped> => {
  const $match = paths;
  if ($match.length === 0) {
    return Ok(acc) as Result<Acc, Stamped>;
  }
  if ($match.length >= 1) {
    const [path, ...rest] = $match;
    return _Result_flatMap((next: Acc) => visitAll(rest, next, plugins), visit(path, acc, plugins));
  }
  throw new Error("non-exhaustive match");
};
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
