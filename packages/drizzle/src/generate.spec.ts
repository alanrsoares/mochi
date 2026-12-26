// The Mochi module that the generator makes, and the mistakes that the compiler finds with it.
import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { checkGraph } from "@mochi/compiler/graph";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { generate } from "./generate";

const read = (path: string): Promise<string> => readFile(path, "utf8");
const here = (path: string): string => new URL(path, import.meta.url).pathname;

const run = async (...args: string[]) => {
  const child = Bun.spawn(["bun", here("./cli.ts"), ...args], { stdout: "pipe", stderr: "pipe" });
  const error = await new Response(child.stderr).text();
  return { code: await child.exited, error };
};

test.each(["schema", "schema-pg"])("`%s.mochi` is current", async (name) => {
  const schema = await import(`./fixtures/${name}.ts`);
  expect(generate(schema)).toMatchObject({ value: await read(here(`./fixtures/${name}.mochi`)) });
});

test("`--check` finds a file that is not current", async () => {
  const schema = here("./fixtures/schema.ts");
  expect(await run(schema, here("./fixtures/schema.mochi"), "--check")).toEqual({
    code: 0,
    error: "",
  });
  const old = await run(schema, here("./fixtures/schema-pg.mochi"), "--check");
  expect(old.code).toBe(1);
  expect(old.error).toContain("is not current");
});

test("a column that Mochi has no type for is not there", async () =>
  expect(await read(here("./fixtures/schema-pg.mochi"))).toContain(
    "// 'size' is not here: Mochi has no type for PgBigInt64.",
  ));

test("a schema that does not fit is an error", () => {
  expect(generate({ other: 1 })).toMatchObject({ error: "the schema has no table" });
  expect(
    generate({ notes: sqliteTable("notes", { "a-b": integer("a").primaryKey() }) }),
  ).toMatchObject({ error: "'a-b' in the schema is not a name in Mochi" });
});

test("names that Mochi or the generated file also uses", async () => {
  const hole = `$${"{x}"}`;
  const made = generate({
    list: sqliteTable('my "list"', { type: text("type"), default: integer(hole).notNull() }),
    table: sqliteTable("table", { value: text("value", { enum: ['a"b', hole] }) }),
  });
  const source = made._tag === "Ok" ? made.value : "";
  expect(await checkGraph(here("./made.mochi"), source, read)).toMatchObject({ _tag: "Ok" });
});

const HEAD = `import * as Q from "@mochi/query"
import { is } from "@mochi/query"
import { addNotes, notes, notesRow, notesTable, people } from "./fixtures/schema.mochi"
`;

test.each([
  ['addNotes({ body: "a" })', ""],
  ['addNotes({ body: "a", level: "high", due: 1 })', ""],
  ["addNotes({ due: 1 })", "missing field 'body'"],
  ['addNotes({ body: "a", dew: 1 })', "extra field 'dew'"],
  ['addNotes({ body: "a", level: "mid" })', 'cannot unify "mid"'],
  ['notes.level->is("mid")', 'cannot unify "mid"'],
  ["notes.due->is(3)", "Option<number>"],
  ['notesTable->Q.find(notesRow)->Q.where(people.name->is("a"))', "cannot unify"],
])("`%s`", async (code, message) => {
  const checked = await checkGraph(here("./typed.mochi"), `${HEAD}let x = ${code}`, read);
  const found = checked._tag === "Err" ? checked.error[0]?.message : "";
  if (message === "") expect(found).toBe("");
  else expect(found).toContain(message);
});

test("the two databases have the same suite", async () => {
  const suite = await read(here("./sqlite.spec.mochi"));
  expect(await read(here("./postgres.spec.mochi"))).toBe(
    suite
      .replace("in `postgres.spec", "in `sqlite.spec")
      .replace("fixtures/schema.mochi", "fixtures/schema-pg.mochi")
      .replace("fixtures/db.ts", "fixtures/db-pg.ts"),
  );
});
