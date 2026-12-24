A `Task` is asynchronous work that has not started yet. Its type has two parts: `Task<number, string>` gives a number, or fails with a string.

```mochi
let program =
  let! a = Task.delay(100, 20) in
  let! b = Task.of(22) in
  Task.of(a + b)

let app = Task.run(program)
```

`let!` waits for a task and names its value. If the task fails, the whole program fails with that error, and the steps after it do not run. It does what `await` does in JavaScript, and the error stays in the type.

## Nothing runs before Task.run

A task is a description. You can store it, pass it to a function, or combine it with others. `Task.run` starts the work and gives a JavaScript promise of a [Result](option-and-result).

If you run the same task two times, the work happens two times.

## Make a task

| Function | Makes |
|---|---|
| `Task.of(value)` | a task that succeeds with the value |
| `Task.fail(error)` | a task that fails |
| `Task.fromResult(result)` | a task from a `Result` that you already have |
| `Task.fromPromise(() => promise)` | a task from a JavaScript promise |
| `Task.delay(ms, value)` | a task that waits, then succeeds |

Work such as a network request comes from JavaScript. You state its type with an `extern`, and `Task.fromPromise` makes the promise a task:

```mochi
type User = { id: number, name: string }

extern fetchUser : number -> Promise<User> = "./api.js" "fetchUser"

let userName = id =>
  Task.fromPromise(() => fetchUser(id)) |> Task.map(user => user.name)
```

The request starts when the task runs. If the promise is rejected, the task fails with a `HostError`: a record with the `name` and the `message` of the JavaScript error.

## Handle an error

`Task.mapErr` changes the error. `Task.recover` replaces a failure with another task:

```mochi
extern fetchName : number -> Task<string, string> = "./api.js" "fetchName"

let nameOrGuest = id => fetchName(id) |> Task.recover(_ => Task.of("guest"))
```

`Task.match` takes one function for each outcome. The result cannot fail:

```mochi
extern fetchName : number -> Task<string, string> = "./api.js" "fetchName"

let message = id =>
  fetchName(id) |> Task.match(name => "Hello, ${name}", error => "Sorry: ${error}")
```

## Several tasks at once

`Task.traverse` runs one task for each item, all at the same time. The results have the order of the items.

```mochi
extern fetchName : number -> Task<string, string> = "./api.js" "fetchName"

let names = Task.traverse(fetchName, [1, 2, 3])
```

`Task.all` does the same for an array of tasks. Both fail at the first error. `Task.race` takes the first task that ends, with success or with failure.

## Steps with different errors

All the steps of one task have the same error type. Use `Task.mapErr` to turn each error into a case of your own [variant](variants):

```mochi
type LoadError = | Network(string) | Invalid(string)

extern download : string -> Task<string, string> = "./api.js" "download"
extern parse : string -> Task<number, string> = "./api.js" "parse"

let load = url =>
  let! text = download(url) |> Task.mapErr(e => Network(e)) in
  parse(text) |> Task.mapErr(e => Invalid(e))
```
