## Errors and their fixes

### `+` is only for numbers

```mochi,fail
let wrong = "Hello, " + "Ada"
```

Join strings with `++`, or put the value inside: `"Hello, ${name}"`.

### A number in a string

```mochi,fail
let wrong = "${3} items"
```

Use `show`:

```mochi
let right = "${show(3)} items" // => "3 items"
```

### The value comes last

```mochi,fail
let wrong = Array.map([1, 2, 3], n => n + 1)
```

The functions of the library take the value that they work on as the last argument. A [pipe](pipes) puts it there:

```mochi
let right = [1, 2, 3] |> map(n => n + 1) // => [2, 3, 4]
```

### `->` and `|>` are different

```mochi,fail
let wrong = [1, 2, 3] -> map(n => n + 1)
```

`x |> f(a)` calls `f(a, x)`. `x -> f(a)` calls `f(x, a)`, for your own functions that take the value first.

### There is no `items[0]`

```mochi,fail
let wrong = [1, 2, 3][0]
```

`Array.get` gives an [Option](option-and-result), because the item can be absent:

```mochi
let right = [1, 2, 3] |> Array.get(0) // => Some(1)
```

### A minus with no space after it

```mochi,fail
let total = 10
let wrong = total -1
```

`-1` with a space before it and none after it is a negative number. Write `total - 1`.

### Several steps in one case

```mochi,fail
extern log : string -> () = global "console" "log"

let wrong = ready => switch ready {
  | true => { log("start"); log("work") }
  | false => log("wait")
}
```

In a case, braces make a record. Write `do` before them:

```mochi
extern log : string -> () = global "console" "log"

let right = ready => switch ready {
  | true => do { log("start"); log("work") }
  | false => log("wait")
}
```

### `null` and `undefined`

```mochi,fail
let wrong = null
```

A value that can be absent is an `Option`: `None` or `Some(value)`. An extern with `nullable` turns `null` into `None`.

### A field too many

```mochi,fail
type Point = { x: number, y: number }
let sum = (point: Point) => point.x + point.y

let wrong = sum({ x: 1, y: 2, z: 3 })
```

A type that you write has exactly its fields. Leave the type out, and the function takes any record that has `x` and `y`.

## Results that surprise

### `&&` and `||` have the same precedence

They group from the left, so `a || b && c` is `(a || b) && c`. In JavaScript it is `a || (b && c)`. Write the parentheses.

```mochi
let mixed = true || false && false // => false
let clear = true || (false && false) // => true
```

### Too few arguments give a function

A call with fewer arguments is not an error. The error comes later, where you use the result. The message then has the words "a call may be missing an argument".

```mochi
let add = (x, y) => x + y
let addOne = add(1)

let result = addOne(2) // => 3
```

### `==` compares the contents

Two arrays or records with the same contents are equal. There is no operator for identity.

```mochi
let same = [1, 2] == [1, 2] // => true
```

### Numbers are JavaScript numbers

There is one type for whole numbers and fractions. A division by zero gives `Infinity`, and not an error.

```mochi
let half = 1 / 2 // => 0.5
let close = 0.1 + 0.2 == 0.3 // => false
```

### An extern can be wrong

The compiler trusts the type of an [extern](externs). If JavaScript gives another value, the program fails later, and far from the extern.

## What Mochi does not have

| It is not there | Use this |
|---|---|
| assignment and `var` | a new binding, or a [loop](loops) with state |
| `if`, `for` and `while` | `cond ? a : b`, `switch`, `map`, `reduce`, [loop](loops) |
| `return` | the last expression is the result |
| classes and `this` | records, [variants](variants) and functions |
| `throw` and `try … catch` | [Result](option-and-result), and `try` on an extern |
| `async` and `await` | [Task](task) with `let!` |
| `any` and casts | [Json](server), or an extern with the type that you expect |
| two functions with one name and different types | two names, or a variant |
| two files that import each other | a third file with the shared part |
| native programs | [JavaScript](command-line) or [WebAssembly](webassembly) |

WebAssembly has its own limits: an export cannot take or give a `Set`, a `Map`, a `Dict`, a `List` or a `Task`. See [WebAssembly](webassembly).
