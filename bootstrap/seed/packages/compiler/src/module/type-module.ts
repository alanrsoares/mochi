import type { Name, Stmt } from "../ast/ast";
import type { CtorInfo, Registry } from "../ast/ctors";
import type { SpanAt, TypeAt, VariantInfo } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { IErr } from "../infer/infer-err";
import type { ModuleImports } from "../infer/initial-env";
import type { Opts, StageErr, Stamped } from "../compile/compile";
import type { Loaded, MErr } from "./load";
import type { ShaderCode } from "./shaders";

/**
 * What a module gives its importers. `reg` holds its variant types, for
 * exhaustiveness. `keys` holds its constructors' field keys, for destructuring.
 * `variants` holds every payload it saw, also of a variant it imported, so `==`
 * finds a `List` inside (ADR 0138). `quals` is what `Alias.T` can name. `code` is what
 * a shader of another module can use. `failed` says that the module did not type, so a name
 * that it does not have is no error.
 */
export type Published = {
  values: Map<string, Scheme>;
  reg: Registry;
  variants: Map<string, VariantInfo>;
  keys: Map<string, string[]>;
  quals: { types: Set<string>; aliases: Map<string, AliasInfo> };
  code: ShaderCode;
  failed: boolean;
};
export type ImportErr = { message: string; start: number; end: number };
export type Resolved = {
  mod: ModuleImports;
  keys: Map<string, string[]>;
  errors: StageErr[];
  clash: boolean;
};

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_contains,
  _Array_flatMap,
  _Array_some,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Result_flatMap,
  _Set_has,
  _Set_toArray,
  _Str_startsWith,
  _curry,
  _tuple,
  concat,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Ctors from "../ast/ctors";
import { exportedCtorKeys, exportedRegistry, tagEntryOf } from "../ast/ctors";
import { gpuModule } from "../ast/externs";
import { stmtSpan } from "../ast/ast";
import { declaredTypeNames } from "../ast/names";
import { checkAllWith } from "../check/check";
import * as Compile from "../compile/compile";
import { openMode } from "../compile/compile";
import { closestName } from "../errors/suggest";
import * as Env from "../infer/initial-env";
import { noImports } from "../infer/initial-env";
import { exportedSchemes, inferProgram } from "../infer/infer";
import * as Schemes from "../infer/schemes";
import * as TypeScope from "../infer/type-scope";
import { typeScope } from "../infer/type-scope";
import * as Types from "../infer/types";
import { tVar } from "../infer/types";
import { builtins, namespaces } from "../prelude/prelude.gen";
import * as Load from "./load";
import { atPath, resolveImport, typeErrAt } from "./load";
import * as Shaders from "./shaders";
import { withShaders } from "./shaders";

const nothing: Resolved = {
  mod: noImports,
  keys: new Map<string, string[]>(),
  errors: [] as StageErr[],
  clash: false,
};
const placeholder: Scheme = {
  vars: [0],
  rvars: [] as number[],
  ty: tVar(0),
  eq: [] as number[],
  ord: [] as number[],
  eqRows: [] as number[],
  ordRows: [] as number[],
  gpu: false,
};
/**
 * `into` with the entries of `from`, which win.
 */
