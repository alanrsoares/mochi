import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runTask } from "../src/lib/task";
import { casesOf } from "./cases.mochi";
import { h, raw, toHtml } from "./html";
import { type Fence, fenceSlot, renderMarkdown } from "./markdown.mochi";
import { allPages, neighbours, pagePath } from "./pages.mochi";
import { nameProblems, preludeRows } from "./prelude.mochi";
import { claimsOf, fileProblems, sampleOf } from "./samples.mochi";
import { exampleBlock, llmsTxt, problemsIn } from "./site.mochi";

const mochi = (code: string, language = "mochi") => runTask(sampleOf("/", { language, code }));
const problemsOf = (fences: Fence[]) => runTask(fileProblems(fences));

test("h escapes text and attributes, and maps DOM names", () => {
  const node = h("a", { className: "x", ariaLabel: 'a "b"', hidden: true, key: "k" }, [
    "<",
    1,
    [raw("<b></b>")],
  ]);
  expect(toHtml(node)).toBe('<a class="x" aria-label="a &quot;b&quot;" hidden>&lt;1<b></b></a>');
  expect(toHtml(h("Fragment", {}, [h("br", {}, [])]))).toBe("<br>");
});

test("Markdown gives headings, page links and one slot for each code block", () => {
  const page = renderMarkdown(
    "## A `b` & c\n\n[x](pipes#why) [y](#z) [e](https://e.dev) <i>\n\n```mochi,fail\nlet a = 1 < 2\n```\n",
    (link: string) => `/docs/${link}`,
  );
  expect(page.headings).toEqual([{ id: "a-b-c", text: "A b & c", level: 2 }]);
  expect(page.links).toEqual(["pipes#why", "#z"]);
  expect(page.fences).toEqual([{ language: "mochi,fail", code: "let a = 1 < 2" }]);
  expect(page.html).toContain('<a href="/docs/pipes#why">x</a> <a href="#z">y</a>');
  expect(page.html).toContain("&lt;i&gt;");
  expect(page.html).toContain(fenceSlot(0));
});

test("a code block with no language is text", () => {
  const { fences } = renderMarkdown("```js\n1\n```\n\n```\nls\n```\n", (link: string) => link);
  expect(fences).toEqual([
    { language: "js", code: "1" },
    { language: "text", code: "ls" },
  ]);
});

test("two headings with one text have different ids", () => {
  const { headings } = renderMarkdown("## Example\n\n## Example\n", (link: string) => link);
  expect(headings.map(({ id }) => id)).toEqual(["example", "example-2"]);
});

test("a value comment belongs to the binding before it", () => {
  expect(claimsOf("let a = 1 // => 1\nlet b =\n  2\n// => 2\n// no claim")).toEqual([
    { name: "a", value: "1" },
    { name: "b", value: "2" },
  ]);
  expect(claimsOf("let a = 1\nexport let b = 2 // => 1")).toEqual([{ name: "b", value: "1" }]);
  expect(claimsOf('let a = "// => 1"')).toEqual([]);
});

test("a false comment, a broken sample and a fail sample that compiles are problems", async () => {
  expect((await mochi("let a = 1 + 1 // => 2")).problems).toEqual([]);
  expect((await mochi("let a = 1 + 1 // => 3")).problems).toEqual(["a is not 3"]);
  expect((await mochi("let eq = (a, b) => true\nlet x = 1 // => 2")).problems).toEqual([
    "x is not 2",
  ]);
  expect((await mochi("let claim0 = 1 // => 2")).problems).toEqual(["claim0 is not 2"]);
  expect((await mochi('let a = 1 + "1"')).problems).toHaveLength(1);
  expect((await mochi("let a = 1", "mochi,fail")).problems).toHaveLength(1);
  const failed = await mochi('let a = 1 + "1"', "mochi,fail");
  expect(failed.problems).toEqual([]);
  expect(failed.sample.lines[0]?.note).toBe('cannot unify "1" with number');
});

test("a message is below its line, and marks the code that it is about", async () => {
  const { sample } = await mochi('let a = 1\nlet b = a + "1"\nlet c = 2', "mochi,fail");
  expect(sample.lines.map(({ note }) => note !== "")).toEqual([false, true, false]);
  const wrong = sample.lines.flatMap(({ parts }) => parts.filter(({ isWrong }) => isWrong));
  expect(wrong.map(({ text }) => text)).toEqual(['"1"']);
});

