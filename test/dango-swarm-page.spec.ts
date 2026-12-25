// The page of examples/dango-swarm around the game: hands, sounds and words, with a fake browser.
import { afterEach, expect, test } from "bun:test";
import { repoPath } from "@mochi/test-support";

type Spot = { readonly x: number; readonly y: number };
type Wish = {
  readonly move: Spot;
  readonly aim: Spot;
  readonly isPlace: boolean;
  readonly fire: boolean;
  readonly start: boolean;
};
type Input = {
  readonly listen: (
    canvas: object,
    sticks: (left: unknown, right: unknown) => void,
    onGesture: () => void,
    onKey: (code: string) => void,
  ) => () => Wish;
};
type Sounds = {
  readonly silent: () => object;
  readonly wake: (sounds: object) => void;
  readonly hear: (sounds: object, time: number, sound: string) => void;
};
type Words = {
  readonly teller: (
    isScored: boolean,
  ) => (
    phase: string,
    score: number,
    wave: number,
    health: number,
    power: number,
    isUnder: boolean,
  ) => void;
};

const load = async <T>(name: string): Promise<T> =>
  (await import(repoPath(import.meta.url, `examples/dango-swarm/src/${name}.mochi`))) as T;

const undo: (() => void)[] = [];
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

/** A page with the listeners of the game, and what they did. */
const startPage = async () => {
  const { listen } = await load<Input>("input");
  const canvas = Object.assign(new EventTarget(), { clientWidth: 1000, clientHeight: 500 });
  const page = new EventTarget();
  const window = new EventTarget();
  const did = { gestures: 0, buttons: [] as number[] };
  put("document", page);
  put("addEventListener", window.addEventListener.bind(window));
  put("focus", () => undefined);
  put("navigator", {
    getGamepads: () => [
      {
        connected: true,
        index: 0,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: did.buttons.includes(i) })),
      },
    ],
  });
  const wish = listen(
    canvas,
    () => undefined,
    () => {
      did.gestures += 1;
    },
    () => undefined,
  );
  const mouse = (target: EventTarget, name: string, x: number, y: number) =>
    target.dispatchEvent(
      Object.assign(new Event(name), {
        pointerId: 1,
        pointerType: "mouse",
        clientX: x,
        clientY: y,
      }),
    );
  /** Presses a key while the element with this id has the focus. True: the page took the key. */
  const key = (code: string, id: string): boolean => {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { code });
    Object.defineProperty(event, "target", { value: { id } });
    page.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { canvas, window, did, wish, mouse, key };
};

test("Mochi stops shooting when the mouse button goes up outside the canvas", async () => {
  const { canvas, window, wish, mouse } = await startPage();
  mouse(canvas, "pointerdown", 750, 250);
  expect(wish()).toMatchObject({ fire: true, start: true, isPlace: true, aim: { x: 0.5, y: 0 } });
  // It still aims there.
  mouse(window, "pointermove", 1250, 250);
  expect(wish()).toMatchObject({ fire: true, start: false, aim: { x: 1.5, y: 0 } });
  mouse(window, "pointerup", 1250, 250);
  expect(wish().fire).toBe(false);
});

test("Space and Enter press the button for the sound when it has the focus", async () => {
  const { did, wish, key } = await startPage();
  for (const code of ["Space", "Enter"]) {
    expect(key(code, "sound")).toBe(false);
    expect(wish()).toMatchObject({ start: false, fire: false });
  }
  // The browser may start the sound at these keys.
  expect(did.gestures).toBe(2);
  expect(key("Space", "")).toBe(true);
  expect(wish()).toMatchObject({ start: true, fire: true });
});

test("each new button of a gamepad is a gesture for the sound", async () => {
  const { did, wish } = await startPage();
  const gestures = [[], [0], [0], [0, 7], [7], [], [0], [1]].map((buttons) => {
    did.buttons = buttons;
    wish();
    return did.gestures;
  });
  expect(gestures).toEqual([0, 1, 1, 2, 2, 2, 3, 4]);
});

test("a sound that the browser keeps off is lost, and does not wait", async () => {
  const { silent, wake, hear } = await load<Sounds>("sounds");
  const context = { state: "suspended", voices: 0 };
  const param = {
    setValueAtTime: () => undefined,
    linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  };
  const node = () => ({
    gain: param,
    frequency: param,
    connect: () => undefined,
    stop: () => undefined,
    start: () => {
      context.voices += 1;
    },
  });
  put(
    "AudioContext",
    class {
      get state() {
        return context.state;
      }
      currentTime = 0;
      sampleRate = 4;
      destination = {};
      resume = async () => undefined;
      createGain = node;
      createOscillator = node;
      createBufferSource = node;
      createBuffer = () => ({ copyToChannel: () => undefined });
    },
  );
  const sounds = silent();
  wake(sounds);
  for (let i = 0; i < 9; i++) hear(sounds, i * 100, "shot");
  expect(context.voices).toBe(0);
  context.state = "running";
  hear(sounds, 900, "shot");
  expect(context.voices).toBe(1);
});

/** The words on the page after the start, by the id of the element. */
const startWords = async (isScored: boolean, best: string) => {
  const { teller } = await load<Words>("words");
  const texts: Record<string, string> = {};
  const stored: Record<string, string> = { "dango-swarm-best": best };
  put("document", {
    documentElement: { setAttribute: () => undefined },
    getElementById: (id: string) => ({
      set textContent(text: string) {
        texts[id] = text;
      },
    }),
  });
  put("localStorage", {
    getItem: (key: string) => stored[key] ?? null,
    setItem: (key: string, value: string) => {
      stored[key] = value;
    },
  });
  return { texts, stored, tell: teller(isScored) };
};

test("the title keeps the number of its wave while it fades away", async () => {
  const { texts, tell } = await startWords(true, "0");
  const seen = (
    [
      ["rest", 0],
      ["wave", 1],
      ["rest", 1],
      ["wave", 2],
    ] as const
  ).map(([phase, wave]) => {
    tell(phase, 0, wave, 6, 1, false);
    return [texts.next, texts.wave];
  });
  expect(seen).toEqual([
    ["1", "1"],
    ["1", "1"],
    ["2", "1"],
    ["2", "2"],
  ]);
});

test("a better score from another tab stays", async () => {
  const { texts, stored, tell } = await startWords(true, "50");
  stored["dango-swarm-best"] = "100";
  tell("over", 90, 3, 0, 1, false);
  expect(stored["dango-swarm-best"]).toBe("100");
  expect(texts.best).toBe("100");
});

test("only the score of the player can be the best one", async () => {
  for (const [isScored, best] of [
    [true, "90"],
    [false, "50"],
  ] as const) {
    const { texts, stored, tell } = await startWords(isScored, "50");
    tell("wave", 90, 3, 1, 1, false);
    expect(texts.best).toBe("50");
    tell("over", 90, 3, 0, 1, false);
    expect(texts.best).toBe(best);
    expect(stored["dango-swarm-best"]).toBe(best);
  }
});
