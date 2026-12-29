// The types that a plugin makes, in declarations and in typed TypeScript (ADR 0326).
// `tsc` checks the output, because an unknown name in a declaration is an error only there.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { codegenTs, emitDts } from "@mochi-lang/compiler";
import {
  buildModulesTsWith,
  type CompilerOptions,
  defaultOptions,
  emitDtsForFileWith,
} from "@mochi-lang/compiler/module";
import { reReducedPlugin } from "@mochi-lang/plugin-re-reduced";
import { repoPath } from "@mochi-lang/test-support";
import { unwrapOk } from "@onrails/result";

const RUNTIME = "@mochi-lang/compiler/runtime";
const options = { ...defaultOptions, plugins: [reReducedPlugin] };
const PREACT = { VNode: 'import("preact").VNode' };

const write = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};

/** The `.mochi` modules on disk while `use` runs. */
const withGraph = (modules: Record<string, string>, use: (dir: string) => void) => {
  const dir = mkdtempSync(repoPath(import.meta.url, "test/.mochi-cli-dts-"));
  try {
    for (const [name, src] of Object.entries(modules))
      write(join(dir, `${name}.mochi`), `${src}\n`);
    use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const dtsOf = (dir: string, name: string, opts: CompilerOptions = options) => {
  const out = emitDtsForFileWith(join(dir, `${name}.mochi`), RUNTIME, opts);
  if (out._tag === "Err") throw new Error(`${name}: ${out.error.message}`);
  return out.value;
};

const tsOf = (dir: string, name: string) => {
  const out = buildModulesTsWith(join(dir, `${name}.mochi`), RUNTIME, options);
  if (out._tag === "Err") throw new Error(out.error.map((e) => e.message).join());
  return out.value;
};

const entryTs = (dir: string, name: string) =>
  tsOf(dir, name).find((m) => m.path.endsWith(`${name}.mochi`))?.js;

const tsc = (dir: string) => {
  write(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        // The declarations are what this test checks.
        skipLibCheck: false,
        target: "esnext",
        module: "esnext",
        moduleResolution: "bundler",
        allowArbitraryExtensions: true,
        allowImportingTsExtensions: true,
        types: [],
      },
      include: ["**/*.ts"],
    }),
  );
  const run = Bun.spawnSync(["bunx", "tsc", "-p", join(dir, "tsconfig.json")], { cwd: dir });
  return `${run.stdout}${run.stderr}`.trim();
};

const MODULES: Record<string, string> = {
  nodes: `
export type Slot = { body: VNode }
export let items = [<li>a</li>]
export let maybe = Some(<p/>)
export let slot : Slot = { body: <p/> }`,
  intents: `
export extern defineContainer<A, B> : string -> A -> B = "@re-reduced/core" "defineContainer"
export extern Intent<A> : A = "@mochi-lang/plugin-re-reduced/runtime" "Intent"
export type Sound = Eat | Lose
export let save = Intent.storageSet("k", 1)
export let eat = Intent.custom(Eat)
export let both = (n: number) => [Intent.storageSet("k", n), Intent.custom(Lose)]
export let gameOf = (n: number) => defineContainer("game", {
  state: { n },
  actions: on => { up: on(s => { n: s.n + 1 }) },
  effects: fx => [fx.onAction("up", (_, _) => [Intent.custom(Eat)])]
})`,
  kinds: `
export extern Intent<A> : A = "@mochi-lang/plugin-re-reduced/runtime" "Intent"
export let wrap = (x) => Intent.custom(x)
export let same : Intent<a> -> Intent<a> = i => i`,
  own: `
extern Intent<A> : A = "@mochi-lang/plugin-re-reduced/runtime" "Intent"
export type Intent = Go | Stop
export let go = Go
export let del = (n: number) => { let _ = Intent.storageRemove("k") in n }`,
  rewrap: `
import * as Kinds from "./kinds.mochi"
export let again = Kinds.wrap`,
};

const CONSUMER = `
import { Intent } from "@mochi-lang/plugin-re-reduced/runtime";
import { both, eat, gameOf, save } from "./intents.mochi";
import { wrap } from "./kinds.mochi";
import { items, slot } from "./nodes.mochi";
import { again } from "./rewrap.mochi";

export const count: number = items.length;
export const body: unknown = slot.body;
export const effects = gameOf(1).effects;

let own: typeof eat = Intent.custom({ _tag: "Eat" });
own = Intent.storageRemove("k");
own = save;
own = wrap<{ _tag: "Lose" }>({ _tag: "Lose" });
export const all: (typeof eat)[] = [own, ...both(1)];
// @ts-expect-error The value of an own intent is a Sound.
own = Intent.custom(1);
// @ts-expect-error The value of a wrapped intent keeps its type.
own = wrap(1);

const seen = again(1);
export const value: unknown = seen.kind === "custom" ? seen.value : null;
`;

test("each type of a plugin has a declaration", () => {
  withGraph(MODULES, (dir) => {
    for (const name of Object.keys(MODULES))
      write(join(dir, `${name}.d.mochi.ts`), dtsOf(dir, name));
    write(join(dir, "consumer.ts"), CONSUMER);
    // A generic wrapper of an intent, as typed TypeScript.
    for (const m of [...tsOf(dir, "rewrap"), ...tsOf(dir, "own")])
      write(join(dir, "ts", `${m.path.slice(dir.length).replace(/\.mochi$/, "")}.ts`), m.js);
    expect(tsc(dir)).toBe("");
  });
}, 30_000);

