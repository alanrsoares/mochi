`@mochi-lang/test` has the functions for tests. [Bun](https://bun.sh) runs them. A project from `mochi init` is ready for tests.

## Write a test

Put the tests in a file that ends in `.spec.mochi`, beside the file that they test:

```mochi:price.mochi
export let withTax = price => price * 1.5

export let parsePrice = text => switch Str.toNumber(text) {
  | Some(price) when price >= 0 => Ok(price)
  | Some(_) => Err("a price cannot be negative")
  | None => Err("not a number: ${text}")
}
```

```mochi:price.spec.mochi
import { assertEq, ok, test } from "@mochi-lang/test"
import { parsePrice, withTax } from "./price.mochi"

test("tax makes a price higher", () => ok(withTax(10) > 10))

test("a price is a number", () => {
  assertEq(Ok(12), parsePrice("12"));
  parsePrice("tea") |> assertEq(Err("not a number: tea"))
})
```

`bun test` runs every spec. To run one, name the file. `-t` runs only the tests with this text in their title:

```bash
bun test
bun test price.spec.mochi
bun test price.spec.mochi -t "is a number"
```

## The assertions

| Assertion | It fails when |
|---|---|
| `assertEq(want, got)` | the two values have different contents |
| `ok(condition)` | the condition is `false` |
| `throws(() => work())` | the function does not throw |

The value that you expect comes first. So a pipe ends with the assertion: `got |> assertEq(want)`.

The type of an assertion is `()`. To make several of them in one test, put them in braces with semicolons.

## Test a table of cases

`testEach` makes one test for each row:

```mochi:sizes.spec.mochi
import { assertEq, testEach } from "@mochi-lang/test"

let size = n => n > 100 ? "large" : "small"

testEach("size", [(1, "small"), (100, "small"), (101, "large")], ((n, want)) =>
  assertEq(want, size(n)))
```

If the rows are records with a field `label`, that text is in the title of each test.

## Test with random values

`check` calls your function with 100 random values. Say what is true for every value:

```mochi:reverse.spec.mochi
import { array, assertEq, check, int } from "@mochi-lang/test"

check("two reversals change nothing", array(int), items =>
  assertEq(items, Array.reverse(Array.reverse(items))))
```

When it finds a value that fails, it looks for a smaller one, and shows that as the counterexample.

`int`, `nat`, `float`, `bool` and `text` make simple values. `array`, `option`, `result`, `pair` and `triple` put values together. `constant(1)` always gives `1`. `oneof` chooses between generators, so `oneof([constant(1), constant(2)])` gives `1` or `2`. `mapArb` and `filterArb` change what comes out. `checkRuns(400, title, values, fn)` sets the number of runs.

## Test every state

Random values can miss a case. If a state changes only by a few actions, `checkModel` can try them all, in every order:

```mochi:door.spec.mochi
import { checkModel } from "@mochi-lang/test/model"

type Door = Open | Closed | Locked
type Action = Push | Pull | Turn

let step = (door, action) => switch (door, action) {
  | (Closed, Push) => Open
  | (Open, Pull) => Closed
  | (Closed, Turn) => Locked
  | (Locked, Turn) => Closed
  | _ => door
}

checkModel(100, "a locked door does not open", {
  start: { door: Closed, wasLocked: false },
  actions: [Push, Pull, Turn],
  step: (s, action) =>
    { door: step(s.door, action), wasLocked: s.door == Locked },
  invariant: s => !(s.wasLocked && s.door == Open)
})
```

`step` must be pure. The `invariant` says what is true in every state. When it is false, the test prints a shortest list of actions that leads there.

The first argument is the highest number of states. A search that finds more of them fails, because it did not see them all.

## Test a task

`testTask` runs a [Task](task), and an `Err` fails the test:

```mochi:task.spec.mochi
import { assertEq, testTask } from "@mochi-lang/test"

let load = id => Task.of("user ${show(id)}")

testTask("load gives a name", load(7) |> Task.map(assertEq("user 7")))
```

`testEachTask` and `checkTask` do the same for a table and for random values.

## Replace a service

A function that reads a file or the time is hard to test. Give it a record with the functions that it needs:

```mochi:page.mochi
export let pageSize = env => env.readText("page_size.txt") |> Option.unwrapOr("25")

export let page = env => { size: pageSize(env), at: env.now() }
```

You write no type for `env`. The compiler finds the fields that the function uses, also through the functions that it calls. The test passes its own record:

```mochi:page.spec.mochi
import { assertEq, test } from "@mochi-lang/test"
import { page } from "./page.mochi"

test("a page has 25 rows when there is no file", () =>
  page({ readText: _ => None, now: () => 0 })
    |> assertEq({ size: "25", at: 0 }))
```

A record with no `now` does not compile:

```mochi,fail
let pageSize = env => env.readText("page_size.txt") |> Option.unwrapOr("25")
let page = env => { size: pageSize(env), at: env.now() }

let wrong = page({ readText: _ => None })
```
