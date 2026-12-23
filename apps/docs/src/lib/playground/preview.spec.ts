import { expect, test } from "bun:test";

// The preview reads the global name `app`. An element with that id becomes `window.app`,
// so a program without `app` would show the page's own element.
test("no page has an element with the id app", async () => {
  for (const page of ["index", "about", "playground"]) {
    const html = await Bun.file(`${import.meta.dir}/../../../${page}.html`).text();
    expect(html).toContain('id="site"');
    expect(html).not.toContain('id="app"');
  }
});
