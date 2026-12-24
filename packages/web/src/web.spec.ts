import { afterEach, expect, test } from "bun:test";

// This package has no generated declarations, so the types are written here.
type Cleanup = () => void;
type Cell<A> = { readonly value: A };
type FakeShader = { source: string };
type Web = {
  after: (ms: number, run: () => void) => Cleanup;
  every: (ms: number, run: () => void) => Cleanup;
  document: () => unknown;
  onKeyDown: (doc: unknown, run: (key: string) => void) => Cleanup;
  onKeyEvent: (doc: unknown, run: (event: unknown) => void) => Cleanup;
  hasCommand: (event: unknown) => boolean;
  copyText: (text: string) => () => Promise<{ _tag: string }>;
  urlParam: (name: string) => unknown;
  setUrlParam: (name: string, value: string) => void;
  storedText: (key: string) => { _tag: string };
  canvasById: (id: string) => { _tag: string };
  canvasRefSeed: unknown;
  setFillStyle: (ctx: object, color: string) => void;
  startCanvasLoop: (ref: object, draw: (ctx: object, time: number) => void) => Cleanup;
  everyFrame: (draw: (time: number) => void) => Cleanup;
  cell: <A>(value: A) => Cell<A>;
  change: <A>(at: Cell<A>, next: (value: A) => A) => void;
  onEvent: (target: EventTarget, name: string, run: (event: Event) => void) => Cleanup;
  compileProgram: (
    gl: object,
    vertex: string,
    fragment: string,
  ) => { _tag: string; error?: string; value?: unknown };
  setUniform: (gl: object, program: unknown, name: string, value: unknown) => void;
  Vec2: (x: number, y: number) => unknown;
  Vec3s: (xs: readonly number[]) => unknown;
};

const modules = ["dom", "clipboard", "storage", "location", "time", "canvas", "cell", "webgl"].map(
  (name) => import(new URL(`../${name}.mochi`, import.meta.url).href),
);
const web: Web = Object.assign({}, ...(await Promise.all(modules)));

const undo: Cleanup[] = [];
const put = (name: string, value: unknown): void => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  undo.push(() => {
    if (saved) Object.defineProperty(globalThis, name, saved);
    else Reflect.deleteProperty(globalThis, name);
  });
};
afterEach(() => {
  for (const restore of undo.splice(0).reverse()) restore();
});

test("a parameter of the address changes, and the other parts stay", () => {
  const calls: unknown[][] = [];
  put("location", { search: "?code=a%2Bb&x=1", pathname: "/mochi/", hash: "#here" });
  put("history", { replaceState: (...args: unknown[]) => void calls.push(args) });
  expect(web.urlParam("code")).toEqual({ _tag: "Some", value: "a+b" });
  expect(web.urlParam("none")).toEqual({ _tag: "None" });
  web.setUrlParam("code", "z:é");
  expect(calls).toEqual([["", "", "/mochi/?code=z%3A%C3%A9&x=1#here"]]);
});

test("a timer runs once, an interval runs again, and a cleanup ends both", async () => {
  const runs = { once: 0, ended: 0, again: 0 };
  web.after(1, () => {
    runs.once += 1;
  });
  web.after(1, () => {
    runs.ended += 1;
  })();
  const stopped = Promise.withResolvers<void>();
  const stop = web.every(1, () => {
    runs.again += 1;
    if (runs.again < 2) return;
    stop();
    stopped.resolve();
  });
  await stopped.promise;
  await Bun.sleep(10);
  expect(runs).toEqual({ once: 1, ended: 0, again: 2 });
});

test("a key comes in lower case, until the cleanup runs", () => {
  const page = new EventTarget();
  put("document", page);
  const keys: string[] = [];
  const press = (key: string): boolean =>
    page.dispatchEvent(Object.assign(new Event("keydown"), { key }));
  const stop = web.onKeyDown(web.document(), (key) => void keys.push(key));
  press("ArrowUp");
  stop();
  press("w");
  expect(keys).toEqual(["arrowup"]);
});

test("a browser that refuses the storage gives an error", () => {
  put("localStorage", {
    getItem: () => {
      throw new Error("refused");
    },
  });
  expect(web.storedText("key")._tag).toBe("Err");
});

test("canvasById accepts only a canvas", () => {
  put("document", { getElementById: (id: string) => (id === "none" ? null : { tagName: id }) });
  expect(["CANVAS", "DIV", "none"].map((id) => web.canvasById(id)._tag)).toEqual([
    "Some",
    "None",
    "None",
  ]);
});

/** A fake browser that draws one frame for each call of `draw`. */
const fakeFrames = (): { draw: (time: number) => void; waiting: () => number } => {
  const frames = new Map<number, (time: number) => void>();
  let id = 0;
  put("requestAnimationFrame", (run: (time: number) => void) => {
    id += 1;
    frames.set(id, run);
    return id;
  });
  put("cancelAnimationFrame", (frame: number) => frames.delete(frame));
  return {
    draw: (time) => {
      const now = [...frames.values()];
      frames.clear();
      for (const run of now) run(time);
    },
    waiting: () => frames.size,
  };
};

