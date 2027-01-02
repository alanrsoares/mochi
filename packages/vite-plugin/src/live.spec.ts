// New code in a page that runs, through a real Vite server (ADR 0320). The runner of Vite
// takes the updates of a module as a browser does.
import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoPath } from "@mochi-lang/test-support";
import { mochiPlugin } from "@mochi-lang/vite-plugin";
import { createServer, createServerModuleRunner, type ViteDevServer } from "vite";

const cache = repoPath(import.meta.url, "node_modules/.cache");
mkdirSync(cache, { recursive: true });
const root = mkdtempSync(join(cache, "vite-live-"));
const write = (name: string, text: string): void => writeFileSync(join(root, name), text);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const TIMEOUT = 30_000;

/** What the pages of a test did. */
const did: string[] = [];
/** The updates that did not work. */
const failed: unknown[] = [];
let server: ViteDevServer;
let runner: ReturnType<typeof createServerModuleRunner>;

const rules = (body: string, more = ""): string => `export type Mood = | Calm | Wild
export type State = { count: number, mood: Mood${more ? ", more: number" : ""} }
export let start = () => { count: 1, mood: Calm${more} }
export let label = (s: State) => ${body}
`;
const say = (word: string): string => `"${word} \${show(s.count)}"`;
const page = `import { live } from "@mochi-lang/web/live"
import { label, start } from "./rules.mochi"
extern tell : string -> () = global "tell"
ignore(live(before => {
  let state = Option.unwrapOr(start(), before);
  tell(Option.isSome(before) ? "again: \${label(state)}" : "start: \${label(state)}");
  Ok({ state: () => { ...state, count: state.count + 1 }, stops: [() => tell("stop")] })
}))
`;

/** Writes the file, and waits until the pages did as many things as `want` has. */
const change = async (name: string, text: string, want: readonly string[]): Promise<void> => {
  did.splice(0);
  failed.splice(0);
  write(name, text);
  server.watcher.emit("change", join(root, name));
  // Code with an error does nothing in the page. The runner tells when that update ends: the
  // next write must not come before it.
  const isDone = (): boolean => (want.length === 0 ? failed.length > 0 : did.length >= want.length);
  for (const _ of Array(500)) {
    if (isDone()) break;
    await Bun.sleep(20);
  }
  expect(isDone()).toBe(true);
  expect(did).toEqual([...want]);
};

beforeEach(async () => {
  did.splice(0);
  Object.assign(globalThis, { tell: (text: string) => did.push(text) });
  write("rules.mochi", rules(say("a")));
  write("main.mochi", page);
  server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    plugins: [mochiPlugin()],
    appType: "custom",
    server: { middlewareMode: true, ws: false },
  });
  // The plugin reloads the pages of a browser. Here the runner is the browser.
  const send = server.ws.send.bind(server.ws);
  server.ws.send = (payload: unknown) => {
    send(payload as Parameters<typeof send>[0]);
    server.environments.ssr.hot.send(payload as Parameters<typeof send>[0]);
  };
  runner = createServerModuleRunner(server.environments.ssr, {
    hmr: { logger: { error: (e) => failed.push(e), debug: () => undefined } },
  });
  await runner.import("/main.mochi");
  expect(did).toEqual(["start: a 1"]);
});
afterEach(async () => {
  await runner.close();
  await server.close();
  Reflect.deleteProperty(globalThis, "tell");
});

test(
  "a new function gets the old state, and code with an error leaves the page on",
  async () => {
    await change("rules.mochi", rules(say("b")), ["again: b 2", "stop"]);
    await change("rules.mochi", rules("s.missing"), []);
    await change("rules.mochi", rules(say("c")), ["again: c 3", "stop"]);
  },
  TIMEOUT,
);

test(
  "another type of the state starts from the beginning",
  async () => {
    await change("rules.mochi", rules(say("b"), ", more: 1"), ["start: b 1"]);
    // The type of the state has the name of this variant, and the variant has a new member.
    const moods = rules(say("c"), ", more: 1").replace("| Wild", "| Wild | Sad");
    await change("rules.mochi", moods, ["start: c 1"]);
    // The state has no value of this type.
    await change("rules.mochi", `${moods}type Other = { n: number }\n`, ["again: c 2", "stop"]);
  },
  TIMEOUT,
);

test(
  "the exports of a wasm module are a part of the type of the state",
  async () => {
    const game = (field: string, by: number): string => `type Game = { ${field}: number }
export let start = () => { ${field}: 1 }
export let tick = (g: Game) => { ${field}: g.${field} + ${by} }
`;
    write("game.mochi", game("x", 1));
    // The page does not know the type of the game, so only the module can tell it.
    const wasmPage = `${page}
extern init : () -> () = "./game.mochi?wasm" "default"
export let load = () => init()
`;
    await change("main.mochi", wasmPage, ["start: a 1"]);
    await change("game.mochi", game("x", 2), ["again: a 2", "stop"]);
    await change("game.mochi", game("y", 2), ["start: a 1"]);
  },
  TIMEOUT,
);
