import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileSyncWith } from "../compile/sync.ts";
import { tArrow, tNumber } from "../infer/host-types.ts";
import { checkGraphRecovering } from "../module/graph.ts";
import { buildModulesWith } from "../module/host.ts";
import {
  type CompilerInferCallHook,
  type CompilerOptions,
  type CompilerPlugin,
  defaultOptions,
} from "./options.ts";

// A host plugin in the self-hosted shape (ADR 0109): claims `magic(…)` calls
// and types them as `number`, so an otherwise unbound name compiles.
const claimMagic: CompilerInferCallHook = (fn, _args, _origin, st) =>
  fn._tag === "ERef" && fn.name === "magic"
    ? { _tag: "Ok", value: { _tag: "Some", value: [tNumber, st] } }
    : { _tag: "Ok", value: { _tag: "None" } };

const magicPlugin: CompilerPlugin = { name: "magic", inferCall: claimMagic };

const withPlugins = (plugins?: readonly CompilerPlugin[]): CompilerOptions => ({
  ...defaultOptions,
  plugins,
});

const magicSrc = 'export let n : number = magic("x")\n';

test("a host inferCall plugin types calls the core cannot", () => {
  expect(compileSyncWith(magicSrc, withPlugins())._tag).toBe("Err");
  const res = compileSyncWith(magicSrc, withPlugins([magicPlugin]));
  expect(res._tag).toBe("Ok");
  if (res._tag === "Ok") expect(res.value).toContain('magic("x")');
});

test("a plugin that refuses a call in a pipe has the last word (ADR 0324)", () => {
  const src = `type O = { a?: number }
let pick = (f, os) => Array.map(f, os)
let xs : [O] = [{ a: 1 }]
export let r = xs |> pick(o => o.a)
`;
  const noPick = {
    message: "no pick here",
    start: 0,
    end: 1,
    help: { _tag: "None" as const },
    suggestions: [],
  };
  const refusePick: CompilerInferCallHook = (fn, _args, _origin, _st) =>
    fn._tag === "ERef" && fn.name === "pick"
      ? { _tag: "Err", error: noPick }
      : { _tag: "Ok", value: { _tag: "None" } };
  expect(compileSyncWith(src, withPlugins())._tag).toBe("Ok");
  const res = compileSyncWith(src, withPlugins([{ name: "strict", inferCall: refusePick }]));
  expect(res._tag === "Err" && res.error[0]?.message).toBe("no pick here");
});

test("a plugin sees each call of a long chain a few times at most (ADR 0324)", () => {
  const depth = 16;
  const step = "Array.filter(o => Option.unwrapOr(1, o.a) > 0";
  const levels = Array.from({ length: depth });
  const piped = levels.reduce<string>((e) => `${e} |> ${step})`, "xs");
  const nested = levels.reduce<string>((e) => `${step}, ${e})`, "xs");
  const countCalls = (chain: string): number => {
    let calls = 0;
    const count: CompilerInferCallHook = () => {
      calls += 1;
      return { _tag: "Ok", value: { _tag: "None" } };
    };
    const src = `type O = { a?: number }\nlet xs : [O] = [{ a: 1 }]\nexport let r = ${chain}\n`;
    const res = compileSyncWith(src, withPlugins([{ name: "count", inferCall: count }]));
    expect(res._tag).toBe("Ok");
    return calls;
  };
  expect(countCalls(piped)).toBeLessThan(depth * 8);
  expect(countCalls(nested)).toBeLessThan(depth * 8);
});

test("a plugin decides about a call in a pipe before its arguments are read (ADR 0324)", () => {
  const src = `type O = { a?: number }
let pick = (f, os) => Array.map(f, os)
let xs : [O] = [{ a: 1 }]
export let r = xs |> pick(o => o.a)
`;
  const states: unknown[] = [];
  const watchPick: CompilerInferCallHook = (fn, _args, _origin, st) => {
    if (fn._tag === "ERef" && fn.name === "pick") states.push(st);
    return { _tag: "Ok", value: { _tag: "None" } };
  };
  const res = compileSyncWith(src, withPlugins([{ name: "watch", inferCall: watchPick }]));
  expect(res._tag).toBe("Ok");
  expect(states.length).toBe(1);
});

test("a plugin is asked once about a call in a pipe with a wrong argument (ADR 0324)", () => {
  for (const claims of [true, false]) {
    let calls = 0;
    const countPick: CompilerInferCallHook = (fn, _args, _origin, st) => {
      if (fn._tag !== "ERef" || fn.name !== "pick") return { _tag: "Ok", value: { _tag: "None" } };
      calls += 1;
      return claims
        ? { _tag: "Ok", value: { _tag: "Some", value: [tArrow(tNumber, tNumber), st] } }
        : { _tag: "Ok", value: { _tag: "None" } };
    };
    const src =
      'let pick = (f: number -> number, n: number) => f(n)\nlet r = "bad" |> pick(o => o)\n';
    const res = compileSyncWith(src, withPlugins([{ name: "count", inferCall: countPick }]));
    expect(res._tag).toBe("Err");
    expect(calls).toBe(1);
  }
});

test("an empty plugin list opts out of the builtin JSX plugin", () => {
  const src = "export let v = <div />\n";
  expect(compileSyncWith(src, { ...withPlugins(), open: true })._tag).toBe("Ok");
  const res = compileSyncWith(src, { ...withPlugins([]), open: true });
  expect(res._tag === "Err" && res.error[0]?.kind).toBe("parse");
});

test("a hook-less plugin named like a builtin disables it, keeping the rest (ADR 0049)", () => {
  const src = 'export let v = <div />\nexport let n : number = magic("x")\n';
  const withJsx = compileSyncWith(src, { ...withPlugins([magicPlugin]), open: true });
  expect(withJsx._tag).toBe("Ok");
  const res = compileSyncWith(src, {
    ...withPlugins([{ name: "jsx" }, magicPlugin]),
    open: true,
  });
  expect(res._tag === "Err" && res.error[0]?.kind).toBe("parse");
  const noJsx = compileSyncWith(magicSrc, withPlugins([{ name: "jsx" }, magicPlugin]));
  expect(noJsx._tag).toBe("Ok");
});

const dir = mkdtempSync(join(tmpdir(), "mochi-bootstrap-plugins-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("graph builds hand the plugin list to every module", () => {
  writeFileSync(join(dir, "dep.mochi"), magicSrc);
  writeFileSync(join(dir, "main.mochi"), 'import { n } from "./dep.mochi"\nexport let m = n + 1\n');
  const entry = join(dir, "main.mochi");
  expect(buildModulesWith(entry, withPlugins())._tag).toBe("Err");
  const res = buildModulesWith(entry, withPlugins([magicPlugin]));
  expect(res._tag).toBe("Ok");
  if (res._tag === "Ok")
    expect(res.value.map((m) => m.path.split("/").pop())).toEqual(["dep.mochi", "main.mochi"]);
});

test("editor graph checks run the plugin list over every module", async () => {
  const entry = join(dir, "main.mochi");
  const read = (path: string) => Bun.file(path).text();
  const src = await read(entry);
  expect(await checkGraphRecovering(entry, src, read)).not.toEqual([]);
  expect(await checkGraphRecovering(entry, src, read, undefined, [magicPlugin])).toEqual([]);
  const single = join(dir, "single.mochi");
  writeFileSync(single, magicSrc);
  expect(await checkGraphRecovering(single, magicSrc, read)).not.toEqual([]);
  expect(await checkGraphRecovering(single, magicSrc, read, undefined, [magicPlugin])).toEqual([]);
});
