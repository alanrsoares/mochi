import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { checkGraph } from "@mochi-lang/compiler/graph";
import { buildWasmWith } from "@mochi-lang/compiler/module";
import { wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";

// Wasm compilation can exceed Bun's 5s default under a loaded CI runner.
setDefaultTimeout(30_000);

// This package has no generated declarations, so the types are written here.
type Cleanup = () => void;
type Cell<A> = { readonly value: A };
type FakeShader = { source: string };
type FakeNode = { name: string };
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
  storedNumber: (key: string) => { _tag: string; value?: number };
  canvasById: (id: string) => { _tag: string };
  canvasRefSeed: unknown;
  setFillStyle: (ctx: object, color: string) => void;
  startCanvasLoop: (ref: object, draw: (ctx: object, time: number) => void) => Cleanup;
  everyFrame: (draw: (time: number) => void) => Cleanup;
  cell: <A>(value: A) => Cell<A>;
  change: <A>(at: Cell<A>, next: (value: A) => A) => void;
  onEvent: (target: EventTarget, name: string, run: (event: Event) => void) => Cleanup;
  live: <S>(start: (before: Before<S>) => Started<S>) => { _tag: string };
};
type Before<S> = { readonly _tag: string; readonly value?: S };
type Started<S> =
  | { _tag: "Ok"; value: { state: () => S; stops: readonly Cleanup[] } }
  | { _tag: "Err"; error: string };

const modules = ["dom", "clipboard", "storage", "live", "location", "time", "canvas", "cell"].map(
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

// The exports of `page.mochi`, a program that uses each module of the package but `live`, which
// is for a page in JavaScript.
type Page = {
  taken: () => string[];
  start: (button: object) => Cleanup;
  copy: (text: string) => Promise<{ _tag: string; value?: string }>;
  paint: (gl: object, fragment: string) => string;
  shoot: () => { _tag: string; value?: () => Promise<{ _tag: string }> };
  pads: () => { _tag: string; value?: unknown };
  padsFrom: (deadZone: number) => { value: { left: unknown; right: unknown }[] };
  // An export of the wasm module gives a bool as 0 or 1.
  fires: () => boolean | number;
  tables: (gl: object) => void;
  press: (event: object) => string;
  origin: (event: object) => string;
  music: () => { value?: () => Promise<{ _tag: string }> };
  quiet: () => { value?: () => Promise<{ _tag: string }> };
  hasSound: () => boolean | number;
  look: (canvas: object) => number;
  glowing: (gl: object) => { value?: (uniforms: object) => void };
};

const pageFile = new URL("./fixtures/page.mochi", import.meta.url);
const pages: Record<"js" | "wasm", () => Promise<Page>> = {
  js: () => import(pageFile.href),
  wasm: async () => {
    const built = buildWasmWith(pageFile.pathname, {
      open: false,
      runtime: true,
      docs: false,
      moduleExt: ".js",
      strictEntry: false,
    });
    if (built._tag === "Err") throw new Error(built.error.map((e) => e.message).join("\n"));
    const module = wasmModule(built.value);
    return new WebAssembly.Instance(module, wasmImports(module)).exports as Page;
  },
};
const backends = ["js", "wasm"] as const;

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
  expect(web.storedNumber("key")._tag).toBe("None");
});

