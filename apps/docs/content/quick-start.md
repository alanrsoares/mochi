The fastest way to try Mochi is the [playground](https://alanrsoares.github.io/mochi/playground.html). It needs no installation. To compile files on your machine, follow the steps below.

## Make a project

You need [Bun](https://bun.sh) 1.5 or later.

```bash
bunx @mochi-lang/cli init my-app
cd my-app
bun install
bun start
```

`bun start` runs `main.mochi`, and `bun test` runs the tests in the `.spec.mochi` files.

## Write a program

Make a file with the name `hello.mochi` in the project:

```mochi:hello.mochi
let greet = name => "Hello, ${name}!"

export let message = greet("Mochi")
```

Compile it. The JavaScript goes to the terminal:

```bash
bunx mochi hello.mochi
```

```js
const greet = (name) => `Hello, ${name}!`;
export const message = greet("Mochi");
```

## Build files

`build` compiles a file and all the files it imports. It writes each `.js` file beside its source.

```bash
bunx mochi build hello.mochi
```

Now any JavaScript can import it:

```js
import { message } from "./hello.js";

console.log(message);
```

## Get TypeScript

`ts` prints TypeScript, and `dts` prints only the declarations:

```bash
bunx mochi ts hello.mochi
bunx mochi dts hello.mochi
```

## Format

```bash
bunx mochi fmt --write hello.mochi
```

The formatter has no options, so there is one style.
