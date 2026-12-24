/**
 * Writes the static pages, which Vite takes as input:
 *  - the manual, `apps/docs/docs/`: one page for each `content/<slug>.md`, in the order
 *    of `pages.mochi`
 *  - the landing page, `apps/docs/index.html`, from `content/home.md`
 *
 * A sample that does not compile, a false `// =>` comment or a link to nowhere fails
 * the run.
 */
import "@mochi/bun/preload";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { repoPath } from "../../../scripts/lib";
import { runTask } from "../src/lib/task";
import type { Fence } from "./markdown.mochi";

// The preload must be in place before the first `.mochi` import.
const { allPages, groups, neighbours, pagePath } = await import("./pages.mochi");
const { Example, ManualPage, PreludeList, Sample } = await import("./layout.mochi");
const { forLayout, fromLayout, raw, toHtml } = await import("./html");
const { fenceSlot, renderMarkdown } = await import("./markdown.mochi");
const { fileProblems, sampleOf, targetsOf } = await import("./samples.mochi");
const { Landing } = await import("./landing.mochi");
const { exampleTitles } = await import("./examples");
const { nameProblems, preludeRows } = await import("./prelude.mochi");
const { highlightMochiCode } = await import("../src/lib/highlight.mochi");

const BASE = "/mochi/";
const REPO = "https://github.com/alanrsoares/mochi";
const docs = repoPath("apps/docs");
const outDir = join(docs, "docs");

type Page = (typeof allPages)[number];

const hrefOf = (link: string): string => {
  const [slug = "", anchor] = link.split("#");
  return `${BASE}${pagePath(slug)}${anchor === undefined ? "" : `#${anchor}`}`;
};

const documentOf = (title: string, summary: string, body: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${Bun.escapeHTML(title)}</title>
    <meta name="description" content="${Bun.escapeHTML(summary)}" />
    <!-- head-chrome -->
    <link rel="stylesheet" href="/src/index.css" />
  </head>
  <body class="min-h-screen antialiased">
    ${body}
    <script type="module" src="/src/manual-main.mochi"></script>
  </body>
</html>
`;

type Block = {
  readonly html: string;
  /** The ids in `html` that a link can go to. */
  readonly ids: readonly string[];
  readonly problems: readonly string[];
};

const blockOf = async (fence: Fence): Promise<Block> => {
  if (fence.language === "prelude") {
    const { rows, problems } = preludeRows(fence.code);
    return {
      html: toHtml(fromLayout(PreludeList({ rows: [...rows] }))),
      ids: rows.map(({ id }) => id),
      problems,
    };
  }
  if (fence.language === "example") {
    const title = exampleTitles[fence.code];
    if (title === undefined) return { html: "", ids: [], problems: [`no example "${fence.code}"`] };
    const node = Example({
      title,
      src: `${BASE}examples/${fence.code}/index.html`,
      sourceHref: `${REPO}/tree/main/examples/${fence.code}`,
    });
    return { html: toHtml(fromLayout(node)), ids: [], problems: [] };
  }
  const { sample, problems } = await runTask(sampleOf(BASE, fence));
  const node = Sample(sample);
  return {
    html: toHtml(fromLayout(node)),
    ids: [],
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
    ...(await runTask(fileProblems(fences))),
    ...(page.slug === "prelude" ? nameProblems(fences) : []),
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
  return {
    page,
    html: documentOf(`${page.title} · Mochi`, page.summary, toHtml(fromLayout(vnode))),
    ids: [...headings.map(({ id }) => id), ...blocks.flatMap(({ ids }) => ids)],
    links,
    problems,
  };
};

/**
 * `content/home.md` starts with the sample of the hero. Each `##` after it is one
 * feature: its text, a link to the manual and one sample.
 */
const buildHome = async () => {
  const source = await Bun.file(join(docs, "content/home.md")).text();
  const [hero, ...features] = await Promise.all(
    source.split(/^(?=## )/m).map(async (section) => {
      const { html, headings, fences, links } = renderMarkdown(section, hrefOf);
      const [fence] = fences;
      if (fence === undefined) throw new Error(`home.md: no sample in "${section.slice(0, 40)}"`);
      const block = await blockOf(fence);
      return {
        fence,
        block,
        links,
        id: headings[0]?.id ?? "",
        text: html.replace(fenceSlot(0), ""),
      };
    }),
  );
  if (hero === undefined) throw new Error("home.md is empty");
  const vnode = Landing({
    base: BASE,
    repo: REPO,
    source: [...highlightMochiCode(hero.fence.code)],
    targets: await runTask(targetsOf(hero.fence.code)),
    features: features.map(({ id, text, block }) => ({
      id,
      text: forLayout(raw(text)),
      sample: forLayout(raw(block.html)),
    })),
  });
  return {
    html: documentOf(
      "Mochi: functional programming that plays nicely with TypeScript",
      "A small typed language that compiles to readable JavaScript and strict TypeScript.",
      toHtml(fromLayout(vnode)),
    ),
    ids: features.map(({ id }) => id),
    links: features.flatMap(({ links }) => links),
    problems: [hero, ...features].flatMap(({ block }) => block.problems),
  };
};

const home = await buildHome();
const built = await Promise.all(allPages.map(build));

const anchors = new Set([
  ...home.ids.map((id) => `home#${id}`),
  ...built.flatMap(({ page, ids }) => [page.slug, ...ids.map((id) => `${page.slug}#${id}`)]),
]);
const problems = [
  { name: "home", ...home },
  ...built.map((page) => ({ name: page.page.slug, ...page })),
].flatMap(({ name, links, problems }) =>
  [
    ...problems,
    ...links
      .filter((link) => !anchors.has(link.startsWith("#") ? `${name}${link}` : link))
      .map((link) => `no page "${link}"`),
  ].map((problem) => `content/${name}.md: ${problem}`),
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
await Bun.write(join(docs, "index.html"), home.html);
console.error(`wrote the landing page and ${built.length} manual pages`);
