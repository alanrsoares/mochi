/**
 * Writes the manual: one HTML page for each `apps/docs/content/<slug>.md`, in the
 * order of `pages.mochi`. The output is `apps/docs/docs/`,
 * which Vite takes as pages. A sample that does not compile, a false `// =>`
 * comment or a link to nowhere fails the run.
 */
import "@mochi/bun/preload";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { repoPath } from "../../../scripts/lib";
import type { Fence } from "./markdown";

// The preload must be in place before the first `.mochi` import.
const { allPages, groups, neighbours, pagePath } = await import("./pages.mochi");
const { ManualPage, PreludeList, Sample } = await import("./layout.mochi");
const { forLayout, fromLayout, raw, toHtml } = await import("./html");
const { fenceSlot, renderMarkdown } = await import("./markdown");
const { fileProblems, sampleOf } = await import("./samples");
const { missingNames, preludeRows } = await import("./prelude");

const BASE = "/mochi/";
const REPO = "https://github.com/alanrsoares/mochi";
const docs = repoPath("apps/docs");
const outDir = join(docs, "docs");

type Page = (typeof allPages)[number];

const hrefOf = (link: string): string => {
  const [slug = "", anchor] = link.split("#");
  return `${BASE}${pagePath(slug)}${anchor === undefined ? "" : `#${anchor}`}`;
};

const documentOf = (page: Page, body: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${Bun.escapeHTML(page.title)} · Mochi</title>
    <meta name="description" content="${Bun.escapeHTML(page.summary)}" />
    <!-- head-chrome -->
    <link rel="stylesheet" href="/src/index.css" />
  </head>
  <body class="min-h-screen antialiased">
    ${body}
    <script type="module" src="/src/manual-main.tsx"></script>
  </body>
</html>
`;

type Block = { readonly html: string; readonly problems: readonly string[] };

const blockOf = async (fence: Fence): Promise<Block> => {
  if (fence.language === "prelude") {
    const { rows, problems } = preludeRows(fence.code);
    return { html: toHtml(fromLayout(PreludeList({ rows: [...rows] }))), problems };
  }
  const { sample, problems } = await sampleOf(BASE, fence);
  const node = Sample({ ...sample, code: [...sample.code], output: [...sample.output] });
  return {
    html: toHtml(fromLayout(node)),
    problems: problems.map((problem) => `${problem}\n${fence.code.replace(/^/gm, "  | ")}`),
  };
};

const build = async (page: Page) => {
  const source = await Bun.file(join(docs, "content", `${page.slug}.md`)).text();
  const { html, headings, fences, links } = renderMarkdown(source, hrefOf);
  const blocks = await Promise.all(fences.map(blockOf));
  const body = blocks.reduce(
    (text, block, i) => text.replace(fenceSlot(i), () => block.html),
    html,
  );
  const problems = [
    ...blocks.flatMap((block) => block.problems),
    ...(await fileProblems(fences)),
    ...(page.slug === "prelude" ? missingNames(fences) : []),
  ];
  const vnode = ManualPage({
    base: BASE,
    page,
    group: groups.find((group) => group.pages.some(({ slug }) => slug === page.slug))?.title ?? "",
    body: forLayout(raw(body)),
    headings: [...headings],
    ...neighbours(page.slug),
    editHref: `${REPO}/edit/main/apps/docs/content/${page.slug}.md`,
  });
  return { page, html: documentOf(page, toHtml(fromLayout(vnode))), headings, links, problems };
};

const built = await Promise.all(allPages.map(build));

const anchors = new Set(
  built.flatMap(({ page, headings }) => [
    page.slug,
    ...headings.map(({ id }) => `${page.slug}#${id}`),
  ]),
);
const problems = built.flatMap(({ page, links, problems }) =>
  [
    ...problems,
    ...links
      .filter((link) => !anchors.has(link.startsWith("#") ? `${page.slug}${link}` : link))
      .map((link) => `no page "${link}"`),
  ].map((problem) => `content/${page.slug}.md: ${problem}`),
);
if (problems.length > 0) {
  console.error(problems.join("\n\n"));
  process.exit(1);
}

await rm(outDir, { recursive: true, force: true });
await Promise.all(
  built.map(async ({ page, html }) => {
    const dir = join(docs, pagePath(page.slug));
    await mkdir(dir, { recursive: true });
    await Bun.write(join(dir, "index.html"), html);
  }),
);
console.error(`wrote ${built.length} manual pages`);
