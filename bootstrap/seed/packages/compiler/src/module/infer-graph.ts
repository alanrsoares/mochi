import type { Stmt, TypeExpr } from "../ast/ast";
import type { BinderSym, SpanAt, Ty, TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { ModuleImports } from "../infer/initial-env";
import type { Opts } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { Published } from "./type-module";

export type TypedSpan = { span: SpanAt; ty: Ty; display: string; sym: Option<BinderSym> };
export type InferOutput = {
  path: string;
  types: TypedSpan[];
  aliases: Map<string, AliasInfo>;
  imports: Map<string, Scheme>;
  quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
};
/**
 * What the inferred modules published, the aliases they declared, and their
 * typed outputs. A host keeps one per module (ADR 0111).
 */
export type InferGraphState = {
  scope: Map<string, Published>;
  aliases: Map<string, AliasInfo>;
  outputs: InferOutput[];
};

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Ok,
  _Array_append,
  _Result_flatMap,
  _Result_map,
  _curry,
  concat,
  filter,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Compile from "../compile/compile";
import * as Schemes from "../infer/schemes";
import { widenLits } from "../infer/schemes";
import * as TypeScope from "../infer/type-scope";
import * as Types from "../infer/types";
import { showType } from "../infer/types";
import * as TypeModule from "./type-module";
import { mergeMap, onlyAt, typeGraphFrom } from "./type-module";

const outputOf: <G, H, I, J, K>(
  m: {
    imports: {
      quals: Map<
        string,
        {
          aliases: Map<
            string,
            {
              expr: Option<TypeExpr>;
              fields: {
                fieldType: TypeExpr;
                name: string;
                nameSpan: { end: number; start: number };
                optional: boolean;
                spread: boolean;
              }[];
              params: string[];
            }
          >;
          types: Set<string>;
        }
      >;
      values: Map<
        string,
        {
          eq: number[];
          eqRows: number[];
          gpu: boolean;
          ord: number[];
          ordRows: number[];
          rvars: number[];
          ty: Ty;
          vars: number[];
        }
      >;
    } & G;
    program: {
      types: ({
        sym: Option<{ doc: Option<string>; kind: string; name: string }>;
        ty: Ty;
        span: { end: number; start: number };
      } & H)[];
    } & I;
    loaded: { path: string } & J;
  } & K,
  aliases: Map<
    string,
    {
      expr: Option<TypeExpr>;
      fields: {
        fieldType: TypeExpr;
        name: string;
        nameSpan: { end: number; start: number };
        optional: boolean;
        spread: boolean;
      }[];
      params: string[];
    }
  >,
) => InferOutput = _curry(
  2,
  <G, H, I, J, K>(
    m: {
      imports: {
        quals: Map<
          string,
          {
            aliases: Map<
              string,
              {
                expr: Option<TypeExpr>;
                fields: {
                  fieldType: TypeExpr;
                  name: string;
                  nameSpan: { end: number; start: number };
                  optional: boolean;
                  spread: boolean;
                }[];
                params: string[];
              }
            >;
            types: Set<string>;
          }
        >;
        values: Map<
          string,
          {
            eq: number[];
            eqRows: number[];
            gpu: boolean;
            ord: number[];
            ordRows: number[];
            rvars: number[];
            ty: Ty;
            vars: number[];
          }
        >;
      } & G;
      program: {
        types: ({
          sym: Option<{ doc: Option<string>; kind: string; name: string }>;
          ty: Ty;
          span: { end: number; start: number };
        } & H)[];
      } & I;
      loaded: { path: string } & J;
    } & K,
    aliases: Map<
      string,
      {
        expr: Option<TypeExpr>;
        fields: {
          fieldType: TypeExpr;
          name: string;
          nameSpan: { end: number; start: number };
          optional: boolean;
          spread: boolean;
        }[];
        params: string[];
      }
    >,
  ) => ({
    path: m.loaded.path,
    types: map(
      (
        hit: {
          sym: Option<{ doc: Option<string>; kind: string; name: string }>;
          ty: Ty;
          span: { end: number; start: number };
        } & H,
      ) => ({ span: hit.span, ty: hit.ty, display: showType(widenLits(hit.ty)), sym: hit.sym }),
      m.program.types,
    ),
    aliases: aliases,
    imports: m.imports.values,
    quals: m.imports.quals,
  }),
);

export const freshInferGraphState: () => InferGraphState = () => ({
  scope: new Map<string, Published>(),
  aliases: new Map<string, AliasInfo>(),
  outputs: [] as InferOutput[],
});
const inferGraphTypesFromWith$ = (
  state: InferGraphState,
  graph: Loaded[],
  opts: Opts,
): Result<InferGraphState, MErr> =>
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
          namespaces: Map<string, Map<string, Scheme>>;
        };
        published: Published;
      }[];
    }) =>
      Ok(
        reduce(
          _curry(
            2,
            (
              st: InferGraphState,
              m: {
                program: {
                  aliases: Map<string, AliasInfo>;
                  types: TypeAt[];
                  env: Map<string, Scheme>;
                  stmts: Stmt[];
                  letParams: TypeAt[];
                  variants: Map<string, VariantInfo>;
                  namespaces: Map<string, Map<string, Scheme>>;
                };
                imports: ModuleImports;
                loaded: Loaded;
                keys: Map<string, string[]>;
                published: Published;
              },
            ) => {
              const aliases: Map<string, AliasInfo> = mergeMap(m.program.aliases, st.aliases);
              return {
                scope: st.scope,
                aliases: aliases,
                outputs: _Array_append(outputOf(m, aliases), st.outputs),
              };
            },
          ),
          { scope: typed.scope, aliases: state.aliases, outputs: state.outputs },
          typed.mods,
        ),
      ) as Result<InferGraphState, MErr>,
    typeGraphFrom(state.scope, graph, opts),
  );
