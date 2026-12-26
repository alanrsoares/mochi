import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "@mochi-lang/dx/format";
import { init } from "./init";

const folder = (): string => mkdtempSync(join(tmpdir(), "mochi-init-"));
const read = (...path: string[]): string => readFileSync(join(...path), "utf8");

// `scripts/smoke-npm.ts` installs the project and runs it.
test("the project has a name for npm and the version of the command", () => {
  const dir = join(folder(), "My Game!");
  init(dir, "1.2.3");
  expect(JSON.parse(read(dir, "package.json"))).toMatchObject({
    name: "my-game",
    dependencies: { "@mochi-lang/bun": "^1.2.3" },
  });
});

test("the Mochi files have the layout of `mochi fmt`", () => {
  const dir = folder();
  init(dir, "1.0.0");
  const files = readdirSync(dir).filter((file) => file.endsWith(".mochi"));
  expect(files).toHaveLength(3);
  for (const file of files)
    expect(format(read(dir, file))).toMatchObject({ value: read(dir, file) });
});

test("a folder with a file stays as it is", () => {
  const dir = folder();
  mkdirSync(join(dir, ".git"));
  writeFileSync(join(dir, "main.mochi"), "mine");
  expect(init(dir, "1.0.0")).toMatchObject({ error: `${dir} is not empty` });
  expect(readdirSync(dir).sort()).toEqual([".git", "main.mochi"]);
});
