import { expect, test } from "bun:test";
import { unusedExports } from "../scripts/unused-mochi";

test("unused:mochi sorts exports by who uses them", () => {
  const sources = new Map([
    [
      "lib/a.mochi",
      [
        "export let named = 1",
        "export let member = 2",
        "export let hosted = 3",
        "// dead, private and tested are only names here",
        "export let dead = 4",
        "export let private = 5",
        "export let tested = private",
        "let local = 6",
      ].join("\n"),
    ],
    [
      "lib/b.mochi",
      'import {\n  named\n} from "./a.mochi"\nimport * as A from "./a"\nlet x = A.member',
    ],
    ["lib/a.spec.mochi", 'import { tested } from "./a.mochi"'],
    ["lib/host.ts", 'const url = "https://x"; core.hosted();\n// dead'],
    ["other/c.mochi", "export let elsewhere = 1"],
  ]);
  expect(unusedExports(sources, ["lib"]).map((u) => [u.name, u.line, u.kind])).toEqual([
    ["dead", 5, "dead"],
    ["private", 6, "private"],
    ["tested", 7, "test only"],
  ]);
});
