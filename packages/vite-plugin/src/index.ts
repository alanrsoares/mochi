/**
 * Vite plugin for Mochi (.mochi) files.
 * Transforms Mochi source files into executable JavaScript or TypeScript modules
 * with JSX pragma support (defaults to Preact `h`) and ES module exports.
 */

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { compileSyncWith } from "@mochi-lang/compiler/compile/sync";
import type { CompilerOptions, CompilerPlugin } from "@mochi-lang/compiler/extensions";
import { type CompilerDiagnostic, createGraphCache } from "@mochi-lang/compiler/graph";
import {
  buildModulesWith,
  buildWasmCached,
  emptyWasmCache,
  graphFiles,
  reportErrors,
  resolveImport,
} from "@mochi-lang/compiler/module";
import {
  capability,
  createComponentHost,
  provide,
  type RuntimeComponent,
  resource,
} from "@mochi-lang/runtime-components";
import { isErr, ResultAsync } from "@onrails/result";
import type { Plugin, ViteDevServer } from "vite";
import { isLivePage, stateShape } from "./live.ts";

/** The capability through which a live host supplies compiler plugins. */
export const languagePluginsCapability =
  capability<readonly CompilerPlugin[]>("mochi.language-plugins");

/** Create the resource-owning runtime component for a static plugin list. */
export const languagePluginsComponent = (
  name: string,
  plugins: readonly CompilerPlugin[],
): RuntimeComponent => ({
  name,
  provides: [languagePluginsCapability],
  activate: () => ResultAsync.ok(resource([provide(languagePluginsCapability, plugins)])),
});

/**
 * A reloadable source of compiler plugins. Reload runs at the Vite boundary;
 * it returns an error value so a broken update leaves the active component in
 * place rather than silently compiling with a half-updated hook list.
 */
export type RuntimePluginSource = {
  readonly component: RuntimeComponent;
  readonly watch?: readonly string[];
  readonly reload?: () => ResultAsync<RuntimeComponent, unknown>;
};

export type MochiPluginOptions = {
  /**
   * JSX pragma import header prepended to modules containing JSX.
   * Default: a Fragment-aware `h` over Preact's — codegen emits `<></>` as
   * `h("Fragment", …)` (jsx plugin vocabulary, ADR 0055), so the host `h`
   * maps that tag to Preact's `Fragment`.
   */
  jsxPragmaHeader?: string;
  /**
   * Inlines Mochi runtime helpers in emitted output.
   * Default: `true`
   */
  runtime?: boolean;
  /**
   * Self-hosted-core plugins to run (styled-cva, …; ADR 0109). `undefined` →
   * builtins; `[]` → hard opt-out; non-empty → builtins + this list (ADR 0011).
   */
  plugins?: readonly CompilerPlugin[];
  /** Permit host globals across transformed files; prefer per-file `"use open"`. */
  open?: boolean;
  /**
   * A live runtime owner for the compiler plugin list. The component must
   * provide `languagePluginsCapability`; watched updates replace it only after
   * the new component activates successfully.
   */
  runtimePlugins?: RuntimePluginSource;
};

const compileFailure = (
  id: string,
  errors: readonly CompilerDiagnostic[],
  src?: string,
): SyntaxError =>
  new SyntaxError(`Mochi compilation failed for ${id}:\n${reportErrors(id, errors, src)}`);

/** `import init from "./game.mochi?wasm"` imports the module graph as WebAssembly (ADR 0277). */
const WASM_QUERY = "?wasm";

// Not `import.meta.resolve`: Vite cannot bundle it into a config that imports this file by path.
const wasmHost = createRequire(import.meta.url).resolve("@mochi-lang/compiler/wasm/host");

/** The JS module for a `?wasm` import: `url` is the JS expression for the address of the bytes. */
const wasmInit = (url: string): string =>
  `import { wasmCompileOptions, wasmImports } from ${JSON.stringify(wasmHost)};
export default async (imports) => {
  const response = await fetch(${url});
  if (!response.ok) throw new Error(\`cannot load \${response.url}: \${response.status}\`);
  const module = await WebAssembly.compile(await response.arrayBuffer(), wasmCompileOptions);
  return WebAssembly.instantiate(module, wasmImports(module, imports));
};
`;

