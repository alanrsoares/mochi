import { expect, test } from "bun:test";
import {
  diagnostics,
  documentDiagnostics,
  moduleDiagnostics,
  unusedBindingDiagnostics,
} from "@mochi-lang/dx/diagnostics";
import { memRead } from "@mochi-lang/test-support";

test("clean source produces no diagnostics", () => {
  expect(diagnostics("let n = add(mul(2, 3), 4)")).toEqual([]);
});

test("every check finding is published", () => {
  const src =
    "type C = | A | B\n" +
    "let f = c => switch c { | A => 1 }\n" +
    "let g = c => switch c { | B => 2 }\n";
  expect(diagnostics(src).length).toBeGreaterThanOrEqual(2);
});

test("dependency diagnostics anchor at the importing statement", async () => {
  const path = "/virtual/main.mochi";
  const src = 'import { value } from "./dep"\n';
  const result = await moduleDiagnostics(path, src, async (file) => {
    if (file === "/virtual/dep.mochi") return 'let value = add(1, "bad")\n';
    throw new Error(`unexpected read: ${file}`);
  });
  expect(result[0]?.range.start).toEqual({ line: 0, character: 0 });
  expect(result[0]?.message).toContain("module './dep' failed to compile");
});

test("imported-module semantic diagnostics anchor at the entry import", async () => {
  const path = "/virtual/main.mochi";
  const src = 'import { value } from "./dep"\n';
  const result = await moduleDiagnostics(path, src, async (file) => {
    if (file === "/virtual/dep.mochi")
      return 'import { helper } from "./leaf"\nlet value = add(helper, "bad")\n';
    if (file === "/virtual/leaf.mochi") return "let helper = 1\n";
    throw new Error(`unexpected read: ${file}`);
  });
  expect(result[0]?.range.start).toEqual({ line: 0, character: 0 });
  expect(result[0]?.message).toContain("module './dep' failed to compile");
});

test("unused locals publish warning diagnostics by binding identity", () => {
  const src = "let f = value => let value = 1 in value";
  const warnings = unusedBindingDiagnostics(src).filter((d) => d.code === "unused-local");
  expect(warnings).toEqual([
    {
      range: {
        start: { line: 0, character: 8 },
        end: { line: 0, character: 13 },
      },
      message: "unused local binding 'value'",
      severity: "warning",
      code: "unused-local",
    },
  ]);
});

const unusedTopLevel = (src: string): string[] =>
  unusedBindingDiagnostics(src)
    .filter((d) => d.code === "unused-top-level")
    .map((d) => d.message);

test("an unexported, unreferenced top-level binding warns", () => {
  expect(unusedBindingDiagnostics("let helper = x => add(x, 1)\nlet n = 1")).toEqual([
    {
      range: { start: { line: 0, character: 4 }, end: { line: 0, character: 10 } },
      message: "unused binding 'helper'",
      severity: "warning",
      code: "unused-top-level",
    },
    {
      range: { start: { line: 1, character: 4 }, end: { line: 1, character: 5 } },
      message: "unused binding 'n'",
      severity: "warning",
      code: "unused-top-level",
    },
  ]);
});

test("an exported top-level binding is public API, never unused", () => {
  expect(unusedTopLevel("export let helper = x => add(x, 1)")).toEqual([]);
});

test("a top-level binding used by another one is live", () => {
  expect(unusedTopLevel("let helper = x => add(x, 1)\nexport let n = helper(1)")).toEqual([]);
});

test("self-reference does not keep a dead recursive function alive", () => {
  expect(unusedTopLevel("let countdown = n => eq(n, 0) ? 0 : countdown(sub(n, 1))")).toEqual([
    "unused binding 'countdown'",
  ]);
});

test("underscore-prefixed top-level bindings suppress the warning", () => {
  expect(unusedTopLevel('let _entry = print("hi")')).toEqual([]);
});

test("underscore-prefixed locals intentionally suppress unused warnings", () => {
  const warnings = unusedBindingDiagnostics("let f = _ignored => 1").filter(
    (d) => d.code === "unused-local",
  );
  expect(warnings).toEqual([]);
});

test("type error maps to a 0-based range on the offending expression", () => {
  const d = diagnostics("let bad = add(1, { x: 2 })");
  expect(d).toHaveLength(1);
  // record arg spans offsets 17..25 on line 0
  expect(d[0]!.range).toEqual({
    start: { line: 0, character: 17 },
    end: { line: 0, character: 25 },
  });
  expect(d[0]!.message).toStartWith("type:");
});

test("error on a later line reports the right line and column", () => {
  const d = diagnostics("let a = 1\nlet b = pi.x"); // pi : number, field on line 1
  expect(d).toHaveLength(1);
  expect(d[0]!.range.start).toEqual({ line: 1, character: 8 });
});

// Module-graph failures surface at the entry's import statement instead of
// degrading into an "unbound variable" cascade for every imported name.
const ENTRY = "/proj/main.mochi";
const DEP = "/proj/dep.mochi";

