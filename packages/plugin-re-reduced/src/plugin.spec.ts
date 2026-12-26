import { expect, test } from "bun:test";
import { completeAt } from "@mochi-lang/dx/complete";
import { schemeOf, typesOf } from "@mochi-lang/test-support";
import { ok } from "@onrails/result";
import { reReducedPlugin } from "./plugin";
import { defaultInterpreters, Intent, interpretersWith, readStored } from "./runtime";

const plugins = [reReducedPlugin];

const SRC = `
export extern defineContainer : a = "@re-reduced/preact" "defineContainer"
export let counter = defineContainer(
  "docs-counter",
  {
    state: { count: 0 },
    actions: on =>
      {
        increment: on(s => { count: s.count + 1 }),
        decrement: on(s => { count: s.count - 1 })
      }
  }
)
`;

const HOOKS = `
export extern defineContainer : a = "@re-reduced/preact" "defineContainer"
export extern useContainer : a -> b = "@re-reduced/preact" "useContainer"
export extern useSelect : a -> (b -> c) -> c = "@re-reduced/preact" "useSelect"
export let counter = defineContainer(
  "docs-counter",
  {
    state: { count: 0 },
    actions: on =>
      {
        increment: on(s => { count: s.count + 1 }),
        decrement: on(s => { count: s.count - 1 })
      }
  }
)
`;

/** The whole surface: payloadful actions, `derive`, `effects`, intents. */
const FULL = `
export extern defineContainer : a = "@re-reduced/preact" "defineContainer"
export extern useContainer : a -> b = "@re-reduced/preact" "useContainer"
export extern useSelect : a -> b -> c = "@re-reduced/preact" "useSelect"
export extern useWatch : a -> b -> c -> d = "@re-reduced/preact" "useWatch"
export extern Intent : a = "./runtime" "Intent"
export extern fetchScore : string -> Task number string = "./host" "fetchScore"
export let game = defineContainer(
  "game",
  {
    state: { count: 0, name: "" },
    actions: on =>
      {
        bump: on(s => { count: s.count + 1 }),
        setName: on((s, n) => { name: n })
      },
    derive: s => { doubled: () => s.count.value * 2 },
    effects: fx =>
      [
        fx.onAction("setName", (n, ctx) => [Intent.storageSet("name", n)]),
        fx.onChange(s => s.count.value, (value, prev, ctx) => [])
      ]
  }
)
`;

test("re-reduced infer preserves the config as a structural HM record", () => {
  const shown = schemeOf(SRC, "counter", { plugins });
  expect(shown).toContain("name: string");
  expect(shown).toContain("state: { count: number }");
  expect(shown).toContain("increment: { count: number } -> { count: number }");
});

test("useContainer infers a structural store with actions and $state", () => {
  const src = `${HOOKS}
let demo = () =>
  let store = useContainer(counter) in store
`;
  const at = src.lastIndexOf("store");
  const hit = typesOf(src, { plugins }).find((t) => t.span.start === at);
  expect(hit?.display).toContain(
    "{ actions: { increment: () -> (), decrement: () -> () }, $state: { count: { value: number } }, getState: () -> { count: number }, destroyed: bool, destroy: () -> (), $derived: {} }",
  );
});

test("each action gets its own reducer type (rank-2 on builder)", () => {
  const shown = schemeOf(FULL, "game", { plugins });
  // A nullary and a payloadful reducer coexist: one `on` instantiation each.
  expect(shown).toContain("bump: { count: number, name: string } -> { count: number }");
  expect(shown).toContain("setName: { count: number, name: string } -> string -> { name: string }");
});

test("store. completes actions and $state", () => {
  const src = `${HOOKS}
let demo = () =>
  let store = useContainer(counter) in store.`.trimEnd();
  const labels = completeAt(src, src.length, { plugins: [reReducedPlugin] }).map((i) => i.label);
  expect(labels).toContain("actions");
  expect(labels).toContain("$state");
  expect(labels).toContain("$derived");
});

test("store.actions. completes action names as methods", () => {
  const src = `${HOOKS}
let demo = () =>
  let store = useContainer(counter) in store.actions.`.trimEnd();
  const items = completeAt(src, src.length, { plugins: [reReducedPlugin] });
  expect(items.map((i) => i.label)).toEqual(["decrement", "increment"]);
  expect(items.every((i) => i.kind === "method")).toBe(true);
});

test("every intent has a default interpreter", () => {
  const kinds = [
    Intent.query({ key: [], task: async () => ok(1), onOk: () => 0, onErr: () => 0 }),
    Intent.timeout(1, () => 0),
    Intent.storageSet("k", 1),
    Intent.storageRemove("k"),
  ].map((intent) => intent.kind);
  expect([...kinds, "custom"].toSorted()).toEqual(Object.keys(Intent).toSorted());
  expect(Object.keys(defaultInterpreters).toSorted()).toEqual(kinds.toSorted());
});

test("interpretersWith runs the value of a custom intent", () => {
  const seen: string[] = [];
  interpretersWith((value: string) => seen.push(value)).custom(Intent.custom("a"));
  expect(seen).toEqual(["a"]);
});

test("readStored gives a decoded value, or None", () => {
  const stored = new Map([
    ["best", "7"],
    ["bad", "{"],
  ]);
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => stored.get(key) ?? null },
  });
  try {
    const best = (key: string) =>
      readStored(key, (json) =>
        json._tag === "JNum" ? { _tag: "Some", value: json.value } : { _tag: "None" },
      );
    expect(best("best")).toEqual({ _tag: "Some", value: 7 });
    expect(best("bad")).toEqual({ _tag: "None" });
    expect(best("missing")).toEqual({ _tag: "None" });
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
