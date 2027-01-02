import type { AliasField, CtorField, Name, TypeExpr } from "../ast/ast";
import type { Row, St, Ty, VariantArm } from "./types";

/**
 * A generalized binding type: the quantified type vars, the quantified ROW
 * vars, and the body. Declared purely so the TS backend has a NAME to fold
 * this row back to (ADR 0092) — a record alias is structural and nothing
 * annotates with it, so this changes no inference.
 */
export type Scheme = {
  vars: number[];
  rvars: number[];
  ty: Ty;
  eq: number[];
  ord: number[];
  eqRows: number[];
  ordRows: number[];
  gpu: boolean;
};
export type VarSets = { tv: Set<number>; rv: Set<number> };
/**
 * A declared type alias: its parameters, plus EITHER a record body (`fields`)
 * or a transparent template (`expr`). Shared by inference, the TS printer and
 * `.d.ts` emit (records expand, so structural identity is what matters, ADR 0044).
 */
export type AliasInfo = { params: string[]; fields: AliasField[]; expr: Option<TypeExpr> };
/**
 * One alias's display template: its expansion with each type param held by
 * a template var, as src/infer/infer.ts builds `AliasDef.template`.
 */
export type FoldTemplate = { name: string; ids: number[]; tpl: Ty };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_append,
  _Array_contains,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_some,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Map_values,
  _Option_flatMap,
  _Option_match,
  _Option_unwrapOr,
  _Set_add,
  _Set_diff,
  _Set_fromArray,
  _Set_has,
  _Set_size,
  _Set_toArray,
  _Set_union,
  _Str_codeAt,
  _Str_split,
  _curry,
  _push,
  _tuple,
  eq,
  filter,
  length,
  map,
  reduce,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import {
  TyVar,
  TyCon,
  TyFn,
  TyRecord,
  TySingleton,
  TyOneOf,
  RowEmpty,
  RowVar,
  RowExtend,
  tCon,
  tArrow,
  tRecord,
  tPrim,
  tTuple,
  TUPLE,
  tLit,
  tUnion,
  rField,
  freshVar,
  freshRowVar,
  zonk,
  idGet,
  obligateVar,
  obligateRow,
  isStrVar,
  substTy,
} from "./types";
import * as Types from "./types";
import { primTypeNames } from "../ast/ctors";

/**
 * `gpu`: a function of `mochi:gpu`, which also takes vectors (ADR 0283). A `let`
 * that gives it another name has its type only.
 * Quantified type-var ids that carry an `Eq` obligation (ADR 0138).
 * Quantified type-var ids that carry an `Ord` obligation.
 */
const bareScheme = (vars: number[], rvars: number[], ty: Ty): Scheme => ({
  vars: vars,
  rvars: rvars,
  ty: ty,
  eq: [] as number[],
  ord: [] as number[],
  eqRows: [] as number[],
  ordRows: [] as number[],
  gpu: false,
});
export const mono: (t: Ty) => Scheme = (t: Ty) => bareScheme([] as number[], [] as number[], t);
export const tNumber: Ty = tPrim("number");
export const tBool: Ty = tPrim("bool");
export const tString: Ty = tPrim("string");
/**
 * surface `float`/`int`/`string`/`bool` type-expr names -> HM primitive type
 * (used by typeExprToType, further down, for extern signatures)
 */
const primType: (name: string) => Ty = (name: string) => {
  const $match = name;
  if ($match === "float") {
    return tNumber;
  }
  if ($match === "int") {
    return tNumber;
  }
  if ($match === "string") {
    return tString;
  }
  if ($match === "bool") {
    return tBool;
  }
  return tPrim(name);
};

