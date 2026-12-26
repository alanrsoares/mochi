Four packages of the repository give a program a web server, a database and requests: `@mochi/bun`, `@mochi/json`, `@mochi/query` and `@mochi/web`. The server and the database run on [Bun](https://bun.sh). Requests and sockets also work in a browser.

## A server with a database

This program keeps notes. `GET /notes` gives them as JSON, and `POST /notes` adds the text of the request:

```mochi:notes.mochi
import { log } from "@mochi/bun/cli"
import { Request, serve, textReply } from "@mochi/bun/server"
import { open, rows, run } from "@mochi/bun/sqlite"
import { JArr, JStr, stringify } from "@mochi/json"

let jsonError = message => { name: "Json", message }

let list = db =>
  let? notes = rows(db, "SELECT id, text FROM notes ORDER BY id", []) in
  let? text = stringify(JArr(notes)) |> Result.mapErr(jsonError) in
  Ok({ status: 200, headers: [("content-type", "application/json")], body: text })

let add = (db, text) =>
  let? done = run(db, "INSERT INTO notes (text) VALUES (?)", [JStr(text)]) in
  Ok(textReply(201, show(done.lastId)))

let answer = (db, request: Request) => switch (request.method, request.path) {
  | ("GET", "/notes") => Task.fromResult(list(db))
  | ("POST", "/notes") =>
    let! text = request.body in
    Task.fromResult(add(db, text))
  | _ => Task.of(textReply(404, "no page"))
}

let started =
  let? db = open("notes.sqlite") in
  let? _ = run(db, "CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, text TEXT)", []) in
  serve(3000, answer(db))

let _ = switch started {
  | Ok(_) => log("http://localhost:3000/notes")
  | Err(error) => log(error.message)
}
```

`serve` gives each request to your function and sends the reply that its task gives. When the task fails, the client gets the status 500 and the error goes to the log, so the client never sees why.

Other machines in your network can reach the server too.

## Values and rows

Write `?` for each value, and give the values as a list. A value then stays a value: a text such as `'); DROP TABLE notes; --` cannot change the statement.

The compiler does not know the columns of your tables. So a row is `Json`, and you say what you expect in it:

```mochi:rows.mochi
import { asString, field } from "@mochi/json"

let textOf = row => field("text", row) |> Option.flatMap(asString)
```

A column that is not there, or that has another type, is a `None`.

## Queries with types

With `@mochi/query` you say once which columns a table has. The compiler then checks each query, and a row is a record:

```mochi:tasks.mochi
import { all, change } from "@mochi/bun/query"
import {
  column,
  down,
  find,
  get,
  insert,
  is,
  number,
  optional,
  orderBy,
  pick,
  Table,
  table,
  text,
  to,
  where
} from "@mochi/query"

type Tasks = Tasks

let tasks : Table<Tasks> = table("tasks")
let id = tasks->column("id", number)
let title = tasks->column("title", text)
let doneAt = tasks->column("done_at", optional(number))

let task = pick((id, title) => { id, title })->get(id)->get(title)

let open = db => all(db, tasks->find(task)->where(doneAt->is(None))->orderBy([down(id)]))

let add = (db, name) => change(db, tasks->insert([title->to(name)]))
```

`pick` takes a function, and each `get` reads one more column for it, in the same order. `open` gives a list of `{ id: number, title: string }`, or an `Err`.

- The type `Tasks` belongs to one table, so a column of another table does not compile here.
- `optional` is a column that can be empty. Its values are `Option`s, and `is(None)` finds the empty ones.
- `update` and `remove` always take a test. Write `everyRow` when you mean all rows.
- The compiler does not look at your database. A column that is not there is an `Err` when the query runs, and so is a value of another type.

A query reads one table. For more than one, use `rows` with SQL.

## All or nothing

`atomic` keeps all that a function does, or nothing when it gives an `Err`:

```mochi:boxes.mochi
import { atomic, run } from "@mochi/bun/sqlite"
import { JNum } from "@mochi/json"

let move = (db, from, to) =>
  atomic(db, () =>
    let? _ = run(db, "UPDATE boxes SET count = count - 1 WHERE id = ?", [JNum(from)]) in
    run(db, "UPDATE boxes SET count = count + 1 WHERE id = ?", [JNum(to)]))
```

## Send a request

```mochi:request.mochi
import { get, request } from "@mochi/web/http"

let load = url =>
  let! answer = get(url) in
  answer.status == 200
    ? Task.of(answer.body)
    : Task.fail({ name: "Status", message: show(answer.status) })

let save = (url, text) => request({ url, method: "POST", body: text })
```

A status such as 404 is an answer, so look at it. The task fails only when there is no answer.

## Sockets

A socket stays open, so the server can speak first. In the client, `connect` runs your function with each event:

```mochi:join.mochi
import { Closed, connect, Opened, Received } from "@mochi/web/socket"

let join = show =>
  connect("ws://localhost:3000/", event => switch event {
    | Opened => show("you are in")
    | Received(text) => show(text)
    | Closed(_, _) => show("the end")
  })
```

On the server, `serveSockets` takes one more function. This one sends what a client says to each other client:

```mochi:room.mochi
import {
  Joined,
  Left,
  Said,
  sayToOthers,
  serveSockets,
  subscribe,
  textReply
} from "@mochi/bun/server"

let started =
  serveSockets(3000, _ => Task.of(textReply(404, "no page")), (client, event) => switch event {
    | Joined => client->subscribe("room")
    | Said(text) => client->sayToOthers("room", text)
    | Left => ()
  })
```

A browser lets each site open a socket to your server. If a client can do something that others must not do, make it prove who it is first.
