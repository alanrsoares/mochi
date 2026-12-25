# 0299 A wasm Regex is a RegExp of the host

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0279](0279-regular-expressions-in-the-prelude.md)
- **Refs:** [ADR 0219](0219-wasm-extern-type-ops-run-the-runtime.md), [ADR 0296](0296-a-function-crosses-between-wasm-and-js.md)

## Context

`Regex` was the last namespace of the prelude that wasm did not have. On JS, a `Regex` is a
`RegExp`, and its syntax is that of JavaScript.

## Decision

1. **A `Regex` is a host value**, an `externref`, as a value of an `extern type` is. `==`, `compare`
   and `show` run the runtime's functions on it.
2. **Each function of `Regex` is an import from `mochi:host`**, and the host gives the runtime's own
   function. The match, its groups and the `Result` of `parse` convert as the values of an extern do.
   `replaceWith` gives its function to the host (ADR 0296).

## Consequences

- Both backends run the same code for a pattern, so they give the same results.
- Each call goes to the host. `find` and `findAll` also make a JS object for each match, and wasm
  copies it.
- A build with `--portable` fails for a program that uses `Regex`.
- `wasmImportsSource` holds the functions of `Regex` too.

## Rejected

- **A regular expression engine in Mochi.** It must have the syntax of JavaScript, with lookbehind,
  Unicode properties and case folding, for the same results. It can come later for portable builds.
