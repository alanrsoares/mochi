In a project that has `@mochi-lang/cli`, run the commands with `bunx mochi`. Without a project, `bunx @mochi-lang/cli` does the same.

| Command | What it does |
|---|---|
| `mochi init my-app` | makes a project with a program and a test |
| `mochi check` | checks every file of the folder, and writes nothing |
| `mochi app.mochi` | prints JavaScript |
| `mochi ts app.mochi` | prints TypeScript |
| `mochi dts app.mochi` | prints the type declarations |
| `mochi build app.mochi` | compiles the file and its imports, and writes a `.js` beside each one |
| `mochi fmt app.mochi` | prints the formatted source |
| `mochi codemod edit.ts --write "src/**/*.mochi"` | changes source files with a script |

A command that finds an error prints it with its position, and exits with a code that is not zero.

## `check`

Run `mochi check` after an edit. It finds the errors of each file and its imports, and prints nothing if there are none. It skips `node_modules` and hidden folders. To check less, give it files or folders: `mochi check src main.mochi`.

## `build`

| Option | Effect |
|---|---|
| `--emit=ts` | writes TypeScript in place of JavaScript |
| `--emit=wasm` | writes one [WebAssembly](webassembly) module |
| `--watch` | builds again after each change, with `--emit=wasm` |

## `fmt`

`--write` changes the files in place, and it takes one or more: `mochi fmt --write a.mochi b.mochi`. If it cannot read one of them, for example because a string has no end, it changes none. A statement that it does not understand stays as it is. The formatter has no options. It works on a file that has type errors, because it reads only the syntax.

## `dts`

`dts --write src` writes a declaration beside each module of a folder. See [Use Mochi from TypeScript](typescript).

## `codemod`

The script is a TypeScript module. It gets the syntax tree of each file and returns a new one. `--write` changes the files. Without it, the command only reports the files that would change, and `--check` also fails if there are any.

## Names that Mochi does not know

A name with no definition is an error, so a typing mistake does not reach the browser. To use names that JavaScript has, declare an [extern](externs). `--open`, or the line `"use open"` at the top of a file, turns the check off.