export const emptyVarSets: VarSets = {
  tv: _Set_fromArray([] as number[]),
  rv: _Set_fromArray([] as number[]),
};
const diffVarSets: <C, D>(
  a: { rv: Set<number>; tv: Set<number> } & C,
  b: { rv: Set<number>; tv: Set<number> } & D,
) => VarSets = _curry(
  2,
  <C, D>(
    a: { rv: Set<number>; tv: Set<number> } & C,
    b: { rv: Set<number>; tv: Set<number> } & D,
  ) => ({ tv: _Set_diff(a.tv, b.tv), rv: _Set_diff(a.rv, b.rv) }),
);
const collect$ = (t: Ty, acc: VarSets): VarSets => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyVar") {
        const { id } = $loopMatch;
        return { tv: _Set_add(id, acc.tv), rv: acc.rv };
      }
      if ($loopMatch._tag === "TyCon") {
        const { args } = $loopMatch;
        return collectArgs(args, acc);
      }
      if ($loopMatch._tag === "TyFn") {
        const { from: fromT, to: toT } = $loopMatch;
        const $recur0 = toT;
        const $recur1 = collect$(fromT, acc);
        t = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "TyRecord") {
        const { row } = $loopMatch;
        return collectRow(row, acc);
      }
      if ($loopMatch._tag === "TySingleton") {
        return acc;
      }
      if ($loopMatch._tag === "TyOneOf") {
        const { members } = $loopMatch;
        return collectArgs(members, acc);
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const collect: _Curry<[t: Ty, acc: VarSets], VarSets> = _curry(2, collect$);
const collectArgs = (args: Ty[], acc: VarSets): VarSets => collectArgsFrom(args, 0, acc);
const collectArgsFrom = (args: Ty[], i: number, acc: VarSets): VarSets => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < args.length) {
      {
        const $loopMatch = args[i];
        {
          const a = $loopMatch;
          const $recur0 = args;
          const $recur1 = i + 1;
          const $recur2 = collect$(a, acc);
          args = $recur0;
          i = $recur1;
          acc = $recur2;
          continue;
        }
      }
    } else {
      return acc;
    }
  }
};
const collectRow = (row: Row, acc: VarSets): VarSets => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowVar") {
        const { id } = $loopMatch;
        return { tv: acc.tv, rv: _Set_add(id, acc.rv) };
      }
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType, rest } = $loopMatch;
        const $recur0 = rest;
        const $recur1 = collect$(fieldType, acc);
        row = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "RowEmpty") {
        return acc;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const freeInType: (t: Ty) => VarSets = (t: Ty) => collect$(t, emptyVarSets);
/**
 * Free vars of an env type, resolved THROUGH the substitution. An env scheme
 * keeps the var it was built with, and unification may since have pointed that
 * var at another one; reading `sc.ty` raw reports a var the env no longer owns
 * and misses the one it now does, so `generalize` quantifies a var that is
 * still monomorphic (issue #72 — `let … in` over-generalization). Bound vars
 * stay OPAQUE, and the check precedes the resolve: a generalized scheme's own
 * quantified var can collide with a subst key.
 */
const collectFree = (t: Ty, bound: VarSets, st: St, acc: VarSets): VarSets => {
  while (true) {
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyVar") {
        const { id } = $loopMatch;
        if (_Set_has(id, bound.tv)) {
          return acc;
        } else {
          {
            const $loopMatch = idGet(id, st.tv);
            if ($loopMatch._tag === "Some") {
              const { value: next } = $loopMatch;
              const $recur0 = next;
              const $recur1 = bound;
              const $recur2 = st;
              const $recur3 = acc;
              t = $recur0;
              bound = $recur1;
              st = $recur2;
              acc = $recur3;
              continue;
            }
            if ($loopMatch._tag === "None") {
              return { tv: _Set_add(id, acc.tv), rv: acc.rv };
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
      if ($loopMatch._tag === "TyCon") {
        const { args } = $loopMatch;
        return collectFreeArgs(args, bound, st, acc);
      }
      if ($loopMatch._tag === "TyFn") {
        const { from: fromT, to: toT } = $loopMatch;
        const $recur0 = toT;
        const $recur1 = bound;
        const $recur2 = st;
        const $recur3 = collectFree(fromT, bound, st, acc);
        t = $recur0;
        bound = $recur1;
        st = $recur2;
        acc = $recur3;
        continue;
      }
      if ($loopMatch._tag === "TyRecord") {
        const { row } = $loopMatch;
        return collectFreeRow(row, bound, st, acc);
      }
      if ($loopMatch._tag === "TySingleton") {
        return acc;
      }
      if ($loopMatch._tag === "TyOneOf") {
        const { members } = $loopMatch;
        return collectFreeArgs(members, bound, st, acc);
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const collectFreeArgs = (args: Ty[], bound: VarSets, st: St, acc: VarSets): VarSets =>
  collectFreeArgsFrom(args, 0, bound, st, acc);
const collectFreeArgsFrom = (
  args: Ty[],
  i: number,
  bound: VarSets,
  st: St,
  acc: VarSets,
): VarSets => {
  while (true) {
    if (Number.isInteger(i) && i >= 0 && i < args.length) {
      {
        const $loopMatch = args[i];
        {
          const a = $loopMatch;
          const $recur0 = args;
          const $recur1 = i + 1;
          const $recur2 = bound;
          const $recur3 = st;
          const $recur4 = collectFree(a, bound, st, acc);
          args = $recur0;
          i = $recur1;
          bound = $recur2;
          st = $recur3;
          acc = $recur4;
          continue;
        }
      }
    } else {
      return acc;
    }
  }
};
const collectFreeRow = (row: Row, bound: VarSets, st: St, acc: VarSets): VarSets => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowVar") {
        const { id } = $loopMatch;
        if (_Set_has(id, bound.rv)) {
          return acc;
        } else {
          {
            const $loopMatch = idGet(id, st.rv);
            if ($loopMatch._tag === "Some") {
              const { value: next } = $loopMatch;
              const $recur0 = next;
              const $recur1 = bound;
              const $recur2 = st;
              const $recur3 = acc;
              row = $recur0;
              bound = $recur1;
              st = $recur2;
              acc = $recur3;
              continue;
            }
            if ($loopMatch._tag === "None") {
              return { tv: acc.tv, rv: _Set_add(id, acc.rv) };
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType, rest } = $loopMatch;
        const $recur0 = rest;
        const $recur1 = bound;
        const $recur2 = st;
        const $recur3 = collectFree(fieldType, bound, st, acc);
        row = $recur0;
        bound = $recur1;
        st = $recur2;
        acc = $recur3;
        continue;
      }
      if ($loopMatch._tag === "RowEmpty") {
        return acc;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const freeInScheme: <A>(
  sc: { ty: Ty; rvars: number[]; vars: number[] } & A,
  st: St,
  acc: VarSets,
) => VarSets = _curry(
  3,
  <A>(sc: { ty: Ty; rvars: number[]; vars: number[] } & A, st: St, acc: VarSets) =>
    collectFree(sc.ty, { tv: _Set_fromArray(sc.vars), rv: _Set_fromArray(sc.rvars) }, st, acc),
);
const freeInEnvFrom: <A>(
  schemes: ({ ty: Ty; rvars: number[]; vars: number[] } & A)[],
  i: number,
  st: St,
  acc: VarSets,
) => VarSets = _curry(
  4,
  <A>(
    schemes: ({ ty: Ty; rvars: number[]; vars: number[] } & A)[],
    i: number,
    st: St,
    acc: VarSets,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < schemes.length) {
        {
          const $loopMatch = schemes[i];
          {
            const sc = $loopMatch;
            const $recur0 = schemes;
            const $recur1 = i + 1;
            const $recur2 = st;
            const $recur3 = freeInScheme(sc, st, acc);
            schemes = $recur0;
            i = $recur1;
            st = $recur2;
            acc = $recur3;
            continue;
          }
        }
      } else {
        return acc;
      }
    }
  },
);
const freeInEnv: <A, B>(
  env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
  st: St,
) => VarSets = _curry(
  2,
  <A, B>(env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>, st: St) =>
    freeInEnvFrom(_Map_values(env), 0, st, emptyVarSets),
);
const freeInNamedFrom: <A, B>(
  names: A[],
  i: number,
  env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
  st: St,
  acc: VarSets,
) => VarSets = _curry(
  5,
  <A, B>(
    names: A[],
    i: number,
    env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
    st: St,
    acc: VarSets,
  ) => {
    while (true) {
      if (Number.isInteger(i) && i >= 0 && i < names.length) {
        {
          const $loopMatch = names[i];
          {
            const n = $loopMatch;
            const $recur0 = names;
            const $recur1 = i + 1;
            const $recur2 = env;
            const $recur3 = st;
            const $recur4 = _Option_match(
              _Map_get(n, env),
              () => acc,
              (sc) => freeInScheme(sc, st, acc),
            );
            names = $recur0;
            i = $recur1;
            env = $recur2;
            st = $recur3;
            acc = $recur4;
            continue;
          }
        }
      } else {
        return acc;
      }
    }
  },
);
const keepFlagged: <A>(ids: A[], flags: Set<A>) => A[] = _curry(2, <A>(ids: A[], flags: Set<A>) =>
  filter((id: A) => _Set_has(id, flags), ids),
);
const strsAsString = (ids: Set<number>, t: Ty, st: St): Ty => {
  const strs: number[] = filter((id: number) => isStrVar(id, st), _Set_toArray(ids));
  return eq(strs, [] as number[])
    ? t
    : substTy(t, _Map_fromEntries(map((id: number) => _tuple(id, tString), strs)));
};
const settledType$ = (t: Ty, st: St): Ty => {
  const wide: Ty = widenOuterLits(zonk(t, st));
  return strsAsString(freeInType(wide).tv, wide, st);
};
/**
 * `t` as a binding without a written type has it: a literal is a `string`.
 */
export const settledType: _Curry<[t: Ty, st: St], Ty> = _curry(2, settledType$);
const generalizeAgainst: <A>(
  envFree: () => { rv: Set<number>; tv: Set<number> } & A,
  held: VarSets,
  t: Ty,
  st: St,
  widen: boolean,
) => Scheme = _curry(
  5,
  <A>(
    envFree: () => { rv: Set<number>; tv: Set<number> } & A,
    held: VarSets,
    t: Ty,
    st: St,
    widen: boolean,
  ) => {
    const zt: Ty = widen ? widenOuterLits(zonk(t, st)) : zonk(t, st);
    const own: VarSets = diffVarSets(freeInType(zt), held);
    const free: VarSets =
      _Set_size(own.tv) === 0 && _Set_size(own.rv) === 0 ? own : diffVarSets(own, envFree());
    const vars: number[] = filter((id: number) => !isStrVar(id, st), _Set_toArray(free.tv));
    const rvars: number[] = _Set_toArray(free.rv);
    return {
      vars: vars,
      rvars: rvars,
      ty: strsAsString(free.tv, zt, st),
      eq: keepFlagged(vars, st.eqVars),
      ord: keepFlagged(vars, st.ordVars),
      eqRows: keepFlagged(rvars, st.eqRows),
      ordRows: keepFlagged(rvars, st.ordRows),
      gpu: false,
    };
  },
);
/**
 * A type with no free variables generalizes to itself, whatever the env
 * holds, so the env walk is skipped.
 */
export const generalize: <A, B>(
  env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
  t: Ty,
  st: St,
  widen: boolean,
) => Scheme = _curry(
  4,
  <A, B>(
    env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
    t: Ty,
    st: St,
    widen: boolean,
  ) => generalizeAgainst(() => freeInEnv(env, st), emptyVarSets, t, st, widen),
);
/**
 * `generalize`, reading free variables only from the env entries named in
 * `names`. The caller promises every other entry is closed — a builtin, an
 * import, a constructor, or a top-level `let` already generalized — so
 * skipping it changes nothing. Inference passes the module's local binder
 * names plus the enclosing top-level group: the only bindings that can be
 * monomorphic, or generalized under a lambda whose parameters they capture.
 */
export const generalizeOver: <A, B>(
  env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
  names: A[],
  held: VarSets,
  t: Ty,
  st: St,
  widen: boolean,
) => Scheme = _curry(
  6,
  <A, B>(
    env: Map<A, { ty: Ty; rvars: number[]; vars: number[] } & B>,
    names: A[],
    held: VarSets,
    t: Ty,
    st: St,
    widen: boolean,
  ) =>
    generalizeAgainst(() => freeInNamedFrom(names, 0, env, st, emptyVarSets), held, t, st, widen),
);
const fixedTypes: Set<string> = _Set_fromArray([
  "Array",
  "List",
  "Set",
  "Map",
  "Dict",
  TUPLE,
  "Option",
  "Result",
  "Task",
  "Promise",
]);
/**
 * The variables of `t` in a place that a host can write: a field of a record, or an
 * argument of a type that is not in the prelude.
 */
const placeVars = (t: Ty, acc: VarSets): VarSets => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      return collect$(t, acc);
    }
    case "TyCon": {
      const { name, args } = $match;
      return _Set_has(name, fixedTypes)
        ? reduce(
            _curry(2, (a: VarSets, arg: Ty) => placeVars(arg, a)),
            acc,
            args,
          )
        : collect$(t, acc);
    }
    default: {
      return acc;
    }
  }
};
const heldVars$ = (t: Ty, st: St, acc: VarSets): VarSets => placeVars(zonk(t, st), acc);
/**
 * The variables that a `let` of type `t` keeps open when its value calls a function.
 */
export const heldVars: _Curry<[t: Ty, st: St, acc: VarSets], VarSets> = _curry(3, heldVars$);
/**
 * The variables that a scheme does not quantify.
 */
export const openVars: <A>(sc: { ty: Ty; rvars: number[]; vars: number[] } & A, st: St) => VarSets =
  _curry(2, <A>(sc: { ty: Ty; rvars: number[]; vars: number[] } & A, st: St) =>
    freeInScheme(sc, st, emptyVarSets),
  );
const readVars$ = (t: Ty, acc: Set<number>): Set<number> => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Set_add(id, acc);
    }
    case "TyCon": {
      const { args } = $match;
      return reduce(
        _curry(2, (a: Set<number>, arg: Ty) => readVars$(arg, a)),
        acc,
        args,
      );
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return _Set_union(acc, _Set_diff(readVars$(toT, emptyVarSets.tv), freeInType(fromT).tv));
    }
    case "TyRecord": {
      const { row } = $match;
      return readRowVars(row, acc);
    }
    case "TySingleton": {
      return acc;
    }
    case "TyOneOf": {
      const { members } = $match;
      return reduce(
        _curry(2, (a: Set<number>, m: Ty) => readVars$(m, a)),
        acc,
        members,
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The type variables that a reader of a value of type `t` can get. A variable in a
 * parameter is not one of them: the reader gives its type.
 */
export const readVars: _Curry<[t: Ty, acc: Set<number>], Set<number>> = _curry(2, readVars$);
const readRowVars = (row: Row, acc: Set<number>): Set<number> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType, rest } = $loopMatch;
        const $recur0 = rest;
        const $recur1 = readVars$(fieldType, acc);
        row = $recur0;
        acc = $recur1;
        continue;
      }
      return acc;
    }
  }
};
const givenVars$ = (t: Ty, acc: Set<number>): Set<number> => givenAt(t, true, acc);
/**
 * The type variables that a value of type `t` can give to an importer. It gives the
 * result of a function, and what the function passes to a callback. A function can also
 * write to a record that it takes.
 */
