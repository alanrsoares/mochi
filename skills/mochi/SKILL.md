---
name: mochi
description: Write idiomatic Mochi code, fix compiler diagnostics, and run the CLI, formatter, and test suite. Use when authoring or editing `.mochi` or `.spec.mochi` files.
---

# Writing Mochi

Mochi is a statically typed functional language with Hindley–Milner inference, row-polymorphic
records, and exhaustive variants. It compiles to JavaScript, strict TypeScript, and WebAssembly.

## Commands

```bash
bun main.mochi                 # run (with bunfig.toml preload)
bun test                       # run *.spec.mochi and *.spec.ts
bunx mochi check [file|dir]    # typecheck a file or project
bunx mochi fmt --write <file>  # format in place
bunx mochi build <entry.mochi> # emit JS (--emit=ts for TypeScript, --emit=wasm for Wasm)
```

Replay a failed property test without editing the spec:

```bash
MOCHI_CHECK_REPLAY=<seed>:<path> bun test <spec> -t "<title>"
```

## Write / Not

| Write | Not | Why |
|---|---|---|
| `opt \|> Option.unwrapOr(0)` | `Option.withDefault`, `Option.getOr`, `opt ?? 0` | Standard prelude name; no `??` operator |
| `x \|> f(a)` | `x -> f(a)` for stdlib functions | `\|>` passes `x` last (prelude convention); `->` passes `x` first |
| `"Hello, " ++ name` or `"Hello, ${name}"` | `"Hello, " + name` | `+` is numbers only |
| `"${show(n)} items"` | `"${n} items"` | Interpolation takes strings only |
| `xs \|> Array.get(0)` | `xs[0]` | Indexing returns `Option<a>` |
| `total - 1` | `total -1` | `-1` with a leading space is a negative literal |
| `do { log("a"); log("b") }` | `{ log("a"); log("b") }` | Bare braces make a record |
| `None` / `Some(v)` | `null` / `undefined` | Absence is `Option<a>`; use `nullable` on externs |
| `a \|\| (b && c)` | `a \|\| b && c` | `&&` and `\|\|` have equal left-to-right precedence |
| `let? x = res in …` / `let! x = task in …` | `try … catch` / `await` | Errors and async are `Result` and `Task` values |
| Omit record type annotation on helpers | Closed `type Point = …` when open rows fit | Written record types reject extra fields |

## Reference

- Site index for agents: <https://alanrsoares.github.io/mochi/llms.txt>
- Manual: <https://alanrsoares.github.io/mochi/docs/>
- Mistakes and limits: <https://alanrsoares.github.io/mochi/docs/mistakes/>
- Syntax cheatsheet: <https://alanrsoares.github.io/mochi/docs/cheatsheet/>
- Prelude types: <https://alanrsoares.github.io/mochi/docs/prelude/>
- JS / host library bindings: read `skills/mochi-bindings/SKILL.md` before writing `extern` declarations.
