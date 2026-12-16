import { expect, test } from "bun:test";
import { compile, compileTargets } from "@mochi/compiler";
import { formatError } from "@mochi/compiler/errors";
import { compileJs } from "@mochi/test-support";
import { isErr, unwrapErr, unwrapOk } from "@onrails/result";

// These assert pure lowering, so compile prelude-free (runtime off); the
// standalone prelude-inlining path is covered separately below.
const js = (src: string) => compileJs(src);

test("compile is strict by default and suggests a close binding", () => {
  const r = compile("let count = 1\nlet n = coun");
  expect(isErr(r)).toBe(true);
  if (!isErr(r)) return;
  expect(r.error[0]!.message).toContain("unbound variable 'coun'");
  expect(r.error[0]!.suggestions?.[0]?.replaceWith).toBe("count");
});

test("open mode keeps help when a binder does not cover the use", () => {
  const r = compile("let go = () => {\n  let n = 1 in f(n);\n  g(n)\n}", { open: true });
  expect(isErr(r)).toBe(true);
  if (!isErr(r)) return;
  expect(r.error[0]!.message).toBe("'n' is not in scope here");
  expect(r.error[0]!.help).toContain("bound elsewhere");
  expect(r.error[0]!.suggestions).toBeUndefined();
});

test("open-world inference requires an explicit flag or file directive", () => {
  expect(isErr(compile("let value = browserGlobal"))).toBe(true);
  expect(isErr(compile("let value = browserGlobal", { open: true }))).toBe(false);
  expect(isErr(compile("// @mochi open\nlet value = browserGlobal"))).toBe(true);
  expect(isErr(compile('"use open"\nlet value = browserGlobal'))).toBe(false);
  expect(js('"use open"\nlet value = browserGlobal')).toBe("const value = browserGlobal;\n");
});

// ADR 0160: a leading string that stands alone is a directive. Host ones emit
// first, ahead of every import, where bundlers look; `"use open"` never emits.
test("host directives emit first in JS and TS; use open stays Mochi-only", () => {
  const src = '// header\n"use client"\n"use open"\n\nexport let value = browserGlobal\n';
  const out = unwrapOk(compileTargets(src, { runtime: false }));
  expect(out.js).toBe('"use client";\nexport const value = browserGlobal;\n');
  expect(out.ts.startsWith('"use client";\n')).toBe(true);
  expect(out.js).not.toContain("use open");
  expect(js('"use client"\n"use server"\nlet x = 1')).toBe(
    '"use client";\n"use server";\nconst x = 1;\n',
  );
});

test("a leading string that continues an expression is not a directive", () => {
  expect(js('"use client"->log()')).toBe('log("use client");\n');
  expect(isErr(compile('"use open"\n(browserGlobal)'))).toBe(true);
});

test("a directive may precede any statement opener", () => {
  const bodies = [
    "[1]->ignore()",
    "{ a: 1 }->ignore()",
    "#{}->ignore()",
    "!true->ignore()",
    '@tag("kind")\ntype Choice = Yes | No',
  ];
  for (const body of bodies) {
    expect(js(`"use client"\n${body}`).startsWith('"use client";\n')).toBe(true);
  }
});

test("use open past the prologue does not open the file", () => {
  const msgs = unwrapErr(
    compile('"use client"\n"use open"->log()\nexport let v = browserGlobal'),
  ).map((e) => e.message);
  expect(msgs).toContain("unbound variable 'browserGlobal'");
});

test("a string with a line break is never a directive", () => {
  for (const lit of ['"custom  \nvalue"', '"a\\nb"', '"custom\rvalue"']) {
    const msgs = unwrapErr(compile(`${lit}\nlet x = 1`)).map((e) => e.message);
    expect(msgs[0]).toContain("with ()");
  }
});

test("pipeline desugars to nested calls", () => {
  expect(js("let result = 5 |> double |> inc")).toBe("const result = inc(double(5));\n");
});

