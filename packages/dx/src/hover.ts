/**
 * LSP-shaped hover, computed from the self-hosted core but free of any
 * editor/protocol dependency so it stays unit-testable under Bun. Given a byte
 * offset into the source, it reports the inferred type of the smallest
 * expression whose span contains that offset. The language server is a thin
 * adapter that maps a cursor Position onto an offset and this string onto a
 * hover popup.
 *
 * Browser-safe: the docs site calls `hoverAt`. The graph-aware
 * `moduleHoverAt` is Node-only and lives in `hover-query.ts`.
 */
import { resolve } from "node:path";
import { inferTypesRecoveringSync } from "@mochi-lang/compiler/compile/sync";
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import type { CompilerScheme, CompilerTypeAt } from "@mochi-lang/compiler/graph";
import type { AliasInfo, LocTok, Stmt, Tok } from "@mochi-lang/compiler/infer/types";
import { preludeDocForBinding } from "@mochi-lang/compiler/prelude-virtual";
import {
  type Hover,
  importHoverAt as importHover,
  syntaxHoverAt as syntaxHover,
  tokenHoverAt as tokenHover,
  typeHoverAt as typeHover,
} from "@mochi-lang/compiler/query";
import { lex, parseProgram } from "@mochi-lang/compiler/syntax";
import { type Maybe, none, some } from "@onrails/maybe";
import { indexSource } from "./file-index";

/**
 * Hover payload: `code` is the mochi-fenced lead line (bare type, or TS-style
 * `let x: T` / `(parameter) x: T` / `(property) x: T`); `doc` is optional
 * prose from a leading `///` comment.
 */
export type HoverInfo = { code: string; doc?: string };

type Located = LocTok<Tok>;

const toInfo = (hover: Maybe<Hover>): HoverInfo | null =>
  hover._tag === "None"
    ? null
    : {
        code: hover.value.code,
        doc: hover.value.doc._tag === "Some" ? hover.value.doc.value : undefined,
      };

/** The bootstrap lexer's tokens, or null when `src` does not lex. */
export const lexTokens = (src: string): readonly Located[] | null => {
  const lexed = lex(src) as { _tag: "Ok"; value: Located[] } | { _tag: "Err" };
  return lexed._tag === "Ok" ? lexed.value : null;
};

/** The recovering parse's statements, or null when `src` does not lex. */
export const hoverStmts = (
  src: string,
  plugins?: readonly CompilerPlugin[],
): readonly Stmt[] | null => {
  const parsed = parseProgram(src, plugins);
  return parsed._tag === "Ok" ? parsed.value.stmts : null;
};

/** Static hints only fill gaps left by declaration and inferred-type hovers. */
export const tokenHoverAt = (tokens: readonly Located[], offset: number): HoverInfo | null =>
  toInfo(tokenHover(tokens as Located[], offset));

/** Declaration and type-syntax hovers, from the recovered parse. */
export const syntaxHoverAt = (stmts: readonly Stmt[], offset: number): HoverInfo | null =>
  toInfo(syntaxHover(stmts as Stmt[], offset));

/** Named imports hover with the scheme they bind; `import * as` with its source. */
export const importHoverAt = (
  stmts: readonly Stmt[],
  offset: number,
  imports: Map<string, CompilerScheme>,
): HoverInfo | null => toInfo(importHover(stmts as Stmt[], imports, offset));

/** The virtual-prelude docstring of the builtin under `offset`. */
const preludeDocAt = (src: string, path: string, offset: number): string | undefined => {
  // Virtual buffers (`<buffer>`) skip path.resolve — the browser's `node:path`
  // shim needs `process` for a relative path (docs site hover).
  const key = path.startsWith("<") ? path : resolve(path);
  const hit = indexSource(key, src)?.at(offset);
  return hit ? preludeDocForBinding(hit.binding) : undefined;
};

/** The tightest recorded type at `offset`, with its own `///` doc or the prelude's. */
export const hoverFrom = (
  types: readonly CompilerTypeAt[],
  aliases: Map<string, AliasInfo>,
  offset: number,
  src: string,
  path: string,
  qualify: ReadonlyMap<string, string> = new Map(),
): HoverInfo | null => {
  const info = toInfo(
    typeHover(types as CompilerTypeAt[], aliases, qualify as Map<string, string>, offset),
  );
  return info && { code: info.code, doc: info.doc || preludeDocAt(src, path, offset) };
};

/**
 * Hover at `offset`, or null when nothing sits under the cursor. Strict by
 * default; `"use open"` permits host globals. Recovering, so a hole elsewhere
 * in the file does not blank out hover on the intact parts (C9 slice e).
 * Single-file: imports bind nothing, so prefer `moduleHoverAt` when a path is
 * available.
 */
export const hoverAt = (
  src: string,
  offset: number,
  path = "<buffer>",
  plugins?: readonly CompilerPlugin[],
): HoverInfo | null => {
  const tokens = lexTokens(src);
  if (!tokens) return null;
  const stmts = hoverStmts(src, plugins);
  const syntax = stmts && syntaxHoverAt(stmts, offset);
  if (syntax) return syntax;
  const fallback = tokenHoverAt(tokens, offset);
  const inferred = inferTypesRecoveringSync(src, plugins);
  return inferred._tag === "Ok"
    ? (hoverFrom(inferred.value.types, inferred.value.aliases, offset, src, path) ?? fallback)
    : fallback;
};

/** Mochi-facing hover seam: absence uses the language's `Option`, not a JS null sentinel. */
export const hoverAtOption = (src: string, offset: number, path = "<buffer>"): Maybe<HoverInfo> => {
  const info = hoverAt(src, offset, path);
  return info === null ? none() : some(info);
};
