// A binding named like an operator's prelude function (`add`, `sub`, `eq`, …)
// must not capture the operator: `a + b` is the prelude's `add`, whatever the
// module binds (ADR 0161). A written `add(a, b)` is still the user's.
import { expect, test } from "bun:test";
import { codegenTs } from "@mochi/compiler";
import { compileAndEval, compileJs, typeOf } from "@mochi/test-support";
import { unwrapOk } from "@onrails/result";

const ts = (src: string): string => unwrapOk(codegenTs(src));

test("a top-level `add` does not recurse through the `+` in its own body", () => {
  const src = "let add = (x: number) => (y: number) => x + y\nlet r = add(1)(2)";
  expect(compileAndEval(src, "r")).toBe(3);
});

test("a binding named `add` is monomorphic, not generalized over its own `+`", () => {
  const src = "let add = (x: number) => (y: number) => x + y";
  expect(typeOf(src, "add")).toBe("number -> number -> number");
});

test("`add` used as a plain name stays the user's function", () => {
  const src =
    "let add = (x: number) => (y: number) => x * 10 + y\n" +
    "let viaCall = add(1)(2)\n" +
    "let viaOp = 1 + 2";
  expect(compileAndEval(src, "viaCall")).toBe(12);
  expect(compileAndEval(src, "viaOp")).toBe(3);
});

test("a parameter named like an operator does not capture it", () => {
  expect(compileAndEval("let f = (sub: number) => sub - 1\nlet r = f(5)", "r")).toBe(4);
  expect(compileAndEval("let f = (mul: number) => mul * 3\nlet r = f(5)", "r")).toBe(15);
});

test("a let-in binding named like an operator does not capture it", () => {
  expect(compileAndEval("let r = let div = 8 in div / 2", "r")).toBe(4);
});

test("the unary and negated forms resolve to the prelude too", () => {
  const src = "let not = (b: bool) => b\nlet negate = (n: number) => n\nlet r = !true\nlet s = -3";
  expect(compileAndEval(src, "r")).toBe(false);
  expect(compileAndEval(src, "s")).toBe(-3);
  expect(compileAndEval("let eq = (a: number) => (b: number) => true\nlet r = 1 != 1", "r")).toBe(
    false,
  );
});

test("structural `==` is not captured by a user `eq`", () => {
  const src = "let eq = (a: number) => (b: number) => false\nlet r = 1 == 1\nlet s = eq(1)(1)";
  expect(compileAndEval(src, "r")).toBe(true);
  expect(compileAndEval(src, "s")).toBe(false);
});

test("helpers with no JS operator (`mod`, `++`) keep their runtime meaning", () => {
  const src =
    "let mod = (a: number) => (b: number) => 0\n" +
    "let concat = (a: string) => (b: string) => a\n" +
    "let m = -1 % 3\n" +
    'let c = "a" ++ "b"';
  expect(compileAndEval(src, "m")).toBe(2);
  expect(compileAndEval(src, "c")).toBe("ab");
});

test("a user `and` / `or` does not change `&&` / `||`", () => {
  const src =
    "let and = (a: number) => a\n" +
    "let or = (a: number) => a\n" +
    "let r = true && false\n" +
    "let s = false || true";
  expect(compileAndEval(src, "r")).toBe(false);
  expect(compileAndEval(src, "s")).toBe(true);
});

test("an exported `add` works and its `+` is the prelude's", () => {
  const js = compileJs("export let add = (x: number, y: number) => x + y", { runtime: true });
  expect(js).toContain("export const add");
  expect(js).not.toMatch(/=> add\(/);
  const src = "let add = (x: number, y: number) => x + y\nlet r = add(2, 3)";
  expect(compileAndEval(src, "r")).toBe(5);
});

test("operator sections resolve to the prelude as well", () => {
  const src =
    "let add = (x: number) => (y: number) => x * 100 + y\nlet inc = (+ 1)\nlet r = inc(4)";
  expect(compileAndEval(src, "r")).toBe(5);
});

test("JS backend names the prelude helper through an alias when the module shadows it", () => {
  const js = compileJs("let mod = (a: number) => a\nlet m = -1 % 3", { runtime: true });
  expect(js).toContain("const _op_mod = ");
  expect(js).toContain("_op_mod(");
});

test("TS backend keeps `a + b` infix even when `add` is rebound", () => {
  const out = ts("let add = (x: number) => (y: number) => x + y");
  expect(out).toContain("(x + y)");
  expect(out).not.toContain("add(x, y)");
});

test("TS backend imports the runtime helper under the alias when shadowed", () => {
  const out = ts("let mod = (a: number) => a\nlet m = -1 % 3");
  expect(out).toContain("mod as _op_mod");
  expect(out).toContain("_op_mod(");
});
