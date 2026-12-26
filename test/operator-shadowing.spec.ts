// The parts of ADR 0161 that need a host: helpers that the caller supplies,
// compile options, and editor navigation. `operator-shadowing.spec.mochi`
// covers the values and the emitted code.
import { expect, test } from "bun:test";
import { compileSyncWith } from "@mochi-lang/compiler/compile/sync";
import { compileAndEval, compileJs } from "@mochi-lang/test-support";
import { unwrapErr, unwrapOk } from "@onrails/result";

type EvalOpts = { runtime: boolean };

const evalWith = (src: string, ret: string, opts: EvalOpts, globals: object = {}) => {
  const js = compileJs(src, { stripImports: true, runtime: opts.runtime });
  return new Function(...Object.keys(globals), `${js}\nreturn ${ret};`)(...Object.values(globals));
};

test("with `runtime: false` an unrelated param named `mod` keeps the caller's helper", () => {
  const src = "let identity = mod => mod\nlet r = 9 % 4";
  const mod = (a: number, b: number) => ((a % b) + b) % b;
  expect(evalWith(src, "r", { runtime: false }, { mod })).toBe(1);
});

test("go-to-definition on an operator reaches the prelude, not a user binding", async () => {
  const { definitionAt } = await import("@mochi-lang/dx/nav");
  const plain = "let n = 1 + 2";
  const def = definitionAt(plain, plain.indexOf("+"));
  expect(def).not.toBeNull();
  const shadowed = "let add = (x: number) => x\nlet n = 1 + 2";
  const def2 = definitionAt(shadowed, shadowed.indexOf("+"));
  expect(def2).not.toBeNull();
  expect(def2?.span.start).toBe(def?.span.start);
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
