The packages `@mochi-lang/bun`, `@mochi-lang/json`, `@mochi-lang/query` and `@mochi-lang/web` give a program a web server, a database and requests, and `@mochi-lang/drizzle` adds Postgres. The server and the database run on [Bun](https://bun.sh). Requests and sockets also work in a browser.

## A server with a database

This program keeps notes. `GET /notes` gives them as JSON, and `POST /notes` adds the text of the request:

```mochi:notes.mochi
import { log } from "@mochi-lang/bun/cli"
import { Request, serve, textReply } from "@mochi-lang/bun/server"
import { open, rows, run } from "@mochi-lang/bun/sqlite"
import { JArr, JStr, stringify } from "@mochi-lang/json"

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
import { asString, field } from "@mochi-lang/json"

let textOf = row => field("text", row) |> Option.flatMap(asString)
```

A column that is not there, or that has another type, is a `None`.

## Queries with types

With `@mochi-lang/query` you say once which columns a table has. The compiler then checks each query, and a row is a record:

```mochi:tasks.mochi
import { all, change } from "@mochi-lang/bun/query"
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
} from "@mochi-lang/query"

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

## Drizzle and Postgres

[Drizzle](https://orm.drizzle.team) keeps the schema of a database in a TypeScript file, and `drizzle-kit` makes the migrations from it. `@mochi-lang/drizzle` reads the same file, and runs the queries of `@mochi-lang/query` on SQLite or Postgres. This is `schema.ts`:

```ts
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export const books = sqliteTable("books", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  readAt: integer("read_at", { mode: "timestamp_ms" }),
})
```

This is `db.ts`, which makes the connection. Give it the schema:

```ts
import { drizzle } from "drizzle-orm/bun-sqlite"
import * as schema from "./schema"

export const db = drizzle("books.sqlite", { schema })
```

Now make the Mochi side. Do it again after each change of the schema. In a test or in CI, add `--check`: the command then fails when the file is not current.

```bash
bunx mochi-drizzle schema.ts schema.mochi
```

The file has a type for each column, each row and each new row:

```mochi:schema.mochi
// Made by `mochi-drizzle` from the Drizzle schema. Do not edit it.

import * as Q from "@mochi-lang/query"
import { Change, Column, Pick, Table } from "@mochi-lang/query"

export type BooksTable =
  | BooksTable
export let booksTable : Table<BooksTable> = Q.table("books")

export let books : { id: Column<BooksTable, number>, title: Column<BooksTable, string>, readAt: Column<BooksTable, Option<number>> } = {
  id: booksTable->Q.column("id", Q.number),
  title: booksTable->Q.column("title", Q.text),
  readAt: booksTable->Q.column("read_at", Q.optional(Q.number))
}

export type BooksRow = { id: number, title: string, readAt: Option<number> }
/// Reads each column.
export let booksRow : Pick<BooksTable, BooksRow> = Q.pick((c0, c1, c2) =>
  {
    id: c0,
    title: c1,
    readAt: c2
  })->Q.get(books.id)->Q.get(books.title)->Q.get(books.readAt)

export type NewBooks = { id?: number, title: string, readAt?: number }
/// Adds a row. A field that is not there gets the default of its column.
export let addBooks : NewBooks -> Change<BooksTable> = (row: NewBooks) =>
  booksTable->Q.insert(
    [
      ...Q.toSome(books.id, row.id),
      books.title->Q.to(row.title),
      ...Q.toSome(books.readAt, row.readAt |> Option.map(value => Some(value)))
    ]
  )
```

A program uses it like this:

```mochi:books.mochi
import { all, change, Database } from "@mochi-lang/drizzle"
import { find, is, orderBy, to, up, update, where } from "@mochi-lang/query"
import { addBooks, books, booksRow, booksTable } from "./schema.mochi"

extern db : Database = "./db.ts" "db"

let add = title => change(db, addBooks({ title }))

let finish = (id, now) => change(db, booksTable->update([books.readAt->to(Some(now))], books.id->is(id)))

let unread = all(db, booksTable->find(booksRow)->where(books.readAt->is(None))->orderBy([up(books.title)]))
```

- `all`, `first` and `change` give a `Task`, because Postgres answers later. SQLite has the same functions.
- `addBooks` does not compile without a `title`. The other fields can stay away, and get their defaults.
- A date is a number of milliseconds since 1970.
- `changeAll` takes a list, such as `[step(addBooks({ title })), step(other)]`, and does all of it or nothing.
- A column that Mochi has no type for, such as a `bigint`, is not in the file. A comment there says so.

## All or nothing

`atomic` keeps all that a function does, or nothing when it gives an `Err`:

```mochi:boxes.mochi
import { atomic, run } from "@mochi-lang/bun/sqlite"
import { JNum } from "@mochi-lang/json"

let move = (db, from, to) =>
  atomic(db, () =>
    let? _ = run(db, "UPDATE boxes SET count = count - 1 WHERE id = ?", [JNum(from)]) in
    run(db, "UPDATE boxes SET count = count + 1 WHERE id = ?", [JNum(to)]))
```

## Send a request

```mochi:request.mochi
import { get, request } from "@mochi-lang/web/http"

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
import { Closed, connect, Opened, Received } from "@mochi-lang/web/socket"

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
} from "@mochi-lang/bun/server"

let started =
  serveSockets(3000, _ => Task.of(textReply(404, "no page")), (client, event) => switch event {
    | Joined => client->subscribe("room")
    | Said(text) => client->sayToOthers("room", text)
    | Left => ()
  })
```

A browser lets each site open a socket to your server. If a client can do something that others must not do, make it prove who it is first.
