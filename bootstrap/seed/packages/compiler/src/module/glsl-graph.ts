import type { Stmt } from "../ast/ast";
import type { TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { ModuleImports } from "../infer/initial-env";
import type { Opts } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { GlslErr } from "../glsl/glsl-state";
import type { GlslSource } from "../glsl/glsl";
import type { Published } from "./type-module";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Some,
  _Array_get,
  _Result_mapErr,
  _curry,
  _tuple,
  length,
  map,
} from "@mochi/compiler/runtime";

import * as Compile from "../compile/compile";
import { glslShader } from "../glsl/glsl";
import { checkGraph } from "./check-graph";
import * as Load from "./load";
import { atPath } from "./load";
import { sourceOf } from "./shaders";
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
          _Result_mapErr(
            (errs: GlslErr[]) => map((e: GlslErr) => atPath("check", e.path, e), errs),
            (($pipe: GlslSource[]) => glslShader($pipe, entry.path, name))(
              map(
                (m: {
                  published: Published;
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
                }) => sourceOf(m.published.code),
                checked.mods,
              ),
            ),
          ))(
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
