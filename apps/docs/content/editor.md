Mochi has an extension for VS Code, and for editors that take VS Code extensions. It is not in the marketplace yet, so you build it from the repository.

```bash
git clone https://github.com/alanrsoares/mochi
cd mochi
bun install
bun run build:ext
```

Start VS Code with the extension on:

```bash
code --extensionDevelopmentPath="$PWD/packages/vscode" .
```

## What it does

- **Errors as you type**, with their exact position. A misspelled name has a quick fix.
- **Types on hover.** You see the type that the compiler found, and the `///` comment of the definition.
- **Completion** for names, record fields, the functions of a module such as `Array.`, and the props of a component.
- **Go to definition**, also into another file and into the prelude.
- **Find references and rename**, in all the files that import the name.
- **Format** the document, in the same style as `mochi fmt`.
- **Unused bindings** as a warning. Start the name with `_` to keep it.

## Document your code

A comment with three slashes goes with the definition below it, and shows on hover:

```mochi
/// The price with tax, in cents.
let withTax = price => round(price * 1.2)

let a = withTax(100) // => 120
```

## If the server stops

Run the command **mochi: Restart Language Server**.
