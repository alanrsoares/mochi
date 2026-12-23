A pipe passes a value to a function. `x |> f` is `f(x)`, so a sequence of steps reads from left to right.

```mochi
let total =
  [12, 30, 8, 45]
    |> filter(n => n > 10)
    |> map(n => n * 2)
    |> reduce(add, 0)
// => 174
```

Without pipes, the same code reads from the inside out:

```mochi
let total = reduce(add, 0, map(n => n * 2, filter(n => n > 10, [12, 30, 8, 45]))) // => 174
```

## Why the data comes last

`filter(p)` with no array is a function that waits for the array. The pipe gives it that array. This is why library functions take their data as the last argument.

Write your own functions in the same order, and they fit in a pipe:

```mochi
let withTax = (rate, price) => price * (1 + rate)

let price = 100 |> withTax(0.5) // => 150
```

## When the value goes elsewhere

A `_` shows where the value goes:

```mochi
let between = (low, value, high) => value >= low && value <= high

let ok = 5 |> between(1, _, 10) // => true
```

## Put the value first

`->` puts the value in the first position. It is useful with JavaScript objects, whose methods take the object first.

```mochi
let subtract = (x, y) => x - y

let a = 10 -> subtract(3) // => 7
let b = 10 |> subtract(3) // => -7
```

`->` needs a call on its right. It binds tightly, like a method call: `"Total: " ++ order->label()` joins the text and the label.

## Build a function from steps

`compose` joins two functions. The second one runs first:

```mochi
let shout = compose(Str.toUpper, Str.trim)

let a = shout("  hey ") // => "HEY"
```

When there are more than two steps, a function with a pipe is easier to read:

```mochi
let slug = title => title |> Str.trim |> Str.toLower |> Str.replace(" ", "-")

let a = slug(" Hello world ") // => "hello-world"
```
