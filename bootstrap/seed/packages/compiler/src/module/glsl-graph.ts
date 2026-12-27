import type { Stmt } from "../ast/ast";
import type { TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { ModuleImports } from "../infer/initial-env";
import type { Opts } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { GlslErr } from "../glsl/glsl-state";
import type { GlslSource, GlslStage } from "../glsl/glsl";
import type { Published } from "./type-module";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  _Array_get,
  _Result_mapErr,
  _curry,
  _tuple,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Compile from "../compile/compile";
import { glslShader } from "../glsl/glsl";
import * as Glsl from "../glsl/glsl";
import { checkGraph } from "./check-graph";
import * as Load from "./load";
import { atPath } from "./load";
import { sourceOf } from "./shaders";
const compileGraphGlsl$ = (
  stage: GlslStage,
  graph: Loaded[],
  name: string,
  opts: Opts,
): Result<string, MErr[]> => {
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
        namespaces: Map<string, Map<string, Scheme>>;
      };
      published: Published;
    }[];
  } = checkGraph(graph, opts);
  const $match = _tuple(checked.errors, _Array_get(length(graph) - 1, graph));
  if ($match[0].length === 0 && $match[1]._tag === "Some") {
    const [, { value: entry }] = $match as [
      [MErr[], Option<Loaded>][0],
      Extract<[MErr[], Option<Loaded>][1], { _tag: "Some" }>,
    ];
    return _Result_mapErr(
      (errs: GlslErr[]) => map((e: GlslErr) => atPath("check", e.path, e), errs),
      (($··pipe: GlslSource[]) => glslShader(stage, $··pipe, entry.path, name))(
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
              namespaces: Map<string, Map<string, Scheme>>;
            };
          }) => sourceOf(m.published.code),
          checked.mods,
        ),
      ),
    );
  }
  {
    const [errors] = $match;
    return Err(errors) as Result<string, MErr[]>;
  }
};
/**
 * compileGraphGlsl : GlslStage -> [Loaded] -> string -> Opts -> Result string [MErr]
 * The shader of the function `name` in the last module of the graph.
 */
export const compileGraphGlsl: _Curry<
  [stage: GlslStage, graph: Loaded[], name: string, opts: Opts],
  Result<string, MErr[]>
> = _curry(4, compileGraphGlsl$);
