/**
 * `fnName` is the prelude function that the parser calls for the operator.
 */
export type OperatorInfo = { fnName: string; symbol: string; prec: number };

import type { Option } from "@mochi-lang/compiler/runtime";

import { None, Some } from "@mochi-lang/compiler/runtime";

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
export const operatorOf: (fnName: string) => Option<OperatorInfo> = (fnName: string) => {
  const $match = fnName;
  if ($match === "or") {
    return Some({ fnName: fnName, symbol: "||", prec: 7 }) as Option<OperatorInfo>;
  }
  if ($match === "and") {
    return Some({ fnName: fnName, symbol: "&&", prec: 7 }) as Option<OperatorInfo>;
  }
  if ($match === "eq") {
    return Some({ fnName: fnName, symbol: "==", prec: 8 }) as Option<OperatorInfo>;
  }
  if ($match === "lt") {
    return Some({ fnName: fnName, symbol: "<", prec: 8 }) as Option<OperatorInfo>;
  }
  if ($match === "lte") {
    return Some({ fnName: fnName, symbol: "<=", prec: 8 }) as Option<OperatorInfo>;
  }
  if ($match === "gt") {
    return Some({ fnName: fnName, symbol: ">", prec: 8 }) as Option<OperatorInfo>;
  }
  if ($match === "gte") {
    return Some({ fnName: fnName, symbol: ">=", prec: 8 }) as Option<OperatorInfo>;
  }
  if ($match === "concat") {
    return Some({ fnName: fnName, symbol: "++", prec: 10 }) as Option<OperatorInfo>;
  }
  if ($match === "add") {
    return Some({ fnName: fnName, symbol: "+", prec: 10 }) as Option<OperatorInfo>;
  }
  if ($match === "sub") {
    return Some({ fnName: fnName, symbol: "-", prec: 10 }) as Option<OperatorInfo>;
  }
  if ($match === "mul") {
    return Some({ fnName: fnName, symbol: "*", prec: 20 }) as Option<OperatorInfo>;
  }
  if ($match === "div") {
    return Some({ fnName: fnName, symbol: "/", prec: 20 }) as Option<OperatorInfo>;
  }
  if ($match === "mod") {
    return Some({ fnName: fnName, symbol: "%", prec: 20 }) as Option<OperatorInfo>;
  }
  return None as Option<OperatorInfo>;
};
/**
 * The prefix symbol that a prelude function is written as.
 */
export const prefixSymbolOf: (fnName: string) => Option<string> = (fnName: string) => {
  const $match = fnName;
  if ($match === "not") {
    return Some("!") as Option<string>;
  }
  if ($match === "negate") {
    return Some("-") as Option<string>;
  }
  return None as Option<string>;
};
