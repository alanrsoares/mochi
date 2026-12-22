/**
 * `fnName` is the prelude function that the parser calls for the operator.
 */
export type OperatorInfo = { fnName: string; symbol: string; prec: number };

import type { Option } from "@mochi/compiler/runtime";

import { None, Some } from "@mochi/compiler/runtime";

export const PIPE_PREC = 5;
export const COMPOSE_PREC = 6;
export const BACKTICK_PREC = 15;
/**
 * Tighter than every other infix form, so `a ++ x->f(y)` is `a ++ f(x, y)`
 * (ADR 0073).
 */
export const FAST_PIPE_PREC = 21;
/**
 * `!=` has no prelude function: it stands for `not(eq(a, b))`.
 */
export const NEQ = { fnName: "neq", symbol: "!=", prec: 8 };
/**
 * The operator that a prelude function is written as.
 */
export const operatorOf: (fnName: string) => Option<OperatorInfo> = (fnName: string) =>
  ((_v) =>
    _v === "or"
      ? (Some({ fnName: fnName, symbol: "||", prec: 7 }) as Option<OperatorInfo>)
      : _v === "and"
        ? (Some({ fnName: fnName, symbol: "&&", prec: 7 }) as Option<OperatorInfo>)
        : _v === "eq"
          ? (Some({ fnName: fnName, symbol: "==", prec: 8 }) as Option<OperatorInfo>)
          : _v === "lt"
            ? (Some({ fnName: fnName, symbol: "<", prec: 8 }) as Option<OperatorInfo>)
            : _v === "lte"
              ? (Some({ fnName: fnName, symbol: "<=", prec: 8 }) as Option<OperatorInfo>)
              : _v === "gt"
                ? (Some({ fnName: fnName, symbol: ">", prec: 8 }) as Option<OperatorInfo>)
                : _v === "gte"
                  ? (Some({ fnName: fnName, symbol: ">=", prec: 8 }) as Option<OperatorInfo>)
                  : _v === "concat"
                    ? (Some({ fnName: fnName, symbol: "++", prec: 10 }) as Option<OperatorInfo>)
                    : _v === "add"
                      ? (Some({ fnName: fnName, symbol: "+", prec: 10 }) as Option<OperatorInfo>)
                      : _v === "sub"
                        ? (Some({ fnName: fnName, symbol: "-", prec: 10 }) as Option<OperatorInfo>)
                        : _v === "mul"
                          ? (Some({
                              fnName: fnName,
                              symbol: "*",
                              prec: 20,
                            }) as Option<OperatorInfo>)
                          : _v === "div"
                            ? (Some({
                                fnName: fnName,
                                symbol: "/",
                                prec: 20,
                              }) as Option<OperatorInfo>)
                            : _v === "mod"
                              ? (Some({
                                  fnName: fnName,
                                  symbol: "%",
                                  prec: 20,
                                }) as Option<OperatorInfo>)
                              : (None as Option<OperatorInfo>))(fnName);
/**
 * The prefix symbol that a prelude function is written as.
 */
export const prefixSymbolOf: (fnName: string) => Option<string> = (fnName: string) =>
  ((_v) =>
    _v === "not"
      ? (Some("!") as Option<string>)
      : _v === "negate"
        ? (Some("-") as Option<string>)
        : (None as Option<string>))(fnName);
