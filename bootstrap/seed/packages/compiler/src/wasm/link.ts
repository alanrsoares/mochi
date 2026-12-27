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

import type { Option, Result } from "@mochi-lang/compiler/runtime";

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
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_size,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _Str_contains,
  _Str_join,
  _Str_split,
  _curry,
  _tuple,
  concat,
  eq,
  filter,
  floor,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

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
        (r: [string, SpanAt]) => {
          const [g, sp] = r;
          const $match = _Map_get(g, scope);
          if (typeof $match === "object" && $match._tag === "Some") {
            const { value: x } = $match;
            if (x !== g) {
              return [_tuple(refKey(g, sp), x)];
            }
          }
          return [] as [string, string][];
        },
        freeRefs(value, new Set<string>()),
      ),
      entry ? ([] as [string, string][]) : preludeRenames(value, (n: string) => _Map_has(n, scope)),
    ),
  );
  const linked: Expr = _Map_size(renames) === 0 ? value : rename(value, renames);
  const left: HookErr[] = _Array_flatMap(
    (r: [string, SpanAt]) => {
      const [g, sp] = r;
      const $match = _Map_get(g, scope);
      if (typeof $match === "object" && $match._tag === "Some") {
        const { value: x } = $match;
        if (x !== g) {
          return [errAt(`wasm: cannot link the reference to '${g}' here`, sp)];
        }
      }
      return [] as HookErr[];
    },
    freeRefs(linked, new Set<string>()),
  );
  return _tuple(unqual(linked, scope), left);
};
const declare = (m: LinkModule, st: LinkState): LinkState =>
  reduce(
    _curry(2, (acc: LinkState, d: [string, SpanAt, boolean]) => {
      const [n, sp, host] = d;
      const $match = _Map_get(n, acc.decls);
      if (typeof $match === "object" && $match._tag === "Some") {
        const { value: prior } = $match;
        if (prior.path !== m.path && !(prior.host && host)) {
          return {
            ...acc,
            errs: concat(acc.errs, [
              errAt(
                `wasm: '${n}' is declared in both '${prior.path}' and '${m.path}' (variant types have one name across a program)`,
                sp,
              ),
            ]),
          };
        }
      }
      return { ...acc, decls: _Map_set(n, { path: m.path, host: host }, acc.decls) };
    }),
    st,
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      if (
        typeof $match === "object" &&
        $match._tag === "SType" &&
        typeof $match.alias === "object" &&
        $match.alias._tag === "None" &&
        typeof $match.aliasType === "object" &&
        $match.aliasType._tag === "None"
      ) {
        const {
          name,
          nameSpan: nsp,
          ctors,
        } = $match as Extract<Stmt, { _tag: "SType" }> & {
          alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
          aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
        };
        return [_tuple(name, nsp, eq(ctors, [] as Ctor[]))];
      }
      return [] as [string, SpanAt, boolean][];
    }, m.stmts),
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
  const linked: [Stmt, HookErr[]][] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    if (typeof $match === "object" && $match._tag === "SLet") {
      const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
      const [v, errs] = linkValue(value, scope, entry);
      return [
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
      ];
    }
    if (typeof $match === "object" && $match._tag === "SExtern") {
      const {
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
      } = $match;
      return [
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
      ];
    }
    if (typeof $match === "object" && $match._tag === "SType") {
      const {
        name: n,
        nameSpan: nsp,
        params: ps,
        ctors: cs,
        alias: al,
        aliasType: at,
        exported,
        doc,
        span: sp,
      } = $match;
      return [
        _tuple(
          Ast.SType(
            n,
            nsp,
            ps,
            map((c: Ctor) => ({ ...c, name: _Option_unwrapOr(c.name, _Map_get(c.name, own)) }), cs),
            al,
            at,
            exported,
            doc,
            sp,
          ),
          [] as HookErr[],
        ),
      ];
    }
    if (typeof $match === "object" && $match._tag === "SImport" && $match.names.length === 0) {
      const { from, span: sp } = $match as Extract<Stmt, { _tag: "SImport" }>;
      if (!_Map_has(from, m.deps)) {
        return [
          _tuple(s, [errAt(`wasm: cannot import '${from}', which is not a Mochi module`, sp)]),
        ];
      }
    }
    if (typeof $match === "object" && $match._tag === "SImport") {
      return [] as [Stmt, HookErr[]][];
    }
    if (typeof $match === "object" && $match._tag === "SImportNs") {
      return [] as [Stmt, HookErr[]][];
    }
    {
      const other = $match;
      return [_tuple(other, [] as HookErr[])];
    }
  }, m.stmts);
  return {
    ...declared,
    names: _Map_set(m.path, own, declared.names),
    stmts: concat(
      declared.stmts,
      map((se: [Stmt, HookErr[]]) => {
        const [s, ,] = se;
        return s;
      }, linked),
    ),
    env: reduce(
      _curry(2, (env: Map<string, Scheme>, nx: [string, Option<string>]) => {
        const [n, x] = nx;
        const $match = _tuple(x, _Map_get(n, m.env));
        if (
          typeof $match[0] === "object" &&
          $match[0]._tag === "Some" &&
          typeof $match[1] === "object" &&
          $match[1]._tag === "Some"
        ) {
          const [{ value: name }, { value: sc }] = $match as [
            Extract<[Option<string>, Option<Scheme>][0], { _tag: "Some" }>,
            Extract<[Option<string>, Option<Scheme>][1], { _tag: "Some" }>,
          ];
          return _Map_set(name, sc, env);
        }
        return env;
      }),
      declared.env,
      map((n: string) => _tuple(n, _Map_get(n, own)), _Map_keys(own)),
    ),
    typed: concat(declared.typed, m.typed),
    errs: concat(
      declared.errs,
      _Array_flatMap((se: [Stmt, HookErr[]]) => {
        const [, e] = se;
        return e;
      }, linked),
    ),
  };
};
const namesIn: (s: Stmt) => string[] = (s: Stmt) => {
  const names: (a: Expr) => string[] = (e: Expr) =>
    map(([n, ,]: [string, SpanAt]) => n, freeRefs(e, new Set<string>()));
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { value } = $match;
      return names(value);
    }
    case "SExpr": {
      const { value } = $match;
      return names(value);
    }
    default: {
      return [] as string[];
    }
  }
};
const droppable: (s: Stmt) => Option<string> = (s: Stmt) => {
  const $match = s;
  if (
    typeof $match === "object" &&
    $match._tag === "SLet" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ELambda"
  ) {
    const { name: n } = $match as Extract<Stmt, { _tag: "SLet" }> & {
      value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
    };
    if (_Str_contains(":", n)) {
      return Some(n) as Option<string>;
    }
  }
  if (typeof $match === "object" && $match._tag === "SExtern") {
    const { name: n } = $match;
    if (_Str_contains(":", n)) {
      return Some(n) as Option<string>;
    }
  }
  return None as Option<string>;
};
const within = (spans: SpanAt[], at: number): boolean => {
  let low: number = 0;
  let high: number = length(spans);
  while (true) {
    {
      const mid: number = floor((low + high) / 2);
      if (low >= high) {
        return false;
      } else {
        if (Number.isInteger(mid) && mid >= 0 && mid < spans.length) {
          {
            const $loopMatch = spans[mid];
            {
              const sp = $loopMatch;
              if (at < sp.start) {
                const $recur0: number = low;
                const $recur1: number = mid;
                low = $recur0;
                high = $recur1;
                continue;
              } else {
                if (at >= sp.end) {
                  const $recur0: number = mid + 1;
                  const $recur1: number = high;
                  low = $recur0;
                  high = $recur1;
                  continue;
                } else {
                  return true;
                }
              }
            }
          }
        } else {
          return false;
        }
      }
    }
  }
};
/**
 * The program without each function and extern of a dependency that nothing uses, and
 * without the types in them. The emitter would import what those types need, and the host
 * would have to give it. A value that is not a function stays, because it can have an effect.
 */
