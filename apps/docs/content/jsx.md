JSX is part of the language. A component is a function that takes props and gives markup.

```mochi
let Greeting = props => <p className="greeting">Hello, {props.name}</p>

let app =
  <main>
    <h1>Welcome</h1>
    <Greeting name="Ada" />
  </main>
```

Open this sample in the playground: the preview shows the value with the name `app`.

## Text

Write text between the tags as it is. Spaces inside a line stay. A line break and the indentation around it join two lines with one space, and mean nothing next to a tag or a brace:

```mochi
let app =
  <p>
    It's a long text, so it takes
    two lines. <b>This</b> stays apart.
  </p>
```

The characters `<`, `>`, `{` and `}` are not text. Write one as a string in braces, `{"<"}`, or as `&lt;` or `&gt;`. The other entities are `&amp;`, `&quot;`, `&apos;` and `&nbsp;`.

A `//` between two tags is also text. A comment goes inside the braces of a value.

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

In the braces of a child, each side of a condition can be markup, a string or a number. The empty string shows nothing:

```mochi
let Inbox = props =>
  <p>Inbox {props.count == 0 ? "" : <b>{props.count}</b>}</p>

let app = <Inbox count={3} />
```

In all other places, both sides must have the same type. `<></>` is the empty markup:

```mochi
let Badge = props => props.count > 0 ? <b>{props.count}</b> : <></>

let app = <div><Badge count={3} /><Badge count={0} /></div>
```

A `switch` works in the same way:

```mochi
type Page = | Loading | Ready(string)

let View = props => switch props.page {
  | Loading => <p>Loading…</p>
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

An element can leave out a prop that has a `?` or a default value:

```mochi
let Badge = (~label: string, ~tone: string = "gray", ~count?: number) =>
  <b className={tone}>{label} {count |> Option.mapOr("", show)}</b>

let app = <p><Badge label="Inbox" count={3} /> <Badge label="Sent" tone="blue" /></p>
```

## A component from a module

A tag can name a component of an imported module. The closing tag has the same name:

```mochi:layout.mochi
export let Page = props => <main>{props.children}</main>
```

```mochi:main.mochi
import * as Layout from "./layout"

export let app = <Layout.Page>Hello</Layout.Page>
```

## What it compiles to

Each tag becomes a call to `h`. Preact exports a function with that name, and any library with an `h` in the same form works. The Vite plugin adds `h` to each file. `mochi build` does not, so there you give the files an `h` yourself.

A fragment, `<>…</>`, becomes a call to `h` with the name `"Fragment"`. Preact wants its own `Fragment` in place of the name. The Vite plugin's `h` makes this change, and an `h` of your own must do the same:

```js
import { Fragment, h as preactH } from "preact";

const h = (tag, props, children) =>
  preactH(tag === "Fragment" ? Fragment : tag, props, children);
```
