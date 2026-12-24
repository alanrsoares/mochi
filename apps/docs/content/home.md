```mochi
type Payment = | Card(string) | Cash | Voucher(string)

let label = payment => switch payment {
  | Card(number) => "card ${number}"
  | Cash => "cash"
  | Voucher(id) => "voucher ${id}"
}
```

## You can read what it writes

Each function becomes a function, and each case becomes a case. You get JavaScript, strict TypeScript or type declarations from the same source.

```mochi
type Shape =
  | Circle(r: number)
  | Rect(w: number, h: number)

let area = shape => switch shape {
  | Circle(r) => pi * square(r)
  | Rect(w, h) => w * h
}

export let total = shapes =>
  shapes |> map(area) |> reduce(add, 0)
```

## Types you do not write

The compiler finds the type of every value. A function says which fields it needs by using them, and any record that has those fields fits.

[Types and inference](types)

```mochi
let birthday = person => { ...person, age: person.age + 1 }

let ada = birthday({ name: "Ada", age: 36, id: 42 })
let a = ada.name // => "Ada"
let b = ada.age // => 37
```

## Read a program in the order it runs

Each function takes its subject last, so a pipe is a list of steps. No method chains, and no names for values that you use once.

[Pipes](pipes)

```mochi
let slug = title =>
  title
    |> Str.trim
    |> Str.toLower
    |> Str.split(" ")
    |> Str.join("-")

let a = slug(" Hello Mochi World ") // => "hello-mochi-world"
```

## Errors are in the type

A step that can fail returns a `Result`. `let?` goes on with the value, or stops at the first error. Nothing throws behind your back.

[Option and Result](option-and-result)

```mochi
let parse = text => switch Str.toNumber(text) {
  | Some(n) => Ok(n)
  | None => Err("not a number: ${text}")
}

let sum = (left, right) =>
  let? a = parse(left) in
  let? b = parse(right) in
  Ok(a + b)

let good = sum("20", "22") // => Ok(42)
let bad = sum("20", "two") // => Err("not a number: two")
```

## Components with checked props

JSX is part of the language. A component is a function, and it works with React, Preact, or anything else that has an `h` function.

[JSX](jsx)

```mochi
type Props = { label: string, count: number }

let Badge : Props -> VNode = props =>
  <span className="badge">{"${props.label}: ${show(props.count)}"}</span>

let app = <Badge label="Unread" count={3} />
```

## Your JavaScript stays

Give a package or a browser function a type, and call it. In the other direction, TypeScript imports a Mochi module and sees exact types.

[Use JavaScript from Mochi](externs)

```mochi
extern parseInt : string -> number -> number = global "parseInt"
extern largest : [number] -> number = variadic "Math" "max"

let widest = sizes => sizes |> map(s => parseInt(s, 10)) |> largest

let a = widest(["320px", "1280px", "768px"]) // => 1280
```
