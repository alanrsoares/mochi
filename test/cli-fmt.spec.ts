import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoPath } from "@mochi-lang/test-support";

// Each test starts several CLI processes.
setDefaultTimeout(30_000);

const CLI = repoPath(import.meta.url, "packages/cli/src/cli.ts");
const RAW = "let  a=1\n";
const CLEAN = "let a = 1\n";

let dir = "";
const file = (name: string, text: string): string => {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
};
const text = (path: string): string => readFileSync(path, "utf8");
const mochi = (...args: readonly string[]) => {
  const run = Bun.spawnSync([process.execPath, CLI, ...args], {
    cwd: dir,
    env: { ...process.env, TMPDIR: dir },
  });
  return { code: run.exitCode, out: run.stdout.toString(), err: run.stderr.toString() };
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mochi-fmt-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("fmt --write formats each file, with the flag at any position", () => {
  for (const order of ["first", "last"]) {
    const files = [file("a.mochi", RAW), file("b.mochi", RAW)];
    const run = mochi("fmt", ...(order === "first" ? ["--write", ...files] : [...files, "-w"]));
    expect(run.code, run.err).toBe(0);
    expect(files.map(text)).toEqual([CLEAN, CLEAN]);
  }
});

test("fmt writes no file when it cannot read one of them", () => {
  const good = file("a.mochi", RAW);
  const run = mochi("fmt", "--write", good, file("b.mochi", 'let a = "x'));
  expect(run.code).toBe(1);
  expect(run.err).toContain("b.mochi");
  expect(text(good)).toBe(RAW);
});

test("fmt refuses two files without --write, and a flag that it does not know", () => {
  const files = [file("a.mochi", RAW), file("b.mochi", RAW)];
  const two = mochi("fmt", ...files);
  expect([two.code, two.out]).toEqual([1, ""]);
  expect(two.err).toContain("Add --write to format 2 files in place.");
  expect(mochi("fmt", "--wirte", ...files).code).toBe(1);
  expect(files.map(text)).toEqual([RAW, RAW]);
});

test("check names a folder that it cannot read", () => {
  // The user root reads every folder.
  if (process.getuid?.() === 0) return;
  const shut = join(dir, "shut");
  mkdirSync(shut);
  chmodSync(shut, 0o000);
  const run = mochi("check", shut);
  chmodSync(shut, 0o755);
  expect(run.code).toBe(1);
  expect(run.err).toContain("cannot read folder (EACCES)");
  expect(run.err).not.toContain("    at ");
});

test("a compile leaves no temporary folder", () => {
  expect(mochi(file("a.mochi", RAW)).code).toBe(0);
  expect(readdirSync(dir).filter((name) => name.startsWith("mochi-biome"))).toEqual([]);
});