export function mochiPlugin(options: MochiPluginOptions = {}): Plugin {
  const jsxHeader =
    options.jsxPragmaHeader ??
    'import { h as _h, Fragment as _Fragment } from "preact";\n' +
      'const h = (tag, props, children) => _h(tag === "Fragment" ? _Fragment : tag, props, children);\n';
  const runtime = options.runtime ?? true;
  const host = createComponentHost();
  const runtimePlugins =
    options.runtimePlugins ??
    (options.plugins
      ? { component: languagePluginsComponent("mochi-language-plugins", options.plugins) }
      : undefined);
  let plugins = options.plugins;
  let runtimePluginsInstalled = false;
  let isBuild = false;
  let wasmCache = emptyWasmCache;
  /** The files of each module that can hold the text of a shader (ADR 0284). */
  const shaderFiles = new Map<string, readonly string[]>();
  /** The type of the state that each live page keeps (ADR 0320). */
  const liveShapes = new Map<string, Promise<string | undefined>>();
  let liveCache = createGraphCache();

  const installRuntimePlugins = async (component: RuntimeComponent): Promise<void> => {
    if (runtimePluginsInstalled) return;
    const installed = await host.mount(component);
    if (isErr(installed))
      throw new Error(`Mochi runtime plugins failed to activate: ${installed.error.kind}`);
    const active = host.get(languagePluginsCapability);
    if (!active) throw new Error("Mochi runtime plugin component did not provide language plugins");
    plugins = [...active];
    runtimePluginsInstalled = true;
  };

  const replaceRuntimePlugins = async (): Promise<void> => {
    if (!runtimePlugins?.reload) return;
    const replacement = await runtimePlugins.reload();
    if (isErr(replacement)) throw new Error("Mochi runtime plugin reload failed");
    const replaced = await host.replace(runtimePlugins.component.name, replacement.value);
    if (isErr(replaced))
      throw new Error(`Mochi runtime plugin reload failed: ${replaced.error.kind}`);
    const active = host.get(languagePluginsCapability);
    if (!active) throw new Error("Mochi runtime plugin component did not provide language plugins");
    plugins = [...active];
    wasmCache = emptyWasmCache;
    liveCache = createGraphCache();
  };

  /** Whether the change gives a live page another type of state. An error in the code gives none. */
  const changesState = async (): Promise<boolean> => {
    let isOther = false;
    for (const [page, before] of liveShapes) {
      const now = await stateShape(page, plugins, liveCache);
      const old = await before;
      if (now === undefined) continue;
      liveShapes.set(page, Promise.resolve(now));
      if (old !== undefined && old !== now) isOther = true;
    }
    return isOther;
  };

  return {
    name: "vite-plugin-mochi",
    enforce: "pre" as const,

    configResolved(config) {
      isBuild = config.command === "build";
    },

    async buildStart() {
      if (runtimePlugins) await installRuntimePlugins(runtimePlugins.component);
    },

    configureServer(server: ViteDevServer) {
      for (const file of runtimePlugins?.watch ?? []) server.watcher.add(file);
    },

    async handleHotUpdate(ctx) {
      // Vite keeps the code of a module when only an import of it changed, and then the text
      // of its shader is old.
      const graph = ctx.server.moduleGraph;
      for (const [id, files] of shaderFiles)
        if (files.includes(ctx.file))
          for (const module of graph.getModulesByFile(id) ?? []) graph.invalidateModule(module);
      if (ctx.file.endsWith(".mochi") && (await changesState())) {
        // Vite does not mark the importers as old when a plugin takes the update.
        graph.invalidateAll();
        ctx.server.ws.send({ type: "full-reload" });
        return [];
      }
      if (!runtimePlugins?.watch?.includes(ctx.file) || !runtimePlugins.reload) return;
      await replaceRuntimePlugins();
      ctx.server.ws.send({ type: "full-reload" });
      return [];
    },

    // An app need not depend on the compiler's package to use `mochi:gpu` (ADR 0283).
    resolveId(id: string) {
      return id === "@mochi-lang/compiler/gpu" ? resolveImport("", "mochi:gpu") : null;
    },

    load(id: string) {
      if (!id.endsWith(`.mochi${WASM_QUERY}`)) return null;
      const entry = id.slice(0, -WASM_QUERY.length);
      for (const file of graphFiles(entry)) this.addWatchFile(file);
      const built = buildWasmCached(wasmCache, entry, {
        open: options.open ?? false,
        runtime,
        docs: false,
        moduleExt: ".mochi",
        strictEntry: false,
        plugins,
      });
      if (built._tag === "Err") throw compileFailure(entry, built.error);
      wasmCache = built.value.cache;
      const { bytes } = built.value;
      // The dev server has no assets, so there the module holds its bytes.
      if (!isBuild)
        return wasmInit(`"data:application/wasm;base64,${Buffer.from(bytes).toString("base64")}"`);
      const asset = this.emitFile({
        type: "asset",
        name: `${basename(entry, ".mochi")}.wasm`,
        source: bytes,
      });
      return wasmInit(`import.meta.ROLLUP_FILE_URL_${asset}`);
    },

    transform(code: string, id: string) {
      if (!id.endsWith(".mochi")) {
        return null;
      }

      // Keep sibling imports as `.mochi` so Vite re-enters this plugin
      // (default codegen rewrites to `.js` for the standalone CLI/graph).
      const opts: CompilerOptions = {
        open: options.open ?? false,
        runtime,
        docs: true,
        moduleExt: ".mochi",
        strictEntry: false,
        plugins,
      };
      let transformedCode: string;
      if (/^\s*import\b/m.test(code) && existsSync(id)) {
        shaderFiles.delete(id);
        if (/\b(shader|vertexShader)\b/.test(code)) {
          const files = graphFiles(id).filter((file) => file !== resolve(id));
          for (const file of files) this.addWatchFile(file);
          shaderFiles.set(id, files);
        }
        const graph = buildModulesWith(id, opts);
        // The graph reads `id` from disk, and an earlier plugin can have changed `code`.
        if (graph._tag === "Err") throw compileFailure(id, graph.error);
        const output = graph.value.find((module) => resolve(module.path) === resolve(id));
        if (!output) throw new SyntaxError(`Mochi compilation omitted ${id}`);
        transformedCode = output.js;
      } else {
        const res = compileSyncWith(code, opts);
        if (res._tag === "Err") throw compileFailure(id, res.error, code);
        transformedCode = res.value;
      }

      // Codegen emits honest ESM: `export` in .mochi source is the only export
      // surface (ADR 0052). No re-export scraping, no synthetic default.

      // Prepend JSX pragma even when the module already has imports (host kits,
      // sibling .mochi imports). Without this, `import { … }` at the top of the
      // emit skips the header and `h` is an unbound reference at runtime.
      // Match only real import lines (`^…` with /m) — a string literal like
      // `"We import { h } from preact"` must not suppress the pragma.
      // Inspect the generated call rather than source punctuation: extern
      // generics (`extern id<T>`) also contain angle brackets, but they are
      // not JSX and must not pull Preact into a platform binding module.
      if (/\bh\(|\bconst _jsx\$* = h;/.test(transformedCode)) {
        const hasH =
          /^import\s*\{[^}]*\bh\b[^}]*\}\s*from/m.test(transformedCode) ||
          transformedCode.startsWith(jsxHeader.trim());
        if (!hasH) transformedCode = `${jsxHeader}${transformedCode}`;
      }

      // The types of an open program are not known here, so its pages load again as before.
      if (!isBuild && !options.open && isLivePage(code)) {
        if (!liveShapes.has(id)) liveShapes.set(id, stateShape(id, plugins, liveCache));
        transformedCode += "\nif (import.meta.hot) import.meta.hot.accept();\n";
      }

      return {
        code: transformedCode,
        map: null,
      };
    },
  };
}