export const mergeMap: <A, B>(from: Map<A, B>, into: Map<A, B>) => Map<A, B> = _curry(
  2,
  <A, B>(from: Map<A, B>, into: Map<A, B>) =>
    reduce(
      _curry(2, (acc: Map<A, B>, k: A) => {
        const $match = _Map_get(k, from);
        switch ($match._tag) {
          case "Some": {
            const { value: v } = $match;
            return _Map_set(k, v, acc);
          }
          case "None": {
            return acc;
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }),
      into,
      _Map_keys(from),
    ),
);
const onlyAt$ = (path: string, scope: Map<string, Published>): Map<string, Published> => {
  const $match = _Map_get(path, scope);
  switch ($match._tag) {
    case "Some": {
      const { value: p } = $match;
      return _Map_set(path, p, new Map<string, Published>());
    }
    case "None": {
      return new Map<string, Published>();
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The entry of `path` alone.
 */
export const onlyAt: _Curry<
  [path: string, scope: Map<string, Published>],
  Map<string, Published>
> = _curry(2, onlyAt$);
const withValue = (name: string, sc: Scheme, res: Resolved): Resolved => ({
  ...res,
  mod: { ...res.mod, values: _Map_set(name, sc, res.mod.values) },
});
const withTypes = (
  from: string,
  quals: { types: Set<string>; aliases: Map<string, AliasInfo> },
  res: Resolved,
): Resolved => ({ ...res, mod: { ...res.mod, named: _Map_set(from, quals, res.mod.named) } });
const withError = (message: string, span: SpanAt, res: Resolved): Resolved => ({
  ...res,
  errors: _Array_append({ message: message, start: span.start, end: span.end }, res.errors),
});
const withKeys = (
  name: string,
  as_: string,
  from: Map<string, string[]>,
  into: Map<string, string[]>,
): Map<string, string[]> => {
  const $match = _Map_get(name, from);
  switch ($match._tag) {
    case "None": {
      return into;
    }
    case "Some": {
      const { value: ks } = $match;
      const keyed: Map<string, string[]> = _Map_set(as_, ks, into);
      const $match$ = _Map_get(tagEntryOf(name), from);
      switch ($match$._tag) {
        case "Some": {
          const { value: t } = $match$;
          return _Map_set(tagEntryOf(as_), t, keyed);
        }
        case "None": {
          return keyed;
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
const withCtor = (name: string, info: CtorInfo, dep: Published, res: Resolved): Resolved => ({
  ...res,
  mod: {
    ...res.mod,
    reg: {
      ctors: _Map_set(name, info, res.mod.reg.ctors),
      types: _Option_match(
        _Map_get(info.owner, dep.reg.types),
        () => res.mod.reg.types,
        (cs) => _Map_set(info.owner, cs, res.mod.reg.types),
      ),
    },
  },
  keys: withKeys(name, name, dep.keys, res.keys),
});
const importCtor = (name: string, span: SpanAt, dep: Published, res: Resolved): Resolved => {
  const $match = _tuple(_Map_get(name, dep.reg.ctors), _Map_get(name, res.mod.reg.ctors));
  if ($match[0]._tag === "None") {
    return res;
  }
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: info }, { value: prior }] = $match as [
      Extract<[Option<CtorInfo>, Option<CtorInfo>][0], { _tag: "Some" }>,
      Extract<[Option<CtorInfo>, Option<CtorInfo>][1], { _tag: "Some" }>,
    ];
    if (prior.owner !== info.owner) {
      return { ...withError(`duplicate constructor '${name}'`, span, res), clash: true };
    }
  }
  if ($match[0]._tag === "Some") {
    const [{ value: info }] = $match as [
      Extract<[Option<CtorInfo>, Option<CtorInfo>][0], { _tag: "Some" }>,
      [Option<CtorInfo>, Option<CtorInfo>][1],
    ];
    return withCtor(name, info, dep, res);
  }
  throw new Error("non-exhaustive match");
};
/**
 * The hint for an export that is not there. The import already has the names in `taken`.
 */
const exportHint = (name: string, dep: Published, taken: string[]): string =>
  _Option_mapOr(
    "",
    (hint: string) => `: did you mean '${hint}'?`,
    closestName(
      name,
      filter(
        (n: string) => !_Array_contains(n, taken),
        concat(_Map_keys(dep.values), _Set_toArray(dep.quals.types)),
      ),
    ),
  );
const importName = (
  name: string,
  span: SpanAt,
  from: string,
  dep: Option<Published>,
  taken: string[],
  local: Set<string>,
  res: Resolved,
): Resolved => {
  const $match = dep;
  switch ($match._tag) {
    case "None": {
      return withValue(name, placeholder, res);
    }
    case "Some": {
      const { value: d } = $match;
      const isType: boolean = _Set_has(name, d.quals.types);
      const typed: Resolved = withTypes(from, d.quals, res);
      const $match$ = _Map_get(name, d.values);
      if ($match$._tag === "None") {
        if ((isType as boolean) === true) {
          return _Set_has(name, local) ? withError(`duplicate type '${name}'`, span, typed) : typed;
        }
      }
      if ($match$._tag === "None") {
        if (d.failed) {
          return withValue(name, placeholder, res);
        }
      }
      if ($match$._tag === "None") {
        return withError(
          `'${from}' has no export '${name}'${exportHint(name, d, taken)}`,
          span,
          withValue(name, placeholder, res),
        );
      }
      if ($match$._tag === "Some") {
        const { value: sc } = $match$;
        return importCtor(name, span, d, withValue(name, sc, typed));
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const withVariants = (dep: Option<Published>, res: Resolved): Resolved => {
  const $match = dep;
  switch ($match._tag) {
    case "None": {
      return res;
    }
    case "Some": {
      const { value: d } = $match;
      return { ...res, mod: { ...res.mod, variants: mergeMap(d.variants, res.mod.variants) } };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const importAlias = (alias: string, dep: Option<Published>, res: Resolved): Resolved => {
  const $match = dep;
  switch ($match._tag) {
    case "None": {
      return {
        ...res,
        mod: {
          ...res.mod,
          namespaces: _Map_set(alias, new Map<string, Scheme>(), res.mod.namespaces),
        },
      };
    }
    case "Some": {
      const { value: d } = $match;
      return {
        ...res,
        mod: {
          ...res.mod,
          namespaces: _Map_set(alias, d.values, res.mod.namespaces),
          quals: _Map_set(alias, d.quals, res.mod.quals),
          reg: {
            ctors: reduce(
              _curry(2, (acc: Map<string, CtorInfo>, k: string) => {
                const $match$ = _Map_get(k, d.reg.ctors);
                switch ($match$._tag) {
                  case "Some": {
                    const { value: info } = $match$;
                    return _Map_set(`${alias}.${k}`, info, acc);
                  }
                  case "None": {
                    return acc;
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              }),
              res.mod.reg.ctors,
              _Map_keys(d.reg.ctors),
            ),
            types: mergeMap(d.reg.types, res.mod.reg.types),
          },
        },
        keys: reduce(
          _curry(2, (acc: Map<string, string[]>, k: string) =>
            withKeys(k, `${alias}.${k}`, d.keys, acc),
          ),
          res.keys,
          filter((k: string) => !_Str_startsWith("@", k), _Map_keys(d.keys)),
        ),
      };
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const withVectors: (values: Map<string, Scheme>) => Map<string, Scheme> = (
  values: Map<string, Scheme>,
) =>
  reduce(
    _curry(2, (acc: Map<string, Scheme>, name: string) => {
      const $match = _Map_get(name, acc);
      switch ($match._tag) {
        case "Some": {
          const { value: sc } = $match;
          return _Map_set(name, { ...sc, gpu: true }, acc);
        }
        case "None": {
          return acc;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }),
    values,
    _Map_keys(values),
  );
const publishedBy = (
  scope: Map<string, Published>,
  importer: string,
  from: string,
): Option<Published> => {
  const $match = _Map_get(resolveImport(importer, from), scope);
  if ($match._tag === "Some") {
    const { value: d } = $match;
    if (from === gpuModule) {
      return Some({ ...d, values: withVectors(d.values) }) as Option<Published>;
    }
  }
  {
    const dep = $match;
    return dep;
  }
};
const resolveImports = (scope: Map<string, Published>, loaded: Loaded): Resolved => {
  const local: Set<string> = declaredTypeNames(loaded.stmts);
  return reduce(
    _curry(2, (res: Resolved, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImport": {
          const { names, from } = $match;
          const dep: Option<Published> = publishedBy(scope, loaded.path, from);
          const taken: string[] = map((n: Name) => n.name, names);
          return reduce(
            _curry(2, (acc: Resolved, n: Name) =>
              importName(n.name, n.span, from, dep, taken, local, acc),
            ),
            withVariants(dep, res),
            names,
          );
        }
        case "SImportNs": {
          const { alias, from } = $match;
          const dep: Option<Published> = publishedBy(scope, loaded.path, from);
          return importAlias(alias.name, dep, withVariants(dep, res));
        }
        default: {
          return res;
        }
      }
    }),
    nothing,
    loaded.stmts,
  );
};
/**
 * A typed module's statements without the names that it imports only as types.
 * They have no runtime value, so an import of nothing else has no output.
 */
export const withoutTypeImports: <A, B, C, D>(
  m: { imports: { values: Map<string, A> } & B; program: { stmts: Stmt[] } & C } & D,
) => Stmt[] = <A, B, C, D>(
  m: { imports: { values: Map<string, A> } & B; program: { stmts: Stmt[] } & C } & D,
) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    if ($match._tag === "SImport" && $match.names.length >= 1) {
      const { names, from, span: sp } = $match as Extract<Stmt, { _tag: "SImport" }>;
      const $match$ = filter((n: Name) => _Map_has(n.name, m.imports.values), names);
      if ($match$.length === 0) {
        return [] as Stmt[];
      }
      {
        const kept = $match$;
        return [Ast.SImport(kept, from, sp)];
      }
    }
    return [s];
  }, m.program.stmts);
const typeModule$ = (
  scope: Map<string, Published>,
  parsed: Loaded,
  open: boolean,
  opts: Opts,
): {
  errors: Stamped[];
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
    };
    published: Published;
  }>;
} => {
  const res: Resolved = resolveImports(scope, parsed);
  const missing: Stamped[] = map((e: StageErr) => atPath("check", parsed.path, e), res.errors);
  if (res.clash) {
    return {
      errors: missing,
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
        };
        published: Published;
      }>,
    };
  } else {
    const $match = checkAllWith(parsed.stmts, res.mod.reg, res.mod.quals);
    switch ($match._tag) {
      case "Err": {
        const { error: es } = $match;
        return {
          errors: concat(
            missing,
            map((e: StageErr) => atPath("check", parsed.path, e), es),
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
            };
            published: Published;
          }>,
        };
      }
      case "Ok": {
        const { value: stmts } = $match;
        const loaded: Loaded = { ...parsed, stmts: stmts };
        const $match$ = inferProgram(
          loaded.stmts,
          builtins,
          namespaces,
          open,
          res.mod,
          opts.plugins,
        );
        switch ($match$._tag) {
          case "Err": {
            const { error: es } = $match$;
            return {
              errors: concat(
                missing,
                map((e: IErr) => typeErrAt(loaded.path, e), es),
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
                };
                published: Published;
              }>,
            };
          }
          case "Ok": {
            const { value: r } = $match$;
            const code: ShaderCode = {
              path: loaded.path,
              stmts: r.stmts,
              types: r.types,
              aliases: r.aliases,
            };
            const shaders: { stmts: Stmt[]; errors: Stamped[] } = withShaders(
              code,
              (path: string) =>
                _Option_flatMap(
                  (d: Published) =>
                    d.failed ? (None as Option<ShaderCode>) : (Some(d.code) as Option<ShaderCode>),
                  _Map_get(path, scope),
                ),
            );
            return {
              errors: concat(missing, shaders.errors),
              typed: Some({
                loaded: loaded,
                imports: res.mod,
                keys: res.keys,
                program: { ...r, stmts: shaders.stmts },
                published: {
                  values: exportedSchemes(loaded.stmts, r.env),
                  reg: exportedRegistry(loaded.stmts),
                  variants: r.variants,
                  keys: exportedCtorKeys(loaded.stmts),
                  quals: typeScope(loaded.stmts, res.mod.quals, res.mod.named),
                  code: code,
                  failed: false,
                },
              }) as Option<{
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
              }>,
            };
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
};
/**
 * typeModule : Map string Published -> Loaded -> bool -> Opts -> { errors, typed }
 * Every error of one module, whose dependencies are in `scope`, and its typed
 * form. `typed` is `None` when the module did not type. A module with a missing
 * export still types, with a placeholder, so both can hold something. `open`
 * says if an unbound name is a host global.
 */
export const typeModule: _Curry<
  [scope: Map<string, Published>, parsed: Loaded, open: boolean, opts: Opts],
  {
    errors: Stamped[];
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
      };
      published: Published;
    }>;
  }
> = _curry(4, typeModule$);
const hasErr = (s: Stmt, errors: Stamped[]): boolean => {
  const $match = s;
  switch ($match._tag) {
    case "SImport": {
      return false;
    }
    case "SImportNs": {
      return false;
    }
    default: {
      const sp: SpanAt = stmtSpan(s);
      return _Array_some((e: Stamped) => sp.start <= e.start && e.start < sp.end, errors);
    }
  }
};
const typedPart = (
  scope: Map<string, Published>,
  parsed: Loaded,
  opts: Opts,
): Option<{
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
}> => {
  while (true) {
    {
      const r: {
        errors: Stamped[];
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
          };
          published: Published;
        }>;
      } = typeModule$(scope, parsed, false, opts);
      {
        const good: Stmt[] = filter((s: Stmt) => !hasErr(s, r.errors), parsed.stmts);
        if (_Option_isSome(r.typed) || length(good) === length(parsed.stmts)) {
          return r.typed;
        } else {
          const $recur0 = scope;
          const $recur1 = { ...parsed, stmts: good };
          const $recur2 = opts;
          scope = $recur0;
          parsed = $recur1;
          opts = $recur2;
          continue;
        }
      }
    }
  }
};
const declaredBy$ = (
  scope: Map<string, Published>,
  parsed: Loaded,
  opts: Opts,
): Option<Published> => {
  const stmts: Stmt[] = filter((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        return false;
      }
      case "SExpr": {
        return false;
      }
      default: {
        return true;
      }
    }
  }, parsed.stmts);
  return _Option_map(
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
    }) => ({
      ...m.published,
      failed: true,
      values: reduce(
        _curry(2, (acc: Map<string, Scheme>, s: Stmt) => {
          const $match = s;
          if ($match._tag === "SLet" && $match.exported === true) {
            const { name } = $match;
            return _Map_set(name, placeholder, acc);
          }
          return acc;
        }),
        m.published.values,
        parsed.stmts,
      ),
    }),
    typedPart(scope, { ...parsed, stmts: stmts }, opts),
  );
};
/**
 * What a module that did not type still gives its importers: its types and constructors,
 * and a placeholder for each value. So its importers have no error about those names, and
 * their own errors show. `None`: the declarations do not type either.
 */
export const declaredBy: _Curry<
  [scope: Map<string, Published>, parsed: Loaded, opts: Opts],
  Option<Published>
> = _curry(3, declaredBy$);
const typeStrict$ = (
  scope: Map<string, Published>,
  loaded: Loaded,
  opts: Opts,
): Result<
  {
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
  },
  Stamped
> => {
  const r: {
    errors: Stamped[];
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
      };
      published: Published;
    }>;
  } = typeModule$(scope, loaded, openMode(loaded.src, loaded.stmts, opts.open), opts);
  const $match = _tuple(r.errors, r.typed);
  if ($match[0].length === 0 && $match[1]._tag === "Some") {
    const [, { value: m }] = $match as [
      [
        Stamped[],
        Option<{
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
        }>,
      ][0],
      Extract<
        [
          Stamped[],
          Option<{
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
          }>,
        ][1],
        { _tag: "Some" }
      >,
    ];
    return Ok(m) as Result<
      {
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
      },
      Stamped
    >;
  }
  if ($match[0].length >= 1) {
    const [[e]] = $match;
    return Err(e) as Result<
      {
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
      },
      Stamped
    >;
  }
  if ($match[0].length === 0 && $match[1]._tag === "None") {
    return Err(atPath("type", loaded.path, { message: "type error", start: 0, end: 0 })) as Result<
      {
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
      },
      Stamped
    >;
  }
  throw new Error("non-exhaustive match");
};
/**
 * `typeModule` under the module's own `"use open"`, as its typed form or its
 * first error.
 */
export const typeStrict: _Curry<
  [scope: Map<string, Published>, loaded: Loaded, opts: Opts],
  Result<
    {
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
    },
    Stamped
  >
> = _curry(3, typeStrict$);
const typeGraphFrom$ = (
  scope: Map<string, Published>,
  graph: Loaded[],
  opts: Opts,
): Result<
  {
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
  },
  Stamped
> =>
  reduce(
    _curry(
      2,
      (
        acc: Result<
          {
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
          },
          Stamped
        >,
        loaded: Loaded,
      ) =>
        _Result_flatMap(
          (st: {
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
            _Result_flatMap(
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
                };
                published: Published;
              }) =>
                Ok({
                  scope: _Map_set(loaded.path, m.published, st.scope),
                  mods: _Array_append(m, st.mods),
                }) as Result<
                  {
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
                  },
                  Stamped
                >,
              typeStrict$(st.scope, loaded, opts),
            ),
          acc,
        ),
    ),
    Ok({
      scope: scope,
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
        };
        published: Published;
      }[],
    }) as Result<
      {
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
      },
      Stamped
    >,
    graph,
  );
/**
 * typeGraphFrom : Map string Published -> [Loaded] -> Opts -> Result { scope, mods } MErr
 * A dependency-ordered graph typed on top of `scope`, stopping at the first error.
 */
export const typeGraphFrom: _Curry<
  [scope: Map<string, Published>, graph: Loaded[], opts: Opts],
  Result<
    {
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
    },
    Stamped
  >
> = _curry(3, typeGraphFrom$);
