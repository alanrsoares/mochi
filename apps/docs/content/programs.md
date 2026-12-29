`@mochi-lang/bun/cli` connects a program to the terminal. The program runs on [Bun](https://bun.sh).

## A complete program

This program prints the lines of its input that contain a word:

```mochi:find.mochi
import { args, error, exit, log, stdin } from "@mochi-lang/bun/cli"

let linesWith = (word, text) =>
  Str.split("\n", text) |> filter(line => Str.contains(word, line))

let find = word => switch linesWith(word, stdin()) {
  | [] => exit(1)
  | lines => log(Str.join("\n", lines))
}

let _ = switch args() {
  | [word] => find(word)
  | _ => do {
    error("Give one word: bun find.mochi WORD < FILE");
    exit(2)
  }
}
```

Run it in a project from `mochi init`:

```bash
bun find.mochi tea < drinks.txt
```

It prints the lines, and the status is 0. If no line has the word, the status is 1. With no word, it writes to standard error, and the status is 2.

## The functions

| Function | What it does |
|---|---|
| `args()` | gives the arguments after the name of the file, as `[string]` |
| `stdin()` | reads all the standard input, and waits until it ends |
| `log(text)` | writes a line to standard output |
| `error(text)` | writes a line to standard error |
| `exit(status)` | stops the program now, with this status |

A program that comes to its end has the status 0, so it needs no `exit`.

`log` takes a string. Use `show` for another value: `log(show(42))`.

## Keep the work in a function

`linesWith` takes the text and gives the lines. It does not know the terminal, so a [test](tests) can call it. Put such functions in their own file, because an import of `find.mochi` also runs the program.

## Read and write files

`@mochi-lang/node/files` reads and writes files as a [Task](task): `readText(path)`, `writeText(path, text)` and `removeFolder(path)`.

A short program can also read a file directly, with an [extern](externs). `try` turns an exception into a `Result`:

```mochi:size.mochi
import { args, error, exit, log } from "@mochi-lang/bun/cli"

extern readFile : string -> string -> Result<string, HostError> = try "node:fs" "readFileSync"

let path = args() |> Array.get(0) |> Option.unwrapOr("main.mochi")

let _ = switch readFile(path, "utf8") {
  | Ok(text) => log("${show(Str.length(text))} characters")
  | Err(problem) => do {
    error(problem.message);
    exit(1)
  }
}
```
