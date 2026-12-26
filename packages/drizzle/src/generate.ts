/** A schema of Drizzle -> the Mochi module with its tables and columns (ADR 0312). */

import { compile } from "@mochi-lang/compiler";
import { format } from "@mochi-lang/dx/format";
import { err, isErr, ok, type Result } from "@onrails/result";
import { type Column, getTableColumns, isTable, type Table } from "drizzle-orm";
import { nameOf } from "./name";

type Kind = { readonly type: string; readonly value: string };
type Field = {
  readonly key: string;
  readonly column: Column;
  readonly kind: Kind;
};

const KINDS: Readonly<Record<string, Kind>> = {
  number: { type: "number", value: "Q.number" },
  string: { type: "string", value: "Q.text" },
  boolean: { type: "bool", value: "Q.bool" },
  // A number of milliseconds since 1970.
  date: { type: "number", value: "Q.number" },
  json: { type: "Json", value: "Q.json" },
};

const text = (value: string): string => JSON.stringify(value).replaceAll("${", "\\${");
const upper = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);
const lower = (name: string): string => name.charAt(0).toLowerCase() + name.slice(1);

// The compiler knows the reserved words of Mochi and of JavaScript.
const isName = (name: string, use: (name: string) => string): boolean =>
  /^[A-Za-z][A-Za-z0-9_]*$/.test(name) && !isErr(compile(use(name)));

const IMPORTED = ["Change", "Column", "Kind", "Pick", "Table"];

/** A name that `body` declares two times, or that the generated file has another use for. */
const twiceIn = (body: string): string | undefined => {
  const made = [...body.matchAll(/^(?:export )?(?:let|type) (\w+)/gm)].map(
    ([, name]) => name ?? "",
  );
  // `row` is the parameter of each `add` function.
  const names = [...IMPORTED, "Json", "Q", "row", ...made];
  return names.find((name, i) => names.indexOf(name) !== i);
};

const choices = (column: Column): readonly string[] => column.enumValues ?? [];

const kindOf = (type: string, column: Column): Kind | undefined =>
  choices(column).length > 0 ? { type, value: `${lower(type)}Kind` } : KINDS[column.dataType];

const typeOf = ({ column, kind }: Field): string =>
  column.notNull ? kind.type : `Option<${kind.type}>`;

const isNeeded = ({ column }: Pick<Field, "column">): boolean =>
  column.notNull && !column.hasDefault && !column.generated;

const choiceDecl = ({ column, kind }: Field): string => {
  const values = choices(column).map(text);
  return `
export type ${kind.type} = ${values.join(" | ")}
let ${kind.value} : Kind<${kind.type}> = Q.choice([${values.join(", ")}], value => switch value {
  ${values.map((value) => `| ${value} => ${value}`).join("\n  ")}
})
`;
};

const valueFor = (name: string, field: Field): string => {
  const column = `${name}.${field.key}`;
  const given = `row.${field.key}`;
  if (isNeeded(field)) return `${column}->Q.to(${given})`;
  return field.column.notNull
    ? `...Q.toSome(${column}, ${given})`
    : `...Q.toSome(${column}, ${given} |> Option.map(value => Some(value)))`;
};

const tableDecl = (key: string, table: Table): string => {
  const name = lower(key);
  const Name = upper(name);
  const skipped: Column[] = [];
  const fields: Field[] = [];
  for (const [columnKey, column] of Object.entries(getTableColumns(table))) {
    const kind = kindOf(Name + upper(columnKey), column);
    if (kind) fields.push({ key: columnKey, column, kind });
    else skipped.push(column);
  }
  const each = (of: (field: Field, i: number) => string, joiner = ", ") =>
    fields.map(of).join(joiner);
  const missing = skipped
    .map(
      (column) => `// '${column.name}' is not here: Mochi has no type for ${column.columnType}.\n`,
    )
    .join("");
  const needed = skipped.find((column) => isNeeded({ column }));
  // The database makes the value of a generated column, and takes no other.
  const given = fields.filter(({ column }) => !column.generated);
  const add = needed
    ? `// There is no 'add${Name}': '${needed.name}' must have a value.`
    : `export type New${Name} = { ${given.map((f) => `${f.key}${isNeeded(f) ? "" : "?"}: ${f.kind.type}`).join(", ")} }
/// Adds a row. A field that is not there gets the default of its column.
export let add${Name} : New${Name} -> Change<${Name}Table> = (row: New${Name}) =>
  ${name}Table->Q.insert([${given.map((f) => valueFor(name, f)).join(", ")}])`;
  return `${fields
    .filter(({ column }) => choices(column).length > 0)
    .map(choiceDecl)
    .join("")}
export type ${Name}Table = ${Name}Table
export let ${name}Table : Table<${Name}Table> = Q.table(${text(nameOf(table))})

${missing}export let ${name} : { ${each((f) => `${f.key}: Column<${Name}Table, ${typeOf(f)}>`)} } = {
  ${each((f) => `${f.key}: ${name}Table->Q.column(${text(f.column.name)}, ${f.column.notNull ? f.kind.value : `Q.optional(${f.kind.value})`})`)}
}

export type ${Name}Row = { ${each((f) => `${f.key}: ${typeOf(f)}`)} }
/// Reads each column.
export let ${name}Row : Pick<${Name}Table, ${Name}Row> = Q.pick((${each((_, i) => `c${i}`)}) => { ${each((f, i) => `${f.key}: c${i}`)} })
  ${each((f) => `->Q.get(${name}.${f.key})`, "\n  ")}

${add}
`;
};

/** The Mochi module for the exports of a schema file, or why there is none. */
export const generate = (schema: Readonly<Record<string, unknown>>): Result<string, string> => {
  const tables = Object.entries(schema).filter((entry): entry is [string, Table] =>
    isTable(entry[1]),
  );
  if (tables.length === 0) return err("the schema has no table");
  const wrong =
    tables.map(([key]) => key).find((key) => !isName(key, (name) => `let ${lower(name)} = 1`)) ??
    tables
      .flatMap(([, table]) => Object.keys(getTableColumns(table)))
      .find((key) => !isName(key, (name) => `let x = { ${name}: 1 }`));
  if (wrong !== undefined) return err(`'${wrong}' in the schema is not a name in Mochi`);
  const body = tables.map(([key, table]) => tableDecl(key, table)).join("");
  const twice = twiceIn(body);
  if (twice !== undefined)
    return err(
      `'${twice}' has two meanings in the Mochi file: rename a table or a column in the schema`,
    );
  const names = IMPORTED.filter((name) => body.includes(`${name}<`));
  const made = format(`// Made by \`mochi-drizzle\` from the Drizzle schema. Do not edit it.

${body.includes("Json") ? 'import { Json } from "@mochi-lang/json"\n' : ""}import * as Q from "@mochi-lang/query"
import { ${names.join(", ")} } from "@mochi-lang/query"
${body}`);
  return isErr(made) ? err(made.error.map((e) => e.message).join("\n")) : ok(made.value);
};
