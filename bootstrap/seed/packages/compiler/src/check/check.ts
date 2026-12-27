import type { Stmt } from "../ast/ast";
import type { CtorInfo, Registry } from "../ast/ctors";
import type { PErr } from "../parser/cursor";

export type QualScope = { types: Set<string> };

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import { Err, Ok, _Result_match, _curry, length } from "@mochi-lang/compiler/runtime";

import { labelBuiltins, moduleRegistry } from "../ast/ctors";
import { loopErrs } from "./loop-rules";
import { matchErrs } from "./match-rules";
import { nameErrs } from "./name-rules";
import { typeErrs } from "./type-rules";

const emptyQuals: Map<string, QualScope> = new Map<string, QualScope>();
/**
 * Every error of a module. `imported` holds the exported variant types of its
 * dependencies, so a `switch` on one must cover every constructor, also those
 * the module never names. `quals` maps each namespace alias to the types its
 * module exports. The registry stops at its first duplicate, and then the
 * `switch` rules, which read it, do not run. The program it returns has the
 * builtin's payload labels on a module's own `Option` or `Result` (ADR 0257), so
 * every later pass must read that one.
 */
export const checkAllWith: <A>(
  stmts: Stmt[],
  imported: Registry,
  quals: Map<string, { types: Set<string> } & A>,
) => Result<Stmt[], PErr[]> = _curry(
  3,
  <A>(stmts: Stmt[], imported: Registry, quals: Map<string, { types: Set<string> } & A>) => {
    const errors: PErr[] = [
      ...nameErrs(stmts),
      ...typeErrs(stmts, quals),
      ...loopErrs(stmts),
      ..._Result_match(
        moduleRegistry(stmts, imported),
        (e) => [e],
        (reg) => matchErrs(stmts, reg),
      ),
    ];
    return length(errors) === 0
      ? (Ok(labelBuiltins(stmts)) as Result<Stmt[], PErr[]>)
      : (Err(errors) as Result<Stmt[], PErr[]>);
  },
);
/**
 * The first error of `checkAllWith`.
 */
export const checkWith: <A>(
  stmts: Stmt[],
  imported: Registry,
  quals: Map<string, { types: Set<string> } & A>,
) => Result<Stmt[], PErr> = _curry(
  3,
  <A>(stmts: Stmt[], imported: Registry, quals: Map<string, { types: Set<string> } & A>) => {
    const $match = checkAllWith(stmts, imported, quals);
    if (typeof $match === "object" && $match._tag === "Err" && $match.error.length >= 1) {
      const {
        error: [e],
      } = $match as Extract<Result<Stmt[], PErr[]>, { _tag: "Err" }>;
      return Err(e) as Result<Stmt[], PErr>;
    }
    if (typeof $match === "object" && $match._tag === "Err") {
      return Ok(stmts) as Result<Stmt[], PErr>;
    }
    if (typeof $match === "object" && $match._tag === "Ok") {
      const { value: checked } = $match;
      return Ok(checked) as Result<Stmt[], PErr>;
    }
    throw new Error("non-exhaustive match");
  },
);
export const checkAll: (stmts: Stmt[]) => Result<Stmt[], PErr[]> = (stmts: Stmt[]) =>
  checkAllWith(
    stmts,
    { ctors: new Map<string, CtorInfo>(), types: new Map<string, string[]>() },
    emptyQuals,
  );
export const check: (stmts: Stmt[]) => Result<Stmt[], PErr> = (stmts: Stmt[]) =>
  checkWith(
    stmts,
    { ctors: new Map<string, CtorInfo>(), types: new Map<string, string[]>() },
    emptyQuals,
  );