/**
 * inferGraphTypesFromWith : InferGraphState -> [Loaded] -> Opts -> Result InferGraphState MErr
 * Advance a state by a dependency-ordered graph. The host can keep a state at a
 * shared prefix and infer only the rest.
 */
export const inferGraphTypesFromWith: _Curry<
  [state: InferGraphState, graph: Loaded[], opts: Opts],
  Result<InferGraphState, MErr>
> = _curry(3, inferGraphTypesFromWith$);
const inferSliceOf$ = (state: InferGraphState, path: string): InferGraphState => ({
  scope: onlyAt(path, state.scope),
  aliases: state.aliases,
  outputs: filter((o: InferOutput) => o.path === path, state.outputs),
});
/**
 * inferSliceOf : InferGraphState -> string -> InferGraphState
 * What `path` added to `state`. `aliases` is the whole accumulated scope, which
 * merging leaves unchanged.
 */
export const inferSliceOf: _Curry<[state: InferGraphState, path: string], InferGraphState> = _curry(
  2,
  inferSliceOf$,
);
const mergeInferStates$ = (a: InferGraphState, b: InferGraphState): InferGraphState => ({
  scope: mergeMap(b.scope, a.scope),
  aliases: mergeMap(b.aliases, a.aliases),
  outputs: concat(a.outputs, b.outputs),
});
/**
 * `b`'s modules after `a`'s.
 */
export const mergeInferStates: _Curry<[a: InferGraphState, b: InferGraphState], InferGraphState> =
  _curry(2, mergeInferStates$);
const inferGraphTypesWith$ = (graph: Loaded[], opts: Opts): Result<InferOutput[], MErr> =>
  _Result_map(
    (st: InferGraphState) => st.outputs,
    inferGraphTypesFromWith$(freshInferGraphState(), graph, opts),
  );
/**
 * inferGraphTypesWith : [Loaded] -> Opts -> Result [Output] MErr
 * The typed output of every module, or the first error.
 */
export const inferGraphTypesWith: _Curry<
  [graph: Loaded[], opts: Opts],
  Result<InferOutput[], MErr>
> = _curry(2, inferGraphTypesWith$);
