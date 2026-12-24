import type { Ctor, Expr, MatchArm, Name, PatField, Pattern, Stmt } from "../ast/ast";
import type { SpanAt, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { MonoLib } from "./mono";

/**
 * One inferred module of the graph, in dependency order, the entry last.
 * `deps` maps each import's `from` to the path of its module.
 */
export type LinkModule = {
  path: string;
  deps: Map<string, string>;
  stmts: Stmt[];
  env: Map<string, Scheme>;
  typed: TypeAt[];
};
export type LinkErr = { message: string; start: number; end: number };
/**
 * The linked program: one module's statements, scheme env and span table.
 */
export type Linked = { stmts: Stmt[]; env: Map<string, Scheme>; typed: TypeAt[] };
export type TypeDecl = { path: string; host: boolean };
export type LinkState = {
  names: Map<string, Map<string, string>>;
  decls: Map<string, TypeDecl>;
  stmts: Stmt[];
  env: Map<string, Scheme>;
  typed: TypeAt[];
  errs: HookErr[];
};

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_flatMap,
  _Array_get,
  _Array_reverse,
  _Array_some,
  _Array_take,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Option_flatMap,
  _Option_isNone,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Str_join,
  _Str_split,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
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
  _pSame,
  _tuple,
  concat,
  eq,
  length,
  map,
  reduce,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { mapChildren } from "../ast/walk";
import { freeRefs } from "../ast/names";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { preludeRenames, refKey, rename } from "./mono";

const lastSegs = (k: number, path: string): string =>
  _Str_join("/", _Array_reverse(_Array_take(k, _Array_reverse(_Str_split("/", path)))));
const tailsOf: (paths: string[]) => Map<string, string> = (paths: string[]) =>
  _Map_fromEntries(
    map(
      (p: string) =>
        _tuple(
          p,
          (() => {
            let $k: number = 1;
            while (true) {
              const k = $k;
              {
                const t: string = lastSegs(k, p);
                if (
                  !_Array_some((q: string) => q !== p && lastSegs(k, q) === t, paths) ||
                  t === p
                ) {
                  return t;
                } else {
                  $k = k + 1;
                  continue;
                }
              }
            }
          })(),
        ),
      paths,
    ),
  );
const errAt = (message: string, sp: SpanAt): HookErr => ({
  message: message,
  start: sp.start,
  end: sp.end,
});
const unqualPat = (p: Pattern, scope: Map<string, string>): Pattern => {
  const $match = p;
  switch ($match._tag) {
    case "PCtor": {
      const { ctor: c, args, ns, span: sp } = $match;
      return Ast.PCtor(
        _Option_unwrapOr(
          c,
          _Map_get(
            _Option_mapOr(c, (a: string) => `${a}.${c}`, ns),
            scope,
          ),
        ),
        map((q: Pattern) => unqualPat(q, scope), args),
        None as Option<string>,
        sp,
      );
    }
    case "PAs": {
      const { pat: q, name: n, nameSpan: nsp, span: sp } = $match;
      return Ast.PAs(unqualPat(q, scope), n, nsp, sp);
    }
    case "PTuple": {
      const { elems: ps, span: sp } = $match;
      return Ast.PTuple(
        map((q: Pattern) => unqualPat(q, scope), ps),
        sp,
      );
    }
    case "PRecord": {
      const { fields: fs, span: sp } = $match;
      return Ast.PRecord(
        map((f: PatField) => ({ ...f, pat: unqualPat(f.pat, scope) }), fs),
        sp,
      );
    }
    case "PArr": {
      const { elems: ps, rest, span: sp } = $match;
      return Ast.PArr(
        map((q: Pattern) => unqualPat(q, scope), ps),
        _Option_map((q: Pattern) => unqualPat(q, scope), rest),
        sp,
      );
    }
    case "PList": {
      const { elems: ps, rest, span: sp } = $match;
      return Ast.PList(
        map((q: Pattern) => unqualPat(q, scope), ps),
        _Option_map((q: Pattern) => unqualPat(q, scope), rest),
        sp,
      );
    }
    case "POr": {
      const { alts: ps, span: sp } = $match;
      return Ast.POr(
        map((q: Pattern) => unqualPat(q, scope), ps),
        sp,
      );
    }
    default: {
      return p;
    }
  }
};
const unqual = (e: Expr, scope: Map<string, string>): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return Ast.EMatch(
        unqual(scrut, scope),
        map(
          (a: MatchArm) => ({
            pattern: unqualPat(a.pattern, scope),
            guard: _Option_map((g: Expr) => unqual(g, scope), a.guard),
            body: unqual(a.body, scope),
          }),
          arms,
        ),
        sp,
      );
    }
    default: {
      return mapChildren(e, (x: Expr) => unqual(x, scope));
    }
  }
};
const scopeOf = (m: LinkModule, own: Map<string, string>, st: LinkState): Map<string, string> =>
  reduce(
    _curry(2, (scope: Map<string, string>, s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SImport": {
          const { names, from } = $match;
          const target: Map<string, string> = _Option_unwrapOr(
            new Map<string, string>(),
            _Option_flatMap((p: string) => _Map_get(p, st.names), _Map_get(from, m.deps)),
          );
          return reduce(
            _curry(2, (acc: Map<string, string>, nm: Name) =>
              _Option_mapOr(
                acc,
                (x: string) => _Map_set(nm.name, x, acc),
                _Map_get(nm.name, target),
              ),
            ),
            scope,
            names,
          );
        }
        case "SImportNs": {
          const { alias, from } = $match;
          const path: string = _Option_unwrapOr(from, _Map_get(from, m.deps));
          const values: Map<string, string> = _Option_unwrapOr(
            new Map<string, string>(),
            _Map_get(path, st.names),
          );
          return reduce(
            _curry(2, (acc: Map<string, string>, n: string) =>
              _Option_mapOr(
                acc,
                (x: string) => _Map_set(`${alias.name}.${n}`, x, acc),
                _Map_get(n, values),
              ),
            ),
            scope,
            _Map_keys(values),
          );
        }
        default: {
          return scope;
        }
      }
    }),
    own,
    m.stmts,
  );
