// Ticket 0006 — the shipped `mochic` (packages/cli/src/driver.mochi) compiles a single .mochi
// file to a sibling .js through real disk IO, end-to-end under Bun. We build
// the bootstrap graph once, then drive the emitted cli.js as a subprocess: a
// good file compiles and runs,
// a bad file prints a `path:line:col` diagnostic, exits nonzero, and emits no JS.

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "@mochi-lang/test-support";
import {
  BOOTSTRAP_BUILD_HOOK_MS,
  ensureInTreeBootstrapBuild,
} from "@mochi-lang/test-support/bootstrap";

// These tests start a process, which is slow on a busy machine.
setDefaultTimeout(30_000);

const root = repoRoot(import.meta.url);
const cliJs = join(root, "packages/cli/src/driver.js");

let dir: string;

// Run mochic; returns { code, stdout, stderr }. execFileSync throws on nonzero,
// so capture the error's status/stderr instead.
const runArgs = (...args: string[]): { code: number; stderr: string } => {
  try {
    execFileSync("bun", [cliJs, ...args], { cwd: root, encoding: "utf8" });
    return { code: 0, stderr: "" };
  } catch (e: unknown) {
    const err = e as { status?: number; stderr?: string };
    return { code: err.status ?? 1, stderr: err.stderr ?? "" };
  }
};
const runMochic = (arg: string): { code: number; stderr: string } => runArgs(arg);

beforeAll(() => {
  // Shared cache → bootstrap/*.js (avoids N parallel rebuilds of the graph).
  ensureInTreeBootstrapBuild();
  // Scratch dir lives under the repo (not the OS tmpdir) so the emitted
  // .js can resolve runtime deps (@onrails/pattern) via the repo's own
  // node_modules, same as any real project depending on mochic's output.
  dir = mkdtempSync(join(root, "test", ".mochi-cli-"));
}, BOOTSTRAP_BUILD_HOOK_MS);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("mochic compiles a good file to a runnable sibling .js", () => {
  const src =
    "let twice = n => mul(n, 2)\ntype C = A | B\nlet f = c => switch c { | A => 1 | B => 2 }\n";
  const al = join(dir, "good.mochi");
  const js = join(dir, "good.js");
  writeFileSync(al, src);

  const { code } = runMochic(al);
  expect(code).toBe(0);
  expect(existsSync(js)).toBe(true);
  expect(readFileSync(js, "utf8")).toContain("const twice");

  // The emitted module is runnable under Bun (imports resolve, no throw).
  execFileSync("bun", [js], { cwd: root, encoding: "utf8" });
});

test("mochic rejects a bad file: line:col diagnostic, nonzero exit, no JS", () => {
  const al = join(dir, "bad.mochi");
  const js = join(dir, "bad.js");
  writeFileSync(al, "type C = A | B\nlet f = c => switch c { | A => 1 }\n");

  const { code, stderr } = runMochic(al);
  expect(code).not.toBe(0);
  expect(stderr).toContain("bad.mochi:2:");
  expect(stderr).toContain("non-exhaustive");
  expect(existsSync(js)).toBe(false);
});

test("mochic renders every independent checker diagnostic", () => {
  const al = join(dir, "many-bad.mochi");
  const js = join(dir, "many-bad.js");
  writeFileSync(
    al,
    "type C = A | B\nlet f = c => switch c { | A => 1 }\nlet g = c => switch c { | B => 2 }\n",
  );

  const { code, stderr } = runMochic(al);
  expect(code).not.toBe(0);
  expect(stderr.match(/many-bad\.mochi:/g)).toHaveLength(2);
  expect(existsSync(js)).toBe(false);
});

// ---- `mochic build <entry>` — the multi-module driver (ticket 0013) --------

test("mochic build compiles a runnable module graph", () => {
  const lib =
    "export type Shape = Circle(r: number) | Square(s: number)\nexport let area = s => switch s { | Circle(r) => mul(r, r) | Square(s) => mul(s, s) }\n";
  // Imports Shape's ctors AND switches over them — the switch is only
  // exhaustiveness-checkable with lib's registry threaded across the boundary.
  const app =
    'import { Circle, Square, area } from "./lib"\nlet sides = s => switch s { | Circle(r) => 1 | Square(w) => 2 }\nlet demo = area(Circle(3))\nlet d2 = sides(Square(4))\n';
  writeFileSync(join(dir, "lib.mochi"), lib);
  writeFileSync(join(dir, "app.mochi"), app);

  const { code } = runArgs("build", join(dir, "app.mochi"));
  expect(code).toBe(0);
  expect(existsSync(join(dir, "lib.js"))).toBe(true);
  expect(existsSync(join(dir, "app.js"))).toBe(true);

  expect(readFileSync(join(dir, "lib.js"), "utf8")).toContain("export const area");
  expect(readFileSync(join(dir, "app.js"), "utf8")).toContain('from "./lib.js"');

  // The emitted graph runs under Bun (app imports from lib, resolves, no throw).
  execFileSync("bun", [join(dir, "app.js")], { cwd: root, encoding: "utf8" });
});

