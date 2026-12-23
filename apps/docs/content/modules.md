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

The cases of a variant are imported by name, like values. To name a type of another module, import the whole module:

```mochi:label.mochi
import * as Shapes from "./shapes"

export let label : Shapes.Shape -> string = shape => "area ${show(Shapes.area(shape))}"
```

## Rules

- Each top-level name is declared once in a file. An import counts as a declaration.
- Two files cannot import each other. Move the shared part to a third file.
- The order of the bindings in a file does not matter for functions that call each other.

## Compile all the files

Give the compiler the first file. It finds the others:

```bash
bun run mochi build main.mochi
```