const linkValue = (value: Expr, scope: Map<string, string>, entry: boolean): [Expr, HookErr[]] => {
  const renames: Map<string, string> = _Map_fromEntries(
    concat(
      _Array_flatMap(
        (r: [string, SpanAt]) =>
          (([g, sp]: [string, SpanAt]) =>
            ((_v) =>
              _v._tag === "Some" && (({ value: x }) => x !== g)(_v)
                ? (({ value: x }) => [_tuple(refKey(g, sp), x)])(_v)
                : ([] as [string, string][]))(_Map_get(g, scope)))(r),
        freeRefs(value, new Set<string>()),
      ),
      entry ? ([] as [string, string][]) : preludeRenames(value, (n: string) => _Map_has(n, scope)),
    ),
  );
  const linked: Expr = _Map_size(renames) === 0 ? value : rename(value, renames);
  const left: HookErr[] = _Array_flatMap(
    (r: [string, SpanAt]) =>
      (([g, sp]: [string, SpanAt]) =>
        ((_v) =>
          _v._tag === "Some" && (({ value: x }) => x !== g)(_v)
            ? (({ value: x }) => [errAt(`wasm: cannot link the reference to '${g}' here`, sp)])(_v)
            : ([] as HookErr[]))(_Map_get(g, scope)))(r),
    freeRefs(linked, new Set<string>()),
  );
  return _tuple(unqual(linked, scope), left);
};
const declare = (m: LinkModule, st: LinkState): LinkState =>
  reduce(
    _curry(2, (acc: LinkState, d: [string, SpanAt, boolean]) =>
      (([n, sp, host]: [string, SpanAt, boolean]) =>
        ((_v) =>
          _v._tag === "Some" &&
          (({ value: prior }) => prior.path !== m.path && !(prior.host && host))(_v)
            ? (({ value: prior }) => ({
                ...acc,
                errs: concat(acc.errs, [
                  errAt(
                    `wasm: '${n}' is declared in both '${prior.path}' and '${m.path}' (variant types have one name across a program)`,
                    sp,
                  ),
                ]),
              }))(_v)
            : { ...acc, decls: _Map_set(n, { path: m.path, host: host }, acc.decls) })(
          _Map_get(n, acc.decls),
        ))(d),
    ),
    st,
    _Array_flatMap(
      (s: Stmt) =>
        ((_v) =>
          _v._tag === "SType" && _v.alias._tag === "None" && _v.aliasType._tag === "None"
            ? (({ name, nameSpan: nsp, ctors }) => [_tuple(name, nsp, eq(ctors, [] as Ctor[]))])(
                _v as Extract<Stmt, { _tag: "SType" }> & {
                  alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
                  aliasType: Extract<
                    Extract<Stmt, { _tag: "SType" }>["aliasType"],
                    { _tag: "None" }
                  >;
                },
              )
            : ([] as [string, SpanAt, boolean][]))(s),
      m.stmts,
    ),
  );
