# 0268 JSX text is text

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0007](0007-jsx-desugar.md), [ADR 0112](0112-bootstrap-format-doc-hook.md)
- **Refs:** #324

## Context

The JSX plugin read the children of an element from the tokens of the language. The
lexer drops spaces, so `<p>Hello world 42</p>` compiled with no error to
`h("p", {}, ["Hello", "world", 42])`, which shows `Helloworld42`. A comma, an
apostrophe, an `…` or a keyword in the text was an error. The only safe way to write
text was a string in a hole, `{"Hello world 42"}`.

## Decision

The text between two tags is one string, by the rules of JSX in JavaScript and
TypeScript.

- Spaces inside a line stay. A line break and the blanks around it are layout: they
  join two lines of text with one space, and mean nothing next to a tag or a hole.
- All characters are text except `<`, `>`, `{` and `}`. So a quote, a number, `true`
  and `//` are text. A comment goes in a hole, above or after its expression.
- `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` and `&nbsp;` are entities. Any other name
  is an error that says to write the character itself, because source files are UTF-8.
- A stray `>`, `}` or `<` is an error that shows the string to write in its place.

**The lexer finds the text.** It gives one `TJsxText` token with the source of the text,
and keeps a stack of the elements and holes it is in. A `<` starts a tag when a name or
a `>` follows it and no expression ends before it. So `a <b` stays a comparison, and
`(<b)` stays an operator section. The parser joins the lines and decodes the entities.

**After a `(` the lexer reads one step more** (added 2026-12-24). `(<b>a</b>)` and the
tuple `(<br />, <hr />)` start with a tag, and `(<b)` or `(<b.x / 2)` is a section. It is a
tag when a `>`, a `/>`, a `{` or another name follows the name. In a section a `)` or an
operator follows the operand. So `(<a > b)` is a tag; it had no use as a section, because
it compares with a `bool`. The parser makes the same choice from the tokens.

**An element that never closes does not hide the file.** Its text would run to the end,
and an editor would lose each declaration below the line being typed. When the lexer
reaches the end or an error inside an element, it reads the source again, and a declaration at the
start of a line then ends the element. A program that compiles never takes this path.

**The formatter prints the text from the source.** It wraps only at a single space
between two words, because a line break there reads back as that space. It puts no line
break next to a space at the end of a text, because the break would remove the space. A
hole that has a comment keeps its braces, because outside them the comment is text.

## Consequences

- A child that was a bare number or `true` is now a string. A bare `"quoted"` child now
  shows its quotes. No program in this repository had one of these: the JS and the
  TypeScript of all 1,644 programs in `emit:snap` are the same.
- A `//` line between two children was a comment, and now it is text.
- The formatter does not change `{"text"}` to text.
- A line with a space at each side of its holes, `{a} {b} {c}`, has no place to wrap, so
  it can be longer than 80 columns.
- The lexer does not find an element's text inside a string interpolation when that text
  has an odd quote or a brace. An element there has no use.
- `Doc` has a new node, `DWrap`: a space that breaks only where the next word does not
  fit.
- Typed TSX prints text as `{"text"}`, as before.

## Rejected

- **Read the text back from the source in the parser.** The lexer fails on `'` or `…`
  before the parser runs, and `parse` takes only tokens.
- **All 253 entity names of JSX.** They are a large table for characters that a source
  file can hold.
