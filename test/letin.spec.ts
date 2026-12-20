// `let x = value in body` — local bindings as an expression. Guards the whole
// slice: parse+infer (with let-polymorphism), codegen runtime behavior, and
// formatter round-trip.
import { expect, test } from "bun:test";
import { compile } from "@mochi/compiler";
import { inferTypesSyncWith } from "@mochi/compiler/compile/sync";
import { defaultOptions } from "@mochi/compiler/extensions";
import { format } from "@mochi/dx/format";
import { compileJs, typeOf } from "@mochi/test-support";
import { match } from "@onrails/pattern";
import { isErr, unwrapOk } from "@onrails/result";

// Closed-world: every name must resolve (the prelude supplies add/sub/eq).
const typechecks = (src: string): boolean =>
  !isErr(inferTypesSyncWith(src, { ...defaultOptions, open: false }));
const run = (src: string): unknown => {
  const js = compileJs(src, { stripImports: true, runtime: true });
  return new Function("match", `${js}\nreturn r;`)(match);
};

test("binds a local and uses it in the body", () => {
  expect(typeOf("let r = let x = add(1, 2) in add(x, x)", "r", { open: false })).toBe("number");
});

test("evaluates to the body with the binding in scope", () => {
  expect(run("let r = let x = add(1, 2) in add(x, x)")).toBe(6);
});

test("nested let-in chains and shadows correctly", () => {
  expect(run("let r = let x = 1 in let y = add(x, 10) in add(x, y)")).toBe(12);
});

test("the bound value is generalized (let-polymorphism)", () => {
  // `id` is used at two different types inside the body — only sound if the
  // local binding generalizes, exactly like a top-level `let`.
  const src = "let r = let id = x => x in { a: id(1), b: id(id) }";
  expect(typechecks(src)).toBe(true);
});

test("the value sees the OUTER scope, not the binding itself (non-recursive)", () => {
  // The `x` in the value resolves to the top-level `x` (100), not to the local
  // being defined — proving let-in is non-recursive. A recursive binding would
  // reference an uninitialized self here.
  expect(run("let x = 100\nlet r = let x = add(x, 1) in x")).toBe(101);
});

test("a chain under a lambda emits sequential consts, not nested IIFEs", () => {
  const js = unwrapOk(compile("let f = n => let a = add(n, 1) in let b = add(a, 2) in add(a, b)"));
  expect(js).toContain("const a = (n + 1); const b = (a + 2);");
  expect(js).not.toContain("((a) =>");
});

test("a re-bind that shadows a lambda parameter still reads the parameter", () => {
  // Emitting `const x = add(x, 1)` here would read the const in its own
  // initializer (TDZ). The chain has to stop and fall back to the IIFE form.
  expect(run("let f = x => let x = add(x, 1) in x\nlet r = f(41)")).toBe(42);
});

test("a re-bind that shadows an earlier link still reads the earlier value", () => {
  expect(run("let f = _ => let x = 1 in let x = add(x, 10) in x\nlet r = f(0)")).toBe(11);
});

test("a self-referential local lambda emits as a const arrow", () => {
  const js = unwrapOk(compile("let f = n => let go = j => go(add(j, n)) in go(0)", { open: true }));
  expect(js).toContain("const go =");
  expect(js).not.toContain("((go) =>");
});

test("a lambda-valued local let can recurse without leaving its enclosing function", () => {
  const src =
    "let count = n => let go = k => eq(k, 0) ? 0 : add(1, go(sub(k, 1))) in go(n)\nlet r = count(4)";
  expect(run(src)).toBe(4);
  expect(typechecks(src)).toBe(true);
});

test("adjacent lambda-valued local lets are mutually recursive", () => {
  const src =
    "let parity = n => let even = k => eq(k, 0) ? true : odd(sub(k, 1)) in let odd = k => eq(k, 0) ? false : even(sub(k, 1)) in even(n)\nlet r = parity(7)";
  expect(run(src)).toBe(false);
  expect(typechecks(src)).toBe(true);
});

test("a repeated local lambda name starts a new group (ADR 0197)", () => {
  // `g` cannot see the `h` past the repeated `g`, as in lift and the JS output.
  const cross =
    "let f = n => let g = a => add(h(a), 1) in let k = a => a in let g = a => k(a) in let h = a => a in g(n)\nlet r = f(1)";
  expect(typechecks(cross)).toBe(false);
  // Each group still sees its earlier groups.
  const later =
    "let f = n => let g = a => add(a, 1) in let k = a => g(a) in let g = a => mul(k(a), 2) in g(n)\nlet r = f(1)";
  expect(run(later)).toBe(4);
  expect(typechecks(later)).toBe(true);
});

test("a non-lambda shadow-rebind still reads the outer local binding", () => {
  expect(run("let f = _ => let x = 1 in let x = add(x, 10) in x\nlet r = f(0)")).toBe(11);
});

test("a later local never captures a name that an earlier value means outside", () => {
  // `f` and `y` mean the top-level `x`: the local `x` after them must not
  // join their `const` block, with or without a lambda group before it.
  const outer = (body: string) => run(`let x = 10\nlet f = n => ${body}\nlet r = f(1)`);
  expect(outer("let f = m => m + x in let x = 20 in f(n)")).toBe(11);
  expect(outer("let a = m => m in let f = m => a(m) + x in let x = 20 in f(n)")).toBe(11);
  expect(outer("let y = x + n in let x = 20 in y")).toBe(11);
  expect(
    run("let x = 10\nlet r = (let a = m => m in let f = m => a(m) + x in let x = 20 in f(1))"),
  ).toBe(11);
});

test("round-trips through the formatter", () => {
  expect(unwrapOk(format("let r=let  x=add(1,2)in add(x,x)"))).toBe(
    "let r = let x = 1 + 2 in x + x\n",
  );
});