test("mochic build fails on a cross-module exhaustiveness gap, writes nothing", () => {
  writeFileSync(join(dir, "shp.mochi"), "export type T = A | B\n");
  // Missing the B arm — only catchable via shp's imported registry.
  writeFileSync(
    join(dir, "bad2.mochi"),
    'import { A, B } from "./shp"\nlet f = t => switch t { | A => 1 }\n',
  );
  const { code, stderr } = runArgs("build", join(dir, "bad2.mochi"));
  expect(code).not.toBe(0);
  expect(stderr).toContain("non-exhaustive");
  expect(existsSync(join(dir, "bad2.js"))).toBe(false);
});

test("mochic build renders every independent graph checker diagnostic", () => {
  writeFileSync(join(dir, "choice.mochi"), "export type Choice = One | Two\n");
  writeFileSync(
    join(dir, "many-graph-bad.mochi"),
    'import { One, Two } from "./choice"\n' +
      "let first = value => switch value { | One => 1 }\n" +
      "let second = value => switch value { | Two => 2 }\n",
  );
  const { code, stderr } = runArgs("build", join(dir, "many-graph-bad.mochi"));
  expect(code).not.toBe(0);
  expect(stderr.match(/many-graph-bad\.mochi:[23]:\d+: non-exhaustive/g)).toHaveLength(2);
  expect(existsSync(join(dir, "many-graph-bad.js"))).toBe(false);
});

test("mochic build places an error in the imported module that has it", () => {
  writeFileSync(join(dir, "dep-type.mochi"), '// one\nexport let bad = (x: number) => x + "s"\n');
  writeFileSync(join(dir, "dep-parse.mochi"), "// one\nexport let bad = (x: number => x\n");
  for (const [dep, want] of [
    ["dep-type", 'dep-type.mochi:2:37: cannot unify "s" with number'],
    ["dep-parse", "dep-parse.mochi:2:20: expected rparen, got colon"],
  ] as const) {
    const entry = join(dir, `${dep}-entry.mochi`);
    writeFileSync(entry, `import { bad } from "./${dep}"\nexport let main = bad(1)\n`);
    for (const args of [["build"], ["build", "--emit=ts"]]) {
      const { code, stderr } = runArgs(...args, entry);
      expect(code).not.toBe(0);
      expect(stderr.trim()).toEndWith(want);
    }
  }
});

// ---- `mochic fmt [--write] <file>` — the self-hosted formatter -------------
//
// The formatter's layout is covered by packages/compiler/src/format/format.spec.mochi and the dx
// format specs; what is checked here is the CLI seam:
// stdout carries the formatted source verbatim (no added newline, nothing on
// it but the source), and `--write` puts the same bytes back over the file.

const fmtStdout = (...args: string[]): string =>
  execFileSync("bun", [cliJs, "fmt", ...args], { cwd: root, encoding: "utf8" });

test("mochic fmt prints the formatted source to stdout, leaving the file alone", () => {
  const ugly = "let f =   n =>   mul( n,2 )\n";
  const al = join(dir, "fmt.mochi");
  writeFileSync(al, ugly);

  const out = fmtStdout(al);
  expect(out).toBe("let f = n => n * 2\n");
  expect(readFileSync(al, "utf8")).toBe(ugly);
});

test("mochic fmt --write formats in place and is idempotent", () => {
  const al = join(dir, "fmtw.mochi");
  writeFileSync(al, "let g =  n=>add(n,1)\n");

  expect(runArgs("fmt", "--write", al).code).toBe(0);
  const once = readFileSync(al, "utf8");
  expect(once).toBe("let g = n => n + 1\n");

  expect(runArgs("fmt", "--write", al).code).toBe(0);
  expect(readFileSync(al, "utf8")).toBe(once);
});

test("mochic fmt reports a lex error as path:line:col and writes nothing", () => {
  const al = join(dir, "fmtbad.mochi");
  const src = 'let s = "unterminated\n';
  writeFileSync(al, src);

  const { code, stderr } = runArgs("fmt", "--write", al);
  expect(code).not.toBe(0);
  expect(stderr).toContain("fmtbad.mochi:1:");
  expect(readFileSync(al, "utf8")).toBe(src);
});
