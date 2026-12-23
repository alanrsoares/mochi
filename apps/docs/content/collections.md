| Write | Type | Use it for |
|---|---|---|
| `[1, 2, 3]` | `[number]` | a sequence, the usual choice |
| `#{1, 2, 3}` | `Set<number>` | unique values |
| `#{"a": 1}` | `Map<string, number>` | values by key |
| `@{1, 2, 3}` | `List<number>` | a sequence that is computed on demand |

None of them changes in place. A function that adds an item gives you a new collection.

## Arrays

```mochi
let scores = [4, 8, 15, 16]

let doubled = scores |> map(n => n * 2) // => [8, 16, 30, 32]
let large = scores |> filter(n => n > 5) // => [8, 15, 16]
let total = scores |> reduce(add, 0) // => 43
let count = length(scores) // => 4
```

`map`, `filter`, `reduce` and `length` work on arrays. The other functions are in `Array`:

```mochi
let words = ["pear", "fig", "apple"]

let sorted = Array.sort(words) // => ["apple", "fig", "pear"]
let shortest = words |> Array.minBy(Str.length) // => Some("fig")
let place = words |> Array.findIndex(word => word == "fig") // => Some(1)
let long = words |> Array.some(word => Str.length(word) > 4) // => true
let numbered = words |> Array.mapIndexed((word, i) => "${show(i + 1)} ${word}") // => ["1 pear", "2 fig", "3 apple"]
let more = Array.append("kiwi", words) // => ["pear", "fig", "apple", "kiwi"]
let numbers = Array.range(1, 4) // => [1, 2, 3]
```

Join arrays with `...`:

```mochi
let middle = [2, 3]
let all = [1, ...middle, 4] // => [1, 2, 3, 4]
```

### Read an item

There is no `items[0]`. The item can be absent, so `Array.get` gives an [Option](option-and-result):

```mochi
let items = ["a", "b"]

let first = Array.get(0, items) // => Some("a")
let ninth = Array.get(9, items) // => None
```

## Sets

```mochi
let tags = #{"new", "sale", "new"}

let count = Set.size(tags) // => 2
let onSale = tags |> Set.has("sale") // => true
let more = tags |> Set.add("gift") |> Set.size // => 3
```

The empty set is `Set.empty`, because `#{}` is the empty map.

## Maps

```mochi
let stock = #{"apples": 3, "pears": 0}

let apples = stock |> Map.get("apples") // => Some(3)
let plums = stock |> Map.getOr(0, "plums") // => 0
let after = stock |> Map.set("plums", 9) |> Map.keys // => ["apples", "pears", "plums"]
```

Keys are compared by their contents, so a record or a tuple is a good key. A [lazy list](#lazy-lists) is not: comparing it stops the program. Make it an array with `toArray` first.

`Dict` is a map with string keys that is a plain object in JavaScript. Use it for JSON-like data that you send to JavaScript.

## Lazy lists

A `List` computes an item only when something needs it. It can be infinite, if you take a part of it:

```mochi
let powers = iterate(n => n * 2, 1) |> take(6) |> toArray // => [1, 2, 4, 8, 16, 32]
```

Nothing runs before `toArray`. The functions for lists are in `List`:

```mochi
let squares =
  range(1, 1000000)
    |> List.map(square)
    |> List.filter(n => mod(n, 2) == 0)
    |> take(3)
    |> toArray
// => [4, 16, 36]
```

This computes eight squares, not a million: `take` asks for one more item before it stops.

## Each collection has its own functions

`map` is for arrays. With a list, you get an error that names the function to use:

```mochi,fail
let wrong = @{1, 2, 3} |> map(n => n + 1)
```
