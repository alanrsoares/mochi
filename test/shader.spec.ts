// `shader(fragment)` of `mochi:gpu` is the text of the shader, in each output (ADR 0284).
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  compileSyncWith,
  compileTargetsSyncWith,
  compileTsSyncWith,
} from "@mochi-lang/compiler/compile/sync";
import {
  checkGraph,
  checkGraphRecovering,
  createRecoveryGraphCache,
  decodeModulePath,
} from "@mochi-lang/compiler/graph";
import {
  buildModulesTsWith,
  buildModulesWith,
  buildWasmCached,
  emptyWasmCache,
} from "@mochi-lang/compiler/module";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

const FIXTURES = `${import.meta.dir}/fixtures/lantern`;
const PAGE = `${FIXTURES}/page.mochi`;
const lantern = (): Promise<string> => readFile(`${FIXTURES}/lantern.frag`, "utf8");
const opts = {
  open: false,
  runtime: true,
  docs: false,
  moduleExt: ".js",
  strictEntry: false,
};

/** `path` from `files`, and each other module from the disk. */
const reader =
  (files: Record<string, string>) =>
  async (path: string): Promise<string> =>
    files[path] ?? readFile(path, "utf8");

describe("each place of the call gets the text", () => {
  type Page = { textAt: (n: number) => string };

  test("JS", async () => {
    const page: Page = await import(PAGE);
    for (const n of [0, 1, 2, 3]) expect(page.textAt(n)).toBe(await lantern());
  });

  test("wasm", async () => {
    const built = buildWasmCached(emptyWasmCache, PAGE, opts);
    if (built._tag === "Err") throw new Error(built.error[0]?.message);
    const module = wasmModule(built.value.bytes);
    const page = new WebAssembly.Instance(module, wasmImports(module)).exports as Page;
    for (const n of [0, 1, 2, 3]) expect(page.textAt(n)).toBe(await lantern());
  });

  test("TypeScript, with the type of the uniforms", () => {
    const built = buildModulesTsWith(PAGE, "@mochi-lang/runtime", opts);
    if (built._tag === "Err") throw new Error(built.error[0]?.message);
    const ts = built.value.at(-1)?.js ?? "";
    expect(ts.match(/as unknown as Shader<Uniforms>/g)).toHaveLength(4);
    expect(ts).not.toMatch(/\bshader\(/);
  });
});

const MAIN = "/shader/main.mochi";
const HEAD =
  'import { shader, Shader, Vec2, Vec4, v4 } from "mochi:gpu"\nimport * as Gpu from "mochi:gpu"\nimport * as Lib from "./lib.mochi"\n';
const LIB = `import { Vec2, Vec4, v4 } from "mochi:gpu"
import { bright } from "./deep.mochi"
export type U = { uTime: number }
export let red = (u: U, _io: { vAt: Vec2 }) => Some(v4(u.uTime, 0, 0, 1))
export let dark = (u: U, _io: { vAt: Vec2 }) => Some(v4(bright(u.uTime), 0, 0, 1))
export let one = 1
`;
const DEEP = 'export let bright = (n: number) => Str.length("a") + n\n';
const files = (body: string) => ({
  [MAIN]: HEAD + body,
  "/shader/lib.mochi": LIB,
  "/shader/deep.mochi": DEEP,
});

/** Each error as its module, the source at its place, and its message. */
const errorsOf = async (body: string): Promise<readonly (readonly string[])[]> => {
  const all: Record<string, string> = files(body);
  const errors = await checkGraphRecovering(MAIN, all[MAIN] ?? "", reader(all));
  return errors.map((e) => {
    const { path = MAIN, message } = decodeModulePath(e);
    return [path, (all[path] ?? "").slice(e.start, e.end), message];
  });
};

describe("errors", () => {
  const NOT_KNOWN = "'shader' needs the name of a top-level function";
  test.each([
    ["let s = f => shader(f)", "f", NOT_KNOWN],
    ["let s = (red) => shader(red)", "red", NOT_KNOWN],
    ["let s = let red = Lib.red in shader(red)", "red", NOT_KNOWN],
    [
      "let s = shader((_u: Lib.U, _io: { vAt: Vec2 }) => Some(v4(1, 1, 1, 1)))",
      "(_u: Lib.U, _io: { vAt: Vec2 }) => Some(v4(1, 1, 1, 1))",
      NOT_KNOWN,
    ],
    ["let s = shader", "shader", "'shader' is not a value"],
    ["let s = Gpu.shader", "Gpu.shader", "'shader' is not a value"],
    ["let s = shader(Lib.one)", "Lib.one", "number"],
    [
      "let s = f => Gpu.vertexShader(f)",
      "f",
      "'vertexShader' needs the name of a top-level function",
    ],
    ["let s = Gpu.vertexShader", "Gpu.vertexShader", "'vertexShader' is not a value"],
    ["let s = Gpu.vertexShader(Lib.red)", "Lib.red", "record has extra field 'vAt'"],
    [
      "let s : Shader<{ uTime: string }> = shader(Lib.red)",
      "shader(Lib.red)",
      "cannot unify number with string",
    ],
    [
      "let two = (_u: Lib.U, _io: { vAt: Vec2 }) => let _s = shader(Lib.red) in Some(v4(1, 1, 1, 1))\nlet s = shader(two)",
      "shader(Lib.red)",
      "the shader 'two' cannot use another shader",
    ],
  ])("%s", async (body, at, message) => {
    expect(await errorsOf(body)).toEqual([[MAIN, at, expect.stringContaining(message)]]);
  });

  test("an error in another module has its place there, and comes once", async () => {
    expect(await errorsOf("let s = [shader(Lib.dark), shader(Lib.dark)]")).toEqual([
      [
        "/shader/deep.mochi",
        'Str.length("a")',
        expect.stringContaining("the shader 'dark' cannot use 'Str.length'"),
      ],
    ]);
  });

  test("a shader in two modules gives its error once", async () => {
    const all = files('import { s } from "./user.mochi"\nlet t = [s, shader(Lib.dark)]');
    const read = reader({
      ...all,
      "/shader/user.mochi":
        'import { shader } from "mochi:gpu"\nimport { dark } from "./lib.mochi"\nexport let s = shader(dark)\n',
    });
    expect(await checkGraphRecovering(MAIN, all[MAIN], read)).toHaveLength(1);
    const strict = await checkGraph(MAIN, all[MAIN], read);
    expect(strict._tag === "Err" && strict.error).toHaveLength(1);
  });

  test("a local name 'shader' is not the function of the module", async () => {
    expect(await errorsOf("let s = (shader: number -> number) => shader(1)")).toEqual([]);
  });

  test("a file without its graph gives an error, and not a call that fails later", () => {
    const src = 'import * as Gpu from "mochi:gpu"\nexport let s = f => Gpu.shader(f)';
    const open = { ...opts, open: true };
    for (const out of [
      compileSyncWith(src, open),
      compileTsSyncWith(src, "@mochi-lang/runtime", open),
      compileTargetsSyncWith(src, "@mochi-lang/runtime", open),
    ]) {
      if (out._tag === "Ok") throw new Error("no error");
      expect(JSON.stringify(out.error)).toContain("this command compiles one file");
    }
  });
});

describe("a change of a function in another module", () => {
  const fixed = "export let bright = (n: number) => n * 2\n";

  test("the graph of the editor checks the shader again", async () => {
    const cache = createRecoveryGraphCache();
    const before = files("export let s = shader(Lib.dark)");
    const check = (all: typeof before) => checkGraphRecovering(MAIN, all[MAIN], reader(all), cache);
    expect(await check(before)).toHaveLength(1);
    expect(await check({ ...before, "/shader/deep.mochi": fixed })).toEqual([]);
    expect(await check(before)).toHaveLength(1);
  });

  test("the cache of a wasm build makes the text again", () => {
    const dir = mkdtempSync(join(tmpdir(), "mochi-shader-"));
    try {
      const { [MAIN]: _main, ...deps } = files("");
      for (const [path, text] of Object.entries({ ...deps, "/shader/deep.mochi": fixed }))
        writeFileSync(join(dir, basename(path)), text);
      const main = join(dir, "main.mochi");
      writeFileSync(main, `${HEAD}export let text = () => shader(Lib.dark)\n`);
      const cold = buildWasmCached(emptyWasmCache, main, opts);
      if (cold._tag === "Err") throw new Error(cold.error[0]?.message);
      writeFileSync(join(dir, "deep.mochi"), fixed.replace("2", "3"));
      const warm = buildWasmCached(cold.value.cache, main, opts);
      if (warm._tag === "Err") throw new Error(warm.error[0]?.message);
      const module = wasmModule(warm.value.bytes);
      const { text } = new WebAssembly.Instance(module, wasmImports(module)).exports as {
        text: () => string;
      };
      expect(text()).toContain("return n * 3.0;");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a strict check gives the same error", async () => {
    const all = files("export let s = shader(Lib.dark)");
    const checked = await checkGraph(MAIN, all[MAIN], reader(all));
    expect(checked._tag === "Err" && checked.error).toHaveLength(1);
  });
});

test("JS output has no call of 'shader'", () => {
  const built = buildModulesWith(PAGE, opts);
  if (built._tag === "Err") throw new Error(built.error[0]?.message);
  expect(built.value.at(-1)?.js).not.toMatch(/\bshader\(/);
});

test("a function of a module that did not type is no error of the shader", async () => {
  const errors = await checkGraphRecovering(
    `${FIXTURES}/app.mochi`,
    'import { shader } from "mochi:gpu"\nimport * as Mid from "./mid.mochi"\nexport let a = shader(Mid.red)',
    reader({
      [`${FIXTURES}/mid.mochi`]:
        'import { Vec2, v4 } from "mochi:gpu"\nimport { scale } from "./deep.mochi"\nexport let red = (u: { uTime: number }, _io: { vAt: Vec2 }) => Some(v4(scale(u.uTime), 0, 0, 1))',
      [`${FIXTURES}/deep.mochi`]:
        "export let scale = (n: number) => n * 2\nexport let bad = lenght(1)",
    }),
  );
  expect(errors.map((e) => e.message)).toEqual(["unbound variable 'lenght'"]);
});
