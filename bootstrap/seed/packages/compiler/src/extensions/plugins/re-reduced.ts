import type { Expr, Field, LamParam, SeqElem } from "../../ast/ast";
import type { Row, SpanAt, St, Ty } from "../../infer/types";
import type { IErr } from "../../infer/infer-err";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_drop,
  _Array_find,
  _Array_get,
  _Map_fromEntries,
  _Map_get,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Str_join,
  _curry,
  _tuple,
  eq,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../../ast/ast";
import { mapScoped, paramBinds } from "../../ast/names";
import { exprSpan } from "../../ast/spans";
import { typeErr } from "../../infer/infer-err";
import { isUpper } from "../../parser/cursor";
import { tBool, tNumber, tString } from "../../infer/schemes";
import {
  RowEmpty,
  RowExtend,
  TyCon,
  TyFn,
  TyRecord,
  TyVar,
  freshRowVar,
  freshVar,
  rExtend,
  tArrow,
  tCon,
  tLit,
  tRecord,
  tUnion,
  tUnit,
  zonk,
} from "../../infer/types";
const intentOf: (own: Ty) => Ty = (own: Ty) => tCon("Intent", [tArrow(own, tUnit)]);
const tArray: (t: Ty) => Ty = (t: Ty) => tCon("Array", [t]);
const emitOf: (own: Ty) => Ty = (own: Ty) => tArray(intentOf(own));
const signalOf: (t: Ty) => Ty = (t: Ty) => tRecord(rExtend("value", t, RowEmpty as Row));
const fieldOf = (row: Row, label: string): Option<Ty> => {
  while (true) {
    {
      const $loopMatch = row;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
        const { label: l, fieldType: t, rest } = $loopMatch;
        if (l === label) {
          return Some(t) as Option<Ty>;
        } else {
          const $recur0 = rest;
          const $recur1 = label;
          row = $recur0;
          label = $recur1;
          continue;
        }
      }
      return None as Option<Ty>;
    }
  }
};
const rowFields: (row: Row) => [string, Ty][] = (row: Row) => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: t, rest } = $match;
      return [_tuple(label, t), ...rowFields(rest)];
    }
    default: {
      return [] as [string, Ty][];
    }
  }
};
const mapRow = (row: Row, f: (a: Ty) => Ty): Row => {
  const $match = row;
  switch ($match._tag) {
    case "RowExtend": {
      const { label, fieldType: t, optional, rest } = $match;
      return RowExtend(label, f(t), optional, mapRow(rest, f));
    }
    default: {
      return row;
    }
  }
};
const rowOf: (fields: [string, Ty][]) => Row = (fields: [string, Ty][]) => {
  const $match = fields;
  if ($match.length === 0) {
    return RowEmpty as Row;
  }
  if ($match.length >= 1) {
    const [[label, t], ...rest] = $match;
    return rExtend(label, t, rowOf(rest));
  }
  throw new Error("non-exhaustive match");
};
const resultRow: (t: Option<Ty>) => Row = (t: Option<Ty>) => {
  const $match = t;
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "TyFn" &&
    typeof $match.value.to === "object" &&
    $match.value.to._tag === "TyRecord"
  ) {
    const {
      value: {
        to: { row },
      },
    } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }> & {
        to: Extract<
          Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>["to"],
          { _tag: "TyRecord" }
        >;
      };
    };
    return row;
  }
  return RowEmpty as Row;
};
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return Some(name) as Option<string>;
      }
      return None as Option<string>;
    }
  }
};
const builderOf: (e: Expr) => Option<[string, Expr]> = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ELambda" && $match.params.length === 1) {
    const {
      params: [p],
      body,
    } = $match as Extract<Expr, { _tag: "ELambda" }>;
    return _Option_map((name: string) => _tuple(name, body), paramName(p));
  }
  return None as Option<[string, Expr]>;
};
const allOf: <A, B>(f: (a: A) => Option<B>, items: A[]) => Option<B[]> = _curry(
  2,
  <A, B>(f: (a: A) => Option<B>, items: A[]) => {
    const $match = items;
    if ($match.length === 0) {
      return Some([] as B[]) as Option<B[]>;
    }
    if ($match.length >= 1) {
      const [x, ...rest] = $match;
      const $match$ = f(x);
      switch ($match$._tag) {
        case "None": {
          return None;
        }
        case "Some": {
          const { value: y } = $match$;
          return _Option_map((ys: B[]) => [y, ...ys], allOf(f, rest));
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const actionSites: (e: Expr) => Option<[string, Expr][]> = (e: Expr) => {
  const $match = builderOf(e);
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value[1] === "object" &&
    $match.value[1]._tag === "ERecord" &&
    typeof $match.value[1].spread === "object" &&
    $match.value[1].spread._tag === "None"
  ) {
    const {
      value: [on, { fields }],
    } = $match as Extract<Option<[string, Expr]>, { _tag: "Some" }> & {
      value: [
        Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][0],
        Extract<
          Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][1],
          { _tag: "ERecord" }
        > & {
          spread: Extract<
            Extract<
              Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][1],
              { _tag: "ERecord" }
            >["spread"],
            { _tag: "None" }
          >;
        },
      ];
    };
    return allOf((f: Field) => {
      const $match$ = f.value;
      if (
        typeof $match$ === "object" &&
        $match$._tag === "ECall" &&
        typeof $match$.fn === "object" &&
        $match$.fn._tag === "ERef" &&
        $match$.args.length === 1
      ) {
        const {
          fn: { name: callee },
          args: [reducer],
        } = $match$ as Extract<Expr, { _tag: "ECall" }> & {
          fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        };
        return callee === on
          ? (Some(_tuple(f.name, reducer)) as Option<[string, Expr]>)
          : (None as Option<[string, Expr]>);
      }
      return None as Option<[string, Expr]>;
    }, fields);
  }
  return None as Option<[string, Expr][]>;
};
const reactionSite = (fx: string, e: Expr): Option<[Option<string>, Expr[]]> => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "EField" &&
    typeof $match.fn.target === "object" &&
    $match.fn.target._tag === "ERef"
  ) {
    const {
      fn: {
        target: { name: target },
        name: method,
      },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }> & {
        target: Extract<
          Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }>["target"],
          { _tag: "ERef" }
        >;
      };
    };
    return target === fx
      ? (Some(_tuple(Some(method) as Option<string>, args)) as Option<[Option<string>, Expr[]]>)
      : (None as Option<[Option<string>, Expr[]]>);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef"
  ) {
    const {
      fn: { name: callee },
      args,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
    };
    return callee === fx
      ? (Some(_tuple(None as Option<string>, args)) as Option<[Option<string>, Expr[]]>)
      : (None as Option<[Option<string>, Expr[]]>);
  }
  return None as Option<[Option<string>, Expr[]]>;
};
const reactionSites: (e: Expr) => Option<[Option<string>, Expr[]][]> = (e: Expr) => {
  const $match = builderOf(e);
  if (typeof $match === "object" && $match._tag === "None") {
    return None as Option<[Option<string>, Expr[]][]>;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value[1] === "object" &&
    $match.value[1]._tag === "EArr"
  ) {
    const {
      value: [fx, { elements }],
    } = $match as Extract<Option<[string, Expr]>, { _tag: "Some" }> & {
      value: [
        Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][0],
        Extract<Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][1], { _tag: "EArr" }>,
      ];
    };
    return allOf((el: SeqElem) => {
      const $match$ = el;
      switch ($match$._tag) {
        case "SEExpr": {
          const { expr: x } = $match$;
          return reactionSite(fx, x);
        }
        case "SESpread": {
          return None as Option<[Option<string>, Expr[]]>;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }, elements);
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: [fx, body],
    } = $match as Extract<Option<[string, Expr]>, { _tag: "Some" }>;
    return _Option_map((site: [Option<string>, Expr[]]) => [site], reactionSite(fx, body));
  }
  throw new Error("non-exhaustive match");
};
const payloadOf: (reducer: Ty) => Option<Ty> = (reducer: Ty) => {
  const $match = reducer;
  if (
    typeof $match === "object" &&
    $match._tag === "TyFn" &&
    typeof $match.to === "object" &&
    $match.to._tag === "TyFn"
  ) {
    const {
      to: { from: payload },
    } = $match as Extract<Ty, { _tag: "TyFn" }> & {
      to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyFn" }>;
    };
    return Some(payload) as Option<Ty>;
  }
  return None as Option<Ty>;
};
const patchOf: (reducer: Ty) => Option<Ty> = (reducer: Ty) => {
  const $match = reducer;
  if (
    typeof $match === "object" &&
    $match._tag === "TyFn" &&
    typeof $match.to === "object" &&
    $match.to._tag === "TyFn"
  ) {
    const {
      to: { to: patch },
    } = $match as Extract<Ty, { _tag: "TyFn" }> & {
      to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyFn" }>;
    };
    return Some(patch) as Option<Ty>;
  }
  if (typeof $match === "object" && $match._tag === "TyFn") {
    const { to: patch } = $match;
    return Some(patch) as Option<Ty>;
  }
  return None as Option<Ty>;
};
const creatorOf: (reducer: Ty) => Ty = (reducer: Ty) =>
  tArrow(_Option_unwrapOr(tUnit, payloadOf(reducer)), tUnit);
