// The CLI reports an error in an imported module at that module's own file,
// line and column, on every backend.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoPath } from "@mochi-lang/test-support";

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
  ["ts"],
  ["check"],
  [],
];

test.each(COMMANDS.map((c) => [c.join(" "), c] as const))(
  "mochi %s places an error in the module that has it",
  (_, command) => {
    expect(stderrOf(...command, "type-entry.mochi")).toEndWith(
      [
        'type.mochi:3:37: cannot unify "s" with number',
        '3 | export let bad = (x: number) => x + "s"',
        `  | ${" ".repeat(36)}^^^`,
      ].join("\n"),
    );
    expect(stderrOf(...command, "parse-entry.mochi")).toContain(
      "parse.mochi:3:20: expected ')', got ':'\n3 | export let bad = (x: number => x\n",
    );
    expect(stderrOf(...command, "own.mochi")).toStartWith(
      'own.mochi:2:20: cannot unify "s" with number\n2 | export let b = a + "s"\n',
    );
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

test("an error shows the line, a mark under the name and the help", () => {
  writeFileSync(join(dir, "name.mochi"), "let total = 1\n\tlet a = totl + 1\n");
  expect(stderrOf("name.mochi")).toBe(
    [
      "name.mochi:2:10: unbound variable 'totl'",
      "2 | \tlet a = totl + 1",
      "  | \t        ^^^^",
      "help: did you mean 'total'?",
    ].join("\n"),
  );
});

test("an error at the end of the file still has a mark", () => {
  writeFileSync(join(dir, "end.mochi"), "let x = (1 +\n");
  expect(stderrOf("end.mochi")).toEndWith("2 | \n  | ^");
});

test("a word that is no file and no command prints the usage", () => {
  expect(stderrOf("biuld", "own.mochi")).toStartWith("unknown command 'biuld'\nusage: mochi");
});

const run = (...args: readonly string[]) =>
  Bun.spawnSync([process.execPath, CLI, ...args], { cwd: dir });

test("the commands for one file read its imports", () => {
  writeFileSync(join(dir, "shape.mochi"), "export type Shape = | Dot | Box(number)\n");
  writeFileSync(
    join(dir, "area.mochi"),
    'import { Box, Dot } from "./shape"\nexport let area = s => switch s { | Dot => 0 | Box(n) => n }\n',
  );
  for (const command of [[], ["ts"]]) {
    const { exitCode, stdout, stderr } = run(...command, "area.mochi");
    expect([exitCode, stderr.toString()]).toEqual([0, ""]);
    expect(stdout.toString()).toContain("export const area");
    expect(stdout.toString()).not.toContain("const Box =");
  }
});

test("mochi check reports each error once and writes no file", () => {
  const app = join(dir, "app");
  mkdirSync(join(app, "node_modules"), { recursive: true });
  const write = (name: string, src: string) => writeFileSync(join(app, name), src);
  write("node_modules/skipped.mochi", "let x = nope\n");
  write("lib.mochi", "export let twice = x => x * 2\n");
  write("one.mochi", 'import { twice } from "./lib"\nexport let two = twice(1)\n');
  write("one.spec.mochi", 'import { two } from "./one"\nlet ok = two == 2\n');
  const before = readdirSync(app);
  const clean = run("check", "app");
  expect([clean.exitCode, clean.stdout.toString(), clean.stderr.toString()]).toEqual([0, "", ""]);
  write("lib.mochi", "export let twice = x => x * tow\n");
  write("other.mochi", "let y = nope\n");
  const err = stderrOf("check", "app");
  expect(err.match(/unbound variable 'tow'/g)).toHaveLength(1);
  expect(err).toContain("app/lib.mochi:1:29: ");
  expect(err).toContain("app/other.mochi:1:9: unbound variable 'nope'");
  expect(readdirSync(app).toSorted()).toEqual([...before, "other.mochi"].toSorted());
  expect(stderrOf("check", "./app/lib.mochi", "app").match(/unbound variable 'tow'/g)).toHaveLength(
    1,
  );
  expect(stderrOf("check", "nope.mochi")).toBe("nope.mochi: cannot read file (ENOENT)");
});

test("the commands use the plugins of the project", () => {
  const app = join(dir, "plugged");
  mkdirSync(app);
  writeFileSync(
    join(app, "mochi.plugins.ts"),
    'export default [{ name: "answer", inferCall: () => ({ _tag: "Err", error: { message: "from the plugin", start: 0, end: 1 } }) }];\n',
  );
  writeFileSync(join(app, "a.mochi"), "let f = x => x\nlet a = f(1)\n");
  for (const command of [["check"], ["build"], ["ts"], []])
    expect(stderrOf(...command, "plugged/a.mochi")).toContain("from the plugin");
  writeFileSync(join(app, "mochi.plugins.ts"), "export default 1;\n");
  expect(stderrOf("check", "plugged/a.mochi")).toEndWith(
    "must export default or named `plugins` array",
  );
});

test("mochi check reads a file that only a comment names", () => {
  const app = join(dir, "comment");
  mkdirSync(app);
  writeFileSync(join(app, "a.mochi"), '// import { b } from "./dead.mochi"\nexport let ok = 1\n');
  writeFileSync(join(app, "dead.mochi"), "export let b = nope\n");
  expect(stderrOf("check", "comment")).toContain("comment/dead.mochi:1:16: unbound variable");
});

test("mochi check checks a module again under the plugins of its own folder", () => {
  const nested = join(dir, "outer", "nested");
  mkdirSync(nested, { recursive: true });
  writeFileSync(
    join(nested, "mochi.plugins.ts"),
    'export default [{ name: "no", inferCall: () => ({ _tag: "Err", error: { message: "from the nested plugin", start: 0, end: 1 } }) }];\n',
  );
  writeFileSync(join(nested, "lib.mochi"), "let f = x => x\nexport let a = f(1)\n");
  writeFileSync(
    join(dir, "outer", "main.mochi"),
    'import { a } from "./nested/lib.mochi"\nexport let b = a\n',
  );
  expect(stderrOf("check", "outer")).toContain("from the nested plugin");
});

test("one text from the shell compiles, and mochi check refuses it", () => {
  const stdin = (...args: readonly string[]) =>
    Bun.spawnSync(["sh", "-c", 'exec "$0" "$@" < one.mochi', process.execPath, CLI, ...args], {
      cwd: dir,
    });
  writeFileSync(join(dir, "one.mochi"), "export let ok = 1\n");
  expect(stdin("/dev/stdin").stdout.toString()).toContain("export const ok = 1");
  expect(stdin("ts", "/dev/stdin").stdout.toString()).toContain("export const ok = 1");
  expect(stdin("check", "/dev/stdin").stderr.toString()).toContain("not a pipe");
  expect(run("check", "--opne").exitCode).not.toBe(0);
});

test("mochi ts prints TSX below its type imports", () => {
  writeFileSync(join(dir, "props.mochi"), "export type Props = { t: string }\n");
  writeFileSync(
    join(dir, "view.mochi"),
    'import { Props } from "./props.mochi"\nexport let View = (p: Props) => <b id="k">hi</b>\n',
  );
  const { exitCode, stdout } = run("ts", "view.mochi");
  expect(exitCode).toBe(0);
  expect(stdout.toString()).toContain("=> <b id=");
});