test("call with args", () => {
  expect(js("let x = add(1, 2)")).toBe("const x = (1 + 2);\n");
});

test("pipe into call keeps existing args, injects piped value", () => {
  expect(js("let y = 3 |> f |> g(9)")).toBe("const y = g(9)(f(3));\n");
});

test("multiple lets", () => {
  expect(js("let a = 1\nlet b = a |> inc")).toBe("const a = 1;\nconst b = inc(a);\n");
});

test("single-param lambda", () => {
  expect(js("let inc = x => add(x, 1)")).toBe("const inc = (x) => (x + 1);\n");
});

test("multi-param lambda", () => {
  // Arity ≥ 2 lowers to a `_curry`-wrapped flat function (CRITIQUE §4.4) over
  // a raw twin that saturated calls reach directly (ADR 0149).
  expect(js("export let add = (a, b) => plus(a, b)")).toBe(
    "const add$ = (a, b) => plus(a, b);\nexport const add = _curry(2, add$);\n",
  );
});

test("a private function only called saturated drops its curry wrapper", () => {
  // Nothing names the public binding, so only the raw twin is emitted.
  expect(js("let add = (a, b) => plus(a, b)\nlet use = x => add(x, 1)")).not.toContain(
    "_curry(2, add$)",
  );
  // With no wrapper left the module needs no `_curry` helper either.
  expect(js("let add = (a, b) => plus(a, b)\nlet use = x => add(x, 1)")).not.toContain("_curry");
  // A value use, a partial call or an export keeps it.
  expect(js("let add = (a, b) => plus(a, b)\nlet use = x => add(x)")).toContain("_curry(2, add$)");
  expect(js("let add = (a, b) => plus(a, b)\nlet use = map(add)")).toContain("_curry(2, add$)");
});

test("arrow binds looser than pipe: x => x |> f", () => {
  expect(js("let f = x => x |> inc")).toBe("const f = (x) => inc(x);\n");
});

test("lambda piped and immediately applied", () => {
  expect(js("let y = 5 |> (x => double(x))")).toBe("const y = ((x) => double(x))(5);\n");
});

// ---- variants + pattern matching ----

test("variant decl → constructor factories (plain JS, no type annotations)", () => {
  expect(
    js("type Shape = | Circle(float) | Rect(float, float)\nlet c = Circle\nlet r = Rect"),
  ).toBe(
    [
      `const Circle = (_0) => ({ _tag: "Circle", _0 });`,
      // Multi-field ctors curry too, so partial application works (§4.4).
      `const Rect = _curry(2, (_0, _1) => ({ _tag: "Rect", _0, _1 }));`,
      "const c = Circle;",
      "const r = Rect;",
      "",
    ].join("\n"),
  );
});

test("type-only local variant emits no runtime factories", () => {
  expect(js("type Color = | Red | Green")).toBe("\n");
});

test("nullary constructor → value, not function", () => {
  expect(js("type Color = | Red | Green\nlet r = Red")).toBe(
    [`const Red = { _tag: "Red" };`, "const r = Red;", ""].join("\n"),
  );
});

test("pattern-only local ctors omit factories", () => {
  const out = js(
    "type Color = | Red | Green\nlet name = c => switch c { | Red => 0 | Green => 1 }",
  );
  expect(out).not.toContain("const Red");
  expect(out).not.toContain("const Green");
  expect(out).toContain(`switch ($match._tag) { case "Red":`);
});

test("exported variant keeps unused ctor factories", () => {
  expect(js("export type Color = | Red | Green")).toBe(
    [`export const Red = { _tag: "Red" };`, `export const Green = { _tag: "Green" };`, ""].join(
      "\n",
    ),
  );
});

test("unused payload ctors do not seed _curry", () => {
  const out = js("type Shape = | Circle(float) | Rect(float, float)\nlet c = Circle");
  expect(out).toContain("const Circle");
  expect(out).not.toContain("const Rect");
  expect(out).not.toContain("_curry");
});

