import type { LocTok } from "../lexer/lexer";
import type { Ctor, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { HookTok } from "../extensions/plugin";
import type { Opts } from "../compile/compile";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_flatMap,
  _Array_get,
  _Array_sort,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_exists,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_codeAt,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_split,
  _Str_startsWith,
  _Str_trim,
  _built,
  _curry,
  _push,
  _tuple,
  concat,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinTypeDecls } from "../ast/ctors";
import { hostArity } from "../ast/externs";
import { aliasNamesFrom, aliasShapes } from "../codegen/ts-aliases";
import { externModuleDts } from "../codegen/ts-externs";
import { qualifyTy } from "../dts/ts-types";
import { declaredTypeNames, localBinderNames } from "../ast/names";
import { arityTable } from "../codegen/codegen";
import { bindingRender } from "../codegen/ts-bindings";
import { emitTsModule } from "../codegen/typescript";
import * as Compile from "../compile/compile";
import { bindingHooksFor, withPluginTypes } from "../extensions/extensions";
import * as Schemes from "../infer/schemes";
import { importedTypes, noQuals, scopeAliases } from "../infer/type-scope";
import { resolveImport } from "./load";
import { mergeMap, withoutTypeImports } from "./type-module";
import { relSpec as $relSpec } from "./host.mjs";
const relSpec: _Curry<[a: string, b: string], string> = _curry(2, $relSpec);
import { externDtsPath as $externDtsPath } from "./host.mjs";
const externDtsPath: _Curry<[a: string, b: string], string> = _curry(2, $externDtsPath);
const isIdentChar: (c: string) => boolean = (c: string) => {
  const $match = _Str_codeAt(0, c);
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: n } = $match;
      return (
        (n >= 48 && n <= 57) ||
        (n >= 65 && n <= 90) ||
        (n >= 97 && n <= 122) ||
        n === 95 ||
        n === 36
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const endsAtBoundary: (part: string) => boolean = (part: string) =>
  _Str_length(part) === 0
    ? true
    : !isIdentChar(_Option_unwrapOr("", _Str_get(_Str_length(part) - 1, part)));
const startsAtBoundary: (part: string) => boolean = (part: string) =>
  _Str_length(part) === 0 ? true : !isIdentChar(_Option_unwrapOr("", _Str_get(0, part)));
const occursAsWordFrom = (parts: string[], i: number): boolean => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < parts.length) {
      {
        const $loopMatch = parts[i];
        {
          const after = $loopMatch;
          if (
            _Option_mapOr(false, endsAtBoundary, _Array_get(i - 1, parts)) &&
            startsAtBoundary(after)
          ) {
            return true;
          } else {
            const $recur0 = parts;
            const $recur1 = i + 1;
            parts = $recur0;
            i = $recur1;
            continue;
          }
        }
      }
    } else {
      return false;
    }
  }
};
const occursAsWord = (name: string, text: string): boolean =>
  occursAsWordFrom(_Str_split(name, text), 1);