export const givenVars: _Curry<[t: Ty, acc: Set<number>], Set<number>> = _curry(2, givenVars$);
const givenAt = (t: Ty, gives: boolean, acc: Set<number>): Set<number> => {
  let $t = t;
  let $gives = gives;
  let $acc = acc;
  while (true) {
    const t = $t,
      gives = $gives,
      acc = $acc;
    {
      const $loopMatch = t;
      if ($loopMatch._tag === "TyVar") {
        const { id } = $loopMatch;
        return gives ? _Set_add(id, acc) : acc;
      }
      if ($loopMatch._tag === "TyCon") {
        const { name, args } = $loopMatch;
        if (_Set_has(name, fixedTypes)) {
          return reduce(
            _curry(2, (a: Set<number>, arg: Ty) => givenAt(arg, gives, a)),
            acc,
            args,
          );
        }
      }
      if ($loopMatch._tag === "TyFn") {
        const { from: fromT, to: toT } = $loopMatch;
        const $recur0 = toT;
        const $recur1 = gives;
        const $recur2 = givenAt(fromT, !gives, acc);
        $t = $recur0;
        $gives = $recur1;
        $acc = $recur2;
        continue;
      }
      if ($loopMatch._tag === "TyRecord") {
        const { row } = $loopMatch;
        return gives ? givenInRow(row, acc) : _Set_union(freeInType(t).tv, acc);
      }
      if ($loopMatch._tag === "TyOneOf") {
        const { members } = $loopMatch;
        return reduce(
          _curry(2, (a: Set<number>, m: Ty) => givenAt(m, gives, a)),
          acc,
          members,
        );
      }
      return _Set_union(freeInType(t).tv, acc);
    }
  }
};
const givenInRow = (row: Row, acc: Set<number>): Set<number> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { fieldType, rest } = $loopMatch;
        const $recur0 = rest;
        const $recur1 = givenAt(fieldType, true, acc);
        row = $recur0;
        acc = $recur1;
        continue;
      }
      return acc;
    }
  }
};
const closedScheme$ = (t: Ty, st: St): Scheme =>
  generalizeAgainst(() => emptyVarSets, emptyVarSets, t, st, false);
/**
 * A scheme for `t` that quantifies each variable that is still open. Only for the
 * scope that a module ends with.
 */
export const closedScheme: _Curry<[t: Ty, st: St], Scheme> = _curry(2, closedScheme$);
/**
 * Bare string/number singletons widen to their base prim at generalization
 * of an unannotated binding (TypeScript `let`). Written types skip this
 * pass so `"hi"` stays `"hi"` (ADR 0081). Finite unions of lits stay precise.
 * A type without them comes back as it is, not as a copy: most types are large records.
 */
export const widenLits: (t: Ty) => Ty = (t: Ty) => (holdsLits(t) ? widened(t, false) : t);
/**
 * The same, but it keeps the literals that are the tags of a union (`hasTags`).
 */
export const widenOuterLits: (t: Ty) => Ty = (t: Ty) => (holdsLits(t) ? widened(t, true) : t);
const rowParts: (row: Row) => [string, Ty][] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: t, rest } = $match;
      return [_tuple(label, t), ...rowParts(rest)];
    }
    default: {
      return [] as [string, Ty][];
    }
  }
};
const areTagged = (a: Ty, b: Ty): boolean => {
  const $match = _tuple(a, b);
  if ($match[0]._tag === "TyRecord" && $match[1]._tag === "TyRecord") {
    const [{ row: ra }, { row: rb }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyRecord" }>,
      Extract<[Ty, Ty][1], { _tag: "TyRecord" }>,
    ];
    const others: [string, Ty][] = rowParts(rb);
    const pairs: [Ty, Ty][] = _Array_flatMap(
      ([label, t]: [string, Ty]) =>
        map(
          ([, u]: [string, Ty]) => _tuple(t, u),
          filter(([other, ,]: [string, Ty]) => other === label, others),
        ),
      rowParts(ra),
    );
    return (
      _Array_some((pair: [Ty, Ty]) => {
        const $match$ = pair;
        if ($match$[0]._tag === "TySingleton" && $match$[1]._tag === "TySingleton") {
          const [{ value: v }, { value: w }] = $match$ as [
            Extract<[Ty, Ty][0], { _tag: "TySingleton" }>,
            Extract<[Ty, Ty][1], { _tag: "TySingleton" }>,
          ];
          return v !== w;
        }
        return false;
      }, pairs) && _Array_some(([t, u]: [Ty, Ty]) => !eq(widenLits(t), widenLits(u)), pairs)
    );
  }
  return false;
};
/**
 * Must the literals of these members stay, so that `tsc` finds the type of a part? It is so
 * for `{ t: "a", v: number } | { t: "b", v: string }`. A value with the type
 * `{ t: string }` fits a member (ADR 0081), and `tsc` refuses it if the literal stays.
 */
export const hasTags: (members: Ty[]) => boolean = (members: Ty[]) =>
  hasTwoTypes(members, 0, new Map<string, Ty>()) &&
  _Array_some((a: Ty) => _Array_some((b: Ty) => areTagged(a, b), members), members);
