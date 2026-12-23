Each file is a module. `export` makes a name available to other files, and `import` takes it.

```mochi:shapes.mochi
export type Shape = | Circle(float) | Rect(float, float)

export let area = shape => switch shape {
  | Circle(r) => pi * square(r)
  | Rect(w, h) => w * h
}

let secret = 42
```

```mochi:main.mochi
import { Rect, area } from "./shapes"

export let size = area(Rect(3, 4))
```

`secret` has no `export`, so no other file can use it. The path has no `.mochi` at the end.

An import carries its type. The compiler checks `area(Rect(3, 4))` in `main.mochi` as if both files were one.

## Import the whole module

```mochi:report.mochi
import * as Shapes from "./shapes"

let describe = shape => switch shape {
  | Shapes.Circle(_) => "a circle"
  | Shapes.Rect(_, _) => "a rectangle"
}

export let text = describe(Shapes.Circle(2))
```

This is useful when two modules use the same names.

## Import a type

A type is imported by name, like a value:

```mochi:label.mochi
import { Shape, area } from "./shapes"

export let label : Shape -> string = shape => "area ${show(area(shape))}"
```

The type does not bring its cases. Import the cases that you use, as `main.mochi` does with `Rect`. If a type and its case have the same name, the import brings both.

After `import * as Shapes`, the type is `Shapes.Shape`.

## Import a file for its effects

`import` with only a path runs the file and gives you no names. It works for a Mochi module, and for a stylesheet or a JavaScript file:

```mochi
import "./start"
import "./index.css"
```

A path with an extension other than `.mochi` goes to the output as you wrote it. Your bundler or your runtime loads that file. The imports in the output have the same order as in the source.

TypeScript checks these imports too. With Vite, `vite/client` has the types for stylesheets.

## Rules

- Each top-level name is declared once in a file. An import counts as a declaration.
- Two files cannot import each other. Move the shared part to a third file.
- The order of the bindings in a file does not matter for functions that call each other.

## Compile all the files

Give the compiler the first file. It finds the others:

```bash
bun run mochi build main.mochi
```
