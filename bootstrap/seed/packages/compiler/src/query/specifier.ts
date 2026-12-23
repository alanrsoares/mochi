import type { LocTok } from "../lexer/lexer";
import type { Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";

/**
 * A relative path as `text`, with the span of its string. `imported` is the
 * export that an extern takes, and `importedSpan` where the source spells it;
 * both are None for an import.
 */
export type ModuleSpecifier = {
  text: string;
  span: SpanAt;
  imported: Option<string>;
  importedSpan: Option<SpanAt>;
};

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Option_flatMap,
  _Option_map,
  _Option_match,
  _Str_startsWith,
  _curry,
  _keyOf,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Lexer from "../lexer/lexer";

const stringIn = (toks: LocTok[], text: string, within: SpanAt): Option<SpanAt> =>
  _Option_map(
    (t: LocTok) => ({ start: t.start, end: t.end }),
    _Array_find((t: LocTok) => {
      const $match = t.tok;
      switch ($match._tag) {
        case "TStr": {
          const { value } = $match;
          return value === text && within.start <= t.start && t.end <= within.end;
        }
        default: {
          return false;
        }
      }
    }, toks),
  );
const specifierOf = (
  toks: LocTok[],
  text: string,
  imported: Option<string>,
  within: SpanAt,
): ModuleSpecifier[] =>
  !_Str_startsWith(".", text)
    ? ([] as ModuleSpecifier[])
    : _Option_match(
        stringIn(toks, text, within),
        () => [] as ModuleSpecifier[],
        (span) => [
          {
            text: text,
            span: span,
            imported: imported,
            importedSpan: _Option_flatMap((name: string) => stringIn(toks, name, within), imported),
          },
        ],
      );
const moduleSpecifiers$ = (toks: LocTok[], stmts: Stmt[]): ModuleSpecifier[] =>
  _Array_flatMap((stmt: Stmt) => {
    const $match = stmt;
    switch ($match._tag) {
      case "SImport": {
        const { from, span: sp } = $match;
        return specifierOf(toks, from, None as Option<string>, sp);
      }
      case "SImportNs": {
        const { from, span: sp } = $match;
        return specifierOf(toks, from, None as Option<string>, sp);
      }
      case "SExtern": {
        const { module: from, imported, span: sp } = $match;
        return specifierOf(toks, from, Some(imported) as Option<string>, sp);
      }
      default: {
        return [] as ModuleSpecifier[];
      }
    }
  }, stmts);
/**
 * The relative paths of a file's imports and externs, in source order.
 */
export const moduleSpecifiers: _Curry<[toks: LocTok[], stmts: Stmt[]], ModuleSpecifier[]> = _curry(
  2,
  moduleSpecifiers$,
);
