import type { Expr, Stmt } from "@mochi-lang/compiler/infer/types";
import { mapChildren } from "@mochi-lang/compiler/syntax";
import type { Program } from "./transform.ts";

/** Map every top-level statement. */
export const mapStmts = (prog: Program, fn: (stmt: Stmt) => Stmt): Program => prog.map(fn);

/**
 * Map every expression subtree, parents first (statements are not entered). An
 * operator's callee is the prelude's, not a reference in the source, so `fn`
 * does not see it.
 */
export const mapExpr = (expr: Expr, fn: (e: Expr) => Expr): Expr =>
  mapChildren(fn(expr), (child) => mapExpr(child, fn));

/** Map expressions inside every statement. */
export const mapProgramExprs = (prog: Program, fn: (e: Expr) => Expr): Program =>
  mapStmts(prog, (stmt) => {
    switch (stmt._tag) {
      case "SLet":
      case "SExpr":
        return { ...stmt, value: mapExpr(stmt.value, fn) };
      case "SType":
      case "SExtern":
      case "SImport":
      case "SImportNs":
      case "SError":
        return stmt;
    }
  });