test("each choice of cases has what the compiler says about it", () => {
  const { before, cases, after, choices } = casesOf(
    "type T = | A | B(string)\n\nlet f = t => switch t {\n  | A => 1\n  | B(_) => 2\n}",
  );
  expect([before.length, cases.map(({ name }) => name), after.length]).toEqual([3, ["A", "B"], 1]);
  expect(choices).toEqual([
    { kept: [true, true], compiles: true, message: "f: T -> number" },
    { kept: [true, false], compiles: false, message: "non-exhaustive switch on 'T': missing B" },
    { kept: [false, true], compiles: false, message: "non-exhaustive switch on 'T': missing A" },
    { kept: [false, false], compiles: false, message: "switch needs at least one | arm" },
  ]);
});

test("only a sample with no import opens in the playground", async () => {
  expect((await mochi("let a = 1")).sample.playgroundHref).toStartWith("/playground.html?code=");
  const host = await mochi('extern f : number -> number = "./f.js" "f"\nlet a = f(1)');
  expect(host.problems).toEqual([]);
  expect(host.sample.playgroundHref).toBe("");
});

test("the files of one page are checked together", async () => {
  const lib = { language: "mochi:lib.mochi", code: "export let a = 1" };
  const main = (code: string) => ({ language: "mochi:main.mochi", code });
  expect(await problemsOf([lib, main('import { a } from "./lib"\nlet b = a + 1')])).toEqual([]);
  expect(await problemsOf([lib, main('import { c } from "./lib"')])).toHaveLength(1);
});

test("reading order", () => {
  expect(neighbours("introduction")).toMatchObject({
    prev: { _tag: "None" },
    next: { value: { slug: "quick-start" } },
  });
  expect(new Set(allPages.map(({ slug }) => pagePath(slug))).size).toBe(allPages.length);
});

test("the prelude reference has the compiler's type for each name", () => {
  const { rows, problems } = preludeRows("map Calls `f`.\nnope Text.\nadd");
  expect(rows[0]).toEqual({
    id: "fn-map",
    name: "map",
    signature: "(a -> b) -> [a] -> [b]",
    note: [
      { text: "Calls ", code: false },
      { text: "f", code: true },
      { text: ".", code: false },
    ],
  });
  expect(problems).toEqual(['the prelude has no "nope"', '"add" has no description']);
});

test("a prelude name with no entry, or with two, is a problem", () => {
  const missing = nameProblems([{ language: "prelude", code: "map Calls f." }]);
  expect(missing).toContain('no entry for "filter"');
  expect(missing).not.toContain('no entry for "map"');
  expect(nameProblems([{ language: "prelude", code: "map A.\nmap B." }])).toContain(
    'a second entry for "map"',
  );
});

test("a link to no page or heading is a problem, after the problems of the text", () => {
  const page = { path: "", html: "", problems: [] };
  expect(
    problemsIn([
      { ...page, name: "a", ids: ["x"], links: ["b", "b#y", "#x"] },
      { ...page, name: "b", ids: ["y"], links: ["a#y", "#x", "c"], problems: ["bad"] },
    ]),
  ).toEqual([
    "content/b.md: bad",
    'content/b.md: no page "a#y"',
    'content/b.md: no page "#x"',
    'content/b.md: no page "c"',
  ]);
});

test("llmsTxt lists every manual page with its summary and URL", () => {
  expect(llmsTxt).toContain("# Mochi");
  expect(llmsTxt).toContain("skills/mochi/SKILL.md");
  for (const page of allPages) {
    expect(llmsTxt).toContain(
      `- [${page.title}](https://alanrsoares.github.io/mochi/${pagePath(page.slug)}): ${page.summary}`,
    );
  }
});

test("Example renders a thumbnail and fallback link without an iframe", () => {
  const { html, problems } = exampleBlock("flappy-mochi");
  expect(problems).toEqual([]);
  expect(html).not.toContain("<iframe");
  expect(html).toContain('src="/mochi/thumbnails/flappy-mochi.webp"');
  expect(html).toContain('aria-label="Play Flappy Mochi"');
  expect(html).toContain('href="/mochi/examples/flappy-mochi/index.html"');
  expect(html).toContain("Open on a full page");
  expect(html).toContain("See the source");
});

test("docs/language.md delegates runnable mochi samples to the checked manual", () => {
  const languageDoc = readFileSync(join(import.meta.dirname, "../../../docs/language.md"), "utf8");
  const parsed = renderMarkdown(languageDoc, (link: string) => link);
  expect(parsed.headings).toContainEqual({ id: "owners", text: "Owners", level: 2 });
  expect(parsed.fences.filter((f) => /^mochi\b/.test(f.language.trim()))).toEqual([]);
  expect(languageDoc).not.toMatch(/(?:^|\n)[ \t]*(?:`{3,}|~{3,})[ \t]*mochi\b/);
});
