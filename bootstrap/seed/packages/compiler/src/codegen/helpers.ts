import type { Ctor, Stmt } from "../ast/ast";
import type { GCtx } from "./gen-ctx";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_concat,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_sort,
  _List_concat,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_diff,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_endsWith,
  _Str_join,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareKinds,
  _compareListError,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _distinct,
  _eqHash,
  _hashStr,
  _isLazyList,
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
  _setAdd,
  _tuple,
  add,
  compare,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import { redeclaredBuiltins } from "../ast/ctors";
import * as Gen from "./gen-ctx";
import { someOf } from "./pattern";
import { aliasedHelpers } from "./forms";
import { boundNames, moduleRefs, sourceRefs } from "./refs";
/**
 * `base`, or `base_2`, `base_3`, ... : the first no source binding and no
 * prelude helper uses. A `$` suffix would meet the raw twins (`f$`, ADR 0149).
 */
const freshName: <A>(
  taken: Set<string>,
  jsDefs: Map<string, A>,
  base: string,
  k: number,
) => string = _curry(
  4,
  <A>(taken: Set<string>, jsDefs: Map<string, A>, base: string, k: number) => {
    while (true) {
      {
        const n: string = k === 1 ? base : `${base}_${show(k)}`;
        if (_Set_has(n, taken) || _Map_has(n, jsDefs)) {
          const $recur0 = taken;
          const $recur1 = jsDefs;
          const $recur2 = base;
          const $recur3 = k + 1;
          taken = $recur0;
          jsDefs = $recur1;
          base = $recur2;
          k = $recur3;
          continue;
        } else {
          return n;
        }
      }
    }
  },
);
/**
 * Each prelude helper the module binds or reaches through a binding, with
 * the alias an operator call uses for it. An inlined helper that calls a
 * bound name (`_Map_fromEntries` -> `eq`) would call the binding, so it gets
 * a self-contained alias too. `taken` is every name the source binds or
 * reads: an open module may read a free host global spelled like an alias.
 * `caller` is the JS backend with `runtime: false`, where the alias reads the
 * caller's helper at the top of the module: a top-level binding of the same
 * name would shadow it there, so that name gets no alias. The caller's
 * helpers are not inlined, so only a direct binding counts there.
 */
