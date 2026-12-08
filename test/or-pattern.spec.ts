// Or-patterns `| A | B => body` — one arm, several alternative patterns. The
// alternatives must bind the SAME names at the SAME structural position, and
// each name's type unifies across alts (so one body/handler serves all). See
// ADR 0022.

import { expect, test } from "bun:test";
import { compile } from "@mochi/compiler";
import { format } from "@mochi/dx/format";
import { compileJs } from "@mochi/test-support";
import { match } from "@onrails/pattern";
import { isErr, unwrapErr, unwrapOk } from "@onrails/result";

const run = (src: string): unknown => {
  const js = compileJs(src, { stripImports: true, runtime: true });
  return new Function("match", `${js}\nreturn r;`)(match);
};

const errMsg = (src: string): string => unwrapErr(compile(src))[0]!.message;

// --- runtime + codegen ------------------------------------------------------

test("string-literal alternatives dispatch to one body", () => {
  const src =
    'let kind = t => switch t { | "let" | "const" | "var" => "kw" | _ => "id" }\n' +
    'let r = kind("const")';
  expect(run(src)).toBe("kw");
});

test("number-literal alternatives", () => {
  const src = "let small = n => switch n { | 1 | 2 | 3 => true | _ => false }\nlet r = small(2)";
  expect(run(src)).toBe(true);
});

test("nullary constructor alternatives", () => {
  const src =
    "type C = | Red | Green | Blue | Black\n" +
    'let name = c => switch c { | Red | Green | Blue => "primary" | Black => "ink" }\n' +
    "let r = name(Green)";
  expect(run(src)).toBe("primary");
});

test("constructor alternatives bind operands consistently", () => {
  const src =
    "type E = | Add(number, number) | Sub(number, number) | Lit(number)\n" +
    "let ev = e => switch e { | Add(l, r) | Sub(l, r) => add(l, r) | Lit(n) => n }\n" +
    "let r = ev(Sub(4, 5))";
  expect(run(src)).toBe(9);
});

test("or-pattern arm emits a `||` of the alternatives", () => {
  const js = unwrapOk(compile('let f = t => switch t { | "a" | "b" => 1 | _ => 0 }'));
  expect(js).toContain("||");
});

test("guard on an or-pattern arm runs after the structural test", () => {
  const src =
    "type E = | Add(number, number) | Sub(number, number) | Lit(number)\n" +
    "let ev = e => switch e { | Add(l, r) | Sub(l, r) when gt(l, 0) => add(l, r) | _ => 0 }\n" +
    "let r = ev(Add(3, 4))";
  expect(run(src)).toBe(7);
});

// --- exhaustiveness ---------------------------------------------------------

test("both booleans in one or-pattern arm is total", () => {
  expect(isErr(compile("let f = b => switch b { | true | false => 1 }"))).toBe(false);
});

test("an or-pattern covering every constructor is total", () => {
  const src = "type C = | Red | Green | Blue\nlet f = c => switch c { | Red | Green | Blue => 1 }";
  expect(isErr(compile(src))).toBe(false);
});

test("an or-pattern missing a constructor is still non-exhaustive", () => {
  const src = "type C = | Red | Green | Blue\nlet f = c => switch c { | Red | Green => 1 }";
  expect(errMsg(src)).toContain("non-exhaustive");
});

// --- guards and per-alternative binders (#219) ------------------------------

const EV = "type Ev = | Click(x: number, y: number) | Key(code: number)\n";

test("a guard applies to every alternative, not only the last", () => {
  const src =
    EV +
    "let f = e => switch e { | Click(x, _) | Key(x) when x > 100 => 2 | _ => 0 }\n" +
    "let a = f(Click(1, 0))\nlet b = f(Click(500, 0))\nlet c = f(Key(5))\nlet d = f(Key(500))";
  const out = (n: string) =>
    new Function("match", `${compileJs(src, { stripImports: true, runtime: true })}\nreturn ${n};`)(
      match,
    );
  expect([out("a"), out("b"), out("c"), out("d")]).toEqual([0, 2, 0, 2]);
});

test("each alternative binds from its own constructor's field", () => {
  const src =
    EV +
    "let code = e => switch e { | Click(x, _) | Key(x) => x }\n" +
    "let r = [code(Click(7, 0)), code(Key(9))]";
  expect(run(src)).toEqual([7, 9]);
});

test("an alternative whose guard fails falls through to the next alternative's arm", () => {
  const src =
    EV +
    "let f = e => switch e { | Click(x, _) | Key(x) when x > 100 => 1 | Key(x) => 2 | _ => 3 }\n" +
    "let r = [f(Key(500)), f(Key(5)), f(Click(1, 0))]";
  expect(run(src)).toEqual([1, 2, 3]);
});

test("a guarded or-pattern arm with matching field names still guards both", () => {
  const src =
    "type S = | A(n: number) | B(n: number)\n" +
    "let f = s => switch s { | A(n) | B(n) when n > 1 => true | _ => false }\n" +
    "let r = [f(A(1)), f(A(2)), f(B(1)), f(B(2))]";
  expect(run(src)).toEqual([false, true, false, true]);
});

// --- binder + type rules ----------------------------------------------------

test("alternatives binding different names is rejected", () => {
  const src =
    "type E = | Add(number, number) | Sub(number, number)\n" +
    "let f = e => switch e { | Add(l, r) | Sub(a, b) => 0 }";
  expect(errMsg(src)).toContain("same name");
});

test("alternatives binding a name at differing positions is rejected", () => {
  const src =
    "type E = | Add(number, number) | Sub(number, number)\n" +
    "let f = e => switch e { | Add(l, r) | Sub(r, l) => 0 }";
  expect(errMsg(src)).toContain("position");
});

test("alternatives whose types don't unify is rejected", () => {
  expect(isErr(compile('let f = x => switch x { | 1 | "a" => 0 | _ => 1 }'))).toBe(true);
});

test("a catch-all alternative is rejected", () => {
  const src = 'let f = t => switch t { | "a" | _ => 1 | "b" => 2 }';
  expect(errMsg(src)).toContain("catch-all");
});

test("an array/list pattern as an alternative is rejected", () => {
  const src = "let f = xs => switch xs { | [] | [_] => 0 | _ => 1 }";
  expect(isErr(compile(src))).toBe(true);
});

// --- formatter --------------------------------------------------------------

test("formatter round-trips an or-pattern arm", () => {
  const src = "let f = c => switch c {\n| Red | Green => 1\n| _ => 0\n}\n";
  const once = unwrapOk(format(src));
  expect(once).toContain("| Red | Green =>");
  expect(unwrapOk(format(once))).toBe(once);
});

test("alternatives that bind through nested arrays are checked position by position", () => {
  const src =
    "type W = | Wrap([number])\n" +
    "let f = w => switch w { | Wrap([0, a]) | Wrap([b, 0]) => a | _ => 0 }";
  expect(isErr(compile(src))).toBe(true);
  const ok =
    "type W = | Wrap([number])\n" +
    "let f = w => switch w { | Wrap([a, 0]) | Wrap([a, 1]) => a | _ => 0 }\n" +
    "let r = f(Wrap([7, 1]))";
  expect(run(ok)).toBe(7);
});