test("each missing export surfaces at the entry's import statement, no unbound cascade", async () => {
  const entrySrc = 'import { CanvasBoard, helper } from "./dep"\nlet view = CanvasBoard(helper)';
  const diags = await moduleDiagnostics(ENTRY, entrySrc, memRead({ [DEP]: "let hidden = 1" }));
  const failed = diags.filter((d) => d.message.includes("failed to compile"));
  expect(failed.map((d) => d.message)).toEqual([
    expect.stringContaining(
      "module './dep' failed to compile: './dep' has no export 'CanvasBoard'",
    ),
    expect.stringContaining("module './dep' failed to compile: './dep' has no export 'helper'"),
  ]);
  // Anchored at the import statement on line 0, not at offset 0..1.
  expect(failed[0]!.range.start.line).toBe(0);
  expect(failed[0]!.range.end.character).toBeGreaterThan(1);
  // The imported names are NOT flagged as unbound — their module failed, they didn't.
  expect(diags.some((d) => d.message.includes("unbound variable"))).toBe(false);
});

test("a dep that fails to compile surfaces at the import that pulls it in", async () => {
  const entrySrc = 'import { x } from "./dep"\nlet y = x';
  const depSrc = "export let x = add(1, { y: 2 })"; // type error inside the dep
  const diags = await moduleDiagnostics(ENTRY, entrySrc, memRead({ [DEP]: depSrc }));
  const failed = diags.filter((d) => d.message.includes("failed to compile"));
  expect(failed).toHaveLength(1);
  expect(failed[0]!.message).toContain("module './dep' failed to compile");
  expect(failed[0]!.range.start).toEqual({ line: 0, character: 0 });
  expect(diags.some((d) => d.message.includes("unbound variable 'x'"))).toBe(false);
});

test("a module that the entry does not import itself surfaces at the import that reaches it", async () => {
  const entrySrc = 'import { ok } from "./other"\nimport { x } from "./dep"\nlet y = x + ok';
  const read = memRead({
    "/proj/other.mochi": "export let ok = 1",
    [DEP]: 'import { z } from "./deep"\nexport let x = z',
    "/proj/deep.mochi": "let pad = 1\nlet more = 2\nlet last = 3\nexport let z = nope",
  });
  const diags = await moduleDiagnostics(ENTRY, entrySrc, read);
  const deep = diags.find((d) => d.message.includes("unbound variable 'nope'"));
  expect(deep?.message).toContain("module '/proj/deep.mochi' failed to compile");
  expect(deep?.range.start).toEqual({ line: 1, character: 0 });
});

test("the fallback still flags the entry's own local typos", async () => {
  const entrySrc = 'import { x } from "./dep"\nlet y = x\nlet z = nope';
  const diags = await moduleDiagnostics(ENTRY, entrySrc, memRead({ [DEP]: "let hidden = 1" }));
  expect(diags.some((d) => d.message.includes("failed to compile"))).toBe(true);
  expect(diags.some((d) => d.message.includes("unbound variable 'nope'"))).toBe(true);
  expect(diags.some((d) => d.message.includes("unbound variable 'x'"))).toBe(false);
});

test("++ then -> is method-call grouping, not concat-first (ADR 0073)", () => {
  const src = `let gen = (c, n) => "ok"
let ctx = { x: 1 }
let s = "hi" ++ ctx->gen(1)`;
  expect(diagnostics(src)).toEqual([]);
});

test("diagnostics surface did-you-mean suggestions", () => {
  const [d] = diagnostics("let count = 1\nlet n = coun");
  expect(d?.message).toContain("help: did you mean 'count'?");
  expect(d?.suggestions?.[0]?.replaceWith).toBe("count");
});

test("a file with imports gets did-you-mean suggestions too", async () => {
  const src = 'import { v } from "./dep"\nlet total = v\nlet n = totl';
  const read = memRead({ "/dep.mochi": "export let v = 1", "/t.mochi": src });
  const [d] = await moduleDiagnostics("/t.mochi", src, read);
  expect(d?.message).toContain("help: did you mean 'total'?");
  expect(d?.suggestions).toMatchObject([
    { replaceWith: "total", range: { start: { line: 2, character: 8 } } },
  ]);
});

test("a suggestion for a dependency is no edit for its importer", async () => {
  const src = 'import { v } from "./dep"\nlet n = v';
  const read = memRead({ "/dep.mochi": "let total = 1\nexport let v = totl", "/t.mochi": src });
  const [d] = await moduleDiagnostics("/t.mochi", src, read);
  expect(d?.message).toContain("module './dep' failed to compile: unbound variable 'totl'");
  expect(d?.message).toContain("did you mean 'total'?");
  expect(d?.suggestions).toBeUndefined();
});

test("documentDiagnostics unions the graph errors and the liveness warnings", async () => {
  const src = "let dead = 1\nlet n = nope\n";
  const read = memRead({ "/t.mochi": src });
  const both = await documentDiagnostics("/t.mochi", src, read);
  expect(both.some((d) => d.message.includes("unbound variable 'nope'"))).toBe(true);
  expect(both.filter((d) => d.code === "unused-top-level").map((d) => d.message)).toEqual([
    "unused binding 'dead'",
    "unused binding 'n'",
  ]);
  expect(both).toEqual([
    ...(await moduleDiagnostics("/t.mochi", src, read)),
    ...unusedBindingDiagnostics(src, "/t.mochi"),
  ]);
});

test("documentDiagnostics on an unparsable buffer reports only the parse errors", async () => {
  const src = "let dead = (";
  const both = await documentDiagnostics("/t.mochi", src, memRead({ "/t.mochi": src }));
  expect(both.length).toBeGreaterThan(0);
  expect(both.every((d) => d.message.startsWith("parse:"))).toBe(true);
});
