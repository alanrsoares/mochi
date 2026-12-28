/**
 * The plugin manifest of a project, `mochi.plugins.ts`: how a host finds it and checks it.
 * The language server, the Bun loader and the CLI read it (ADR 0110, ADR 0317, ADR 0335).
 */
import { accessSync, constants } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { CompilerPlugin } from "./options.ts";

/**
 * Filenames searched upward from each `.mochi` file. Prefer the typed
 * source; `.mjs` remains a fallback for older workspaces. Vendor packages
 * already export `.ts`, so the editor Node must strip types either way
 * (Node 22+ / Bun).
 */
export const PLUGIN_FILENAMES = ["mochi.plugins.ts", "mochi.plugins.mjs"] as const;

/**
 * What a manifest supplies: `plugins` (the `default` or named `plugins`
 * export), run on the self-hosted core by every editor query (ADR 0109, 0123).
 * A legacy `dxPlugins` export is ignored.
 */
export type ProjectPlugins = {
  readonly plugins: readonly CompilerPlugin[];
};

const exists = (path: string): boolean => {
  try {
    accessSync(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
};

/** Walk parents from `startDir` until root (or `stopAt`) for a plugin manifest. */
export const findPluginsFile = (startDir: string, stopAt?: string): string | null => {
  let dir = startDir;
  for (;;) {
    for (const name of PLUGIN_FILENAMES) {
      const candidate = join(dir, name);
      if (exists(candidate)) return candidate;
    }
    if (stopAt && dir === stopAt) break;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
};

/** Compiler hooks are plain functions; TypeScript-core `inferCall` is a `{ refs, hook }` record. */
const BOOTSTRAP_HOOKS = ["parse", "inferCall", "format", "dtsBinding", "completeMembers"] as const;

const assertNamedList = (plugins: unknown, file: string, exportName: string): unknown[] => {
  if (!Array.isArray(plugins)) {
    throw new Error(`${file} must export ${exportName} array`);
  }
  const seenNames = new Set<string>();
  for (const plugin of plugins) {
    if (typeof plugin !== "object" || plugin === null) {
      throw new Error(`${file}: plugin entries must be objects`);
    }
    const name = (plugin as { name?: unknown }).name;
    if (typeof name !== "string") {
      throw new Error(`${file}: each plugin needs a string \`name\``);
    }
    if (seenNames.has(name)) {
      throw new Error(`${file}: duplicate plugin name "${name}"`);
    }
    seenNames.add(name);
  }
  return plugins;
};

const assertPlugins = (plugins: unknown, file: string): CompilerPlugin[] => {
  const list = assertNamedList(plugins, file, "default or named `plugins`");
  for (const plugin of list as Record<string, unknown>[]) {
    for (const hook of BOOTSTRAP_HOOKS) {
      if (plugin[hook] !== undefined && typeof plugin[hook] !== "function") {
        throw new Error(
          `${file}: plugin "${String(plugin.name)}" \`${hook}\` must be a function — \`plugins\` takes self-hosted-core plugins, from each vendor's \`/bootstrap\` entry (ADR 0109)`,
        );
      }
    }
  }
  return list as CompilerPlugin[];
};

/** A manifest module's exports, before validation. */
export type ManifestModule = { default?: unknown; plugins?: unknown };

export const assertProjectPlugins = (mod: ManifestModule, file: string): ProjectPlugins => ({
  plugins: assertPlugins(mod.default ?? mod.plugins, file),
});

/** The plugins of the manifest at `file`. It runs the module, and throws if that fails. */
export const loadManifest = async (file: string): Promise<readonly CompilerPlugin[]> => {
  const mod = (await import(pathToFileURL(file).href)) as ManifestModule;
  return assertProjectPlugins(mod, file).plugins;
};
