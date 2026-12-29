## The compiler finds the types

Mochi checks the types of a whole program, and you do not have to write them. From `x * 2` the compiler knows that `x` is a number.

```mochi
let double = x => x * 2
let shout = text => Str.toUpper(text) ++ "!"
let first = (a, b) => a
```

Hover a name in your editor or in the playground to see its type. For the three functions above:

| Function | Type | Meaning |
|---|---|---|
| `double` | `number -> number` | takes a number, returns a number |
| `shout` | `string -> string` | takes a string, returns a string |
| `first` | `a -> b -> a` | works for any two types, returns the first |

A small letter stands for "any type". `first` never looks inside its arguments, so it accepts all of them.

## A mistake does not compile

```mochi,fail
let double = x => x * 2
let wrong = double("two")
```

A name with a typing error gets a suggestion:

```mochi,fail
let greeting = "hello"
let loud = Str.toUpper(greetnig)
```

## Write a type

Put a type after a colon. This helps at the edge of a module, where the type is documentation for the reader.

```mochi
let clamp : number -> number -> number -> number =
  (low, high, value) => max(low, min(high, value))

let a = clamp(0, 10, 25) // => 10
```

A parameter can have a type too: `(value: number) => value + 1`.

If the type and the code do not agree, the code does not compile:

```mochi,fail
let name : string = 42
```

## Basic types

| Type | Values |
|---|---|
| `number` | `1`, `2.5`, `-3`. Every number is a JavaScript number. |
| `string` | `"text"` |
| `bool` | `true`, `false` |
| `()` | `()`, the result of a function that only has an effect |
| `[number]` | an array of numbers |
| `(string, number)` | a pair |
| `{ name: string }` | a record |
| `string -> number` | a function |

`int` and `float` are other names for `number`. They tell the reader what you mean, and the compiler treats them the same.

## Name a type

`type` names a shape. The name is an alias, so any record with exactly these fields is a `User`:

```mochi
type User = { name: string, age: number }

let ada : User = { name: "Ada", age: 36 }
let greet = (user: User) => "Hello, ${user.name}"

let a = greet(ada) // => "Hello, Ada"
```

A field with `?` may be absent. When you read it, you get an `Option`:

```mochi
type Item = { label: string, detail?: string }

let plain : string -> Item = label => { label }
let full : string -> string -> Item = (label, detail) => { label, detail }

let a = plain("tea").detail // => None
let b = full("tea", "green").detail // => Some("green")
```

A record type can also stand in an annotation without a name. Use this for a type that only one function needs:

```mochi
let shout = (post: { title: string, tag?: string }) => Str.toUpper(post.title)

let a = shout({ title: "Mochi" }) // => "MOCHI"
```

Type names and type parameters start with a capital letter. A parameter goes in angle brackets:

```mochi
type Labelled<A> = { label: string, value: A }

let count : Labelled<number> = { label: "Items", value: 3 }
```

A name can also stand for a type with its arguments:

```mochi
type Outcome = Result<number, string>

let half = (n: number) => n > 1 ? Ok(n / 2) : Err("too small")
let a : Outcome = half(4) // => Ok(2)
```

## A fixed set of strings

A type can list the strings that it allows, as in TypeScript:

```mochi
type Size = "small" | "medium" | "large"

let pixels = (size: Size) => switch size {
  | "small" => 12
  | "medium" => 16
  | "large" => 24
}

let a = pixels("medium") // => 16
```

The compiler checks that the `switch` has every string of the type. For any other `string`, a `switch` needs a last case, `_`. When each case needs its own data, use [variants](variants).

## There is no any

Mochi has no `any` type and no cast. JavaScript values enter through an `extern`, where you state their type once. The compiler trusts that statement, so it is the one place where a wrong type can get in.
