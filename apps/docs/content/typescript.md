A Mochi file can be one module in a TypeScript project. The TypeScript side sees normal functions with exact types.

The `@mochi-lang/*` packages are not on npm yet. Until they are, this setup works for an app inside the Mochi repository, such as [this documentation site](https://github.com/alanrsoares/mochi/tree/main/apps/docs). In another project, commit the output of `mochi build` or `mochi ts`.

## What TypeScript sees

```mochi:prices.mochi
export type Item = { name: string, price: number }
export type Sale = | Percent(rate: number) | Fixed(amount: number)

export let total = (items: [Item]) =>
  items |> map(item => item.price) |> reduce(add, 0)

export let cheapest = (items: [Item]) => Array.minBy(item => item.price, items)
```

`mochi dts prices.mochi` prints the declarations. This is a part of them:

```ts
export type Item = { name: string; price: number };
export type Sale =
  | { _tag: "Percent"; rate: number }
  | { _tag: "Fixed"; amount: number };
export declare const total: (items: Item[]) => number;
export declare const cheapest: (items: Item[]) => Option<Item>;
```

| Mochi | TypeScript |
|---|---|
| `number`, `string`, `bool` | `number`, `string`, `boolean` |
| `[a]` | `A[]` |
| `(a, b)` | `[A, B]` |
| a record | an object type |
| a variant | a union with a `_tag` field |
| `Option<a>` | `{ _tag: "Some", value } \| { _tag: "None" }` |
| `Result<a, e>` | `{ _tag: "Ok", value } \| { _tag: "Err", error }` |
| `()` | `undefined` |

## Import the file

Write a declaration beside each module:

```bash
bun run mochi dts --write src
```

Let TypeScript read them, in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "allowArbitraryExtensions": true
  }
}
```

Now the import has types:

```ts
import { cheapest, total } from "./prices.mochi";

const sum: number = total([{ name: "tea", price: 3 }]);
```

Write the declarations again after you change what a module exports.

## With Vite

```ts
import { mochiPlugin } from "@mochi-lang/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [mochiPlugin()],
});
```

[JSX](jsx) calls `h`. The plugin puts an `h` for Preact at the top of each compiled module. For another library, give your own lines: `mochiPlugin({ jsxPragmaHeader: "…" })`.

## With Bun

Put the loader in `bunfig.toml`, and Bun runs a `.mochi` import directly:

```bash
preload = ["@mochi-lang/bun/preload"]
```

## Or generate TypeScript

`mochi ts` prints the program as TypeScript that passes `tsc --strict`. `mochi build --emit=ts` does it for a file and all its imports.