const importedBinding: (spec: string) => string = (spec: string) => {
  const parts: string[] = _Str_split(" as ", spec);
  return _Str_trim(_Option_unwrapOr(spec, _Array_get(length(parts) - 1, parts)));
};
const bindingsInLine = (line: string, acc: Set<string>): Set<string> => {
  const $match = _Array_get(1, _Str_split("{", line));
  switch ($match._tag) {
    case "None": {
      return acc;
    }
    case "Some": {
      const { value: rest } = $match;
      const $match$ = _Array_get(0, _Str_split("}", rest));
      switch ($match$._tag) {
        case "None": {
          return acc;
        }
        case "Some": {
          const { value: names } = $match$;
          return reduce(
            _curry(2, (a: Set<string>, n: string) => _Set_add(importedBinding(n), a)),
            acc,
            _Str_split(",", names),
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
};
const valueImported: (ts: string) => Set<string> = (ts: string) =>
  reduce(
    _curry(2, (acc: Set<string>, line: string) => bindingsInLine(line, acc)),
    _Set_fromArray([] as string[]),
    filter(_Str_startsWith("import {"), _Str_split("\n", ts)),
  );
const ownTypesInto: <A>(
  stmts: Stmt[],
  path: A,
  acc: { owner: Map<string, A>; dups: Set<string>; dupNames: string[] },
) => { owner: Map<string, A>; dups: Set<string>; dupNames: string[] } = _curry(
  3,
  <A>(
    stmts: Stmt[],
    path: A,
    acc: { owner: Map<string, A>; dups: Set<string>; dupNames: string[] },
  ) =>
    reduce(
      _curry(2, (a: { owner: Map<string, A>; dups: Set<string>; dupNames: string[] }, s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SType": {
            const { name } = $match;
            return _Map_has(name, a.owner)
              ? {
                  owner: _Map_set(name, path, a.owner),
                  dups: _Set_add(name, a.dups),
                  dupNames: _Set_has(name, a.dups) ? a.dupNames : _Array_append(name, a.dupNames),
                }
              : { owner: _Map_set(name, path, a.owner), dups: a.dups, dupNames: a.dupNames };
          }
          default: {
            return a;
          }
        }
      }),
      acc,
      stmts,
    ),
);
const typeOwnerOf: <A, B, C>(
  mods: ({ loaded: { stmts: Stmt[]; path: A } & B } & C)[],
) => { owner: Map<string, A>; dups: Set<string>; dupNames: string[] } = <A, B, C>(
  mods: ({ loaded: { stmts: Stmt[]; path: A } & B } & C)[],
) =>
  reduce(
    _curry(
      2,
      (
        acc: { owner: Map<string, A>; dups: Set<string>; dupNames: string[] },
        m: { loaded: { stmts: Stmt[]; path: A } & B } & C,
      ) => ownTypesInto(m.loaded.stmts, m.loaded.path, acc),
    ),
    { owner: new Map<string, A>(), dups: _Set_fromArray([] as string[]), dupNames: [] as string[] },
    mods,
  );
/**
 * Every type name that a module of the graph declares.
 */
export const typeNamesOf: <A, B>(mods: ({ loaded: { stmts: Stmt[] } & A } & B)[]) => Set<string> = <
  A,
  B,
>(
  mods: ({ loaded: { stmts: Stmt[] } & A } & B)[],
) =>
  _Set_fromArray(
    _Array_flatMap(
      (m: { loaded: { stmts: Stmt[] } & A } & B) => _Set_toArray(declaredTypeNames(m.loaded.stmts)),
      mods,
    ),
  );
/**
 * A bare name declared in two modules (`LocTok` in lexer and `HookTok<t>` in
 * infer) must not be the fold target outside the module whose own alias is
 * the nullary record. The import table keeps one owner, and it may be the
 * parameterised declaration.
 */
const nullaryDeclared: <A, B, C, D>(
  name: A,
  local: Map<A, { params: B[]; fields: C[] } & D>,
) => boolean = _curry(2, <A, B, C, D>(name: A, local: Map<A, { params: B[]; fields: C[] } & D>) => {
  const $match = _Map_get(name, local);
  switch ($match._tag) {
    case "None": {
      return false;
    }
    case "Some": {
      const { value: info } = $match;
      return length(info.params) === 0 && length(info.fields) > 0;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
});
/**
 * A synthetic parameterised homonym makes `withoutAmbiguousAlias` blank the
 * printed name while the nullary shape stays in the index, so the variables
 * still pin and the row prints structurally.
 */
const addDupMarkers: <A, B, E>(
  names: string[],
  local: Map<string, { params: A[]; fields: B[] } & E>,
  acc: Map<string, AliasInfo>,
  i: number,
) => Map<string, AliasInfo> = _curry(
  4,
  <A, B, E>(
    names: string[],
    local: Map<string, { params: A[]; fields: B[] } & E>,
    acc: Map<string, AliasInfo>,
    i: number,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < names.length) {
        {
          const $loopMatch = names[i];
          {
            const name = $loopMatch;
            const $recur0 = names;
            const $recur1 = local;
            const $recur2 = nullaryDeclared(name, local)
              ? acc
              : _Map_set(
                  `dup.${name}`,
                  {
                    params: ["_"],
                    fields: [] as {
                      fieldType: TypeExpr;
                      name: string;
                      nameSpan: { end: number; start: number };
                      optional: boolean;
                      spread: boolean;
                    }[],
                    expr: None,
                  },
                  acc,
                );
            const $recur3 = i + 1;
            names = $recur0;
            local = $recur1;
            acc = $recur2;
            i = $recur3;
            continue;
          }
        }
      } else {
        return acc;
      }
    }
  },
);
const aliasesForTs: <C, D, E>(
  merged: Map<string, AliasInfo>,
  local: Map<string, { params: C[]; fields: D[] } & E>,
  dupNames: string[],
) => Map<string, AliasInfo> = _curry(
  3,
  <C, D, E>(
    merged: Map<string, AliasInfo>,
    local: Map<string, { params: C[]; fields: D[] } & E>,
    dupNames: string[],
  ) => addDupMarkers(dupNames, local, merged, 0),
);
const groupByOwner: <A>(
  names: string[],
  ctx: {
    typeOwner: Map<string, string>;
    importer: string;
    localTypes: Set<string>;
    bound: Set<string>;
    ts: string;
  } & A,
) => Map<string, string[]> = _curry(
  2,
  <A>(
    names: string[],
    ctx: {
      typeOwner: Map<string, string>;
      importer: string;
      localTypes: Set<string>;
      bound: Set<string>;
      ts: string;
    } & A,
  ) =>
    _built(
      names.reduce((acc: Map<string, string[]>, name: string) => {
        const owner: string = _Map_getOr("", name, ctx.typeOwner);
        if (
          owner === ctx.importer ||
          _Set_has(name, ctx.localTypes) ||
          _Set_has(name, ctx.bound) ||
          !occursAsWord(name, ctx.ts)
        ) {
          return acc;
        } else {
          const spec: string = relSpec(ctx.importer, owner);
          return acc.set(spec, _Array_append(name, _Map_getOr([] as string[], spec, acc)));
        }
      }, new Map<string, string[]>()),
    ),
);
const ctorNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SType": {
          const { ctors } = $match;
          return map((c: Ctor) => c.name, ctors);
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * `import type { … }` lines for every non-local type name the EMITTED text
 * references, grouped by declaring module. Builtin variants never appear in
 * `typeOwner` — the emitter inlines their decls instead (ADR 0031).
 */
const crossModuleTypeImports = (
  ts: string,
  importer: string,
  localTypes: Set<string>,
  typeOwner: Map<string, string>,
): string[] => {
  const byOwner: Map<string, string[]> = groupByOwner(_Map_keys(typeOwner), {
    ts: ts,
    importer: importer,
    localTypes: localTypes,
    typeOwner: typeOwner,
    bound: valueImported(ts),
  });
  return map(
    (spec: string) =>
      `import type { ${_Str_join(", ", _Array_sort(_Map_getOr([] as string[], spec, byOwner)))} } from "${spec}";`,
    _Map_keys(byOwner),
  );
};
const externBindingsInto: <A>(
  stmts: Stmt[],
  path: string,
  env: Map<string, { ty: Ty } & A>,
  pluginTypes: Map<string, string>,
  acc: Map<string, { imported: string; scheme: { ty: Ty } & A; words: string[]; arity: number }[]>,
) => Map<string, { imported: string; scheme: { ty: Ty } & A; words: string[]; arity: number }[]> =
  _curry(
    5,
    <A>(
      stmts: Stmt[],
      path: string,
      env: Map<string, { ty: Ty } & A>,
      pluginTypes: Map<string, string>,
      acc: Map<
        string,
        { imported: string; scheme: { ty: Ty } & A; words: string[]; arity: number }[]
      >,
    ) =>
      reduce(
        _curry(
          2,
          (
            a: Map<
              string,
              { imported: string; scheme: { ty: Ty } & A; words: string[]; arity: number }[]
            >,
            s: Stmt,
          ) => {
            const $match = s;
            switch ($match._tag) {
              case "SExtern": {
                const { name, typeExpr, module: hostModule, imported, hostWords: words } = $match;
                if (_Str_startsWith("mochi:", hostModule)) {
                  return a;
                } else {
                  const $match$ = _Map_get(name, env);
                  switch ($match$._tag) {
                    case "None": {
                      return a;
                    }
                    case "Some": {
                      const { value: sc } = $match$;
                      const dp: string = externDtsPath(path, hostModule);
                      return _Map_set(
                        dp,
                        _Array_append(
                          {
                            imported: imported,
                            scheme: { ...sc, ty: qualifyTy(sc.ty, pluginTypes) },
                            words: words,
                            arity: hostArity(hostModule, typeExpr),
                          },
                          _Map_getOr(
                            [] as {
                              imported: string;
                              scheme: { ty: Ty } & A;
                              words: string[];
                              arity: number;
                            }[],
                            dp,
                            a,
                          ),
                        ),
                        a,
                      );
                    }
                    default: {
                      throw new Error("non-exhaustive match");
                    }
                  }
                }
              }
              default: {
                return a;
              }
            }
          },
        ),
        acc,
        stmts,
      ),
  );
const genericArities: <A, B, C>(
  m: { loaded: { stmts: Stmt[] } & A; program: { env: Map<string, Scheme> } & B } & C,
  recs: Map<string, string>,
) => Map<string, number> = _curry(
  2,
  <A, B, C>(
    m: { loaded: { stmts: Stmt[] } & A; program: { env: Map<string, Scheme> } & B } & C,
    recs: Map<string, string>,
  ) => {
    const stmts: Stmt[] = m.loaded.stmts;
    const joined: Map<string, number> = arityTable(_Set_fromArray([] as string[]), stmts);
    const schemeOf: (a: string) => Option<Scheme> = (name: string) => _Map_get(name, m.program.env);
    const arityOf: (a: string, b: Expr, c: Map<string, number>) => Option<number> = (
      name: string,
      value: Expr,
      acc: Map<string, number>,
    ) => {
      const $match = value;
      if (typeof $match === "object" && $match._tag === "ELambda") {
        const { params } = $match;
        if (_Map_has(name, joined)) {
          return Some(length(params)) as Option<number>;
        }
      }
      if (typeof $match === "object" && $match._tag === "ERef") {
        const { name: target } = $match;
        return _Map_get(target, acc);
      }
      return None as Option<number>;
    };
    return reduce(
      _curry(2, (acc: Map<string, number>, s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SLet": {
            const { name, annot, value } = $match;
            const $match$ = _tuple(arityOf(name, value, acc), schemeOf(name));
            if (
              typeof $match$[0] === "object" &&
              $match$[0]._tag === "Some" &&
              typeof $match$[1] === "object" &&
              $match$[1]._tag === "Some"
            ) {
              const [{ value: n }, { value: sc }] = $match$ as [
                Extract<[Option<number>, Option<Scheme>][0], { _tag: "Some" }>,
                Extract<[Option<number>, Option<Scheme>][1], { _tag: "Some" }>,
              ];
              if (bindingRender(sc, annot, value, recs).head !== "") {
                return _Map_set(name, n, acc);
              }
            }
            return acc;
          }
          case "SType": {
            const { ctors } = $match;
            return reduce(
              _curry(2, (seen: Map<string, number>, c: Ctor) =>
                _Map_set(c.name, length(c.fields), seen),
              ),
              acc,
              filter(
                (c: Ctor) => _Option_exists((sc: Scheme) => length(sc.vars) > 0, schemeOf(c.name)),
                ctors,
              ),
            );
          }
          default: {
            return acc;
          }
        }
      }),
      new Map<string, number>(),
      stmts,
    );
  },
);
const nsArities: <A, B>(
  m: { loaded: { stmts: Stmt[]; path: string } & A } & B,
  arities: Map<string, Map<string, number>>,
) => Map<string, number> = _curry(
  2,
  <A, B>(
    m: { loaded: { stmts: Stmt[]; path: string } & A } & B,
    arities: Map<string, Map<string, number>>,
  ) => {
    const locals: Set<string> = localBinderNames(m.loaded.stmts);
    return reduce(
      _curry(2, (acc: Map<string, number>, s: Stmt) => {
        const $match = s;
        if (typeof $match === "object" && $match._tag === "SImportNs") {
          const { alias, from } = $match;
          if (!_Set_has(alias.name, locals)) {
            const dep: Map<string, number> = _Map_getOr(
              new Map<string, number>(),
              resolveImport(m.loaded.path, from),
              arities,
            );
            return reduce(
              _curry(2, (seen: Map<string, number>, name: string) =>
                _Map_set(`${alias.name}.${name}`, _Map_getOr(0, name, dep), seen),
              ),
              acc,
              _Map_keys(dep),
            );
          }
        }
        return acc;
      }),
      new Map<string, number>(),
      m.loaded.stmts,
    );
  },
);
const recsFor: <A, B, C, D, E, F>(
  m: {
    program: { stmts: Stmt[] } & A;
    loaded: { stmts: Stmt[] } & B;
    imports: { named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }> } & C;
  } & D,
  names: { aliases: Map<string, AliasInfo>; shapes: Map<string, Option<string>> } & E,
  owners: { dupNames: string[] } & F,
  pluginTypes: Map<string, string>,
) => Map<string, string> = _curry(
  4,
  <A, B, C, D, E, F>(
    m: {
      program: { stmts: Stmt[] } & A;
      loaded: { stmts: Stmt[] } & B;
      imports: { named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }> } & C;
    } & D,
    names: { aliases: Map<string, AliasInfo>; shapes: Map<string, Option<string>> } & E,
    owners: { dupNames: string[] } & F,
    pluginTypes: Map<string, string>,
  ) =>
    mergeMap(
      pluginTypes,
      aliasNamesFrom(
        m.program.stmts,
        aliasesForTs(
          names.aliases,
          scopeAliases(m.loaded.stmts, noQuals, m.imports.named),
          owners.dupNames,
        ),
        names.shapes,
      ),
    ),
);
const emitTs: <A, B, C, D, E, F, G, H>(
  m: {
    loaded: { stmts: Stmt[]; path: string; src: string } & B;
    imports: {
      values: Map<string, A>;
      named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
    } & C;
    program: {
      stmts: Stmt[];
      aliases: Map<string, AliasInfo>;
      env: Map<string, Scheme>;
      types: ({ span: SpanAt; ty: Ty } & D)[];
      letParams: ({ span: SpanAt; ty: Ty } & E)[];
    } & F;
    keys: Map<string, string[]>;
  } & G,
  recs: Map<string, string>,
  owners: { owner: Map<string, string> } & H,
  nsArity: Map<string, number>,
  runtimeImport: string,
  opts: Opts,
) => string = _curry(
  6,
  <A, B, C, D, E, F, G, H>(
    m: {
      loaded: { stmts: Stmt[]; path: string; src: string } & B;
      imports: {
        values: Map<string, A>;
        named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
      } & C;
      program: {
        stmts: Stmt[];
        aliases: Map<string, AliasInfo>;
        env: Map<string, Scheme>;
        types: ({ span: SpanAt; ty: Ty } & D)[];
        letParams: ({ span: SpanAt; ty: Ty } & E)[];
      } & F;
      keys: Map<string, string[]>;
    } & G,
    recs: Map<string, string>,
    owners: { owner: Map<string, string> } & H,
    nsArity: Map<string, number>,
    runtimeImport: string,
    opts: Opts,
  ) => {
    const stmts: Stmt[] = m.loaded.stmts;
    const body: string = emitTsModule(
      withoutTypeImports(m),
      m.program,
      recs,
      m.keys,
      nsArity,
      runtimeImport,
      opts.docs,
      bindingHooksFor(opts.plugins),
    );
    const lines: string[] = crossModuleTypeImports(
      body,
      m.loaded.path,
      _Set_union(declaredTypeNames(stmts), ctorNames(stmts)),
      reduce(
        _curry(2, (acc: Map<string, string>, [name, from]: [string, string]) =>
          _Map_set(name, resolveImport(m.loaded.path, from), acc),
        ),
        owners.owner,
        importedTypes(stmts, m.imports.named),
      ),
    );
    return Compile.withDirectives(
      length(lines) === 0
        ? body
        : `${_Str_join("\n", lines)}

${body}`,
      m.loaded.src,
      stmts,
    );
  },
);
const builtinNames: Set<string> = _Set_fromArray(
  map((bt: { name: string; params: string[]; ctors: Ctor[] }) => bt.name, builtinTypeDecls),
);
const externOutputs: <A, B>(
  externs: Map<
    string,
    ({ scheme: { ty: Ty } & A; imported: string; arity: number; words: string[] } & B)[]
  >,
  typeOwner: Map<string, string>,
) => { path: string; js: string }[] = _curry(
  2,
  <A, B>(
    externs: Map<
      string,
      ({ scheme: { ty: Ty } & A; imported: string; arity: number; words: string[] } & B)[]
    >,
    typeOwner: Map<string, string>,
  ) =>
    map((dp: string) => {
      const body: string = externModuleDts(
        _Map_getOr(
          [] as ({
            scheme: { ty: Ty } & A;
            imported: string;
            arity: number;
            words: string[];
          } & B)[],
          dp,
          externs,
        ),
      );
      const lines: string[] = crossModuleTypeImports(body, dp, builtinNames, typeOwner);
      return {
        path: dp,
        js:
          length(lines) === 0
            ? body
            : `${_Str_join("\n", lines)}

${body}`,
      };
    }, _Map_keys(externs)),
);
/**
 * emitTsGraph : [Typed] -> string -> Opts -> [ModuleOutput]
 * Each module's TypeScript at its `.mochi` path (the writer swaps the extension),
 * then the extern sidecars, which already carry their own.
 *
 * The names that a module can print grow with the graph, but the shape of an alias
 * does not change after its own module, so each module adds only its own shapes
 * (ADR 0288).
 */
