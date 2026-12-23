Most loops are a `map`, a `filter` or a `reduce`. When those do not fit, use `loop`.

```mochi
let firstLarge = (limit, numbers) =>
  loop (i = 0) {
    switch Array.get(i, numbers) {
      | None => None
      | Some(n) => n > limit ? Some(n) : recur(i + 1)
    }
  }

let a = firstLarge(10, [3, 8, 12, 40]) // => Some(12)
```

`loop (i = 0)` starts with `i` equal to 0. `recur(i + 1)` starts the body again with a new `i`. When the body gives a value without `recur`, the loop ends with that value.

No variable changes in your code. In the JavaScript output, it is a `while` loop.

## Several values

Give `recur` one argument for each name:

```mochi
let fibonacci = n =>
  loop (i = 0, current = 0, next = 1) {
    i == n ? current : recur(i + 1, next, current + next)
  }

let a = fibonacci(10) // => 55
```

## Collect results

Add to an array with `...`. The compiler turns this into a `push`, so it does not copy the array each time.

```mochi
let collatz = start =>
  loop (n = start, steps = []) {
    n == 1
      ? [...steps, 1]
      : recur(mod(n, 2) == 0 ? n / 2 : n * 3 + 1, [...steps, n])
  }

let a = collatz(6) // => [6, 3, 10, 5, 16, 8, 4, 2, 1]
```

## recur comes last

`recur` must be the last thing that the body does. This does not compile, because the addition would come after it:

```mochi,fail
let sum = numbers =>
  loop (i = 0) {
    switch Array.get(i, numbers) {
      | None => 0
      | Some(n) => n + recur(i + 1)
    }
  }
```

Keep the total as a second value of the loop instead.

## Recursion

A top-level function can call itself, and functions can call each other in any order:

```mochi
let isEven = n => n == 0 ? true : isOdd(n - 1)
let isOdd = n => n == 0 ? false : isEven(n - 1)

let a = isEven(10) // => true
```

Recursion is a good fit for trees. For a long sequence, use `loop`, because it never fills the stack.

## Effects

To run an effect for each item, use `Array.forEach`:

```mochi
extern log : string -> () = global "console" "log"

let logAll = names => names |> Array.forEach(name => log(name))
```

When there is no array, use a loop that ends with `()`. It has no result, so it can stand before other statements:

```mochi
extern log : string -> () = global "console" "log"

let countdown = start => {
  loop (n = start) {
    n == 0
      ? ()
      : do {
        log(show(n));
        recur(n - 1)
      }
  };
  log("Go")
}
```
