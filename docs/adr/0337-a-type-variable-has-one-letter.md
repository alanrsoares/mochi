# 0337 A type variable has one letter

- **Status:** Accepted
- **Date:** 2026-12-29
- **Refs:** #477, #478, #479

## Context

Each lower-case type name that was not a primitive was a type variable. `{ ok: boolean }` compiled,
and then the field accepted each value. In a constructor the same name gave an error that said to
declare a parameter `boolean`. A person or an agent that knows TypeScript writes `boolean` first.

`type Outcome = Result<number, string>` did not parse, with an error about a name or about JSX. The
same type in parentheses did work.

## Decision

- A type variable that no declaration names has one letter: `a`, `e`. A longer lower-case name must be
  a primitive, or a parameter of the `type` or the `extern` that contains it.
- Any other one is `unknown type 'boolean'`, with a suggestion when a name is near. Near is a small
  edit distance, a name that starts with the other (`boolean` and `bool`, `str` and `string`), or a
  type of the module that has the same letters (`shape` and `Shape`).
- `type Name = Generic<A, B>` and `type Name = Module.Type` are aliases, because no constructor can
  have that form. `type X = Name` still declares a constructor.
- Such an alias ends its statement, so only a `<` that touches the name starts its arguments, and the
  old form `Generic a` is not read there. The next line can start with `<Card />` or `(`.
- The name of a type starts with a capital letter. A lower-case one was read as a variable, so no
  program could use the type.
- A swap of two letters is one mistake for each suggestion, so `Array.mpa` suggests `map`. A member
  that is not near any other one gets the list of the members.
- `Map.entries` gives the pairs, as `Dict.entries` does.

## Consequences

- A program that used a long type variable in an annotation must use one letter, or name it in the
  declaration. Three annotations in this repository changed.
- An unknown name with a capital letter is still a type without a definition. It fits no other type,
  so its first use gives an error.
