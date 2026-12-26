// The host API of the compiler: options, suggestions and `formatError`.
// `lowering.spec.mochi` covers the JS itself.
import { expect, test } from "bun:test";
import { compile, compileTargets } from "@mochi-lang/compiler";
import { formatError } from "@mochi-lang/compiler/errors";
import { isErr, unwrapErr, unwrapOk } from "@onrails/result";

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
});

test("host directives emit first in JS and TS; use open stays Mochi-only", () => {
  const src = '// header\n"use client"\n"use open"\n\nexport let value = browserGlobal\n';
  const out = unwrapOk(compileTargets(src, { runtime: false }));
  expect(out.js).toBe('"use client";\nexport const value = browserGlobal;\n');
  expect(out.ts.startsWith('"use client";\n')).toBe(true);
  expect(out.js).not.toContain("use open");
});

test("ordinary compile uses bootstrap optional projections", () => {
  const out = unwrapOk(compile("type Props = { id?: string }\nlet getId = (p: Props) => p.id"));
  expect(out).toContain('_tag: "Some"');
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