const derivedSignal: (t: Ty) => Ty = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { to: value } = $match;
      return signalOf(value);
    }
    default: {
      return signalOf(t);
    }
  }
};
const actionName: (reducers: Row) => Ty = (reducers: Row) => {
  const $match = rowFields(reducers);
  if ($match.length === 0) {
    return tString;
  }
  {
    const fields = $match;
    return tUnion(map(([label, ,]: [string, Ty]) => tLit(label), fields));
  }
};
const openRecord: <A>(st: { next: number } & A) => [Ty, { next: number } & A] = <A>(
  st: { next: number } & A,
) => {
  const [row, st1] = freshRowVar(st);
  return _tuple(tRecord(row), st1);
};
const signalsOf: <A>(state: Option<Ty>, st: { next: number } & A) => [Ty, { next: number } & A] =
  _curry(2, <A>(state: Option<Ty>, st: { next: number } & A) => {
    const $match = state;
    if (
      typeof $match === "object" &&
      $match._tag === "Some" &&
      typeof $match.value === "object" &&
      $match.value._tag === "TyRecord"
    ) {
      const {
        value: { row },
      } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
        value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyRecord" }>;
      };
      return _tuple(tRecord(mapRow(row, signalOf)), st);
    }
    return openRecord(st);
  });
