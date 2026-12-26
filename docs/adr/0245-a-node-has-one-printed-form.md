# 0245 The formatter decides once how a node prints

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** follows [ADR 0244](0244-parser-parts-and-shared-token-reading.md); [ADR 0065](0065-canonical-flat-calls.md); [ADR 0091](0091-eta-partial-format.md); [ADR 0106](0106-pin-record-alias-vars.md); [ADR 0112](0112-bootstrap-format-doc-hook.md); [ADR 0161](0161-short-circuit-and-operator-resolution.md)

## Context

`format/format.mochi` had 2141 lines. The parser turns an operator, a section, a
`>>` or a `do` into calls and lambdas, and the formatter reads the sugar back. It
did that again in each place that asked a question about a node: how to print it,
if it needs parentheses, how a call breaks. The answers did not agree, and some
output was a different program:

```mochi
let add = (a, b) => a
let r = add(2, 3)      // printed `2 + 3`
let s = and(p, q)      // printed `p && q`, which can skip `q`
let t = 1->f(2)(3)     // printed `1->f(2, 3)`
let u = f->add(1, 2)   // printed `f->1 + 2`
```

**Comments attached to nodes that do not print.** The list of nodes for comments
came from the AST. A comment on the `add` of `a + b` had no text to stand next to,
so it was lost. A test that puts one comment at each token gap of 50 programs lost
96 of 1280, and broke the program in 32.

**The formatter had copies of facts from other modules:** the writer of string
literals (twice, and one did not escape `${`), the names that a program binds, and
the number of parameters of each prelude function, which it read from the text of
the JS runtime.

## Decision

1. **`format/surface.mochi` gives each node one form.** `surfaceOf` returns a
   `Surface`: an infix, a pipe, a call, a lambda. The printer lays the form out, and
   the questions about parentheses take the form, not the node.
2. **The printer says which nodes print.** `Doc` has a mark with no width. A
   statement with a comment inside prints once for its marks and once more with the
   comments, so a comment can only attach to a node that prints.
3. **A fold must keep the meaning.** A name that the program binds is not the
   prelude's function, and `and(a, b)` and `or(a, b)` stay calls.
4. **Each fact has one owner.** `ast/names.mochi` says what a program binds.
   `gen:prelude` writes `runtimeArity`. `lexer/str-scan.mochi` writes literals as
   well as reads them.
5. **A module for each part.** `format.mochi` has only the two entries.
   `print-stmt`, `print-expr`, `surface`, `comments`, `arity` and `text` are below it.

## Consequences

- **Amended 2026-12-27:** the parts of a type, the parameters, the imported names,
  the arms of a `switch` and each closing bracket have marks too. A comment there
  prints beside its item, or above the bracket. A comment with no mark after it in
  its own statement prints above that statement, and not above the next one.
  A comment on a part of a hole in an element keeps the hole open on its own lines:
  after the `}` it would be text on the page. A comment after an operator, or after
  the `:` of a map entry, puts the next operand on a new line.
- The same test loses no comment and changes no program.
- A comment above a record field, a labeled argument or a pipe stage prints above
  the label or the `|>`. It printed between the label and the value. A comment in a
  `switch` guard moves to the body of the arm. 22 files in this repository changed.
- A file with CRLF line ends keeps its blank lines.
- Some trailing comments inside an expression need two passes to settle: the first
  pass breaks a line that the second one joins, as with a comment between `p` and
  `.x`. No text is lost.
- A `${…}` hole with a comment keeps its source text. A hole prints on one line, so there is no place
  for the comment. If a codemod changed the code in the hole, the new code prints, and the comments
  come before it.
- An array of a function type that an alias pinned (ADR 0106) printed as
  `(a: T) => U[]` in emitted TypeScript. It has parentheses now.

## Alternatives rejected

- **Keep the list of nodes for comments, and correct it.** It is a second copy of
  every fold, and a new fold would have to change both.
- **Attach comments in the parser.** Every pass would carry nodes that only the
  formatter reads.

**Source:** `packages/compiler/src/format/`, `packages/compiler/src/doc/doc.mochi`,
`packages/compiler/src/lexer/str-scan.mochi`, `scripts/gen-prelude.ts`; guards in
`format/format.spec.mochi`, `format/surface.spec.mochi` and
`format/comments.spec.mochi`.
