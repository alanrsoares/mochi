## Records

A record groups values by name.

```mochi
let ada = { name: "Ada", age: 36 }

let name = ada.name // => "Ada"
```

You cannot change a record. Copy it with `...` and give the fields that are different:

```mochi
let ada = { name: "Ada", age: 36 }
let older = { ...ada, age: 37 }

let a = older.age // => 37
let b = ada.age // => 36
```

A copy can also have new fields, when the type of the record is known:

```mochi
let ada = { name: "Ada", age: 36 }
let member = { ...ada, role: "admin" }

let a = member.role // => "admin"
```

When a field and a variable have the same name, write it once:

```mochi
let makeUser = (name, age) => { name, age, active: true }

let a = makeUser("Lin", 29) // => { name: "Lin", age: 29, active: true }
```

## Functions ask only for what they use

A function that reads `item.price` accepts any record with a numeric `price`. You do not declare an interface, and the other fields do not matter.

```mochi
let withTax = item => item.price * 1.5

let book = withTax({ price: 20, title: "Notes" }) // => 30
let ticket = withTax({ price: 10, seat: "4B", row: 7 }) // => 15
```

A record without the field does not compile:

```mochi,fail
let withTax = item => item.price * 1.5
let wrong = withTax({ title: "Notes" })
```

## Take a record apart

Name the fields in the parameter or in a `let`:

```mochi
let area = ({ width, height }) => width * height

let a = area({ width: 3, height: 4 }) // => 12
```

## Fields that can be absent

A `?` after the name means that you can leave the field out. When you read it, you get an [Option](option-and-result), so the compiler makes you handle the absent case.

```mochi
type Profile = { name: string, website?: string }

let link = (profile: Profile) => Option.unwrapOr("no website", profile.website)

let a = link({ name: "Ada" }) // => "no website"
let b = link({ name: "Lin", website: "lin.dev" }) // => "lin.dev"
```

## Extend a type

```mochi
type Named = { name: string }
type Employee = { ...Named, role: string }

let lin : Employee = { name: "Lin", role: "Engineer" }
```

## Tuples

A tuple holds a fixed number of values by position. The values can have different types.

```mochi
let entry = ("apples", 3)
let label = ((name, count)) => "${show(count)} ${name}"

let a = label(entry) // => "3 apples"
```

Note the double parentheses. `(name, count) => …` is a function with two parameters. `((name, count)) => …` is a function with one parameter, a pair.

Use `_` for a part that you do not need:

```mochi
let middle = ((_, value, _)) => value

let a = middle((1, 2, 3)) // => 2
```

A tuple is fine for two values that clearly belong together. For more, a record with names is easier to read.
