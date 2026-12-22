// A binding named like an operator's prelude function (`add`, `sub`, `eq`, …)
// must not capture the operator: `a + b` is the prelude's `add`, whatever the
// module binds (ADR 0161). A written `add(a, b)` is still the user's.
import { expect, test } from "bun:test";
import { codegenTs } from "@mochi/compiler";
import { compileSyncWith } from "@mochi/compiler/compile/sync";
import { compileAndEval, compileJs, typeOf } from "@mochi/test-support";
import { unwrapErr, unwrapOk } from "@onrails/result";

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

test("a composite-key map literal is not captured by a user `eq`", () => {
  const src =
    "let eq = 0\nlet m = #{ { id: 1 }: 1, { id: 2 }: 2, { id: 1 }: 3 }\nlet r = Map.size(m) + eq";
  expect(compileAndEval(src, "r")).toBe(2);
  expect(ts(src)).toContain("_Map_fromEntries as _op__Map_fromEntries");
});

test("an operator helper is not captured by a binding it reaches", () => {
  // `==` inlines `eq`, which calls `_keyOf`.
  expect(compileAndEval("let _keyOf = 0\nlet r = { a: 1 } == { a: 1 }", "r")).toBe(true);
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

// --- operator aliases are immune to user names and runtime internals ----------

type EvalOpts = { runtime: boolean };

const evalWith = (src: string, ret: string, opts: EvalOpts, globals: object = {}) => {
  const js = compileJs(src, { stripImports: true, runtime: opts.runtime });
  return new Function(...Object.keys(globals), `${js}\nreturn ${ret};`)(...Object.values(globals));
};

test("a parameter named like the alias does not capture it", () => {
  const src = "let mod = 0\nlet f = (_op_mod: number) => 5 % 3\nlet r = f(1)";
  expect(compileAndEval(src, "r")).toBe(2);
});

test("an alias keeps working when the user binds every name around it", () => {
  const src =
    "let mod = 0\nlet _op_mod = 1\nlet _op_mod_2 = 2\nlet r = 9 % 4 + _op_mod + _op_mod_2";
  expect(compileAndEval(src, "r")).toBe(4);
});

test("structural == of Map keys survives a user `eq`", () => {
  const src = "let eq = 0\nlet r = #{ { id: 1 }: 1 } == #{ { id: 1 }: 1 }";
  expect(compileAndEval(src, "r")).toBe(true);
});

test("a source binding named `_op_add` is a source binding", () => {
  const src = "let add = 1\nlet _op_add = 7\nlet r = _op_add + 2\nlet s = add";
  expect(compileAndEval(src, "r")).toBe(9);
  expect(compileAndEval(src, "s")).toBe(1);
  const js = compileJs(src, { runtime: true });
  expect(js.match(/const _op_add\b/g)?.length).toBe(1);
  expect(ts(src)).not.toContain("add as _op_add");
});

test("an alias does not depend on runtime names the user binds", () => {
  const src = "let _curry = 0\nlet mod = 0\nlet r = 9 % 4";
  expect(compileAndEval(src, "r")).toBe(1);
});

test("with `runtime: false` an unrelated param named `mod` keeps the caller's helper", () => {
  const src = "let identity = mod => mod\nlet r = 9 % 4";
  const mod = (a: number, b: number) => ((a % b) + b) % b;
  expect(evalWith(src, "r", { runtime: false }, { mod })).toBe(1);
});

test("go-to-definition on an operator reaches the prelude, not a user binding", async () => {
  const { definitionAt } = await import("@mochi/dx/nav");
  const plain = "let n = 1 + 2";
  const def = definitionAt(plain, plain.indexOf("+"));
  expect(def).not.toBeNull();
  const shadowed = "let add = (x: number) => x\nlet n = 1 + 2";
  const def2 = definitionAt(shadowed, shadowed.indexOf("+"));
  expect(def2).not.toBeNull();
  expect(def2?.span.start).toBe(def?.span.start);
});

test("TS backend imports an alias that no source name can capture", () => {
  const out = ts("let mod = 0\nlet f = (_op_mod: number) => 5 % 3");
  expect(out).toContain("mod as _op_mod_2");
  expect(out).toContain("_op_mod_2(5, 3)");
});

test("JS alias defines its helper's dependencies itself, even for structural eq", () => {
  const js = compileJs("let eq = 0\nlet r = #{ { id: 1 }: 1 } == #{ { id: 1 }: 1 }", {
    runtime: true,
  });
  expect(js).toMatch(/const _op_eq = \(\(\) => \{[\s\S]*const _keyOf[\s\S]*return eq;/);
});

test("an alias never takes the name of a free host global the module reads", () => {
  const src = "let mod = 0\nlet n = 9 % 4\nlet x = _op_mod";
  expect(evalWith(src, "[n, x]", { runtime: true }, { _op_mod: 42 })).toEqual([1, 42]);
});

test("with `runtime: false` only a set literal that calls the helper collides with its name", () => {
  const compileSet = (members: string) =>
    compileSyncWith(`let _Set_fromArray = 0\nlet x = 1\nlet s = #{${members}}`, {
      open: false,
      runtime: false,
      docs: true,
      moduleExt: ".js",
      strictEntry: false,
    });
  expect(unwrapOk(compileSet("x"))).toContain("new Set([x])");
  expect(unwrapErr(compileSet("(x, 2)"))[0]?.message).toContain("`_Set_fromArray` hides");
});

test("with `runtime: false` a top-level binding that hides an operator's helper is an error", () => {
  const src = "let mod = 0\nlet n = 9 % 4";
  const r = compileSyncWith(src, {
    open: true,
    runtime: false,
    docs: true,
    moduleExt: ".js",
    strictEntry: false,
  });
  expect(unwrapErr(r)[0]?.message).toContain("`mod` hides the prelude helper");
  // No operator on the helper, or the runtime inlined: nothing to reject.
  expect(
    evalWith(
      "let mod = 0\nlet n = 9 + 4",
      "n",
      { runtime: false },
      { add: (a: number, b: number) => a + b },
    ),
  ).toBe(13);
  expect(compileAndEval(src, "n")).toBe(1);
});
