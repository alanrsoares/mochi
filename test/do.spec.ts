// The order of effects in a `do` block, as a host callback sees it.
// `statements.spec.mochi` covers the rest.
import { expect, test } from "bun:test";
import { compileAndEval } from "@mochi-lang/test-support";

test("do evaluates expressions in order and returns the final value", () => {
  const seen: number[] = [];
  const src = "let run = log => do { log(1); log(2); 42 }";
  const run = compileAndEval(src, "run") as (log: (n: number) => void) => number;
  expect(run((n) => seen.push(n))).toBe(42);
  expect(seen).toEqual([1, 2]);
});

test("an arrow-body block is do notation without the keyword", () => {
  const seen: number[] = [];
  const src = "let run = log => { log(1); log(2); 42 }";
  const run = compileAndEval(src, "run") as (log: (n: number) => void) => number;
  expect(run((n) => seen.push(n))).toBe(42);
  expect(seen).toEqual([1, 2]);
});
