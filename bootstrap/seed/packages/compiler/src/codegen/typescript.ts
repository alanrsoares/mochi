import type { Expr, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { AliasInfo, Scheme } from "../infer/schemes";
import type { TsApi } from "../extensions/plugin";
import type { GenOpts } from "./gen-opts";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  _Array_append,
  _Array_some,
  _Array_sort,
  _List_concat,
  _PSet,
  _P_MIN,
  _Set_fromArray,
  _Set_has,
  _Str_contains,
  _Str_join,
  _Str_split,
  _compare,
  _compareFieldNames,
  _compareFirstKey,
  _compareKeyUnion,
  _compareRecords,
  _compareSortedKeys,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _own,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pRead,
  _pSame,
  _pTrieOf,
  _setAdd,
  _tuple,
  add,
  compare,
  concat,
  eq,
  filter,
  length,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { children, stmtExprs } from "../ast/walk";
import { namespaceRuntime, preludeJsDefs, runtimeDeps } from "../prelude/prelude.gen";
import { codegenWith, runtimeDepNames } from "./codegen";
import { typeDeclsTs } from "./ts-decls";
import { tsGenOpts } from "./ts-hooks";
import { builtinTypesUsed } from "./ts-names";
const hasJsx: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if ($match._tag === "ECall" && $match.origin._tag === "Some" && $match.origin.value === "jsx") {
    return true;
  }
  return anyJsx(children(e));
};
const anyJsx: (es: Expr[]) => boolean = (es: Expr[]) => _Array_some(hasJsx, es);
/**
 * Helpers that this backend writes as infix operators, so a use in the AST does
 * not mean a use in the text.
 */
const infixHelpers: Set<string> = _Set_fromArray([
  "add",
  "sub",
  "mul",
  "div",
  "lt",
  "lte",
  "gt",
  "gte",
  "eq",
  "not",
]);
/**
 * The runtime helpers to import. The scan reads the AST, and the text corrects
 * it: `_tuple` is only in the text (ADR 0036), and an operator's helper only in
 * the AST. An aliased operator is `helper as alias` (ADR 0161).
 */
const helpersUsed = (
  stmts: Stmt[],
  ctorKeys: Map<string, string[]>,
  opts: GenOpts,
  body: string,
): string[] => {
  const found: string[] = runtimeDepNames(
    stmts,
    ctorKeys,
    namespaceRuntime,
    preludeJsDefs,
    runtimeDeps,
    opts,
  );
  return filter(
    (name: string) => {
      const $match = _Str_split(" as ", name);
      if ($match.length === 2) {
        const [, alias] = $match;
        return _Str_contains(alias, body);
      }
      return !_Set_has(name, infixHelpers) || _Str_contains(name, body);
    },
    _Str_contains("_tuple(", body) ? _Array_append("_tuple", found) : found,
  );
};
const importLine = (keyword: string, names: string[], from: string): string =>
  length(names) === 0
    ? ""
    : `${keyword} { ${_Str_join(", ", _Array_sort(names))} } from "${from}";`;
/**
 * One module as TypeScript. `typed` is what inference returns for it: `env`,
 * `types`, `letParams` and the record `aliases` in scope. `recs` is the index of
 * the record names that can print (`aliasNames`). `ctorKeys` has the field keys of
 * the constructors that it imports.
 *
 * The builtin variants and `_Curry` are types in the runtime, so they have their
 * own `import type` line (ADR 0093).
 */
export const emitTsModule: <A, B, C>(
  stmts: Stmt[],
  typed: {
    aliases: Map<string, AliasInfo>;
    env: Map<string, Scheme>;
    types: ({ span: SpanAt; ty: Ty } & A)[];
    letParams: ({ span: SpanAt; ty: Ty } & B)[];
  } & C,
  recs: Map<string, string>,
  ctorKeys: Map<string, string[]>,
  runtimeImport: string,
  docs: boolean,
  bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
) => string = _curry(
  7,
  <A, B, C>(
    stmts: Stmt[],
    typed: {
      aliases: Map<string, AliasInfo>;
      env: Map<string, Scheme>;
      types: ({ span: SpanAt; ty: Ty } & A)[];
      letParams: ({ span: SpanAt; ty: Ty } & B)[];
    } & C,
    recs: Map<string, string>,
    ctorKeys: Map<string, string[]>,
    runtimeImport: string,
    docs: boolean,
    bindingHooks: ((a: Expr, b: Ty, c: TsApi) => Option<string>)[],
  ) => {
    const header: string = _Str_join(
      "\n",
      typeDeclsTs(stmts, (te: TypeExpr) => te, docs, typed.aliases, recs),
    );
    const opts: GenOpts = tsGenOpts(stmts, typed, recs, docs, bindingHooks);
    const body: string = codegenWith(
      stmts,
      ctorKeys,
      false,
      namespaceRuntime,
      preludeJsDefs,
      runtimeDeps,
      opts,
    );
    const curry: string[] =
      _Str_contains("_Curry<", header) || _Str_contains("_Curry<", body)
        ? ["_Curry"]
        : ([] as string[]);
    const types: string[] = concat(curry, builtinTypesUsed(stmts, typed.env, header, body));
    const parts: string[] = [
      anyJsx(stmtExprs(stmts)) ? "/** @jsx h */" : "",
      header,
      importLine("import type", types, runtimeImport),
      importLine("import", helpersUsed(stmts, ctorKeys, opts, body), runtimeImport),
      body,
    ];
    return `${_Str_join(
      "\n\n",
      filter((part: string) => part !== "", parts),
    )}
`;
  },
);
