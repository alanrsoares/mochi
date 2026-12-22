# 0244 The parser is parts over one token reader, which plugins share

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** follows [ADR 0243](0243-one-inference-entry-and-shared-walks.md); [ADR 0011](0011-language-plugins.md); [ADR 0077](0077-mochi-keywords-as-labels.md); [ADR 0156](0156-variant-discriminants.md)

## Context

`parser/parser.mochi` had 2193 lines, and other modules had copies of what it knew.

**The JSX plugin had its own token reader.** It copied eleven functions, and the
code around them did not check what they returned. Two programs that are wrong
compiled without a message:

```mochi
let a = <div id={x) />      // any token could close the hole
let b = <input disabled= x />   // two attributes, both `true`
```

An error inside a hole was dropped, and the plugin reported `expected spread` at
the start of the hole instead.

**The formatter had its own table of precedences**, with a comment that it must
equal the one in the parser.

**Five modules read or wrote `mochi:<word>:<target>`**, the text that the AST uses
for a JS convention. Codegen and the wasm backend cut the prefix off by its length
as a number.

**The parser built a declaration, then rebuilt it.** Five functions copied up to ten
positional fields to add the doc comment, the export flag and the wider span.

## Decision

1. **One token reader.** `parser/cursor.mochi` reads tokens, labels and lists. The
   parser and the JSX plugin use it. A list reader consumes the closing token, so a
   caller cannot forget to check it.
2. **A module for each part with a small interface.** `parse-type`, `parse-pat`,
   `parse-expr` and `parse-stmt` each export one to three functions. `parser.mochi`
   keeps recovery and the entries.
3. **`ast/operators.mochi` has the precedence and symbol of each operator.** The
   parser asks `infixAt` for the form at a token; the formatter reads the same table.
4. **`ast/externs.mochi` is the only module that knows the text of a convention.**
5. **A declaration is built once**, from a `DeclHead` with what came before it.

## Consequences

- Both programs above are errors now, and an error inside a hole is reported where
  it is. A string or an expression in braces is the only legal attribute value.
- `do { a; }` now says that a block cannot end with a semicolon. The check existed,
  but no input could reach it.
- A new operator is one row in the table and one arm in `infixAt`.
- `parse-expr.mochi` is still about 900 lines. Its functions call each other.
- Parsing alone is about 15% slower: 0.6 ms more for a file of 2200 lines, which is
  about 2% of the time to format it. A call to
  another module goes through the curried export, not the raw function (ADR 0149).

## Alternatives rejected

- **Export the token helpers from `parser.mochi`.** The parser runs the plugin
  hooks, so the plugin would import its own importer.
- **Pass a cursor record with the tokens and the hooks.** It removes a parameter,
  but the hook API of ADR 0011 gives plugins the bare token array.

**Source:** `packages/compiler/src/parser/`, `packages/compiler/src/ast/operators.mochi`,
`packages/compiler/src/ast/externs.mochi`; guards in `parser/parser.spec.mochi` and
`extensions/plugins/jsx.spec.mochi`.
