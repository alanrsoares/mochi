import { expect, setDefaultTimeout, test } from "bun:test";
import { compile } from "@mochi-lang/compiler";
import { unwrapOk } from "@onrails/result";
import { oneof, parseReplay } from "./runtime.ts";

// These tests start a process, which is slow on a busy machine.
setDefaultTimeout(30_000);

test("test bindings compile as curried @mochi-lang/test/runtime imports", async () => {
  const source = await Bun.file(new URL("../test.mochi", import.meta.url)).text();
  const js = unwrapOk(compile(source));

  expect(js).toContain('import { test as $test } from "@mochi-lang/test/runtime";');
  expect(js).toContain('import { describe as $describe } from "@mochi-lang/test/runtime";');
  expect(js).toContain('import { assertEq as $assertEq } from "@mochi-lang/test/runtime";');
  expect(js).toContain("const test = _curry(2, $test);");
  expect(js).toContain("const assertEq = _curry(2, $assertEq);");
  expect(js).toContain("const testEach = _curry(3, $testEach);");
  expect(js).toContain("const check = _curry(3, $check);");
  expect(js).toContain("const pair = _curry(2, $pair);");
  expect(js).toContain("const testTask = _curry(2, $testTask);");
  expect(js).toContain("const testEachTask = _curry(3, testEachTask$);");
  expect(js).toContain("const testTaskSkip = _curry(2, $testTaskSkip);");
  expect(js).toContain("const testTimeout = _curry(3, $testTimeout);");
  expect(js).toContain("const testTaskTimeout = _curry(3, $testTaskTimeout);");
  expect(js).toContain("const testEachTimeout = _curry(4, $testEachTimeout);");
  expect(js).toContain("const checkTask = _curry(3, checkTask$);");
  expect(js).toContain("const checkTaskTimeout = _curry(4, checkTaskTimeout$);");
  expect(js).toContain('import { int } from "@mochi-lang/test/runtime";');
  expect(js).not.toContain("const int = _curry");
});

test("oneof rejects an empty list", () => {
  expect(() => oneof([])).toThrow(/at least one arbitrary/);
});

test("importing the runtime under CI=true does not throw", async () => {
  const proc = Bun.spawn(["bun", "-e", 'await import("./runtime.ts")'], {
    cwd: import.meta.dir,
    env: { ...process.env, CI: "true" },
    stderr: "pipe",
    stdout: "pipe",
  });
  const stderr = await new Response(proc.stderr).text();
  expect(await proc.exited).toBe(0);
  expect(stderr).not.toContain(".only is disabled");
});

test("a failed assertion shows its line in the Mochi file, and no line of the runtime", () => {
  const run = Bun.spawnSync(
    [process.execPath, "test", "./packages/test/src/fixtures/failing.mochi"],
    { cwd: new URL("../../..", import.meta.url).pathname },
  );
  const err = Bun.stripANSI(run.stderr.toString());
  expect(run.exitCode).toBe(1);
  expect(
    [...err.matchAll(/^\s+at spec \([^)]*failing\.mochi:(\d+:\d+)\)/gm)].map((m) => m[1]),
  ).toEqual(["5:3", "9:44", "12:54", "14:34"]);
  expect(err).toContain("5 |   assertEq(1, 2);");
  expect(err).not.toContain("runtime.ts");
  expect(err).not.toContain("placed.ts");
});

test("parseReplay accepts seed or seed:path and rejects malformed values", () => {
  expect(parseReplay(undefined)).toEqual({});
  expect(parseReplay("  ")).toEqual({});
  expect(parseReplay("-42")).toEqual({ seed: -42 });
  expect(parseReplay("123:0:2:1")).toEqual({ seed: 123, path: "0:2:1", endOnFailure: true });
  expect(() => parseReplay("abc")).toThrow(/MOCHI_CHECK_REPLAY/);
  expect(() => parseReplay("-42:0::1")).toThrow(/invalid replay path/);
  expect(() => parseReplay("-42:abc")).toThrow(/invalid replay path/);
});

test("check prints a MOCHI_CHECK_REPLAY token on failure and replays that exact case", async () => {
  const script = `
    import { check, int, ok } from "./runtime.ts";
    check("below ten", int, (n) => ok(n < 10));
  `;
  const file = new URL("./.tmp-replay.spec.ts", import.meta.url);
  await Bun.write(file, script);
  try {
    const first = Bun.spawn(["bun", "test", file.pathname], {
      cwd: import.meta.dir,
      stderr: "pipe",
      stdout: "pipe",
    });
    const out1 =
      (await new Response(first.stdout).text()) + (await new Response(first.stderr).text());
    expect(await first.exited).toBe(1);
    const match = /Replay: MOCHI_CHECK_REPLAY=(-?\d+(?::\d+)*)/.exec(out1);
    expect(match).not.toBeNull();

    const replay = Bun.spawn(["bun", "test", file.pathname], {
      cwd: import.meta.dir,
      env: { ...process.env, MOCHI_CHECK_REPLAY: match?.[1] ?? "" },
      stderr: "pipe",
      stdout: "pipe",
    });
    const out2 =
      (await new Response(replay.stdout).text()) + (await new Response(replay.stderr).text());
    expect(await replay.exited).toBe(1);
    expect(out2).toContain("Property failed after 1 tests");
  } finally {
    await Bun.file(file).delete();
  }
});
