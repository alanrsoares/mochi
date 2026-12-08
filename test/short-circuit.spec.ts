// `&&` / `||` short-circuit (ADR 0161): the right operand runs only when the
// left does not decide the result. The named `and` / `or` stay eager curried
// helpers, so they still work as first-class values.
import { expect, test } from "bun:test";
import { codegenTs } from "@mochi/compiler";
import { compileAndEval, compileJs } from "@mochi/test-support";
import { unwrapOk } from "@onrails/result";

const ts = (src: string): string => unwrapOk(codegenTs(src));

test("|| skips the right operand when the left is true", () => {
  // Eager `or` recursed forever here.
  const src = "let g = (n: number) => n == 0 || g(n - 1)\nlet r = g(0)";
  expect(compileAndEval(src, "r")).toBe(true);
});

test("&& skips the right operand when the left is false", () => {
  const src = "let g = (n: number) => n > 0 && g(n - 1)\nlet r = g(0)";
  expect(compileAndEval(src, "r")).toBe(false);
});

test("a guard like `i < len && xs[i] == x` does not read past the end", () => {
  const src =
    "let boom = (n: number) => boom(n + 1)\n" +
    "let r = (1 > 2) && boom(0)\n" +
    "let s = (1 < 2) || boom(0)";
  expect(compileAndEval(src, "r")).toBe(false);
  expect(compileAndEval(src, "s")).toBe(true);
});

test("the right operand still runs when the left does not decide", () => {
  const src = "let g = (n: number) => n == 0 || g(n - 1)\nlet r = g(3)";
  expect(compileAndEval(src, "r")).toBe(true);
  const both = "let r = (1 < 2) && (2 < 3)\nlet s = (1 > 2) || (2 > 3)";
  expect(compileAndEval(both, "r")).toBe(true);
  expect(compileAndEval(both, "s")).toBe(false);
});

test("a chain of && / || groups left to right and stops at the deciding operand", () => {
  // `&&` and `||` share one precedence (ADR 0161 keeps the parser's levels).
  expect(compileAndEval("let r = false && false || true", "r")).toBe(true);
  expect(compileAndEval("let r = true || false && false", "r")).toBe(false);
  const src =
    "let boom = (n: number) => boom(n + 1) && true\n" +
    "let r = true || boom(0) || boom(1)\n" +
    "let s = false && boom(0) && boom(1)";
  expect(compileAndEval(src, "r")).toBe(true);
  expect(compileAndEval(src, "s")).toBe(false);
});

test("JS backend emits native && / || for the operators", () => {
  const js = compileJs("let g = (n: number) => n == 0 || g(n - 1)");
  expect(js).toContain("|| g(");
  expect(js).not.toMatch(/\bor\(/);
});

test("TS backend emits native && / || for the operators", () => {
  const out = ts("let g = (n: number) => n == 0 || g(n - 1)");
  expect(out).toContain("(n === 0) || g((n - 1))");
  expect(out).not.toMatch(/\bor\(/);
});

test("operator sections keep working as values", () => {
  expect(compileAndEval("let t = (true ||)\nlet r = t(false)", "r")).toBe(true);
  expect(compileAndEval("let t = (|| false)\nlet r = t(true)", "r")).toBe(true);
  expect(compileAndEval("let t = (&& true)\nlet r = t(false)", "r")).toBe(false);
  expect(compileAndEval("let t = (false &&)\nlet r = t(true)", "r")).toBe(false);
});

test("named and / or work as first-class eager helpers", () => {
  const src =
    "let a = [true, true, false] |> reduce(and, true)\n" +
    "let o = [false, false, true] |> reduce(or, false)\n" +
    "let c = and(true)(false)\n";
  expect(compileAndEval(src, "a")).toBe(false);
  expect(compileAndEval(src, "o")).toBe(true);
  expect(compileAndEval(src, "c")).toBe(false);
  const out = ts("let o = [false, true] |> reduce(or, false)");
  expect(out).toContain("reduce(or, false,");
});
