/** What a page keeps when its code changes (ADR 0320). */

import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { CompilerPlugin } from "@mochi-lang/compiler/extensions";
import {
  type CompilerGraphCache,
  type CompilerGraphInferOutput,
  type CompilerParsedModule,
  inferEntryGraphTypes,
  loadGraph,
} from "@mochi-lang/compiler/graph";
import { isErr } from "@onrails/result";

/** A module with this import runs again when its code changes. */
export const isLivePage = (code: string): boolean =>
  /^import\b[^"]*"@mochi-lang\/web\/live"/m.test(code);

type TypedGraph = {
  readonly modules: readonly CompilerParsedModule[];
  readonly entry: CompilerParsedModule;
  readonly types: CompilerGraphInferOutput["types"];
};

const read = (path: string): Promise<string> => readFile(path, "utf8");

const typedGraph = async (
  path: string,
  plugins: readonly CompilerPlugin[] | undefined,
  cache: CompilerGraphCache,
): Promise<TypedGraph | undefined> => {
  const src = await read(path).catch(() => undefined);
  if (src === undefined) return undefined;
  const typed = await inferEntryGraphTypes(path, src, read, cache, plugins);
  const loaded = await loadGraph(path, src, read, plugins);
  if (isErr(typed) || isErr(loaded)) return undefined;
  const entry = loaded.value.find((module) => module.path === path);
  const types = typed.value.find((module) => module.path === path)?.types;
  return entry && types && { modules: loaded.value, entry, types };
};

/** The modules that the graph imports with `?wasm`. */
const wasmEntries = ({ modules }: TypedGraph): readonly string[] =>
  modules.flatMap(({ path, stmts }) =>
    stmts.flatMap((stmt) =>
      stmt._tag === "SExtern" && stmt.module.endsWith(".mochi?wasm")
        ? [resolve(dirname(path), stmt.module.slice(0, -"?wasm".length))]
        : [],
    ),
  );

/** The types of the calls of `live`, which name the type of the state. */
const liveTypes = ({ entry, types }: TypedGraph): readonly string[] =>
  types
    .filter(({ span }) => /^(?:\w+\.)?live$/.test(entry.src.slice(span.start, span.end)))
    .map(({ display }) => display);

/** The types of the exports. The page has no other type for a state that comes from wasm. */
const exportTypes = ({ entry, types }: TypedGraph): readonly string[] => {
  const names = new Set(
    entry.stmts.flatMap((stmt) =>
      stmt._tag === "SLet" && stmt.exported ? [stmt.nameSpan.start] : [],
    ),
  );
  return types.filter(({ span }) => names.has(span.start)).map(({ display }) => display);
};

/** `texts` and the declaration of each type that they name, and that these name in turn. */
const withDeclarations = (
  texts: readonly string[],
  modules: readonly CompilerParsedModule[],
): readonly string[] => {
  const declarations = modules.flatMap(({ src, stmts }) =>
    stmts.flatMap((stmt) =>
      stmt._tag === "SType"
        ? [{ name: stmt.name, text: src.slice(stmt.span.start, stmt.span.end) }]
        : [],
    ),
  );
  const found = new Set(texts);
  // A Set's iterator also visits the items added during the loop.
  for (const text of found) {
    const words = new Set(text.match(/\w+/g));
    for (const { name, text: declaration } of declarations)
      if (words.has(name)) found.add(declaration);
  }
  return [...found];
};

/**
 * A text for the type of the state that a live page keeps. Another text means another type,
 * and then the new code cannot read the old state. `undefined` when the code has an error.
 */
export const stateShape = async (
  page: string,
  plugins: readonly CompilerPlugin[] | undefined,
  cache: CompilerGraphCache,
): Promise<string | undefined> => {
  const graph = await typedGraph(page, plugins, cache);
  if (!graph) return undefined;
  const wasm = await Promise.all(
    wasmEntries(graph).map((entry) => typedGraph(entry, plugins, cache)),
  );
  const modules: CompilerParsedModule[] = [...graph.modules];
  const texts: string[] = [...liveTypes(graph)];
  for (const part of wasm) {
    if (!part) return undefined;
    modules.push(...part.modules);
    texts.push(...exportTypes(part));
  }
  return withDeclarations(texts, modules).join("\n");
};