test("a canvas loop draws each frame until its cleanup, also from a draw", () => {
  const { draw, waiting } = fakeFrames();
  const ctx = {};
  const ref = { current: { getContext: (kind: string) => (kind === "2d" ? ctx : null) } };
  const times: number[] = [];
  const stop = web.startCanvasLoop(ref, (drawn, time) => {
    expect(drawn).toBe(ctx);
    web.setFillStyle(drawn, "red");
    times.push(time);
  });
  draw(1);
  draw(2);
  stop();
  expect(waiting()).toBe(0);
  expect(times).toEqual([1, 2]);
  expect(ctx).toEqual({ fillStyle: "red" });

  const stopInDraw = web.startCanvasLoop(ref, () => stopInDraw());
  draw(3);
  expect(waiting()).toBe(0);

  web.startCanvasLoop({ current: web.canvasRefSeed }, () => undefined);
  expect(waiting()).toBe(0);
});

test("a key event tells its command key, and the cleanup ends the listener", () => {
  const page = new EventTarget();
  const seen: boolean[] = [];
  const stop = web.onKeyEvent(page, (event) => void seen.push(web.hasCommand(event)));
  const press = (keys: object) => page.dispatchEvent(Object.assign(new Event("keydown"), keys));
  press({ metaKey: true, ctrlKey: false });
  press({ metaKey: false, ctrlKey: true });
  press({ metaKey: false, ctrlKey: false });
  stop();
  press({ metaKey: true, ctrlKey: false });
  expect(seen).toEqual([true, true, false]);
});

test("a copy that the browser refuses is an error value", async () => {
  const copied: string[] = [];
  put("navigator", { clipboard: { writeText: async (text: string) => void copied.push(text) } });
  expect((await web.copyText("a")())._tag).toBe("Ok");
  put("navigator", { clipboard: { writeText: () => Promise.reject(new Error("refused")) } });
  expect((await web.copyText("b")())._tag).toBe("Err");
  put("navigator", {});
  expect((await web.copyText("c")())._tag).toBe("Err");
  expect(copied).toEqual(["a"]);
});

test("a cell keeps the newest state between events and frames", () => {
  const { draw, waiting } = fakeFrames();
  const target = new EventTarget();
  const at = web.cell({ taps: 0, time: 0 });
  const stopTaps = web.onEvent(target, "tap", () =>
    web.change(at, (now) => ({ ...now, taps: now.taps + 1 })),
  );
  const stopFrames = web.everyFrame((time) => web.change(at, (now) => ({ ...now, time })));
  target.dispatchEvent(new Event("tap"));
  draw(16);
  target.dispatchEvent(new Event("tap"));
  expect(at.value).toEqual({ taps: 2, time: 16 });
  stopTaps();
  stopFrames();
  target.dispatchEvent(new Event("tap"));
  expect(waiting()).toBe(0);
  expect(at.value).toEqual({ taps: 2, time: 16 });
});

test("a uniform goes to its place, and the text of a shader error comes back", () => {
  const calls: unknown[][] = [];
  const names = ["uHalf", "uRings[0]"];
  const gl = {
    ACTIVE_UNIFORMS: "count",
    createShader: () => ({ source: "" }),
    shaderSource: (shader: FakeShader, source: string) => {
      shader.source = source;
    },
    compileShader: () => undefined,
    getShaderParameter: (shader: FakeShader) => shader.source !== "wrong",
    getShaderInfoLog: () => "ERROR: 0:1",
    createProgram: () => ({}),
    attachShader: () => undefined,
    linkProgram: () => undefined,
    getProgramParameter: (_: unknown, what: unknown) => (what === "count" ? names.length : true),
    getActiveUniform: (_: unknown, i: number) => ({ name: names[i] }),
    getUniformLocation: (_: unknown, name: string) => name,
    uniform2f: (...args: unknown[]) => void calls.push(args),
    uniform3fv: (...args: unknown[]) => void calls.push(args),
  };
  expect(web.compileProgram(gl, "vertex", "wrong")).toEqual({ _tag: "Err", error: "ERROR: 0:1" });
  const made = web.compileProgram(gl, "vertex", "fragment");
  web.setUniform(gl, made.value, "uHalf", web.Vec2(1, 2));
  web.setUniform(gl, made.value, "uRings", web.Vec3s([1, 2, 3]));
  web.setUniform(gl, made.value, "uNotUsed", web.Vec2(1, 2));
  expect(calls).toEqual([
    ["uHalf", 1, 2],
    ["uRings[0]", [1, 2, 3]],
  ]);
});
