// The compiler finds a query that does not fit its table (ADR 0311).
import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { checkGraph } from "@mochi-lang/compiler/graph";

const HEAD = `import {
  column, everyRow, find, get, insert, is, number, optional, pick, Query, remove, Table, table, text, to, update, where
} from "@mochi-lang/query"
type Notes = Notes
type Users = Users
let notes : Table<Notes> = table("notes")
let users : Table<Users> = table("users")
let id = notes->column("id", number)
let body = notes->column("body", text)
let due = notes->column("due", optional(number))
let userName = users->column("name", text)
let note = pick((id, body) => { id, body })->get(id)->get(body)
`;

test.each([
  ["let q : Query<Notes, { id: number, body: string }> = notes->find(note)->where(id->is(1))", ""],
  ["let q : Query<Notes, Option<number>> = notes->find(pick(d => d)->get(due))", ""],
  ["let q : Query<Notes, number> = notes->find(pick(d => d)->get(due))", "Option<number>"],
  ['let q = id->is("x")', 'cannot unify "x" with number'],
  ["let q = due->is(1)", "Option<number>"],
  ['let q = notes->find(note)->where(userName->is("x"))', "Users with Notes"],
  ["let q = users->find(note)", "cannot unify"],
  ["let q = pick(id => id)->get(id)->get(body)", "cannot unify"],
  ["let q = notes->find(pick((a, b) => a)->get(id))->where(id->is(1))", ""],
  ['let q = notes->insert([body->to("x"), id->to(1)])', ""],
  ['let q = notes->insert([body->to("x"), userName->to("x")])', "Notes with Users"],
  ['let q = notes->update([userName->to("x")], everyRow)', "cannot unify"],
  ['let q = notes->remove(userName->is("x"))', "cannot unify"],
])("`%s`", async (line, message) => {
  const entry = new URL("./typed.mochi", import.meta.url).pathname;
  const checked = await checkGraph(entry, HEAD + line, (path) => readFile(path, "utf8"));
  const found = checked._tag === "Err" ? checked.error[0]?.message : "";
  if (message === "") expect(found).toBe("");
  else expect(found).toContain(message);
});
