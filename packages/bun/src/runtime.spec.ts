import { expect, test } from "bun:test";
import { compile } from "@mochi-lang/compiler";
import { unwrapOk } from "@onrails/result";

test("CLI bindings compile as direct Bun runtime imports", async () => {
  const source = await Bun.file(new URL("../cli.mochi", import.meta.url)).text();
  const js = unwrapOk(compile(source));

  expect(js).toContain('import { args } from "@mochi-lang/bun/runtime";');
  expect(js).toContain('import { log } from "@mochi-lang/bun/runtime";');
  expect(js).toContain('import { error } from "@mochi-lang/bun/runtime";');
});

test("terminal bindings preserve lazy Task extern arity", async () => {
  const source = await Bun.file(new URL("../terminal.mochi", import.meta.url)).text();
  const js = unwrapOk(compile(source));

  expect(js).toContain('import { enter } from "@mochi-lang/bun/runtime";');
  expect(js).toContain('import { draw as $draw } from "@mochi-lang/bun/runtime";');
  expect(js).toContain('import { leave } from "@mochi-lang/bun/runtime";');
  expect(js).toContain("const draw = _curry(2, $draw);");
});

test("a program reads its arguments and standard input, and sets the exit status", () => {
  const find = (args: string[], input: string) => {
    const run = Bun.spawnSync(
      [
        process.execPath,
        "--preload",
        "@mochi-lang/bun/preload",
        "src/fixtures/find.mochi",
        ...args,
      ],
      { cwd: new URL("..", import.meta.url).pathname, stdin: Buffer.from(input) },
    );
    return [run.exitCode, run.stdout.toString(), run.stderr.toString()];
  };
  expect(find(["tea"], "green tea\ncoffee\nblack tea\n")).toEqual([
    0,
    "green tea\nblack tea\n",
    "",
  ]);
  expect(find(["milk"], "green tea\n")).toEqual([1, "", ""]);
  expect(find([], "")).toEqual([2, "", "Give one word: bun find.mochi WORD < FILE\n"]);
});

test("an exit keeps the text that the program wrote", () => {
  const run = Bun.spawnSync(
    [
      "sh",
      "-c",
      '("$0" --preload @mochi-lang/bun/preload src/fixtures/long.mochi; echo $?) 2>&1 | (sleep 0.3; cat)',
      process.execPath,
    ],
    { cwd: new URL("..", import.meta.url).pathname },
  );
  const line = "x".repeat(1_000_000);
  expect(run.stdout.toString() === `${line}\n${line}\n3\n`).toBe(true);
});
