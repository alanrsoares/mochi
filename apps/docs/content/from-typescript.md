You know most of Mochi if you know TypeScript. This page shows what looks different.

## Side by side

| TypeScript | Mochi |
|---|---|
| `const n = 1;` | `let n = 1` |
| `const add = (a: number, b: number) => a + b;` | `let add = (a, b) => a + b` |
| `` `Hello, ${name}` `` | `"Hello, ${name}"` |
| `a === b` | `a == b` |
| `cond ? a : b` | `cond ? a : b` |
| `items.map(f).filter(g)` | `items \|> map(f) \|> filter(g)` |
| `[...items, x]` | `[...items, x]` |
| `{ ...user, age: 1 }` | `{ ...user, age: 1 }` |
| `type Id = string;` | `type Id = string` |
| `Array<number>` | `[number]` |
| `(a: number) => string` | `number -> string` |
| `T \| undefined` | `Option<T>` |
| `void` | `()` |

## No `return`, no statements

The body of a function is one expression, and its value is the result. Name a step with `let … in`:

```mochi
let total = (price, count) =>
  let net = price * count in
  let tax = net * 0.2 in
  net + tax

let a = total(10, 3) // => 36
```

## Values do not change

There is no assignment. To change a record, make a copy with the new field. To repeat work, use `map`, `filter`, `reduce` or a [loop](loops).

```mochi
let user = { name: "Ada", visits: 1 }
let later = { ...user, visits: user.visits + 1 }
let a = later.visits // => 2
```

## `==` compares the content

Two records or arrays with the same content are equal. There is no `===`.

```mochi
let a = { x: 1, tags: ["new"] } == { x: 1, tags: ["new"] } // => true
```

## A tagged union is a variant

```ts
type Shape =
  | { kind: "circle"; r: number }
  | { kind: "rect"; w: number; h: number };

const area = (shape: Shape): number => {
  switch (shape.kind) {
    case "circle":
      return Math.PI * shape.r ** 2;
    case "rect":
      return shape.w * shape.h;
  }
};
```

```mochi
type Shape =
  | Circle(r: number)
  | Rect(w: number, h: number)

let area = shape => switch shape {
  | Circle(r) => pi * square(r)
  | Rect(w, h) => w * h
}
```

Add a case to the type, and each `switch` that does not have it stops compiling. See [Pattern matching](pattern-matching).

## No `undefined`

A value that can be absent has the type `Option`. You must handle the empty case before you can use the value:

```mochi
let label = items => switch Array.head(items) {
  | Some(first) => "starts with ${first}"
  | None => "empty"
}

let a = label(["tea", "milk"]) // => "starts with tea"
let b = label([]) // => "empty"
```

`Option.unwrapOr` does the work of `??`, and `Option.map` the work of `?.`. See [Option and Result](option-and-result).

## Errors are values

A function that can fail returns a `Result`. There is no `try` and no `throw`. The type tells the caller which errors are possible.

## No `async`

[Task](task) takes the place of a promise, and `let!` the place of `await`.

## Functions take arguments one at a time

Give a function fewer arguments than it takes, and you get a function that waits for the others. This is what makes [pipes](pipes) work.

```mochi
let add = (a, b) => a + b
let addTen = add(10)
let a = addTen(5) // => 15
```

A function that is missing an argument is therefore not an error at the call. The error comes where you use the result.

## Types come from the code

There is no `any` and no cast. You can write a type on a binding, but you seldom need to. See [Types and inference](types).
