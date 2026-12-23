JSX is part of the language. A component is a function that takes props and gives markup.

```mochi
let Greeting = props => <p className="greeting">{"Hello, "}{props.name}</p>

let app =
  <main>
    <h1>{"Welcome"}</h1>
    <Greeting name="Ada" />
  </main>
```

Open this sample in the playground: the preview shows the value with the name `app`.

## Text goes in quotes

Write text as a string in braces, `{"Hello, "}`. A single word also works without them, but the spaces and most punctuation do not.

## Values and lists

Braces hold an expression. For a list, use `map`:

```mochi
let Menu = props =>
  <ul>
    {map(item => <li key={item}>{item}</li>, props.items)}
  </ul>

let app = <Menu items={["Tea", "Coffee", "Water"]} />
```

A child is markup, a string or a number. Use `show` for other values.

## Conditions

Both sides of a condition must be markup. `<></>` is the empty markup:

```mochi
let Badge = props => props.count > 0 ? <b>{props.count}</b> : <></>

let app = <div><Badge count={3} /><Badge count={0} /></div>
```

A `switch` works in the same way:

```mochi
type Page = | Loading | Ready(string)

let View = props => switch props.page {
  | Loading => <p>{"Loading…"}</p>
  | Ready(title) => <h1>{title}</h1>
}

let app = <View page={Ready("Inbox")} />
```

## Props are checked

The compiler knows which fields a component reads. This one needs a `name`:

```mochi,fail
let Greeting = props => <p>{props.name}</p>

let app = <Greeting nome="Ada" />
```

Give the props a type to document them:

```mochi
type ButtonProps = { label: string, onClick: () -> () }

let Button = (props: ButtonProps) =>
  <button onClick={props.onClick}>{props.label}</button>

let app = <Button label="Save" onClick={() => ()} />
```

## What it compiles to

Each tag becomes a call to `h`. Preact exports a function with that name, and any library with an `h` in the same form works. Your build adds the import.

A fragment, `<>…</>`, becomes a call to `h` with the name `"Fragment"`. The Vite plugin adds an `h` that gives Preact its own `Fragment` for that name. In another build, wrap `h` in the same way.
