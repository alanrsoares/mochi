import type { Stmt } from "../ast/ast";
import type { TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { ModuleImports } from "../infer/initial-env";
import type { Opts } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { Published } from "./type-module";
import type { GlslErr } from "../glsl/glsl-state";
import type { GlslSource } from "../glsl/glsl";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Some,
  _Array_get,
  _Map_fromEntries,
  _Result_mapErr,
  _curry,
  _keyOf,
  _tuple,
  length,
  map,
} from "@mochi/compiler/runtime";

import { gpuModule } from "../ast/externs";
import * as Compile from "../compile/compile";
import { glslShader } from "../glsl/glsl";
import { checkGraph } from "./check-graph";
import * as Load from "./load";
import { atPath, importPaths, resolveImport } from "./load";
const compileGraphGlsl$ = (graph: Loaded[], name: string, opts: Opts): Result<string, MErr[]> => {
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
  return ((_v) =>
    _v[0].length === 0 && _v[1]._tag === "Some"
      ? (([, { value: entry }]) =>
          ((gpu: string) =>
            _Result_mapErr(
              (errs: GlslErr[]) => map((e: GlslErr) => atPath("check", e.path, e), errs),
              (($pipe: GlslSource[]) => glslShader($pipe, entry.path, name))(
                map(
                  (m: {
                    loaded: Loaded;
                    program: {
                      aliases: Map<string, AliasInfo>;
                      types: TypeAt[];
                      stmts: Stmt[];
                      env: Map<string, Scheme>;
                      letParams: TypeAt[];
                      variants: Map<string, VariantInfo>;
                    };
                    imports: ModuleImports;
                    keys: Map<string, string[]>;
                    published: Published;
                  }) => ({
                    path: m.loaded.path,
                    gpu: m.loaded.path === gpu,
                    stmts: m.program.stmts,
                    types: m.program.types,
                    aliases: m.program.aliases,
                    imports: _Map_fromEntries(importPaths(m.loaded.path, m.loaded.stmts)),
                  }),
                  checked.mods,
                ),
              ),
            ))(resolveImport(entry.path, gpuModule)))(
          _v as [
            [MErr[], Option<Loaded>][0],
            Extract<[MErr[], Option<Loaded>][1], { _tag: "Some" }>,
          ],
        )
      : (([errors]) => Err(errors) as Result<string, MErr[]>)(_v))(
    _tuple(checked.errors, _Array_get(length(graph) - 1, graph)),
  );
};
/**
 * compileGraphGlsl : [Loaded] -> string -> Opts -> Result string [MErr]
 * The fragment shader of the function `name` in the last module of the graph.
 */
export const compileGraphGlsl: _Curry<
  [graph: Loaded[], name: string, opts: Opts],
  Result<string, MErr[]>
> = _curry(3, compileGraphGlsl$);