const hasTwoTypes = (members: Ty[], i: number, seen: Map<string, Ty>): boolean => {
  let $members = members;
  let $i = i;
  let $seen = seen;
  while (true) {
    const members = $members,
      i = $i,
      seen = $seen;
    if (Number.isInteger(i) && i >= 0 && i < members.length) {
      {
        const $loopMatch = members[i];
        if ($loopMatch._tag === "TyRecord") {
          const { row } = $loopMatch;
          return ((parts: [string, Ty][]) =>
            _Array_some(([label, t]: [string, Ty]) => {
              const $match = _Map_get(label, seen);
              switch ($match._tag) {
                case "Some": {
                  const { value: first } = $match;
                  return !eq(first, t);
                }
                case "None": {
                  return false;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }, parts) ||
            hasTwoTypes(
              members,
              i + 1,
              reduce(
                _curry(2, (acc: Map<string, Ty>, [label, t]: [string, Ty]) =>
                  _Map_has(label, acc) ? acc : _Map_set(label, t, acc),
                ),
                seen,
                parts,
              ),
            ))(map(([label, t]: [string, Ty]) => _tuple(label, widenLits(t)), rowParts(row)));
        }
        const $recur0 = members;
        const $recur1 = i + 1;
        const $recur2 = seen;
        $members = $recur0;
        $i = $recur1;
        $seen = $recur2;
        continue;
      }
    } else {
      return false;
    }
  }
};
const widenedMember: (t: Ty) => Ty = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return tRecord(
        mapRow((p: Ty) => {
          const $match$ = p;
          switch ($match$._tag) {
            case "TySingleton": {
              return p;
            }
            default: {
              return widened(p, true);
            }
          }
        }, row),
      );
    }
    default: {
      return widened(t, true);
    }
  }
};
const mapRow = (f: (a: Ty) => Ty, row: Row): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: t, optional, rest } = $match;
      return rField(label, f(t), mapRow(f, rest), optional);
    }
    default: {
      return row;
    }
  }
};
const holdsLits: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TySingleton": {
      return true;
    }
    case "TyOneOf": {
      return true;
    }
    case "TyCon": {
      const { args } = $match;
      return _Array_some(holdsLits, args);
    }
    case "TyFn": {
      const { from, to } = $match;
      return holdsLits(from) || holdsLits(to);
    }
    case "TyRecord": {
      const { row } = $match;
      return rowHoldsLits(row);
    }
    case "TyVar": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const rowHoldsLits: (row: Row) => boolean = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { fieldType: t, rest } = $match;
      return holdsLits(t) || rowHoldsLits(rest);
    }
    default: {
      return false;
    }
  }
};
const widened = (t: Ty, keepsUnions: boolean): Ty => {
  const $match = t;
  if ($match._tag === "TySingleton" && $match.base === "string") {
    return tString;
  }
  if ($match._tag === "TySingleton") {
    return tNumber;
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    if (keepsUnions && hasTags(members)) {
      return tUnion(
        map((m: Ty) => {
          const $match$ = m;
          switch ($match$._tag) {
            case "TySingleton": {
              return m;
            }
            default: {
              return widenedMember(m);
            }
          }
        }, members),
      );
    }
  }
  if ($match._tag === "TyOneOf") {
    const { members } = $match;
    return tUnion(
      map((m: Ty) => {
        const $match$ = m;
        switch ($match$._tag) {
          case "TySingleton": {
            return m;
          }
          default: {
            return widened(m, keepsUnions);
          }
        }
      }, members),
    );
  }
  if ($match._tag === "TyCon") {
    const { name, args } = $match;
    return tCon(
      name,
      map((arg: Ty) => widened(arg, keepsUnions), args),
    );
  }
  if ($match._tag === "TyFn") {
    const { from: fromT, to: toT } = $match;
    return tArrow(widened(fromT, keepsUnions), widened(toT, keepsUnions));
  }
  if ($match._tag === "TyRecord") {
    const { row } = $match;
    return tRecord(mapRow((f: Ty) => widened(f, keepsUnions), row));
  }
  if ($match._tag === "TyVar") {
    return t;
  }
  throw new Error("non-exhaustive match");
};
const instMapFrom: <A>(
  vars: A[],
  eqIds: Set<A>,
  ordIds: Set<A>,
  acc: Map<A, Ty>,
  st: St,
) => [Map<A, Ty>, St] = _curry(
  5,
  <A>(vars: A[], eqIds: Set<A>, ordIds: Set<A>, acc: Map<A, Ty>, st: St) => {
    const $match = vars;
    if ($match.length === 0) {
      return _tuple(acc, st);
    }
    if ($match.length >= 1) {
      const [v, ...rest] = $match;
      const [fv, st1] = freshVar(st);
      const st2: St = ((_v) =>
        _v._tag === "TyVar"
          ? (({ id }) => obligateVar(id, _Set_has(v, eqIds), _Set_has(v, ordIds), st1))(_v)
          : st1)(fv);
      return instMapFrom(rest, eqIds, ordIds, _Map_set(v, fv, acc), st2);
    }
    throw new Error("non-exhaustive match");
  },
);
const instRowMapFrom: <A>(
  vars: A[],
  eqIds: Set<A>,
  ordIds: Set<A>,
  acc: Map<A, Row>,
  st: St,
) => [Map<A, Row>, St] = _curry(
  5,
  <A>(vars: A[], eqIds: Set<A>, ordIds: Set<A>, acc: Map<A, Row>, st: St) => {
    const $match = vars;
    if ($match.length === 0) {
      return _tuple(acc, st);
    }
    if ($match.length >= 1) {
      const [v, ...rest] = $match;
      const [fr, st1] = freshRowVar(st);
      const st2: St = ((_v) =>
        _v._tag === "RowVar"
          ? (({ id }) => obligateRow(id, _Set_has(v, eqIds), _Set_has(v, ordIds), st1))(_v)
          : st1)(fr);
      return instRowMapFrom(rest, eqIds, ordIds, _Map_set(v, fr, acc), st2);
    }
    throw new Error("non-exhaustive match");
  },
);
const instSub = (t: Ty, tmap: Map<number, Ty>, rmap: Map<number, Row>): Ty => {
  const $match = t;
  switch ($match._tag) {
    case "TyVar": {
      const { id } = $match;
      return _Map_getOr(t, id, tmap);
    }
    case "TyCon": {
      const { name, args } = $match;
      return tCon(
        name,
        map((a: Ty) => instSub(a, tmap, rmap), args),
      );
    }
    case "TyFn": {
      const { from: fromT, to: toT } = $match;
      return tArrow(instSub(fromT, tmap, rmap), instSub(toT, tmap, rmap));
    }
    case "TyRecord": {
      const { row } = $match;
      return tRecord(instSubRow(row, tmap, rmap));
    }
    case "TySingleton": {
      const { base, value } = $match;
      return TySingleton(base, value);
    }
    case "TyOneOf": {
      const { members } = $match;
      return tUnion(map((m: Ty) => instSub(m, tmap, rmap), members));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const instSubRow = (row: Row, tmap: Map<number, Ty>, rmap: Map<number, Row>): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowVar": {
      const { id } = $match;
      return _Map_getOr(row, id, rmap);
    }
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return rField(label, instSub(fieldType, tmap, rmap), instSubRow(rest, tmap, rmap), optional);
    }
    case "RowEmpty": {
      return row;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const instantiate: <A>(
  sc: {
    vars: number[];
    rvars: number[];
    ty: Ty;
    eq: number[];
    ord: number[];
    eqRows: number[];
    ordRows: number[];
  } & A,
  st: St,
) => [Ty, St] = _curry(
  2,
  <A>(
    sc: {
      vars: number[];
      rvars: number[];
      ty: Ty;
      eq: number[];
      ord: number[];
      eqRows: number[];
      ordRows: number[];
    } & A,
    st: St,
  ) =>
    length(sc.vars) === 0 && length(sc.rvars) === 0 ? _tuple(sc.ty, st) : instantiateVars(sc, st),
);
const instantiateVars: <A>(
  sc: {
    vars: number[];
    eq: number[];
    ord: number[];
    rvars: number[];
    eqRows: number[];
    ordRows: number[];
    ty: Ty;
  } & A,
  st: St,
) => [Ty, St] = _curry(
  2,
  <A>(
    sc: {
      vars: number[];
      eq: number[];
      ord: number[];
      rvars: number[];
      eqRows: number[];
      ordRows: number[];
      ty: Ty;
    } & A,
    st: St,
  ) => {
    const [tmap, st1] = instMapFrom(
      sc.vars,
      _Set_fromArray(sc.eq),
      _Set_fromArray(sc.ord),
      new Map<number, Ty>(),
      st,
    );
    const [rmap, st2] = instRowMapFrom(
      sc.rvars,
      _Set_fromArray(sc.eqRows),
      _Set_fromArray(sc.ordRows),
      new Map<number, Row>(),
      st1,
    );
    return _tuple(instSub(sc.ty, tmap, rmap), st2);
  },
);
export const isUpperStart: (s: string) => boolean = (s: string) => {
  const $match = _Str_codeAt(0, s);
  switch ($match._tag) {
    case "Some": {
      const { value: c } = $match;
      return c >= 65 && c <= 90;
    }
    case "None": {
      return false;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};

const typeExprListToType = (
  tes: TypeExpr[],
  vars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  expanding: Set<string>,
): [Ty[], Map<string, Ty>, St] => {
  const $match = tes;
  if ($match.length === 0) {
    return _tuple([] as Ty[], vars, st);
  }
  if ($match.length >= 1) {
    const [te, ...rest] = $match;
    const [t, vars1, st1] = typeExprToType$(te, vars, st, aliases, expanding);
    const [restTs, vars2, st2] = typeExprListToType(rest, vars1, st1, aliases, expanding);
    return _tuple(_Array_prepend(t, restTs), vars2, st2);
  }
  throw new Error("non-exhaustive match");
};
/**
 * `unit` is an ordinary primitive name (ADR 0054), so `()` in TypeExpr — which the
 * parser lowers to `TyName("unit")` — needs no special case here.
 * What a host threw or rejected with (ADR 0278). An alias of the prelude, so it
 * expands as one of the module's own.
 */
const hostErrorTy: Ty = Types.TyRecord(
  Types.RowExtend(
    "name",
    tPrim("string"),
    false,
    Types.RowExtend("message", tPrim("string"), false, Types.RowEmpty),
  ),
);
const typeExprName = (
  name: string,
  vars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  expanding: Set<string>,
): [Ty, Map<string, Ty>, St] => {
  if (_Array_contains(name, primTypeNames)) {
    return _tuple(primType(name), vars, st);
  } else {
    const $match = _Map_get(name, vars);
    switch ($match._tag) {
      case "Some": {
        const { value: v } = $match;
        return _tuple(v, vars, st);
      }
      case "None": {
        const $match$ = _Map_get(name, aliases);
        switch ($match$._tag) {
          case "Some": {
            const { value: info } = $match$;
            const [t, st1] = aliasRow(name, info, [] as Ty[], st, aliases, expanding);
            return _tuple(t, vars, st1);
          }
          case "None": {
            if (name === "HostError") {
              return _tuple(hostErrorTy, vars, st);
            } else {
              if (isUpperStart(name)) {
                return _tuple(tPrim(name), vars, st);
              } else {
                const [v, st1] = freshVar(st);
                return _tuple(v, _Map_set(name, v, vars), st1);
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
  }
};
const typeExprToType$ = (
  te: TypeExpr,
  vars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  expanding: Set<string>,
): [Ty, Map<string, Ty>, St] => {
  let $te = te;
  let $vars = vars;
  let $st = st;
  let $aliases = aliases;
  let $expanding = expanding;
  while (true) {
    const te = $te,
      vars = $vars,
      st = $st,
      aliases = $aliases,
      expanding = $expanding;
    {
      const $loopMatch = te;
      if ($loopMatch._tag === "TyArrow") {
        const { from: fromTe, to: toTe } = $loopMatch;
        return (([fromT, vars1, st1]: [Ty, Map<string, Ty>, St]) => {
          const [toT, vars2, st2] = typeExprToType$(toTe, vars1, st1, aliases, expanding);
          return _tuple(tArrow(fromT, toT), vars2, st2);
        })(typeExprToType$(fromTe, vars, st, aliases, expanding));
      }
      if ($loopMatch._tag === "TyApp") {
        const { ctor, args: argTes } = $loopMatch;
        return (([args, vars1, st1]: [Ty[], Map<string, Ty>, St]) => {
          const $match = _Map_get(ctor, aliases);
          switch ($match._tag) {
            case "Some": {
              const { value: info } = $match;
              const [t, st2] = aliasRow(ctor, info, args, st1, aliases, expanding);
              return _tuple(t, vars1, st2);
            }
            case "None": {
              return _tuple(tCon(ctor, args), vars1, st1);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        })(typeExprListToType(argTes, vars, st, aliases, expanding));
      }
      if ($loopMatch._tag === "TyTuple") {
        const { elems: elemTes } = $loopMatch;
        return (([elems, vars1, st1]: [Ty[], Map<string, Ty>, St]) =>
          _tuple(tTuple(elems), vars1, st1))(
          typeExprListToType(elemTes, vars, st, aliases, expanding),
        );
      }
      if ($loopMatch._tag === "TySized") {
        const { elem: elemTe, span: sp } = $loopMatch;
        const $recur0 = Ast.TyList(elemTe, sp);
        const $recur1 = vars;
        const $recur2 = st;
        const $recur3 = aliases;
        const $recur4 = expanding;
        $te = $recur0;
        $vars = $recur1;
        $st = $recur2;
        $aliases = $recur3;
        $expanding = $recur4;
        continue;
      }
      if ($loopMatch._tag === "TyList") {
        const { elem: elemTe } = $loopMatch;
        return (([elemT, vars1, st1]: [Ty, Map<string, Ty>, St]) =>
          _tuple(tCon("Array", [elemT]), vars1, st1))(
          typeExprToType$(elemTe, vars, st, aliases, expanding),
        );
      }
      if ($loopMatch._tag === "TyName") {
        const { name } = $loopMatch;
        return typeExprName(name, vars, st, aliases, expanding);
      }
      if ($loopMatch._tag === "TyQual") {
        const { alias, name, args: argTes } = $loopMatch;
        return (([args, vars1, st1]: [Ty[], Map<string, Ty>, St]) => {
          const $match = _Map_get(`${alias}.${name}`, aliases);
          switch ($match._tag) {
            case "Some": {
              const { value: info } = $match;
              const [t, st2] = aliasRow(name, info, args, st1, aliases, expanding);
              return _tuple(t, vars1, st2);
            }
            case "None": {
              return _tuple(tCon(name, args), vars1, st1);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        })(typeExprListToType(argTes, vars, st, aliases, expanding));
      }
      if ($loopMatch._tag === "TyLit") {
        const { value } = $loopMatch;
        return _tuple(tLit(value), vars, st);
      }
      if ($loopMatch._tag === "TyUnion") {
        const { members } = $loopMatch;
        return (([ts, vars1, st1]: [Ty[], Map<string, Ty>, St]) => _tuple(tUnion(ts), vars1, st1))(
          typeExprListToType(members, vars, st, aliases, expanding),
        );
      }
      if ($loopMatch._tag === "TyFields") {
        const { fields } = $loopMatch;
        return (([row, vars1, st1]: [Row, Map<string, Ty>, St]) =>
          _tuple(tRecord(row), vars1, st1))(aliasFieldsFrom(fields, vars, st, aliases, expanding));
      }
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * surface type-expr -> HM type. Prim names map to their type; Uppercase names
 * are nullary constructors (unless a transparent alias expands them);
 * lowercase names are type variables, shared by name within one signature
 * via the threaded `vars` cache.
 */
export const typeExprToType: _Curry<
  [
    te: TypeExpr,
    vars: Map<string, Ty>,
    st: St,
    aliases: Map<string, AliasInfo>,
    expanding: Set<string>,
  ],
  [Ty, Map<string, Ty>, St]
> = _curry(5, typeExprToType$);
const aliasLocalVarsFrom: <A>(params: A[], args: Ty[], st: St) => [Map<A, Ty>, St] = _curry(
  3,
  <A>(params: A[], args: Ty[], st: St) => {
    const $match = params;
    if ($match.length === 0) {
      return _tuple(new Map<A, Ty>(), st);
    }
    if ($match.length >= 1) {
      const [p, ...restParams] = $match;
      const $match$ = args;
      if ($match$.length >= 1) {
        const [a, ...restArgs] = $match$;
        const [restMap, st1] = aliasLocalVarsFrom(restParams, restArgs, st);
        return _tuple(_Map_set(p, a, restMap), st1);
      }
      if ($match$.length === 0) {
        const [v, st1] = freshVar(st);
        const [restMap, st2] = aliasLocalVarsFrom(restParams, [] as Ty[], st1);
        return _tuple(_Map_set(p, v, restMap), st2);
      }
      throw new Error("non-exhaustive match");
    }
    throw new Error("non-exhaustive match");
  },
);
const rowHasLabel$ = (label: string, row: Row): boolean => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label: l, rest } = $match;
      return l === label || rowHasLabel$(label, rest);
    }
    default: {
      return false;
    }
  }
};
export const rowHasLabel: _Curry<[label: string, row: Row], boolean> = _curry(2, rowHasLabel$);
const spreadRowInto$ = (spread: Ty, rest: Row): Row => {
  const $match = spread;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return spreadFieldsInto(row, rest);
    }
    default: {
      return rest;
    }
  }
};
/**
 * `...A` (ADR 0154): put a spread record's fields ahead of `rest`, dropping
 * any a later field of the same name overrides. A non-record spread (an open
 * row, a variant, an unknown name) contributes nothing.
 */
export const spreadRowInto: _Curry<[spread: Ty, rest: Row], Row> = _curry(2, spreadRowInto$);
const spreadFieldsInto = (row: Row, rest: Row): Row => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
        const { label: l, fieldType: t, optional: o, rest: tail } = $loopMatch;
        if (rowHasLabel$(l, rest)) {
          const $recur0 = tail;
          const $recur1 = rest;
          row = $recur0;
          rest = $recur1;
          continue;
        } else {
          return RowExtend(l, t, o, spreadFieldsInto(tail, rest));
        }
      }
      return rest;
    }
  }
};
const aliasFieldsFrom = (
  fields: AliasField[],
  vars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  expanding: Set<string>,
): [Row, Map<string, Ty>, St] => {
  const $match = fields;
  if ($match.length === 0) {
    return _tuple(RowEmpty as Row, vars, st);
  }
  if ($match.length >= 1) {
    const [fld, ...rest] = $match;
    const [ft, vars1, st1] = typeExprToType$(fld.fieldType, vars, st, aliases, expanding);
    const [restRow, vars2, st2] = aliasFieldsFrom(rest, vars1, st1, aliases, expanding);
    return fld.spread
      ? _tuple(spreadRowInto$(ft, restRow), vars2, st2)
      : rowHasLabel$(fld.name, restRow)
        ? _tuple(restRow, vars2, st2)
        : _tuple(rField(fld.name, ft, restRow, fld.optional), vars2, st2);
  }
  throw new Error("non-exhaustive match");
};
/**
 * Expand a record alias to its structural row. `args` binds its type params
 * positionally; params past `args.length` become fresh generic vars.
 * `expanding` breaks reference cycles (`type T = { self: T }`) by falling
 * back to the bare nominal `con(name, args)` — finite, though that field
 * then unifies nominally. The key of an alias two imports away has a prefix
 * (`S.T`), and a type has no prefix.
 */
const aliasRow = (
  name: string,
  info: AliasInfo,
  args: Ty[],
  st: St,
  aliases: Map<string, AliasInfo>,
  expanding: Set<string>,
): [Ty, St] => {
  if (_Set_has(name, expanding)) {
    return _tuple(tCon(bareAliasName(name), args), st);
  } else {
    const $match = info.expr;
    switch ($match._tag) {
      case "Some": {
        const { value: te } = $match;
        const [local, st1] = aliasLocalVarsFrom(info.params, args, st);
        const [t, , st2] = typeExprToType$(te, local, st1, aliases, _Set_add(name, expanding));
        return _tuple(t, st2);
      }
      case "None": {
        const [local, st1] = aliasLocalVarsFrom(info.params, args, st);
        const next: Set<string> = _Set_add(name, expanding);
        const [row, , st2] = aliasFieldsFrom(info.fields, local, st1, aliases, next);
        return _tuple(tRecord(row), st2);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};
const pvarsFrom: <A>(params: A[], st: St) => [Map<A, Ty>, Ty[], St] = _curry(
  2,
  <A>(params: A[], st: St) => {
    const $match = params;
    if ($match.length === 0) {
      return _tuple(new Map<A, Ty>(), [] as Ty[], st);
    }
    if ($match.length >= 1) {
      const [p, ...rest] = $match;
      const [v, st1] = freshVar(st);
      const [restMap, restVars, st2] = pvarsFrom(rest, st1);
      return _tuple(_Map_set(p, v, restMap), _Array_prepend(v, restVars), st2);
    }
    throw new Error("non-exhaustive match");
  },
);
const ctorFieldsArrowFrom = (
  fields: CtorField[],
  pvars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  result: Ty,
): [Ty, St] => {
  const $match = fields;
  if ($match.length === 0) {
    return _tuple(result, st);
  }
  if ($match.length >= 1) {
    const [fld, ...rest] = $match;
    const [ft, , st1] = typeExprToType$(
      fld.fieldType,
      pvars,
      st,
      aliases,
      _Set_fromArray([] as string[]),
    );
    const [restT, st2] = ctorFieldsArrowFrom(rest, pvars, st1, aliases, result);
    return _tuple(tArrow(ft, restT), st2);
  }
  throw new Error("non-exhaustive match");
};
/**
 * A variant's constructors become curried functions into that variant type,
 * polymorphic over the type's parameters. `type Result a e = | Ok(a) | Err(e)`
 * gives `Ok : forall a e. a -> Result a e` — a ctor scheme is closed by
 * construction (quantifies every var the fields introduced), nothing leaks
 * from env.
 */
export const ctorScheme: <E>(
  typeName: string,
  params: string[],
  c: { fields: CtorField[] } & E,
  st: St,
  aliases: Map<string, AliasInfo>,
) => [Scheme, St] = _curry(
  5,
  <E>(
    typeName: string,
    params: string[],
    c: { fields: CtorField[] } & E,
    st: St,
    aliases: Map<string, AliasInfo>,
  ) => {
    const [pvars, pvarTypes, st1] = pvarsFrom(params, st);
    const result: Ty = tCon(typeName, pvarTypes);
    const [ty, st2] = ctorFieldsArrowFrom(c.fields, pvars, st1, aliases, result);
    const sets: VarSets = collect$(ty, emptyVarSets);
    return _tuple(bareScheme(_Set_toArray(sets.tv), _Set_toArray(sets.rv), ty), st2);
  },
);
/**
 * Payload of every constructor, in one shared copy of `params`, so inference
 * can see a `List` that is not itself a type argument (ADR 0138).
 */
export const variantArm: <A, B>(
  params: string[],
  ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
  st: St,
  aliases: Map<string, AliasInfo>,
) => [VariantArm, St] = _curry(
  4,
  <A, B>(
    params: string[],
    ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
    st: St,
    aliases: Map<string, AliasInfo>,
  ) => {
    const [pvars, pvarTypes, st1] = pvarsFrom(params, st);
    const [fields, st2] = armFieldsFrom(ctors, pvars, st1, aliases, [] as Ty[]);
    return _tuple({ params: pvarTypes, fields: fields }, st2);
  },
);
const armFieldsFrom: <A, B>(
  ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
  pvars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  acc: Ty[],
) => [Ty[], St] = _curry(
  5,
  <A, B>(
    ctors: ({ fields: ({ fieldType: TypeExpr } & A)[] } & B)[],
    pvars: Map<string, Ty>,
    st: St,
    aliases: Map<string, AliasInfo>,
    acc: Ty[],
  ) => {
    const $match = ctors;
    if ($match.length === 0) {
      return _tuple(acc, st);
    }
    if ($match.length >= 1) {
      const [c, ...rest] = $match;
      const [acc1, st1] = armFieldTypes(c.fields, pvars, st, aliases, acc);
      return armFieldsFrom(rest, pvars, st1, aliases, acc1);
    }
    throw new Error("non-exhaustive match");
  },
);
const armFieldTypes: <A>(
  fields: ({ fieldType: TypeExpr } & A)[],
  pvars: Map<string, Ty>,
  st: St,
  aliases: Map<string, AliasInfo>,
  acc: Ty[],
) => [Ty[], St] = _curry(
  5,
  <A>(
    fields: ({ fieldType: TypeExpr } & A)[],
    pvars: Map<string, Ty>,
    st: St,
    aliases: Map<string, AliasInfo>,
    acc: Ty[],
  ) => {
    const $match = fields;
    if ($match.length === 0) {
      return _tuple(acc, st);
    }
    if ($match.length >= 1) {
      const [fld, ...rest] = $match;
      const [ft, , st1] = typeExprToType$(
        fld.fieldType,
        pvars,
        st,
        aliases,
        _Set_fromArray([] as string[]),
      );
      return armFieldTypes(rest, pvars, st1, aliases, _Array_append(ft, acc));
    }
    throw new Error("non-exhaustive match");
  },
);
const matchTysFrom = (
  tpls: Ty[],
  actuals: Ty[],
  params: Set<number>,
  binds: Map<number, Ty>,
  i: number,
): Option<Map<number, Ty>> => {
  const $match = _tuple(_Array_get(i, tpls), _Array_get(i, actuals));
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: tpl }, { value: actual }] = $match as [
      Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>,
      Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
    ];
    return _Option_flatMap(
      (b: Map<number, Ty>) => matchTysFrom(tpls, actuals, params, b, i + 1),
      matchTy(tpl, actual, params, binds),
    );
  }
  return Some(binds) as Option<Map<number, Ty>>;
};
/**
 * A closed row's fields; `None` for an open one, which never folds.
 */
const closedFieldsOf = (
  row: Row,
  acc: { label: string; fieldType: Ty; optional: boolean }[],
): Option<{ label: string; fieldType: Ty; optional: boolean }[]> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowEmpty") {
        return Some(acc) as Option<{ label: string; fieldType: Ty; optional: boolean }[]>;
      }
      if ($loopMatch._tag === "RowVar") {
        return None as Option<{ label: string; fieldType: Ty; optional: boolean }[]>;
      }
      if ($loopMatch._tag === "RowExtend") {
        const { label, fieldType, optional, rest } = $loopMatch;
        const $recur0 = rest;
        acc.push({ label: label, fieldType: fieldType, optional: optional });
        row = $recur0;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const matchFieldsFrom = (
  tpls: { label: string; optional: boolean; fieldType: Ty }[],
  actuals: { label: string; optional: boolean; fieldType: Ty }[],
  params: Set<number>,
  binds: Map<number, Ty>,
  i: number,
): Option<Map<number, Ty>> => {
  const $match = _Array_get(i, tpls);
  switch ($match._tag) {
    case "None": {
      return Some(binds) as Option<Map<number, Ty>>;
    }
    case "Some": {
      const { value: t } = $match;
      const $match$ = _Array_find(
        (a: { label: string; optional: boolean; fieldType: Ty }) => a.label === t.label,
        actuals,
      );
      switch ($match$._tag) {
        case "Some": {
          const { value: a } = $match$;
          return eq(a.optional, t.optional)
            ? _Option_flatMap(
                (b: Map<number, Ty>) => matchFieldsFrom(tpls, actuals, params, b, i + 1),
                matchTy(t.fieldType, a.fieldType, params, binds),
              )
            : (None as Option<Map<number, Ty>>);
        }
        case "None": {
          return None as Option<Map<number, Ty>>;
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
 * Does `actual` fit the template `tpl`? A var in `params` binds, and a repeat
 * must agree; a record matches only closed, with the same labels.
 */
const matchTy = (
  tpl: Ty,
  actual: Ty,
  params: Set<number>,
  binds: Map<number, Ty>,
): Option<Map<number, Ty>> => {
  const $match = _tuple(tpl, actual);
  if ($match[0]._tag === "TyVar") {
    const [{ id }] = $match as [Extract<[Ty, Ty][0], { _tag: "TyVar" }>, [Ty, Ty][1]];
    if (_Set_has(id, params)) {
      const $match$ = _Map_get(id, binds);
      switch ($match$._tag) {
        case "Some": {
          const { value: prev } = $match$;
          return eq(prev, actual)
            ? (Some(binds) as Option<Map<number, Ty>>)
            : (None as Option<Map<number, Ty>>);
        }
        case "None": {
          return Some(_Map_set(id, actual, binds)) as Option<Map<number, Ty>>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  }
  if ($match[0]._tag === "TyVar" && $match[1]._tag === "TyVar") {
    const [{ id: a }, { id: b }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyVar" }>,
      Extract<[Ty, Ty][1], { _tag: "TyVar" }>,
    ];
    return a === b ? (Some(binds) as Option<Map<number, Ty>>) : (None as Option<Map<number, Ty>>);
  }
  if ($match[0]._tag === "TyCon" && $match[1]._tag === "TyCon") {
    const [{ name: n, args: targs }, { name: m, args: aargs }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyCon" }>,
      Extract<[Ty, Ty][1], { _tag: "TyCon" }>,
    ];
    return n === m && length(targs) === length(aargs)
      ? matchTysFrom(targs, aargs, params, binds, 0)
      : (None as Option<Map<number, Ty>>);
  }
  if ($match[0]._tag === "TyFn" && $match[1]._tag === "TyFn") {
    const [{ from: tf, to: tt }, { from: af, to: at }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyFn" }>,
      Extract<[Ty, Ty][1], { _tag: "TyFn" }>,
    ];
    return _Option_flatMap(
      (b: Map<number, Ty>) => matchTy(tt, at, params, b),
      matchTy(tf, af, params, binds),
    );
  }
  if ($match[0]._tag === "TyRecord" && $match[1]._tag === "TyRecord") {
    const [{ row: trow }, { row: arow }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TyRecord" }>,
      Extract<[Ty, Ty][1], { _tag: "TyRecord" }>,
    ];
    const $match$ = _tuple(
      closedFieldsOf(trow, [] as { label: string; fieldType: Ty; optional: boolean }[]),
      closedFieldsOf(arow, [] as { label: string; fieldType: Ty; optional: boolean }[]),
    );
    if ($match$[0]._tag === "Some" && $match$[1]._tag === "Some") {
      const [{ value: tfs }, { value: afs }] = $match$ as [
        Extract<
          [
            Option<{ label: string; fieldType: Ty; optional: boolean }[]>,
            Option<{ label: string; fieldType: Ty; optional: boolean }[]>,
          ][0],
          { _tag: "Some" }
        >,
        Extract<
          [
            Option<{ label: string; fieldType: Ty; optional: boolean }[]>,
            Option<{ label: string; fieldType: Ty; optional: boolean }[]>,
          ][1],
          { _tag: "Some" }
        >,
      ];
      return length(tfs) === length(afs)
        ? matchFieldsFrom(tfs, afs, params, binds, 0)
        : (None as Option<Map<number, Ty>>);
    }
    return None as Option<Map<number, Ty>>;
  }
  if ($match[0]._tag === "TySingleton" && $match[1]._tag === "TySingleton") {
    const [{ base: tb, value: tv }, { base: ab, value: av }] = $match as [
      Extract<[Ty, Ty][0], { _tag: "TySingleton" }>,
      Extract<[Ty, Ty][1], { _tag: "TySingleton" }>,
    ];
    return tb === ab && tv === av
      ? (Some(binds) as Option<Map<number, Ty>>)
      : (None as Option<Map<number, Ty>>);
  }
  if ($match[0]._tag === "TyOneOf" && $match[1]._tag === "TyOneOf") {
    return eq(tpl, actual)
      ? (Some(binds) as Option<Map<number, Ty>>)
      : (None as Option<Map<number, Ty>>);
  }
  return None as Option<Map<number, Ty>>;
};
const templateRowFrom = (
  fields: AliasField[],
  vars: Map<string, Ty>,
  aliases: Map<string, AliasInfo>,
  i: number,
): Row => {
  const $match = _Array_get(i, fields);
  switch ($match._tag) {
    case "None": {
      return RowEmpty as Row;
    }
    case "Some": {
      const { value: f } = $match;
      const [t, _vars, _st] = typeExprToType$(
        f.fieldType,
        vars,
        Types.mkSt(0),
        aliases,
        _Set_fromArray([] as string[]),
      );
      const rest: Row = templateRowFrom(fields, vars, aliases, i + 1);
      return f.spread
        ? spreadRowInto$(t, rest)
        : rowHasLabel$(f.name, rest)
          ? rest
          : RowExtend(f.name, t, f.optional, rest);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Template ids sit far below the inferrer's (which start at 1000), so a
 * template var never collides with a var of the type it is matched against.
 */
const templateVars: <A>(params: A[]) => [Map<A, Ty>, number[]] = <A>(params: A[]) =>
  params.reduce(
    ([vs, ids]: [Map<A, Ty>, number[]], p: A) => {
      const id: number = -1000000 - length(ids);
      return _tuple(_Map_set(p, TyVar(id), vs), _push(ids, id));
    },
    _tuple(new Map<A, Ty>(), [] as number[]),
  );
const allBound = (ids: number[], binds: Map<number, Ty>): boolean =>
  _Array_every((id: number) => _Map_has(id, binds), ids);
const bareAliasName: (key: string) => string = (key: string) => {
  const parts: string[] = _Str_split(".", key);
  return _Option_unwrapOr(key, _Array_get(length(parts) - 1, parts));
};
const foldingAliasFrom = (
  t: Ty,
  keys: string[],
  aliases: Map<string, AliasInfo>,
  i: number,
): Option<string> => {
  const $match = _Array_get(i, keys);
  switch ($match._tag) {
    case "None": {
      return None as Option<string>;
    }
    case "Some": {
      const { value: key } = $match;
      const next: () => Option<string> = () => foldingAliasFrom(t, keys, aliases, i + 1);
      const $match$ = _Map_get(key, aliases);
      switch ($match$._tag) {
        case "Some": {
          const { value: info } = $match$;
          const $match$$ = info.expr;
          switch ($match$$._tag) {
            case "Some": {
              return next();
            }
            case "None": {
              const [vars, ids] = templateVars(info.params);
              const tpl: Ty = TyRecord(templateRowFrom(info.fields, vars, aliases, 0));
              const $match$$$ = matchTy(tpl, t, _Set_fromArray(ids), new Map<number, Ty>());
              switch ($match$$$._tag) {
                case "Some": {
                  const { value: binds } = $match$$$;
                  return allBound(ids, binds)
                    ? (Some(bareAliasName(key)) as Option<string>)
                    : next();
                }
                case "None": {
                  return next();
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
        case "None": {
          return next();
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
const nominalTypeName$ = (t: Ty, aliases: Map<string, AliasInfo>): Option<string> => {
  const $match = widenLits(t);
  switch ($match._tag) {
    case "TyCon": {
      const { name } = $match;
      return isUpperStart(name) ? (Some(name) as Option<string>) : (None as Option<string>);
    }
    case "TyRecord": {
      const { row } = $match;
      return foldingAliasFrom(TyRecord(row), _Map_keys(aliases), aliases, 0);
    }
    default: {
      return None as Option<string>;
    }
  }
};
/**
 * The declared type a recorded type names, for go-to-type: a capitalised
 * constructor head, or the first record alias (in declaration order) whose
 * closed row it fits once literals widen. A phantom alias param cannot be
 * named from the row, so that alias is skipped, as in src/ast/types.ts.
 */
export const nominalTypeName: _Curry<
  [t: Ty, aliases: Map<string, AliasInfo>],
  Option<string>
> = _curry(2, nominalTypeName$);

const foldTemplatesFrom = (
  keys: string[],
  aliases: Map<string, AliasInfo>,
  i: number,
  acc: FoldTemplate[],
): FoldTemplate[] => {
  let $keys = keys;
  let $aliases = aliases;
  let $i = i;
  let $acc = acc;
  while (true) {
    const keys = $keys,
      aliases = $aliases,
      i = $i,
      acc = $acc;
    if (Number.isInteger(i) && i >= 0 && i < keys.length) {
      {
        const $loopMatch = keys[i];
        {
          const key = $loopMatch;
          {
            const $loopMatch = _Map_get(key, aliases);
            if ($loopMatch._tag === "None") {
              const $recur0 = keys;
              const $recur1 = aliases;
              const $recur2 = i + 1;
              const $recur3 = acc;
              $keys = $recur0;
              $aliases = $recur1;
              $i = $recur2;
              $acc = $recur3;
              continue;
            }
            if ($loopMatch._tag === "Some") {
              const { value: info } = $loopMatch;
              return (([_vars, ids]: [Map<string, Ty>, number[]]) => {
                const name: string = bareAliasName(key);
                const [tpl, _st] = aliasRow(
                  name,
                  info,
                  map((id: number) => TyVar(id), ids),
                  Types.mkSt(0),
                  aliases,
                  _Set_fromArray([] as string[]),
                );
                return foldTemplatesFrom(
                  keys,
                  aliases,
                  i + 1,
                  _Array_append({ name: name, ids: ids, tpl: tpl }, acc),
                );
              })(templateVars(info.params));
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return acc;
    }
  }
};
/**
 * The first template (declaration order) `t` fits, as the alias name and its
 * arguments. A phantom param cannot be read off `t`, so that alias is skipped.
 */
const foldHeadFrom = (t: Ty, tpls: FoldTemplate[], i: number): Option<[string, Ty[]]> => {
  let $t = t;
  let $tpls = tpls;
  let $i = i;
  while (true) {
    const t = $t,
      tpls = $tpls,
      i = $i;
    if (Number.isInteger(i) && i >= 0 && i < tpls.length) {
      {
        const $loopMatch = tpls[i];
        {
          const a = $loopMatch;
          {
            const $loopMatch = matchTy(a.tpl, t, _Set_fromArray(a.ids), new Map<number, Ty>());
            if ($loopMatch._tag === "Some") {
              const { value: binds } = $loopMatch;
              if (allBound(a.ids, binds)) {
                return Some(
                  _tuple(
                    a.name,
                    map((id: number) => _Map_getOr(t, id, binds), a.ids),
                  ),
                ) as Option<[string, Ty[]]>;
              } else {
                const $recur0 = t;
                const $recur1 = tpls;
                const $recur2 = i + 1;
                $t = $recur0;
                $tpls = $recur1;
                $i = $recur2;
                continue;
              }
            }
            if ($loopMatch._tag === "None") {
              const $recur0 = t;
              const $recur1 = tpls;
              const $recur2 = i + 1;
              $t = $recur0;
              $tpls = $recur1;
              $i = $recur2;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    } else {
      return None as Option<[string, Ty[]]>;
    }
  }
};
/**
 * Top-down: a node is tried whole first, then its children fold too.
 */
const foldWith = (t: Ty, tpls: FoldTemplate[]): Ty => {
  const $match = foldHeadFrom(t, tpls, 0);
  if ($match._tag === "Some") {
    const {
      value: [name, args],
    } = $match as Extract<Option<[string, Ty[]]>, { _tag: "Some" }>;
    return tCon(
      name,
      map((a: Ty) => foldWith(a, tpls), args),
    );
  }
  if ($match._tag === "None") {
    const $match$ = t;
    switch ($match$._tag) {
      case "TyCon": {
        const { name, args } = $match$;
        return tCon(
          name,
          map((a: Ty) => foldWith(a, tpls), args),
        );
      }
      case "TyFn": {
        const { from: fromT, to: toT } = $match$;
        return tArrow(foldWith(fromT, tpls), foldWith(toT, tpls));
      }
      case "TyRecord": {
        const { row } = $match$;
        return tRecord(foldRowWith(row, tpls));
      }
      case "TyOneOf": {
        const { members } = $match$;
        return tUnion(map((m: Ty) => foldWith(m, tpls), members));
      }
      default: {
        return t;
      }
    }
  }
  throw new Error("non-exhaustive match");
};
const foldRowWith = (row: Row, tpls: FoldTemplate[]): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType, optional, rest } = $match;
      return RowExtend(label, foldWith(fieldType, tpls), optional, foldRowWith(rest, tpls));
    }
    default: {
      return row;
    }
  }
};
const foldAliases$ = (t: Ty, aliases: Map<string, AliasInfo>): Ty =>
  foldAliasesAt$(t, _Map_keys(aliases), aliases);
/**
 * `t` with every node that fits an alias rewritten to `Name<args>`. Fold
 * before widening literals, as hover does: a literal fits no primitive.
 */
export const foldAliases: _Curry<[t: Ty, aliases: Map<string, AliasInfo>], Ty> = _curry(
  2,
  foldAliases$,
);
const foldAliasesAt$ = (t: Ty, keys: string[], aliases: Map<string, AliasInfo>): Ty =>
  foldWith(t, foldTemplatesFrom(keys, aliases, 0, [] as FoldTemplate[]));
/**
 * `foldAliases` over only the aliases `keys` names, tried in that order. The
 * `.d.ts` writer passes the file's own aliases in declaration order, so a
 * dependency's alias stays structural (ADR 0092).
 */
export const foldAliasesAt: _Curry<[t: Ty, keys: string[], aliases: Map<string, AliasInfo>], Ty> =
  _curry(3, foldAliasesAt$);
