import type { Expr, Stmt } from "../ast/ast";
import type { SpanAt, Ty, TypeAt } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { MonoLib } from "./mono";
import type { ExternFn } from "./eta";
import type { LiftItem, Lifted } from "./lift";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_flatMap,
  _Array_get,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_flatMap,
  _Option_mapOr,
  _Set_fromArray,
  _Set_has,
  _Set_union,
  _built,
  _curry,
  _done,
  _recur,
  _tuple,
  concat,
  eq,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { spanKey, synSpan } from "../ast/spans";
import { children, mapChildren } from "../ast/walk";
import { freeRefs, uniqueLocals } from "../ast/names";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import { unpattern, unpatternTys } from "./unpattern";
import { collectionTys, lowerCollections } from "./collections";
import { etaCtors, etaTys, externFns, externRefs, givenFnTys, holdSelves, selfTys } from "./eta";
import { lowerStmtVectors, vectorTys } from "../infer/vectors";
import { liftProgram } from "./lift";
import { monomorphize } from "./mono";
import { arity, unsupportedAt, indexed } from "./code";
import { distinctTys, aliasTys, hostNames, opaqueTys, mentions, aliasNames } from "./keys";
import { pipeCall } from "./context";
const zipItems: <D>(stmts: Stmt[], items: ({ tys: Map<number, Ty> } & D)[]) => LiftItem[] = _curry(
  2,
  <D>(stmts: Stmt[], items: ({ tys: Map<number, Ty> } & D)[]) =>
    map((is: [number, Stmt]) => {
      const [i, st] = is;
      return {
        stmt: st,
        tys: _Option_mapOr(
          new Map<number, Ty>(),
          (it: { tys: Map<number, Ty> } & D) => it.tys,
          _Array_get(i, items),
        ),
      };
    }, indexed(stmts)),
);
const taskArity: (ty: Ty) => Option<number> = (ty: Ty) => {
  let t: Ty = ty;
  let n: number = 0;
  while (true) {
    const _step = ((_v) =>
      typeof _v === "object" && _v._tag === "TyCon" && _v.name === "Task" && _v.args.length === 2
        ? _done(Some(n) as Option<number>)
        : typeof _v === "object" && _v._tag === "TyFn"
          ? (({ to: b }) => _recur(b, n + 1))(_v)
          : _done(None as Option<number>))(t);
    if (_step._tag === "recur") {
      [t, n] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const taskRaw: (ty: Ty) => Ty = (ty: Ty) => {
  const $match = ty;
  switch ($match._tag) {
    case "TyFn": {
      const { from: a, to: b } = $match;
      return Types.TyFn(a, taskRaw(b));
    }
    default: {
      return Types.tPrim("string");
    }
  }
};
const asTaskCall = (e: Expr, exts: Map<string, number>, free: Set<number>): Option<Expr> => {
  const c: Expr = ((_v) =>
    typeof _v === "object" && _v._tag === "EPipe"
      ? (({ left, right, fast, span: sp }) => pipeCall(left, right, fast, sp))(_v)
      : e)(e);
  const $match = c;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: n, span: rsp },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    if (
      _Set_has(spanKey(rsp), free) &&
      eq(_Map_get(n, exts), Some(length(args)) as Option<number>)
    ) {
      return Some(c) as Option<Expr>;
    }
  }
  return None as Option<Expr>;
};
const taskRefSpans = (e: Expr, exts: Map<string, number>): Set<number> =>
  _Set_fromArray(
    _Array_flatMap(
      (r: [string, SpanAt]) => {
        const [n, sp] = r;
        return _Map_has(n, exts) ? [spanKey(sp)] : ([] as number[]);
      },
      freeRefs(e, new Set<string>()),
    ),
  );
const lowerTaskCalls = (e: Expr, exts: Map<string, number>, free: Set<number>): Expr => {
  const $match = asTaskCall(e, exts, free);
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ECall" &&
    typeof $match.value.fn === "object" &&
    $match.value.fn._tag === "ERef"
  ) {
    const {
      value: {
        fn: { name: n },
        args,
        origin,
        span: csp,
      },
    } = $match as Extract<Option<Expr>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }> & {
        fn: Extract<
          Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>["fn"],
          { _tag: "ERef" }
        >;
      };
    };
    return Ast.ECall(
      Ast.ERef("prelude:Task.fromJs", synSpan(csp, 1)),
      [
        Ast.ECall(
          Ast.ERef(n, synSpan(csp, 3)),
          map((a: Expr) => lowerTaskCalls(a, exts, free), args),
          origin,
          synSpan(csp, 2),
        ),
      ],
      None as Option<string>,
      csp,
    );
  }
  return mapChildren(e, (c: Expr) => lowerTaskCalls(c, exts, free));
};
const taskCallTys = (
  e: Expr,
  exts: Map<string, number>,
  free: Set<number>,
  env0: Map<string, Scheme>,
  tyAt: Map<number, Ty>,
): TypeAt[] => {
  const mine = ((_v) =>
    typeof _v === "object" &&
    _v._tag === "Some" &&
    typeof _v.value === "object" &&
    _v.value._tag === "ECall" &&
    typeof _v.value.fn === "object" &&
    _v.value.fn._tag === "ERef"
      ? (({
          value: {
            fn: { name: n },
            span: csp,
          },
        }) =>
          ((_v) =>
            typeof _v[0] === "object" &&
            _v[0]._tag === "Some" &&
            typeof _v[1] === "object" &&
            _v[1]._tag === "Some"
              ? (([{ value: task }, { value: sc }]) =>
                  ((str: Ty) => [
                    { span: synSpan(csp, 1), ty: Types.TyFn(str, task), sym: None },
                    { span: synSpan(csp, 2), ty: str, sym: None },
                    { span: synSpan(csp, 3), ty: aliasTys(taskRaw(sc.ty)), sym: None },
                  ])(Types.tPrim("string")))(
                  _v as [
                    Extract<[Option<Ty>, Option<Scheme>][0], { _tag: "Some" }>,
                    Extract<[Option<Ty>, Option<Scheme>][1], { _tag: "Some" }>,
                  ],
                )
              : ([] as TypeAt[]))(_tuple(_Map_get(spanKey(csp), tyAt), _Map_get(n, env0))))(
          _v as Extract<Option<Expr>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }> & {
              fn: Extract<
                Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>["fn"],
                { _tag: "ERef" }
              >;
            };
          },
        )
      : ([] as TypeAt[]))(asTaskCall(e, exts, free));
  return concat(
    mine,
    _Array_flatMap((c: Expr) => taskCallTys(c, exts, free, env0, tyAt) as TypeAt[], children(e)),
  );
};
const bareTaskRefs = (e: Expr, exts: Map<string, number>, free: Set<number>): HookErr[] => {
  const $match = asTaskCall(e, exts, free);
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ECall"
  ) {
    const {
      value: { args },
    } = $match as Extract<Option<Expr>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Expr>, { _tag: "Some" }>["value"], { _tag: "ECall" }>;
    };
    return _Array_flatMap((a: Expr) => bareTaskRefs(a, exts, free), args);
  }
  const $match$ = e;
  if (typeof $match$ === "object" && $match$._tag === "ERef") {
    const { name: n, span: sp } = $match$;
    if (_Set_has(spanKey(sp), free)) {
      return unsupportedAt(
        `extern '${n}' that returns a Task, other than called with all its arguments`,
        sp,
      );
    }
  }
  return _Array_flatMap((c: Expr) => bareTaskRefs(c, exts, free), children(e));
};
const valuesOf: (stmts: Stmt[]) => Expr[] = (stmts: Stmt[]) =>
  _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { value } = $match;
        return [value];
      }
      default: {
        return [] as Expr[];
      }
    }
  }, stmts);
