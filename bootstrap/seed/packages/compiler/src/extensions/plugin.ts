import type { LocTok, Tok } from "../lexer/lexer";
import type { Expr } from "../ast/ast";
import type { Row, SpanAt, St, Ty } from "../infer/types";
import type { Doc } from "../doc/doc";
import type { FormatApi } from "../format/format-api";
import type { PErr } from "../parser/cursor";
import type { IErr } from "../infer/infer-err";

/**
 * The API an `inferCall` plugin hook is handed (ADR 0011 6).
 * `inferMixed` infers an expression whose own branches may have different types
 * when the function accepts each of them (ADR 0271).
 * `passTo` relates an argument to a parameter as a call does: the argument may
 * leave out an optional field (ADR 0098).
 */
export type InferApi = {
  inferExpr: (a: Expr, b: St) => Result<[Ty, St], IErr>;
  inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], IErr>;
  unify: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
  passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, IErr>;
};
/**
 * A located token as the PARSE hook sees it. Inference never inspects one, so
 * `tok` stays a type parameter — that keeps the record nameable here without
 * importing parser.mochi (which declares the real `Tok`) just to spell it.
 * Structural, so it still unifies with the parser's own `LocTok`.
 */
export type HookTok<A> = { tok: A; start: number; end: number; doc: Option<string> };
/**
 * Parse-hook failure. Not `IErr`: parse has no help or suggestions, and an
 * inline record is not a legal type argument here.
 */
export type HookErr = { message: string; start: number; end: number };
/**
 * What a `bindingType` hook renders with (ADR 0055): the TS text of a type,
 * and the record alias a closed row prints as, if the module declared one.
 */
export type TsApi = { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> };
/**
 * A plugin as every pass sees it (ADR 0011, 0109). `format` rewrites a node
 * before the printer lays it out; `formatDoc` lays a node out itself, for sugar
 * no node can spell (JSX, ADR 0112); `dtsBinding` supplies a binding's `.d.ts`
 * type text from its name, value and inferred type. The parse hook is inline: a
 * parameterized alias whose body is an arrow emits as an opaque brand. `typeNames`
 * has the TypeScript of each type that the plugin makes and no module declares
 * (ADR 0326).
 */
export type HostPlugin = {
  name: string;
  parse: Option<
    (
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>
  >;
  inferCall: Option<
    (a: Expr, b: Expr[], c: Option<string>, d: St, e: InferApi) => Result<Option<[Ty, St]>, IErr>
  >;
  format: Option<(a: Expr) => Option<Expr>>;
  formatDoc: Option<(a: Expr, b: FormatApi) => Option<Doc>>;
  dtsBinding: Option<(a: string, b: Expr, c: Ty, d: TsApi) => Option<string>>;
  bindingType: Option<(a: Expr, b: Ty, c: TsApi) => Option<string>>;
  typeNames: [string, string][];
};

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Layout from "../doc/doc";
import * as Fmt from "../format/format-api";
import * as Errors from "../infer/infer-err";
import * as Types from "../infer/types";
import * as Lexer from "../lexer/lexer";
