// The module `mochi:gpu` (ADR 0283): its types and errors, and the same values as JS and as wasm.
import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { emitDts } from "@mochi-lang/compiler";
import { checkGraph, inferEntryGraphTypes } from "@mochi-lang/compiler/graph";
import { buildModulesTsWith, buildModulesWith, buildWasmWith } from "@mochi-lang/compiler/module";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

const ENTRY = `${import.meta.dir}/gpu-case.mochi`;
const SHAPES = `${import.meta.dir}/gpu-shapes.mochi`;
const read = (path: string): Promise<string> => readFile(path, "utf8");
const opts = {
  open: false,
  runtime: true,
  docs: false,
  moduleExt: ".js",
  strictEntry: false,
};

const HEAD =
  'import { Vec2, Vec3, Vec4, sin, mix, length, normalize, dot, cross } from "mochi:gpu"\n';

/** `shown` with the names of the vectors: the compiler shows each record in full. */
const named = (shown = ""): string =>
  shown
    .replaceAll("{ x: number, y: number, z: number, w: number }", "Vec4")
    .replaceAll("{ x: number, y: number, z: number }", "Vec3")
    .replaceAll("{ x: number, y: number }", "Vec2");

const typeOf = async (body: string): Promise<string> => {
  const src = `${HEAD}let f = ${body}`;
  const at = src.lastIndexOf("let f") + 4;
  const typed = await inferEntryGraphTypes(ENTRY, src, read);
  if (typed._tag === "Err") return typed.error.message;
  const entry = typed.value.find((m) => m.path === ENTRY);
  return named(entry?.types.find((t) => t.span.start === at)?.display);
};

const errorOf = async (body: string): Promise<string | undefined> => {
  const checked = await checkGraph(ENTRY, `${HEAD}let f = ${body}`, read);
  return checked._tag === "Err" ? checked.error[0]?.message : undefined;
};

describe("types", () => {
  test.each([
    ["(v: Vec2) => sin(v)", "Vec2 -> Vec2"],
    ["(a: Vec3, t: number) => mix(a, 1, t)", "Vec3 -> number -> Vec3"],
    ["(v: Vec2) => length(v)", "Vec2 -> number"],
    ["(v: Vec3) => normalize(v)", "Vec3 -> Vec3"],
    ["(v: Vec4) => normalize(v)", "Vec4 -> Vec4"],
    ["(v: Vec3) => v |> sin |> length", "Vec3 -> number"],
    // An operand of an unknown type is a number, as for `+`.
    ["x => sin(x)", "number -> number"],
    ["mix(1, 2)", "number -> number"],
    ["sin", "number -> number"],
    // A local name is not the function of the module.
    ["(sin: Vec2 -> bool, v: Vec2) => sin(v)", "(Vec2 -> bool) -> Vec2 -> bool"],
  ])("%s", async (body, want) => {
    expect(await typeOf(body)).toBe(want);
  });
});

describe("errors", () => {
  test.each([
    ["(v: Vec2, t) => mix(v, v, t)", "this operand can be a number or a vector"],
    ["(v: Vec2, w: Vec3) => dot(v, w)", "the two vectors must have the same fields"],
    ["(v: Vec2, w: Vec3) => mix(v, w, 0)", "the two vectors must have the same fields"],
    ["v => length(v)", "the type here is not known"],
    ["length(1)", "this function takes a vector, got number"],
    ['length("a")', 'this function takes a vector, got "a"'],
    ["(v: Vec2) => dot(v)", "this function takes 2 vectors"],
    ["(v: Vec2) => mix(v, v)", "with a vector, this function needs all its arguments"],
    ["(v: Vec2) => sin(v, 1)", "cannot unify"],
    ["(v: Vec2) => cross(v, v)", "record has extra field 'z'"],
  ])("%s", async (body, want) => {
    expect(await errorOf(body)).toContain(want);
  });
});

describe("an array with a size (ADR 0282)", () => {
  const uniforms = (imports: string, fields: string) =>
    checkGraph(ENTRY, `${imports}\ntype U = { ${fields} }`, read);

  test.each([
    ['import { Vec3 } from "mochi:gpu"', "a: [Vec3; 10], b: Vec3"],
    ['import * as Gpu from "mochi:gpu"', "a: [Gpu.Vec3; 10], b: Gpu.Vec3"],
    ['import { Rings } from "./gpu-shapes.mochi"', "...Rings, b: [number; 2]"],
  ])("%s", async (imports, fields) => {
    expect((await uniforms(imports, fields))._tag).toBe("Ok");
    const checked = await uniforms(imports, `${fields}, name: string`);
    if (checked._tag === "Ok") throw new Error("no error");
    expect(checked.error.map((e) => e.message)).toEqual([
      expect.stringContaining("the field 'name' cannot be a uniform"),
    ]);
  });

  test("an imported value with an uppercase name does not stop the rule", async () => {
    const checked = await checkGraph(
      ENTRY,
      'import { Card } from "./card.mochi"\ntype U = { a: [number; 2], name: string }',
      async (path) => (path.endsWith("/card.mochi") ? "export let Card = x => x + 1" : read(path)),
    );
    if (checked._tag === "Ok") throw new Error("no error");
    expect(checked.error[0]?.message).toContain("the field 'name' cannot be a uniform");
  });

  test("a file without its module graph gives no error for an imported type", () => {
    for (const src of [
      'import { Vec3 } from "mochi:gpu"\ntype U = { a: [Vec3; 10] }',
      'import * as Gpu from "mochi:gpu"\ntype U = { a: [Gpu.Vec3; 10] }',
    ])
      expect(emitDts(src)._tag).toBe("Ok");
  });
});

test("a call on vectors is one record, and the output names the compiler's package", () => {
  const built = buildModulesWith(SHAPES, opts);
  if (built._tag === "Err") throw new Error(built.error[0]?.message);
  const js = built.value.at(-1)?.js ?? "";
  expect(js).toContain('from "@mochi-lang/compiler/gpu"');
  expect(js).toContain("x: clamp(mix($v");
});

test("TypeScript output imports the types from the package", () => {
  const built = buildModulesTsWith(SHAPES, "@mochi-lang/runtime", opts);
  if (built._tag === "Err") throw new Error(built.error[0]?.message);
  expect(built.value.at(-1)?.js).toContain(
    'import type { Vec2, Vec3, Vec4 } from "@mochi-lang/compiler/gpu"',
  );
});

test("wasm gives the values of JS", async () => {
  const built = buildWasmWith(SHAPES, opts);
  if (built._tag === "Err") throw new Error(built.error[0]?.message);
  const module = wasmModule(built.value);
  const wasm = new WebAssembly.Instance(module, wasmImports(module)).exports;
  const names = ["boxAt", "unit", "light", "blend", "wave", "piped", "rings"] as const;
  type Shape = (x: number, y: number) => number;
  const js: Record<(typeof names)[number], Shape> = await import(SHAPES);
  for (const name of names)
    for (const [x, y] of [
      [0.5, 1],
      [-2, 3.25],
      [7, -0.5],
    ] as const) {
      const want = js[name](x, y);
      expect(Number.isFinite(want)).toBe(true);
      expect((wasm[name] as Shape)(x, y)).toBe(want);
    }
});
