// The output of `mochi build` and `mochi dts` for a program with `mochi:gpu` works in a
// folder that does not have the compiler's package (ADR 0283).
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoPath } from "@mochi/test-support";

const CLI = repoPath(import.meta.url, "packages/cli/src/cli.ts");
const COMPILER = repoPath(import.meta.url, "packages/compiler");
const GPU = join(COMPILER, "src/gpu/gpu");
const RUNTIME = join(COMPILER, "src/prelude/runtime.ts");
const TSC = repoPath(import.meta.url, "node_modules/typescript/bin/tsc");

// Each test starts CLI processes, which are slow on a loaded CI runner.
setDefaultTimeout(30_000);

let dir = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "mochi-gpu-build-"));
  mkdirSync(join(dir, "lib"));
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  writeFileSync(
    join(dir, "lib/size.mochi"),
    'import { Vec3, length, sin } from "mochi:gpu"\nexport let size = (v: Vec3) => length(v) + sin(0)\n',
  );
  writeFileSync(
    join(dir, "main.mochi"),
    'import { Vec2, dot, v2 } from "mochi:gpu"\nimport { size } from "./lib/size.mochi"\nexport let square = (p: Vec2) => dot(p, p)\nexport let total = square(v2(3, 1)) + size({ x: 3, y: 4, z: 0 })\n',
  );
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (...cmd: readonly string[]): string => {
  const proc = Bun.spawnSync([...cmd], { cwd: dir });
  return `${proc.stdout.toString()}${proc.exitCode === 0 ? "" : proc.stderr.toString()}`.trim();
};

const typeErrors = (file: string): string => {
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        types: [],
        target: "esnext",
        module: "esnext",
        moduleResolution: "bundler",
        allowArbitraryExtensions: true,
        allowImportingTsExtensions: true,
        skipLibCheck: true,
        paths: { "@mochi/runtime": [RUNTIME] },
      },
      files: [file],
    }),
  );
  return run(process.execPath, TSC, "-p", ".");
};

test("JS output runs in Node", () => {
  expect(run(process.execPath, CLI, "build", "main.mochi")).toBe("");
  writeFileSync(join(dir, "run.js"), 'import { total } from "./main.js"; console.log(total);');
  expect(run("node", "run.js")).toBe("15");
});

test("TypeScript output has no strict error", () => {
  expect(run(process.execPath, CLI, "build", "--emit=ts", "main.mochi")).toBe("");
  expect(typeErrors("main.ts")).toBe("");
});

test("a sidecar finds the types in the package", () => {
  expect(run(process.execPath, CLI, "dts", "--write", ".")).toBe("");
  mkdirSync(join(dir, "node_modules/@mochi"), { recursive: true });
  symlinkSync(COMPILER, join(dir, "node_modules/@mochi/compiler"), "dir");
  // `y` is missing, so an unresolved type, which is `any`, gives no error here.
  writeFileSync(
    join(dir, "app.ts"),
    'import { square } from "./main.mochi";\nexport const n: number = square({ x: 1 });\n',
  );
  expect(typeErrors("app.ts")).toContain("Property 'y' is missing");
});

test("the declarations of the package agree with the module", () => {
  expect(run(process.execPath, CLI, "dts", `${GPU}.mochi`)).toBe(
    readFileSync(`${GPU}.d.mochi.ts`, "utf8").trim(),
  );
});
