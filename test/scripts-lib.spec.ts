import { expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BOOTSTRAP_CLI,
  BOOTSTRAP_DIR,
  BOOTSTRAP_SEED,
  fileSha256,
  inclusiveTop,
  parseTscOutput,
  REPO_ROOT,
  readSeedManifest,
  repoPath,
  sha256,
  syncGeneratedFile,
  vendorPluginsFor,
  walkFiles,
} from "../scripts/lib";

// These tests start a process, which is slow on a busy machine.
setDefaultTimeout(30_000);

test("repo paths and hashes", () => {
  expect(existsSync(REPO_ROOT)).toBe(true);
  expect(existsSync(BOOTSTRAP_DIR)).toBe(true);
  expect(existsSync(BOOTSTRAP_CLI)).toBe(true);
  expect(existsSync(BOOTSTRAP_SEED)).toBe(true);
  expect(repoPath("package.json")).toBe(join(REPO_ROOT, "package.json"));

  expect(sha256("hello")).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  expect(fileSha256(repoPath("package.json"))).toBe(sha256(readFileSync(repoPath("package.json"))));
});

test("vendorPluginsFor routes trees correctly", () => {
  expect(vendorPluginsFor("apps/docs/src/Button.mochi")).toBeDefined();
  expect(vendorPluginsFor("test/fixtures/snake/src/App.mochi")).toBeDefined();
  expect(vendorPluginsFor("packages/compiler/src/ast/ast.mochi")).toBeUndefined();
  expect(vendorPluginsFor("packages/compiler/src/index.ts")).toBeUndefined();
});

test("parseTscOutput parses error codes and files", () => {
  const sample = [
    "src/parser/parser.ts(12,3): error TS2322: Type 'string' is not assignable to type 'number'.",
    "src/infer/infer.ts(45,6): error TS2322: Type 'null' is not assignable to type 'undefined'.",
    "src/infer/infer.ts(80,1): error TS7006: Parameter 'x' implicitly has an 'any' type.",
  ].join("\n");

  const report = parseTscOutput(sample);
  expect(report.total).toBe(3);
  expect(report.byCode).toEqual({ TS2322: 2, TS7006: 1 });
  expect(report.byFile).toEqual({ "parser.ts": 1, "infer.ts": 2 });
  expect(report.errors).toHaveLength(3);
});

test("syncGeneratedFile writes or detects drift", () => {
  const tmp = mkdtempSync(join(tmpdir(), "mochi-gen-test-"));
  const target = join(tmp, "generated.txt");
  try {
    syncGeneratedFile(target, "hello world\n", { check: false });
    expect(readFileSync(target, "utf8")).toBe("hello world\n");
    expect(() => {
      syncGeneratedFile(target, "hello world\n", { check: true });
    }).not.toThrow();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("seed utilities load manifest and walk files", () => {
  const manifest = readSeedManifest(BOOTSTRAP_SEED);
  expect(typeof manifest.sourceRevision).toBe("string");
  expect(manifest.files).toBeDefined();

  const files = walkFiles(BOOTSTRAP_SEED);
  expect(files).toContain("manifest.json");
  expect(files.some((f) => f.endsWith(".ts") || f.endsWith(".mjs"))).toBe(true);
});

// belt-fanout skips a root script it cannot find, so a renamed script would leave the gate.
test("fanout.json names only scripts that exist", async () => {
  const { scripts } = await Bun.file(repoPath("package.json")).json();
  const { targets } = await Bun.file(repoPath("fanout.json")).json();
  for (const target of ["qa", "qa:north-star"]) {
    expect(targets[target].root.length).toBeGreaterThan(0);
    for (const script of targets[target].root) expect(scripts).toHaveProperty([script]);
  }
});

test("gen-mochi-dts keeps builtin JSX in a tree with no vendor plugins", () => {
  const dir = mkdtempSync(join(tmpdir(), "mochi-gen-dts-"));
  try {
    writeFileSync(join(dir, "view.mochi"), "export let v = <div />\n");
    const run = Bun.spawnSync(["bun", repoPath("scripts/gen-mochi-dts.ts"), dir]);
    expect(run.stderr.toString()).not.toContain("dts error");
    expect(run.exitCode).toBe(0);
    expect(readFileSync(join(dir, "view.d.mochi.ts"), "utf8")).toContain(
      'export declare const v: import("preact").VNode;',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("inclusiveTop ranks by inclusive time and names bundle arrows by their var", () => {
  const dir = mkdtempSync(join(tmpdir(), "mochi-prof-"));
  try {
    const src = join(dir, "bundle.cjs");
    writeFileSync(src, "var outer = () => {\n  inner();\n};\nvar inner = () => 1;\n");
    const frame = (functionName: string, lineNumber: number) => ({
      functionName,
      url: `file://${src}`,
      lineNumber,
    });
    const profile = {
      nodes: [
        { id: 1, callFrame: { functionName: "(root)", url: "", lineNumber: -1 }, children: [2] },
        { id: 2, callFrame: frame("", 0), children: [3] },
        { id: 3, callFrame: frame("", 3) },
      ],
      samples: [2, 3, 3, 3],
      timeDeltas: [1000, 1000, 1000, 1000],
    };
    const path = join(dir, "p.cpuprofile");
    writeFileSync(path, JSON.stringify(profile));
    expect(inclusiveTop(path, 5)).toEqual([
      { name: "outer (bundle.cjs)", ms: 4, pct: 100 },
      { name: "inner (bundle.cjs)", ms: 3, pct: 75 },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
