// Multi-file module driver: graph resolution, dependency order, and
// cross-module type inference. Build fixtures are written to a temp dir (the
// self-hosted driver reads real files); diagnostics fixtures stay in memory.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  type CompilerModuleOutput,
  type CompilerRecoveryGraphCache,
  createRecoveryGraphCache,
} from "@mochi-lang/compiler/graph";
import { buildModulesWith, defaultOptions } from "@mochi-lang/compiler/module";
import { moduleDiagnostics } from "@mochi-lang/dx/diagnostics";
import { isErr, unwrapErr, unwrapOk } from "@onrails/result";

const root = mkdtempSync(join(tmpdir(), "mochi-module-spec-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let fixtures = 0;

// Build from a `{ path: source }` fixture of absolute paths, written under a
// fresh temp dir; output paths are mapped back to the fixture's own.
const build = (files: Record<string, string>, entry: string) => {
  const dir = join(root, String(fixtures++));
  for (const [p, src] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), src);
  }
  const r = buildModulesWith(join(dir, entry), defaultOptions);
  return r._tag === "Ok"
    ? { ...r, value: r.value.map((o) => ({ ...o, path: o.path.slice(dir.length) })) }
    : r;
};

const jsFor = (outs: CompilerModuleOutput[], suffix: string): string =>
  outs.find((o) => o.path.endsWith(suffix))!.js;

const MATH = "export let double = x => mul(x, 2)\nexport let inc = x => add(x, 1)\n";

