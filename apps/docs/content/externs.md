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
extern type Regex

extern regex : string -> string -> Regex = new "RegExp"
extern matches : Regex -> string -> bool = send "test"

let a = regex("^tea", "i")->matches("Tea time") // => true
```

## Any number of arguments

`variadic` spreads an array into the call:

```mochi
extern largest : [number] -> number = variadic "Math" "max"

let a = largest([3, 9, 4]) // => 9
```

## `null` and `undefined`

Mochi does not convert them. If JavaScript can give you `null`, do not write `Option` in the type: a `null` is not a `None`. Convert it in a small JavaScript file and import that:

```js
// storage.js
export const read = (key) => {
  const value = localStorage.getItem(key);
  return value === null ? { _tag: "None" } : { _tag: "Some", value };
};
```

```mochi
extern read : string -> Option<string> = "./storage.js" "read"

let theme = read("theme") |> Option.unwrapOr("light")
```

## Promises

A [Task](task) is a function that returns a promise of a `Result`. Write that function in JavaScript, and give it a `Task` type in Mochi:

```js
// api.js
export const fetchName = (id) => async () => {
  try {
    const response = await fetch(`/users/${id}`);
    if (!response.ok) return { _tag: "Err", error: `status ${response.status}` };
    const user = await response.json();
    return typeof user?.name === "string"
      ? { _tag: "Ok", value: user.name }
      : { _tag: "Err", error: "the user has no name" };
  } catch (error) {
    return { _tag: "Err", error: String(error) };
  }
};
```

```mochi
extern fetchName : number -> Task<string, string> = "./api.js" "fetchName"
```

Check the answer and catch the errors in the JavaScript. `fetch` does not fail for a status such as 404. Mochi has no `catch`, so an exception that crosses the border stops the program.

## React and Preact

Hooks are externs too. The repository has them ready in `@mochi/plugin-preact/hooks`, and [the site you are reading](https://github.com/alanrsoares/mochi/tree/main/apps/docs/src/components) uses them.