const mapValues = (f: (a: Expr) => Expr, stmts: Stmt[]): Stmt[] =>
  map((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name: n, nameSpan: nsp, annot, value, exported, doc, span: sp } = $match;
        return Ast.SLet(n, nsp, annot, f(value), exported, doc, sp);
      }
      default: {
        const other = $match;
        return other;
      }
    }
  }, stmts);
const lowerProgram$ = (
  stmts0: Stmt[],
  env0: Map<string, Scheme>,
  typedIn0: TypeAt[],
  lib0: MonoLib,
): {
  items: LiftItem[];
  env: Map<string, Scheme>;
  declEnv: Map<string, Scheme>;
  lib: MonoLib;
  types: Ty[];
  dicts: boolean;
  tasks: boolean;
  generic: string[];
  errs: HookErr[];
  taskErrs: HookErr[];
} => {
  const stmts: Stmt[] = lowerStmtVectors(stmts0);
  const typedIn: TypeAt[] = concat(typedIn0, _Array_flatMap(vectorTys, valuesOf(stmts0)));
  const lib: MonoLib = { ...lib0, stmts: mapValues(unpattern, lib0.stmts) };
  const declared: string[] = _Array_flatMap((s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SType": {
        const { name: n } = $match;
        return [n];
      }
      default: {
        return [] as string[];
      }
    }
  }, stmts);
  const opaque: Set<string> = _Set_fromArray(
    concat(
      concat(
        _Array_flatMap((s: Stmt) => {
          const $match = s;
          if (
            typeof $match === "object" &&
            $match._tag === "SType" &&
            $match.ctors.length === 0 &&
            typeof $match.alias === "object" &&
            $match.alias._tag === "None" &&
            typeof $match.aliasType === "object" &&
            $match.aliasType._tag === "None"
          ) {
            const { name: n } = $match as Extract<Stmt, { _tag: "SType" }> & {
              alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "None" }>;
              aliasType: Extract<Extract<Stmt, { _tag: "SType" }>["aliasType"], { _tag: "None" }>;
            };
            return [n];
          }
          return [] as string[];
        }, stmts),
        _Array_contains("VNode", declared) ? ([] as string[]) : ["VNode"],
      ),
      hostNames,
    ),
  );
  const replaced: Set<string> = _Set_union(opaque, _Set_fromArray(aliasNames));
  const typed0: TypeAt[] = map(
    (t: TypeAt) => (mentions(replaced, t.ty) ? { ...t, ty: opaqueTys(opaque, aliasTys(t.ty)) } : t),
    typedIn,
  );
  const taskExts: Map<string, number> = _Map_fromEntries(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SExtern": {
          const { name } = $match;
          return _Option_mapOr(
            [] as [string, number][],
            (n: number) => [_tuple(name, n)],
            _Option_flatMap((sc: Scheme) => taskArity(sc.ty), _Map_get(name, env0)),
          );
        }
        default: {
          return [] as [string, number][];
        }
      }
    }, stmts),
  );
  const env: Map<string, Scheme> = _Map_fromEntries(
    _Array_flatMap(
      (n: string) =>
        _Option_mapOr(
          [] as [string, Scheme][],
          (sc: Scheme) => [
            _tuple(n, {
              ...sc,
              ty: opaqueTys(opaque, aliasTys(_Map_has(n, taskExts) ? taskRaw(sc.ty) : sc.ty)),
            }),
          ],
          _Map_get(n, env0),
        ),
      _Map_keys(env0),
    ),
  );
  const tyAt: Map<number, Ty> = _built(
    typed0.reduce(
      (m: Map<number, Ty>, t: TypeAt) => m.set(spanKey(t.span), t.ty),
      new Map<number, Ty>(),
    ),
  );
  const lets: Set<string> = _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { name: n } = $match;
          return [n];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
  const given: Ty[] = distinctTys(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      if (typeof $match === "object" && $match._tag === "SExtern") {
        const { name, module: modName } = $match;
        if (modName !== "wasm") {
          return _Option_mapOr([] as Ty[], (sc: Scheme) => givenFnTys(sc.ty), _Map_get(name, env));
        }
      }
      return [] as Ty[];
    }, stmts),
  );
  const unique: Stmt[] = mapValues(
    (value: Expr) =>
      ((x: Expr) => uniqueLocals(x, new Map<string, string>()))(
        lowerTaskCalls(value, taskExts, taskRefSpans(value, taskExts)),
      ),
    stmts,
  );
  const arities: Map<string, number> = _Map_fromEntries(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      if (typeof $match === "object" && $match._tag === "SExtern") {
        const { name, module: modName } = $match;
        if (modName !== "wasm" && !_Map_has(name, taskExts)) {
          return _Option_mapOr(
            [] as [string, number][],
            (sc: Scheme) =>
              arity(sc.ty) > 0 ? [_tuple(name, arity(sc.ty))] : ([] as [string, number][]),
            _Map_get(name, env),
          );
        }
      }
      return [] as [string, number][];
    }, stmts),
  );
  const lowered: Stmt[] = mapValues(
    (value: Expr) =>
      ((x: Expr) => externRefs(x, arities))(
        ((x: Expr) => etaCtors(x, tyAt, lets))(
          unpattern(
            ((x: Expr) => lowerCollections(x, tyAt))(
              length(given) === 0 ? value : holdSelves(value, tyAt, given),
            ),
          ),
        ),
      ),
    unique,
  );
  const wrappers: ExternFn[] = externFns(stmts, valuesOf(lowered), arities, env);
  const plain: Stmt[] = concat(
    lowered,
    map((w: ExternFn) => w.stmt, wrappers),
  );
  const typed: TypeAt[] = concat(
    concat(
      concat(
        concat(
          typed0,
          _Array_flatMap((v: Expr) => etaTys(v, tyAt) as TypeAt[], valuesOf(lowered)),
        ),
        _Array_flatMap((w: ExternFn) => w.tys, wrappers),
      ),
      length(given) === 0
        ? ([] as TypeAt[])
        : _Array_flatMap((v: Expr) => selfTys(v, tyAt, given) as TypeAt[], valuesOf(unique)),
    ),
    _Array_flatMap(
      (value: Expr) =>
        concat(
          concat(collectionTys(value, tyAt) as TypeAt[], unpatternTys(value, tyAt) as TypeAt[]),
          taskCallTys(value, taskExts, taskRefSpans(value, taskExts), env0, tyAt) as TypeAt[],
        ),
      valuesOf(stmts),
    ),
  );
  const mono: {
    items: LiftItem[];
    env: Map<string, Scheme>;
    errs: HookErr[];
    generic: string[];
    instTys: Ty[];
  } = monomorphize(
    plain,
    reduce(
      _curry(2, (m: Map<string, Scheme>, w: ExternFn) => _Map_set(w.name, w.scheme, m)),
      env,
      wrappers,
    ),
    typed,
    lib,
  );
  const lifted: { stmts: Stmt[]; lifted: Lifted[] } = liftProgram(mono.items);
  const progItems: LiftItem[] = concat(
    zipItems(lifted.stmts, mono.items),
    map((l: Lifted) => ({ stmt: l.stmt, tys: l.tys }), lifted.lifted),
  );
  const progEnv: Map<string, Scheme> = reduce(
    _curry(2, (m: Map<string, Scheme>, l: Lifted) =>
      _Map_set(
        l.name,
        {
          vars: [] as number[],
          rvars: [] as number[],
          ty: l.ty,
          eq: [] as number[],
          ord: [] as number[],
          eqRows: [] as number[],
          ordRows: [] as number[],
          gpu: false,
        },
        m,
      ),
    ),
    mono.env,
    lifted.lifted,
  );
  const allTys: Ty[] = distinctTys(
    concat(
      concat(
        map((t: TypeAt) => t.ty, typed),
        mono.instTys,
      ),
      map((l: Lifted) => l.ty, lifted.lifted),
    ),
  );
  const dictName: Set<string> = _Set_fromArray(["Dict"]);
  const dicts: boolean = _Array_some((t: TypeAt) => mentions(dictName, t.ty), typedIn);
  const taskName: Set<string> = _Set_fromArray(["Task"]);
  const tasks: boolean = _Array_some((t: TypeAt) => mentions(taskName, t.ty), typedIn);
  const taskRefErrs: HookErr[] = _Array_flatMap(
    (value: Expr) => bareTaskRefs(value, taskExts, taskRefSpans(value, taskExts)),
    valuesOf(stmts),
  );
  return {
    items: progItems,
    env: progEnv,
    declEnv: env,
    lib: lib,
    types: allTys,
    dicts: dicts,
    tasks: tasks,
    generic: mono.generic,
    errs: mono.errs,
    taskErrs: taskRefErrs,
  };
};
/**
 * The program as `gen` compiles it: every function is monomorphic and at the
 * top level. `items` pairs each statement with its span table, `env` types
 * each name in `items` and `declEnv` each name the program declares. `types`
 * lists every type of a node once, and `generic` names each function that got
 * no instance.
 */
export const lowerProgram: _Curry<
  [stmts0: Stmt[], env0: Map<string, Scheme>, typedIn0: TypeAt[], lib0: MonoLib],
  {
    items: LiftItem[];
    env: Map<string, Scheme>;
    declEnv: Map<string, Scheme>;
    lib: MonoLib;
    types: Ty[];
    dicts: boolean;
    tasks: boolean;
    generic: string[];
    errs: HookErr[];
    taskErrs: HookErr[];
  }
> = _curry(4, lowerProgram$);
