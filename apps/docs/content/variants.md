A variant is a type with a fixed set of cases. Each case has a name and can carry data.

```mochi
type Payment =
  | Cash
  | Card(last4: string)
  | Transfer(bank: string, reference: string)

let describe = payment => switch payment {
  | Cash => "Paid in cash"
  | Card(last4) => "Card ending in ${last4}"
  | Transfer(bank, reference) => "${bank}, ref. ${reference}"
}

let a = describe(Card("4242")) // => "Card ending in 4242"
```

You make a value with the name of the case. You read it with a [switch](pattern-matching).

## The compiler checks each case

Suppose that you add a case, `Voucher`, and forget to handle it:

```mochi,fail
type Payment = | Cash | Card(string) | Voucher(string)

let describe = payment => switch payment {
  | Cash => "Paid in cash"
  | Card(last4) => "Card ending in ${last4}"
}
```

The compiler finds every place that you must change.

## Make wrong states impossible

A record with several flags allows states that make no sense, such as `loading: true` together with an error. A variant has only the states that you name:

```mochi
type Page =
  | Loading
  | Failed(message: string)
  | Ready(title: string, items: [string])

let heading = page => switch page {
  | Loading => "Loading…"
  | Failed(message) => "Something went wrong: ${message}"
  | Ready(title, items) => "${title} (${show(length(items))})"
}

let a = heading(Ready("Inbox", ["one", "two"])) // => "Inbox (2)"
```

## Type parameters

A variant can hold a value of any type:

```mochi
type Tree<A> = | Leaf | Node(left: Tree<A>, value: A, right: Tree<A>)

let size = tree => switch tree {
  | Leaf => 0
  | Node(left, _, right) => size(left) + 1 + size(right)
}

let three = size(Node(Node(Leaf, 1, Leaf), 2, Node(Leaf, 3, Leaf))) // => 3
```

A type can refer to itself, as `Tree` does here. Two variants from the library, [Option and Result](option-and-result), have this form.

## What it looks like in JavaScript

A case is an object with a `_tag`:

```js
Card("4242"); // { _tag: "Card", last4: "4242" }
```

To work with a TypeScript union that already exists, choose the key and the values yourself:

```mochi
@tag("type")
type Event =
  | @as("click") Click(x: number, y: number)
  | @as("key") Key(code: string)

let describe = event => switch event {
  | Click(x, y) => "click at ${show(x)}, ${show(y)}"
  | Key(code) => "key ${code}"
}
```

`Click(1, 2)` is now `{ type: "click", x: 1, y: 2 }`.
