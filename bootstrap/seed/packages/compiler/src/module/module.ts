import type { Expr, Name, Stmt } from "../ast/ast";
import type { SpanAt, Ty, TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { HostPlugin } from "../extensions/plugin";
import type { ModuleImports } from "../infer/initial-env";
import type { Occurrence, Origins, SymIndex, SymPrelude } from "../check/symbols";
import type { Opts, Sites } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { GlslStage } from "../glsl/glsl";
import type { Published } from "./type-module";
import type { WasmCache } from "./wasm-graph";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Option_mapOr,
  _Result_flatMap,
  _Result_map,
  _Set_fromArray,
  _Set_has,
  _curry,
  _opt,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { freeRefs } from "../ast/names";
import { mapChildren, mapStmtExprs } from "../ast/walk";
import { index, indexWith, originsOf } from "../check/symbols";
import { codegenWith } from "../codegen/codegen";
import { typedJsGenOpts } from "../codegen/gen-opts";
import * as Compile from "../compile/compile";
import { emitDtsFromTypedWith, emitDtsText, qualifierMapOf, withInferredTypes } from "../dts/dts";
import { bindingHooksFor, dtsHooksFor, withPluginTypes } from "../extensions/extensions";
import { namespaceRuntime, preludeJsDefs, runtimeDeps } from "../prelude/prelude.gen";
import { checkGraph } from "./check-graph";
import { GlslFragment } from "../glsl/glsl";
import { compileGraphGlsl } from "./glsl-graph";
import { loadGraphWith } from "./load";
import { emitTsGraph, typeNamesOf } from "./ts-graph";
import { mergeMap, typeGraphFrom, withoutTypeImports } from "./type-module";
import { compileGraphWasmCached, freshWasmCache } from "./wasm-graph";
import * as CompletionQuery from "../query/completion";
import * as HoverQuery from "../query/hover";
import * as OutlineQuery from "../query/outline";
import * as ScopeQuery from "../query/scope";
import * as SpecifierQuery from "../query/specifier";
import * as TriggerQuery from "../query/trigger";
import * as UnusedQuery from "../query/unused";
import * as PortableStrings from "../wasm/portable-strings";
import * as InferGraphQuery from "./infer-graph";
const emitDts$ = (src: string, runtimeImport: string): Result<string, MErr[]> =>
  emitDtsText(src, runtimeImport);
/**
 * Host-facing `.d.ts` emit. A single file, with its imports left unresolved.
 */
export const emitDts: _Curry<[src: string, runtimeImport: string], Result<string, MErr[]>> = _curry(
  2,
  emitDts$,
);
/**
 * Host-facing lexical occurrence query. The index itself is source-owned;
 * this re-export makes it reachable from the frozen graph without teaching
 * host DX code about bootstrap's internal module layout.
 */
export const symbolOccurrences: (stmts: Stmt[]) => Occurrence[] = (stmts: Stmt[]) => index(stmts);
const symbolIndex$ = (
  path: string,
  origins: Origins,
  prelude: SymPrelude,
  stmts: Stmt[],
): SymIndex => indexWith(path, origins, prelude, stmts);
/**
 * Host-facing symbol index over all four spaces, imports resolved through
 * `origins` and builtins through the host's virtual `prelude`.
 */
export const symbolIndex: _Curry<
  [path: string, origins: Origins, prelude: SymPrelude, stmts: Stmt[]],
  SymIndex
> = _curry(4, symbolIndex$);
const exportedOrigins$ = (path: string, stmts: Stmt[]): Origins => originsOf(path, stmts);
/**
 * A module's export sites, the `origins` an importer's `symbolIndex` takes.
 */
export const exportedOrigins: _Curry<[path: string, stmts: Stmt[]], Origins> = _curry(
  2,
  exportedOrigins$,
);
const defaultOpts: Opts = {
  open: false,
  runtime: true,
  docs: true,
  moduleExt: ".js",
  strictEntry: false,
  plugins: None as Option<HostPlugin[]>,
  dtsTypeNames: new Map<string, string>(),
};
const placedAt$ = (starts: Set<number>, path: string): ((a: Expr) => Expr) => {
  const call: (a: Expr, b: SpanAt) => Expr = (e: Expr, sp: SpanAt) =>
    Ast.ECall(
      Ast.ERef("$placed", sp),
      [e, Ast.EStr(path, sp), Ast.ENum(sp.start, show(sp.start), sp)],
      None as Option<string>,
      sp,
    );
  return (e: Expr) => {
    const $match = e;
    if ($match._tag === "ERef") {
      const { span: sp } = $match;
      if (_Set_has(sp.start, starts)) {
        return call(e, sp);
      }
    }
    if ($match._tag === "EField" && $match.target._tag === "ERef") {
      const { span: sp } = $match as Extract<Expr, { _tag: "EField" }> & {
        target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
      };
      if (_Set_has(sp.start, starts)) {
        return call(e, sp);
      }
    }
    return mapChildren(e, placedAt$(starts, path));
  };
};
const placedAt: _Curry<[starts: Set<number>, path: string], (a: Expr) => Expr> = _curry(
  2,
  placedAt$,
);
/**
 * The names in `sites` that the module imports, each use with its place (ADR 0338).
 */
const withPlaces = (stmts: Stmt[], path: string, sites: Option<Sites>): Stmt[] => {
  const $match = sites;
  if ($match._tag === "None") {
    return stmts;
  }
  if ($match._tag === "Some") {
    const {
      value: { from, names, placed },
    } = $match as Extract<Option<Sites>, { _tag: "Some" }>;
    const used: string[] = _Array_flatMap((s: Stmt) => {
      const $match$ = s;
      if ($match$._tag === "SImport") {
        const { names: found, from: spec } = $match$;
        if (spec === from) {
          return filter(
            (name: string) => _Array_contains(name, names),
            map((n: Name) => n.name, found),
          );
        }
      }
      if ($match$._tag === "SImportNs") {
        const { alias, from: spec } = $match$;
        if (spec === from) {
          return map((name: string) => `${alias.name}.${name}`, names);
        }
      }
      return [] as string[];
    }, stmts);
    const starts: (a: Expr) => Set<number> = (e: Expr) =>
      _Set_fromArray(
        map(
          ([, sp]: [string, SpanAt]) => sp.start,
          filter(
            ([name, ,]: [string, SpanAt]) => _Array_contains(name, used),
            freeRefs(e, new Set<string>()),
          ),
        ),
      );
    const span: SpanAt = { start: 0, end: 0 };
    return eq(used, [] as string[])
      ? stmts
      : [
          Ast.SImport([{ name: "$placed", span: span }], placed, span),
          ...mapStmtExprs((e: Expr) => placedAt$(starts(e), path)(e), stmts),
        ];
  }
  throw new Error("non-exhaustive match");
};
const emitJs: <A, B, C, D, E, F>(
  m: {
    imports: { values: Map<string, A> } & B;
    program: { stmts: Stmt[]; types: ({ ty: Ty; span: SpanAt } & C)[] } & D;
    loaded: { path: string; src: string; stmts: Stmt[] } & E;
    keys: Map<string, string[]>;
  } & F,
  opts: Opts,
) => { path: string; js: string } = _curry(
  2,
  <A, B, C, D, E, F>(
    m: {
      imports: { values: Map<string, A> } & B;
      program: { stmts: Stmt[]; types: ({ ty: Ty; span: SpanAt } & C)[] } & D;
      loaded: { path: string; src: string; stmts: Stmt[] } & E;
      keys: Map<string, string[]>;
    } & F,
    opts: Opts,
  ) => ({
    path: m.loaded.path,
    js: Compile.withDirectives(
      codegenWith(
        withPlaces(withoutTypeImports(m), m.loaded.path, _opt(opts.sites)),
        m.keys,
        opts.runtime,
        namespaceRuntime,
        preludeJsDefs,
        runtimeDeps,
        { ...typedJsGenOpts(m.program.types), docs: opts.docs, moduleExt: opts.moduleExt },
      ),
      m.loaded.src,
      m.loaded.stmts,
    ),
  }),
);
const compileGraphWith$ = (
  graph: Loaded[],
  opts: Opts,
): Result<{ path: string; js: string }[], MErr[]> => {
  const checked: {
    errors: MErr[];
    mods: {
      loaded: Loaded;
      imports: ModuleImports;
      keys: Map<string, string[]>;
      program: {
        env: Map<string, Scheme>;
        types: TypeAt[];
        stmts: Stmt[];
        aliases: Map<string, AliasInfo>;
        letParams: TypeAt[];
        variants: Map<string, VariantInfo>;
      };
      published: Published;
    }[];
  } = checkGraph(graph, opts);
  return length(checked.errors) === 0
    ? (Ok(
        map(
          (m: {
            imports: ModuleImports;
            program: {
              stmts: Stmt[];
              types: TypeAt[];
              env: Map<string, Scheme>;
              aliases: Map<string, AliasInfo>;
              letParams: TypeAt[];
              variants: Map<string, VariantInfo>;
            };
            loaded: Loaded;
            keys: Map<string, string[]>;
            published: Published;
          }) => emitJs(m, opts),
          checked.mods,
        ),
      ) as Result<{ path: string; js: string }[], MErr[]>)
    : (Err(checked.errors) as Result<{ path: string; js: string }[], MErr[]>);
};
/**
 * compileGraphWith : [Loaded] -> Opts -> Result [ModuleOutput] [MErr]
 * The JS of every module, or every error of the graph.
 */
export const compileGraphWith: _Curry<
  [graph: Loaded[], opts: Opts],
  Result<{ path: string; js: string }[], MErr[]>
> = _curry(2, compileGraphWith$);
export const compileGraph: (graph: Loaded[]) => Result<{ path: string; js: string }[], MErr[]> = (
  graph: Loaded[],
) => compileGraphWith$(graph, defaultOpts);
const buildModulesWith$ = (
  entry: string,
  opts: Opts,
): Result<{ path: string; js: string }[], MErr[]> => {
  const $match = loadGraphWith(entry, opts.plugins);
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Err([e]) as Result<{ path: string; js: string }[], MErr[]>;
    }
    case "Ok": {
      const { value: graph } = $match;
      return compileGraphWith$(graph, opts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * buildModulesWith : string -> Opts -> Result [ModuleOutput] [MErr]
 */
export const buildModulesWith: _Curry<
  [entry: string, opts: Opts],
  Result<{ path: string; js: string }[], MErr[]>
> = _curry(2, buildModulesWith$);
export const buildModules: (entry: string) => Result<{ path: string; js: string }[], MErr[]> = (
  entry: string,
) => buildModulesWith$(entry, defaultOpts);
const buildModulesTsWith$ = (
  entry: string,
  runtimeImport: string,
  opts: Opts,
): Result<{ path: string; js: string }[], MErr[]> => {
  const $match = loadGraphWith(entry, opts.plugins);
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Err([e]) as Result<{ path: string; js: string }[], MErr[]>;
    }
    case "Ok": {
      const { value: graph } = $match;
      const checked: {
        errors: MErr[];
        mods: {
          loaded: Loaded;
          imports: ModuleImports;
          keys: Map<string, string[]>;
          program: {
            env: Map<string, Scheme>;
            types: TypeAt[];
            stmts: Stmt[];
            aliases: Map<string, AliasInfo>;
            letParams: TypeAt[];
            variants: Map<string, VariantInfo>;
          };
          published: Published;
        }[];
      } = checkGraph(graph, { ...opts, strictEntry: false });
      return length(checked.errors) === 0
        ? (Ok(emitTsGraph(checked.mods, runtimeImport, opts)) as Result<
            { path: string; js: string }[],
            MErr[]
          >)
        : (Err(checked.errors) as Result<{ path: string; js: string }[], MErr[]>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * buildModulesTsWith : string -> string -> Opts -> Result [ModuleOutput] [MErr]
 * The typed TypeScript of every module and its extern sidecars. The entry's own
 * `"use open"` counts here, so `strictEntry` is off.
 */
export const buildModulesTsWith: _Curry<
  [entry: string, runtimeImport: string, opts: Opts],
  Result<{ path: string; js: string }[], MErr[]>
> = _curry(3, buildModulesTsWith$);
const buildModulesTs$ = (
  entry: string,
  runtimeImport: string,
): Result<{ path: string; js: string }[], MErr[]> =>
  buildModulesTsWith$(entry, runtimeImport, defaultOpts);
export const buildModulesTs: _Curry<
  [entry: string, runtimeImport: string],
  Result<{ path: string; js: string }[], MErr[]>
> = _curry(2, buildModulesTs$);
const emitDtsForFileWith$ = (
  entry: string,
  runtimeImport: string,
  opts: Opts,
): Result<string, MErr> =>
  _Result_flatMap(
    (graph: Loaded[]) =>
      _Result_flatMap(
        (typed: {
          scope: Map<string, Published>;
          mods: {
            loaded: Loaded;
            imports: ModuleImports;
            keys: Map<string, string[]>;
            program: {
              env: Map<string, Scheme>;
              types: TypeAt[];
              stmts: Stmt[];
              aliases: Map<string, AliasInfo>;
              letParams: TypeAt[];
              variants: Map<string, VariantInfo>;
            };
            published: Published;
          }[];
        }) =>
          ((aliases: Map<string, AliasInfo>) =>
            Ok(
              _Option_mapOr(
                "",
                (m: {
                  program: {
                    stmts: Stmt[];
                    env: Map<string, Scheme>;
                    types: TypeAt[];
                    aliases: Map<string, AliasInfo>;
                    letParams: TypeAt[];
                    variants: Map<string, VariantInfo>;
                  };
                  imports: ModuleImports;
                  loaded: Loaded;
                  keys: Map<string, string[]>;
                  published: Published;
                }) => {
                  const stmts: Stmt[] = withInferredTypes(
                    m.program.stmts,
                    m.imports.quals,
                    m.imports.named,
                  );
                  return emitDtsFromTypedWith(
                    stmts,
                    m.program.env,
                    aliases,
                    qualifierMapOf(stmts, m.imports.quals, m.imports.named),
                    runtimeImport,
                    opts.docs,
                    dtsHooksFor(opts.plugins),
                    bindingHooksFor(opts.plugins),
                    withPluginTypes(opts.plugins, typeNamesOf(typed.mods), opts.dtsTypeNames),
                  );
                },
                _Array_get(length(typed.mods) - 1, typed.mods),
              ),
            ) as Result<string, MErr>)(
            reduce(
              _curry(
                2,
                (
                  acc: Map<string, AliasInfo>,
                  m: {
                    program: {
                      aliases: Map<string, AliasInfo>;
                      env: Map<string, Scheme>;
                      types: TypeAt[];
                      stmts: Stmt[];
                      letParams: TypeAt[];
                      variants: Map<string, VariantInfo>;
                    };
                    loaded: Loaded;
                    imports: ModuleImports;
                    keys: Map<string, string[]>;
                    published: Published;
                  },
                ) => mergeMap(m.program.aliases, acc),
              ),
              new Map<string, AliasInfo>(),
              typed.mods,
            ),
          ),
        typeGraphFrom(new Map<string, Published>(), graph, opts),
      ),
    loadGraphWith(entry, opts.plugins),
  );
/**
 * emitDtsForFileWith : string -> string -> Opts -> Result string MErr
 * The `.d.ts` of one file, typed through its own graph so `Alias.T` resolves
 * (ADR 0046). The dependencies' aliases stay in scope, or an imported record type
 * prints inline.
 */
export const emitDtsForFileWith: _Curry<
  [entry: string, runtimeImport: string, opts: Opts],
  Result<string, MErr>
> = _curry(3, emitDtsForFileWith$);
const buildWasmWith$ = (entry: string, opts: Opts): Result<number[], MErr[]> => {
  const $match = loadGraphWith(entry, opts.plugins);
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Err([e]) as Result<number[], MErr[]>;
    }
    case "Ok": {
      const { value: graph } = $match;
      return _Result_map(
        (b: { bytes: number[]; cache: WasmCache; fresh: string[] }) => b.bytes,
        compileGraphWasmCached(freshWasmCache(), graph, opts),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * buildWasmWith : string -> Opts -> Result [number] [MErr]
 * The graph as one wasm module (ADR 0177).
 */
export const buildWasmWith: _Curry<[entry: string, opts: Opts], Result<number[], MErr[]>> = _curry(
  2,
  buildWasmWith$,
);
const buildGlslWith$ = (entry: string, name: string, opts: Opts): Result<string, MErr[]> => {
  const $match = loadGraphWith(entry, opts.plugins);
  switch ($match._tag) {
    case "Err": {
      const { error: e } = $match;
      return Err([e]) as Result<string, MErr[]>;
    }
    case "Ok": {
      const { value: graph } = $match;
      return compileGraphGlsl(GlslFragment as GlslStage, graph, name, opts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * buildGlslWith : string -> string -> Opts -> Result string [MErr]
 * The fragment shader of the function `name` in the entry file, as GLSL ES 3.00
 * (ADR 0282).
 */
export const buildGlslWith: _Curry<
  [entry: string, name: string, opts: Opts],
  Result<string, MErr[]>
> = _curry(3, buildGlslWith$);
