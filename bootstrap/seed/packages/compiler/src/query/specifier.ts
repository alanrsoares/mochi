import type { LocTok } from "../lexer/lexer";
import type { Name, Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";

/**
 * A relative path as `text`, with the span of its string. `imported` is the
 * export that an extern takes, and `importedSpan` where the source spells it;
 * both are None for an import. `host` says that the path names a host file, not a
 * Mochi module.
 */
export type ModuleSpecifier = {
  text: string;
  span: SpanAt;
  imported: Option<string>;
  importedSpan: Option<SpanAt>;
  host: boolean;
};

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Option_flatMap,
  _Option_map,
  _Str_startsWith,
  _curry,
  _keyOf,
  eq,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isHostFile } from "../ast/externs";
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
  host: boolean,
  within: SpanAt,
): ModuleSpecifier[] => {
  if (!_Str_startsWith(".", text)) {
    return [] as ModuleSpecifier[];
  } else {
    const $match = stringIn(toks, text, within);
    switch ($match._tag) {
      case "None": {
        return [] as ModuleSpecifier[];
      }
      case "Some": {
        const { value: span } = $match;
        return [
          {
            text: text,
            span: span,
            imported: imported,
            importedSpan: _Option_flatMap((name: string) => stringIn(toks, name, within), imported),
            host: host,
          },
        ];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
};
const moduleSpecifiers$ = (toks: LocTok[], stmts: Stmt[]): ModuleSpecifier[] =>
  _Array_flatMap((stmt: Stmt) => {
    const $match = stmt;
    switch ($match._tag) {
      case "SImport": {
        const { names, from, span: sp } = $match;
        return specifierOf(
          toks,
          from,
          None as Option<string>,
          eq(names, [] as Name[]) && isHostFile(from),
          sp,
        );
      }
      case "SImportNs": {
        const { from, span: sp } = $match;
        return specifierOf(toks, from, None as Option<string>, false, sp);
      }
      case "SExtern": {
        const { module: from, imported, span: sp } = $match;
        return specifierOf(toks, from, Some(imported) as Option<string>, true, sp);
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