export const emitTsGraph: <A, B, C, D, E, F, G>(
  mods: ({
    loaded: { stmts: Stmt[]; path: string; src: string } & B;
    program: {
      aliases: Map<string, AliasInfo>;
      stmts: Stmt[];
      env: Map<string, Scheme>;
      types: ({ span: SpanAt; ty: Ty } & C)[];
      letParams: ({ span: SpanAt; ty: Ty } & D)[];
    } & E;
    imports: {
      named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
      values: Map<string, A>;
    } & F;
    keys: Map<string, string[]>;
  } & G)[],
  runtimeImport: string,
  opts: Opts,
) => { path: string; js: string }[] = _curry(
  3,
  <A, B, C, D, E, F, G>(
    mods: ({
      loaded: { stmts: Stmt[]; path: string; src: string } & B;
      program: {
        aliases: Map<string, AliasInfo>;
        stmts: Stmt[];
        env: Map<string, Scheme>;
        types: ({ span: SpanAt; ty: Ty } & C)[];
        letParams: ({ span: SpanAt; ty: Ty } & D)[];
      } & E;
      imports: {
        named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
        values: Map<string, A>;
      } & F;
      keys: Map<string, string[]>;
    } & G)[],
    runtimeImport: string,
    opts: Opts,
  ) => {
    const owners: { owner: Map<string, string>; dups: Set<string>; dupNames: string[] } =
      typeOwnerOf(mods);
    const pluginTypes: Map<string, string> = withPluginTypes(
      opts.plugins,
      typeNamesOf(mods),
      new Map<string, string>(),
    );
    const done: {
      aliases: Map<string, AliasInfo>;
      shapes: Map<string, Option<string>>;
      arities: Map<string, Map<string, number>>;
      outputs: { path: string; js: string }[];
      externs: Map<string, { imported: string; scheme: Scheme; words: string[]; arity: number }[]>;
    } = mods.reduce(
      (
        st: {
          aliases: Map<string, AliasInfo>;
          shapes: Map<string, Option<string>>;
          arities: Map<string, Map<string, number>>;
          outputs: { path: string; js: string }[];
          externs: Map<
            string,
            { imported: string; scheme: Scheme; words: string[]; arity: number }[]
          >;
        },
        m: {
          program: {
            aliases: Map<string, AliasInfo>;
            stmts: Stmt[];
            env: Map<string, Scheme>;
            types: ({ span: SpanAt; ty: Ty } & C)[];
            letParams: ({ span: SpanAt; ty: Ty } & D)[];
          } & E;
          loaded: { stmts: Stmt[]; path: string; src: string } & B;
          imports: {
            named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
            values: Map<string, A>;
          } & F;
          keys: Map<string, string[]>;
        } & G,
      ) => {
        const aliases: Map<string, AliasInfo> = mergeMap(m.program.aliases, st.aliases);
        const shapes: Map<string, Option<string>> = mergeMap(
          aliasShapes(m.program.aliases),
          st.shapes,
        );
        const recs: Map<string, string> = recsFor(
          m,
          { aliases: aliases, shapes: shapes },
          owners,
          pluginTypes,
        );
        return {
          aliases: aliases,
          shapes: shapes,
          arities: _Map_set(m.loaded.path, genericArities(m, recs), st.arities),
          externs: externBindingsInto(
            m.loaded.stmts,
            m.loaded.path,
            m.program.env,
            pluginTypes,
            st.externs,
          ),
          outputs: _push(st.outputs, {
            path: m.loaded.path,
            js: emitTs(m, recs, owners, nsArities(m, st.arities), runtimeImport, opts),
          }),
        };
      },
      {
        aliases: new Map<string, AliasInfo>(),
        shapes: new Map<string, Option<string>>(),
        arities: new Map<string, Map<string, number>>(),
        externs: new Map<
          string,
          { imported: string; scheme: Scheme; words: string[]; arity: number }[]
        >(),
        outputs: [] as { path: string; js: string }[],
      },
    );
    return concat(done.outputs, externOutputs(done.externs, owners.owner));
  },
);
