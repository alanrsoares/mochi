/** Node-only outline queries over the self-hosted `documentSymbols`. */
import { loadGraph } from "@mochi-lang/compiler/graph";
import { documentSymbols } from "@mochi-lang/compiler/query";
import type { DocSymbol, WorkspaceSymbol } from "./nav";

/** Top-level outline from the bootstrap parser, including variant constructors. */
export const documentSymbolsFromSource = (src: string): DocSymbol[] =>
  documentSymbols(src).map(({ name, kind, span, detail }) => ({
    name,
    kind: kind as DocSymbol["kind"],
    span,
    ...(detail._tag === "Some" ? { detail: detail.value } : {}),
  }));

/** Workspace-outline search over the bootstrap dependency graph. */
export const workspaceSymbolsFromGraph = async (
  entry: string,
  query: string,
  readFile: (path: string) => Promise<string>,
  liveSrc?: string,
): Promise<WorkspaceSymbol[]> => {
  const src = liveSrc ?? (await readFile(entry).catch(() => ""));
  const graph = await loadGraph(entry, src, readFile);
  const q = query.toLowerCase();
  const modules = graph._tag === "Ok" ? graph.value : [{ path: entry, src }];
  return modules.flatMap((module) =>
    documentSymbolsFromSource(module.src)
      .filter((symbol) => !q || symbol.name.toLowerCase().includes(q))
      .map((symbol) => ({ ...symbol, path: module.path })),
  );
};
