import type { Expr, Field, LamParam, SeqElem } from "../../ast/ast";
import type { Row, SpanAt, St, Ty } from "../../infer/types";
import type { IErr } from "../../infer/infer-err";

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_drop,
  _Array_find,
  _Map_fromEntries,
  _Map_get,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Str_join,
  _curry,
  _keyOf,
  _tuple,
  eq,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../../ast/ast";
import { exprSpan } from "../../ast/spans";
import { typeErr } from "../../infer/infer-err";
import { tBool, tNumber, tString } from "../../infer/schemes";
import {
  RowEmpty,
  RowExtend,
  TyFn,
  TyRecord,
  freshRowVar,
  freshVar,
  rExtend,
  tArrow,
  tCon,
  tRecord,
  tUnit,
  zonk,
} from "../../infer/types";
const tIntent: Ty = tCon("Intent", [] as Ty[]);
const tArray: (t: Ty) => Ty = (t: Ty) => tCon("Array", [t]);
const tEmit: Ty = tArray(tIntent);
const signalOf: (t: Ty) => Ty = (t: Ty) => tRecord(rExtend("value", t, RowEmpty as Row));
const fieldOf = (row: Row, label: string): Option<Ty> => {
  while (true) {
    {
      const $loopMatch = row;
      if ($loopMatch._tag === "RowExtend") {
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
const rowOf: (fields: [string, Ty][]) => Row = (fields: [string, Ty][]) =>
  ((_v) =>
    _v.length === 0
      ? (RowEmpty as Row)
      : _v.length >= 1
        ? (([[label, t], ...rest]) => rExtend(label, t, rowOf(rest)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const resultRow: (t: Option<Ty>) => Row = (t: Option<Ty>) =>
  ((_v) =>
    _v._tag === "Some" && _v.value._tag === "TyFn" && _v.value.to._tag === "TyRecord"
      ? (({
          value: {
            to: { row },
          },
        }) => row)(
          _v as Extract<Option<Ty>, { _tag: "Some" }> & {
            value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }> & {
              to: Extract<
                Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyFn" }>["to"],
                { _tag: "TyRecord" }
              >;
            };
          },
        )
      : (RowEmpty as Row))(t);
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return Some(name) as Option<string>;
      }
      return None as Option<string>;
    }
  }
};
const builderOf: (e: Expr) => Option<[string, Expr]> = (e: Expr) =>
  ((_v) =>
    _v._tag === "ELambda" && _v.params.length === 1
      ? (({ params: [p], body }) =>
          _Option_map((name: string) => _tuple(name, body), paramName(p)))(
          _v as Extract<Expr, { _tag: "ELambda" }>,
        )
      : (None as Option<[string, Expr]>))(e);
const allOf: <A, B>(f: (a: A) => Option<B>, items: A[]) => Option<B[]> = _curry(
  2,
  <A, B>(f: (a: A) => Option<B>, items: A[]) =>
    ((_v) =>
      _v.length === 0
        ? (Some([] as B[]) as Option<B[]>)
        : _v.length >= 1
          ? (([x, ...rest]) =>
              _Option_match(
                f(x),
                () => None,
                (y) => _Option_map((ys: B[]) => [y, ...ys], allOf(f, rest)),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(items),
);
const actionSites: (e: Expr) => Option<[string, Expr][]> = (e: Expr) =>
  ((_v) =>
    _v._tag === "Some" && _v.value[1]._tag === "ERecord" && _v.value[1].spread._tag === "None"
      ? (({ value: [on, { fields }] }) =>
          allOf(
            (f: Field) =>
              ((_v) =>
                _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.args.length === 1
                  ? (({ fn: { name: callee }, args: [reducer] }) =>
                      callee === on
                        ? (Some(_tuple(f.name, reducer)) as Option<[string, Expr]>)
                        : (None as Option<[string, Expr]>))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                      },
                    )
                  : (None as Option<[string, Expr]>))(f.value),
            fields,
          ))(
          _v as Extract<Option<[string, Expr]>, { _tag: "Some" }> & {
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
          },
        )
      : (None as Option<[string, Expr][]>))(builderOf(e));
const reactionSite = (fx: string, e: Expr): Option<[Option<string>, Expr[]]> =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "EField" && _v.fn.target._tag === "ERef"
      ? (({
          fn: {
            target: { name: target },
            name: method,
          },
          args,
        }) =>
          target === fx
            ? (Some(_tuple(Some(method) as Option<string>, args)) as Option<
                [Option<string>, Expr[]]
              >)
            : (None as Option<[Option<string>, Expr[]]>))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }> & {
              target: Extract<
                Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "EField" }>["target"],
                { _tag: "ERef" }
              >;
            };
          },
        )
      : _v._tag === "ECall" && _v.fn._tag === "ERef"
        ? (({ fn: { name: callee }, args }) =>
            callee === fx
              ? (Some(_tuple(None as Option<string>, args)) as Option<[Option<string>, Expr[]]>)
              : (None as Option<[Option<string>, Expr[]]>))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
            },
          )
        : (None as Option<[Option<string>, Expr[]]>))(e);
