# 0278 An extern says how its host fails

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0059](0059-js-extern-conventions.md), [ADR 0064](0064-curried-extern-hosts.md), [ADR 0155](0155-task-cooperative-cancellation.md)
- **Refs:** #324

## Context

A host can answer in ways that a Mochi type cannot say. `getElementById` gives `null`,
`new URL` throws, and a promise is rejected. An extern could claim
`Option<Element>` for the first, and the program then read `_tag` of `null`. For the other
two there was no way to write it, so each app had small JavaScript files that made the
`Option`, the `Result` or the `Task`.

`import.meta` and `import()` had no form at all.

## Decision

**Two words can stand before the host.** They say what the host does, and codegen changes
the result to the type of the signature.

| Extern | Emitted |
|---|---|
| `byId : D -> string -> Option<E> = nullable send "getElementById"` | `_opt($receiver["getElementById"]($a0))` |
| `parseUrl : string -> Result<Url, HostError> = try new "URL"` | `_try(() => new globalThis["URL"]($a0))` |
| `read : S -> string -> Result<Option<string>, HostError> = try nullable send "getItem"` | `_try(() => _opt(…))` |

- `nullable` reads `null` and `undefined` as `None`.
- `try` gives a `Result` with a `HostError`. It also works for a value, because a read of
  `localStorage` can throw.
- **The signature must show the type that the words give.** The parser rejects
  `nullable` without `Option<T>`, and `try` without `Result<T, HostError>`. So a word is
  never without effect, and the type is never a guess. The type must be written there: an
  alias of it does not count.
- The words can be in any order, and `fmt` prints `try nullable curried`.

**`HostError` is `{ name: string, message: string }`**, an alias in the prelude. A thrown
value that is not an error has the name `Error` and its text as the message. A module
cannot declare a type with this name.

**`Task.fromPromise : (() -> Promise<A>) -> Task<A, HostError>`.** It takes a function
because a task does nothing until it runs. An exception before the promise is an error of
the task too.

**`meta "env" "BASE_URL"` is `import.meta.env.BASE_URL`**, with dots, because Vite looks for
that text.

**`lazy "./pretty.js" "pretty"` is an `import()`** that starts when its task runs. Its type is
`Task<T, HostError>`, because the download can fail. Without the second name, `T` is the
module.

## Consequences

- An extern without these words has the same emit as before.
- The `.d.ts` of a host shows what the host itself returns, such as `string | null | undefined`.
- WebAssembly reports these externs and `Task.fromPromise` as unsupported. Since
  [ADR 0293](0293-wasm-imports-carry-the-host-words.md) it compiles `try` and `nullable`.
- `Task.fromPromise` does not give the signal of `Task.runWith` to its function. A host that
  can stop still needs a JavaScript function with a `Task` type.
- TypeScript output has no `.d.ts` for a host that only a `lazy` extern names.
- A `lazy` path is a path to a host file. The module graph does not follow it, so
  `mochi build` does not compile a `.mochi` file that only a `lazy` extern names. The Vite
  plugin does.
- A web worker needs no form: `new "./compile.worker.ts?worker" "default"` is the worker
  import of Vite.

## Rejected

- **Convert each `null` when the type says `Option`.** An extern can return a real `Option`
  today, and the same signature would then have two meanings.
- **Expressions for `import.meta` and `import()`.** The language would get two forms that
  only the host can give a type.
- **The JavaScript error as an opaque type.** Each program would need externs to read its
  message.
