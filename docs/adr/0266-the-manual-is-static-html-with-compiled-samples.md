# 0266 The manual is static HTML with compiled samples

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** [ADR 0008](0008-vite-mochi-docs-app.md), [issue #324](https://github.com/alanrsoares/mochi/issues/324)

## Context

The site had a landing page, a playground and an about page. To learn the language, a
reader had to open `docs/language.md` on GitHub. That file is written for people who work
on the compiler: it is dense, and it cites decisions.

The other pages of the site render in the browser into an empty element.

## Decision

The manual is a set of static pages at `/mochi/docs/<slug>/`.

- The text is Markdown in `apps/docs/content/`, one file for each page. The order and the
  titles are in `apps/docs/manual/pages.mochi`.
- `apps/docs/manual/generate.ts` writes the HTML to `apps/docs/docs/`, which is not in git.
  Vite takes those files as pages. `Bun.markdown` parses the text, so there is no new
  dependency.
- The layout is Mochi JSX. It binds its own `h`, which makes a string
  (`apps/docs/manual/html.ts`).
- The generator is in `apps/docs/manual/`, not in `src/`. It loads the module graph of the
  compiler, which needs Node, and `src/` is for the browser.
- The text needs no script. A script adds the header and the copy buttons.

The generator compiles each sample, and a problem fails the docs gate:

| Fence | Meaning |
|---|---|
| `mochi` | It compiles. `// => value` states the value of the binding before it, and the generator evaluates it. |
| `mochi,fail` | It does not compile. The page shows the message of the compiler. |
| `mochi:name.mochi` | A file. The files of one page are checked as one program. |
| `prelude` | A name of the prelude and its description on each line. The type comes from the compiler, and a name that has no entry is a problem. |

A link to a page or a heading that does not exist also fails the gate.

`docs/language.md` stays the reference for contributors.

## Consequences

- A change of the language that breaks a sample, or changes its value or its error, shows
  in the pull request that makes it.
- The rules are written two times, for two readers. A change of the surface syntax edits
  both.
- A sample shows the error text that the compiler has today, with no snapshot to update.
