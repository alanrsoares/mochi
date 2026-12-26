import { describe, expect, test } from "bun:test";
import { preludeJsDefs } from "@mochi-lang/compiler/prelude";
import { bootstrapMochiCoverage, preambleLineCount } from "../scripts/mochi-coverage";

describe("preambleLineCount", () => {
  test("returns 0 when a module has no inlined runtime preamble", () => {
    const js = 'import * as Ast from "./ast.mochi";\n\nexport const x = 1;\n';
    expect(preambleLineCount(js)).toBe(0);
  });

  test("counts inlined prelude definitions and their trailing blank line", () => {
    const def = preludeJsDefs._curry ?? "";
    expect(def.length).toBeGreaterThan(0);
    const defLines = def.split("\n").length;
    const js = `${def}\n\nexport const f = _curry(2, (a, b) => a + b);\n`;
    expect(preambleLineCount(js)).toBe(defLines + 1);
  });

  test("includes the optional @onrails/pattern header before prelude definitions", () => {
    const def = preludeJsDefs.Some ?? "";
    expect(def.length).toBeGreaterThan(0);
    const js = `import { match } from "@onrails/pattern";\n\n${def}\n\nexport const x = Some(1);\n`;
    expect(preambleLineCount(js)).toBe(2 + def.split("\n").length + 1);
  });
});

describe("bootstrapMochiCoverage", () => {
  test("excludes inlined preamble lines while keeping module lines", () => {
    const lcov = [
      "SF:packages/compiler/src/ast/sample.mochi",
      "FNF:10",
      "FNH:8",
      "DA:1,1",
      "DA:2,0",
      "DA:3,0",
      "DA:4,1",
      "DA:5,1",
      "DA:6,0",
      "LF:6",
      "LH:3",
      "end_of_record",
      "SF:packages/compiler/src/prelude/runtime.ts",
      "FNF:5",
      "FNH:1",
      "LF:10",
      "LH:2",
      "end_of_record",
    ].join("\n");

    const withPreamble = bootstrapMochiCoverage(lcov);
    expect(withPreamble).toEqual({
      functionsFound: 10,
      functionsHit: 8,
      linesFound: 6,
      linesHit: 3,
    });

    const withoutPreamble = bootstrapMochiCoverage(
      lcov,
      new Map([["packages/compiler/src/ast/sample.mochi", 3]]),
    );
    expect(withoutPreamble).toEqual({
      functionsFound: 10,
      functionsHit: 8,
      linesFound: 3,
      linesHit: 2,
    });
  });
});
