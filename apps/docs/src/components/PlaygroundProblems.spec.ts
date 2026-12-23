import { expect, test } from "bun:test";
import { compile } from "@mochi/compiler";
import { readRepo } from "@mochi/test-support";
import { unwrapOk } from "@onrails/result";
import { type Html, h, toHtml } from "../../manual/html";
import type { Props } from "./PlaygroundProblems.mochi";

// The component gets its `h` from Vite, so the test gives it one that makes a string.
const js = unwrapOk(
  compile(readRepo(import.meta.url, "apps/docs/src/components/PlaygroundProblems.mochi")),
)
  .replace(/^import .*$/gm, "")
  .replace(/^export /gm, "");
const PlaygroundProblems = new Function("h", `${js}\nreturn PlaygroundProblems;`)(h) as (
  props: Props,
) => Html;
const show = (props: Partial<Props>): string =>
  toHtml(PlaygroundProblems({ problems: [], hasRun: true, onSelect: () => undefined, ...props }));

test("a problem with a place is a button, with its notes", () => {
  const at = { message: "unbound x", where: "Line 1, column 5", notes: ["Did you mean y?"] };
  const html = show({ problems: [{ ...at, start: 4, end: 5 }] });
  expect(html).toContain("<button");
  for (const text of ["unbound x", "Line 1, column 5", "Did you mean y?"]) {
    expect(html).toContain(text);
  }
});

test("a problem with no place is only text", () => {
  const html = show({
    problems: [{ message: "did not finish", where: "", notes: [], start: 0, end: 0 }],
  });
  expect(html).toContain("did not finish");
  expect(html).not.toContain("<button");
});

test("an empty list tells whether the source has run", () => {
  expect(show({})).toContain("No problems.");
  expect(show({ hasRun: false })).toContain("Run your source to check for problems.");
});