export const withoutUnused: (linked: MonoLib) => MonoLib = (linked: MonoLib) => {
  const parts: [Option<string>, Stmt][] = map((s: Stmt) => _tuple(droppable(s), s), linked.stmts);
  const known: Map<string, Stmt> = _Map_fromEntries(
    _Array_flatMap(
      ([name, s]: [Option<string>, Stmt]) =>
        _Option_mapOr([] as [string, Stmt][], (n: string) => [_tuple(n, s)], name),
      parts,
    ),
  );
  const used: Set<string> = (() => {
    let $left: string[] = _Array_flatMap(
      ([name, s]: [Option<string>, Stmt]) => (_Option_isSome(name) ? ([] as string[]) : namesIn(s)),
      parts,
    );
    let $seen: Set<string> = new Set<string>();
    while (true) {
      const left = $left,
        seen = $seen;
      {
        const fresh: Set<string> = _Set_fromArray(
          filter((n: string) => _Map_has(n, known) && !_Set_has(n, seen), left),
        );
        if (_Set_size(fresh) === 0) {
          return seen;
        } else {
          const $recur0: string[] = _Array_flatMap(
            (n: string) => _Option_mapOr([] as string[], namesIn, _Map_get(n, known)),
            _Set_toArray(fresh),
          );
          const $recur1: Set<string> = _Set_union(seen, fresh);
          $left = $recur0;
          $seen = $recur1;
          continue;
        }
      }
    }
  })();
  const isUsed: (a: Option<string>) => boolean = (name: Option<string>) =>
    _Option_mapOr(true, (n: string) => _Set_has(n, used), name);
  const dropped: SpanAt[] = _Array_flatMap(
    ([name, s]: [Option<string>, Stmt]) => (isUsed(name) ? ([] as SpanAt[]) : [Ast.stmtSpan(s)]),
    parts,
  );
  return {
    ...linked,
    stmts: _Array_flatMap(
      ([name, s]: [Option<string>, Stmt]) => (isUsed(name) ? [s] : ([] as Stmt[])),
      parts,
    ),
    typed: filter((t: TypeAt) => !within(dropped, t.span.start), linked.typed),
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
  const $match = done.errs;
  if ($match.length === 0) {
    return Ok({ stmts: done.stmts, env: done.env, typed: done.typed }) as Result<
      MonoLib,
      HookErr[]
    >;
  }
  {
    const errs = $match;
    return Err(errs) as Result<MonoLib, HookErr[]>;
  }
};
