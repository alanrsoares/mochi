import { execFile } from "node:child_process";
import { globSync } from "node:fs";
import { copyFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  languagePluginsComponent,
  mochiPlugin,
  type RuntimePluginSource,
} from "@mochi/vite-plugin";
import { mochiWorkspaceAliases } from "@mochi/vite-plugin/workspace-aliases";
import { ResultAsync } from "@onrails/result";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { docsVendorPlugins } from "./mochi.plugins.ts";
import { headChromeHtml } from "./src/lib/head-chrome.ts";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const pluginsFile = path.resolve(import.meta.dirname, "mochi.plugins.ts");
let pluginsGeneration = 0;

type DocsPluginModule = { readonly docsVendorPlugins: typeof docsVendorPlugins };

/**
 * Bun's module cache is path-keyed, so reload a generation-suffixed sibling
 * rather than importing the manifest path again. Keeping it beside the source
 * preserves relative-import resolution for future local docs plugins. The pid
 * keeps two processes (the root test run and `@mochi/docs:check`, in parallel)
 * from writing and deleting the same shadow.
 */
export const shadowPrefix = `.mochi.plugins.runtime-${process.pid}-`;

const loadDocsVendorPlugins = async (): Promise<typeof docsVendorPlugins> => {
  pluginsGeneration += 1;
  const shadow = path.resolve(import.meta.dirname, `${shadowPrefix}${pluginsGeneration}.ts`);
  await copyFile(pluginsFile, shadow);
  try {
    const mod = (await import(pathToFileURL(shadow).href)) as DocsPluginModule;
    return mod.docsVendorPlugins;
  } finally {
    await unlink(shadow).catch(() => undefined);
  }
};

export const docsRuntimePlugins: RuntimePluginSource = {
  component: languagePluginsComponent("docs-vendor-plugins", docsVendorPlugins),
  watch: [pluginsFile],
  reload: () =>
    ResultAsync.fromPromise(loadDocsVendorPlugins(), (error) => error).map((plugins) =>
      languagePluginsComponent("docs-vendor-plugins", plugins),
    ),
};

/** Inject the shared head chrome (metas, fonts, pre-paint theme script) into every entry page. */
const headChrome = (): Plugin => ({
  name: "docs-head-chrome",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace("<!-- head-chrome -->", headChromeHtml),
  },
});

/** The pages that `manual/generate.ts` wrote, by their path. */
const manualPages = Object.fromEntries(
  globSync("docs/**/index.html", { cwd: import.meta.dirname }).map((page) => [
    page.replace(/\/index\.html$/, "").replaceAll("/", "-"),
    path.resolve(import.meta.dirname, page),
  ]),
);

/** In dev, write the manual again when its text or its layout changes. */
const manualWatch = (): Plugin => ({
  name: "docs-manual-watch",
  apply: "serve",
  configureServer: (server) => {
    const sources = ["content", "manual"].map((dir) => path.resolve(import.meta.dirname, dir));
    server.watcher.add(sources);
    let running = false;
    let stale = false;
    // One run at a time: two would write the same files, and the older could end last.
    const generate = (): void => {
      if (running) {
        stale = true;
        return;
      }
      running = true;
      execFile("bun", ["manual/generate.ts"], { cwd: import.meta.dirname }, (error) => {
        running = false;
        if (stale) {
          stale = false;
          generate();
        } else if (error) server.config.logger.error(error.message);
        else server.ws.send({ type: "full-reload" });
      });
    };
    server.watcher.on("change", (file) => {
      if (sources.some((dir) => file.startsWith(dir))) generate();
    });
  },
});

const mochi = (): Plugin =>
  mochiPlugin({
    jsxPragmaHeader: 'import { h } from "preact";\n',
    runtimePlugins: docsRuntimePlugins,
  });

export default defineConfig({
  plugins: [headChrome(), manualWatch(), mochi(), preact(), tailwindcss()],
  resolve: {
    alias: [
      ...mochiWorkspaceAliases(repoRoot),
      {
        find: "@mochi/plugin-preact/hooks",
        replacement: path.resolve(repoRoot, "packages/plugin-preact/hooks.mochi"),
      },
      {
        find: "node:path",
        replacement: path.resolve(import.meta.dirname, "node_modules/path-browserify"),
      },
      {
        find: "path",
        replacement: path.resolve(import.meta.dirname, "node_modules/path-browserify"),
      },
      // @styled-cva/react → Preact (see styled-cva Preact compat docs)
      { find: "react", replacement: "preact/compat" },
      { find: "react-dom", replacement: "preact/compat" },
      { find: "react/jsx-runtime", replacement: "preact/jsx-runtime" },
    ],
  },
  base: "/mochi/",
  // The compile worker lazily imports the pretty-printer, and code-splitting a
  // worker requires an ES-module worker — Vite's default `iife` cannot express
  // a dynamic import. Vite does not use the plugins of the page for a worker.
  worker: { format: "es", plugins: () => [mochi()] },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        playground: path.resolve(import.meta.dirname, "playground.html"),
        about: path.resolve(import.meta.dirname, "about.html"),
        ...manualPages,
      },
    },
  },
});
