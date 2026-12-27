import type { Tok } from "../lexer/lexer";
import type { CtorField, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { Registry } from "../ast/ctors";
import type { Lits, Row, St, Ty, VariantInfo } from "./types";
import type { AliasInfo, Scheme } from "./schemes";
import type { Doc } from "../doc/doc";
import type { Ctx } from "./infer-ctx";

/**
 * What a module gets from the modules it imports.
 */
export type ModuleImports = {
  values: Map<string, Scheme>;
  namespaces: Map<string, Map<string, Scheme>>;
  quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
  named: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
  variants: Map<string, VariantInfo>;
  reg: Registry;
};

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  _Array_flatMap,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Set_fromArray,
  _Set_toArray,
  _curry,
  _tuple,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Ctors from "../ast/ctors";
import { builtinDeclsFor, emptyRegistry } from "../ast/ctors";
import { localBinderNames } from "../ast/names";
import { ctorScheme, generalize, typeExprToType, variantArm } from "./schemes";
import * as Schemes from "./schemes";
import { noQuals, scopeAliases } from "./type-scope";
import * as Scope from "./type-scope";
import { freshVar, mkSt, recordBinder } from "./types";
import * as Types from "./types";

/**
 * The scheme of each imported value.
 * The members of each `import * as Alias` (ADR 0002).
 * The type scope of each `import * as Alias`.
 * The type scope of each module that gives a name, by import path (ADR 0274).
 * The payloads of imported variants, so `==` can see a `List` in one
 * (ADR 0138).
 * The constructors that patterns can name, for exhaustiveness.
 * The imports of a module that imports nothing.
 */
export const noImports = {
  values: new Map<string, Scheme>(),
  namespaces: new Map<string, Map<string, Scheme>>(),
  quals: noQuals,
  named: noQuals,
  variants: new Map<string, VariantInfo>(),
  reg: emptyRegistry,
};
/**
 * `eq` / `compare` are born obligated: every quantified variable is the
 * operand the runtime walks (ADR 0138). The flag lives on the scheme, not on
 * the shared prelude var id, which other builtins reuse.
 */
const obligateBuiltin: <A, B, C>(
  name: string,
  sc: { rvars: A; vars: B; eq: B; eqRows: A; ord: B; ordRows: A } & C,
) => { rvars: A; vars: B; eq: B; eqRows: A; ord: B; ordRows: A } & C = _curry(
  2,
  <A, B, C>(name: string, sc: { rvars: A; vars: B; eq: B; eqRows: A; ord: B; ordRows: A } & C) =>
    name === "eq"
      ? { ...sc, eq: sc.vars, eqRows: sc.rvars }
      : name === "compare"
        ? { ...sc, ord: sc.vars, ordRows: sc.rvars }
        : sc,
);
/**
 * The scope for a type of the prelude or an extern. Each entry that is there is closed, so
 * `generalize` gets none: a walk of them for each type is slow.
 */
const closedScope: Map<string, Scheme> = new Map<string, Scheme>();
const mapEntries: <A, B, C>(f: (a: A, b: B) => C, m: Map<A, B>) => Map<A, C> = _curry(
  2,
  <A, B, C>(f: (a: A, b: B) => C, m: Map<A, B>) =>
    _Map_fromEntries(
      _Array_flatMap((k: A) => {
        const $match = _Map_get(k, m);
        switch ($match._tag) {
          case "Some": {
            const { value: v } = $match;
            return [_tuple(k, f(k, v))];
          }
          case "None": {
            return [] as [A, C][];
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }, _Map_keys(m)),
    ),
);
const seedBuiltins = (builtins: Map<string, Ty>, st: St): Map<string, Scheme> =>
  mapEntries(
    _curry(2, (name: string, t: Ty) => obligateBuiltin(name, generalize(closedScope, t, st, true))),
    builtins,
  );
const seedNs: <A, B>(namespaces: Map<A, Map<B, Ty>>, st: St) => Map<A, Map<B, Scheme>> = _curry(
  2,
  <A, B>(namespaces: Map<A, Map<B, Ty>>, st: St) =>
    mapEntries(
      _curry(2, (_: A, members: Map<B, Ty>) =>
        mapEntries(
          _curry(2, (_: B, t: Ty) => generalize(closedScope, t, st, true)),
          members,
        ),
      ),
      namespaces,
    ),
);
const seedNsImportsFrom: <A, B>(aliases: A[], nsImports: Map<A, B>, ns: Map<A, B>) => Map<A, B> =
  _curry(3, <A, B>(aliases: A[], nsImports: Map<A, B>, ns: Map<A, B>) => {
    const $match = aliases;
    if ($match.length === 0) {
      return ns;
    }
    if ($match.length >= 1) {
      const [alias, ...rest] = $match;
      const $match$ = _Map_get(alias, nsImports);
      switch ($match$._tag) {
        case "Some": {
          const { value: members } = $match$;
          return seedNsImportsFrom(rest, nsImports, _Map_set(alias, members, ns));
        }
        case "None": {
          return seedNsImportsFrom(rest, nsImports, ns);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  });
const seedNsImports: <A, B>(nsImports: Map<A, B>, ns: Map<A, B>) => Map<A, B> = _curry(
  2,
  <A, B>(nsImports: Map<A, B>, ns: Map<A, B>) =>
    seedNsImportsFrom(_Map_keys(nsImports), nsImports, ns),
);
/**
 * Remember a variant's payloads so `==` can see a `List` that is not a type
 * argument (ADR 0138). Aliases and opaque types have no constructors.
 */
const noteVariant: <A, B>(
  name: string,
  params: string[],
  ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
  aliasMap: Map<string, AliasInfo>,
  st: St,
) => St = _curry(
  5,
  <A, B>(
    name: string,
    params: string[],
    ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
    aliasMap: Map<string, AliasInfo>,
    st: St,
  ) => {
    const $match = ctors;
    if ($match.length === 0) {
      return st;
    }
    {
      const [arm, st1] = variantArm(params, ctors, st, aliasMap);
      return { ...st1, variants: _Map_set(name, { arms: [arm] }, st1.variants) };
    }
  },
);
/**
 * Local arms win: a type this module declares keeps the payloads it built,
 * and a dep's arm fills in only when this module has none (ADR 0138).
 */
const mergeVariantFrom: <A, B>(keys: A[], extra: Map<A, B>, acc: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], extra: Map<A, B>, acc: Map<A, B>) => {
    const $match = keys;
    if ($match.length === 0) {
      return acc;
    }
    if ($match.length >= 1) {
      const [k, ...rest] = $match;
      if (_Map_has(k, acc)) {
        return mergeVariantFrom(rest, extra, acc);
      } else {
        const $match$ = _Map_get(k, extra);
        switch ($match$._tag) {
          case "Some": {
            const { value: info } = $match$;
            return mergeVariantFrom(rest, extra, _Map_set(k, info, acc));
          }
          case "None": {
            return mergeVariantFrom(rest, extra, acc);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const registerCtorsFrom: <A, F>(
  ctors: ({ fields: CtorField[]; name: A } & F)[],
  typeName: string,
  params: string[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<A, Scheme>,
  st: St,
) => [Map<A, Scheme>, St] = _curry(
  6,
  <A, F>(
    ctors: ({ fields: CtorField[]; name: A } & F)[],
    typeName: string,
    params: string[],
    aliasMap: Map<string, AliasInfo>,
    env: Map<A, Scheme>,
    st: St,
  ) => {
    const $match = ctors;
    if ($match.length === 0) {
      return _tuple(env, st);
    }
    if ($match.length >= 1) {
      const [c, ...rest] = $match;
      const [sc, st1] = ctorScheme(typeName, params, c, st, aliasMap) as [Scheme, St];
      return registerCtorsFrom(rest, typeName, params, aliasMap, _Map_set(c.name, sc, env), st1);
    }
    throw new Error("non-exhaustive match");
  },
);
const registerUserCtorsFrom = (
  stmts: Stmt[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] => {
  const $match = stmts;
  if ($match.length === 0) {
    return _tuple(env, st);
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    switch ($match$._tag) {
      case "SType": {
        const { name, params, ctors } = $match$;
        const [env1, st1] = registerCtorsFrom(ctors, name, params, aliasMap, env, st);
        const st2: St = noteVariant(name, params, ctors, aliasMap, st1);
        return registerUserCtorsFrom(rest, aliasMap, env1, st2);
      }
      default: {
        return registerUserCtorsFrom(rest, aliasMap, env, st);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const registerBuiltinCtorGroup: <A, F>(
  ctors: ({ name: A; fields: CtorField[] } & F)[],
  typeName: string,
  params: string[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<A, Scheme>,
  st: St,
) => [Map<A, Scheme>, St] = _curry(
  6,
  <A, F>(
    ctors: ({ name: A; fields: CtorField[] } & F)[],
    typeName: string,
    params: string[],
    aliasMap: Map<string, AliasInfo>,
    env: Map<A, Scheme>,
    st: St,
  ) => {
    const $match = ctors;
    if ($match.length === 0) {
      return _tuple(env, st);
    }
    if ($match.length >= 1) {
      const [c, ...rest] = $match;
      if (_Map_has(c.name, env)) {
        return registerBuiltinCtorGroup(rest, typeName, params, aliasMap, env, st);
      } else {
        const [sc, st1] = ctorScheme(typeName, params, c, st, aliasMap) as [Scheme, St];
        return registerBuiltinCtorGroup(
          rest,
          typeName,
          params,
          aliasMap,
          _Map_set(c.name, sc, env),
          st1,
        );
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const registerBuiltinCtorsFrom: <A, F, G>(
  decls: ({
    ctors: ({ name: A; fields: CtorField[] } & F)[];
    name: string;
    params: string[];
  } & G)[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<A, Scheme>,
  st: St,
) => [Map<A, Scheme>, St] = _curry(
  4,
  <A, F, G>(
    decls: ({
      ctors: ({ name: A; fields: CtorField[] } & F)[];
      name: string;
      params: string[];
    } & G)[],
    aliasMap: Map<string, AliasInfo>,
    env: Map<A, Scheme>,
    st: St,
  ) => {
    const $match = decls;
    if ($match.length === 0) {
      return _tuple(env, st);
    }
    if ($match.length >= 1) {
      const [d, ...rest] = $match;
      const [env1, st1] = registerBuiltinCtorGroup(d.ctors, d.name, d.params, aliasMap, env, st);
      return registerBuiltinCtorsFrom(rest, aliasMap, env1, st1);
    }
    throw new Error("non-exhaustive match");
  },
);
const registerExternsFrom = (
  stmts: Stmt[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] => {
  const $match = stmts;
  if ($match.length === 0) {
    return _tuple(env, st);
  }
  if ($match.length >= 1) {
    const [s, ...rest] = $match;
    const $match$ = s;
    switch ($match$._tag) {
      case "SExtern": {
        const { name, nameSpan, params, typeExpr, doc } = $match$;
        const [vars, st0] = reduce(
          _curry(2, ([vs, s]: [Map<string, Ty>, St], param: string) => {
            const [v, s1] = freshVar(s);
            return _tuple(_Map_set(param, v, vs), s1);
          }),
          _tuple(new Map<string, Ty>(), st),
          params,
        );
        const [t, , st1] = typeExprToType(
          typeExpr,
          vars,
          st0,
          aliasMap,
          _Set_fromArray([] as string[]),
        );
        const sc: Scheme = generalize(closedScope, t, st1, false);
        return registerExternsFrom(
          rest,
          aliasMap,
          _Map_set(name, sc, env),
          recordBinder(nameSpan, sc.ty, "extern", name, doc, st1),
        );
      }
      default: {
        return registerExternsFrom(rest, aliasMap, env, st);
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const seedImportsFrom: <A, B>(keys: A[], imports: Map<A, B>, env: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], imports: Map<A, B>, env: Map<A, B>) => {
    const $match = keys;
    if ($match.length === 0) {
      return env;
    }
    if ($match.length >= 1) {
      const [k, ...rest] = $match;
      const $match$ = _Map_get(k, imports);
      switch ($match$._tag) {
        case "Some": {
          const { value: sc } = $match$;
          return seedImportsFrom(rest, imports, _Map_set(k, sc, env));
        }
        case "None": {
          return seedImportsFrom(rest, imports, env);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const initialCtx$ = (
  stmts: Stmt[],
  builtins: Map<string, Ty>,
  namespaces: Map<string, Map<string, Ty>>,
  open: boolean,
  imports: ModuleImports,
  plugins: {
    bindingType: Option<
      (
        a: Expr,
        b: Ty,
        c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> },
      ) => Option<string>
    >;
    dtsBinding: Option<
      (
        a: string,
        b: Expr,
        c: Ty,
        d: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> },
      ) => Option<string>
    >;
    format: Option<(a: Expr) => Option<Expr>>;
    formatDoc: Option<
      (
        a: Expr,
        b: {
          exprD: (a: Expr) => Doc;
          memberD: (a: Expr) => Doc;
          flat: (a: Doc) => string;
          strLit: (a: string) => string;
          sourceText: (a: number, b: number) => string;
          commented: (a: Expr) => boolean;
        },
      ) => Option<Doc>
    >;
    inferCall: Option<
      (
        a: Expr,
        b: Expr[],
        c: Option<string>,
        d: {
          tv: Map<number, Map<number, Ty>>;
          lits: Map<number, Map<number, Lits>>;
          rv: Map<number, Map<number, Row>>;
          next: number;
          recorded: {
            cur: {
              span: { start: number; end: number };
              ty: Ty;
              sym: Option<{ kind: string; name: string; doc: Option<string> }>;
            }[];
            full: {
              span: { start: number; end: number };
              ty: Ty;
              sym: Option<{ kind: string; name: string; doc: Option<string> }>;
            }[][];
          };
          letSpans: Map<number, { start: number; end: number }>;
          letUses: Map<number, Ty[]>;
          eqVars: Set<number>;
          ordVars: Set<number>;
          eqRows: Set<number>;
          ordRows: Set<number>;
          variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
          marks: Map<number, string>;
        },
        e: {
          inferExpr: (
            a: Expr,
            b: {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
          ) => Result<
            [
              Ty,
              {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
            ],
            {
              message: string;
              start: number;
              end: number;
              help: Option<string>;
              suggestions: { title: string; start: number; end: number; replaceWith: string }[];
            }
          >;
          inferMixed: (
            a: Expr,
            b: (a: Ty) => boolean,
            c: {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
          ) => Result<
            [
              Ty,
              {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
            ],
            {
              message: string;
              start: number;
              end: number;
              help: Option<string>;
              suggestions: { title: string; start: number; end: number; replaceWith: string }[];
            }
          >;
          unify: (
            a: Ty,
            b: Ty,
            c: {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
            d: { start: number; end: number },
          ) => Result<
            {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
            {
              message: string;
              start: number;
              end: number;
              help: Option<string>;
              suggestions: { title: string; start: number; end: number; replaceWith: string }[];
            }
          >;
          passTo: (
            a: Ty,
            b: Ty,
            c: {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
            d: { start: number; end: number },
          ) => Result<
            {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
            {
              message: string;
              start: number;
              end: number;
              help: Option<string>;
              suggestions: { title: string; start: number; end: number; replaceWith: string }[];
            }
          >;
        },
      ) => Result<
        Option<
          [
            Ty,
            {
              tv: Map<number, Map<number, Ty>>;
              lits: Map<number, Map<number, Lits>>;
              rv: Map<number, Map<number, Row>>;
              next: number;
              recorded: {
                cur: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[];
                full: {
                  span: { start: number; end: number };
                  ty: Ty;
                  sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                }[][];
              };
              letSpans: Map<number, { start: number; end: number }>;
              letUses: Map<number, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<number, string>;
            },
          ]
        >,
        {
          message: string;
          start: number;
          end: number;
          help: Option<string>;
          suggestions: { title: string; start: number; end: number; replaceWith: string }[];
        }
      >
    >;
    name: string;
    parse: Option<
      (
        a: { tok: Tok; start: number; end: number; doc: Option<string> }[],
        b: number,
        c: (
          a: { tok: Tok; start: number; end: number; doc: Option<string> }[],
          b: number,
        ) => Result<[Expr, number], { message: string; start: number; end: number }>,
      ) => Result<Option<[Expr, number]>, { message: string; start: number; end: number }>
    >;
    typeNames: [string, string][];
  }[],
): [Ctx, St] => {
  const st0: St = mkSt(1000);
  const ops: Map<string, Scheme> = seedBuiltins(builtins, st0);
  const aliasMap: Map<string, AliasInfo> = scopeAliases(stmts, imports.quals, imports.named);
  const [env1, st1] = registerUserCtorsFrom(stmts, aliasMap, ops, st0);
  const [env2, st2] = registerBuiltinCtorsFrom(builtinDeclsFor(stmts), aliasMap, env1, st1);
  const [env3, st3] = registerExternsFrom(stmts, aliasMap, env2, st2);
  const localNames: Set<string> = localBinderNames(stmts);
  return _tuple(
    {
      env: seedImportsFrom(_Map_keys(imports.values), imports.values, env3),
      open: open,
      ns: seedNsImports(imports.namespaces, seedNs(namespaces, st0)),
      aliasMap: aliasMap,
      plugins: plugins,
      ops: ops,
      loopStack: [] as Ty[][],
      finding: false,
      widened: new Set<number>(),
      isLocal: false,
      letOwner: new Map<
        string,
        {
          letAt: { end: number; start: number };
          letScheme: {
            eq: number[];
            eqRows: number[];
            gpu: boolean;
            ord: number[];
            ordRows: number[];
            rvars: number[];
            ty: Ty;
            vars: number[];
          };
        }
      >(),
      localNames: localNames,
      scopeNames: _Set_toArray(localNames),
    },
    {
      ...st3,
      variants: mergeVariantFrom(_Map_keys(imports.variants), imports.variants, st3.variants),
    },
  );
};
/**
 * The context and the state in which the module's `let`s are inferred.
 */
export const initialCtx: _Curry<
  [
    stmts: Stmt[],
    builtins: Map<string, Ty>,
    namespaces: Map<string, Map<string, Ty>>,
    open: boolean,
    imports: ModuleImports,
    plugins: {
      bindingType: Option<
        (
          a: Expr,
          b: Ty,
          c: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> },
        ) => Option<string>
      >;
      dtsBinding: Option<
        (
          a: string,
          b: Expr,
          c: Ty,
          d: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> },
        ) => Option<string>
      >;
      format: Option<(a: Expr) => Option<Expr>>;
      formatDoc: Option<
        (
          a: Expr,
          b: {
            exprD: (a: Expr) => Doc;
            memberD: (a: Expr) => Doc;
            flat: (a: Doc) => string;
            strLit: (a: string) => string;
            sourceText: (a: number, b: number) => string;
            commented: (a: Expr) => boolean;
          },
        ) => Option<Doc>
      >;
      inferCall: Option<
        (
          a: Expr,
          b: Expr[],
          c: Option<string>,
          d: {
            tv: Map<number, Map<number, Ty>>;
            lits: Map<number, Map<number, Lits>>;
            rv: Map<number, Map<number, Row>>;
            next: number;
            recorded: {
              cur: {
                span: { start: number; end: number };
                ty: Ty;
                sym: Option<{ kind: string; name: string; doc: Option<string> }>;
              }[];
              full: {
                span: { start: number; end: number };
                ty: Ty;
                sym: Option<{ kind: string; name: string; doc: Option<string> }>;
              }[][];
            };
            letSpans: Map<number, { start: number; end: number }>;
            letUses: Map<number, Ty[]>;
            eqVars: Set<number>;
            ordVars: Set<number>;
            eqRows: Set<number>;
            ordRows: Set<number>;
            variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
            marks: Map<number, string>;
          },
          e: {
            inferExpr: (
              a: Expr,
              b: {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
            ) => Result<
              [
                Ty,
                {
                  tv: Map<number, Map<number, Ty>>;
                  lits: Map<number, Map<number, Lits>>;
                  rv: Map<number, Map<number, Row>>;
                  next: number;
                  recorded: {
                    cur: {
                      span: { start: number; end: number };
                      ty: Ty;
                      sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                    }[];
                    full: {
                      span: { start: number; end: number };
                      ty: Ty;
                      sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                    }[][];
                  };
                  letSpans: Map<number, { start: number; end: number }>;
                  letUses: Map<number, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<number, string>;
                },
              ],
              {
                message: string;
                start: number;
                end: number;
                help: Option<string>;
                suggestions: { title: string; start: number; end: number; replaceWith: string }[];
              }
            >;
            inferMixed: (
              a: Expr,
              b: (a: Ty) => boolean,
              c: {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
            ) => Result<
              [
                Ty,
                {
                  tv: Map<number, Map<number, Ty>>;
                  lits: Map<number, Map<number, Lits>>;
                  rv: Map<number, Map<number, Row>>;
                  next: number;
                  recorded: {
                    cur: {
                      span: { start: number; end: number };
                      ty: Ty;
                      sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                    }[];
                    full: {
                      span: { start: number; end: number };
                      ty: Ty;
                      sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                    }[][];
                  };
                  letSpans: Map<number, { start: number; end: number }>;
                  letUses: Map<number, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<number, string>;
                },
              ],
              {
                message: string;
                start: number;
                end: number;
                help: Option<string>;
                suggestions: { title: string; start: number; end: number; replaceWith: string }[];
              }
            >;
            unify: (
              a: Ty,
              b: Ty,
              c: {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
              d: { start: number; end: number },
            ) => Result<
              {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
              {
                message: string;
                start: number;
                end: number;
                help: Option<string>;
                suggestions: { title: string; start: number; end: number; replaceWith: string }[];
              }
            >;
            passTo: (
              a: Ty,
              b: Ty,
              c: {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
              d: { start: number; end: number },
            ) => Result<
              {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
              {
                message: string;
                start: number;
                end: number;
                help: Option<string>;
                suggestions: { title: string; start: number; end: number; replaceWith: string }[];
              }
            >;
          },
        ) => Result<
          Option<
            [
              Ty,
              {
                tv: Map<number, Map<number, Ty>>;
                lits: Map<number, Map<number, Lits>>;
                rv: Map<number, Map<number, Row>>;
                next: number;
                recorded: {
                  cur: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[];
                  full: {
                    span: { start: number; end: number };
                    ty: Ty;
                    sym: Option<{ kind: string; name: string; doc: Option<string> }>;
                  }[][];
                };
                letSpans: Map<number, { start: number; end: number }>;
                letUses: Map<number, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<number, string>;
              },
            ]
          >,
          {
            message: string;
            start: number;
            end: number;
            help: Option<string>;
            suggestions: { title: string; start: number; end: number; replaceWith: string }[];
          }
        >
      >;
      name: string;
      parse: Option<
        (
          a: { tok: Tok; start: number; end: number; doc: Option<string> }[],
          b: number,
          c: (
            a: { tok: Tok; start: number; end: number; doc: Option<string> }[],
            b: number,
          ) => Result<[Expr, number], { message: string; start: number; end: number }>,
        ) => Result<Option<[Expr, number]>, { message: string; start: number; end: number }>
      >;
      typeNames: [string, string][];
    }[],
  ],
  [Ctx, St]
> = _curry(6, initialCtx$);
