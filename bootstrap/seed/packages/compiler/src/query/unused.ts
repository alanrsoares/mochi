import type { Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { Occurrence } from "../check/symbols";

/**
 * An unused binding, at its name. `kind` is "local" or "top-level".
 */
export type Unused = { name: string; span: SpanAt; kind: string };
export type TopLevel = { exported: boolean; span: SpanAt };

import type { Option } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Map_fromEntries,
  _Map_get,
  _Option_match,
  _Set_fromArray,
  _Set_has,
  _Str_startsWith,
  _curry,
  _keyOf,
  _setAdd,
  _tuple,
  filter,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { index } from "../check/symbols";

const parked: (name: string) => boolean = (name: string) =>
  _Str_startsWith("_", name) || _Str_startsWith("$", name);
const topLevelOf: (stmts: Stmt[]) => Map<number, TopLevel> = (stmts: Stmt[]) =>
  _Map_fromEntries(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { nameSpan: at, exported, span } = $match;
          return [_tuple(at.start, { exported: exported, span: span })];
        }
        case "SExtern": {
          const { nameSpan: at, span } = $match;
          return [_tuple(at.start, { exported: true, span: span })];
        }
        default: {
          return [] as [number, TopLevel][];
        }
      }
    }, stmts),
  );
/**
 * - A local is unused when nothing refers to its declaration.
 * - A module-scope `let` that is not exported is unused when nothing refers
 *   to it from outside its own statement, so a self-recursive function does
 *   not keep itself alive. A mutually recursive dead pair still reads as used;
 *   closing that needs reachability, not liveness.
 */
export const unusedBindings: (stmts: Stmt[]) => Unused[] = (stmts: Stmt[]) => {
  const occurrences: Occurrence[] = index(stmts);
  const tops: Map<number, TopLevel> = topLevelOf(stmts);
  const live: Set<number> = _Set_fromArray(
    map(
      (o: Occurrence) => o.defStart,
      filter(
        (o: Occurrence) =>
          o.role === "use" &&
          _Option_match(
            _Map_get(o.defStart, tops),
            () => true,
            (t) => o.start < t.span.start || o.end > t.span.end,
          ),
        occurrences,
      ),
    ),
  );
  return _Array_flatMap(
    (o: Occurrence) =>
      o.role !== "def" || parked(o.name) || _Set_has(o.defStart, live)
        ? ([] as Unused[])
        : ((span: SpanAt) => {
            const $match = _Map_get(o.defStart, tops);
            switch ($match._tag) {
              case "None": {
                return [{ name: o.name, span: span, kind: "local" }];
              }
              case "Some": {
                const { value: t } = $match;
                return t.exported
                  ? ([] as Unused[])
                  : [{ name: o.name, span: span, kind: "top-level" }];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          })({ start: o.defStart, end: o.defEnd }),
    occurrences,
  );
};
