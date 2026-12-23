`switch` compares a value with patterns, from top to bottom. The first pattern that fits gives the result.

```mochi
let describe = n => switch n {
  | 0 => "none"
  | 1 => "one"
  | _ => "many"
}

let a = describe(1) // => "one"
```

`_` fits everything. A name also fits everything, and gives you the value.

## Nothing is forgotten

The patterns must cover all values. If they do not, the program does not compile, and the message names what is missing:

```mochi,fail
type Light = | Red | Amber | Green

let next = light => switch light {
  | Red => Green
  | Green => Amber
}
```

Avoid `_` when you match your own variants. If you list the cases, the compiler tells you when you add a new one.

## Variants

A pattern has the same form as the value:

```mochi
type Shape = | Circle(float) | Rect(float, float)

let area = shape => switch shape {
  | Circle(r) => pi * square(r)
  | Rect(w, h) => w * h
}

let a = area(Rect(3, 4)) // => 12
```

## Records

Name the fields that you need. A field can also have a fixed value:

```mochi
let fee = order => switch order {
  | { status: "cancelled" } => 0
  | { status: "express", weight } => 10 + weight
  | { weight } => weight
}

let a = fee({ status: "express", weight: 3 }) // => 13
let b = fee({ status: "standard", weight: 3 }) // => 3
```

## Arrays

`[]` is the empty array. `[first, ...rest]` is an array with at least one item.

```mochi
let summary = names => switch names {
  | [] => "Nobody"
  | [only] => only
  | [first, second] => "${first} and ${second}"
  | [first, ...rest] => "${first} and ${show(length(rest))} others"
}

let a = summary(["Ada", "Lin"]) // => "Ada and Lin"
let b = summary(["Ada", "Lin", "Sam"]) // => "Ada and 2 others"
```

## Two values at the same time

Put them in a tuple:

```mochi
type Hand = | Rock | Paper | Scissors

let play = (you, them) => switch (you, them) {
  | (Rock, Scissors) => "win"
  | (Paper, Rock) => "win"
  | (Scissors, Paper) => "win"
  | _ => you == them ? "draw" : "lose"
}

let a = play(Paper, Rock) // => "win"
let b = play(Rock, Rock) // => "draw"
```

## Extra conditions

`when` adds a condition to a pattern:

```mochi
let grade = score => switch score {
  | n when n >= 90 => "A"
  | n when n >= 75 => "B"
  | _ => "C"
}

let a = grade(80) // => "B"
```

The compiler does not study the condition, so a `switch` with `when` needs a last case that covers the rest.
