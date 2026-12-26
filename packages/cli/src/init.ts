/** `mochi init <folder>`: a project with a program, a test and the settings of Bun (ADR 0313). */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { err, ok, type Result } from "@onrails/result";

const manifest = (name: string, version: string): string =>
  `${JSON.stringify(
    {
      name,
      private: true,
      type: "module",
      scripts: { start: "bun main.mochi", test: "bun test" },
      dependencies: { "@mochi-lang/bun": `^${version}` },
      devDependencies: { "@mochi-lang/cli": `^${version}`, "@mochi-lang/test": `^${version}` },
    },
    null,
    2,
  )}\n`;

const FILES: Readonly<Record<string, string>> = {
  ".gitignore": "node_modules\n",
  "bunfig.toml": `# Bun loads .mochi files, and finds the tests in .spec.mochi files.
preload = ["@mochi-lang/bun/preload"]

[loader]
".mochi" = "js"

[test]
preload = ["@mochi-lang/test/preload"]
`,
  "greeting.mochi": `/// A greeting for each name.
export let greetings : [string] -> [string] = names =>
  names |> Array.map(name => "Hello, \${name}!")
`,
  "greeting.spec.mochi": `import { assertEq, test } from "@mochi-lang/test"
import { greetings } from "./greeting.mochi"

test("one greeting for each name", () =>
  assertEq(["Hello, Ada!", "Hello, Alan!"], greetings(["Ada", "Alan"])))
`,
  "main.mochi": `import { log } from "@mochi-lang/bun/cli"
import { greetings } from "./greeting.mochi"

let _ = log(Str.join("\\n", greetings(["Ada", "Alan"])))
`,
};

/** A name that npm accepts, from the name of the folder. */
const packageName = (dir: string): string =>
  basename(dir)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "app";

/** Writes the project, and gives the names of its files. It never writes into a folder with files. */
export const init = (folder: string, version: string): Result<readonly string[], string> => {
  const dir = resolve(folder);
  try {
    if (existsSync(dir) && readdirSync(dir).some((file) => file !== ".git"))
      return err(`${folder} is not empty`);
    mkdirSync(dir, { recursive: true });
    const files = { "package.json": manifest(packageName(dir), version), ...FILES };
    for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
    return ok(Object.keys(files));
  } catch (error) {
    return err(`${folder}: ${error instanceof Error ? error.message : error}`);
  }
};
