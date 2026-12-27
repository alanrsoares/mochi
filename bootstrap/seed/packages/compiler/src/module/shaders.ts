import type { Expr, Name, Stmt } from "../ast/ast";
import type { SpanAt, TypeAt } from "../infer/types";
import type { AliasInfo } from "../infer/schemes";
import type { Stamped } from "../compile/compile";
import type { GlslErr } from "../glsl/glsl-state";
import type { GlslSource, GlslStage } from "../glsl/glsl";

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

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_head,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_values,
  _Option_map,
  _Option_mapOr,
  _Result_mapErr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _curry,
  _tuple,
  eq,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { gpuModule } from "../ast/externs";
import { freeRefs } from "../ast/names";
import { exprSpan, spanKey } from "../ast/spans";
import { children, mapChildren, mapStmtExprs, stmtExprs } from "../ast/walk";
import { GlslFragment, glslShader, GlslVertex } from "../glsl/glsl";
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
): ShaderDeps => {
  if (_Set_has(path, acc.seen)) {
    return acc;
  } else {
    const $match = codeAt(path);
    switch ($match._tag) {
      case "None": {
        return { ...acc, whole: false };
      }
      case "Some": {
        const { value: code } = $match;
        const source: GlslSource = sourceOf(code);
        const below: ShaderDeps = reduce(
          _curry(2, (deps: ShaderDeps, dep: string) => depsFrom(dep, codeAt, deps)),
          { ...acc, seen: _Set_add(path, acc.seen) },
          _Map_values(source.imports),
        );
        return { ...below, sources: _Array_append(source, below.sources) };
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};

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
const entryOf = (arg: Expr, free: Set<number>, code: ShaderCode): Option<ShaderEntry> => {
  if (!_Set_has(spanKey(exprSpan(arg)), free)) {
    return None as Option<ShaderEntry>;
  } else {
    const $match = arg;
    if (typeof $match === "object" && $match._tag === "ERef") {
      const { name } = $match;
      return hasLet(name, code)
        ? (Some({ path: code.path, name: name }) as Option<ShaderEntry>)
        : _Option_map(
            (path: string) => ({ path: path, name: name }),
            importOf((s: Stmt) => {
              const $match$ = s;
              switch ($match$._tag) {
                case "SImport": {
                  const { names, from } = $match$;
                  return _Array_some((n: Name) => n.name === name, names)
                    ? (Some(from) as Option<string>)
                    : (None as Option<string>);
                }
                default: {
                  return None as Option<string>;
                }
              }
            }, code),
          );
    }
    if (
      typeof $match === "object" &&
      $match._tag === "EField" &&
      typeof $match.target === "object" &&
      $match.target._tag === "ERef"
    ) {
      const {
        target: { name: ns },
        name,
      } = $match as Extract<Expr, { _tag: "EField" }> & {
        target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
      };
      return _Option_map(
        (path: string) => ({ path: path, name: name }),
        importOf((s: Stmt) => {
          const $match$ = s;
          switch ($match$._tag) {
            case "SImportNs": {
              const { alias, from } = $match$;
              return alias.name === ns ? (Some(from) as Option<string>) : (None as Option<string>);
            }
            default: {
              return None as Option<string>;
            }
          }
        }, code),
      );
    }
    return None as Option<ShaderEntry>;
  }
};
const stageOf: (fn: Expr) => GlslStage = (fn: Expr) => {
  const $match = fn;
  if (typeof $match === "object" && $match._tag === "ERef" && $match.name === "vertexShader") {
    return GlslVertex as GlslStage;
  }
  if (typeof $match === "object" && $match._tag === "EField" && $match.name === "vertexShader") {
    return GlslVertex as GlslStage;
  }
  return GlslFragment as GlslStage;
};
const shaderArgs: (e: Expr) => [GlslStage, Expr][] = (e: Expr) => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 1 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "shader"
  ) {
    const {
      fn,
      args: [arg],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return [_tuple(stageOf(fn), arg), ...shaderArgs(arg)];
  }
  return _Array_flatMap(shaderArgs, children(e));
};
const textFor = (
  stage: GlslStage,
  arg: Expr,
  free: Set<number>,
  code: ShaderCode,
  codeAt: (a: string) => Option<ShaderCode>,
): Result<string, Stamped[]> => {
  const sp: SpanAt = exprSpan(arg);
  const notKnown = atPath("check", code.path, {
    message: ((_v) =>
      typeof _v === "object" && _v._tag === "GlslVertex"
        ? "'vertexShader' needs the name of a top-level function, such as 'corner' or 'Quad.corner'"
        : typeof _v === "object" && _v._tag === "GlslFragment"
          ? "'shader' needs the name of a top-level function, such as 'fragment' or 'Lantern.fragment'"
          : (() => {
              throw new Error("non-exhaustive match");
            })())(stage),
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
      const $match$ = codeAt(entry.path);
      if (typeof $match$ === "object" && $match$._tag === "None") {
        return Err([] as Stamped[]) as Result<string, Stamped[]>;
      }
      if (typeof $match$ === "object" && $match$._tag === "Some") {
        const { value: from } = $match$;
        if (!hasLet(entry.name, from)) {
          return Err([notKnown]) as Result<string, Stamped[]>;
        }
      }
      if (typeof $match$ === "object" && $match$._tag === "Some") {
        const deps: ShaderDeps = depsFrom(entry.path, codeAt, {
          seen: _Set_fromArray([] as string[]),
          sources: [] as GlslSource[],
          whole: true,
        });
        return deps.whole
          ? _Result_mapErr(
              (errs: GlslErr[]) => map((e: GlslErr) => atPath("check", e.path, e), errs),
              glslShader(stage, deps.sources, entry.path, entry.name),
            )
          : (Err([] as Stamped[]) as Result<string, Stamped[]>);
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const withTexts$ = (texts: Map<number, string>, e: Expr): Expr => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 1 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "shader"
  ) {
    const {
      fn,
      args: [arg],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    const $match$ = _Map_get(spanKey(exprSpan(arg)), texts);
    switch ($match$._tag) {
      case "Some": {
        const { value: text } = $match$;
        return Ast.ECall(fn, [Ast.EStr(text, sp)], Some("glsl") as Option<string>, sp);
      }
      case "None": {
        return e;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  return mapChildren(e, (x: Expr) => withTexts$(texts, x));
};
const withTexts: _Curry<[texts: Map<number, string>, e: Expr], Expr> = _curry(2, withTexts$);
const withShaders$ = (
  code: ShaderCode,
  codeAt: (a: string) => Option<ShaderCode>,
): { stmts: Stmt[]; errors: Stamped[] } => {
  const calls: [GlslStage, Expr, Set<number>][] =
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
      ? ([] as [GlslStage, Expr, Set<number>][])
      : _Array_flatMap((e: Expr) => {
          const $match = shaderArgs(e);
          if ($match.length === 0) {
            return [] as [GlslStage, Expr, Set<number>][];
          }
          {
            const args = $match;
            const free: Set<number> = _Set_fromArray(
              map(
                ([, sp]: [string, SpanAt]) => spanKey(sp),
                freeRefs(e, _Set_fromArray([] as string[])),
              ),
            );
            return map(([stage, arg]: [GlslStage, Expr]) => _tuple(stage, arg, free), args);
          }
        }, stmtExprs(code.stmts));
  const results: [number, Result<string, Stamped[]>][] = map(
    ([stage, arg, free]: [GlslStage, Expr, Set<number>]) =>
      _tuple(
        spanKey(exprSpan(arg)),
        textFor(stage, arg, free, code, (path: string) =>
          path === code.path ? (Some(code) as Option<ShaderCode>) : codeAt(path),
        ) as Result<string, Stamped[]>,
      ),
    calls,
  );
  const texts: Map<number, string> = _Map_fromEntries(
    _Array_flatMap(([key, r]: [number, Result<string, Stamped[]>]) => {
      const $match = r;
      switch ($match._tag) {
        case "Ok": {
          const { value: text } = $match;
          return [_tuple(key, text)];
        }
        case "Err": {
          return [] as [number, string][];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, results),
  );
  const errors: Stamped[] = _Array_flatMap(([, r]: [number, Result<string, Stamped[]>]) => {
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
  }, results);
  return {
    stmts: eq(calls, [] as [GlslStage, Expr, Set<number>][])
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
