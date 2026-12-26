---
name: mochi-bindings
description: Write idiomatic Mochi bindings for a JavaScript library, a host API or a tool. Use when a Mochi program needs an npm package, a browser, Bun or Node API that has no `@mochi/*` module, when raw `extern` lines spread through a program, or when reviewing a binding.
---

# Mochi bindings

A binding is a **deep module**: private `extern` lines below, and a small Mochi surface on top that a
Mochi programmer would have written. The compiler trusts every type of an `extern`, so a wrong one is a
silent lie. Each step below looks for lies.

The syntax of each `extern` form is in the manual: `apps/docs/content/externs.md` in the Mochi
repository, or <https://alanrsoares.github.io/mochi/docs/externs/>. Read it first.

## 1. Read the host

Read the `.d.ts` files and the source of the **installed version**, not your memory of the library.
For each function that you may bind, find out:

- what it throws or rejects with, and when. The error can come later than the call that caused it: a
  constructor accepts a wrong value, and a method throws;
- where it can give `null` or `undefined`;
- which arguments it leaves out or adds when it calls a callback;
- what the caller must stop or close, and whether the object works again after that.

Look for an existing module first: `ls packages` in the Mochi repository, then its `exports`.

Done when you can answer all four for each function on your list. Run a small script where the types
do not say it.

## 2. Choose the surface

List what a program does with the library, and bind only that. Ten functions that people call beat a
copy of the whole API. Then give each host shape its Mochi shape:

| The host has | The Mochi surface has |
|---|---|
| a call that throws because of its input | `Result<a, HostError>`, with `try` |
| an answer that says whether it is valid | `Result<a, YourProblem>`; read the answer as a private record |
| a promise | `Task<a, HostError>`, with `Task.fromPromise(() => …)` |
| `null` or `undefined` as an answer | `Option<a>`, with `nullable` |
| an object with methods or state | `extern type`, and functions that take it first, so `db->run(…)` reads well |
| a fixed set of strings | a union of strings: `type Level = "info" \| "warn"` |
| events, or one callback for many cases | one variant, and one function that gets it: `hear: Event -> ()` |
| an object of options | a record type with optional fields: `{ url: string, method?: string }` |
| an object with some fields missing | a private record type with optional fields; `answer.field` reads as an `Option` |
| a `Date` | a number of milliseconds; the `Date` stays private |
| data whose shape the library does not know | `Json` from `@mochi/json`, never a type variable |
| a listener, a timer or a subscription | a function that gives its cleanup: `() -> ()` |
| a unit such as milliseconds or pixels | the same number, with the unit in the doc comment |

A free type variable in a result (`string -> a`) is always a lie: the caller picks the type, and nobody
checks it.

Optional fields are for records that go to the host or come from it. In a record that you build
yourself, write `field: Option<a>`: an `Option` does not fit into an optional field, and a pattern
such as `{ field }` does not take one out.

If an object works only once, keep what describes it, and make a new object for each start.

Done when each function has a Mochi type, and no type says less than you learned in step 1.

## 3. Write it

- Export functions and types. Keep `extern` private, unless its type is already the surface.
- Begin the file with a `///` comment that says what the module is for. Each export gets one that says
  what its type cannot: units, order, what an `Err` means, who must clean up.
- Write a file `*.ts` next to the module only for what an `extern` form cannot say, such as turning
  host values into a variant. Let it throw, and put `try` on the `extern`.
- Read a host value by `get` on an opaque type when you need one or two fields of it.
- Pass values as arguments. Text that goes into SQL, HTML or a shell command is an injection.
- Use short names, such as `run` and `open`: a caller can write `import * as Sqlite`.

Traps, each one a bug that somebody had:

- **A callback type lists every argument that the host passes.** `array.map` passes three. If you list
  one, a caller who gives `add(1)` crashes. Bind the callback with all of them, or wrap the caller's
  function: `x => f(x)`. An argument that you do not use gets an `extern type`, because `()` in a
  callback's type starts a new call.
- **`global "fetch"` and `global "Date" "now"` read the global at load.** A test that replaces it
  changes nothing. For a global that a test or a page can replace, use `send` on `globalThis`:
  `extern self : Window = global "globalThis"` and `extern fetchFrom : Window -> … = send "fetch"`.
- **An argument that is optional** needs one `extern` for each number of arguments, with the same host
  name. A `None` is an object for the host, not `undefined`.
- **Two modules that one program uses together need different constructor names.** A `Received` in the
  client and another one in the server gave a false "non-exhaustive" error.

### When the binding must also run on WebAssembly

Check `docs/semantics.md` for what an `extern` can carry. Bindings meet these limits most:

- A record with optional fields does not cross. Make the options object with an `extern` for
  `new "Object"` and one `set` for each field.
- A type variable that nothing decides becomes unit. Name an `extern type` for it.
- `Set`, `Map` and `Dict` do not cross. `meta` and `lazy` are not there.

## 4. Prove it against the real host

Test the exported functions with the **real library**. A fake proves only that you agree with
yourself. Use one only for what the test machine does not have, such as a sound card.

Write the test as `*.spec.mochi` with `@mochi/test`. Cover each row of the table that you used: one
`Err` that the host really gives, one `None`, one callback, and the cleanup. If the module runs on
WebAssembly, run the same assertions there too (`packages/web/src/web.spec.ts` shows how).

A test of a callback keeps what it heard in a `cell` from `@mochi/web/cell`, and waits with `testTask`
and `Task.delay`.

Then break one `extern` on purpose, for example by removing `try` or `nullable`. A test must fail, or
the module must no longer compile. Put it back.

In the Mochi repository, `bun run lint:mochi '<glob>'` finds type errors, `bun test <folder>` runs the
tests, and `bun run mochi fmt --write <file>` formats one file.

Done when each exported function has run against the real host, and each failure from step 1 has a test.

## 5. Show it

Write one short program that a reader would want, and run it exactly as it is written, with
`bun --preload @mochi/bun/preload <file>.mochi`. In the Mochi
repository it goes into a page of `apps/docs/content` as a `mochi:<file>.mochi` block, because only
those can import a package, and `apps/docs/package.json` must depend on that package. Say in the text
what you left out of the surface.

## Read a good one

`packages/bun/sqlite.mochi` (errors, `Json`, an adapter), `packages/web/socket.mochi` (events as a
variant), `packages/web/audio.mochi` (objects, cleanup), `packages/node/files.mochi` (promises).
