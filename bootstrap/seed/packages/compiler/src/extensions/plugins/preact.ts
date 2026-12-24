import type { Expr } from "../../ast/ast";
import type { Row, SpanAt, St, Ty } from "../../infer/types";
import type { BoundErr } from "./jsx";

import type { Option, Result } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_get,
  _Result_flatMap,
  _Result_map,
  _curry,
  _keyOf,
  _tuple,
  length,
} from "@mochi/compiler/runtime";

import * as Ast from "../../ast/ast";
import { exprSpan } from "../../ast/spans";
import {
  tCon,
  tArrow,
  tRecord,
  tTuple,
  tUnit,
  tUnion,
  rExtend,
  RowEmpty,
  zonk,
  freshVar,
} from "../../infer/types";
import { widenLits } from "../../infer/schemes";
const arrOf: (elem: Ty) => Ty = (elem: Ty) => tCon("Array", [elem]);
const setStateDomain: (state: Ty) => Ty = (state: Ty) => tUnion([state, tArrow(state, state)]);
const isRef = (fn: Expr, name: string): boolean => {
  const $match = fn;
  switch ($match._tag) {
    case "ERef": {
      const { name: actual } = $match;
      return actual === name;
    }
    default: {
      return false;
    }
  }
};
const inferArgs: <A, B, C, D>(
  args: A[],
  st: B,
  inferExpr: (a: A, b: B) => Result<[C, B], D>,
) => Result<B, D> = _curry(
  3,
  <A, B, C, D>(args: A[], st: B, inferExpr: (a: A, b: B) => Result<[C, B], D>) => {
    const $match = args;
    if ($match.length === 0) {
      return Ok(st) as Result<B, D>;
    }
    if ($match.length >= 1) {
      const [arg, ...rest] = $match;
      return _Result_flatMap(
        ([, st1]: [C, B]) => inferArgs(rest, st1, inferExpr),
        inferExpr(arg, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
const inferUseState: <A, B, C, D>(
  fn: Expr,
  args: A[],
  st: B,
  api: { inferExpr: (a: A, b: B) => Result<[Ty, St], C> } & D,
) => Result<Option<[Ty, St]>, C> = _curry(
  4,
  <A, B, C, D>(
    fn: Expr,
    args: A[],
    st: B,
    api: { inferExpr: (a: A, b: B) => Result<[Ty, St], C> } & D,
  ) => {
    if (isRef(fn, "useState") && length(args) === 1) {
      const $match = _Array_get(0, args);
      switch ($match._tag) {
        case "None": {
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, C>;
        }
        case "Some": {
          const { value: init } = $match;
          return _Result_map(
            ([state, st1]: [Ty, St]) => {
              const value: Ty = widenLits(zonk(state, st1));
              return Some(
                _tuple(tTuple([value, tArrow(setStateDomain(value), tUnit)]), st1),
              ) as Option<[Ty, St]>;
            },
            api.inferExpr(init, st),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, C>;
    }
  },
);
const inferUseLazyState: <A, B, C, D, E>(
  fn: Expr,
  args: Expr[],
  st: { next: number } & D,
  api: {
    unify: (a: A, b: Ty, c: B, d: SpanAt) => Result<St, C>;
    inferExpr: (a: Expr, b: { next: number } & D) => Result<[A, B], C>;
  } & E,
) => Result<Option<[Ty, St]>, C> = _curry(
  4,
  <A, B, C, D, E>(
    fn: Expr,
    args: Expr[],
    st: { next: number } & D,
    api: {
      unify: (a: A, b: Ty, c: B, d: SpanAt) => Result<St, C>;
      inferExpr: (a: Expr, b: { next: number } & D) => Result<[A, B], C>;
    } & E,
  ) => {
    if (isRef(fn, "useLazyState") && length(args) === 1) {
      const $match = _Array_get(0, args);
      switch ($match._tag) {
        case "None": {
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, C>;
        }
        case "Some": {
          const { value: thunk } = $match;
          return (([state, st1]: [Ty, { next: number } & D]) =>
            _Result_flatMap(
              ([thunkT, st2]: [A, B]) =>
                _Result_map(
                  (st3: St) => {
                    const value: Ty = widenLits(zonk(state, st3));
                    return Some(
                      _tuple(tTuple([value, tArrow(setStateDomain(value), tUnit)]), st3),
                    ) as Option<[Ty, St]>;
                  },
                  api.unify(thunkT, tArrow(tUnit, state), st2, exprSpan(thunk)),
                ),
              api.inferExpr(thunk, st1),
            ))(freshVar(st));
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, C>;
    }
  },
);
const inferUseRef: <A, B, C, D>(
  fn: Expr,
  args: A[],
  st: B,
  api: { inferExpr: (a: A, b: B) => Result<[Ty, St], C> } & D,
) => Result<Option<[Ty, St]>, C> = _curry(
  4,
  <A, B, C, D>(
    fn: Expr,
    args: A[],
    st: B,
    api: { inferExpr: (a: A, b: B) => Result<[Ty, St], C> } & D,
  ) => {
    if (isRef(fn, "useRef") && length(args) === 1) {
      const $match = _Array_get(0, args);
      switch ($match._tag) {
        case "None": {
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, C>;
        }
        case "Some": {
          const { value: init } = $match;
          return _Result_map(
            ([state, st1]: [Ty, St]) =>
              Some(
                _tuple(tRecord(rExtend("current", zonk(state, st1), RowEmpty as Row)), st1),
              ) as Option<[Ty, St]>,
            api.inferExpr(init, st),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, C>;
    }
  },
);
const inferDeps: <A, B, E, F>(
  args: Expr[],
  st: A,
  api: {
    unify: (a: B, b: Ty, c: { next: number } & E, d: SpanAt) => Result<A, BoundErr>;
    inferExpr: (a: Expr, b: A) => Result<[B, { next: number } & E], BoundErr>;
  } & F,
  name: string,
) => Result<A, BoundErr> = _curry(
  4,
  <A, B, E, F>(
    args: Expr[],
    st: A,
    api: {
      unify: (a: B, b: Ty, c: { next: number } & E, d: SpanAt) => Result<A, BoundErr>;
      inferExpr: (a: Expr, b: A) => Result<[B, { next: number } & E], BoundErr>;
    } & F,
    name: string,
  ) => {
    const $match = _Array_get(2, args);
    switch ($match._tag) {
      case "Some": {
        const { value: surplus } = $match;
        const sp: SpanAt = exprSpan(surplus);
        return Err({
          message: `${name} takes one dependency array after its callback`,
          start: sp.start,
          end: sp.end,
          help: None,
          suggestions: [] as { end: number; replaceWith: string; start: number; title: string }[],
        }) as Result<A, BoundErr>;
      }
      case "None": {
        const $match$ = _Array_get(1, args);
        switch ($match$._tag) {
          case "None": {
            return Ok(st) as Result<A, BoundErr>;
          }
          case "Some": {
            const { value: deps } = $match$;
            return _Result_flatMap(
              ([depsT, st1]: [B, { next: number } & E]) =>
                (([elem, st2]: [Ty, { next: number } & E]) =>
                  api.unify(depsT, arrOf(elem), st2, exprSpan(deps)))(freshVar(st1)),
              api.inferExpr(deps, st),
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
  },
);
const inferEffectLike: <A, D, E, F>(
  fn: Expr,
  args: Expr[],
  st: { next: number } & D,
  api: {
    unify: (
      a: A,
      b: Ty,
      c: { next: number } & E,
      d: SpanAt,
    ) => Result<{ next: number } & D, BoundErr>;
    inferExpr: (a: Expr, b: { next: number } & D) => Result<[A, { next: number } & E], BoundErr>;
  } & F,
  name: string,
) => Result<Option<[Ty, { next: number } & D]>, BoundErr> = _curry(
  5,
  <A, D, E, F>(
    fn: Expr,
    args: Expr[],
    st: { next: number } & D,
    api: {
      unify: (
        a: A,
        b: Ty,
        c: { next: number } & E,
        d: SpanAt,
      ) => Result<{ next: number } & D, BoundErr>;
      inferExpr: (a: Expr, b: { next: number } & D) => Result<[A, { next: number } & E], BoundErr>;
    } & F,
    name: string,
  ) => {
    if (isRef(fn, name) && length(args) >= 1) {
      const $match = _Array_get(0, args);
      switch ($match._tag) {
        case "None": {
          return Ok(None) as Result<Option<[Ty, { next: number } & D]>, BoundErr>;
        }
        case "Some": {
          const { value: effect } = $match;
          return (([cleanup, st1]: [Ty, { next: number } & D]) =>
            _Result_flatMap(
              ([effectT, st2]: [A, { next: number } & E]) =>
                _Result_flatMap(
                  (st3: { next: number } & D) =>
                    length(args) === 1
                      ? (([dep, st4]: [Ty, { next: number } & D]) =>
                          Ok(
                            Some(_tuple(tArrow(arrOf(dep), tUnit), st4)) as Option<
                              [Ty, { next: number } & D]
                            >,
                          ) as Result<Option<[Ty, { next: number } & D]>, BoundErr>)(freshVar(st3))
                      : _Result_map(
                          (st4: { next: number } & D) =>
                            Some(_tuple(tUnit, st4)) as Option<[Ty, { next: number } & D]>,
                          inferDeps(args, st3, api, name),
                        ),
                  api.unify(effectT, tArrow(tUnit, cleanup), st2, exprSpan(effect)),
                ),
              api.inferExpr(effect, st1),
            ))(freshVar(st));
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      return Ok(None) as Result<Option<[Ty, { next: number } & D]>, BoundErr>;
    }
  },
);
const inferUseCallback: <C>(
  fn: Expr,
  args: Expr[],
  st: St,
  api: {
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
  } & C,
) => Result<Option<[Ty, St]>, BoundErr> = _curry(
  4,
  <C>(
    fn: Expr,
    args: Expr[],
    st: St,
    api: {
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
    } & C,
  ) => {
    if (isRef(fn, "useCallback") && length(args) >= 1) {
      const $match = _Array_get(0, args);
      switch ($match._tag) {
        case "None": {
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
        }
        case "Some": {
          const { value: callback } = $match;
          return _Result_flatMap(
            ([callbackT, st1]: [Ty, St]) =>
              length(args) === 1
                ? (([dep, st2]: [Ty, St]) =>
                    Ok(
                      Some(_tuple(tArrow(arrOf(dep), zonk(callbackT, st2)), st2)) as Option<
                        [Ty, St]
                      >,
                    ) as Result<Option<[Ty, St]>, BoundErr>)(freshVar(st1))
                : _Result_map(
                    (st2: St) => Some(_tuple(zonk(callbackT, st2), st2)) as Option<[Ty, St]>,
                    inferDeps(args, st1, api, "useCallback"),
                  ),
            api.inferExpr(callback, st),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
    }
  },
);
const inferUseMemo: <A, D, E>(
  fn: Expr,
  args: Expr[],
  st: St,
  api: {
    unify: (a: A, b: Ty, c: { next: number } & D, d: SpanAt) => Result<St, BoundErr>;
    inferExpr: (a: Expr, b: St) => Result<[A, { next: number } & D], BoundErr>;
  } & E,
) => Result<Option<[Ty, St]>, BoundErr> = _curry(
  4,
  <A, D, E>(
    fn: Expr,
    args: Expr[],
    st: St,
    api: {
      unify: (a: A, b: Ty, c: { next: number } & D, d: SpanAt) => Result<St, BoundErr>;
      inferExpr: (a: Expr, b: St) => Result<[A, { next: number } & D], BoundErr>;
    } & E,
  ) => {
    if (isRef(fn, "useMemo") && length(args) >= 1) {
      const $match = _Array_get(0, args);
      switch ($match._tag) {
        case "None": {
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
        }
        case "Some": {
          const { value: thunk } = $match;
          return (([value, st1]: [Ty, St]) =>
            _Result_flatMap(
              ([thunkT, st2]: [A, { next: number } & D]) =>
                _Result_flatMap(
                  (st3: St) =>
                    length(args) === 1
                      ? (([dep, st4]: [Ty, St]) =>
                          Ok(
                            Some(_tuple(tArrow(arrOf(dep), zonk(value, st4)), st4)) as Option<
                              [Ty, St]
                            >,
                          ) as Result<Option<[Ty, St]>, BoundErr>)(freshVar(st3))
                      : _Result_map(
                          (st4: St) => Some(_tuple(zonk(value, st4), st4)) as Option<[Ty, St]>,
                          inferDeps(args, st3, api, "useMemo"),
                        ),
                  api.unify(thunkT, tArrow(tUnit, value), st2, exprSpan(thunk)),
                ),
              api.inferExpr(thunk, st1),
            ))(freshVar(st));
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    } else {
      return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
    }
  },
);
const inferHookDeps: <A, B, C, D, E>(
  fn: Expr,
  args: A[],
  st: { next: number } & D,
  api: { inferExpr: (a: A, b: { next: number } & D) => Result<[B, { next: number } & D], C> } & E,
) => Result<Option<[Ty, { next: number } & D]>, C> = _curry(
  4,
  <A, B, C, D, E>(
    fn: Expr,
    args: A[],
    st: { next: number } & D,
    api: { inferExpr: (a: A, b: { next: number } & D) => Result<[B, { next: number } & D], C> } & E,
  ) => {
    const expected: Option<number> = isRef(fn, "hookDeps0")
      ? (Some(0) as Option<number>)
      : isRef(fn, "hookDeps1")
        ? (Some(1) as Option<number>)
        : isRef(fn, "hookDeps2")
          ? (Some(2) as Option<number>)
          : isRef(fn, "hookDeps")
            ? (Some(3) as Option<number>)
            : (None as Option<number>);
    const $match = expected;
    switch ($match._tag) {
      case "Some": {
        const { value: n } = $match;
        return length(args) === n
          ? _Result_map(
              (st1: { next: number } & D) =>
                (([elem, st2]: [Ty, { next: number } & D]) =>
                  Some(_tuple(arrOf(elem), st2)) as Option<[Ty, { next: number } & D]>)(
                  freshVar(st1),
                ),
              inferArgs(args, st, api.inferExpr),
            )
          : (Ok(None) as Result<Option<[Ty, { next: number } & D]>, C>);
      }
      case "None": {
        return Ok(None) as Result<Option<[Ty, { next: number } & D]>, C>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
export const inferPreactCall: <A, D>(
  fn: Expr,
  args: Expr[],
  _origin: A,
  st: St,
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
    unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
  } & D,
) => Result<Option<[Ty, St]>, BoundErr> = _curry(
  5,
  <A, D>(
    fn: Expr,
    args: Expr[],
    _origin: A,
    st: St,
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
      unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
    } & D,
  ) =>
    _Result_flatMap(
      (first) => {
        const $match = first;
        switch ($match._tag) {
          case "Some": {
            return Ok(first) as Result<Option<[Ty, St]>, BoundErr>;
          }
          case "None": {
            return _Result_flatMap(
              (lazy) => {
                const $match$ = lazy;
                switch ($match$._tag) {
                  case "Some": {
                    return Ok(lazy) as Result<Option<[Ty, St]>, BoundErr>;
                  }
                  case "None": {
                    return _Result_flatMap(
                      (ref) => {
                        const $match$$ = ref;
                        switch ($match$$._tag) {
                          case "Some": {
                            return Ok(ref) as Result<Option<[Ty, St]>, BoundErr>;
                          }
                          case "None": {
                            return _Result_flatMap(
                              (effect) => {
                                const $match$$$ = effect;
                                switch ($match$$$._tag) {
                                  case "Some": {
                                    return Ok(effect) as Result<Option<[Ty, St]>, BoundErr>;
                                  }
                                  case "None": {
                                    return _Result_flatMap(
                                      (layout) => {
                                        const $match$$$$ = layout;
                                        switch ($match$$$$._tag) {
                                          case "Some": {
                                            return Ok(layout) as Result<Option<[Ty, St]>, BoundErr>;
                                          }
                                          case "None": {
                                            return _Result_flatMap(
                                              (callback) => {
                                                const $match$$$$$ = callback;
                                                switch ($match$$$$$._tag) {
                                                  case "Some": {
                                                    return Ok(callback) as Result<
                                                      Option<[Ty, St]>,
                                                      BoundErr
                                                    >;
                                                  }
                                                  case "None": {
                                                    return _Result_flatMap(
                                                      (memo) => {
                                                        const $match$$$$$$ = memo;
                                                        switch ($match$$$$$$._tag) {
                                                          case "Some": {
                                                            return Ok(memo) as Result<
                                                              Option<[Ty, St]>,
                                                              BoundErr
                                                            >;
                                                          }
                                                          case "None": {
                                                            return inferHookDeps(fn, args, st, api);
                                                          }
                                                          default: {
                                                            throw new Error("non-exhaustive match");
                                                          }
                                                        }
                                                      },
                                                      inferUseMemo(fn, args, st, api),
                                                    );
                                                  }
                                                  default: {
                                                    throw new Error("non-exhaustive match");
                                                  }
                                                }
                                              },
                                              inferUseCallback(fn, args, st, api),
                                            );
                                          }
                                          default: {
                                            throw new Error("non-exhaustive match");
                                          }
                                        }
                                      },
                                      inferEffectLike(fn, args, st, api, "useLayoutEffect"),
                                    );
                                  }
                                  default: {
                                    throw new Error("non-exhaustive match");
                                  }
                                }
                              },
                              inferEffectLike(fn, args, st, api, "useEffect"),
                            );
                          }
                          default: {
                            throw new Error("non-exhaustive match");
                          }
                        }
                      },
                      inferUseRef(fn, args, st, api),
                    );
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              },
              inferUseLazyState(fn, args, st, api),
            );
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      },
      inferUseState(fn, args, st, api),
    ),
);
export const preactPlugin = {
  name: "preact",
  parse: None,
  inferCall: Some(inferPreactCall),
  format: None,
  formatDoc: None,
  dtsBinding: None,
  bindingType: None,
};