const noOpAliases: Map<string, string> = new Map<string, string>();
const opAliasMap: <A>(
  userNames: Set<string>,
  taken: Set<string>,
  topNames: Set<string>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
  caller: boolean,
) => Map<string, string> = _curry(
  6,
  <A>(
    userNames: Set<string>,
    taken: Set<string>,
    topNames: Set<string>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
    caller: boolean,
  ) => {
    const bound: string[] = filter((n: string) => _Map_has(n, jsDefs), _Set_toArray(userNames));
    const reaches: (a: string) => boolean = (n: string) =>
      caller
        ? _Set_has(n, userNames)
        : someOf(
            (d: string) => _Set_has(d, userNames),
            _Set_toArray(closeRefsFrom([n], 0, _Set_fromArray([n]), runtimeDeps)),
          );
    return length(bound) === 0
      ? noOpAliases
      : reduce(
          _curry(2, (m: Map<string, string>, n: string) =>
            reaches(n) && !(caller && _Set_has(n, topNames))
              ? _Map_set(n, freshName(taken, jsDefs, `_op_${n}`, 1), m)
              : m,
          ),
          noOpAliases,
          _Map_keys(jsDefs),
        );
  },
);
const addDepsFrom: <A>(deps: A[], j: number, refs: Set<A>, queue: A[]) => [Set<A>, A[]] = _curry(
  4,
  <A>(deps: A[], j: number, refs: Set<A>, queue: A[]) => {
    while (true) {
      if (Number.isInteger(j) && j >= 0 && j < deps.length) {
        {
          const $loopMatch = deps[j];
          {
            const d = $loopMatch;
            if (_Set_has(d, refs)) {
              const $recur0 = deps;
              const $recur1 = j + 1;
              const $recur2 = refs;
              const $recur3 = queue;
              deps = $recur0;
              j = $recur1;
              refs = $recur2;
              queue = $recur3;
              continue;
            } else {
              const $recur0 = deps;
              const $recur1 = j + 1;
              const $recur2 = _Set_add(d, refs);
              const $recur3 = _Array_append(d, queue);
              deps = $recur0;
              j = $recur1;
              refs = $recur2;
              queue = $recur3;
              continue;
            }
          }
        }
      } else {
        return _tuple(refs, queue);
      }
    }
  },
);
const closeRefsFrom: <A>(queue: A[], i: number, refs: Set<A>, runtimeDeps: Map<A, A[]>) => Set<A> =
  _curry(4, <A>(queue: A[], i: number, refs: Set<A>, runtimeDeps: Map<A, A[]>) => {
    const $match = _Array_get(i, queue);
    switch ($match._tag) {
      case "None": {
        return refs;
      }
      case "Some": {
        const { value: r } = $match;
        const deps = _Option_unwrapOr([] as A[], _Map_get(r, runtimeDeps));
        const [refs2, queue2] = addDepsFrom(deps, 0, refs, queue);
        return closeRefsFrom(queue2, i + 1, refs2, runtimeDeps);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
/**
 * The runtime helper names a program actually references, transitively closed
 * over `runtimeDeps` and minus anything the program binds itself. The JS
 * backend inlines their defs (`preludePreamble`); the TS backend imports them
 * from the typed runtime instead (ADR 0026 / 0075), so both start here.
 */
const runtimeRefNames: <A>(
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => string[] = _curry(
  4,
  <A>(ctx: GCtx, stmts: Stmt[], jsDefs: Map<string, A>, runtimeDeps: Map<string, string[]>) => {
    const bound: Set<string> = boundNames(ctx.valueRefs, stmts);
    const refs0: Set<string> = _Set_diff(moduleRefs(ctx, stmts), bound);
    const refs: Set<string> = closeRefsFrom(_Set_toArray(refs0), 0, refs0, runtimeDeps);
    return filter((n: string) => _Set_has(n, refs) && !_Set_has(n, bound), _Map_keys(jsDefs));
  },
);
const ownBuiltinCtors: (stmts: Stmt[]) => string[] = (stmts: Stmt[]) =>
  _Array_flatMap(
    (bt: { ctors: Ctor[]; name: string; params: string[] }) => map((c: Ctor) => c.name, bt.ctors),
    redeclaredBuiltins(stmts),
  );
/**
 * The names of `refs` that the module binds, so an inlined helper that reads
 * one would read the module's.
 */
const hiddenRefs = (ctx: GCtx, stmts: Stmt[], refs: Set<string>): string[] => {
  const bound: Set<string> = boundNames(ctx.valueRefs, stmts);
  const own: string[] = ownBuiltinCtors(stmts);
  return filter(
    (n: string) => _Set_has(n, bound) && !_Array_contains(n, own),
    _Array_sort(_Set_toArray(refs)),
  );
};
/**
 * The definitions of `refs` in a scope of their own, which `result` leaves. A
 * name in `hidden` means the prelude's there, or the host's.
 */
const scopedDefs = (
  refs: Set<string>,
  hidden: string[],
  jsDefs: Map<string, string>,
  result: string,
): string => {
  const globals: string[] = filter((n: string) => !_Map_has(n, jsDefs), hidden);
  const host: string =
    length(globals) === 0
      ? ""
      : `const { ${_Str_join(", ", globals)} } = globalThis;
`;
  const defs: string[] = map(
    (n: string) => _Map_getOr("", n, jsDefs),
    filter((n: string) => _Set_has(n, refs), _Map_keys(jsDefs)),
  );
  return `(() => {
${host}${_Str_join("\n", defs)}
return ${result};
})();`;
};
const preludePreamble = (
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string => {
  const names: string[] = runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps);
  const refs: Set<string> = closeRefsFrom(names, 0, _Set_fromArray(names), runtimeDeps);
  const hidden: string[] = hiddenRefs(ctx, stmts, refs);
  const defs: string[] = map((n: string) => _Map_getOr("", n, jsDefs), names);
  if (length(defs) === 0) {
    return "";
  } else {
    if (length(hidden) === 0) {
      return `${_Str_join("\n", defs)}

`;
    } else {
      const list: string = `{ ${_Str_join(", ", names)} }`;
      const inner: Set<string> = _Set_fromArray(concat(names, hidden));
      return `const ${list} = ${scopedDefs(inner, hidden, jsDefs, list)}

`;
    }
  }
};
const opUses$ = (ctx: GCtx, stmts: Stmt[]): string[] =>
  _Array_sort(aliasedHelpers(moduleRefs(ctx, stmts)));
/**
 * The helpers an aliased operator call names, by their prelude name.
 */
export const opUses: _Curry<[ctx: GCtx, stmts: Stmt[]], string[]> = _curry(2, opUses$);
/**
 * An alias's definition for the JS backend. Self-contained: the helper and
 * everything it reaches are defined inside the closure, so neither a user
 * binding nor a name the preamble leaves out (a user `_curry`, `eq`) can
 * change what the alias does (ADR 0161). With `runtime: false` the helper is
 * the caller's, read once from the enclosing scope.
 */
const opAliasDef = (
  ctx: GCtx,
  stmts: Stmt[],
  useRuntime: boolean,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  base: string,
): string => {
  const alias: string = _Map_getOr(base, base, ctx.opAliases);
  if (useRuntime) {
    const refs: Set<string> = closeRefsFrom([base], 0, _Set_fromArray([base]), runtimeDeps);
    const hidden: string[] = hiddenRefs(ctx, stmts, refs);
    return `const ${alias} = ${scopedDefs(refs, hidden, jsDefs, base)}`;
  } else {
    return `const ${alias} = ${base};`;
  }
};
/**
 * `ctx` with its operator aliases. The alias names avoid every source binder
 * and every source reference, so a free host global keeps its meaning.
 */
export const withOpAliases: <A>(
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
  caller: boolean,
) => GCtx = _curry(
  5,
  <A>(
    ctx: GCtx,
    stmts: Stmt[],
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
    caller: boolean,
  ) => {
    const refs: Set<string> = sourceRefs({ ...ctx, opAliases: noOpAliases }, stmts);
    return {
      ...ctx,
      opAliases: opAliasMap(
        ctx.userNames,
        _Set_union(ctx.userNames, refs),
        boundNames(_Set_fromArray([] as string[]), stmts),
        jsDefs,
        runtimeDeps,
        caller,
      ),
    };
  },
);
const opAliasPreamble = (
  ctx: GCtx,
  stmts: Stmt[],
  useRuntime: boolean,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string => {
  const defs: string[] = ctx.preserveInfix
    ? ([] as string[])
    : map(
        (b: string) => opAliasDef(ctx, stmts, useRuntime, jsDefs, runtimeDeps, b),
        opUses$(ctx, stmts),
      );
  return length(defs) === 0
    ? ""
    : `${_Str_join("\n", defs)}

`;
};
const preamble$ = (
  ctx: GCtx,
  stmts: Stmt[],
  useRuntime: boolean,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string =>
  concat(
    useRuntime ? preludePreamble(ctx, stmts, jsDefs, runtimeDeps) : "",
    opAliasPreamble(ctx, stmts, useRuntime, jsDefs, runtimeDeps),
  );
/**
 * The JS backend's helper definitions, before the module's own code.
 */
export const preamble: _Curry<
  [
    ctx: GCtx,
    stmts: Stmt[],
    useRuntime: boolean,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
  ],
  string
> = _curry(5, preamble$);
/**
 * The TS backend's import names. `helper as alias` for each aliased operator
 * call: the import renames the runtime's own helper, so no module name can
 * reach it. The runtime module has no raw twins (ADR 0258).
 */
export const runtimeImports: <A>(
  ctx: GCtx,
  stmts: Stmt[],
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => string[] = _curry(
  4,
  <A>(ctx: GCtx, stmts: Stmt[], jsDefs: Map<string, A>, runtimeDeps: Map<string, string[]>) =>
    _Array_concat(
      filter(
        (n: string) => !_Str_endsWith("$", n),
        runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps),
      ),
      map((b: string) => `${b} as ${_Map_getOr(b, b, ctx.opAliases)}`, opUses$(ctx, stmts)),
    ),
);
