import type { Stmt } from "../ast/ast";
import type { TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { ModuleImports } from "../infer/initial-env";
import type { Opts } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { Published } from "./type-module";

/**
 * What the checked modules published and every error so far. A host keeps one
 * per module, and builds the state below an entry from them (ADR 0111).
 */
export type RecoveryGraphState = { scope: Map<string, Published>; errors: MErr[] };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  _Array_dedupe,
  _Map_set,
  _Option_mapOr,
  _curry,
  _pushAll,
  concat,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Compile from "../compile/compile";
import { openMode } from "../compile/compile";
import * as Load from "./load";
import { atPath } from "./load";
import * as TypeModule from "./type-module";
import { mergeMap, onlyAt, typeModule } from "./type-module";

const openFor = (loaded: Loaded, isEntry: boolean, opts: Opts): boolean =>
  isEntry && opts.strictEntry ? opts.open : openMode(loaded.src, loaded.stmts, opts.open);
const checkModule = (
  scope: Map<string, Published>,
  loaded: Loaded,
  isEntry: boolean,
  opts: Opts,
): {
  errors: MErr[];
  typed: Option<{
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
  }>;
} => {
  const r: {
    errors: MErr[];
    typed: Option<{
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
    }>;
  } = typeModule(scope, loaded, openFor(loaded, isEntry, opts), opts);
  const $match = r.typed;
  switch ($match._tag) {
    case "None": {
      return r;
    }
    case "Some": {
      const { value: m } = $match;
      const $match$ = Compile.callerOpErrors(loaded.stmts, m.program.types, opts);
      if ($match$.length === 0) {
        return r;
      }
      {
        const es = $match$;
        return {
          errors: concat(
            r.errors,
            map((e: MErr) => atPath("type", loaded.path, e), es),
          ),
          typed: None as Option<{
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
          }>,
        };
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const publish: <A>(
  typed: Option<{ published: Published } & A>,
  path: string,
  scope: Map<string, Published>,
) => Map<string, Published> = _curry(
  3,
  <A>(typed: Option<{ published: Published } & A>, path: string, scope: Map<string, Published>) => {
    const $match = typed;
    switch ($match._tag) {
      case "Some": {
        const { value: m } = $match;
        return _Map_set(path, m.published, scope);
      }
      case "None": {
        return scope;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const checkGraph$ = (
  graph: Loaded[],
  opts: Opts,
): {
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
} => {
  const entry: number = length(graph) - 1;
  const start: RecoveryGraphState = freshRecoveryGraphState();
  const end_: {
    scope: Map<string, Published>;
    i: number;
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
    errors: MErr[];
  } = graph.reduce(
    (
      st: {
        scope: Map<string, Published>;
        i: number;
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
        errors: MErr[];
      },
      loaded: Loaded,
    ) => {
      const r: {
        errors: MErr[];
        typed: Option<{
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
        }>;
      } = checkModule(st.scope, loaded, st.i === entry, opts);
      return {
        i: st.i + 1,
        scope: publish(r.typed, loaded.path, st.scope),
        errors: concat(st.errors, r.errors),
        mods: _pushAll(
          st.mods,
          _Option_mapOr(
            [] as {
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
            }[],
            (m: {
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
            }) => [m],
            r.typed,
          ),
        ),
      };
    },
    {
      i: 0,
      scope: start.scope,
      errors: start.errors,
      mods: [] as {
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
      }[],
    },
  );
  return { errors: _Array_dedupe(end_.errors), mods: end_.mods };
};
/**
 * checkGraph : [Loaded] -> Opts -> { errors, mods }
 * Every error of a dependency-ordered graph, whose last module is the entry, and
 * its typed modules in order.
 */
export const checkGraph: _Curry<
  [graph: Loaded[], opts: Opts],
  {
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
  }
> = _curry(2, checkGraph$);
export const freshRecoveryGraphState: () => RecoveryGraphState = () => ({
  scope: new Map<string, Published>(),
  errors: [] as MErr[],
});
const recoverModuleWith$ = (
  state: RecoveryGraphState,
  loaded: Loaded,
  isEntry: boolean,
  opts: Opts,
): RecoveryGraphState => {
  const r: {
    errors: MErr[];
    typed: Option<{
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
    }>;
  } = checkModule(state.scope, loaded, isEntry, opts);
  return {
    scope: publish(r.typed, loaded.path, state.scope),
    errors: concat(state.errors, r.errors),
  };
};
/**
 * recoverModuleWith : RecoveryGraphState -> Loaded -> bool -> Opts -> RecoveryGraphState
 * Check one module on top of a state that already holds its dependencies.
 */
export const recoverModuleWith: _Curry<
  [state: RecoveryGraphState, loaded: Loaded, isEntry: boolean, opts: Opts],
  RecoveryGraphState
> = _curry(4, recoverModuleWith$);
const recoverySliceOf$ = (state: RecoveryGraphState, path: string): RecoveryGraphState => ({
  scope: onlyAt(path, state.scope),
  errors: [] as {
    end: number;
    help: Option<string>;
    kind: string;
    message: string;
    start: number;
    suggestions: { end: number; replaceWith: string; start: number; title: string }[];
  }[],
});
/**
 * recoverySliceOf : RecoveryGraphState -> string -> RecoveryGraphState
 * What `path` published into `state`, and no errors: the host keeps each
 * module's errors itself, as the suffix `recoverModuleWith` appended.
 */
export const recoverySliceOf: _Curry<
  [state: RecoveryGraphState, path: string],
  RecoveryGraphState
> = _curry(2, recoverySliceOf$);
const mergeRecoveryStates$ = (
  a: RecoveryGraphState,
  b: RecoveryGraphState,
): RecoveryGraphState => ({
  scope: mergeMap(b.scope, a.scope),
  errors: concat(a.errors, b.errors),
});
/**
 * `b`'s modules after `a`'s. Slices hold disjoint paths, so no entry is lost.
 */
export const mergeRecoveryStates: _Curry<
  [a: RecoveryGraphState, b: RecoveryGraphState],
  RecoveryGraphState
> = _curry(2, mergeRecoveryStates$);
