## Bindings

`let` gives a name to a value. The name always means that value: there is no assignment, and you cannot declare the same top-level name twice.

```mochi
let language = "Mochi"
let year = 2026
let ready = true
```

Text after `//` is a comment. A `///` comment documents the binding after it, and editors show it on hover.

## Functions

A function is a value, so you write it with `let` too. The part after `=>` is the result, and there is no `return`.

```mochi
let double = x => x * 2
let area = (width, height) => width * height
let answer = () => 42

let a = double(21) // => 42
let b = area(3, 4) // => 12
let c = answer() // => 42
```

One parameter needs no parentheses. Two or more do.

### Give fewer arguments

If you call a function with fewer arguments than it takes, you get a function that waits for the rest.

```mochi
let add = (x, y) => x + y
let addTen = add(10)

let result = addTen(5) // => 15
```

### Operators as functions

Put an operator in parentheses to use it as a function. The missing side is the argument.

```mochi
let doubled = [1, 2, 3] |> map((* 2)) // => [2, 4, 6]
let large = [5, 12, 8] |> filter((> 6)) // => [12, 8]
```

Subtraction is the exception: `(- 2)` is the number minus two.

### Operators on vectors

`+`, `-`, `*` and `/` also work on points and colours: records of numbers with the fields `x, y`, `x, y, z` or `x, y, z, w`. Each field gets the operator.

```mochi
type Point = { x: number, y: number }
let start : Point = { x: 1, y: 2 }
let speed : Point = { x: 10, y: 0 }

let next = start + speed * 0.5 // => { x: 6, y: 2 }

let move = (at: Point, by: Point, time: number) => at + by * time
let later = move(start, speed, 2) // => { x: 21, y: 2 }
```

Write the types of the parameters. Without a type, an operand is a number.

Read several fields at once with their letters. In an update, the same letters write them.

```mochi
type Place = { x: number, y: number, z: number }
let home : Place = { x: 1, y: 2, z: 3 }

let ground = home.xz // => { x: 1, y: 3 }
let moved = { ...home, xz: ground * 10 } // => { x: 10, y: 2, z: 30 }
```

The module `mochi:gpu` has the vector types, and functions such as `mix` and `length`. They are also what you write [shaders](shaders) with.

### Named arguments

A `~` before a parameter lets the caller name it. A named argument can have a default value, and then the caller can leave it out.

```mochi
let banner = (~text: string, ~mark: string = "!") => text ++ mark

let a = banner(~text="Hello") // => "Hello!"
let b = banner(~mark="?", ~text="Ready") // => "Ready?"
```

Named parameters come after the others. If a function has both kinds, a call must name at least one of them.

## Conditions

There is no `if` statement. A condition is an expression with two results:

```mochi
let size = n => n > 100 ? "large" : n > 10 ? "medium" : "small"

let a = size(50) // => "medium"
```

For more than two or three cases, use a [switch](pattern-matching).

`&&`, `||` and `not` combine conditions. In Mochi, `&&` and `||` have the same precedence and group from the left. Use parentheses when you mix them:

```mochi
let canEdit = (isOwner, isAdmin, isLocked) => (isOwner || isAdmin) && not(isLocked)

let a = canEdit(true, false, true) // => false
```

## Local names

`let … in` names a value inside an expression:

```mochi
let distance = (x1, y1, x2, y2) =>
  let dx = x2 - x1 in
  let dy = y2 - y1 in
  sqrt(dx * dx + dy * dy)

let d = distance(0, 0, 3, 4) // => 5
```

## Strings

Strings use double quotes. `${…}` puts a string inside another, and `++` joins two strings. `show` turns any value into a string.

```mochi
let name = "Ada"
let greeting = "Hello, ${name}!" // => "Hello, Ada!"
let joined = "a" ++ "b" // => "ab"
let count = "${show(3)} items" // => "3 items"
```

The functions for strings are in `Str`:

```mochi
let words = Str.split(" ", "one two three") // => ["one", "two", "three"]
let loud = Str.toUpper("quiet") // => "QUIET"
let found = Str.contains("two", "one two three") // => true
```

The string that you work on is the last argument. That is the rule for the whole library, because it makes [pipes](pipes) work.

## Compare values

`==` compares the contents of two values, not their identity:

```mochi
let same = [1, 2] == [1, 2] // => true
let point = { x: 1, y: 2 } == { y: 2, x: 1 } // => true
```

Both sides must have the same type:

```mochi,fail
let wrong = 1 == "1"
```

## Do several things

Most Mochi code computes a value. To run several effects in order, use braces with semicolons. The last expression is the result.

```mochi
extern log : string -> () = global "console" "log"

let greet = name => {
  log("Hello");
  log(name)
}
```

A `let` with a semicolon gives a name to the lines after it:

```mochi
extern log : string -> () = global "console" "log"

let greetAll = (first, second) => {
  let names = "${first} and ${second}";
  log("Hello, ${names}");
  names
}
```

`()` is the value that means "nothing useful". `ignore` throws away a result that you do not need.
