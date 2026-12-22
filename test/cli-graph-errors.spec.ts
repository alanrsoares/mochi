// The CLI reports an error in an imported module at that module's own file,
// line and column, on every backend.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoPath } from "@mochi/test-support";

const CLI = repoPath(import.meta.url, "packages/cli/src/cli.ts");

// Each test starts CLI processes, which are slow on a loaded CI runner.
setDefaultTimeout(30_000);

let dir = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "mochi-graph-errors-"));
  const write = (name: string, src: string) => writeFileSync(join(dir, name), src);
  write("type.mochi", '// one\n// two\nexport let bad = (x: number) => x + "s"\n');
  write("parse.mochi", "// one\n// two\nexport let bad = (x: number => x\n");
  for (const dep of ["type", "parse"])
    write(
      `${dep}-entry.mochi`,
      `import { bad } from "./${dep}"\nexport let main = (x: number) => bad(x)\n`,
    );
  mkdirSync(join(dir, "folder.mochi"));
  write("own.mochi", 'let a = 1\nexport let b = a + "s"\n');
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const stderrOf = (...args: readonly string[]): string => {
  const run = Bun.spawnSync([process.execPath, CLI, ...args], { cwd: dir });
  expect(run.exitCode).toBe(1);
  return run.stderr.toString().trim();
};

const COMMANDS: readonly (readonly string[])[] = [
  ["build"],
  ["build", "--emit=ts"],
  ["build", "--emit=wasm"],
  ["dts"],
];

test.each(COMMANDS.map((c) => [c.join(" "), c] as const))(
  "mochi %s places an error in the module that has it",
  (_, command) => {
    expect(stderrOf(...command, "type-entry.mochi")).toEndWith(
      'type.mochi:3:37: cannot unify number with "s"',
    );
    expect(stderrOf(...command, "parse-entry.mochi")).toEndWith(
      "parse.mochi:3:20: expected rparen, got colon",
    );
    expect(stderrOf(...command, "own.mochi")).toBe('own.mochi:2:20: cannot unify number with "s"');
  },
);

test.each(["js", "ts", "wasm"])("mochi build --emit=%s reports an unreadable entry", (emit) => {
  for (const entry of ["folder.mochi", "missing.mochi"]) {
    const err = stderrOf("build", `--emit=${emit}`, entry);
    expect(err).toStartWith(`${entry}:1:1: `);
    expect(err).toContain("cannot read module");
  }
});

test.each([[[]], [["ts"]], [["fmt"]]] as const)("mochi %p reports a missing file", (command) => {
  expect(stderrOf(...command, "nope.mochi")).toBe("nope.mochi: cannot read file (ENOENT)");
});

test("mochi --help prints the usage and succeeds", () => {
  const run = Bun.spawnSync([process.execPath, CLI, "--help"], { cwd: dir });
  expect(run.exitCode).toBe(0);
  expect(run.stdout.toString()).toStartWith("usage: mochi");
});
