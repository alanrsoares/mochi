/**
 * The prelude reference. A `prelude` fence has one name and its description on each
 * line. The type comes from the compiler, and a name that no fence has is a problem.
 */
import { preludeEnv, preludeNamespaces } from "@mochi/compiler/prelude";
import { hoverAt } from "@mochi/dx";
import { type Fence, slugOf } from "./markdown";

export type PreludeRow = {
  readonly id: string;
  readonly name: string;
  readonly signature: string;
  readonly note: { readonly text: string; readonly code: boolean }[];
};

const NAMES: readonly string[] = [
  ...Object.keys(preludeEnv),
  ...Object.entries(preludeNamespaces).flatMap(([namespace, members]) =>
    Object.keys(members).map((member) => `${namespace}.${member}`),
  ),
];

/** `'t1007 -> ['t1007]` as `a -> [a]`. */
export const plainVariables = (type: string): string => {
  const seen = [...new Set(type.match(/'t\d+/g))];
  return type.replace(/'t\d+/g, (name) => String.fromCharCode(97 + seen.indexOf(name)));
};

/** The type that the editor shows for a binding with this value. */
const signatureOf = (name: string): string | undefined => {
  const code = hoverAt(`let it = ${name}`, 4)?.code;
  return code === undefined
    ? undefined
    : plainVariables(code.replace("let it: ", "").replace(/\s+/g, " "));
};

const entriesOf = (code: string): readonly (readonly [string, string])[] =>
  code.split("\n").map((line) => {
    const [name = "", ...note] = line.split(" ");
    return [name, note.join(" ").trim()];
  });

export const preludeRows = (
  code: string,
): { readonly rows: readonly PreludeRow[]; readonly problems: readonly string[] } => {
  const entries = entriesOf(code);
  return {
    rows: entries.map(([name, note]) => ({
      id: `fn-${slugOf(name)}`,
      name,
      signature: signatureOf(name) ?? "",
      // Text between backticks is code.
      note: note.split("`").map((text, i) => ({ text, code: i % 2 === 1 })),
    })),
    problems: entries.flatMap(([name, note]) => [
      ...(NAMES.includes(name) ? [] : [`the prelude has no "${name}"`]),
      ...(note === "" ? [`"${name}" has no description`] : []),
    ]),
  };
};

/** The prelude names that the `prelude` fences of the page do not describe, or describe twice. */
export const nameProblems = (fences: readonly Fence[]): readonly string[] => {
  const names = fences
    .filter(({ language }) => language === "prelude")
    .flatMap(({ code }) => entriesOf(code).map(([name]) => name));
  const described = new Set(names);
  return [
    ...NAMES.filter((name) => !described.has(name)).map((name) => `no entry for "${name}"`),
    ...names
      .filter((name, i) => names.indexOf(name) !== i)
      .map((name) => `a second entry for "${name}"`),
  ];
};
