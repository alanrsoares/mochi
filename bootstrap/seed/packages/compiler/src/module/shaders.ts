import type { Expr, Name, Stmt } from "../ast/ast";
import type { SpanAt, TypeAt } from "../infer/types";
import type { AliasInfo } from "../infer/schemes";
import type { Stamped } from "../compile/compile";
import type { GlslErr } from "../glsl/glsl-state";
import type { GlslSource } from "../glsl/glsl";

/**
 * A typed module, as far as a shader reads it.
 */
export type ShaderCode = {
  path: string;
  stmts: Stmt[];
  types: TypeAt[];
  aliases: Map<string, AliasInfo>;
};
export type ShaderDeps = { seen: Set<string>; sources: GlslSource[]; whole: boolean };
export type ShaderEntry = { path: string; name: string };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Some,
  _Array_append,
  _Array_dedupe,
  _Array_dedupeBy,
  _Array_flatMap,
  _Array_head,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_values,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _PSet,
  _P_MIN,
  _Result_mapErr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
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
  _tuple,
  add,
  eq,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { gpuModule } from "../ast/externs";
import { freeRefs } from "../ast/names";
import { exprSpan, spanKey } from "../ast/spans";
import { children, mapChildren, mapStmtExprs, stmtExprs } from "../ast/walk";
import { glslShader } from "../glsl/glsl";
import * as Glsl from "../glsl/glsl";
import * as Schemes from "../infer/schemes";
import * as Types from "../infer/types";
import { atPath, importPaths, resolveImport } from "./load";
import * as Load from "./load";

/**
 * A module as the printer takes it.
 */
export const sourceOf: (m: ShaderCode) => GlslSource = (m: ShaderCode) => ({
  path: m.path,
  gpu: m.path === resolveImport(m.path, gpuModule),
  stmts: m.stmts,
  types: m.types,
  aliases: m.aliases,
  imports: _Map_fromEntries(importPaths(m.path, m.stmts)),
});

const depsFrom = (
  path: string,
  codeAt: (a: string) => Option<ShaderCode>,
  acc: ShaderDeps,
): ShaderDeps =>
  _Set_has(path, acc.seen)
    ? acc
    : _Option_match(
        codeAt(path),
        () => ({ ...acc, whole: false }),
        (code) => {
          const source: GlslSource = sourceOf(code);
          const below: ShaderDeps = reduce(
            _curry(2, (deps: ShaderDeps, dep: string) => depsFrom(dep, codeAt, deps)),
            { ...acc, seen: _Set_add(path, acc.seen) },
            _Map_values(source.imports),
          );
          return { ...below, sources: _Array_append(source, below.sources) };
        },
      );

const hasLet = (name: string, code: ShaderCode): boolean =>
  _Array_some((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name: own } = $match;
        return own === name;
      }
      default: {
        return false;
      }
    }
  }, code.stmts);
const importOf = (has: (a: Stmt) => Option<string>, code: ShaderCode): Option<string> =>
  _Option_map(
    (from: string) => resolveImport(code.path, from),
    _Array_head(
      _Array_flatMap(
        (s: Stmt) => _Option_mapOr([] as string[], (from: string) => [from], has(s)),
        code.stmts,
      ),
    ),
  );
const entryOf = (arg: Expr, free: Set<string>, code: ShaderCode): Option<ShaderEntry> =>
  !_Set_has(spanKey(exprSpan(arg)), free)
    ? (None as Option<ShaderEntry>)
    : ((_v) =>
        _v._tag === "ERef"
          ? (({ name }) =>
              hasLet(name, code)
                ? (Some({ path: code.path, name: name }) as Option<ShaderEntry>)
                : _Option_map(
                    (path: string) => ({ path: path, name: name }),
                    importOf((s: Stmt) => {
                      const $match = s;
                      switch ($match._tag) {
                        case "SImport": {
                          const { names, from } = $match;
                          return _Array_some((n: Name) => n.name === name, names)
                            ? (Some(from) as Option<string>)
                            : (None as Option<string>);
                        }
                        default: {
                          return None as Option<string>;
                        }
                      }
                    }, code),
                  ))(_v)
          : _v._tag === "EField" && _v.target._tag === "ERef"
            ? (({ target: { name: ns }, name }) =>
                _Option_map(
                  (path: string) => ({ path: path, name: name }),
                  importOf((s: Stmt) => {
                    const $match = s;
                    switch ($match._tag) {
                      case "SImportNs": {
                        const { alias, from } = $match;
                        return alias.name === ns
                          ? (Some(from) as Option<string>)
                          : (None as Option<string>);
                      }
                      default: {
                        return None as Option<string>;
                      }
                    }
                  }, code),
                ))(
                _v as Extract<Expr, { _tag: "EField" }> & {
                  target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
                },
              )
            : (None as Option<ShaderEntry>))(arg);
const shaderArgs: (e: Expr) => Expr[] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 1 &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "shader"
      ? (({ args: [arg] }) => [arg, ...shaderArgs(arg)])(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : _Array_flatMap(shaderArgs, children(e)))(e);
