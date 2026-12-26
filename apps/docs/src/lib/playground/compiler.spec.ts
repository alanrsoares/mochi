import { describe, expect, test } from "bun:test";
import { compileTargets } from "@mochi-lang/compiler";
import { preactDtsTypeNames } from "@mochi-lang/plugin-preact";
import { readRepo } from "@mochi-lang/test-support";
import { unwrapOk } from "@onrails/result";
import { pretty } from "../pretty.mochi";
import { compileSource } from "./compile.mochi";
import type { CompileWorkerRequest } from "./compile.worker";
import { createPlaygroundCompiler } from "./compiler";

const compile = (source: string) => compileSource(source, () => undefined)();
const read = (p: string): string => readRepo(import.meta.url, p);

describe("playground compile Task (ADR 0006)", () => {
  test("playground uses the complete single-pass emit with its runtime path", async () => {
    const source = "let values = Array.map(x => x + 1, [1, 2])";
    const expected = compileTargets(source, {
      runtimeImport: "@mochi-lang/compiler/runtime",
      dtsTypeNames: preactDtsTypeNames,
    });
    const result = await compile(source);
    expect(expected._tag).toBe("Ok");
    expect(result._tag).toBe("Ok");
    if (expected._tag !== "Ok" || result._tag !== "Ok") return;
    expect(result.value).toMatchObject({
      js: unwrapOk(await pretty(expected.value.js)()),
      ts: unwrapOk(await pretty(expected.value.ts)()),
      dts: unwrapOk(await pretty(expected.value.dts)()),
    });
    expect(result.value.ts).toContain('from "@mochi-lang/compiler/runtime"');
  });
  test("playground declarations preserve checked props and Preact results", async () => {
    const source = read("apps/docs/src/examples/presets/jsx.mochi");
    const result = await compile(source);
    expect(result._tag).toBe("Ok");
    if (result._tag !== "Ok") return;
    expect(result.value.dts).toContain('(props: Props) => import("preact").VNode');
    expect(result.value.dts).toContain('const app: import("preact").VNode;');
    expect(result.value.dts).not.toContain("any");
  });
  test("Task-shaped compile settles Ok with js/ts/dts on clean source", async () => {
    const result = await compile("let x = 1\nlet app = x\n");
    expect(result._tag).toBe("Ok");
    if (result._tag !== "Ok") return;
    expect(result.value.js).toContain("const x = 1");
    expect(result.value.ts.length).toBeGreaterThan(0);
    expect(result.value.dts.length).toBeGreaterThan(0);
    expect(result.value.ms).toBeGreaterThanOrEqual(0);
  });

  test("Task-shaped compile settles Err with the problems of a bad source", async () => {
    const result = await compile("let x = \n");
    expect(result._tag).toBe("Err");
    if (result._tag !== "Err") return;
    expect(result.error.problems[0]).toMatchObject({ where: "Line 2, column 1", start: 9 });
    expect(result.error.ms).toBeGreaterThanOrEqual(0);
  });
});

test("a program that does not finish ends its worker, and the next compile gets a new one", async () => {
  const workers: string[] = [];
  class StuckWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;
    constructor() {
      workers.push("start");
    }
    postMessage({ id }: CompileWorkerRequest) {
      queueMicrotask(() =>
        this.onmessage?.(
          new MessageEvent("message", {
            data: workers.length === 1 ? { id, running: true } : { id, result: { _tag: "Ok" } },
          }),
        ),
      );
    }
    terminate() {
      workers.push("end");
    }
  }
  const { Worker } = globalThis;
  Object.assign(globalThis, { Worker: StuckWorker });
  try {
    const compiler = createPlaygroundCompiler(10);
    expect(await compiler.compile("loop")()).toMatchObject({
      _tag: "Err",
      error: { problems: [{ message: expect.stringContaining("did not finish"), where: "" }] },
    });
    expect((await compiler.compile("fixed")())._tag).toBe("Ok");
    expect(workers).toEqual(["start", "end", "start"]);
  } finally {
    Object.assign(globalThis, { Worker });
  }
});