test("exhaustive function-tail switch → scoped cases and returns (ADR 0147)", () => {
  const out = js(
    "type Shape = | Circle(float) | Rect(float, float)\n" +
      "let area = shape => switch shape { | Circle(r) => square(r) | Rect(w, h) => mul(w, h) }",
  );
  expect(out).not.toContain("@onrails/pattern");
  expect(out).toContain(`const area = (shape) => { const $match = shape; switch ($match._tag)`);
  expect(out).toContain(`case "Circle": { const { _0: r } = $match;  return square(r); }`);
  expect(out).toContain(`case "Rect": { const { _0: w, _1: h } = $match;  return (w * h); }`);
  expect(out).toContain(`default: { throw new Error("non-exhaustive match"); }`);
});

test("wildcard function-tail arm → the switch default", () => {
  const out = js(
    "type Shape = | Circle(float) | Rect(float, float)\n" +
      "let name = shape => switch shape { | Circle(r) => circle | _ => other }",
  );
  expect(out).toContain(`case "Circle": { const { _0: r } = $match;  return circle; }`);
  expect(out).toContain(`default: {  return other; }`);
});

test("non-exhaustive switch is a compile error naming the missing ctor", () => {
  const r = compile(
    "type Shape = | Circle(float) | Rect(float, float)\n" +
      "let area = shape => switch shape { | Circle(r) => square(r) }",
  );
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)).toEqual([
    {
      kind: "check",
      message: "non-exhaustive switch on 'Shape': missing Rect",
      span: { start: 70, end: 111 },
    },
  ]);
});

test("unknown constructor in a pattern is a compile error", () => {
  const r = compile(
    "type Shape = | Circle(float)\n" +
      "let f = shape => switch shape { | Circle(r) => r | Square(s) => s }",
  );
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)[0]!.message).toContain("unknown constructor 'Square'");
});

test("constructor arity mismatch is a compile error", () => {
  const r = compile(
    "type Shape = | Rect(float, float)\n" + "let f = shape => switch shape { | Rect(w) => w }",
  );
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)[0]!.message).toContain("expects 2 arg(s), got 1");
});

// ---- records + field access ----

test("record literal", () => {
  expect(js("let p = { x: 1, y: 2 }")).toBe("const p = { x: 1, y: 2 };\n");
});

test("empty record", () => {
  expect(js("let e = {}")).toBe("const e = {};\n");
});

test("field access", () => {
  expect(js("let getX = p => p.x")).toBe("const getX = (p) => p.x;\n");
});

test("chained field access", () => {
  expect(js("let deep = p => p.a.b.c")).toBe("const deep = (p) => p.a.b.c;\n");
});

test("field access on a record literal is parenthesized", () => {
  expect(js("let v = { x: 1 }.x")).toBe("const v = ({ x: 1 }).x;\n");
});

test("ordinary compile uses bootstrap optional projections", () => {
  const out = unwrapOk(compile("type Props = { id?: string }\nlet getId = (p: Props) => p.id"));
  expect(out).toContain('_tag: "Some"');
});

test("record as arrow body is parenthesized (else JS parses a block)", () => {
  expect(js("let mk = x => { v: x }")).toBe("const mk = (x) => ({ v: x });\n");
});

test("record value can be piped, field feeds a call", () => {
  expect(js("let n = { p: point } |> render")).toBe("const n = render({ p: point });\n");
  expect(js("let d = dist(a.x, b.y)")).toBe("const d = dist(a.x, b.y);\n");
});

test("nested record + field, method-style call on a field", () => {
  expect(js("let r = { origin: { x: 0, y: 0 } }")).toBe("const r = { origin: { x: 0, y: 0 } };\n");
  expect(js("let c = obj.method(1, 2)")).toBe("const c = obj.method(1, 2);\n");
});

test("line comments are ignored", () => {
  expect(js("// header\nlet x = 1 // trailing\nlet y = x")).toBe("const x = 1;\nconst y = x;\n");
});

// ---- type inference is wired into compile ----

