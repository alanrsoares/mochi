```mochi
type Shape = | Circle(float) | Rect(float, float)

let area = shape => switch shape {
  | Circle(r) => pi * square(r)
  | Rect(w, h) => w * h
}

let total = [Rect(2, 3), Rect(4, 5)] |> map(area) |> reduce(add, 0) // => 26
```

There are no type annotations here, and every value has a type. If you remove one of the two cases of the `switch`, the program does not compile.

Open **JavaScript output** below any sample in this manual to see what the compiler makes from it.

## What you get

- **Inference.** The compiler finds the types of your functions. You can write a type anywhere, but you rarely must.
- **Pattern matching.** A `switch` names each case of a value, and the compiler tells you which one you forgot.
- **No null and no exceptions.** A value that can be absent is an [Option](option-and-result). A step that can fail is a [Result](option-and-result).
- **JavaScript that you can read.** Functions stay functions, records are objects, arrays are arrays.
- **TypeScript that checks.** The compiler can also emit TypeScript, or only the declarations, so typed code can import a Mochi module.

## What it is for

Mochi fits the parts of a program that are mostly logic: a parser, a set of business rules, the state of a screen. It uses the packages you already have, and a project can adopt it one file at a time.

This site is an example. Its pages are written in Mochi and use Preact and Tailwind. The compiler is also written in Mochi.

## Before you use it

Mochi is a pre-release. The syntax can change, and the packages are not on npm yet. The compiler is a binary that you download, or a clone of the repository. See the [quick start](quick-start).

## How to read this manual

Start with [Values and functions](values-and-functions) and go down the list. Each page takes a few minutes. A sample that runs on its own has a link to the playground, where you can change it.
