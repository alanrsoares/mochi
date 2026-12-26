import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  documentSymbolsAt,
  moduleDefinitionAt,
  modulePathLinksAt,
  moduleReferencesAt,
  moduleRenameAt,
  workspaceSymbolsAt,
} from "@mochi-lang/dx/nav";
import { workspaceSymbolsFromGraph } from "@mochi-lang/dx/symbol-query";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const modules = resolve(root, "examples/modules");
const mainPath = resolve(modules, "main.mochi");
const geomPath = resolve(modules, "geometry.mochi");
const read = (p: string) => readFile(p, "utf8");
// What the language server supplies from its workspace roots: references and
// rename need dependents, which no single-entry graph walk can reach.
const listFiles = async (): Promise<readonly string[]> => [mainPath, geomPath];

test("moduleDefinitionAt jumps import use to export file", async () => {
  const src = await read(mainPath);
  // Real call site (comment text also contains `area(circle)`).
  const use = src.lastIndexOf("area(circle)");
  const def = await moduleDefinitionAt(mainPath, src, use, read);
  expect(def?.path).toBe(geomPath);
  const geom = await read(geomPath);
  expect(def?.span.start).toBe(geom.indexOf("export let area") + "export let ".length);
});

test("moduleDefinitionAt on import name goes to export", async () => {
  const src = await read(mainPath);
  const imp = src.indexOf("area, hypot");
  const def = await moduleDefinitionAt(mainPath, src, imp, read);
  expect(def?.path).toBe(geomPath);
});

test("moduleDefinitionAt opens a relative import specifier", async () => {
  const src = await read(mainPath);
  const spec = src.indexOf('"./geometry"') + 2;
  const def = await moduleDefinitionAt(mainPath, src, spec, read);
  expect(def).toEqual({ path: geomPath, span: { start: 0, end: 0 } });
});

test("moduleDefinitionAt opens a relative extern specifier", async () => {
  const src = 'extern log : string -> string = "./host.mjs" "log"\n';
  const path = "/project/src/main.mochi";
  const def = await moduleDefinitionAt(path, src, src.indexOf("host") + 1, read);
  expect(def).toEqual({ path: "/project/src/host.mjs", span: { start: 0, end: 0 } });
});

test("moduleDefinitionAt opens an extern's host export", async () => {
  const src = 'extern log : string -> string = "./host.mjs" "log"\n';
  const path = "/project/src/main.mochi";
  const host = "export const log = (message) => message\n";
  const readHost = async (file: string): Promise<string> => {
    if (file === "/project/src/host.mjs") return host;
    throw new Error(`unexpected read: ${file}`);
  };
  const def = await moduleDefinitionAt(path, src, src.lastIndexOf("log") + 1, readHost);
  expect(def).toEqual({
    path: "/project/src/host.mjs",
    span: { start: host.indexOf("log"), end: host.indexOf("log") + 3 },
  });
});

test("module path links cover each complete quoted specifier", () => {
  const src =
    'import { point } from "./geometry.mochi"\nextern log : string -> string = "./host.mjs" "log"\nimport "./index.css"\nimport "./start"\n';
  const links = modulePathLinksAt(src, "/project/src/main.mochi");
  expect(links.map((link) => src.slice(link.span.start, link.span.end))).toEqual([
    '"./geometry.mochi"',
    '"./host.mjs"',
    '"./index.css"',
    '"./start"',
  ]);
  expect(links.map((link) => link.target.path)).toEqual([
    "/project/src/geometry.mochi",
    "/project/src/host.mjs",
    "/project/src/index.css",
    "/project/src/start.mochi",
  ]);
});

test("moduleReferencesAt spans importer and exporter", async () => {
  const src = await read(mainPath);
  const use = src.indexOf("hypot(");
  const refs = await moduleReferencesAt(mainPath, src, use, read);
  const paths = [...new Set(refs.map((r) => r.location.path))];
  expect(paths).toContain(mainPath);
  expect(paths).toContain(geomPath);
  expect(refs.some((r) => r.role === "def")).toBe(true);
});

