#!/usr/bin/env bun
/** `mochi-drizzle <schema.ts> <out.mochi> [--check]` (ADR 0312). */

import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isErr } from "@onrails/result";
import { generate } from "./generate";

const args = process.argv.slice(2);
const [schema, out, ...more] = args.filter((arg) => arg !== "--check");
const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

if (!schema || !out || more.length > 0)
  fail("usage: mochi-drizzle <schema.ts> <out.mochi> [--check]");
else {
  const made = generate(await import(resolve(schema)));
  if (isErr(made)) fail(made.error);
  else if (!args.includes("--check")) {
    await writeFile(out, made.value);
    process.stdout.write(`wrote ${out}\n`);
  } else if ((await readFile(out, "utf8").catch(() => "")) !== made.value)
    fail(`${out} is not current. Run: mochi-drizzle ${schema} ${out}`);
}
