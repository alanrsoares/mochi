# 0279 Regular expressions are in the prelude

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0267](0267-a-unit-parameter-ends-the-call-to-a-host.md), [ADR 0278](0278-an-extern-says-how-its-host-fails.md)
- **Refs:** #324

## Context

Each program that needed a regular expression wrote its own externs for `RegExp`. A match in
JavaScript is an array with extra fields, and a group that took no part is `undefined`. So
the highlighter and the Markdown code of the docs app stayed in TypeScript.

A `RegExp` with the flag `g` also has state: `test` starts where the last call ended.

## Decision

The type `Regex` and a namespace with seven functions. The subject comes last.

| Function | Type |
|---|---|
| `Regex.make` | `string -> string -> Regex` |
| `Regex.parse` | `string -> string -> Result<Regex, HostError>` |
| `Regex.test` | `Regex -> string -> bool` |
| `Regex.find` | `Regex -> string -> Option<Match>` |
| `Regex.findAll` | `Regex -> string -> [Match]` |
| `Regex.replace` | `Regex -> string -> string -> string` |
| `Regex.replaceWith` | `Regex -> (Match -> string) -> string -> string` |

`Match` is `{ text: string, index: number, groups: [Option<string>] }`.

- **`make` throws and `parse` gives a `Result`.** A pattern in the source is right or wrong
  for every run, so its `Result` would be noise at each use. A pattern from a user is input.
- **No function depends on an earlier call.** `find` always gives the first match, and
  `findAll` and `replace` always take all of them. So the flag `g` has no effect.
- **`replace` puts its text as it is.** `$&` is two characters, as in `Str.replace`.
- **A `Regex` is a real `RegExp`**, so it can go to an extern, and its TypeScript type is
  `RegExp`. `make` and `parse` also give it the fields `pattern` and `options`. `==`,
  `compare` and `show` read the fields of a value, and a `RegExp` has none, so any two
  would be equal.

## Consequences

- `Regex` is a reserved name. A program with its own `extern type Regex` gets an error and
  must give the type another name.
- A pattern in a string needs two backslashes for one.
- WebAssembly reports each function as unsupported.
- `==` on two values that an extern made with `new "RegExp"` is still always true.

## Rejected

- **A literal such as `/a+/`.** It needs a rule to tell it from a division, and the
  formatter, the editor grammar and the lexer would all need that rule.
- **Named groups in the match.** Their type would depend on the pattern.