test("a module graph compiles both files, dependency-first", async () => {
  const files = {
    "/p/math.mochi": MATH,
    "/p/main.mochi": 'import { double, inc } from "./math"\nlet r = 5 |> double |> inc\n',
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  expect(outs.map((o) => o.path)).toEqual(["/p/math.mochi", "/p/main.mochi"]); // dep before dependent
  expect(jsFor(outs, "main.mochi")).toContain('import { double, inc } from "./math.js";');
  expect(jsFor(outs, "math.mochi")).toContain("export const double");
});

test("an exported binding's type crosses the boundary", async () => {
  const files = {
    "/p/math.mochi": MATH,
    "/p/main.mochi": 'import { double } from "./math"\nlet bad = double("hi")\n',
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true); // double : number -> number, applied to a string
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("cannot unify");
});

test("a component from a namespace has its props checked", () => {
  const main = (tag: string) => ({
    "/p/ui.mochi":
      "type P = { label: string }\nexport let Card = (props: P) => <b>{props.label}</b>\n",
    "/p/main.mochi": `import * as Ui from "./ui"\nlet el = ${tag}\n`,
  });
  const ok = unwrapOk(build(main('<Ui.Card label="x" />'), "/p/main.mochi"));
  expect(jsFor(ok, "main.mochi")).toContain('h(Ui.Card, { label: "x" }, [])');
  const bad = build(main("<Ui.Card label={1} />"), "/p/main.mochi");
  expect(unwrapErr(bad)[0]!.message).toContain("cannot unify");
});

test("a polymorphic export instantiates fresh at each use site", async () => {
  const files = {
    "/p/id.mochi": "export let id = x => x\n",
    "/p/main.mochi": 'import { id } from "./id"\nlet n = id(42)\nlet s = id("hi")\n',
  };
  expect(isErr(build(files, "/p/main.mochi"))).toBe(false);
});

test("importing a name the module does not export is an error", async () => {
  const files = {
    "/p/math.mochi": MATH,
    "/p/main.mochi": 'import { nope } from "./math"\nlet x = nope\n',
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("has no export 'nope'");
});

test("an import cycle is reported, not looped on", async () => {
  const files = {
    "/p/a.mochi": 'import { b } from "./b"\nexport let a = b\n',
    "/p/b.mochi": 'import { a } from "./a"\nexport let b = a\n',
  };
  const r = build(files, "/p/a.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("import cycle");
});

test("an exported variant's constructors are importable", async () => {
  const files = {
    "/p/opt.mochi": "export type Option a =\n  | Some(value: a)\n  | None\n",
    "/p/main.mochi": 'import { Some, None } from "./opt"\nlet x = Some(1)\nlet y = None\n',
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  expect(jsFor(outs, "opt.mochi")).toContain(
    'export const Some = (value) => ({ _tag: "Some", value });',
  );
  expect(jsFor(outs, "main.mochi")).toContain("const x = Some(1);");
});

const OPT = "export type Option a =\n  | Some(value: a)\n  | None\n";

test("a switch on an imported variant is exhaustiveness-checked and destructures its named field", async () => {
  const files = {
    "/p/opt.mochi": OPT,
    "/p/main.mochi":
      'import { Some, None } from "./opt"\n' +
      "let get = o => switch o { | Some(v) => v | None => 0 }\n",
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  // Pattern must destructure the imported ctor's KEY (`value`), not positional `_0`.
  expect(jsFor(outs, "main.mochi")).toContain("const { value: v } = $match;");
});

test("a non-exhaustive switch on an imported variant is rejected", async () => {
  const files = {
    "/p/opt.mochi": OPT,
    "/p/main.mochi":
      'import { Some, None } from "./opt"\n' + "let get = o => switch o { | Some(v) => v }\n", // missing None, no catch-all
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("missing None");
});

test("an exported binding is reachable via import * as", async () => {
  const files = {
    "/p/math.mochi": MATH,
    "/p/main.mochi": 'import * as M from "./math"\nlet r = 5 |> M.double |> M.inc\n',
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  expect(jsFor(outs, "main.mochi")).toContain('import * as M from "./math.js";');
  expect(jsFor(outs, "main.mochi")).toContain("M.double");
});

test("a switch on a namespace-imported variant uses qualified patterns", async () => {
  const files = {
    "/p/opt.mochi": OPT,
    "/p/main.mochi":
      'import * as Opt from "./opt"\n' +
      "let get = o => switch o { | Opt.Some(v) => v | Opt.None => 0 }\n" +
      "let x = Opt.Some(1)\n",
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  expect(jsFor(outs, "main.mochi")).toContain('import * as Opt from "./opt.js";');
  expect(jsFor(outs, "main.mochi")).toContain("const { value: v } = $match;");
  expect(jsFor(outs, "main.mochi")).toContain("Opt.Some(1)");
});

test("import * as a reserved prelude namespace is rejected", async () => {
  const files = {
    "/p/math.mochi": MATH,
    "/p/main.mochi": 'import * as List from "./math"\nlet x = List.double\n',
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("reserved");
});

const SHAPE =
  "export type Shape =\n  | Circle(r: number)\n  | Square(s: number)\nexport let origin = 0\n";

test("a named import does not leak sibling constructors (ADR 0082)", async () => {
  const files = {
    "/p/shapes.mochi": SHAPE,
    "/p/main.mochi":
      'import { origin } from "./shapes"\n' + "let f = s => switch s { | Circle(r) => r }\n",
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("unknown constructor 'Circle'");
});

test("importing one ctor still exhausts the whole owning type (ADR 0082)", async () => {
  const files = {
    "/p/shapes.mochi": SHAPE,
    "/p/main.mochi":
      'import { Circle } from "./shapes"\n' + "let f = s => switch s { | Circle(r) => r }\n",
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("non-exhaustive");
});

test("a string union inside an imported variant closes a switch (ADR 0269)", () => {
  const boxes =
    'export type Size = "small" | "large"\nexport type Box = | Box(size: Size) | Empty\n';
  const main = (arms: string) => ({
    "/p/boxes.mochi": boxes,
    "/p/main.mochi": `import * as B from "./boxes"\nlet f = b => switch b { | B.Empty => 0 ${arms} }\nlet g = (s: B.Size) => switch s { | "small" => 1 | "large" => 2 }\n`,
  });
  const one = '| B.Box("small") => 1';
  expect(isErr(build(main(`${one} | B.Box("large") => 2`), "/p/main.mochi"))).toBe(false);
  const r = build(main(one), "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("'B.Box(\"large\")' is not matched");
});

test("a namespace import requires qualified ctor patterns (ADR 0082)", async () => {
  const files = {
    "/p/shapes.mochi": SHAPE,
    "/p/main.mochi":
      'import * as S from "./shapes"\n' +
      "let f = s => switch s { | S.Circle(r) => r | S.Square(w) => w }\n",
  };
  expect(isErr(build(files, "/p/main.mochi"))).toBe(false);

  const bare = {
    "/p/shapes.mochi": SHAPE,
    "/p/main.mochi":
      'import * as S from "./shapes"\n' +
      "let f = s => switch s { | Circle(r) => r | Square(w) => w }\n",
  };
  const r = build(bare, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toMatch(/unknown constructor/);
});

test("same-name ctors from two deps collide at the second import (ADR 0082)", async () => {
  const files = {
    "/p/a.mochi": "export type A = | Empty\n",
    "/p/b.mochi": "export type B = | Empty\n",
    "/p/main.mochi": 'import { Empty } from "./a"\nimport { Empty } from "./b"\nlet x = Empty\n',
  };
  const r = build(files, "/p/main.mochi");
  expect(isErr(r)).toBe(true);
  if (isErr(r)) expect(unwrapErr(r)[0]!.message).toContain("duplicate constructor 'Empty'");
});

test("the same ctor imported twice from one module is the same type (ADR 0082)", async () => {
  const files = {
    "/p/opt.mochi": "export type Box a = | Hold(a)\n",
    "/p/wrap.mochi": 'import { Hold } from "./opt"\nexport let wrap = x => Hold(x)\n',
    "/p/main.mochi":
      'import { Hold } from "./opt"\n' +
      'import { wrap } from "./wrap"\n' +
      "let x = wrap(1)\n" +
      "let n = switch x { | Hold(v) => v }\n",
  };
  expect(isErr(build(files, "/p/main.mochi"))).toBe(false);
});

// --- diagnostics graph cache (ADR 0095) --------------------------------------
//
// Checking an entry infers every dependency of it, so checking N modules that
// share a graph re-infers that graph N times. The bootstrap recovery cache
// removes that redundancy; these guard that it never changes an ANSWER.

/** Diagnostics for `entry` against a `{ path: source }` fixture. */
const diagnose = (
  files: Record<string, string>,
  entry: string,
  cache?: CompilerRecoveryGraphCache,
) => {
  const read = async (p: string): Promise<string> => {
    const src = files[p];
    if (src === undefined) throw new Error(`no such file ${p}`);
    return src;
  };
  return moduleDiagnostics(entry, files[entry]!, read, { cache });
};

test("a cached run answers exactly what an uncached run answers", async () => {
  const files = {
    "/lib.mochi": 'export let one = 1\nexport let name = "mochi"\n',
    "/mid.mochi": 'import { one } from "/lib.mochi"\nexport let two = one + 1\n',
    "/app.mochi": 'import { two } from "/mid.mochi"\nexport let three = two + 1\n',
  };
  const cache = createRecoveryGraphCache();
  for (const entry of ["/lib.mochi", "/mid.mochi", "/app.mochi"]) {
    expect(await diagnose(files, entry, cache)).toEqual(await diagnose(files, entry));
  }
  // The shared dependency was inferred once, not once per entry.
  expect(cache.modules.size).toBeGreaterThan(0);
});

test("editing a dependency invalidates the modules downstream of it", async () => {
  const cache = createRecoveryGraphCache();
  const before = {
    "/lib.mochi": "export let one = 1\n",
    "/app.mochi": 'import { one } from "/lib.mochi"\nexport let sum = one + 1\n',
  };
  expect(await diagnose(before, "/app.mochi", cache)).toEqual([]);

  // `one` is a string now, so `one + 1` in the UNCHANGED entry must start failing.
  const after = {
    "/lib.mochi": 'export let one = "1"\n',
    "/app.mochi": before["/app.mochi"],
  };
  const stale = await diagnose(after, "/app.mochi", cache);
  expect(stale.map((d) => d.message)).toEqual(
    (await diagnose(after, "/app.mochi")).map((d) => d.message),
  );
  expect(stale.length).toBeGreaterThan(0);
});

test("a dependency that reverts is answered as it was, not as it briefly became", async () => {
  const cache = createRecoveryGraphCache();
  const good = {
    "/lib.mochi": "export let one = 1\n",
    "/app.mochi": 'import { one } from "/lib.mochi"\nexport let sum = one + 1\n',
  };
  const bad = { ...good, "/lib.mochi": 'export let one = "1"\n' };
  expect(await diagnose(good, "/app.mochi", cache)).toEqual([]);
  expect((await diagnose(bad, "/app.mochi", cache)).length).toBeGreaterThan(0);
  expect(await diagnose(good, "/app.mochi", cache)).toEqual([]);
});

test("an entry seen earlier as a dependency reuses that inference", async () => {
  const files = {
    "/lib.mochi": "export let one = 1\n",
    "/app.mochi": 'import { one } from "/lib.mochi"\nexport let sum = one + 1\n',
  };
  const cache = createRecoveryGraphCache();
  // Diagnosing the importer infers `/lib.mochi` as a dependency...
  expect(await diagnose(files, "/app.mochi", cache)).toEqual([]);
  const beforeModules = cache.modules.size;
  // ...so asking about `/lib.mochi` itself must not infer it a second time.
  expect(await diagnose(files, "/lib.mochi", cache)).toEqual(await diagnose(files, "/lib.mochi"));
  expect(cache.modules.size).toBe(beforeModules);
});

test("a reused entry still reports the diagnostics it had as a dependency", async () => {
  const files = {
    "/lib.mochi": 'export let bad = 1 + "nope"\n',
    "/app.mochi": 'import { bad } from "/lib.mochi"\nexport let use = bad\n',
  };
  const cache = createRecoveryGraphCache();
  await diagnose(files, "/app.mochi", cache);
  const reused = await diagnose(files, "/lib.mochi", cache);
  expect(reused.map((d) => d.message)).toEqual(
    (await diagnose(files, "/lib.mochi")).map((d) => d.message),
  );
  expect(reused.length).toBeGreaterThan(0);
});

test('a "use open" entry does not reuse its lenient dependency inference', async () => {
  // As a dependency this file infers OPEN, so `hostGlobal` is allowed. As an
  // entry the editor infers it STRICT, so the same bytes must still be flagged.
  const files = {
    "/open.mochi": '"use open"\nexport let value = hostGlobal + 1\n',
    "/app.mochi": 'import { value } from "/open.mochi"\nexport let use = value\n',
  };
  const cache = createRecoveryGraphCache();
  expect(await diagnose(files, "/app.mochi", cache)).toEqual([]);
  const asEntry = await diagnose(files, "/open.mochi", cache);
  expect(asEntry.map((d) => d.message)).toEqual(
    (await diagnose(files, "/open.mochi")).map((d) => d.message),
  );
  expect(asEntry.some((d) => d.message.includes("hostGlobal"))).toBe(true);
});

// ADR 0273: `import "./x"` runs a file and binds nothing.
test("an import for effects keeps its place and its host path", async () => {
  const files = {
    "/p/start.mochi": 'extern log : string -> () = global "console" "log"\nlog("start")\n',
    "/p/a.mochi": "export let a = 1\n",
    "/p/main.mochi":
      'import "./setup.js"\nimport "./start"\nimport { a } from "./a"\nimport "./index.css"\nimport "@scope/pkg/theme.css"\nexport let b = a\n',
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  expect(outs.map((o) => o.path)).toEqual(["/p/start.mochi", "/p/a.mochi", "/p/main.mochi"]);
  expect(jsFor(outs, "main.mochi")).toStartWith(
    'import "./setup.js";\nimport "./start.js";\nimport { a } from "./a.js";\nimport "./index.css";\nimport "@scope/pkg/theme.css";\n',
  );
  expect(await diagnose(files, "/p/main.mochi")).toEqual([]);
});

test("an import for effects reads the module that it names", async () => {
  const files = { "/p/bad.mochi": 'let x = 1 + "a"\n', "/p/main.mochi": 'import "./bad"\n' };
  expect(unwrapErr(build(files, "/p/main.mochi"))[0]!.message).toContain("cannot unify");
  const missing = build({ "/p/main.mochi": 'import "./none"\n' }, "/p/main.mochi");
  expect(unwrapErr(missing)[0]!.message).toContain("cannot read module");
  const [error] = await diagnose(files, "/p/main.mochi");
  expect(error!.message).toContain("module './bad' failed to compile");
});

// ADR 0274: `import { T }` can name a type.
const MODELS = `export type Point = { x: number, y: number }
type Style = { fill: string }
export type Mark = { at: Point, style?: Style }
export type User = User(string)
type Hidden = { h: number }
`;

test("a type is imported by name", async () => {
  const files = {
    "/p/models.mochi": MODELS,
    "/p/main.mochi": `import { Point, Mark, User } from "./models"
export let left = (m: Mark) => m.at.x
export let name = (u: User) => switch u { | User(n) => n }
export let p : Point = { x: 1, y: 2 }
export let v = left({ at: p, style: { fill: "red" } })
`,
    "/p/types.mochi": `import { Point } from "./models"\nexport let f = (p: Point) => p.y\n`,
  };
  const outs = unwrapOk(build(files, "/p/main.mochi"));
  // Only `User` is also a value.
  expect(jsFor(outs, "main.mochi")).toContain('import { User } from "./models.js";');
  expect(jsFor(unwrapOk(build(files, "/p/types.mochi")), "types.mochi")).not.toContain("import");
  expect(await diagnose(files, "/p/main.mochi")).toEqual([]);
});

test.each([
  [
    "a type is not a value",
    'import { Point } from "./models"\nlet a = Point\n',
    "unbound variable 'Point'",
  ],
  ["a private type", 'import { Hidden } from "./models"\n', "has no export 'Hidden'"],
  [
    "a type that the file declares too",
    'import { Point } from "./models"\ntype Point = { z: number }\n',
    "duplicate type 'Point'",
  ],
  [
    "the shape of the type",
    'import { Point } from "./models"\nlet p : Point = { x: 1 }\n',
    "missing",
  ],
])("an import of a type reports %s", (_, main, message) => {
  const r = build({ "/p/models.mochi": MODELS, "/p/main.mochi": main }, "/p/main.mochi");
  expect(unwrapErr(r)[0]!.message).toContain(message);
});
