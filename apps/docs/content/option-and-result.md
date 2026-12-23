Mochi has no `null`, and its own code does not throw. Two types from the library take their place.

## Option

An `Option` is `Some(value)` or `None`. Functions that can find nothing return it.

```mochi
let users = #{"ada": 36, "lin": 29}

let describe = name => switch Map.get(name, users) {
  | Some(age) => "${name} is ${show(age)}"
  | None => "${name} is unknown"
}

let a = describe("ada") // => "ada is 36"
let b = describe("sam") // => "sam is unknown"
```

You cannot use the value before you handle `None`:

```mochi,fail
let users = #{"ada": 36}
let nextYear = Map.get("ada", users) + 1
```

These functions are shorter than a `switch`:

```mochi
let price = Some(20)

let doubled = price |> Option.map(n => n * 2) // => Some(40)
let amount = price |> Option.unwrapOr(0) // => 20
let missing = None |> Option.unwrapOr(0) // => 0
```

## Result

A `Result` is `Ok(value)` or `Err(error)`. Use it when the caller must know why something failed.

```mochi
type SignupError = | NameMissing | TooYoung(age: number)

let checkName = name => name == "" ? Err(NameMissing) : Ok(name)
let checkAge = age => age < 18 ? Err(TooYoung(age)) : Ok(age)

let a = checkName("Ada") // => Ok("Ada")
let b = checkAge(12) // => Err(TooYoung(12))
```

The error is a normal value. Here it is a [variant](variants), so the compiler checks that you handle each error.

`Result.map` changes the value and leaves an error as it is. `Result.mapErr` does the opposite.

```mochi
let half = n => mod(n, 2) == 0 ? Ok(n / 2) : Err("${show(n)} is odd")

let a = half(10) |> Result.map(n => n + 1) // => Ok(6)
let b = half(7) |> Result.map(n => n + 1) // => Err("7 is odd")
```

## Several steps

`let?` takes the value out of an `Ok`. If it is an `Err`, the function stops there and gives that `Err`.

```mochi
let half = n => mod(n, 2) == 0 ? Ok(n / 2) : Err("${show(n)} is odd")

let eighth = n =>
  let? a = half(n) in
  let? b = half(a) in
  half(b)

let ok = eighth(40) // => Ok(5)
let stopped = eighth(20) // => Err("5 is odd")
```

`let?` works with `Option` too, and stops at `None`. All the steps must be of the same kind, and all the errors of the same type.

## Which one?

| Use | When |
|---|---|
| `Option` | absence is normal, and needs no explanation |
| `Result` | the caller needs the reason |
| [Task](task) | the step is asynchronous |
