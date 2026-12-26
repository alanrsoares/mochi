/**
 * The symbol index over the frozen bootstrap core (ADR 0118), with the def/use
 * lookups of `packages/compiler/src/query/scope.mochi` bound to one file.
 * Imports resolve through the `origins` the caller passes; builtins resolve to
 * the virtual prelude. Browser-safe: it runs on the synchronous bundle, so
 * docs-site hover can use it. The graph-wide variant is `module-index.ts`.
 */
import { resolve } from "node:path";
import { symbolIndexSync } from "@mochi-lang/compiler/compile/sync";
import type { CompilerExportOrigins, CompilerSymOccurrence } from "@mochi-lang/compiler/graph";
import type { Stmt } from "@mochi-lang/compiler/infer/types";
import { preludeSymbols } from "@mochi-lang/compiler/prelude-virtual";
import {
  type BindingSite,
  bindingNamed,
  bindingsAt,
  occurrenceAt,
  occurrencesOf,
  type Binding as SeedBinding,
} from "@mochi-lang/compiler/query";
import type { Location, Span } from "@mochi-lang/compiler/span";
import { parseProgram } from "@mochi-lang/compiler/syntax";

export type SymbolSpace = CompilerSymOccurrence["space"];

/** A binding: its space and declaration Location are its identity. */
export type Binding = { name: string; space: SymbolSpace; def: Location };

export type Occurrence = { binding: Binding; span: Span; role: "def" | "use" };

export type FileIndex = {
  /** Tightest occurrence containing `offset`, or null. */
  at: (offset: number) => Occurrence | null;
  /** Every occurrence of `binding`, def first, then in source order. */
  occurrences: (binding: Binding) => Occurrence[];
  /** The module-scope binding of `name` in `space` (prelude included), or null. */
  binding: (space: SymbolSpace, name: string) => Binding | null;
  /**
   * Value bindings visible at `offset`: module scope (prelude included), then
   * every local scope containing it, widest first, so an inner binder shadows
   * an outer one of the same name (ADR 0120).
   */
  bindingsAt: (offset: number) => Binding[];
};

export const emptyOrigins = (): CompilerExportOrigins => ({
  values: new Map(),
  types: new Map(),
  ctors: new Map(),
});

/** Copy `from` into `into`; a later module's export of a name wins. */
export const mergeOrigins = (into: CompilerExportOrigins, from: CompilerExportOrigins): void => {
  for (const [name, at] of from.values) into.values.set(name, at);
  for (const [name, at] of from.types) into.types.set(name, at);
  for (const [name, at] of from.ctors) into.ctors.set(name, at);
};

/** `space` and `role` are open strings in the seed; the symbol index only writes these. */
const toBinding = (b: SeedBinding): Binding => ({ ...b, space: b.space as SymbolSpace });

const toOccurrence = (o: BindingSite): Occurrence => ({
  binding: toBinding(o.binding),
  span: o.span,
  role: o.role as Occurrence["role"],
});

/**
 * Statements of `src` from the recovering parser, so the intact declarations
 * of a file with a hole elsewhere still index. Null when it does not lex.
 */
export const parseStmts = (src: string): readonly Stmt[] | null => {
  const parsed = parseProgram(src);
  return parsed._tag === "Ok" ? parsed.value.stmts : null;
};

/** Index `stmts` at `path`, imports resolved through `origins`. */
export const indexStmts = (
  path: string,
  stmts: readonly Stmt[],
  origins: CompilerExportOrigins = emptyOrigins(),
): FileIndex => {
  const prelude = preludeSymbols();
  // A virtual buffer (`<buffer>`) is not a file: the browser's `node:path`
  // shim would need `process` to resolve it.
  const key = path.startsWith("<") ? path : resolve(path);
  const index = symbolIndexSync(key, origins, prelude, stmts);
  return {
    at: (offset) => {
      const hit = occurrenceAt(index, offset);
      return hit._tag === "Some" ? toOccurrence(hit.value) : null;
    },
    occurrences: (binding) => occurrencesOf(index, binding).map(toOccurrence),
    binding: (space, name) => {
      const hit = bindingNamed(index, prelude.origins, space, name);
      return hit._tag === "Some" ? toBinding(hit.value) : null;
    },
    bindingsAt: (offset) => bindingsAt(index, prelude.origins, offset).map(toBinding),
  };
};

/** Index `src` at `path`; null when it does not lex. */
export const indexSource = (
  path: string,
  src: string,
  origins?: CompilerExportOrigins,
): FileIndex | null => {
  const stmts = parseStmts(src);
  return stmts ? indexStmts(path, stmts, origins) : null;
};
