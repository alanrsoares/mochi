// The text of `shader(…)` comes from other modules, so a change of one of them must also
// reach the module that has the call (ADR 0284).
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoPath } from "@mochi-lang/test-support";
import { mochiPlugin } from "@mochi-lang/vite-plugin";
import { createServer } from "vite";

const cache = repoPath(import.meta.url, "node_modules/.cache");
mkdirSync(cache, { recursive: true });
const root = mkdtempSync(join(cache, "vite-shader-"));
const write = (name: string, text: string): void => writeFileSync(join(root, name), text);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const light = (n: string): string => `export let light = (n: number) => n * ${n}\n`;
const lib = (n: string): string => `import { v4 } from "mochi:gpu"
import { light } from "./light.mochi"
import { Uniforms } from "./uniforms.mochi"
export let fragment = (u: Uniforms, _io: {}) => Some(v4(light(u.uTime), ${n}, 0, 1))
`;
const uniforms = (field: string): string =>
  `export type Uniforms = { uTime: number, ${field}: number }\n`;

// Vite tracks the imports of the page and of a server module in different ways.
test.each(["client", "ssr"] as const)(
  "a change of another module gives the shader a new text (%s)",
  async (side) => {
    write(
      "main.mochi",
      'import { shader } from "mochi:gpu"\nimport { fragment } from "./lib.mochi"\nexport let text = shader(fragment)\n',
    );
    write("lib.mochi", lib("0"));
    write("light.mochi", light("2"));
    write("uniforms.mochi", uniforms("uOne"));
    const server = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [mochiPlugin()],
      appType: "custom",
      server: { middlewareMode: true, ws: false },
    });
    try {
      const code = async (): Promise<string> =>
        (await server.environments[side].transformRequest("/main.mochi"))?.code ?? "";
      /** Writes the file, and waits for the server to have `want` in the text of the shader. */
      const change = async (name: string, text: string, want: string): Promise<void> => {
        write(name, text);
        server.watcher.emit("change", join(root, name));
        for (const _ of Array(100)) {
          if ((await code()).includes(want)) return;
          await Bun.sleep(20);
        }
        throw new Error(`a change of ${name} did not give the shader '${want}'`);
      };
      expect(await code()).toContain("return n * 2.0;");
      // The import of `main.mochi`, an import of that import, and one with only a type.
      await change("lib.mochi", lib("0.25"), "0.25");
      await change("light.mochi", light("3"), "return n * 3.0;");
      await change("uniforms.mochi", uniforms("uTwo"), "uniform float uTwo;");
    } finally {
      await server.close();
    }
  },
  30_000,
);
