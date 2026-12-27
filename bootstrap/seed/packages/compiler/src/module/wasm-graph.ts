import type { Stmt } from "../ast/ast";
import type { SpanAt, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { MonoLib } from "../wasm/mono";
import type { Opts, WasmPrelude } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { Published } from "./type-module";
import type { LinkModule } from "../wasm/link";

/**
 * A module's place in the graph: its spans move by `base`, so they differ
 * from every other module's.
 */
export type WasmPlaced = { path: string; loaded: Loaded; base: number; size: number };
export type WasmPlacing = { base: number; placed: WasmPlaced[] };
export type WasmKept = {
  src: string;
  published: Published;
  deps: Map<string, string>;
  stmts: Stmt[];
  env: Map<string, Scheme>;
  typed: TypeAt[];
};
/**
 * The work a wasm graph build keeps for the next one (ADR 0233): the inferred
 * runtime and helpers (`prelude`), and each module's inference (`mods`, by path).
 * One cache serves one set of `Opts`.
 */
export type WasmCache = { prelude: Option<WasmPrelude>; mods: Map<string, WasmKept> };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_find,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_set,
  _Map_values,
  _Option_flatMap,
  _PMap,
  _PSet,
  _P_MIN,
  _Result_map,
  _Result_mapErr,
  _Str_length,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _own,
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
  _push,
  _setAdd,
  concat,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { shiftSpan, shiftStmt } from "../ast/shift";
import * as Compile from "../compile/compile";
import * as Schemes from "../infer/schemes";
import * as Types from "../infer/types";
import { linkModules, withoutUnused } from "../wasm/link";
import * as Load from "./load";
import { atPath, importPaths, placeless } from "./load";
import * as TypeModule from "./type-module";
import { typeStrict } from "./type-module";

const inPlaced: <A>(
  placed: WasmPlaced[],
  kind: string,
  e: { start: number; end: number; message: string } & A,
) => MErr = _curry(
  3,
  <A>(
    placed: WasmPlaced[],
    kind: string,
    e: { start: number; end: number; message: string } & A,
  ) => {
    const $match = _Array_find(
      (p: WasmPlaced) => p.base <= e.start && e.start <= p.base + p.size,
      placed,
    );
    switch ($match._tag) {
      case "Some": {
        const { value: p } = $match;
        return atPath(kind, p.path, {
          message: e.message,
          start: e.start - p.base,
          end: e.end - p.base,
        });
      }
      case "None": {
        return placeless(kind, e.message);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const placeAll: (graph: Loaded[]) => WasmPlaced[] = (graph: Loaded[]) =>
  ((st: WasmPlacing) => st.placed)(
    graph.reduce(
      (st: WasmPlacing, m: Loaded) => {
        const size: number = _Str_length(m.src);
        return {
          base: st.base + size + 1,
          placed: _push(st.placed, { path: m.path, loaded: m, base: st.base, size: size }),
        };
      },
      { base: 0, placed: [] as WasmPlaced[] },
    ),
  );

export const freshWasmCache: () => WasmCache = () => ({
  prelude: None as Option<WasmPrelude>,
  mods: new Map<string, WasmKept>(),
});
const atBase: <A, B, C, D, E>(
  k: { typed: ({ span: SpanAt } & D)[]; env: A; stmts: Stmt[]; deps: B } & E,
  path: C,
  base: number,
) => { path: C; deps: B; stmts: Stmt[]; env: A; typed: ({ span: SpanAt } & D)[] } = _curry(
  3,
  <A, B, C, D, E>(
    k: { typed: ({ span: SpanAt } & D)[]; env: A; stmts: Stmt[]; deps: B } & E,
    path: C,
    base: number,
  ) => ({
    path: path,
    deps: k.deps,
    stmts: base === 0 ? k.stmts : map((s: Stmt) => shiftStmt(s, base), k.stmts),
    env: k.env,
    typed:
      base === 0
        ? k.typed
        : map((t: { span: SpanAt } & D) => ({ ...t, span: shiftSpan(t.span, base) }), k.typed),
  }),
);
const inferPlaced = (
  placed: WasmPlaced[],
  cache: Map<string, WasmKept>,
  opts: Opts,
): Result<
  {
    fresh: string[];
    kept: Map<string, WasmKept>;
    mods: LinkModule[];
    scope: Map<string, Published>;
  },
  MErr
> =>
  reduce(
    _curry(
      2,
      (
        acc: Result<
          {
            fresh: string[];
            kept: Map<string, WasmKept>;
            mods: LinkModule[];
            scope: Map<string, Published>;
          },
          MErr
        >,
        p: WasmPlaced,
      ) => {
        const $match = acc;
        switch ($match._tag) {
          case "Err": {
            return acc;
          }
          case "Ok": {
            const { value: st } = $match;
            const deps: Map<string, string> = _Map_fromEntries(importPaths(p.path, p.loaded.stmts));
            const same: (a: WasmKept) => boolean = (k) =>
              k.src === p.loaded.src &&
              0 === length(filter((d: string) => _Array_contains(d, st.fresh), _Map_values(deps)));
            const $match$ = _Option_flatMap(
              (k: WasmKept) =>
                same(k) ? (Some(k) as Option<WasmKept>) : (None as Option<WasmKept>),
              _Map_get(p.path, cache),
            );
            switch ($match$._tag) {
              case "Some": {
                const { value: k } = $match$;
                return Ok({
                  scope: _Map_set(p.path, k.published, st.scope),
                  mods: concat(st.mods, [atBase(k, p.path, p.base)]),
                  kept: _Map_set(p.path, k, st.kept),
                  fresh: st.fresh,
                }) as Result<
                  {
                    scope: Map<string, Published>;
                    mods: LinkModule[];
                    kept: Map<string, WasmKept>;
                    fresh: string[];
                  },
                  MErr
                >;
              }
              case "None": {
                const $match$$ = typeStrict(st.scope, p.loaded, opts);
                switch ($match$$._tag) {
                  case "Err": {
                    const { error: e } = $match$$;
                    return Err(e) as Result<
                      {
                        scope: Map<string, Published>;
                        mods: LinkModule[];
                        kept: Map<string, WasmKept>;
                        fresh: string[];
                      },
                      MErr
                    >;
                  }
                  case "Ok": {
                    const { value: m } = $match$$;
                    const k: WasmKept = {
                      src: p.loaded.src,
                      published: m.published,
                      deps: deps,
                      stmts: m.program.stmts,
                      env: m.program.env,
                      typed: m.program.types,
                    };
                    return Ok({
                      scope: _Map_set(p.path, m.published, st.scope),
                      mods: concat(st.mods, [atBase(k, p.path, p.base)]),
                      kept: _Map_set(p.path, k, st.kept),
                      fresh: concat(st.fresh, [p.path]),
                    }) as Result<
                      {
                        scope: Map<string, Published>;
                        mods: LinkModule[];
                        kept: Map<string, WasmKept>;
                        fresh: string[];
                      },
                      MErr
                    >;
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
    ),
    Ok({
      scope: new Map<string, Published>(),
      mods: [] as LinkModule[],
      kept: new Map<string, WasmKept>(),
      fresh: [] as string[],
    }) as Result<
      {
        scope: Map<string, Published>;
        mods: LinkModule[];
        kept: Map<string, WasmKept>;
        fresh: string[];
      },
      MErr
    >,
    placed,
  );
const keptPrelude: (cache: WasmCache) => Result<WasmPrelude, MErr[]> = (cache: WasmCache) => {
  const $match = cache.prelude;
  switch ($match._tag) {
    case "Some": {
      const { value: pre } = $match;
      return Ok(pre) as Result<WasmPrelude, MErr[]>;
    }
    case "None": {
      return Compile.wasmPrelude();
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const compileGraphWasmCached$ = (
  cache: WasmCache,
  graph: Loaded[],
  opts: Opts,
): Result<{ bytes: number[]; cache: WasmCache; fresh: string[] }, MErr[]> => {
  const placed: WasmPlaced[] = placeAll(graph);
  const $match = keptPrelude(cache);
  switch ($match._tag) {
    case "Err": {
      const { error: es } = $match;
      return Err(map((e: MErr) => inPlaced(placed, e.kind, e), es)) as Result<
        { bytes: number[]; cache: WasmCache; fresh: string[] },
        MErr[]
      >;
    }
    case "Ok": {
      const { value: pre } = $match;
      const $match$ = inferPlaced(placed, cache.mods, opts);
      switch ($match$._tag) {
        case "Err": {
          const { error: e } = $match$;
          return Err([e]) as Result<{ bytes: number[]; cache: WasmCache; fresh: string[] }, MErr[]>;
        }
        case "Ok": {
          const { value: st } = $match$;
          const $match$$ = linkModules(st.mods);
          switch ($match$$._tag) {
            case "Err": {
              const { error: es } = $match$$;
              return Err(map((e: HookErr) => inPlaced(placed, "check", e), es)) as Result<
                { bytes: number[]; cache: WasmCache; fresh: string[] },
                MErr[]
              >;
            }
            case "Ok": {
              const { value: all } = $match$$;
              const linked: MonoLib = withoutUnused(all);
              return _Result_mapErr(
                (es: MErr[]) => map((e: MErr) => inPlaced(placed, e.kind, e), es),
                _Result_map(
                  (bytes: number[]) => ({
                    bytes: bytes,
                    cache: { prelude: Some(pre) as Option<WasmPrelude>, mods: st.kept },
                    fresh: st.fresh,
                  }),
                  Compile.emitWasmWith(pre, linked.stmts, linked.env, linked.typed),
                ),
              );
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * compileGraphWasmCached : WasmCache -> [Loaded] -> Opts -> Result WasmBuilt [MErr]
 * The dependency-ordered graph as wasm bytes, reusing what `cache` kept. Only the
 * entry's exports are the module's exports. `fresh` lists the modules inferred
 * again; the returned cache serves the next build.
 */
export const compileGraphWasmCached: _Curry<
  [cache: WasmCache, graph: Loaded[], opts: Opts],
  Result<{ bytes: number[]; cache: WasmCache; fresh: string[] }, MErr[]>
> = _curry(3, compileGraphWasmCached$);
