// The formatter lays JSX text out again, and a line break in the wrong place adds or
// removes a space (ADR 0268). So for any children, the formatted source must compile to
// the same JS, and formatting it again must change nothing.
import { expect, test } from "bun:test";
import { format } from "@mochi/dx/format";
import { compileJs } from "@mochi/test-support";
import { unwrapOk } from "@onrails/result";
import fc from "fast-check";

const piece = fc.constantFrom(
  "word",
  "a-rather-long-word-that-fills-the-line",
  "it's",
  '"',
  "//",
  "&amp;",
  "&",
  ".",
  "\t",
  " ",
  " ",
  "  ",
  "\n",
  "\n    ",
  " \n ",
  "{x}",
  '{"s "}',
  "{f(x, y)}",
  "{...xs}",
  "{\n// why\nx\n}",
  "{x // why\n}",
  "{\n// why\n<i />\n}",
  "<br />",
  "<b>bold text</b>",
  '<a href="/">\n  link\n</a>',
);

test("formatting JSX keeps its text", () => {
  fc.assert(
    fc.property(fc.array(piece, { maxLength: 24 }), (pieces) => {
      const src = `let el = <p>${pieces.join("")}</p>\nlet after = 1 // end\n`;
      const once = unwrapOk(format(src));
      expect(compileJs(once)).toBe(compileJs(src));
      expect(unwrapOk(format(once))).toBe(once);
      expect(once.split("why")).toHaveLength(src.split("why").length);
    }),
    { numRuns: 400 },
  );
});
