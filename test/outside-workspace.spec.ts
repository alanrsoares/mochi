// A project outside this repository, with links to its packages, can use Mochi with Vite
// and with `bun test`. Vite runs on Bun, as in `bunx --bun vite`: Node cannot load the
// bundles of the compiler.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoPath } from "@mochi-lang/test-support";

// Each test starts a process, which is slow on a loaded CI runner.
setDefaultTimeout(60_000);

const LINKS: Record<string, string> = {
  "@mochi-lang/bun": "packages/bun",
  "@mochi-lang/compiler": "packages/compiler",
  "@mochi-lang/json": "packages/json",
  "@mochi-lang/test": "packages/test",
  "@mochi-lang/vite-plugin": "packages/vite-plugin",
  vite: "packages/vite-plugin/node_modules/vite",
};

const FILES: Record<string, string> = {
  "package.json": '{"type":"module"}',
  "bunfig.toml": '[loader]\n".mochi" = "js"\n\n[test]\npreload = ["@mochi-lang/test/preload"]\n',
  "area.mochi": "export let area = (w: number, h: number) => w * h\n",
  "main.mochi": `import { area } from "./area.mochi"
import { parse } from "@mochi-lang/json"
export let total = [1, 2, 3] |> map(n => area(n, 2)) |> Array.reduce((a, b) => a + b, 0)
export let bad = parse("{") |> Result.isErr
`,
  "main.spec.mochi": `import { assertEq, test } from "@mochi-lang/test"
import { bad, total } from "./main.mochi"
test("the total", () => assertEq((total, bad), (12, true)))
`,
  "vite.config.js": `import { mochiPlugin } from "@mochi-lang/vite-plugin"
export default {
  plugins: [mochiPlugin()],
  logLevel: "error",
  build: { lib: { entry: "main.mochi", formats: ["es"], fileName: "out" } },
}
`,
  "build.js": `import { build } from "vite"
await build()
const { bad, total } = await import("./dist/out.js")
console.log(total, bad)
`,
  "dev.js": `import { createServer } from "vite"
const server = await createServer({ server: { port: 0, host: "127.0.0.1" } })
await server.listen()
const { port } = server.httpServer.address()
const get = async (path) => {
  // A browser sends this header for a module, and Vite reads it.
  const headers = { "sec-fetch-dest": "script" }
  const res = await fetch(\`http://127.0.0.1:\${port}\${path}\`, { headers })
  return [res.status, res.headers.get("content-type"), await res.text()]
}
const seen = new Set()
const visit = async (path) => {
  if (seen.has(path)) return
  seen.add(path)
  const [status, type, text] = await get(path)
  if (status !== 200 || !type.includes("javascript")) throw new Error(\`\${path}: \${status} \${type}\`)
  for (const [, next] of text.matchAll(/from "(\\/[^"]+)"/g)) await visit(next)
}
await visit("/main.mochi")
const { bad, total } = await server.ssrLoadModule("/main.mochi")
console.log(total, bad, [...seen].some((p) => p.startsWith("/area.mochi")))
await server.close()
process.exit(0)
`,
};

let dir = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "mochi-outside-"));
  for (const [name, target] of Object.entries(LINKS)) {
    mkdirSync(join(dir, "node_modules", name, ".."), { recursive: true });
    symlinkSync(repoPath(import.meta.url, target), join(dir, "node_modules", name), "dir");
  }
  for (const [name, text] of Object.entries(FILES)) writeFileSync(join(dir, name), text);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (...args: readonly string[]) => {
  const proc = Bun.spawnSync([process.execPath, ...args], { cwd: dir });
  return { code: proc.exitCode, out: proc.stdout.toString().trim(), err: proc.stderr.toString() };
};

test("Vite builds a program", () => {
  expect(run("build.js")).toMatchObject({ code: 0, out: "12 true" });
});

test("the Vite dev server serves each module", () => {
  expect(run("dev.js")).toMatchObject({ code: 0, out: "12 true true" });
});

test("`bun test` runs a Mochi spec", () => {
  const { code, err } = run("test");
  expect(err).toContain("1 pass");
  expect(code).toBe(0);
});
