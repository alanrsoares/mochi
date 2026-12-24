import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  initColorScheme,
  COLOR_SCHEME_KEY as KEY,
  onPrefChange,
  readPref,
  setPref,
} from "./color-scheme.mochi";

const names = [
  "document",
  "localStorage",
  "matchMedia",
  "addEventListener",
  "removeEventListener",
] as const;
const saved = names.map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);

const put = (name: (typeof names)[number], value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};

let store: Map<string, string>;
let shown: Record<string, string>;
let page: EventTarget;
let media: EventTarget & { matches: boolean };

const fromOtherTab = (key: string | null): void => {
  page.dispatchEvent(Object.assign(new Event("storage"), { key }));
};

beforeEach(() => {
  store = new Map();
  shown = {};
  page = new EventTarget();
  media = Object.assign(new EventTarget(), { matches: false });
  const show = (name: string, value: string): void => {
    shown[name] = value;
  };
  put("document", {
    documentElement: { setAttribute: show, style: { setProperty: show } },
  });
  put("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
  put("matchMedia", () => media);
  put("addEventListener", page.addEventListener.bind(page));
  put("removeEventListener", page.removeEventListener.bind(page));
});

afterEach(() => {
  for (const [name, descriptor] of saved)
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
});

test("the page shows the stored preference and follows the system and the other tabs", () => {
  initColorScheme();
  expect(shown).toEqual({ "data-theme": "light", "color-scheme": "light" });

  media.matches = true;
  media.dispatchEvent(new Event("change"));
  expect(shown).toEqual({ "data-theme": "dark", "color-scheme": "dark" });

  store.set(KEY, "light");
  fromOtherTab(KEY);
  expect(shown["data-theme"]).toBe("light");

  // The system has no effect on a preference that is not "system".
  media.dispatchEvent(new Event("change"));
  expect(shown["data-theme"]).toBe("light");
});

test("a preference that is not known reads as system", () => {
  store.set(KEY, "sepia");
  expect(readPref()).toBe("system");
});

test("a browser that refuses the storage and has no media queries still shows a scheme", () => {
  const refuse = (): never => {
    throw new Error("refused");
  };
  put("localStorage", { getItem: refuse, setItem: refuse });
  put("matchMedia", undefined);
  expect(readPref()).toBe("system");
  initColorScheme();
  expect(shown["data-theme"]).toBe("light");
  setPref("dark");
  expect(shown["data-theme"]).toBe("dark");
});

test("the listener ignores other keys, hears a clear, and ends with its cleanup", () => {
  let calls = 0;
  const stop = onPrefChange(() => {
    calls += 1;
  });
  fromOtherTab("other");
  expect(calls).toBe(0);
  fromOtherTab(KEY);
  fromOtherTab(null);
  expect(calls).toBe(2);
  stop();
  fromOtherTab(KEY);
  expect(calls).toBe(2);
});
