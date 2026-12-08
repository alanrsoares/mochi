import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unwrapOk } from "@onrails/result";
import { formatOutput } from "./format-output";

test("output formatting keeps import order and unused bindings", () => {
  const output = unwrapOk(
    formatOutput('import{z}from"z";import{a}from"a";const unused=()=>{return z(a)}', {
      language: "js",
    }),
  );
  expect(output.indexOf('from "z"')).toBeLessThan(output.indexOf('from "a"'));
  expect(output).toContain("const unused = () => {\n  return z(a);\n};");
});

test("unparseable emitted code returns a formatter error", () => {
  const result = formatOutput("const broken = (", { language: "ts" });
  expect(result._tag).toBe("Err");
  if (result._tag === "Err")
    expect(result.error.message).toContain("Biome output formatting failed");
});

test("caller biome.json does not affect output formatting", () => {
  const dir = mkdtempSync(join(tmpdir(), "mochi-caller-"));
  writeFileSync(
    join(dir, "biome.json"),
    JSON.stringify({ javascript: { formatter: { quoteStyle: "single" } } }),
  );
  const prev = process.cwd();
  process.chdir(dir);
  try {
    expect(unwrapOk(formatOutput('const a="x"', { language: "js" }))).toBe('const a = "x";\n');
  } finally {
    process.chdir(prev);
  }
});
