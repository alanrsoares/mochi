The fastest way to try Mochi is the [playground](https://alanrsoares.github.io/mochi/playground.html). It needs no installation. To compile files on your machine, use one of the two ways below.

## Clone the repository

You need [Bun](https://bun.sh). This way gives you everything: the compiler, the formatter, the examples and the editor extension.

```bash
git clone https://github.com/alanrsoares/mochi
cd mochi
bun install
```

## Write a program

Make a file with the name `hello.mochi`:

```mochi:hello.mochi
let greet = name => "Hello, ${name}!"

export let message = greet("Mochi")
```

Compile it. The JavaScript goes to the terminal:

```bash
bun run mochi hello.mochi
```

```js
const greet = (name) => `Hello, ${name}!`;
export const message = greet("Mochi");
```

## Build files

`build` compiles a file and all the files it imports. It writes each `.js` file beside its source.

```bash
bun run mochi build hello.mochi
```

Now any JavaScript can import it:

```js
import { message } from "./hello.js";

console.log(message);
```

## Get TypeScript

`ts` prints TypeScript, and `dts` prints only the declarations:

```bash
bun run mochi ts hello.mochi
bun run mochi dts hello.mochi
```

## Format

```bash
bun run mochi fmt --write hello.mochi
```

The formatter has no options, so there is one style.