const storeOf: <A>(def: Ty, st: { next: number } & A) => [Ty, { next: number } & A] = _curry(
  2,
  <A>(def: Ty, st: { next: number } & A) => {
    const $match = def;
    switch ($match._tag) {
      case "TyRecord": {
        const { row } = $match;
        const [signals, st1] = signalsOf(fieldOf(row, "state"), st);
        return _tuple(
          tRecord(
            rowOf([
              _tuple("actions", tRecord(mapRow(resultRow(fieldOf(row, "actions")), creatorOf))),
              _tuple("$state", signals),
              _tuple("getState", tArrow(tUnit, _Option_unwrapOr(signals, fieldOf(row, "state")))),
              _tuple("destroyed", tBool),
              _tuple("destroy", tArrow(tUnit, tUnit)),
              _tuple("$derived", tRecord(mapRow(resultRow(fieldOf(row, "derive")), derivedSignal))),
            ]),
          ),
          st1,
        );
      }
      default: {
        const [actions, st1] = openRecord(st);
        const [signals, st2] = openRecord(st1);
        return _tuple(tRecord(rowOf([_tuple("actions", actions), _tuple("$state", signals)])), st2);
      }
    }
  },
);
const storeField: <A>(
  store: Ty,
  label: string,
  st: { next: number } & A,
) => [Ty, { next: number } & A] = _curry(
  3,
  <A>(store: Ty, label: string, st: { next: number } & A) => {
    const $match = store;
    switch ($match._tag) {
      case "TyRecord": {
        const { row } = $match;
        const $match$ = fieldOf(row, label);
        switch ($match$._tag) {
          case "Some": {
            const { value: t } = $match$;
            return _tuple(t, st);
          }
          case "None": {
            return openRecord(st);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      default: {
        return openRecord(st);
      }
    }
  },
);
const inferAll: <A, B, C, D, E>(
  api: { inferExpr: (a: A, b: B) => Result<[C, B], D> } & E,
  es: A[],
  st: B,
) => Result<[C[], B], D> = _curry(
  3,
  <A, B, C, D, E>(api: { inferExpr: (a: A, b: B) => Result<[C, B], D> } & E, es: A[], st: B) => {
    const $match = es;
    if ($match.length === 0) {
      return Ok(_tuple([] as C[], st)) as Result<[C[], B], D>;
    }
    if ($match.length >= 1) {
      const [e, ...rest] = $match;
      return _Result_flatMap(
        ([t, st1]) =>
          _Result_flatMap(
            ([ts, st2]) => Ok(_tuple([t, ...ts], st2)) as Result<[C[], B], D>,
            inferAll(api, rest, st1),
          ),
        api.inferExpr(e, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const expect: <A, B, C, D, E, F, G>(
  api: {
    inferExpr: (a: Expr, b: A) => Result<[B, C], D>;
    passTo: (a: B, b: E, c: C, d: SpanAt) => Result<F, D>;
  } & G,
  e: Expr,
  expected: E,
  st: A,
) => Result<F, D> = _curry(
  4,
  <A, B, C, D, E, F, G>(
    api: {
      inferExpr: (a: Expr, b: A) => Result<[B, C], D>;
      passTo: (a: B, b: E, c: C, d: SpanAt) => Result<F, D>;
    } & G,
    e: Expr,
    expected: E,
    st: A,
  ) =>
    _Result_flatMap(([t, st1]) => api.passTo(t, expected, st1, exprSpan(e)), api.inferExpr(e, st)),
);
const unifyPatch: <A, B, C>(
  api: { passTo: (a: A, b: Ty, c: B, d: SpanAt) => Result<B, IErr> } & C,
  what: string,
  patch: [string, A][],
  state: Row,
  span: SpanAt,
  st: B,
) => Result<B, IErr> = _curry(
  6,
  <A, B, C>(
    api: { passTo: (a: A, b: Ty, c: B, d: SpanAt) => Result<B, IErr> } & C,
    what: string,
    patch: [string, A][],
    state: Row,
    span: SpanAt,
    st: B,
  ) => {
    const $match = patch;
    if ($match.length === 0) {
      return Ok(st) as Result<B, IErr>;
    }
    if ($match.length >= 1) {
      const [[label, t], ...rest] = $match;
      const $match$ = fieldOf(state, label);
      switch ($match$._tag) {
        case "None": {
          return Err(
            typeErr(`${what} field '${label}' is not in the container state`, span),
          ) as Result<B, IErr>;
        }
        case "Some": {
          const { value: field } = $match$;
          return _Result_flatMap(
            (st1: B) => unifyPatch(api, what, rest, state, span, st1),
            api.passTo(t, field, st, span),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const inferReducer: <A, B, C>(
  api: {
    inferExpr: (a: Expr, b: A) => Result<[Ty, { next: number } & B], IErr>;
    unify: (a: Ty, b: Ty, c: { next: number } & B, d: SpanAt) => Result<St, IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & C,
  reducer: Expr,
  state: Ty,
  st: A,
) => Result<[Ty, St], IErr> = _curry(
  4,
  <A, B, C>(
    api: {
      inferExpr: (a: Expr, b: A) => Result<[Ty, { next: number } & B], IErr>;
      unify: (a: Ty, b: Ty, c: { next: number } & B, d: SpanAt) => Result<St, IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & C,
    reducer: Expr,
    state: Ty,
    st: A,
  ) => {
    const span: SpanAt = exprSpan(reducer);
    return _Result_flatMap(
      ([t, st1]) =>
        (([out, st2]: [Ty, { next: number } & B]) =>
          _Result_flatMap(
            (st3: St) =>
              _Result_flatMap(
                (st4: St) => Ok(_tuple(zonk(t, st4), st4)) as Result<[Ty, St], IErr>,
                ((_v) =>
                  typeof _v[0] === "object" &&
                  _v[0]._tag === "Some" &&
                  typeof _v[0].value === "object" &&
                  _v[0].value._tag === "TyRecord" &&
                  typeof _v[1] === "object" &&
                  _v[1]._tag === "TyRecord"
                    ? (([
                        {
                          value: { row: patch },
                        },
                        { row },
                      ]) => unifyPatch(api, "action patch", rowFields(patch), row, span, st3))(
                        _v as [
                          Extract<[Option<Ty>, Ty][0], { _tag: "Some" }> & {
                            value: Extract<
                              Extract<[Option<Ty>, Ty][0], { _tag: "Some" }>["value"],
                              { _tag: "TyRecord" }
                            >;
                          },
                          Extract<[Option<Ty>, Ty][1], { _tag: "TyRecord" }>,
                        ],
                      )
                    : (Ok(st3) as Result<St, IErr>))(_tuple(patchOf(zonk(t, st3)), state)),
              ),
            api.unify(t, tArrow(state, out), st2, span),
          ))(freshVar(st1)),
      api.inferExpr(reducer, st),
    );
  },
);
const inferReducers: <A, B, C>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, { next: number } & B], IErr>;
    unify: (a: Ty, b: Ty, c: { next: number } & B, d: SpanAt) => Result<St, IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & C,
  sites: [A, Expr][],
  state: Ty,
  st: St,
) => Result<[[A, Ty][], St], IErr> = _curry(
  4,
  <A, B, C>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, { next: number } & B], IErr>;
      unify: (a: Ty, b: Ty, c: { next: number } & B, d: SpanAt) => Result<St, IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & C,
    sites: [A, Expr][],
    state: Ty,
    st: St,
  ) => {
    const $match = sites;
    if ($match.length === 0) {
      return Ok(_tuple([] as [A, Ty][], st)) as Result<[[A, Ty][], St], IErr>;
    }
    if ($match.length >= 1) {
      const [[label, reducer], ...rest] = $match;
      return _Result_flatMap(
        ([t, st1]) =>
          _Result_flatMap(
            ([others, st2]) =>
              Ok(_tuple([_tuple(label, t), ...others], st2)) as Result<[[A, Ty][], St], IErr>,
            inferReducers(api, rest, state, st1),
          ),
        inferReducer(api, reducer, state, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const payloadFor: <A>(
  name: Expr,
  reducers: Row,
  st: { next: number } & A,
) => [Ty, { next: number } & A] = _curry(
  3,
  <A>(name: Expr, reducers: Row, st: { next: number } & A) => {
    const known: Option<Ty> = ((_v) =>
      typeof _v === "object" && _v._tag === "EStr"
        ? (({ value: label }) => _Option_flatMap(payloadOf, fieldOf(reducers, label)))(_v)
        : (None as Option<Ty>))(name);
    const $match = known;
    switch ($match._tag) {
      case "Some": {
        const { value: t } = $match;
        return _tuple(t, st);
      }
      case "None": {
        return freshVar(st);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const readsOf = (ctx: string, e: Expr): Expr => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "EField" &&
    typeof $match.fn.target === "object" &&
    $match.fn.target._tag === "ERef" &&
    $match.fn.name === "get" &&
    $match.fn.optional === false &&
    $match.args.length === 1 &&
    typeof $match.args[0] === "object" &&
    $match.args[0]._tag === "EStr"
  ) {
    const {
      fn: {
        target: { name, span: at },
      },
      args: [{ value: key }],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }> & {
        target: Extract<
          Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }>["target"],
          { _tag: "ERef" }
        >;
      };
      args: [Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "EStr" }>];
    };
    if (name === ctx) {
      return Ast.EField(
        Ast.ECall(
          Ast.EField(Ast.ERef(name, at), "getState", false, at),
          [] as Expr[],
          None as Option<string>,
          at,
        ),
        key,
        false,
        sp,
      );
    }
  }
  return mapScoped(
    e,
    _curry(2, (child: Expr, names: string[]) =>
      _Array_contains(ctx, names) ? child : readsOf(ctx, child),
    ),
  );
};
const withReads = (at: number, run: Expr): Expr => {
  const $match = run;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body, span: sp } = $match;
      const $match$ = _Option_mapOr([] as string[], paramBinds, _Array_get(at, params));
      if ($match$.length === 1) {
        const [ctx] = $match$;
        return Ast.ELambda(params, readsOf(ctx, body), sp);
      }
      return run;
    }
    default: {
      return run;
    }
  }
};
const inferReaction: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  site: [Option<string>, Expr[]],
  signals: Ty,
  reducers: Row,
  ctx: Ty,
  emit: Ty,
  st: { next: number } & C,
) => Result<{ next: number } & C, B> = _curry(
  7,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    site: [Option<string>, Expr[]],
    signals: Ty,
    reducers: Row,
    ctx: Ty,
    emit: Ty,
    st: { next: number } & C,
  ) => {
    const $match = site;
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value === "onAction" &&
      $match[1].length >= 2
    ) {
      const [, [name, run]] = $match as [
        Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
        [Option<string>, Expr[]][1],
      ];
      return _Result_flatMap(
        (st1: { next: number } & C) =>
          (([payload, st2]: [Ty, { next: number } & C]) =>
            expect(api, withReads(1, run), tArrow(payload, tArrow(ctx, emit)), st2))(
            payloadFor(name, reducers, st1),
          ),
        expect(api, name, tString, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value === "onChange" &&
      $match[1].length >= 2
    ) {
      const [, [select, run]] = $match as [
        Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
        [Option<string>, Expr[]][1],
      ];
      const [watched, st1] = freshVar(st);
      return _Result_flatMap(
        (st2: { next: number } & C) =>
          expect(api, withReads(2, run), tArrow(watched, tArrow(watched, tArrow(ctx, emit))), st2),
        expect(api, select, tArrow(signals, watched), st1),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value === "onEnter" &&
      $match[1].length >= 2
    ) {
      const [, [pred, run]] = $match as [
        Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
        [Option<string>, Expr[]][1],
      ];
      return _Result_flatMap(
        (st1: { next: number } & C) => expect(api, withReads(0, run), tArrow(ctx, emit), st1),
        expect(api, pred, tArrow(signals, tBool), st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value === "onMount" &&
      $match[1].length >= 1
    ) {
      const [, [run]] = $match as [
        Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
        [Option<string>, Expr[]][1],
      ];
      return expect(api, withReads(0, run), tArrow(ctx, emit), st);
    }
    {
      const [, args] = $match;
      return _Result_map(([, st1]: [A[], { next: number } & C]) => st1, inferAll(api, args, st));
    }
  },
);
const inferReactions: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  sites: [Option<string>, Expr[]][],
  signals: Ty,
  reducers: Row,
  ctx: Ty,
  emit: Ty,
  st: { next: number } & C,
) => Result<{ next: number } & C, B> = _curry(
  7,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    sites: [Option<string>, Expr[]][],
    signals: Ty,
    reducers: Row,
    ctx: Ty,
    emit: Ty,
    st: { next: number } & C,
  ) => {
    const $match = sites;
    if ($match.length === 0) {
      return Ok(st) as Result<{ next: number } & C, B>;
    }
    if ($match.length >= 1) {
      const [site, ...rest] = $match;
      return _Result_flatMap(
        (st1: { next: number } & C) => inferReactions(api, rest, signals, reducers, ctx, emit, st1),
        inferReaction(api, site, signals, reducers, ctx, emit, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const exprNamed: <A, B, C>(fields: ({ name: A; value: B } & C)[], name: A) => Option<B> = _curry(
  2,
  <A, B, C>(fields: ({ name: A; value: B } & C)[], name: A) =>
    _Option_map(
      (f: { value: B; name: A } & C) => f.value,
      _Array_find((f: { name: A; value: B } & C) => eq(f.name, name), fields),
    ),
);
const inferFields: <A, B, C, D, E>(
  api: { inferExpr: (a: A, b: St) => Result<[Ty, St], B> } & D,
  fields: ({ name: C; value: A } & E)[],
  known: Map<C, Ty>,
  st: St,
) => Result<[[C, Ty][], St], B> = _curry(
  4,
  <A, B, C, D, E>(
    api: { inferExpr: (a: A, b: St) => Result<[Ty, St], B> } & D,
    fields: ({ name: C; value: A } & E)[],
    known: Map<C, Ty>,
    st: St,
  ) => {
    const $match = fields;
    if ($match.length === 0) {
      return Ok(_tuple([] as [C, Ty][], st)) as Result<[[C, Ty][], St], B>;
    }
    if ($match.length >= 1) {
      const [f, ...rest] = $match;
      return _Result_flatMap(
        ([t, st1]) =>
          _Result_flatMap(
            ([others, st2]) =>
              Ok(_tuple([_tuple(f.name, t), ...others], st2)) as Result<[[C, Ty][], St], B>,
            inferFields(api, rest, known, st1),
          ),
        _Option_match(
          _Map_get(f.name, known),
          () =>
            _Result_map(
              ([t, st1]: [Ty, St]) => _tuple(zonk(t, st1), st1),
              api.inferExpr(f.value, st),
            ),
          (t) => Ok(_tuple(t, st)) as Result<[Ty, St], B>,
        ),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const inferDerive: <A, B, C>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, { next: number } & B], A>;
    unify: (a: Ty, b: Ty, c: { next: number } & B, d: SpanAt) => Result<St, A>;
  } & C,
  derive: Option<Expr>,
  signals: Ty,
  st: St,
) => Result<[[string, Ty][], St], A> = _curry(
  4,
  <A, B, C>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, { next: number } & B], A>;
      unify: (a: Ty, b: Ty, c: { next: number } & B, d: SpanAt) => Result<St, A>;
    } & C,
    derive: Option<Expr>,
    signals: Ty,
    st: St,
  ) => {
    const $match = derive;
    switch ($match._tag) {
      case "None": {
        return Ok(_tuple([] as [string, Ty][], st)) as Result<[[string, Ty][], St], A>;
      }
      case "Some": {
        const { value: e } = $match;
        return _Result_flatMap(
          ([t, st1]) =>
            (([out, st2]: [Ty, { next: number } & B]) =>
              _Result_flatMap(
                (st3: St) =>
                  Ok(_tuple([_tuple("derive", zonk(t, st3))], st3)) as Result<
                    [[string, Ty][], St],
                    A
                  >,
                api.unify(t, tArrow(signals, out), st2, exprSpan(e)),
              ))(freshVar(st1)),
          api.inferExpr(e, st),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const inferEffects: <A, B, C>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[A, St], B>;
    passTo: (a: A, b: Ty, c: St, d: SpanAt) => Result<St, B>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, B>;
  } & C,
  effects: Option<Expr>,
  state: Ty,
  signals: Ty,
  reducers: Row,
  st: St,
) => Result<[[string, Ty][], St], B> = _curry(
  6,
  <A, B, C>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[A, St], B>;
      passTo: (a: A, b: Ty, c: St, d: SpanAt) => Result<St, B>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, B>;
    } & C,
    effects: Option<Expr>,
    state: Ty,
    signals: Ty,
    reducers: Row,
    st: St,
  ) => {
    const $match = _Option_flatMap(reactionSites, effects);
    switch ($match._tag) {
      case "None": {
        return Ok(_tuple([] as [string, Ty][], st)) as Result<[[string, Ty][], St], B>;
      }
      case "Some": {
        const { value: sites } = $match;
        const ctx: Ty = tRecord(
          rowOf([
            _tuple("getState", tArrow(tUnit, state)),
            _tuple("actions", tRecord(mapRow(reducers, creatorOf))),
          ]),
        );
        const [own, st0] = freshVar(st);
        return _Result_flatMap(
          (st1: St) =>
            _Result_flatMap(
              (st2: St) =>
                (([fx, st3]: [Ty, St]) =>
                  Ok(
                    _tuple(
                      [_tuple("effects", tArrow(fx, tArray(tCon("Reaction", [zonk(own, st2)]))))],
                      st3,
                    ),
                  ) as Result<[[string, Ty][], St], B>)(freshVar(st2)),
              ((_v) =>
                typeof _v === "object" && _v._tag === "TyVar"
                  ? api.unify(own, tUnit, st1, { start: 0, end: 0 })
                  : (Ok(st1) as Result<St, B>))(zonk(own, st1)),
            ),
          inferReactions(api, sites, signals, reducers, ctx, emitOf(own), st0),
        );
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const inferConfig: <A, B>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  fields: ({ name: string; value: Expr } & B)[],
  stateExpr: Expr,
  sites: [string, Expr][],
  st: St,
) => Result<[Row, St], IErr> = _curry(
  5,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    fields: ({ name: string; value: Expr } & B)[],
    stateExpr: Expr,
    sites: [string, Expr][],
    st: St,
  ) =>
    _Result_flatMap(
      ([stateT, st1]) =>
        ((state: Ty) =>
          (([signals, st2]: [Ty, St]) =>
            _Result_flatMap(
              ([actions, st3]) =>
                ((reducers: Row) =>
                  (([on, st4]: [Ty, St]) =>
                    _Result_flatMap(
                      ([derive, st5]) =>
                        _Result_flatMap(
                          ([effects, st6]) =>
                            ((known: Map<string, Ty>) =>
                              _Result_map(
                                ([ts, st7]: [[string, Ty][], St]) => _tuple(rowOf(ts), st7),
                                inferFields(api, fields, known, st6),
                              ))(
                              _Map_fromEntries([
                                _tuple("state", state),
                                _tuple("actions", tArrow(on, tRecord(reducers))),
                                ...derive,
                                ...effects,
                              ]),
                            ),
                          inferEffects(
                            api,
                            exprNamed(fields, "effects"),
                            state,
                            signals,
                            reducers,
                            st5,
                          ),
                        ),
                      inferDerive(api, exprNamed(fields, "derive"), signals, st4),
                    ))(freshVar(st3)))(rowOf(actions)),
              inferReducers(api, sites, state, st2),
            ))(signalsOf(Some(state) as Option<Ty>, st1)))(zonk(stateT, st1)),
      api.inferExpr(stateExpr, st),
    ),
);
const literalConfig: (config: Expr) => Option<[Field[], Expr, [string, Expr][]]> = (
  config: Expr,
) => {
  const $match = config;
  if (
    typeof $match === "object" &&
    $match._tag === "ERecord" &&
    typeof $match.spread === "object" &&
    $match.spread._tag === "None"
  ) {
    const { fields } = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
    };
    const $match$ = _tuple(
      exprNamed(fields, "state"),
      _Option_flatMap(actionSites, exprNamed(fields, "actions")),
    );
    if (
      typeof $match$[0] === "object" &&
      $match$[0]._tag === "Some" &&
      typeof $match$[1] === "object" &&
      $match$[1]._tag === "Some"
    ) {
      const [{ value: state }, { value: sites }] = $match$ as [
        Extract<[Option<Expr>, Option<[string, Expr][]>][0], { _tag: "Some" }>,
        Extract<[Option<Expr>, Option<[string, Expr][]>][1], { _tag: "Some" }>,
      ];
      return Some(_tuple(fields, state, sites)) as Option<[Field[], Expr, [string, Expr][]]>;
    }
    return None as Option<[Field[], Expr, [string, Expr][]]>;
  }
  return None as Option<[Field[], Expr, [string, Expr][]]>;
};
const inferConfigArg: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  config: Expr,
  st: St,
) => Result<[Row, St], IErr> = _curry(
  3,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    config: Expr,
    st: St,
  ) => {
    const $match = literalConfig(config);
    if (typeof $match === "object" && $match._tag === "Some") {
      const {
        value: [fields, state, sites],
      } = $match as Extract<Option<[Field[], Expr, [string, Expr][]]>, { _tag: "Some" }>;
      return inferConfig(api, fields, state, sites, st);
    }
    if (typeof $match === "object" && $match._tag === "None") {
      return _Result_flatMap(
        ([t, st1]) =>
          Ok(
            ((_v) =>
              typeof _v === "object" && _v._tag === "TyRecord"
                ? (({ row }) => _tuple(row, st1))(_v)
                : freshRowVar(st1))(zonk(t, st1)),
          ) as Result<[Row, St], IErr>,
        api.inferExpr(config, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const inferDefineContainer: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  name: Expr,
  config: Expr,
  rest: Expr[],
  st: St,
) => Result<[Ty, St], IErr> = _curry(
  5,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    name: Expr,
    config: Expr,
    rest: Expr[],
    st: St,
  ) =>
    _Result_flatMap(
      ([, st1]) =>
        _Result_flatMap(
          ([row, st2]) =>
            _Result_flatMap(
              ([, st3]) =>
                Ok(_tuple(tRecord(rExtend("name", tString, row)), st3)) as Result<[Ty, St], IErr>,
              inferAll(api, rest, st2),
            ),
          inferConfigArg(api, config, st1),
        ),
      api.inferExpr(name, st),
    ),
);
const ownIntent: (def: Ty) => Option<Ty> = (def: Ty) => {
  const $match = def;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      const $match$ = fieldOf(row, "effects");
      if (
        typeof $match$ === "object" &&
        $match$._tag === "Some" &&
        typeof $match$.value === "object" &&
        $match$.value._tag === "TyFn" &&
        typeof $match$.value.to === "object" &&
        $match$.value.to._tag === "TyCon" &&
        $match$.value.to.name === "Array" &&
        $match$.value.to.args.length === 1 &&
        typeof $match$.value.to.args[0] === "object" &&
        $match$.value.to.args[0]._tag === "TyCon" &&
        $match$.value.to.args[0].name === "Reaction" &&
        $match$.value.to.args[0].args.length === 1
      ) {
        const {
          value: {
            to: {
              args: [
                {
                  args: [own],
                },
              ],
            },
          },
        } = $match$ as Extract<Option<Ty>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }> & {
            to: Extract<
              Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>["to"],
              { _tag: "TyCon" }
            > & {
              args: [
                Extract<
                  Extract<
                    Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>["to"],
                    { _tag: "TyCon" }
                  >["args"][number],
                  { _tag: "TyCon" }
                >,
              ];
            };
          };
        };
        return Some(own) as Option<Ty>;
      }
      return None as Option<Ty>;
    }
    default: {
      return None as Option<Ty>;
    }
  }
};
const isDefault: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ERef" &&
    $match.name === "defaultInterpreters"
  ) {
    return true;
  }
  return false;
};
const checkInterpreters: <A, B>(
  api: { passTo: (a: Ty, b: Ty, c: A, d: SpanAt) => Result<A, IErr> } & B,
  def: Ty,
  value: Expr,
  t: Ty,
  isTest: boolean,
  st: A,
) => Result<A, IErr> = _curry(
  6,
  <A, B>(
    api: { passTo: (a: Ty, b: Ty, c: A, d: SpanAt) => Result<A, IErr> } & B,
    def: Ty,
    value: Expr,
    t: Ty,
    isTest: boolean,
    st: A,
  ) => {
    const $match = _tuple(ownIntent(def), t);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "TyCon" &&
      $match[1].name === "Interpreters" &&
      $match[1].args.length === 1
    ) {
      const [
        { value: own },
        {
          args: [run],
        },
      ] = $match as [
        Extract<[Option<Ty>, Ty][0], { _tag: "Some" }>,
        Extract<[Option<Ty>, Ty][1], { _tag: "TyCon" }>,
      ];
      return api.passTo(own, run, st, exprSpan(value));
    }
    if (typeof $match[0] === "object" && $match[0]._tag === "Some") {
      const [{ value: own }] = $match as [
        Extract<[Option<Ty>, Ty][0], { _tag: "Some" }>,
        [Option<Ty>, Ty][1],
      ];
      return !eq(own, tUnit) && isDefault(value) && !isTest
        ? (Err(
            typeErr(
              "this container emits `Intent.custom`: use `interpretersWith` and not `defaultInterpreters`",
              exprSpan(value),
            ),
          ) as Result<A, IErr>)
        : (Ok(st) as Result<A, IErr>);
    }
    return Ok(st) as Result<A, IErr>;
  },
);
const checkOptions: <A, B>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  def: Ty,
  fields: ({ value: Expr; name: string } & B)[],
  isTest: boolean,
  st: St,
) => Result<St, IErr> = _curry(
  5,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    def: Ty,
    fields: ({ value: Expr; name: string } & B)[],
    isTest: boolean,
    st: St,
  ) => {
    const $match = fields;
    if ($match.length === 0) {
      return Ok(st) as Result<St, IErr>;
    }
    if ($match.length >= 1) {
      const [f, ...rest] = $match;
      return _Result_flatMap(
        ([t, st1]) =>
          _Result_flatMap(
            (st2: St) => checkOptions(api, def, rest, isTest, st2),
            ((_v) =>
              _v[0] === "init" &&
              typeof _v[1] === "object" &&
              _v[1]._tag === "TyRecord" &&
              typeof _v[2] === "object" &&
              _v[2]._tag === "TyRecord"
                ? (([, { row }, { row: init }]) =>
                    ((_v) =>
                      typeof _v === "object" &&
                      _v._tag === "Some" &&
                      typeof _v.value === "object" &&
                      _v.value._tag === "TyRecord"
                        ? (({ value: { row: state } }) =>
                            unifyPatch(
                              api,
                              "init",
                              rowFields(init),
                              state,
                              exprSpan(f.value),
                              st1,
                            ))(
                            _v as Extract<Option<Ty>, { _tag: "Some" }> & {
                              value: Extract<
                                Extract<Option<Ty>, { _tag: "Some" }>["value"],
                                { _tag: "TyRecord" }
                              >;
                            },
                          )
                        : (Ok(st1) as Result<St, IErr>))(fieldOf(row, "state")))(
                    _v as [
                      [string, Ty, Ty][0],
                      Extract<[string, Ty, Ty][1], { _tag: "TyRecord" }>,
                      Extract<[string, Ty, Ty][2], { _tag: "TyRecord" }>,
                    ],
                  )
                : _v[0] === "interpreters"
                  ? (([, , interpreters]) =>
                      checkInterpreters(api, def, f.value, interpreters, isTest, st1))(_v)
                  : (Ok(st1) as Result<St, IErr>))(_tuple(f.name, def, zonk(t, st1))),
          ),
        api.inferExpr(f.value, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const inferStore: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  def: Expr,
  rest: Expr[],
  isTest: boolean,
  st: St,
) => Result<[Ty, [Ty, St]], IErr> = _curry(
  5,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    def: Expr,
    rest: Expr[],
    isTest: boolean,
    st: St,
  ) =>
    _Result_flatMap(
      ([t, st1]) =>
        ((defT: Ty) =>
          _Result_flatMap(
            (st2: St) =>
              Ok(_tuple(defT, storeOf(zonk(defT, st2), st2))) as Result<[Ty, [Ty, St]], IErr>,
            ((_v) =>
              _v.length === 1 &&
              typeof _v[0] === "object" &&
              _v[0]._tag === "ERecord" &&
              typeof _v[0].spread === "object" &&
              _v[0].spread._tag === "None"
                ? (([{ fields }]) => checkOptions(api, defT, fields, isTest, st1))(
                    _v as [
                      Extract<Expr[][number], { _tag: "ERecord" }> & {
                        spread: Extract<
                          Extract<Expr[][number], { _tag: "ERecord" }>["spread"],
                          { _tag: "None" }
                        >;
                      },
                    ],
                  )
                : _Result_map(([, s]: [Ty[], St]) => s, inferAll(api, rest, st1)))(rest),
          ))(zonk(t, st1)),
      api.inferExpr(def, st),
    ),
);
const inferUseContainer: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  def: Expr,
  rest: Expr[],
  st: St,
) => Result<[Ty, St], IErr> = _curry(
  4,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    def: Expr,
    rest: Expr[],
    st: St,
  ) => _Result_map(([, store]: [Ty, [Ty, St]]) => store, inferStore(api, def, rest, false, st)),
);
const inferTestStore: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  def: Expr,
  rest: Expr[],
  st: St,
) => Result<[Ty, St], IErr> = _curry(
  4,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    def: Expr,
    rest: Expr[],
    st: St,
  ) =>
    _Result_flatMap(
      ([defT, $·store·st1]) =>
        (([store, st1]: [Ty, St]) =>
          Ok(
            ((_v) =>
              typeof _v === "object" && _v._tag === "TyRecord"
                ? (({ row }) =>
                    _tuple(
                      tRecord(
                        rExtend(
                          "intents",
                          emitOf(_Option_unwrapOr(tUnit, ownIntent(defT))),
                          rExtend("clearIntents", tArrow(tUnit, tUnit), row),
                        ),
                      ),
                      st1,
                    ))(_v)
                : _tuple(store, st1))(store),
          ) as Result<[Ty, St], IErr>)($·store·st1),
      inferStore(api, def, rest, true, st),
    ),
);
const stateOf: (t: Ty) => Option<[Row, Row]> = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      const $match$ = fieldOf(row, "getState");
      if (
        typeof $match$ === "object" &&
        $match$._tag === "Some" &&
        typeof $match$.value === "object" &&
        $match$.value._tag === "TyFn" &&
        typeof $match$.value.to === "object" &&
        $match$.value.to._tag === "TyRecord"
      ) {
        const {
          value: {
            to: { row: state },
          },
        } = $match$ as Extract<Option<Ty>, { _tag: "Some" }> & {
          value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }> & {
            to: Extract<
              Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>["to"],
              { _tag: "TyRecord" }
            >;
          };
        };
        return Some(_tuple(row, state)) as Option<[Row, Row]>;
      }
      return None as Option<[Row, Row]>;
    }
    default: {
      return None as Option<[Row, Row]>;
    }
  }
};
const isNamespace: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name } = $match;
      return isUpper(name);
    }
    default: {
      return false;
    }
  }
};
const inferGet: <A, B, C, D>(
  api: { inferExpr: (a: Expr, b: A) => Result<[B, C], IErr> } & D,
  state: Row,
  key: Expr,
  st: A,
) => Result<[Ty, C], IErr> = _curry(
  4,
  <A, B, C, D>(
    api: { inferExpr: (a: Expr, b: A) => Result<[B, C], IErr> } & D,
    state: Row,
    key: Expr,
    st: A,
  ) => {
    const $match = key;
    switch ($match._tag) {
      case "EStr": {
        const { value: name, span: sp } = $match;
        return _Result_flatMap(
          ([, st1]) => {
            const $match$ = fieldOf(state, name);
            switch ($match$._tag) {
              case "Some": {
                const { value: t } = $match$;
                return Ok(_tuple(t, st1)) as Result<[Ty, C], IErr>;
              }
              case "None": {
                return Err(typeErr(`the state has no field '${name}'`, sp)) as Result<
                  [Ty, C],
                  IErr
                >;
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          },
          api.inferExpr(key, st),
        );
      }
      default: {
        return Err(
          typeErr("`get` takes the name of a field as a literal", exprSpan(key)),
        ) as Result<[Ty, C], IErr>;
      }
    }
  },
);
const actionNameOf: (row: Row) => Ty = (row: Row) => {
  const $match = fieldOf(row, "actions");
  if (
    typeof $match === "object" &&
    $match._tag === "Some" &&
    typeof $match.value === "object" &&
    $match.value._tag === "TyRecord"
  ) {
    const {
      value: { row: actions },
    } = $match as Extract<Option<Ty>, { _tag: "Some" }> & {
      value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyRecord" }>;
    };
    return actionName(actions);
  }
  return tString;
};
const inferMethod: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  method: string,
  store: Ty,
  row: Row,
  state: Row,
  args: Expr[],
  st: St,
) => Result<Option<[Ty, St]>, IErr> = _curry(
  7,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    method: string,
    store: Ty,
    row: Row,
    state: Row,
    args: Expr[],
    st: St,
  ) => {
    const $match = _tuple(method, args);
    if ($match[0] === "get" && $match[1].length === 1) {
      const [, [key]] = $match;
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferGet(api, state, key, st),
      );
    }
    if ($match[0] === "onAction" && $match[1].length === 1) {
      const [, [listener]] = $match;
      const [payload, st1] = freshVar(st);
      const [out, st2] = freshVar(st1);
      return _Result_flatMap(
        ([t, st3]) =>
          ((name: Ty) =>
            _Result_map(
              (st4: St) => Some(_tuple(tArrow(tUnit, tUnit), st4)) as Option<[Ty, St]>,
              api.passTo(t, tArrow(name, tArrow(payload, out)), st3, exprSpan(listener)),
            ))(
            ((_v) =>
              typeof _v === "object" &&
              _v._tag === "TyFn" &&
              typeof _v.from === "object" &&
              _v.from._tag === "TyCon" &&
              _v.from.name === "string"
                ? tString
                : actionNameOf(row))(zonk(t, st3)),
          ),
        api.inferExpr(listener, st2),
      );
    }
    if ($match[0] === "select" && $match[1].length === 1) {
      const [, [selector]] = $match;
      const [result, st1] = freshVar(st);
      return _Result_map(
        (st2: St) => Some(_tuple(signalOf(zonk(result, st2)), st2)) as Option<[Ty, St]>,
        inferSelector(api, selector, store, result, st1),
      );
    }
    if ($match[0] === "select" && $match[1].length === 2) {
      const [, [selector, equals]] = $match;
      const [result, st1] = freshVar(st);
      return _Result_flatMap(
        (st2: St) =>
          _Result_map(
            (st3: St) => Some(_tuple(signalOf(zonk(result, st3)), st3)) as Option<[Ty, St]>,
            expect(api, equals, tArrow(result, tArrow(result, tBool)), st2),
          ),
        inferSelector(api, selector, store, result, st1),
      );
    }
    return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, IErr>;
  },
);
const inferStoreMethod: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  target: Expr,
  method: string,
  args: Expr[],
  st: St,
) => Result<Option<[Ty, St]>, IErr> = _curry(
  5,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    target: Expr,
    method: string,
    args: Expr[],
    st: St,
  ) =>
    isNamespace(target)
      ? (Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, IErr>)
      : _Result_flatMap(
          ([t, st1]) =>
            ((store: Ty) => {
              const $match = stateOf(store);
              if (typeof $match === "object" && $match._tag === "Some") {
                const {
                  value: [row, state],
                } = $match as Extract<Option<[Row, Row]>, { _tag: "Some" }>;
                if (method === "get" || _Option_isSome(fieldOf(row, "$state"))) {
                  return inferMethod(api, method, store, row, state, args, st1);
                }
              }
              return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, IErr>;
            })(zonk(t, st1)),
          api.inferExpr(target, st),
        ),
);
const inferSelector: <A, B, C, D, E, F>(
  api: {
    inferExpr: (a: Expr, b: A) => Result<[B, { next: number } & E], C>;
    unify: (a: B, b: Ty, c: { next: number } & E, d: SpanAt) => Result<D, C>;
  } & F,
  selector: Expr,
  store: Ty,
  result: Ty,
  st: A,
) => Result<D, C> = _curry(
  5,
  <A, B, C, D, E, F>(
    api: {
      inferExpr: (a: Expr, b: A) => Result<[B, { next: number } & E], C>;
      unify: (a: B, b: Ty, c: { next: number } & E, d: SpanAt) => Result<D, C>;
    } & F,
    selector: Expr,
    store: Ty,
    result: Ty,
    st: A,
  ) =>
    _Result_flatMap(
      ([t, st1]) =>
        (([signals, st2]: [Ty, { next: number } & E]) =>
          (([expected, st3]: [Ty, { next: number } & E]) =>
            api.unify(t, expected, st3, exprSpan(selector)))(
            ((_v) =>
              typeof _v === "object" && _v._tag === "ELambda" && _v.params.length >= 2
                ? (([derived, st3]: [Ty, { next: number } & E]) =>
                    _tuple(tArrow(signals, tArrow(derived, result)), st3))(
                    storeField(store, "$derived", st2),
                  )
                : _tuple(tArrow(signals, result), st2))(selector),
          ))(storeField(store, "$state", st1)),
      api.inferExpr(selector, st),
    ),
);
const inferUseSelect: <A, B>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], A>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
  } & B,
  store: Expr,
  selector: Expr,
  rest: Expr[],
  st: St,
) => Result<[Ty, St], A> = _curry(
  5,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], A>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
    } & B,
    store: Expr,
    selector: Expr,
    rest: Expr[],
    st: St,
  ) =>
    _Result_flatMap(
      ([t, st1]) =>
        (([result, st2]: [Ty, St]) =>
          _Result_flatMap(
            (st3: St) =>
              _Result_flatMap(
                ([, st4]) => Ok(_tuple(result, st4)) as Result<[Ty, St], A>,
                inferAll(api, rest, st3),
              ),
            inferSelector(api, selector, zonk(t, st1), result, st2),
          ))(freshVar(st1)),
      api.inferExpr(store, st),
    ),
);
const inferUseSelectWith: <A, B>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], A>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
  } & B,
  store: Expr,
  selector: Expr,
  equals: Expr,
  rest: Expr[],
  st: St,
) => Result<[Ty, St], A> = _curry(
  6,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], A>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
    } & B,
    store: Expr,
    selector: Expr,
    equals: Expr,
    rest: Expr[],
    st: St,
  ) =>
    _Result_flatMap(
      ([result, st1]) =>
        _Result_flatMap(
          (st2: St) =>
            _Result_flatMap(
              ([, st3]) => Ok(_tuple(result, st3)) as Result<[Ty, St], A>,
              inferAll(api, rest, st2),
            ),
          expect(api, equals, tArrow(result, tArrow(result, tBool)), st1),
        ),
      inferUseSelect(api, store, selector, [] as Expr[], st),
    ),
);
const inferUseWatch: <A, B>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], A>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
  } & B,
  store: Expr,
  selector: Expr,
  run: Expr,
  st: St,
) => Result<[Ty, St], A> = _curry(
  5,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], A>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, A>;
    } & B,
    store: Expr,
    selector: Expr,
    run: Expr,
    st: St,
  ) =>
    _Result_flatMap(
      ([t, st1]) =>
        (([watched, st2]: [Ty, St]) =>
          _Result_flatMap(
            (st3: St) =>
              _Result_flatMap(
                ([runT, st4]) =>
                  (([out, st5]: [Ty, St]) =>
                    _Result_flatMap(
                      (st6: St) => Ok(_tuple(tUnit, st6)) as Result<[Ty, St], A>,
                      api.unify(runT, tArrow(watched, out), st5, exprSpan(run)),
                    ))(freshVar(st4)),
                api.inferExpr(run, st3),
              ),
            inferSelector(api, selector, zonk(t, st1), watched, st2),
          ))(freshVar(st1)),
      api.inferExpr(store, st),
    ),
);
const querySpec: <A>(st: { next: number } & A) => [Ty, { next: number } & A] = <A>(
  st: { next: number } & A,
) => {
  const [data, st1] = freshVar(st);
  const [err, st2] = freshVar(st1);
  const [key, st3] = freshVar(st2);
  const [okOut, st4] = freshVar(st3);
  const [errOut, st5] = freshVar(st4);
  const [rest, st6] = freshRowVar(st5);
  return _tuple(
    tRecord(
      rExtend(
        "key",
        tArray(key),
        rExtend(
          "task",
          tCon("Task", [data, err]),
          rExtend("onOk", tArrow(data, okOut), rExtend("onErr", tArrow(err, errOut), rest)),
        ),
      ),
    ),
    st6,
  );
};
const inferIntent: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  method: string,
  args: Expr[],
  st: { next: number } & C,
) => Result<Option<[Ty, { next: number } & C]>, B> = _curry(
  4,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
      unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    method: string,
    args: Expr[],
    st: { next: number } & C,
  ) => {
    const [own, st1] = freshVar(st);
    return inferIntentOf(api, method, args, own, st1);
  },
);
const inferIntentOf: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  method: string,
  args: Expr[],
  own: Ty,
  st: { next: number } & C,
) => Result<Option<[Ty, { next: number } & C]>, B> = _curry(
  5,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      passTo: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
      unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    method: string,
    args: Expr[],
    own: Ty,
    st: { next: number } & C,
  ) => {
    const $match = _tuple(method, args);
    if ($match[0] === "custom" && $match[1].length === 1) {
      const [, [value]] = $match;
      return _Result_map(
        (st1: { next: number } & C) =>
          Some(_tuple(intentOf(own), st1)) as Option<[Ty, { next: number } & C]>,
        expect(api, value, own, st),
      );
    }
    if ($match[0] === "query" && $match[1].length >= 1) {
      const [, [spec]] = $match;
      return _Result_flatMap(
        ([ts, st1]) =>
          (([expected, st2]: [Ty, { next: number } & C]) =>
            _Result_map(
              (st3: { next: number } & C) =>
                Some(_tuple(intentOf(own), st3)) as Option<[Ty, { next: number } & C]>,
              unifyFirst(api, ts, expected, st2, exprSpan(spec)),
            ))(querySpec(st1)),
        inferAll(api, args, st),
      );
    }
    if ($match[0] === "timeout" && $match[1].length >= 2) {
      const [, [ms, run]] = $match;
      return _Result_flatMap(
        ([ts, st1]) =>
          _Result_flatMap(
            (st2: { next: number } & C) =>
              (([out, st3]: [Ty, { next: number } & C]) =>
                _Result_map(
                  (st4: { next: number } & C) =>
                    Some(_tuple(intentOf(own), st4)) as Option<[Ty, { next: number } & C]>,
                  unifyFirst(api, _Array_drop(1, ts), tArrow(tUnit, out), st3, exprSpan(run)),
                ))(freshVar(st2)),
            unifyFirst(api, ts, tNumber, st1, exprSpan(ms)),
          ),
        inferAll(api, args, st),
      );
    }
    if ($match[0] === "storageSet" && $match[1].length >= 2) {
      const [, [key]] = $match;
      return _Result_flatMap(
        ([ts, st1]) =>
          _Result_map(
            (st2: { next: number } & C) =>
              Some(_tuple(intentOf(own), st2)) as Option<[Ty, { next: number } & C]>,
            unifyFirst(api, ts, tString, st1, exprSpan(key)),
          ),
        inferAll(api, args, st),
      );
    }
    if ($match[0] === "storageRemove" && $match[1].length >= 1) {
      const [, [key]] = $match;
      return _Result_flatMap(
        ([ts, st1]) =>
          _Result_map(
            (st2: { next: number } & C) =>
              Some(_tuple(intentOf(own), st2)) as Option<[Ty, { next: number } & C]>,
            unifyFirst(api, ts, tString, st1, exprSpan(key)),
          ),
        inferAll(api, args, st),
      );
    }
    return Ok(None) as Result<Option<[Ty, { next: number } & C]>, B>;
  },
);
const unifyFirst: <A, B, C, D, E, F>(
  api: { unify: (a: A, b: B, c: C, d: D) => Result<C, E> } & F,
  ts: A[],
  expected: B,
  st: C,
  span: D,
) => Result<C, E> = _curry(
  5,
  <A, B, C, D, E, F>(
    api: { unify: (a: A, b: B, c: C, d: D) => Result<C, E> } & F,
    ts: A[],
    expected: B,
    st: C,
    span: D,
  ) => {
    const $match = ts;
    if ($match.length >= 1) {
      const [t] = $match;
      return api.unify(t, expected, st, span);
    }
    if ($match.length === 0) {
      return Ok(st) as Result<C, E>;
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * The `inferCall` hook.
 */
export const inferReReducedCall: <A, B>(
  fn: Expr,
  args: Expr[],
  _origin: A,
  st: St,
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & B,
) => Result<Option<[Ty, St]>, IErr> = _curry(
  5,
  <A, B>(
    fn: Expr,
    args: Expr[],
    _origin: A,
    st: St,
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & B,
  ) => {
    const $match = _tuple(fn, args);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "defineContainer" &&
      $match[1].length >= 2
    ) {
      const [, [name, config, ...rest]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferDefineContainer(api, name, config, rest, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "useContainer" &&
      $match[1].length >= 1
    ) {
      const [, [def, ...rest]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferUseContainer(api, def, rest, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "createContainer" &&
      $match[1].length >= 1
    ) {
      const [, [def, ...rest]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferUseContainer(api, def, rest, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "createTestStore" &&
      $match[1].length >= 1
    ) {
      const [, [def, ...rest]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferTestStore(api, def, rest, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "useSelect" &&
      $match[1].length >= 2
    ) {
      const [, [store, selector, ...rest]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferUseSelect(api, store, selector, rest, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "useSelectWith" &&
      $match[1].length >= 3
    ) {
      const [, [store, selector, equals, ...rest]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferUseSelectWith(api, store, selector, equals, rest, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ERef" &&
      $match[0].name === "useWatch" &&
      $match[1].length >= 3
    ) {
      const [, [store, selector, run]] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "ERef" }>,
        [Expr, Expr[]][1],
      ];
      return _Result_map(
        (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
        inferUseWatch(api, store, selector, run, st),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "EField" &&
      typeof $match[0].target === "object" &&
      $match[0].target._tag === "ERef" &&
      $match[0].target.name === "Intent"
    ) {
      const [{ name: method }] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "EField" }> & {
          target: Extract<
            Extract<[Expr, Expr[]][0], { _tag: "EField" }>["target"],
            { _tag: "ERef" }
          >;
        },
        [Expr, Expr[]][1],
      ];
      return inferIntent(api, method, args, st);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "EField" &&
      $match[0].name === "get" &&
      $match[1].length === 1
    ) {
      const [{ target }] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "EField" }>,
        [Expr, Expr[]][1],
      ];
      return inferStoreMethod(api, target, "get", args, st);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "EField" &&
      $match[0].name === "onAction" &&
      $match[1].length === 1
    ) {
      const [{ target }] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "EField" }>,
        [Expr, Expr[]][1],
      ];
      return inferStoreMethod(api, target, "onAction", args, st);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "EField" &&
      $match[0].name === "select" &&
      $match[1].length >= 1
    ) {
      const [{ target }] = $match as [
        Extract<[Expr, Expr[]][0], { _tag: "EField" }>,
        [Expr, Expr[]][1],
      ];
      return inferStoreMethod(api, target, "select", args, st);
    }
    return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, IErr>;
  },
);
const host: string = 'import("@re-reduced/preact")';
const runtime: string = 'import("@mochi-lang/plugin-re-reduced/runtime")';
const containerDts: <A>(row: Row, api: { tsType: (a: Ty) => string } & A) => string = _curry(
  2,
  <A>(row: Row, api: { tsType: (a: Ty) => string } & A) => {
    const state: string = _Option_match(
      fieldOf(row, "state"),
      () => "Record<string, unknown>",
      (t) => api.tsType(t),
    );
    const specs: string[] = map(
      ([label, reducer]: [string, Ty]) => {
        const payload: string = _Option_match(
          payloadOf(reducer),
          () => "void",
          (t) => api.tsType(t),
        );
        return `${label}: ${host}.ActionSpec<${state}, ${payload}>`;
      },
      rowFields(resultRow(fieldOf(row, "actions"))),
    );
    const actions: string = ((_v) =>
      _v.length === 0 ? "Record<string, never>" : `{ ${_Str_join("; ", specs)} }`)(specs);
    const thunks: Row = resultRow(fieldOf(row, "derive"));
    const derived: string = ((_v) =>
      _v.length === 0 ? "Record<string, never>" : api.tsType(tRecord(thunks)))(rowFields(thunks));
    const intents: string = ((_v) =>
      typeof _v[0] === "object" && _v[0]._tag === "None"
        ? "never"
        : typeof _v[1] === "object" &&
            _v[1]._tag === "Some" &&
            (([, { value: own }]) => !eq(own, tUnit))(
              _v as [
                [Option<Ty>, Option<Ty>][0],
                Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
              ],
            )
          ? (([, { value: own }]) =>
              `${host}.BuiltinIntent | { kind: "custom"; value: ${api.tsType(own)} }`)(
              _v as [
                [Option<Ty>, Option<Ty>][0],
                Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
              ],
            )
          : `${host}.BuiltinIntent`)(_tuple(fieldOf(row, "effects"), ownIntent(tRecord(row))));
    return `${host}.ContainerDef<${state}, ${actions}, ${derived}, ${intents}> & { name: string }`;
  },
);
/**
 * The `.d.ts` type of a binding whose value is a `defineContainer` call.
 */
export const reReducedDts: <A, B>(
  _name: A,
  value: Expr,
  ty: Ty,
  api: { tsType: (a: Ty) => string } & B,
) => Option<string> = _curry(
  4,
  <A, B>(_name: A, value: Expr, ty: Ty, api: { tsType: (a: Ty) => string } & B) => {
    const $match = _tuple(value, ty);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "ECall" &&
      typeof $match[0].fn === "object" &&
      $match[0].fn._tag === "ERef" &&
      $match[0].fn.name === "defineContainer" &&
      $match[0].args.length >= 2 &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "TyRecord"
    ) {
      const [, { row }] = $match as [
        Extract<[Expr, Ty][0], { _tag: "ECall" }> & {
          fn: Extract<Extract<[Expr, Ty][0], { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
        },
        Extract<[Expr, Ty][1], { _tag: "TyRecord" }>,
      ];
      return Some(containerDts(row, api)) as Option<string>;
    }
    return None as Option<string>;
  },
);
export const reReducedPlugin = {
  name: "re-reduced",
  parse: None,
  inferCall: Some(inferReReducedCall),
  format: None,
  formatDoc: None,
  dtsBinding: Some(reReducedDts),
  bindingType: None,
  typeNames: [_tuple("Intent", `${runtime}.IntentOf`), _tuple("Reaction", `${runtime}.ReactionOf`)],
};
