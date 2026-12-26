# 0321 Names that the compiler makes up have a mark

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0047](0047-dollar-identifiers.md), [ADR 0161](0161-short-circuit-and-operator-resolution.md), [ADR 0256](0256-emitted-code-does-not-read-a-name-the-module-hides.md)

## Context

The compiler makes up names, and the source could write the same ones. The result was a wrong
value or a crash, often with no error:

- The parser named the parameter of a section `$s`, that of `>>` `$x`, and the source of a
  destructure `$d0`. So `let f = $s => (+ $s)` made `f(1)(2)` give 4.
- A name with a leading `$` meant "made up". So `export let $tone` did not export, and
  `mochi fmt` printed `let $q = …` as `let {  } = …`.
- A `switch` in an expression named its value `_v`, and one on a lazy list used `_b`, `_it` and
  `_done`. A source variable with that name gave the wrong value in an arm.
- `Str.length` called the helper `_Str_length` by that name, which a source binding can hide. A
  partial call of each other namespace function did the same.

Two other cases also gave a wrong value with no error. `{ __proto__: 1 }` printed as itself, and
in JavaScript that sets the prototype. A string dropped the `\` of an escape that it did not know,
so `"\u00e9"` was `u00e9`.

## Decision

- A name that the parser makes up starts with `$·`. The lexer does not read `·` in a name, and
  JavaScript does. `isInner` in `ast/names.mochi` is the one test for it, so a `$` name of the
  source is a usual name everywhere.
- A made-up name for a value starts with `$··`: the parameter of a section or of `f >> g`, the
  value of a pipe or of a destructured `let`, a labeled group, and the temporaries of the vector
  and wasm passes. A pattern that the parser took out of a tuple has one `·` and then its names,
  so a pass can tell the two apart.
- Codegen gets each temporary from `tempName`, which finds a free name. `_v` stays `_v` in a
  program that does not use it.
- A namespace helper that the program hides goes by its alias, as operators do (ADR 0161).
- The emitted code calls `_curry`, `_opt`, `_list`, `_host`, `_try`, `_recur`, `_done` and
  `_Task_fromPromise` by name. A binding with one of these names is a check error.
- The key `__proto__` prints as `["__proto__"]`.
- An unknown escape in a string is a lex error.

## Alternatives rejected

- **Make each helper name an error.** Simple, but it refuses about 160 names that work, and
  ADR 0161 permits them.
- **Give the eight helpers an alias too.** The text of an extern names some of them, so each place
  that prints or reads that text must know the alias. An error is enough for names that a program
  has no reason to use.
- **Add `\u` escapes.** A string can hold the character itself. The error leaves the way open.