const reactionSites: (e: Expr) => Option<[Option<string>, Expr[]][]> = (e: Expr) =>
  ((_v) =>
    _v._tag === "None"
      ? (None as Option<[Option<string>, Expr[]][]>)
      : _v._tag === "Some" && _v.value[1]._tag === "EArr"
        ? (({ value: [fx, { elements }] }) =>
            allOf((el: SeqElem) => {
              const $match = el;
              switch ($match._tag) {
                case "SEExpr": {
                  const { expr: x } = $match;
                  return reactionSite(fx, x);
                }
                case "SESpread": {
                  return None as Option<[Option<string>, Expr[]]>;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }, elements))(
            _v as Extract<Option<[string, Expr]>, { _tag: "Some" }> & {
              value: [
                Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][0],
                Extract<
                  Extract<Option<[string, Expr]>, { _tag: "Some" }>["value"][1],
                  { _tag: "EArr" }
                >,
              ];
            },
          )
        : _v._tag === "Some"
          ? (({ value: [fx, body] }) =>
              _Option_map((site: [Option<string>, Expr[]]) => [site], reactionSite(fx, body)))(
              _v as Extract<Option<[string, Expr]>, { _tag: "Some" }>,
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(builderOf(e));
const payloadOf: (reducer: Ty) => Option<Ty> = (reducer: Ty) =>
  ((_v) =>
    _v._tag === "TyFn" && _v.to._tag === "TyFn"
      ? (({ to: { from: payload } }) => Some(payload) as Option<Ty>)(
          _v as Extract<Ty, { _tag: "TyFn" }> & {
            to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyFn" }>;
          },
        )
      : (None as Option<Ty>))(reducer);
const patchOf: (reducer: Ty) => Option<Ty> = (reducer: Ty) =>
  ((_v) =>
    _v._tag === "TyFn" && _v.to._tag === "TyFn"
      ? (({ to: { to: patch } }) => Some(patch) as Option<Ty>)(
          _v as Extract<Ty, { _tag: "TyFn" }> & {
            to: Extract<Extract<Ty, { _tag: "TyFn" }>["to"], { _tag: "TyFn" }>;
          },
        )
      : _v._tag === "TyFn"
        ? (({ to: patch }) => Some(patch) as Option<Ty>)(_v)
        : (None as Option<Ty>))(reducer);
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
const openRecord: <A>(st: { next: number } & A) => [Ty, { next: number } & A] = <A>(
  st: { next: number } & A,
) => (([row, st1]: [Row, { next: number } & A]) => _tuple(tRecord(row), st1))(freshRowVar(st));
const signalsOf: <A>(state: Option<Ty>, st: { next: number } & A) => [Ty, { next: number } & A] =
  _curry(2, <A>(state: Option<Ty>, st: { next: number } & A) =>
    ((_v) =>
      _v._tag === "Some" && _v.value._tag === "TyRecord"
        ? (({ value: { row } }) => _tuple(tRecord(mapRow(row, signalOf)), st))(
            _v as Extract<Option<Ty>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Ty>, { _tag: "Some" }>["value"], { _tag: "TyRecord" }>;
            },
          )
        : openRecord(st))(state),
  );
const storeOf: <A>(def: Ty, st: { next: number } & A) => [Ty, { next: number } & A] = _curry(
  2,
  <A>(def: Ty, st: { next: number } & A) => {
    const $match = def;
    switch ($match._tag) {
      case "TyRecord": {
        const { row } = $match;
        return (([signals, st1]: [Ty, { next: number } & A]) =>
          _tuple(
            tRecord(
              rowOf([
                _tuple("actions", tRecord(mapRow(resultRow(fieldOf(row, "actions")), creatorOf))),
                _tuple("$state", signals),
                _tuple(
                  "$derived",
                  tRecord(mapRow(resultRow(fieldOf(row, "derive")), derivedSignal)),
                ),
              ]),
            ),
            st1,
          ))(signalsOf(fieldOf(row, "state"), st));
      }
      default: {
        return (([actions, st1]: [Ty, { next: number } & A]) =>
          (([signals, st2]: [Ty, { next: number } & A]) =>
            _tuple(tRecord(rowOf([_tuple("actions", actions), _tuple("$state", signals)])), st2))(
            openRecord(st1),
          ))(openRecord(st));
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
  <A, B, C, D, E>(api: { inferExpr: (a: A, b: B) => Result<[C, B], D> } & E, es: A[], st: B) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(_tuple([] as C[], st)) as Result<[C[], B], D>)
        : _v.length >= 1
          ? (([e, ...rest]) =>
              _Result_flatMap(
                ([t, st1]) =>
                  _Result_flatMap(
                    ([ts, st2]) => Ok(_tuple([t, ...ts], st2)) as Result<[C[], B], D>,
                    inferAll(api, rest, st1),
                  ),
                api.inferExpr(e, st),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(es),
);
const expect: <A, B, C, D, E, F, G>(
  api: {
    inferExpr: (a: Expr, b: A) => Result<[B, C], D>;
    unify: (a: B, b: E, c: C, d: SpanAt) => Result<F, D>;
  } & G,
  e: Expr,
  expected: E,
  st: A,
) => Result<F, D> = _curry(
  4,
  <A, B, C, D, E, F, G>(
    api: {
      inferExpr: (a: Expr, b: A) => Result<[B, C], D>;
      unify: (a: B, b: E, c: C, d: SpanAt) => Result<F, D>;
    } & G,
    e: Expr,
    expected: E,
    st: A,
  ) =>
    _Result_flatMap(([t, st1]) => api.unify(t, expected, st1, exprSpan(e)), api.inferExpr(e, st)),
);
const unifyPatch: <A, B, C>(
  api: { unify: (a: A, b: Ty, c: B, d: SpanAt) => Result<B, IErr> } & C,
  patch: [string, A][],
  state: Row,
  span: SpanAt,
  st: B,
) => Result<B, IErr> = _curry(
  5,
  <A, B, C>(
    api: { unify: (a: A, b: Ty, c: B, d: SpanAt) => Result<B, IErr> } & C,
    patch: [string, A][],
    state: Row,
    span: SpanAt,
    st: B,
  ) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(st) as Result<B, IErr>)
        : _v.length >= 1
          ? (([[label, t], ...rest]) =>
              _Option_match(
                fieldOf(state, label),
                () =>
                  Err(
                    typeErr(`action patch field '${label}' is not in the container state`, span),
                  ) as Result<B, IErr>,
                (field) =>
                  _Result_flatMap(
                    (st1) => unifyPatch(api, rest, state, span, st1),
                    api.unify(t, field, st, span),
                  ),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(patch),
);
const inferReducer: <A, B>(
  api: {
    inferExpr: (a: Expr, b: A) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & B,
  reducer: Expr,
  state: Ty,
  st: A,
) => Result<[Ty, St], IErr> = _curry(
  4,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: A) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & B,
    reducer: Expr,
    state: Ty,
    st: A,
  ) => {
    const span: SpanAt = exprSpan(reducer);
    return _Result_flatMap(
      ([t, st1]) =>
        (([out, st2]: [Ty, St]) =>
          _Result_flatMap(
            (st3) =>
              _Result_flatMap(
                (st4) => Ok(_tuple(zonk(t, st4), st4)) as Result<[Ty, St], IErr>,
                ((_v) =>
                  _v[0]._tag === "Some" &&
                  _v[0].value._tag === "TyRecord" &&
                  _v[1]._tag === "TyRecord"
                    ? (([
                        {
                          value: { row: patch },
                        },
                        { row },
                      ]) => unifyPatch(api, rowFields(patch), row, span, st3))(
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
const inferReducers: <A, B>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & B,
  sites: [A, Expr][],
  state: Ty,
  st: St,
) => Result<[[A, Ty][], St], IErr> = _curry(
  4,
  <A, B>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & B,
    sites: [A, Expr][],
    state: Ty,
    st: St,
  ) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(_tuple([] as [A, Ty][], st)) as Result<[[A, Ty][], St], IErr>)
        : _v.length >= 1
          ? (([[label, reducer], ...rest]) =>
              _Result_flatMap(
                ([t, st1]) =>
                  _Result_flatMap(
                    ([others, st2]) =>
                      Ok(_tuple([_tuple(label, t), ...others], st2)) as Result<
                        [[A, Ty][], St],
                        IErr
                      >,
                    inferReducers(api, rest, state, st1),
                  ),
                inferReducer(api, reducer, state, st),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(sites),
);
const payloadFor: <A>(
  name: Expr,
  reducers: Row,
  st: { next: number } & A,
) => [Ty, { next: number } & A] = _curry(
  3,
  <A>(name: Expr, reducers: Row, st: { next: number } & A) => {
    const known: Option<Ty> = ((_v) =>
      _v._tag === "EStr"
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
const inferReaction: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  site: [Option<string>, Expr[]],
  signals: Ty,
  reducers: Row,
  ctx: Ty,
  st: { next: number } & C,
) => Result<{ next: number } & C, B> = _curry(
  6,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    site: [Option<string>, Expr[]],
    signals: Ty,
    reducers: Row,
    ctx: Ty,
    st: { next: number } & C,
  ) =>
    ((_v) =>
      _v[0]._tag === "Some" && _v[0].value === "onAction" && _v[1].length >= 2
        ? (([, [name, run]]) =>
            _Result_flatMap(
              (st1) =>
                (([payload, st2]: [Ty, { next: number } & C]) =>
                  expect(api, run, tArrow(payload, tArrow(ctx, tEmit)), st2))(
                  payloadFor(name, reducers, st1),
                ),
              expect(api, name, tString, st),
            ))(
            _v as [
              Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
              [Option<string>, Expr[]][1],
            ],
          )
        : _v[0]._tag === "Some" && _v[0].value === "onChange" && _v[1].length >= 2
          ? (([, [select, run]]) =>
              (([watched, st1]: [Ty, { next: number } & C]) =>
                _Result_flatMap(
                  (st2) =>
                    expect(api, run, tArrow(watched, tArrow(watched, tArrow(ctx, tEmit))), st2),
                  expect(api, select, tArrow(signals, watched), st1),
                ))(freshVar(st)))(
              _v as [
                Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
                [Option<string>, Expr[]][1],
              ],
            )
          : _v[0]._tag === "Some" && _v[0].value === "onEnter" && _v[1].length >= 2
            ? (([, [pred, run]]) =>
                _Result_flatMap(
                  (st1) => expect(api, run, tArrow(ctx, tEmit), st1),
                  expect(api, pred, tArrow(signals, tBool), st),
                ))(
                _v as [
                  Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
                  [Option<string>, Expr[]][1],
                ],
              )
            : _v[0]._tag === "Some" && _v[0].value === "onMount" && _v[1].length >= 1
              ? (([, [run]]) => expect(api, run, tArrow(ctx, tEmit), st))(
                  _v as [
                    Extract<[Option<string>, Expr[]][0], { _tag: "Some" }>,
                    [Option<string>, Expr[]][1],
                  ],
                )
              : (([, args]) =>
                  _Result_map(
                    ([, st1]: [A[], { next: number } & C]) => st1,
                    inferAll(api, args, st),
                  ))(_v))(site),
);
const inferReactions: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  sites: [Option<string>, Expr[]][],
  signals: Ty,
  reducers: Row,
  ctx: Ty,
  st: { next: number } & C,
) => Result<{ next: number } & C, B> = _curry(
  6,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    sites: [Option<string>, Expr[]][],
    signals: Ty,
    reducers: Row,
    ctx: Ty,
    st: { next: number } & C,
  ) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(st) as Result<{ next: number } & C, B>)
        : _v.length >= 1
          ? (([site, ...rest]) =>
              _Result_flatMap(
                (st1) => inferReactions(api, rest, signals, reducers, ctx, st1),
                inferReaction(api, site, signals, reducers, ctx, st),
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(sites),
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
  ) =>
    ((_v) =>
      _v.length === 0
        ? (Ok(_tuple([] as [C, Ty][], st)) as Result<[[C, Ty][], St], B>)
        : _v.length >= 1
          ? (([f, ...rest]) =>
              _Result_flatMap(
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
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(fields),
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
                (st3) =>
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
const inferEffects: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
    unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
  } & D,
  effects: Option<Expr>,
  state: Ty,
  signals: Ty,
  reducers: Row,
  st: { next: number } & C,
) => Result<[[string, Ty][], { next: number } & C], B> = _curry(
  6,
  <A, B, C, D>(
    api: {
      inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
      unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    effects: Option<Expr>,
    state: Ty,
    signals: Ty,
    reducers: Row,
    st: { next: number } & C,
  ) => {
    const $match = _Option_flatMap(reactionSites, effects);
    switch ($match._tag) {
      case "None": {
        return Ok(_tuple([] as [string, Ty][], st)) as Result<
          [[string, Ty][], { next: number } & C],
          B
        >;
      }
      case "Some": {
        const { value: sites } = $match;
        const ctx: Ty = tRecord(
          rowOf([
            _tuple("getState", tArrow(tUnit, state)),
            _tuple("actions", tRecord(mapRow(reducers, creatorOf))),
          ]),
        );
        return _Result_flatMap(
          (st1) =>
            (([fx, st2]: [Ty, { next: number } & C]) =>
              Ok(
                _tuple([_tuple("effects", tArrow(fx, tArray(tCon("Reaction", [] as Ty[]))))], st2),
              ) as Result<[[string, Ty][], { next: number } & C], B>)(freshVar(st1)),
          inferReactions(api, sites, signals, reducers, ctx, st),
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
const literalConfig: (config: Expr) => Option<[Field[], Expr, [string, Expr][]]> = (config: Expr) =>
  ((_v) =>
    _v._tag === "ERecord" && _v.spread._tag === "None"
      ? (({ fields }) =>
          ((_v) =>
            _v[0]._tag === "Some" && _v[1]._tag === "Some"
              ? (([{ value: state }, { value: sites }]) =>
                  Some(_tuple(fields, state, sites)) as Option<[Field[], Expr, [string, Expr][]]>)(
                  _v as [
                    Extract<[Option<Expr>, Option<[string, Expr][]>][0], { _tag: "Some" }>,
                    Extract<[Option<Expr>, Option<[string, Expr][]>][1], { _tag: "Some" }>,
                  ],
                )
              : (None as Option<[Field[], Expr, [string, Expr][]]>))(
            _tuple(
              exprNamed(fields, "state"),
              _Option_flatMap(actionSites, exprNamed(fields, "actions")),
            ),
          ))(
          _v as Extract<Expr, { _tag: "ERecord" }> & {
            spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
          },
        )
      : (None as Option<[Field[], Expr, [string, Expr][]]>))(config);
const inferConfigArg: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  } & A,
  config: Expr,
  st: St,
) => Result<[Row, St], IErr> = _curry(
  3,
  <A>(
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
    } & A,
    config: Expr,
    st: St,
  ) =>
    ((_v) =>
      _v._tag === "Some"
        ? (({ value: [fields, state, sites] }) => inferConfig(api, fields, state, sites, st))(
            _v as Extract<Option<[Field[], Expr, [string, Expr][]]>, { _tag: "Some" }>,
          )
        : _v._tag === "None"
          ? _Result_flatMap(
              ([t, st1]) =>
                Ok(
                  ((_v) =>
                    _v._tag === "TyRecord"
                      ? (({ row }) => _tuple(row, st1))(_v)
                      : freshRowVar(st1))(zonk(t, st1)),
                ) as Result<[Row, St], IErr>,
              api.inferExpr(config, st),
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(literalConfig(config)),
);
const inferDefineContainer: <A>(
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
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
const inferUseContainer: <A, B, C>(
  api: { inferExpr: (a: A, b: St) => Result<[Ty, St], B> } & C,
  def: A,
  rest: A[],
  st: St,
) => Result<[Ty, St], B> = _curry(
  4,
  <A, B, C>(
    api: { inferExpr: (a: A, b: St) => Result<[Ty, St], B> } & C,
    def: A,
    rest: A[],
    st: St,
  ) =>
    _Result_flatMap(
      ([t, st1]) =>
        _Result_flatMap(
          ([, st2]) => Ok(storeOf(zonk(t, st2), st2)) as Result<[Ty, St], B>,
          inferAll(api, rest, st1),
        ),
      api.inferExpr(def, st),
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
              _v._tag === "ELambda" && _v.params.length >= 2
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
            (st3) =>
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
          (st2) =>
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
            (st3) =>
              _Result_flatMap(
                ([runT, st4]) =>
                  (([out, st5]: [Ty, St]) =>
                    _Result_flatMap(
                      (st6) => Ok(_tuple(tUnit, st6)) as Result<[Ty, St], A>,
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
) =>
  (([data, st1]: [Ty, { next: number } & A]) =>
    (([err, st2]: [Ty, { next: number } & A]) =>
      (([key, st3]: [Ty, { next: number } & A]) =>
        (([okOut, st4]: [Ty, { next: number } & A]) =>
          (([errOut, st5]: [Ty, { next: number } & A]) =>
            (([rest, st6]: [Row, { next: number } & A]) =>
              _tuple(
                tRecord(
                  rExtend(
                    "key",
                    tArray(key),
                    rExtend(
                      "task",
                      tCon("Task", [data, err]),
                      rExtend(
                        "onOk",
                        tArrow(data, okOut),
                        rExtend("onErr", tArrow(err, errOut), rest),
                      ),
                    ),
                  ),
                ),
                st6,
              ))(freshRowVar(st5)))(freshVar(st4)))(freshVar(st3)))(freshVar(st2)))(freshVar(st1)))(
    freshVar(st),
  );
const inferIntent: <A, B, C, D>(
  api: {
    inferExpr: (a: Expr, b: { next: number } & C) => Result<[A, { next: number } & C], B>;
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
      unify: (a: A, b: Ty, c: { next: number } & C, d: SpanAt) => Result<{ next: number } & C, B>;
    } & D,
    method: string,
    args: Expr[],
    st: { next: number } & C,
  ) =>
    ((_v) =>
      _v[0] === "query" && _v[1].length >= 1
        ? (([, [spec]]) =>
            _Result_flatMap(
              ([ts, st1]) =>
                (([expected, st2]: [Ty, { next: number } & C]) =>
                  _Result_map(
                    (st3: { next: number } & C) =>
                      Some(_tuple(tIntent, st3)) as Option<[Ty, { next: number } & C]>,
                    unifyFirst(api, ts, expected, st2, exprSpan(spec)),
                  ))(querySpec(st1)),
              inferAll(api, args, st),
            ))(_v)
        : _v[0] === "timeout" && _v[1].length >= 2
          ? (([, [ms, run]]) =>
              _Result_flatMap(
                ([ts, st1]) =>
                  _Result_flatMap(
                    (st2) =>
                      (([out, st3]: [Ty, { next: number } & C]) =>
                        _Result_map(
                          (st4: { next: number } & C) =>
                            Some(_tuple(tIntent, st4)) as Option<[Ty, { next: number } & C]>,
                          unifyFirst(
                            api,
                            _Array_drop(1, ts),
                            tArrow(tUnit, out),
                            st3,
                            exprSpan(run),
                          ),
                        ))(freshVar(st2)),
                    unifyFirst(api, ts, tNumber, st1, exprSpan(ms)),
                  ),
                inferAll(api, args, st),
              ))(_v)
          : _v[0] === "storageSet" && _v[1].length >= 2
            ? (([, [key]]) =>
                _Result_flatMap(
                  ([ts, st1]) =>
                    _Result_map(
                      (st2: { next: number } & C) =>
                        Some(_tuple(tIntent, st2)) as Option<[Ty, { next: number } & C]>,
                      unifyFirst(api, ts, tString, st1, exprSpan(key)),
                    ),
                  inferAll(api, args, st),
                ))(_v)
            : _v[0] === "storageRemove" && _v[1].length >= 1
              ? (([, [key]]) =>
                  _Result_flatMap(
                    ([ts, st1]) =>
                      _Result_map(
                        (st2: { next: number } & C) =>
                          Some(_tuple(tIntent, st2)) as Option<[Ty, { next: number } & C]>,
                        unifyFirst(api, ts, tString, st1, exprSpan(key)),
                      ),
                    inferAll(api, args, st),
                  ))(_v)
              : (Ok(None) as Result<Option<[Ty, { next: number } & C]>, B>))(_tuple(method, args)),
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
  ) =>
    ((_v) =>
      _v.length >= 1
        ? (([t]) => api.unify(t, expected, st, span))(_v)
        : _v.length === 0
          ? (Ok(st) as Result<C, E>)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(ts),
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
    } & B,
  ) =>
    ((_v) =>
      _v[0]._tag === "ERef" && _v[0].name === "defineContainer" && _v[1].length >= 2
        ? (([, [name, config, ...rest]]) =>
            _Result_map(
              (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
              inferDefineContainer(api, name, config, rest, st),
            ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]])
        : _v[0]._tag === "ERef" && _v[0].name === "useContainer" && _v[1].length >= 1
          ? (([, [def, ...rest]]) =>
              _Result_map(
                (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
                inferUseContainer(api, def, rest, st),
              ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]])
          : _v[0]._tag === "ERef" && _v[0].name === "useSelect" && _v[1].length >= 2
            ? (([, [store, selector, ...rest]]) =>
                _Result_map(
                  (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
                  inferUseSelect(api, store, selector, rest, st),
                ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]])
            : _v[0]._tag === "ERef" && _v[0].name === "useSelectWith" && _v[1].length >= 3
              ? (([, [store, selector, equals, ...rest]]) =>
                  _Result_map(
                    (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
                    inferUseSelectWith(api, store, selector, equals, rest, st),
                  ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]])
              : _v[0]._tag === "ERef" && _v[0].name === "useWatch" && _v[1].length >= 3
                ? (([, [store, selector, run]]) =>
                    _Result_map(
                      (typed: [Ty, St]) => Some(typed) as Option<[Ty, St]>,
                      inferUseWatch(api, store, selector, run, st),
                    ))(_v as [Extract<[Expr, Expr[]][0], { _tag: "ERef" }>, [Expr, Expr[]][1]])
                : _v[0]._tag === "EField" &&
                    _v[0].target._tag === "ERef" &&
                    _v[0].target.name === "Intent"
                  ? (([{ name: method }]) => inferIntent(api, method, args, st))(
                      _v as [
                        Extract<[Expr, Expr[]][0], { _tag: "EField" }> & {
                          target: Extract<
                            Extract<[Expr, Expr[]][0], { _tag: "EField" }>["target"],
                            { _tag: "ERef" }
                          >;
                        },
                        [Expr, Expr[]][1],
                      ],
                    )
                  : (Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, IErr>))(
      _tuple(fn, args),
    ),
);
const host: string = 'import("@re-reduced/preact")';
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
    const intents: string = _Option_isSome(fieldOf(row, "effects"))
      ? `${host}.BuiltinIntent`
      : "never";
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
  <A, B>(_name: A, value: Expr, ty: Ty, api: { tsType: (a: Ty) => string } & B) =>
    ((_v) =>
      _v[0]._tag === "ECall" &&
      _v[0].fn._tag === "ERef" &&
      _v[0].fn.name === "defineContainer" &&
      _v[0].args.length >= 2 &&
      _v[1]._tag === "TyRecord"
        ? (([, { row }]) => Some(containerDts(row, api)) as Option<string>)(
            _v as [
              Extract<[Expr, Ty][0], { _tag: "ECall" }> & {
                fn: Extract<Extract<[Expr, Ty][0], { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              },
              Extract<[Expr, Ty][1], { _tag: "TyRecord" }>,
            ],
          )
        : (None as Option<string>))(_tuple(value, ty)),
);
export const reReducedPlugin = {
  name: "re-reduced",
  parse: None,
  inferCall: Some(inferReReducedCall),
  format: None,
  formatDoc: None,
  dtsBinding: Some(reReducedDts),
  bindingType: None,
};