const linkModule = (st: LinkState, m: LinkModule, tail: Option<string>): LinkState => {
  const entry: boolean = _Option_isNone(tail);
  const prefix: string = _Option_mapOr("", (t: string) => `${t}:`, tail);
  const own: Map<string, string> = _Map_fromEntries(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n } = $match;
          return [_tuple(n, `${prefix}${n}`)];
        }
        case "SExtern": {
          const { name: n } = $match;
          return [_tuple(n, `${prefix}${n}`)];
        }
        case "SType": {
          const { ctors: cs } = $match;
          return map((c: Ctor) => _tuple(c.name, `${prefix}${c.name}`), cs);
        }
        default: {
          return [] as [string, string][];
        }
      }
    }, m.stmts),
  );
  const declared: LinkState = declare(m, st);
  const scope: Map<string, string> = scopeOf(m, own, declared);
  const linked: [Stmt, HookErr[]][] = _Array_flatMap(
    (s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet"
          ? (({ name: n, nameSpan: nsp, annot, value, exported, doc, span: sp }) =>
              (([v, errs]: [Expr, HookErr[]]) => [
                _tuple(
                  Ast.SLet(
                    _Option_unwrapOr(n, _Map_get(n, own)),
                    nsp,
                    annot,
                    v,
                    exported && entry,
                    doc,
                    sp,
                  ),
                  errs,
                ),
              ])(linkValue(value, scope, entry)))(_v)
          : _v._tag === "SExtern"
            ? (({
                name: n,
                nameSpan: nsp,
                params: ps,
                typeExpr: te,
                module: md,
                imported: imp,
                hostWords: words,
                exported,
                doc,
                span: sp,
              }) => [
                _tuple(
                  Ast.SExtern(
                    _Option_unwrapOr(n, _Map_get(n, own)),
                    nsp,
                    ps,
                    te,
                    md,
                    imp,
                    words,
                    exported && entry,
                    doc,
                    sp,
                  ),
                  [] as HookErr[],
                ),
              ])(_v)
            : _v._tag === "SType"
              ? (({
                  name: n,
                  nameSpan: nsp,
                  params: ps,
                  ctors: cs,
                  alias: al,
                  aliasType: at,
                  exported,
                  doc,
                  span: sp,
                }) => [
                  _tuple(
                    Ast.SType(
                      n,
                      nsp,
                      ps,
                      map(
                        (c: Ctor) => ({
                          ...c,
                          name: _Option_unwrapOr(c.name, _Map_get(c.name, own)),
                        }),
                        cs,
                      ),
                      al,
                      at,
                      exported,
                      doc,
                      sp,
                    ),
                    [] as HookErr[],
                  ),
                ])(_v)
              : _v._tag === "SImport" &&
                  _v.names.length === 0 &&
                  (({ from, span: sp }) => !_Map_has(from, m.deps))(
                    _v as Extract<Stmt, { _tag: "SImport" }>,
                  )
                ? (({ from, span: sp }) => [
                    _tuple(s, [
                      errAt(`wasm: cannot import '${from}', which is not a Mochi module`, sp),
                    ]),
                  ])(_v as Extract<Stmt, { _tag: "SImport" }>)
                : _v._tag === "SImport"
                  ? ([] as [Stmt, HookErr[]][])
                  : _v._tag === "SImportNs"
                    ? ([] as [Stmt, HookErr[]][])
                    : ((other) => [_tuple(other, [] as HookErr[])])(_v))(s),
    m.stmts,
  );
  return {
    ...declared,
    names: _Map_set(m.path, own, declared.names),
    stmts: concat(
      declared.stmts,
      map((se: [Stmt, HookErr[]]) => (([s, ,]: [Stmt, HookErr[]]) => s)(se), linked),
    ),
    env: reduce(
      _curry(2, (env: Map<string, Scheme>, nx: [string, Option<string>]) =>
        (([n, x]: [string, Option<string>]) =>
          ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: name }, { value: sc }]) => _Map_set(name, sc, env))(
                  _v as [
                    Extract<[Option<string>, Option<Scheme>][0], { _tag: "Some" }>,
                    Extract<[Option<string>, Option<Scheme>][1], { _tag: "Some" }>,
                  ],
                )
              : env)(_tuple(x, _Map_get(n, m.env))))(nx),
      ),
      declared.env,
      map((n: string) => _tuple(n, _Map_get(n, own)), _Map_keys(own)),
    ),
    typed: concat(declared.typed, m.typed),
    errs: concat(
      declared.errs,
      _Array_flatMap((se: [Stmt, HookErr[]]) => (([, e]: [Stmt, HookErr[]]) => e)(se), linked),
    ),
  };
};
/**
 * linkModules : [LinkModule] -> Result Linked [LinkErr]
 * The graph, in dependency order with the entry last, as one program for
 * `emitWasm`. Its env is the entry's (the prelude and the entry's own names)
 * with each dependency's top-level names under their linked names.
 */
export const linkModules: (mods: LinkModule[]) => Result<MonoLib, HookErr[]> = (
  mods: LinkModule[],
) => {
  const n: number = length(mods);
  const env0: Map<string, Scheme> = _Option_mapOr(
    new Map<string, Scheme>(),
    (m: LinkModule) => m.env,
    _Array_get(n - 1, mods),
  );
  const entry: string = _Option_mapOr("", (m: LinkModule) => m.path, _Array_get(n - 1, mods));
  const tails: Map<string, string> = tailsOf(map((m: LinkModule) => m.path, mods));
  const done: LinkState = reduce(
    _curry(2, (st: LinkState, m: LinkModule) =>
      linkModule(st, m, m.path === entry ? (None as Option<string>) : _Map_get(m.path, tails)),
    ),
    {
      names: new Map<string, Map<string, string>>(),
      decls: new Map<string, TypeDecl>(),
      stmts: [] as Stmt[],
      env: env0,
      typed: [] as TypeAt[],
      errs: [] as HookErr[],
    },
    mods,
  );
  return ((_v) =>
    _v.length === 0
      ? (Ok({ stmts: done.stmts, env: done.env, typed: done.typed }) as Result<MonoLib, HookErr[]>)
      : ((errs) => Err(errs) as Result<MonoLib, HookErr[]>)(_v))(done.errs);
};
