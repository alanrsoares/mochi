An `extern` gives a Mochi name and a type to something that JavaScript has. After that, you call it like any other function.

## Import from a package or a file

```mochi
extern nanoid : number -> string = "nanoid" "nanoid"

let id = nanoid(10)
```

The first string is the module and the second is the name that it exports. The path of a file is relative to the Mochi file: `"./clock.js"`.

The compiler cannot look into the JavaScript. It trusts the type that you write, so a wrong type here gives a wrong value later.

## Globals

```mochi
extern random : () -> number = global "Math" "random"
extern parseInt : string -> number -> number = global "parseInt"

let half = parseInt("50", 10) / 2 // => 25
```

Give a global all its arguments in one call. `parseInt("50")` does not wait for the second one, as a Mochi function does. To fix an argument, write a function: `text => parseInt(text, 10)`.

## Objects

Give the object a type with `extern type`. Mochi knows nothing about its content, so only your externs can use it.

```mochi
extern type Document
extern type Element

extern document : Document = global "document"
extern setTitle : Document -> string -> () = set "title"
extern root : Document -> Element = get "documentElement"
extern scrollTo : Element -> number -> number -> () = send "scrollTo"

let rename = title => document->setTitle(title)
let goToTop = () => document->root()->scrollTo(0, 0)
```

| Form | JavaScript |
|---|---|
| `get "name"` | `object.name` |
| `set "name"` | `object.name = value` |
| `send "name"` | `object.name(…)` |
| `new "Name"` | `new Name(…)` |
| `new "module" "Name"` | the same, with a class from a module |

The object is the first argument. `a->f(b)` is `f(a, b)`, so a chain of methods reads like JavaScript.

`global "document" "querySelector"` binds the method to its object, so `querySelector("main")` works with no object argument.

## A function that returns a function

A `()` in the type is a call of its own. Use it for a host that returns a function, such as a timer that returns its cleanup:

```mochi
extern startTick : (() -> ()) -> number -> () -> () = "./fx" "startTick"
```

`startTick(f, 100)` starts the timer and gives a function. Call that function to stop it.

## A class

```mochi
extern type Date

extern date : number -> Date = new "Date"
extern year : Date -> number = send "getUTCFullYear"

let a = date(0)->year() // => 1970
```

## Any number of arguments

`variadic` spreads an array into the call:

```mochi
extern largest : [number] -> number = variadic "Math" "max"

let a = largest([3, 9, 4]) // => 9
```

## `null` and `undefined`

If JavaScript can give you `null` or `undefined`, write `nullable` and an `Option` type:

```mochi
extern type Document
extern type Element

extern document : Document = global "document"
extern byId : Document -> string -> Option<Element> = nullable send "getElementById"

let hasMenu = document->byId("menu") |> Option.isSome
```

`null` and `undefined` become `None`, and each other value becomes `Some`. Without the word, Mochi does not look at the value, and a `null` is not a `None`.

## Exceptions

`try` catches what the JavaScript throws. The type is then a `Result` with a `HostError`, a record with the `name` and the `message` of the error:

```mochi
extern type Url

extern parseUrl : string -> Result<Url, HostError> = try new "URL"
extern host : Url -> string = get "host"

let hostOf = text => switch parseUrl(text) {
  | Ok(url) => host(url)
  | Err(error) => "not a URL: ${error.message}"
}
```

Mochi has no `catch`. Without `try`, an exception stops the program.

The two words go together. A browser that blocks storage throws when you read it, and a key that is not there gives `null`:

```mochi
extern type Storage

extern storage : Result<Storage, HostError> = try global "localStorage"
extern read : Storage -> string -> Result<Option<string>, HostError> = try nullable send "getItem"

let theme = switch storage |> Result.flatMap(s => s->read("theme")) {
  | Ok(Some(name)) => name
  | _ => "light"
}
```

## Promises

Give a function that returns a promise its honest type, and make a [Task](task) of it with `Task.fromPromise`:

```mochi
extern type Response

extern fetch : string -> Promise<Response> = global "fetch"
extern status : Response -> number = get "status"
extern text : Response -> Promise<string> = send "text"

let load = url =>
  let! response = Task.fromPromise(() => fetch(url)) in
  status(response) == 200
    ? Task.fromPromise(() => text(response))
    : Task.fail({ name: "Status", message: show(status(response)) })
```

A promise that is rejected gives a task that fails with a `HostError`. `fetch` does not fail for a status such as 404, so the program looks at the status.

## Load a module later

`lazy` imports a module when the task runs, not when the page loads. A bundler puts that module in a file of its own:

```mochi
extern prettyPrint : Task<string -> string, HostError> = lazy "./pretty.js" "prettyPrint"

let pretty = code => prettyPrint |> Task.map(print => print(code))
```

The second string is the name that the module exports. Without it, you get the whole module.

## `import.meta`

`meta` reads a value of `import.meta`. This is the address of the site in a Vite project:

```mochi
extern baseUrl : string = meta "env" "BASE_URL"

let logo = "${baseUrl}logo.svg"
```

## React and Preact

Hooks are externs too. The repository has them ready in `@mochi-lang/plugin-preact/hooks`, and [the site you are reading](https://github.com/alanrsoares/mochi/tree/main/apps/docs/src/components) uses them.

## Let a coding agent write it

The repository has [a skill for coding agents](https://github.com/alanrsoares/mochi/blob/main/skills/mochi-bindings/SKILL.md). It says how to turn a library into a small Mochi module, which traps to look for, and how to prove the result against the real library. Give your agent that file with the name of the library.