test("prelude-typed misuse is a compile-time type error", () => {
  // add : number -> number -> number, but given a record
  const r = compile("let bad = add(1, { x: 2 })");
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)[0]!.kind).toBe("type");
});

test("field access on a non-record is a type error", () => {
  const r = compile("let bad = pi.x"); // pi : number
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)[0]!.kind).toBe("type");
});

test("well-typed prelude arithmetic compiles", () => {
  expect(js("let n = add(mul(2, 3), 4)")).toBe("const n = ((2 * 3) + 4);\n");
});

// ---- errors carry source spans ----

test("type error carries the offending expression's span", () => {
  const r = compile("let bad = add(1, { x: 2 })");
  expect(isErr(r)).toBe(true);
  // the record argument starts at offset 17
  expect(unwrapErr(r)[0]!.span).toEqual({ start: 17, end: 25 });
});

test("parse error carries the offending token's span", () => {
  const r = compile("let = 5");
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)[0]!.span).toEqual({ start: 4, end: 5 });
});

test("formatError renders line:col when given the source", () => {
  const src = "let a = 1\nlet b = pi.x"; // pi : number, field access on line 2
  const r = compile(src);
  expect(isErr(r)).toBe(true);
  expect(formatError(unwrapErr(r)[0]!, src)).toStartWith("TypeError at 2:9: cannot unify number");
});

test("formatError falls back to raw offset without source", () => {
  const r = compile("let x = ^");
  expect(isErr(r)).toBe(true);
  expect(formatError(unwrapErr(r)[0]!)).toBe("LexError at 8: unexpected char '^'");
});

test("lex error is a value, not a throw", () => {
  const r = compile("let x = ^");
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)).toEqual([
    {
      kind: "lex",
      message: "unexpected char '^'",
      span: { start: 8, end: 9 },
    },
  ]);
});

test("parse error is a value, not a throw", () => {
  const r = compile("let = 5");
  expect(isErr(r)).toBe(true);
  expect(unwrapErr(r)[0]!.kind).toBe("parse");
});

test("a negative number literal lexes and emits as a signed value", () => {
  expect(js("let x = -3")).toBe("const x = -3;\n");
});

test("a negative literal works as a match pattern", () => {
  expect(js("let f = n => switch n { | -1 => 0 | _ => n }")).toContain("_v === -1\n    ? (0)");
});

test("a float literal keeps its form (no int coercion) in the output", () => {
  expect(js("let pi = 3.0")).toBe("const pi = 3.0;\n");
});

// ---- standalone output: prelude inlining (runtime on, the default) --------

test("standalone output inlines only the prelude builtins used", () => {
  const out = unwrapOk(compile("let n = max(min(2, 3), 4)"));
  expect(out).toContain("const max = _curry(2, (a, b) => Math.max(a, b));");
  expect(out).toContain("const min = _curry(2, (a, b) => Math.min(a, b));");
  expect(out).toContain("const _curry ="); // pulled in as a dep of max/min
  expect(out).not.toContain("const sub"); // unused builtin not inlined
  expect(out).toContain("const n = max(min(2, 3), 4);");
});

test("standalone output drops the helpers of operators it emits natively (ADR 0171)", () => {
  const out = unwrapOk(compile("let n = add(mul(2, 3), 4)"));
  expect(out).toBe("const n = ((2 * 3) + 4);\n");
});

test("standalone output runs without any externally supplied prelude", () => {
  const out = unwrapOk(compile("let n = add(mul(2, 3), 4)"));
  const n = new Function(`${out}\nreturn n;`)();
  expect(n).toBe(10);
});

test("a user binding shadowing a builtin is not inlined (no duplicate const)", () => {
  // `hypot` is a prelude builtin; defining it locally must suppress the inline.
  const out = unwrapOk(compile("let hypot = 1\nlet r = max(hypot, 2)"));
  expect(out).not.toContain("Math.hypot");
  expect(out).toContain("const max ="); // max still inlined
  const r = new Function(`${out}\nreturn r;`)();
  expect(r).toBe(2);
});
