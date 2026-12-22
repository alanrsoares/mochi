import type { Tok } from "../lexer/lexer";
import type { CtorField, Expr, Stmt, TypeExpr } from "../ast/ast";
import type { Row, St, Ty } from "./types";
import type { Doc } from "../doc/doc";
import type { AliasInfo, Scheme } from "./schemes";

/**
 * What a module gets from the modules it imports.
 */
export type ModuleImports = {
  values: Map<string, Scheme>;
  namespaces: Map<string, Map<string, Scheme>>;
  quals: Map<string, { types: Set<string>; aliases: Map<string, AliasInfo> }>;
  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
};

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_match,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_toArray,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  _tuple,
  eq,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { builtinDeclsFor } from "../ast/ctors";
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
 * The payloads of imported variants, so `==` can see a `List` in one
 * (ADR 0138).
 * The imports of a module that imports nothing.
 */
export const noImports = {
  values: new Map<string, Scheme>(),
  namespaces: new Map<string, Map<string, Scheme>>(),
  quals: noQuals,
  variants: new Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>(),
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
const seedBuiltinsFrom = (
  keys: string[],
  builtins: Map<string, Ty>,
  env: Map<string, Scheme>,
  st: St,
): Map<string, Scheme> =>
  ((_v) =>
    _v.length === 0
      ? env
      : _v.length >= 1
        ? (([n, ...rest]) =>
            _Option_match(
              _Map_get(n, builtins),
              () => seedBuiltinsFrom(rest, builtins, env, st),
              (t) =>
                seedBuiltinsFrom(
                  rest,
                  builtins,
                  _Map_set(n, obligateBuiltin(n, generalize(env, t, st, true)), env),
                  st,
                ),
            ))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(keys);
const seedBuiltins = (
  builtins: Map<string, Ty>,
  env: Map<string, Scheme>,
  st: St,
): Map<string, Scheme> => seedBuiltinsFrom(_Map_keys(builtins), builtins, env, st);
const seedNsMembersFrom: <A, B, C>(
  keys: A[],
  members: Map<A, Ty>,
  env: Map<B, { ty: Ty; rvars: number[]; vars: number[] } & C>,
  st: St,
  acc: Map<A, Scheme>,
) => Map<A, Scheme> = _curry(
  5,
  <A, B, C>(
    keys: A[],
    members: Map<A, Ty>,
    env: Map<B, { ty: Ty; rvars: number[]; vars: number[] } & C>,
    st: St,
    acc: Map<A, Scheme>,
  ) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([m, ...rest]) =>
              _Option_match(
                _Map_get(m, members),
                () => seedNsMembersFrom(rest, members, env, st, acc),
                (t) =>
                  seedNsMembersFrom(
                    rest,
                    members,
                    env,
                    st,
                    _Map_set(m, generalize(env, t, st, true), acc),
                  ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
);
const seedNsFrom: <A, B, C, D>(
  nsNames: A[],
  namespaces: Map<A, Map<B, Ty>>,
  env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
  st: St,
  acc: Map<A, Map<B, Scheme>>,
) => Map<A, Map<B, Scheme>> = _curry(
  5,
  <A, B, C, D>(
    nsNames: A[],
    namespaces: Map<A, Map<B, Ty>>,
    env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
    st: St,
    acc: Map<A, Map<B, Scheme>>,
  ) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([nsName, ...rest]) =>
              _Option_match(
                _Map_get(nsName, namespaces),
                () => seedNsFrom(rest, namespaces, env, st, acc),
                (members) =>
                  seedNsFrom(
                    rest,
                    namespaces,
                    env,
                    st,
                    _Map_set(
                      nsName,
                      seedNsMembersFrom(_Map_keys(members), members, env, st, new Map<B, Scheme>()),
                      acc,
                    ),
                  ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(nsNames),
);
const seedNs: <A, B, C, D>(
  namespaces: Map<A, Map<B, Ty>>,
  env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
  st: St,
) => Map<A, Map<B, Scheme>> = _curry(
  3,
  <A, B, C, D>(
    namespaces: Map<A, Map<B, Ty>>,
    env: Map<C, { ty: Ty; rvars: number[]; vars: number[] } & D>,
    st: St,
  ) => seedNsFrom(_Map_keys(namespaces), namespaces, env, st, new Map<A, Map<B, Scheme>>()),
);
const seedNsImportsFrom: <A, B>(aliases: A[], nsImports: Map<A, B>, ns: Map<A, B>) => Map<A, B> =
  _curry(3, <A, B>(aliases: A[], nsImports: Map<A, B>, ns: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? ns
        : _v.length >= 1
          ? (([alias, ...rest]) =>
              _Option_match(
                _Map_get(alias, nsImports),
                () => seedNsImportsFrom(rest, nsImports, ns),
                (members) => seedNsImportsFrom(rest, nsImports, _Map_set(alias, members, ns)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(aliases),
  );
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
  ) =>
    ((_v) =>
      _v.length === 0
        ? st
        : (([arm, st1]: [{ params: Ty[]; fields: Ty[] }, St]) => ({
            ...st1,
            variants: _Map_set(name, { arms: [arm] }, st1.variants),
          }))(variantArm(params, ctors, st, aliasMap)))(ctors),
);
/**
 * Local arms win: a type this module declares keeps the payloads it built,
 * and a dep's arm fills in only when this module has none (ADR 0138).
 */
const mergeVariantFrom: <A, B>(keys: A[], extra: Map<A, B>, acc: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], extra: Map<A, B>, acc: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? acc
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Map_has(k, acc)
                ? mergeVariantFrom(rest, extra, acc)
                : _Option_match(
                    _Map_get(k, extra),
                    () => mergeVariantFrom(rest, extra, acc),
                    (info) => mergeVariantFrom(rest, extra, _Map_set(k, info, acc)),
                  ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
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
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(env, st)
        : _v.length >= 1
          ? (([c, ...rest]) =>
              (([sc, st1]: [Scheme, St]) =>
                registerCtorsFrom(
                  rest,
                  typeName,
                  params,
                  aliasMap,
                  _Map_set(c.name, sc, env),
                  st1,
                ))(ctorScheme(typeName, params, c, st, aliasMap) as [Scheme, St]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(ctors),
);
const registerUserCtorsFrom = (
  stmts: Stmt[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(env, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SType"
                ? (({ name, params, ctors }) =>
                    (([env1, st1]: [Map<string, Scheme>, St]) => {
                      const st2: St = noteVariant(name, params, ctors, aliasMap, st1);
                      return registerUserCtorsFrom(rest, aliasMap, env1, st2);
                    })(registerCtorsFrom(ctors, name, params, aliasMap, env, st)))(_v)
                : registerUserCtorsFrom(rest, aliasMap, env, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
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
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(env, st)
        : _v.length >= 1
          ? (([c, ...rest]) =>
              _Map_has(c.name, env)
                ? registerBuiltinCtorGroup(rest, typeName, params, aliasMap, env, st)
                : (([sc, st1]: [Scheme, St]) =>
                    registerBuiltinCtorGroup(
                      rest,
                      typeName,
                      params,
                      aliasMap,
                      _Map_set(c.name, sc, env),
                      st1,
                    ))(ctorScheme(typeName, params, c, st, aliasMap) as [Scheme, St]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(ctors),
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
  ) =>
    ((_v) =>
      _v.length === 0
        ? _tuple(env, st)
        : _v.length >= 1
          ? (([d, ...rest]) =>
              (([env1, st1]: [Map<A, Scheme>, St]) =>
                registerBuiltinCtorsFrom(rest, aliasMap, env1, st1))(
                registerBuiltinCtorGroup(d.ctors, d.name, d.params, aliasMap, env, st),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(decls),
);
const registerExternsFrom = (
  stmts: Stmt[],
  aliasMap: Map<string, AliasInfo>,
  env: Map<string, Scheme>,
  st: St,
): [Map<string, Scheme>, St] =>
  ((_v) =>
    _v.length === 0
      ? _tuple(env, st)
      : _v.length >= 1
        ? (([s, ...rest]) =>
            ((_v) =>
              _v._tag === "SExtern"
                ? (({ name, nameSpan, params, typeExpr, doc }) =>
                    (([vars, st0]: [Map<string, Ty>, St]) =>
                      (([t, , st1]: [Ty, Map<string, Ty>, St]) => {
                        const sc: Scheme = generalize(env, t, st1, false);
                        return registerExternsFrom(
                          rest,
                          aliasMap,
                          _Map_set(name, sc, env),
                          recordBinder(nameSpan, sc.ty, "extern", name, doc, st1),
                        );
                      })(
                        typeExprToType(
                          typeExpr,
                          vars,
                          st0,
                          aliasMap,
                          _Set_fromArray([] as string[]),
                        ),
                      ))(
                      reduce(
                        _curry(2, ([vs, s]: [Map<string, Ty>, St], param: string) =>
                          (([v, s1]: [Ty, St]) => _tuple(_Map_set(param, v, vs), s1))(freshVar(s)),
                        ),
                        _tuple(new Map<string, Ty>(), st),
                        params,
                      ),
                    ))(_v)
                : registerExternsFrom(rest, aliasMap, env, st))(s))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(stmts);
const seedImportsFrom: <A, B>(keys: A[], imports: Map<A, B>, env: Map<A, B>) => Map<A, B> = _curry(
  3,
  <A, B>(keys: A[], imports: Map<A, B>, env: Map<A, B>) =>
    ((_v) =>
      _v.length === 0
        ? env
        : _v.length >= 1
          ? (([k, ...rest]) =>
              _Option_match(
                _Map_get(k, imports),
                () => seedImportsFrom(rest, imports, env),
                (sc) => seedImportsFrom(rest, imports, _Map_set(k, sc, env)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(keys),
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
          letSpans: Map<string, { start: number; end: number }>;
          letUses: Map<string, Ty[]>;
          eqVars: Set<number>;
          ordVars: Set<number>;
          eqRows: Set<number>;
          ordRows: Set<number>;
          variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
          marks: Map<string, string>;
        },
        e: {
          inferExpr: (
            a: Expr,
            b: {
              tv: Map<number, Map<number, Ty>>;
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
              letSpans: Map<string, { start: number; end: number }>;
              letUses: Map<string, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<string, string>;
            },
          ) => Result<
            [
              Ty,
              {
                tv: Map<number, Map<number, Ty>>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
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
              letSpans: Map<string, { start: number; end: number }>;
              letUses: Map<string, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<string, string>;
            },
            d: { start: number; end: number },
          ) => Result<
            {
              tv: Map<number, Map<number, Ty>>;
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
              letSpans: Map<string, { start: number; end: number }>;
              letUses: Map<string, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<string, string>;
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
              letSpans: Map<string, { start: number; end: number }>;
              letUses: Map<string, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<string, string>;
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
  }[],
): [
  {
    env: Map<string, Scheme>;
    open: boolean;
    ns: Map<string, Map<string, Scheme>>;
    aliasMap: Map<string, AliasInfo>;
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
            letSpans: Map<string, { start: number; end: number }>;
            letUses: Map<string, Ty[]>;
            eqVars: Set<number>;
            ordVars: Set<number>;
            eqRows: Set<number>;
            ordRows: Set<number>;
            variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
            marks: Map<string, string>;
          },
          e: {
            inferExpr: (
              a: Expr,
              b: {
                tv: Map<number, Map<number, Ty>>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
              },
            ) => Result<
              [
                Ty,
                {
                  tv: Map<number, Map<number, Ty>>;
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
                  letSpans: Map<string, { start: number; end: number }>;
                  letUses: Map<string, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<string, string>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
              },
              d: { start: number; end: number },
            ) => Result<
              {
                tv: Map<number, Map<number, Ty>>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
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
    }[];
    ops: Map<string, Scheme>;
    loopStack: Ty[][];
    letOwner: Map<string, { end: number; start: number }>;
    localNames: Set<string>;
    scopeNames: string[];
  },
  St,
] => {
  const st0: St = mkSt(1000);
  const ops: Map<string, Scheme> = seedBuiltins(builtins, new Map<string, Scheme>(), st0);
  const aliasMap: Map<string, AliasInfo> = scopeAliases(stmts, imports.quals);
  return (([env1, st1]: [Map<string, Scheme>, St]) =>
    (([env2, st2]: [Map<string, Scheme>, St]) =>
      (([env3, st3]: [Map<string, Scheme>, St]) => {
        const localNames: Set<string> = localBinderNames(stmts);
        return _tuple(
          {
            env: seedImportsFrom(_Map_keys(imports.values), imports.values, env3),
            open: open,
            ns: seedNsImports(imports.namespaces, seedNs(namespaces, ops, st0)),
            aliasMap: aliasMap,
            plugins: plugins,
            ops: ops,
            loopStack: [] as Ty[][],
            letOwner: new Map<string, { end: number; start: number }>(),
            localNames: localNames,
            scopeNames: _Set_toArray(localNames),
          },
          {
            ...st3,
            variants: mergeVariantFrom(_Map_keys(imports.variants), imports.variants, st3.variants),
          },
        );
      })(registerExternsFrom(stmts, aliasMap, env2, st2)))(
      registerBuiltinCtorsFrom(builtinDeclsFor(stmts), aliasMap, env1, st1),
    ))(registerUserCtorsFrom(stmts, aliasMap, ops, st0));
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
            letSpans: Map<string, { start: number; end: number }>;
            letUses: Map<string, Ty[]>;
            eqVars: Set<number>;
            ordVars: Set<number>;
            eqRows: Set<number>;
            ordRows: Set<number>;
            variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
            marks: Map<string, string>;
          },
          e: {
            inferExpr: (
              a: Expr,
              b: {
                tv: Map<number, Map<number, Ty>>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
              },
            ) => Result<
              [
                Ty,
                {
                  tv: Map<number, Map<number, Ty>>;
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
                  letSpans: Map<string, { start: number; end: number }>;
                  letUses: Map<string, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<string, string>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
              },
              d: { start: number; end: number },
            ) => Result<
              {
                tv: Map<number, Map<number, Ty>>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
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
                letSpans: Map<string, { start: number; end: number }>;
                letUses: Map<string, Ty[]>;
                eqVars: Set<number>;
                ordVars: Set<number>;
                eqRows: Set<number>;
                ordRows: Set<number>;
                variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                marks: Map<string, string>;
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
    }[],
  ],
  [
    {
      env: Map<string, Scheme>;
      open: boolean;
      ns: Map<string, Map<string, Scheme>>;
      aliasMap: Map<string, AliasInfo>;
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
              letSpans: Map<string, { start: number; end: number }>;
              letUses: Map<string, Ty[]>;
              eqVars: Set<number>;
              ordVars: Set<number>;
              eqRows: Set<number>;
              ordRows: Set<number>;
              variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
              marks: Map<string, string>;
            },
            e: {
              inferExpr: (
                a: Expr,
                b: {
                  tv: Map<number, Map<number, Ty>>;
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
                  letSpans: Map<string, { start: number; end: number }>;
                  letUses: Map<string, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<string, string>;
                },
              ) => Result<
                [
                  Ty,
                  {
                    tv: Map<number, Map<number, Ty>>;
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
                    letSpans: Map<string, { start: number; end: number }>;
                    letUses: Map<string, Ty[]>;
                    eqVars: Set<number>;
                    ordVars: Set<number>;
                    eqRows: Set<number>;
                    ordRows: Set<number>;
                    variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                    marks: Map<string, string>;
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
                  letSpans: Map<string, { start: number; end: number }>;
                  letUses: Map<string, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<string, string>;
                },
                d: { start: number; end: number },
              ) => Result<
                {
                  tv: Map<number, Map<number, Ty>>;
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
                  letSpans: Map<string, { start: number; end: number }>;
                  letUses: Map<string, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<string, string>;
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
                  letSpans: Map<string, { start: number; end: number }>;
                  letUses: Map<string, Ty[]>;
                  eqVars: Set<number>;
                  ordVars: Set<number>;
                  eqRows: Set<number>;
                  ordRows: Set<number>;
                  variants: Map<string, { arms: { params: Ty[]; fields: Ty[] }[] }>;
                  marks: Map<string, string>;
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
      }[];
      ops: Map<string, Scheme>;
      loopStack: Ty[][];
      letOwner: Map<string, { end: number; start: number }>;
      localNames: Set<string>;
      scopeNames: string[];
    },
    St,
  ]
> = _curry(6, initialCtx$);
