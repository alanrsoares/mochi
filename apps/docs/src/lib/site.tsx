/**
 * The mount ritual that each page entry shares: global CSS, color-scheme init, render.
 */
import { render, type VNode } from "preact";
import "../index.css";
import { initColorScheme } from "./color-scheme.mochi";

export const mountPage = (page: VNode): void => {
  initColorScheme();
  // Not "app": an element id is a global name, and the preview reads the global `app`.
  const rootElem = document.getElementById("site");
  if (rootElem) render(page, rootElem);
};
