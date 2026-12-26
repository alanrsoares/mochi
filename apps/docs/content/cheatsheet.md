All the syntax on one page. For the details, open the page of each topic in the list of pages.

## Values

```mochi
let n = 42
let price = 9.5
let name = "Ada"
let hello = "Hello, ${name}" // => "Hello, Ada"
let yes = true
let nothing = ()

let typed : number = 1
```

## Functions

```mochi
let double = x => x * 2
let add = (a, b) => a + b
let addOne = add(1)
let noInput = () => 42

let area = (~w: number, ~h: number = 1) => w * h
let a = area(~w = 3, ~h = 2) // => 6

let total = price =>
  let tax = price * 0.2 in
  price + tax
```

## Operators

```mochi
let sum = 1 + 2 * 3 // => 7
let rest = 7 % 3 // => 1
let text = "a" ++ "b" // => "ab"
let both = true && !false // => true
let same = [1, 2] == [1, 2] // => true
let pick = sum > 5 ? "big" : "small" // => "big"
let halved = [2, 4] |> map((/ 2)) // => [1, 2]
```

## Pipes

```mochi
let result = [1, 2, 3, 4] |> filter(x => x > 2) |> map(x => x * 10)
let a = result // => [30, 40]

let shout = Str.trim >> Str.toUpper
let b = shout(" hi ") // => "HI"
```

## Collections

```mochi
let array = [1, 2, 3]
let more = [0, ...array] // => [0, 1, 2, 3]
let set = #{1, 2}
let ages = #{"ada": 36, "alan": 41}
let lazy = @{1, 2, 3}
let pair = (1, "one")
let swap = ((a, b)) => (b, a)
let b = swap(pair) // => ("one", 1)
let sum = ((a, (b, c))) => a + b + c
```

## Records

```mochi
type User = { name: string, age: number, email?: string }

let ada = { name: "Ada", age: 36 }
let older = { ...ada, age: ada.age + 1 }
let a = older.age // => 37

let greet = ({ name }) => "Hi ${name}"
let b = greet(ada) // => "Hi Ada"
```

## Variants and `switch`

```mochi
type Shape =
  | Circle(r: number)
  | Rect(w: number, h: number)
  | Dot

let describe = shape => switch shape {
  | Circle(r) when r > 10 => "big circle"
  | Circle(_) => "circle"
  | Rect(w, h) => "${show(w)} by ${show(h)}"
  | Dot => "dot"
}

let a = describe(Rect(2, 3)) // => "2 by 3"

let size = items => switch items {
  | [] => "none"
  | [_] => "one"
  | [_, ..._] => "many"
}

let b = size([1, 2]) // => "many"
```

## Loops

```mochi
let sumTo = n =>
  loop (i = 1, total = 0) {
    i > n ? total : recur(i + 1, total + i)
  }

let a = sumTo(4) // => 10
```

## Option and Result

```mochi
let first = Array.head([1, 2]) |> Option.unwrapOr(0)
let a = first // => 1

let parse = text => switch Str.toNumber(text) {
  | Some(n) => Ok(n)
  | None => Err("not a number: ${text}")
}

let sum = (x, y) =>
  let? a = parse(x) in
  let? b = parse(y) in
  Ok(a + b)

let b = sum("1", "2") // => Ok(3)
```

## Task

```mochi
let work =
  let! n = Task.of(20) in
  let! m = Task.delay(10, n + 1) in
  Task.of(n + m)

let running = Task.run(work)
```

## JSX

```mochi
let Item = props => <li className="item">{props.text}</li>

let app =
  <ul>
    {map(text => <Item key={text} text={text} />, ["tea", "milk"])}
  </ul>
```

## JavaScript

```mochi
extern type Element
extern now : () -> number = global "Date" "now"
extern readFile : string -> string = "./files.js" "readFile"
extern text : Element -> string = get "textContent"
extern click : Element -> () = send "click"
```

## Modules

```mochi:math.mochi
export let double = x => x * 2
```

```mochi:app.mochi
import { double } from "./math"
import * as Maths from "./math"

export let a = double(2) + Maths.double(3)
```

## Comments

```mochi
// a note for the reader of the code
/// documentation, shown on hover
let documented = 1
```
