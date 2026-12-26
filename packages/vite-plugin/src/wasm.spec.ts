// `import init from "./x.mochi?wasm"` through a real Vite server and build (ADR 0277).
import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { wasmModule } from "@mochi-lang/compiler/wasm/host";
import { repoPath } from "@mochi-lang/test-support";
import { mochiPlugin } from "@mochi-lang/vite-plugin";
import { build, createServer, type InlineConfig, loadConfigFromFile, type Rolldown } from "vite";

// Inside the repo, so that Vite may serve the wasm host glue.
const cache = repoPath(import.meta.url, "node_modules/.cache");
mkdirSync(cache, { recursive: true });
const root = mkdtempSync(join(cache, "vite-wasm-"));
const write = (name: string, text: string): void => writeFileSync(join(root, name), text);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const config: InlineConfig = {
  root,
  configFile: false,
  logLevel: "silent",
  plugins: [mochiPlugin()],
};

type Exports = { readonly run: (n: number) => number };
type Init = (imports?: WebAssembly.Imports) => Promise<{ readonly exports: Exports }>;

beforeEach(() => {
  write(
    "game.mochi",
    `import { twice } from "./rules.mochi"
extern bonus : number -> number = "./host.ts" "bonus"
export let run : number -> number = n => bonus(twice(n))
`,
  );
  write("rules.mochi", "export let twice = n => n * 2\n");
});

// A Vite server starts slowly on a loaded machine.
const TIMEOUT = 30_000;

const host = { "./host.ts": { bonus: (n: number) => n + 100 } };

test(
  "the dev server starts the module graph, and reloads after a change to a dependency",
  async () => {
    const server = await createServer({
      ...config,
      appType: "custom",
      server: { middlewareMode: true, ws: false },
    });
    try {
      const run = async (n: number): Promise<number> => {
        const { default: init } = (await server.ssrLoadModule("/game.mochi?wasm")) as {
          default: Init;
        };
        return (await init(host)).exports.run(n);
      };
      expect(await run(3)).toBe(106);
      const reloaded = new Promise<void>((done) => {
        const { hot } = server.environments.ssr;
        const send = hot.send.bind(hot);
        hot.send = (payload: unknown) => {
          if ((payload as { type?: string }).type === "full-reload") done();
          send(payload as Parameters<typeof send>[0]);
        };
      });
      write("rules.mochi", "export let twice = n => n * 3\n");
      server.watcher.emit("change", join(root, "rules.mochi"));
      await reloaded;
      expect(await run(3)).toBe(109);

      write("rules.mochi", 'export let twice = n => n + "a"\n');
      server.watcher.emit("change", join(root, "rules.mochi"));
      server.moduleGraph.invalidateAll();
      await expect(run(3)).rejects.toThrow(/Mochi compilation failed/);
    } finally {
      await server.close();
    }
  },
  TIMEOUT,
);

test(
  "a build writes the module as an asset, and the page loads that asset",
  async () => {
    write("main.ts", 'import init from "./game.mochi?wasm";\nconsole.log(init);\n');
    const result = (await build({
      ...config,
      build: { write: false, rolldownOptions: { input: join(root, "main.ts") } },
    })) as Rolldown.RolldownOutput;
    const asset = result.output.find((file) => file.type === "asset");
    const chunk = result.output.find((file) => file.type === "chunk");
    expect(asset?.fileName).toMatch(/^assets\/game-.+\.wasm$/);
    expect(chunk?.code).toContain(asset?.fileName ?? "no asset");
    const module = wasmModule(asset?.source as Uint8Array<ArrayBuffer>);
    const { run } = new WebAssembly.Instance(module, host).exports as Exports;
    expect(run(3)).toBe(106);
  },
  TIMEOUT,
);

test(
  "a Vite config can import the plugin by path",
  async () => {
    // Vite bundles such a config, and the plugin with it.
    const plugin = repoPath(import.meta.url, "packages/vite-plugin/src/index.ts");
    write(
      "vite.config.ts",
      `import { mochiPlugin } from ${JSON.stringify(plugin)};
export default { plugins: [mochiPlugin()] };
`,
    );
    const env = { command: "build", mode: "production" } as const;
    const loaded = await loadConfigFromFile(env, join(root, "vite.config.ts"), root, "silent");
    expect(loaded?.config.plugins).toMatchObject([{ name: "vite-plugin-mochi" }]);
  },
  TIMEOUT,
);