const textFor = (
  arg: Expr,
  free: Set<string>,
  code: ShaderCode,
  codeAt: (a: string) => Option<ShaderCode>,
): Result<string, Stamped[]> => {
  const sp: SpanAt = exprSpan(arg);
  const notKnown = atPath("check", code.path, {
    message:
      "'shader' needs the name of a top-level function, such as 'fragment' or 'Lantern.fragment'",
    start: sp.start,
    end: sp.end,
  });
  const $match = entryOf(arg, free, code);
  switch ($match._tag) {
    case "None": {
      return Err([notKnown]) as Result<string, Stamped[]>;
    }
    case "Some": {
      const { value: entry } = $match;
      return ((_v) =>
        _v._tag === "None"
          ? (Err([] as Stamped[]) as Result<string, Stamped[]>)
          : _v._tag === "Some" && (({ value: from }) => !hasLet(entry.name, from))(_v)
            ? (({ value: from }) => Err([notKnown]) as Result<string, Stamped[]>)(_v)
            : _v._tag === "Some"
              ? ((deps: ShaderDeps) =>
                  deps.whole
                    ? _Result_mapErr(
                        (errs: GlslErr[]) => map((e: GlslErr) => atPath("check", e.path, e), errs),
                        glslShader(deps.sources, entry.path, entry.name),
                      )
                    : (Err([] as Stamped[]) as Result<string, Stamped[]>))(
                  depsFrom(entry.path, codeAt, {
                    seen: _Set_fromArray([] as string[]),
                    sources: [] as GlslSource[],
                    whole: true,
                  }),
                )
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(codeAt(entry.path));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const withTexts$ = (texts: Map<string, string>, e: Expr): Expr =>
  ((_v) =>
    _v._tag === "ECall" &&
    _v.args.length === 1 &&
    _v.origin._tag === "Some" &&
    _v.origin.value === "shader"
      ? (({ fn, args: [arg], span: sp }) =>
          _Option_match(
            _Map_get(spanKey(exprSpan(arg)), texts),
            () => e,
            (text) => Ast.ECall(fn, [Ast.EStr(text, sp)], Some("glsl") as Option<string>, sp),
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
          },
        )
      : mapChildren(e, (x: Expr) => withTexts$(texts, x)))(e);
const withTexts: _Curry<[texts: Map<string, string>, e: Expr], Expr> = _curry(2, withTexts$);
const withShaders$ = (
  code: ShaderCode,
  codeAt: (a: string) => Option<ShaderCode>,
): { stmts: Stmt[]; errors: Stamped[] } => {
  const calls: [Expr, Set<string>][] =
    importOf((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImport": {
          const { from } = $match;
          return from === gpuModule ? (Some(from) as Option<string>) : (None as Option<string>);
        }
        case "SImportNs": {
          const { from } = $match;
          return from === gpuModule ? (Some(from) as Option<string>) : (None as Option<string>);
        }
        default: {
          return None as Option<string>;
        }
      }
    }, code)._tag === "None"
      ? ([] as [Expr, Set<string>][])
      : _Array_flatMap(
          (e: Expr) =>
            ((_v) =>
              _v.length === 0
                ? ([] as [Expr, Set<string>][])
                : ((args) =>
                    ((free: Set<string>) => map((arg: Expr) => _tuple(arg, free), args))(
                      _Set_fromArray(
                        map(
                          ([, sp]: [string, SpanAt]) => spanKey(sp),
                          freeRefs(e, _Set_fromArray([] as string[])),
                        ),
                      ),
                    ))(_v))(shaderArgs(e)),
          stmtExprs(code.stmts),
        );
  const results = map(
    ([arg, free]: [Expr, Set<string>]) =>
      _tuple(
        spanKey(exprSpan(arg)),
        textFor(arg, free, code, (path: string) =>
          path === code.path ? (Some(code) as Option<ShaderCode>) : codeAt(path),
        ),
      ),
    calls,
  );
  const texts: Map<string, string> = _Map_fromEntries(
    _Array_flatMap(([key, r]) => {
      const $match = r;
      switch ($match._tag) {
        case "Ok": {
          const { value: text } = $match;
          return [_tuple(key, text)];
        }
        case "Err": {
          return [] as [string, string][];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, results),
  );
  const errors: Stamped[] = _Array_dedupe(
    _Array_flatMap(([, r]: [string, Result<string, Stamped[]>]) => {
      const $match = r;
      switch ($match._tag) {
        case "Ok": {
          return [] as Stamped[];
        }
        case "Err": {
          const { error: errs } = $match;
          return errs;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, results),
  );
  return {
    stmts: eq(calls, [] as [Expr, Set<string>][])
      ? code.stmts
      : mapStmtExprs(withTexts(texts), code.stmts),
    errors: errors,
  };
};
/**
 * The statements of `code` with the text of each shader in the place of its call, and the
 * errors. `codeAt` gives the other modules.
 */
export const withShaders: _Curry<
  [code: ShaderCode, codeAt: (a: string) => Option<ShaderCode>],
  { stmts: Stmt[]; errors: Stamped[] }
> = _curry(2, withShaders$);