test("storedNumber reads only a number", () => {
  const kept: Record<string, string> = { best: "12", name: "corgi" };
  put("localStorage", { getItem: (key: string) => kept[key] ?? null });
  expect(web.storedNumber("best").value).toBe(12);
  expect(web.storedNumber("name")._tag).toBe("None");
  expect(web.storedNumber("other")._tag).toBe("None");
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

test("live gives the state to the new code, and an error leaves the old code on", () => {
  const did: unknown[] = [];
  const code = (name: string, state: number) => (before: Before<number>) => {
    did.push([name, before.value]);
    return { _tag: "Ok", value: { state: () => state, stops: [() => did.push(name)] } } as const;
  };
  const broken = () => ({ _tag: "Err", error: "no shader" }) as const;
  // The page has no other code yet, so it must say what is wrong.
  expect(web.live(broken)).toEqual(broken());
  expect(did).toEqual([]);
  expect(web.live(code("one", 1))._tag).toBe("Ok");
  expect(web.live(broken)._tag).toBe("Ok");
  expect(web.live(code("two", 2))._tag).toBe("Ok");
  expect(did).toEqual([["one", undefined], ["two", 1], "one"]);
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

test.each(backends)(
  "a page uses the browser, and its cleanup ends all of it, on %s",
  async (backend) => {
    const page = await pages[backend]();
    const { draw, waiting } = fakeFrames();
    const ctx = {};
    const canvas = { tagName: "CANVAS", getContext: () => ctx };
    const doc = Object.assign(new EventTarget(), {
      querySelectorAll: () => [{ textContent: "one" }, { textContent: "two" }],
      getElementById: () => canvas,
    });
    const scheme = Object.assign(new EventTarget(), { matches: true });
    put("document", doc);
    put("matchMedia", () => scheme);
    put("location", { search: "?code=a%2Bb" });
    put("localStorage", { getItem: () => "night" });
    const button = Object.assign(new EventTarget(), { textContent: "" });

    const stop = page.start(button);
    expect(page.taken()).toEqual(["one two", "dark true", "a+b", "night"]);
    expect(ctx).toEqual({ fillStyle: "red" });
    button.dispatchEvent(new Event("click"));
    expect(button.textContent).toBe("clicked");

    const events = () => {
      doc.dispatchEvent(Object.assign(new Event("keydown"), { key: "W" }));
      doc.dispatchEvent(new Event("paste"));
      scheme.dispatchEvent(new Event("change"));
      draw(16);
    };
    events();
    expect(page.taken()).toEqual(["key w", "paste", "scheme", "frame 16"]);
    await Bun.sleep(30);
    const timed = page.taken();
    expect(timed).toContain("late");
    expect(timed).toContain("again");

    stop();
    events();
    await Bun.sleep(20);
    expect(waiting()).toBe(0);
    expect(page.taken()).toEqual([]);
  },
);

test.each(backends)("a page copies a text, or tells why it cannot, on %s", async (backend) => {
  const { copy } = await pages[backend]();
  put("navigator", { clipboard: { writeText: async () => undefined } });
  expect(await copy("a")).toEqual({ _tag: "Ok", value: "copied" });
  put("navigator", { clipboard: { writeText: () => Promise.reject(new Error("refused")) } });
  expect(await copy("a")).toEqual({ _tag: "Ok", value: "refused" });
  put("navigator", {});
  expect((await copy("a")).value).not.toBe("copied");
});

test.each(backends)(
  "a uniform goes to its place, and the text of a shader error comes back, on %s",
  async (backend) => {
    const { paint } = await pages[backend]();
    const calls: unknown[][] = [];
    const names = ["uHalf", "uRings[0]"];
    const gl = {
      ACTIVE_UNIFORMS: 0x8b86,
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
      useProgram: () => undefined,
      getProgramParameter: (_: unknown, what: unknown) => (what === 0x8b86 ? names.length : true),
      getActiveUniform: (_: unknown, i: number) => ({ name: names[i] }),
      getUniformLocation: (_: unknown, name: string) => name,
      uniform2f: (...args: unknown[]) => void calls.push(args),
      uniform3fv: (...args: unknown[]) => void calls.push(args),
    };
    expect(paint(gl, "wrong")).toBe("ERROR: 0:1");
    expect(paint(gl, "fragment")).toBe("painted");
    expect(calls).toEqual([
      ["uHalf", 1, 2],
      ["uRings[0]", [1, 2, 3]],
    ]);
  },
);

test.each(backends)("a table sends only the rows that hold numbers, on %s", async (backend) => {
  const { tables } = await pages[backend]();
  const calls: unknown[][] = [];
  const note =
    (name: string) =>
    (...args: unknown[]) =>
      void calls.push([name, ...args]);
  tables({
    TEXTURE_2D: 1,
    FLOAT: 2,
    RGBA: 3,
    RGBA32F: 4,
    TEXTURE_MIN_FILTER: 5,
    TEXTURE_MAG_FILTER: 6,
    NEAREST: 7,
    createTexture: () => "table",
    bindTexture: note("bind"),
    texStorage2D: note("storage"),
    texParameteri: note("filter"),
    texSubImage2D: note("send"),
  });
  const numbers = new Float32Array(2 * 3 * 4);
  numbers[5] = 0.5;
  const send = (rows: number) => ["send", 1, 0, 0, 0, 2, rows, 3, 2, numbers];
  expect(calls).toEqual([
    ["bind", 1, "table"],
    ["storage", 1, 1, 4, 2, 3],
    ["filter", 1, 5, 7],
    ["filter", 1, 6, 7],
    ["bind", 1, "table"],
    send(1),
    ["bind", 1, "table"],
    send(3),
  ]);
});

test.each(backends)("a page reads a finger, a key and the window, on %s", async (backend) => {
  const { look, origin, press, taken } = await pages[backend]();
  const finger = { pointerId: 4, pointerType: "touch", clientX: 10, clientY: 2.5, code: "KeyW" };
  expect(press(finger)).toBe("KeyW 4 true 10 2.5");
  expect(press({ ...finger, pointerType: "mouse" })).toBe("KeyW 4 false 10 2.5");
  expect(origin({ target: { id: "sound" }, currentTarget: { id: "page" } })).toBe("sound");
  const events = new EventTarget();
  put("addEventListener", events.addEventListener.bind(events));
  expect(look({ clientWidth: 320 })).toBe(320);
  events.dispatchEvent(new Event("blur"));
  expect(taken()).toEqual(["blur"]);
});

/** What WebGL tells about the uniforms of `glow.mochi`, and one of the vertex shader. */
const active = [
  ["uTime", 0x1406, 1],
  ["uOn", 0x8b56, 1],
  ["uSize", 0x8b50, 1],
  ["uTint", 0x8b52, 1],
  ["uLight.pos", 0x8b51, 1],
  ["uLight.power", 0x1406, 1],
  ["uRings[0]", 0x8b51, 3],
  ["uPosts[0]", 0x1406, 3],
  ["uLights[0].pos", 0x8b51, 1],
  ["uLights[0].power", 0x1406, 1],
  ["uLights[1].pos", 0x8b51, 1],
  ["uLights[1].power", 0x1406, 1],
  ["uFront", 0x8b5e, 1],
  ["uBack", 0x8b5e, 1],
  ["uOrigin", 0x8b50, 1],
] as const;

test.each(backends)(
  "a program of a shader sets each uniform from its field, fills the arrays and binds the textures, on %s",
  async (backend) => {
    const { glowing } = await pages[backend]();
    const calls: unknown[][] = [];
    const sources: string[] = [];
    const setter =
      (width: number) =>
      (...args: unknown[]) =>
        void calls.push([width, ...args]);
    const program = {};
    const [front, back] = [{ image: "front" }, { image: "back" }];
    const made = glowing({
      ACTIVE_UNIFORMS: 0x8b86,
      SAMPLER_2D: 0x8b5e,
      TEXTURE_2D: 0x0de1,
      TEXTURE0: 100,
      FLOAT_VEC2: 0x8b50,
      FLOAT_VEC3: 0x8b51,
      FLOAT_VEC4: 0x8b52,
      createShader: () => ({}),
      shaderSource: (_: unknown, source: string) => void sources.push(source),
      compileShader: () => undefined,
      getShaderParameter: () => true,
      createProgram: () => program,
      attachShader: () => undefined,
      linkProgram: () => undefined,
      getProgramParameter: (_: unknown, what: unknown) => (what === 0x8b86 ? active.length : true),
      getActiveUniform: (_: unknown, i: number) => {
        const [name, type, size] = active[i]!;
        return { name, type, size };
      },
      getUniformLocation: (_: unknown, name: string) => name,
      useProgram: (used: unknown) => void calls.push(["use", used === program]),
      activeTexture: (unit: number) => void calls.push(["unit", unit]),
      bindTexture: (kind: string, texture: unknown) => void calls.push(["bind", kind, texture]),
      uniform1i: (...args: unknown[]) => void calls.push(["uniform1i", ...args]),
      uniform1fv: setter(1),
      uniform2fv: setter(2),
      uniform3fv: setter(3),
      uniform4fv: setter(4),
    });
    expect(sources[1]).toStartWith("#version 300 es\n");
    expect(sources[1]).toContain("uniform vec3 uRings[3];");

    made.value?.({
      uTime: 2,
      uOn: true,
      uSize: { x: 3, y: 4 },
      uTint: { x: 0.1, y: 0.2, z: 0.3, w: 1 },
      uLight: { pos: { x: 5, y: 6, z: 7 }, power: 8 },
      uRings: [{ x: 1, y: 2, z: 3 }],
      uPosts: [],
      uLights: [{ pos: { x: 9, y: 9, z: 9 }, power: 4 }],
      uFront: front,
      uBack: back,
    });
    expect(calls).toEqual([
      ["use", true],
      [1, "uTime", [2]],
      [1, "uOn", [1]],
      [2, "uSize", [3, 4]],
      [4, "uTint", [0.1, 0.2, 0.3, 1]],
      [3, "uLight.pos", [5, 6, 7]],
      [1, "uLight.power", [8]],
      [3, "uRings[0]", [1, 2, 3, 0, 0, 0, 0, 0, 0]],
      [1, "uPosts[0]", [0, 0, 0]],
      [3, "uLights[0].pos", [9, 9, 9]],
      [1, "uLights[0].power", [4]],
      [3, "uLights[1].pos", [0, 0, 0]],
      [1, "uLights[1].power", [0]],
      ["unit", 100],
      ["bind", 0x0de1, front],
      ["uniform1i", "uFront", 0],
      ["unit", 101],
      ["bind", 0x0de1, back],
      ["uniform1i", "uBack", 1],
    ]);
  },
);

/** A fake `AudioContext` that writes down each call, with the kind of its node. */
const fakeAudio = (resume: () => Promise<void>, state = "suspended"): { calls: unknown[][] } => {
  const calls: unknown[][] = [];
  const note =
    (...head: unknown[]) =>
    (...args: unknown[]) =>
      void calls.push([...head, ...args]);
  const param = (name: string) => ({
    set value(value: number) {
      calls.push([name, "value", value]);
    },
    setValueAtTime: note(name, "set"),
    linearRampToValueAtTime: note(name, "line"),
    exponentialRampToValueAtTime: note(name, "curve"),
  });
  const node = (name: string) => ({
    name,
    gain: param(`${name}.gain`),
    frequency: param(`${name}.frequency`),
    set type(type: string) {
      calls.push([name, "type", type]);
    },
    connect: (to: FakeNode) => void calls.push([name, "to", to.name]),
    set loopStart(at: number) {
      calls.push([name, "from", at]);
    },
    set loopEnd(at: number) {
      calls.push([name, "to second", at]);
    },
    start: note(name, "start"),
    stop: note(name, "stop"),
  });
  let gains = 0;
  put(
    "AudioContext",
    class {
      currentTime = 10;
      sampleRate = 4;
      destination = { name: "speakers" };
      state = state;
      resume = resume;
      suspend = async () => void calls.push(["suspend"]);
      decodeAudioData = async (bytes: ArrayBuffer) => {
        if (bytes.byteLength === 0) throw new Error("no sound in it");
        return { bytes };
      };
      createGain = () => {
        gains += 1;
        return node(`gain${gains}`);
      };
      createOscillator = () => node("tone");
      createBufferSource = () => node("noise");
      createBiquadFilter = () => node("band");
      createBuffer = (channels: number, length: number, rate: number) => ({
        copyToChannel: (samples: Float32Array, channel: number) => {
          expect([channels, length, rate, channel]).toEqual([1, 4, 4, 0]);
          expect(samples).toHaveLength(4);
          expect(samples.every((x) => x >= -1 && x < 1)).toBe(true);
        },
      });
    },
  );
  return { calls };
};

test.each(backends)(
  "an effect has a pitch and an envelope, and its cleanup stops it, on %s",
  async (backend) => {
    const { shoot } = await pages[backend]();
    const { calls } = fakeAudio(async () => undefined);
    const opened = shoot();
    expect(calls).toEqual([
      ["gain1", "to", "speakers"],
      ["gain1.gain", "value", 0.5],
      ["tone", "type", "square"],
      ["tone.frequency", "set", 880, 10],
      // A curve to 0 throws, so the lowest pitch is 1.
      ["tone.frequency", "curve", 1, 10.75],
      ["gain2.gain", "set", 0, 10],
      ["gain2.gain", "line", 0.75, 10.25],
      ["gain2.gain", "curve", 0.0001, 10.75],
      ["tone", "to", "gain2"],
      ["gain2", "to", "gain1"],
      ["tone", "start", 10],
      ["tone", "stop", 10.75],
      ["gain3.gain", "set", 0, 12],
      ["gain3.gain", "line", 1, 12],
      ["gain3.gain", "curve", 0.0001, 13],
      ["noise", "to", "gain3"],
      ["gain3", "to", "gain1"],
      ["noise", "start", 12],
      ["noise", "stop", 13],
      ["gain4.gain", "set", 0, 13],
      ["gain4.gain", "line", 1, 13.5],
      ["gain4.gain", "curve", 0.0001, 14.5],
      ["band", "type", "bandpass"],
      ["band.frequency", "set", 300, 13],
      ["band.frequency", "curve", 900, 14.5],
      ["band", "to", "gain4"],
      ["noise", "to", "band"],
      ["gain4", "to", "gain1"],
      ["noise", "start", 13],
      ["noise", "stop", 14.5],
      ["noise", "stop"],
    ]);
    expect((await opened.value?.())?._tag).toBe("Ok");
  },
);

test.each(backends)("a recording plays again and again until it stops, on %s", async (backend) => {
  const { music, quiet } = await pages[backend]();
  const { calls } = fakeAudio(async () => undefined);
  const songs = [new Response("song"), new Response("")];
  put("fetch", async (url: string) => {
    calls.push(["fetch", url]);
    return songs.shift();
  });
  expect((await music().value?.())?._tag).toBe("Ok");
  expect(calls.slice(1)).toEqual([
    ["fetch", "/song.m4a"],
    ["noise", "from", 0.5],
    ["noise", "to second", 129],
    ["gain2.gain", "set", 0, 10],
    ["gain2.gain", "line", 0.25, 14],
    ["noise", "to", "gain2"],
    ["gain2", "to", "gain1"],
    ["noise", "start", 10],
    ["noise", "stop"],
  ]);
  // A file with no sound in it, such as an error page.
  expect((await music().value?.())?._tag).toBe("Err");
  expect((await quiet().value?.())?._tag).toBe("Ok");
  expect(calls.at(-1)).toEqual(["suspend"]);
});

test.each(backends)("the sound is on only while its clock runs, on %s", async (backend) => {
  const { hasSound } = await pages[backend]();
  const isOn = (state: string): boolean => {
    fakeAudio(async () => undefined, state);
    return Boolean(hasSound());
  };
  // Safari gives `interrupted` for a phone call.
  expect(["suspended", "running", "interrupted", "closed"].map(isOn)).toEqual([
    false,
    true,
    false,
    false,
  ]);
});

test.each(backends)("a browser that refuses the sound gives an error, on %s", async (backend) => {
  const { shoot } = await pages[backend]();
  fakeAudio(() => Promise.reject(new Error("refused")));
  expect((await shoot().value?.())?._tag).toBe("Err");
  put(
    "AudioContext",
    class {
      constructor() {
        throw new Error("no device");
      }
    },
  );
  expect(shoot()._tag).toBe("Err");
  put("AudioContext", undefined);
  expect(shoot()._tag).toBe("Err");
});

test.each(backends)(
  "a gamepad has its sticks outside the dead zone and the buttons that are down, on %s",
  async (backend) => {
    const { pads, fires } = await pages[backend]();
    const pad = (index: number, axes: number[], down: number[]) => ({
      index,
      connected: true,
      axes,
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })),
    });
    const left = { ...pad(1, [0, 0, 0, 0], [0]), connected: false };
    const centre = { x: 0, y: 0 };
    let slots: unknown[] = [null, left, pad(2, [0.1, -0.1, 0, -0.6], [1, 7, 15, 16])];
    put("navigator", { getGamepads: () => slots });
    expect(pads()).toEqual({
      _tag: "Ok",
      value: [
        {
          index: 2,
          left: centre,
          right: { x: 0, y: expect.closeTo(-0.5) },
          down: ["east", "rightTrigger", "right"],
        },
      ],
    });
    expect(fires()).toBeFalsy();

    // The corner of a square stick is not faster than its sides, and a pad can have no axes.
    slots = [pad(0, [1, 1], [0]), { ...pad(3, [], []), buttons: [] }];
    const edge = expect.closeTo(Math.SQRT1_2);
    expect(pads().value).toEqual([
      { index: 0, left: { x: edge, y: edge }, right: centre, down: ["south"] },
      { index: 3, left: centre, right: centre, down: [] },
    ]);
    expect(fires()).toBeTruthy();
  },
);

test.each(backends)(
  "a dead zone out of its range keeps the sticks in theirs, on %s",
  async (backend) => {
    const { padsFrom } = await pages[backend]();
    const slot = { index: 0, connected: true, axes: [0, 0, 1, 1], buttons: [] };
    put("navigator", { getGamepads: () => [slot] });
    const sticks = (deadZone: number) => {
      const [pad] = padsFrom(deadZone).value;
      return [pad?.left, pad?.right];
    };
    const centre = { x: 0, y: 0 };
    const edge = expect.closeTo(Math.SQRT1_2);
    expect(sticks(-0.1)).toEqual([centre, { x: edge, y: edge }]);
    expect(sticks(1.1)).toEqual([centre, centre]);
    expect(sticks(Number.NaN)).toEqual([centre, centre]);
  },
);

test.each(backends)("a browser without gamepads gives an error, on %s", async (backend) => {
  const { pads, fires } = await pages[backend]();
  put("navigator", {
    getGamepads: () => {
      throw new Error("refused");
    },
  });
  expect(pads()._tag).toBe("Err");
  put("navigator", {});
  expect(pads()._tag).toBe("Err");
  expect(fires()).toBeFalsy();
});

const GLOW = "p.setUniforms({ uTime, uGlow: { x: 1, y: 2 } })";
test.each([
  [GLOW, "uTime: number", undefined, "U"],
  [GLOW, "uTime: string", "cannot unify", "U"],
  ["p.setUniforms({ uTime, uGlo: { x: 1, y: 2 } })", "uTime: number", "uGlo", "U"],
  ["p.setUniforms({ uTime })", "uTime: number", "uGlow", "U"],
  ["p.setUniforms({ uTime, uGlow: { x: 1, y: 2 }, uMore: 1 })", "uTime: number", "uMore", "U"],
  // Both shaders of a program take the same record.
  [GLOW, "uTime: number", "uGlow", "{ uTime: number }"],
])("the type of the shader checks `%s` with `%s`", async (call, param, message, vertex) => {
  const src = `import { shader, VertexAt, vertexShader, Vec2, v4 } from "mochi:gpu"
import { ShaderProgram, shaderProgram } from "@mochi-lang/web/webgl"
type U = { uTime: number, uGlow: Vec2 }
let fragment = (u: U, _io: {}) => Some(v4(u.uTime, u.uGlow.x, 0, 1))
let corner = (u: ${vertex}, at: VertexAt) => { position: v4(at.vertex, u.uTime, 0, 1) }
export let make = gl => shaderProgram(gl, vertexShader(corner), shader(fragment))
export let set = (gl, ${param}) => switch make(gl) { | Ok(p) => ${call} | Err(_) => () }
`;
  const entry = new URL("./typed.mochi", import.meta.url).pathname;
  const checked = await checkGraph(entry, src, (path) => readFile(path, "utf8"));
  if (message === undefined) expect(checked._tag).toBe("Ok");
  else expect(checked._tag === "Err" && checked.error[0]?.message).toContain(message);
});
