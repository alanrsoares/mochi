import type { Ctor, Stmt } from "../ast/ast";
import type { SpanAt } from "../infer/types";

/**
 * One outline entry. `kind` is "let", "extern", "type" or "ctor"; `detail` is
 * the type that owns a ctor.
 */
export type DocSym = { name: string; kind: string; span: SpanAt; detail: Option<string> };

import type { Option } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_prepend,
  _Str_length,
  _curry,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isInner } from "../ast/names";
import { lex } from "../lexer/lexer";
import { parseRecovering } from "../parser/parser";

const ctorSym = (owner: string, c: Ctor): DocSym => ({
  name: c.name,
  kind: "ctor",
  span: { start: c.span.start, end: c.span.start + _Str_length(c.name) },
  detail: Some(owner) as Option<string>,
});
const stmtSyms: (s: Stmt) => DocSym[] = (s: Stmt) => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { name, nameSpan: span } = $match;
      return isInner(name)
        ? ([] as DocSym[])
        : [{ name: name, kind: "let", span: span, detail: None as Option<string> }];
    }
    case "SExtern": {
      const { name, nameSpan: span } = $match;
      return [{ name: name, kind: "extern", span: span, detail: None as Option<string> }];
    }
    case "SType": {
      const { name, nameSpan: span, ctors } = $match;
      return _Array_prepend(
        { name: name, kind: "type", span: span, detail: None as Option<string> },
        map((c: Ctor) => ctorSym(name, c), ctors),
      );
    }
    default: {
      return [] as DocSym[];
    }
  }
};
/**
 * The outline of parsed statements.
 */
export const outlineOf: (stmts: Stmt[]) => DocSym[] = (stmts: Stmt[]) =>
  _Array_flatMap(stmtSyms, stmts);
/**
 * The outline of `src`, from the recovering parse. Empty when it does not lex.
 */
export const documentSymbols: (src: string) => DocSym[] = (src: string) => {
  const $match = lex(src);
  switch ($match._tag) {
    case "Err": {
      return [] as DocSym[];
    }
    case "Ok": {
      const { value: toks } = $match;
      return outlineOf(parseRecovering(toks, None).stmts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
