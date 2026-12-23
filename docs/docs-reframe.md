# The voice of the docs site

Rules for the text of `apps/docs`: the landing page and the manual in `apps/docs/content/`.
How the manual is built is in [ADR 0266](adr/0266-the-manual-is-static-html-with-compiled-samples.md).

## Tone
* **Pragmatic, not academic.** Developers care about what the language enables, how fast it runs, and how easily it integrates.
* **Show, don't tell.** Prefer live side-by-side code blocks over paragraphs explaining syntax.
* **No AI-slop or fluff.** Eliminate grandiose statements, thesis-style descriptions, and compiler-internal jargon.

## Words

| Current `apps/docs` Copy | Reframed Human Copy |
|---|---|
| *"An ML-family language that compiles to readable JavaScript and strict TypeScript."* | *"Functional programming that plays nicely with TypeScript."* |
| *"row-polymorphic record"* | *"a function says which fields it needs; anything with them fits"* |
| *"Full Hindley–Milner inference, row-polymorphic records, parametric variants..."* | *"Smart type inference, pattern matching, and flexible structural records."* |
| *"self-host · 0 tsc --strict"* | *"Compiles to readable JS and 100% strict-clean TypeScript."* |
| *"Opaque factory + vendor plugin"* | *"Native JS & CSS-in-JS library bindings"* |
| *"Host factory seam"* | *"Calling React & Preact hooks inside Mochi"* |
| *"bridge: .d.mochi.ts sidecars"* | *"Automatic TypeScript declaration exports"* |
