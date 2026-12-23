/**
 * The `h` of the manual's layout. It makes a string of HTML, so a page needs no
 * script to show its text. `h` takes its children as one array, as Mochi emits them.
 */
import type { VNode } from "preact";

export type Html = { readonly html: string };

type Child = Html | string | number | boolean | null | undefined | readonly Child[];
type Props = Readonly<Record<string, unknown>>;
type Component = (props: Props) => Html;

const VOID_TAGS = new Set(["br", "hr", "img", "input", "link", "meta"]);
const ATTRIBUTES: Readonly<Record<string, string>> = { className: "class", htmlFor: "for" };

export const raw = (html: string): Html => ({ html });

const isChildren = (child: Child): child is readonly Child[] => Array.isArray(child);

/**
 * The generated declarations of a `.mochi` file name its `VNode` as the type of
 * Preact. In the layout, that value comes from the `h` below, so it is an `Html`.
 */
export const fromLayout = (node: VNode): Html => node as unknown as Html;
export const forLayout = (html: Html): VNode => html as unknown as VNode;

export const toHtml = (child: Child): string => {
  if (child === null || child === undefined || typeof child === "boolean") return "";
  if (isChildren(child)) return child.map(toHtml).join("");
  return typeof child === "object" ? child.html : Bun.escapeHTML(String(child));
};

/** `ariaLabel` is a DOM property; the attribute is `aria-label`. */
const attributeName = (name: string): string =>
  ATTRIBUTES[name] ?? name.replace(/^aria([A-Z])/, (_, c: string) => `aria-${c}`).toLowerCase();

const attribute = ([name, value]: readonly [string, unknown]): string =>
  name === "key" || value === false || value === null || value === undefined
    ? ""
    : value === true
      ? ` ${attributeName(name)}`
      : ` ${attributeName(name)}="${Bun.escapeHTML(String(value))}"`;

export const h = (tag: string | Component, props: Props, children: readonly Child[]): Html => {
  if (typeof tag === "function") return tag({ ...props, children });
  // Mochi emits `<></>` as the tag "Fragment".
  if (tag === "Fragment") return raw(toHtml(children));
  const open = `<${tag}${Object.entries(props).map(attribute).join("")}>`;
  return raw(VOID_TAGS.has(tag) ? open : `${open}${toHtml(children)}</${tag}>`);
};