// The bug this guards: `loadModuleGraph` walks imports DOWNWARD, so a query
// raised on a definition sees only what that file imports — never its importers.
// Every reference/rename test above queries from a USE site, where the entry
// already reaches the definition, which is why the gap went unnoticed.
test("moduleReferencesAt from the DEFINITION reaches importers", async () => {
  const geom = await read(geomPath);
  const def = geom.indexOf("export let hypot") + "export let ".length;

  // Without a project listing there is nothing to walk upward from.
  const local = await moduleReferencesAt(geomPath, geom, def, read);
  expect([...new Set(local.map((r) => r.location.path))]).toEqual([geomPath]);

  const refs = await moduleReferencesAt(geomPath, geom, def, read, listFiles);
  const paths = [...new Set(refs.map((r) => r.location.path))];
  expect(paths).toContain(geomPath);
  expect(paths).toContain(mainPath);

  // Same answer from either end, which is the property that was broken.
  const main = await read(mainPath);
  const fromUse = await moduleReferencesAt(mainPath, main, main.indexOf("hypot("), read);
  expect(refs.length).toBe(fromUse.length);
});

test("moduleRenameAt from the DEFINITION rewrites importers too", async () => {
  const geom = await read(geomPath);
  const def = geom.indexOf("export let hypot") + "export let ".length;
  const edits = await moduleRenameAt(geomPath, geom, def, "hyp", read, listFiles);
  expect(edits).not.toBeNull();
  const paths = [...new Set(edits!.map((e) => e.location.path))];
  expect(paths).toContain(mainPath);
});

test("moduleRenameAt rewrites export and import sites", async () => {
  const src = await read(mainPath);
  const use = src.indexOf("hypot(");
  const edits = await moduleRenameAt(mainPath, src, use, "hyp", read);
  expect(edits).not.toBeNull();
  const byPath = new Map<string, number>();
  for (const e of edits!) {
    expect(e.newText).toBe("hyp");
    byPath.set(e.location.path, (byPath.get(e.location.path) ?? 0) + 1);
  }
  expect(byPath.get(geomPath)).toBeGreaterThanOrEqual(1);
  expect(byPath.get(mainPath)).toBeGreaterThanOrEqual(1);
});

test("documentSymbolsAt lists top-level decls", async () => {
  const geom = await read(geomPath);
  const syms = documentSymbolsAt(geom);
  expect(syms.map((s) => s.name)).toContain("area");
  expect(syms.map((s) => s.name)).toContain("Shape");
  expect(syms.map((s) => s.name)).toContain("Circle");
});

test("workspaceSymbolsAt finds across the graph", async () => {
  const main = await read(mainPath);
  const hits = await workspaceSymbolsAt(mainPath, "hyp", read, main);
  expect(hits.some((h) => h.name === "hypot" && h.path === geomPath)).toBe(true);
});

test("bootstrap workspace symbols find across the graph", async () => {
  const main = await read(mainPath);
  const hits = await workspaceSymbolsFromGraph(mainPath, "hyp", read, main);
  expect(hits.some((h) => h.name === "hypot" && h.path === geomPath)).toBe(true);
});

test("a type imported by name goes to its declaration (ADR 0274)", async () => {
  const dep = "export type User = User(string)\n";
  const src = 'import { User } from "./models"\nlet f = (u: User) => u\n';
  const readBoth = async (file: string): Promise<string> =>
    file.endsWith("models.mochi") ? dep : src;
  const path = "/project/src/main.mochi";
  const def = await moduleDefinitionAt(path, src, src.lastIndexOf("User") + 1, readBoth);
  expect(def).toEqual({ path: "/project/src/models.mochi", span: { start: 12, end: 16 } });
});