test("the typed TypeScript spells the types of a plugin", () => {
  const ts = (src: string) =>
    unwrapOk(codegenTs(src, { runtimeImport: RUNTIME, plugins: [reReducedPlugin] }));
  expect(ts("export let items = (n: number) => [<li>{n}</li>]")).toContain("=> any[]");
  expect(
    ts(
      'extern Intent : a = "r" "Intent"\nexport let saves = (n: number) => [Intent.storageSet("k", n)]',
    ),
  ).toContain('import("@mochi-lang/plugin-re-reduced/runtime").IntentOf<');
  expect(ts('export extern row : string -> VNode -> VNode = "./host" "row"')).toContain(
    "_Curry<[a: string, b: any], any>",
  );
});

test("a single file keeps the name of a type that it imports", () => {
  const src = (name: string) =>
    `import { ${name} } from "./own.mochi"\nexport let f = (v: ${name}) => [v]`;
  for (const name of ["VNode", "Intent"]) {
    const want = `(v: ${name}) => ${name}[]`;
    expect(unwrapOk(codegenTs(src(name), { ...options, runtimeImport: RUNTIME }))).toContain(want);
    expect(unwrapOk(emitDts(src(name), { runtimeImport: RUNTIME }))).toContain(want);
  }
});

test("the text of a plugin's type fits where the type is", () => {
  const plugin = (name: string, text: string) => ({ name, typeNames: { Scalar: text } });
  const ts = (src: string, plugins: CompilerOptions["plugins"]) =>
    unwrapOk(codegenTs(src, { runtimeImport: RUNTIME, plugins }));
  const src = 'export extern read : string -> string -> [Scalar] = "./host" "read"';
  const union = plugin("a", "string | number");
  expect(ts(src, [union])).toContain("(string | number)[]");
  // Two plugins with one text agree. With two texts, the owner is not known.
  expect(ts(src, [union, plugin("b", "string | number")])).toContain("(string | number)[]");
  expect(ts(src, [union, plugin("b", "boolean")])).toContain("Scalar[]");
  // `any` takes no arguments.
  expect(
    ts('export extern row : string -> string -> VNode<number> = "./host" "row"', []),
  ).toContain("VNode<number>");
});

test("the .d.ts of a JS host spells the types of a plugin", () => {
  withGraph({ icons: 'export extern Icon : string -> VNode = "./host" "Icon"' }, (dir) => {
    expect(tsOf(dir, "icons").find((m) => m.path.endsWith("host.d.ts"))?.js).toBe(
      "export declare const Icon: (a: string) => any;\n",
    );
  });
});

// `tree` declares a type with the name of the plugin's.
const TREE = {
  tree: `
export type VNode = Leaf | Branch(n: number)
export let size = (v: VNode) => switch v { | Leaf => 0 | Branch(n) => n }`,
  forest: `
import { Leaf } from "./tree.mochi"
export let leaves = (n: number) => [Leaf]`,
  count: `
import { size, Leaf } from "./tree.mochi"
export let total = size(Leaf)`,
  view: `
import { total } from "./count.mochi"
extern h<A> : A = "preact" "h"
export let n = total
export let items = [<li>a</li>]
export let App = (p: { title: string }) => <div>{p.title}</div>`,
  one: `
extern h<A> : A = "preact" "h"
export type VNode = Leaf | Branch(n: number)
export let leaves = (n: number) => [Leaf]
export let App = (p: { title: string }) => <div>{p.title}</div>`,
};

test("a component does not take the type of a module that has the plugin's name", () => {
  withGraph(TREE, (dir) => {
    const dts = dtsOf(dir, "view", { ...options, dtsTypeNames: PREACT });
    expect(dts).toContain(`items: ${PREACT.VNode}[];`);
    expect(dts).toContain(`App: (props: { title: string }) => ${PREACT.VNode};`);
    for (const name of ["view", "one"]) {
      const component = "App: (props: { title: string }) => any";
      expect(dtsOf(dir, name)).toContain(component);
      expect(entryTs(dir, name)).toContain(component);
    }
  });
});

test("a type of a module keeps its name beside the plugin's", () => {
  withGraph(TREE, (dir) => {
    for (const name of ["forest", "one"]) {
      expect(dtsOf(dir, name)).toContain("=> VNode[]");
      expect(entryTs(dir, name)).toContain("=> VNode[]");
    }
    expect(dtsOf(dir, "forest")).toContain('import type { VNode } from "./tree.mochi";');
  });
});

test("a .d.ts does not import a type from the wrong module", () => {
  const graph = {
    a: "export type Shape = Circle(r: number)\nexport let sa = Circle(1)",
    b: 'export type Shape = Square(w: string)\nexport let sb = Square("x")',
    midA: 'import { sa } from "./a.mochi"\nexport let va = sa',
    midB: 'import { sb } from "./b.mochi"\nexport let vb = sb',
    both: `
import { va } from "./midA.mochi"
import { vb } from "./midB.mochi"
export let x = va
export let y = vb`,
  };
  withGraph(graph, (dir) => {
    expect(dtsOf(dir, "both")).not.toContain("import type { Shape }");
  });
});

test("an alias of a type in another module keeps the module's name", () => {
  const graph = {
    dep: "export type Kind = | One | Two",
    main: 'import * as D from "./dep.mochi"\nexport type K = D.Kind',
  };
  withGraph(graph, (dir) => {
    expect(dtsOf(dir, "main")).toContain("export type K = D.Kind;");
  });
});
