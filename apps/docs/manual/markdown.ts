/** Markdown to HTML for the manual. Code blocks come back as `samples`, for the caller to render. */

export type Heading = { readonly id: string; readonly text: string; readonly level: number };
export type Fence = { readonly language: string; readonly code: string };
export type Rendered = {
  readonly html: string;
  readonly headings: readonly Heading[];
  readonly fences: readonly Fence[];
  /** Links to other manual pages, as written: `slug`, `slug#heading` or `#heading`. */
  readonly links: readonly string[];
};

/** Where the block at `index` goes in `Rendered.html`. */
export const fenceSlot = (index: number): string => `<!--fence-${index}-->`;

const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
};
const unescapeHtml = (html: string): string =>
  html.replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity] ?? entity);

const textOf = (html: string): string => unescapeHtml(html.replace(/<[^>]*>/g, ""));

export const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const wrap = (tag: string) => (children: string) => `<${tag}>${children}</${tag}>`;

export const renderMarkdown = (source: string, hrefOf: (link: string) => string): Rendered => {
  const headings: Heading[] = [];
  const fences: Fence[] = [];
  const links: string[] = [];

  const html = Bun.markdown.render(source, {
    text: (text) => Bun.escapeHTML(text),
    heading: (children, { level }) => {
      const text = textOf(children);
      const slug = slugOf(text);
      const same = headings.filter((heading) => slugOf(heading.text) === slug).length;
      const id = same === 0 ? slug : `${slug}-${same + 1}`;
      headings.push({ id, text, level });
      return `<h${level} id="${id}"><a href="#${id}">${children}</a></h${level}>`;
    },
    code: (children, meta) => {
      const code = unescapeHtml(children).replace(/\n$/, "");
      fences.push({ language: meta?.language ?? "text", code });
      return fenceSlot(fences.length - 1);
    },
    link: (children, { href }) => {
      const isExternal = /^[a-z]+:/i.test(href);
      if (!isExternal) links.push(href);
      const isPage = !isExternal && !href.startsWith("#");
      return `<a href="${Bun.escapeHTML(isPage ? hrefOf(href) : href)}">${children}</a>`;
    },
    codespan: wrap("code"),
    paragraph: wrap("p"),
    strong: wrap("strong"),
    emphasis: wrap("em"),
    blockquote: wrap("blockquote"),
    list: (children, { ordered }) => wrap(ordered ? "ol" : "ul")(children),
    listItem: wrap("li"),
    table: (children) => `<div class="manual-table"><table>${children}</table></div>`,
    thead: wrap("thead"),
    tbody: wrap("tbody"),
    tr: wrap("tr"),
    th: wrap("th"),
    td: wrap("td"),
  });

  return { html, headings, fences, links };
};
