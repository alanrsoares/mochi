import { beforeEach, expect, test } from "bun:test";
import { DEFAULT_PRESET_CODE } from "./presets.mochi";
import {
  keepDraft,
  markedRun,
  persistSource,
  readAutorun,
  readDraft,
  readInitialCode,
  sharedSource,
  shareParam,
  takeUnfinishedRun,
} from "./session.mochi";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  },
});
beforeEach(() => store.clear());

test("the draft is the user's own code, never an example", () => {
  keepDraft(DEFAULT_PRESET_CODE);
  expect(readDraft()).toEqual({ _tag: "None" });
  keepDraft("let mine = 1");
  keepDraft(DEFAULT_PRESET_CODE);
  expect(readDraft()).toEqual({ _tag: "Some", value: "let mine = 1" });
});

test("a run that did not return is reported once, on the next visit", () => {
  let duringRun = false;
  markedRun(() => {
    duringRun = takeUnfinishedRun();
  });
  expect(duringRun).toBe(true);
  markedRun(() => undefined);
  expect(takeUnfinishedRun()).toBe(false);
});

test("a first visit starts with an example, and a later one with the source of the last", () => {
  expect(readAutorun()).toBe(true);
  expect(readInitialCode()).toBe(DEFAULT_PRESET_CODE);
  persistSource("let mine = 1");
  expect(readInitialCode()).toBe("let mine = 1");
  persistSource("");
  expect(readInitialCode()).toBe(DEFAULT_PRESET_CODE);
});

test("a link gives its source, and a damaged or an oversized one gives none", async () => {
  const none = { _tag: "Ok", value: { _tag: "None" } } as const;
  const param = await shareParam("let mine = 1")();
  if (param._tag !== "Ok" || param.value._tag !== "Some") throw new Error("no link");
  expect(await sharedSource(param.value.value)()).toEqual({
    _tag: "Ok",
    value: { _tag: "Some", value: "let mine = 1" },
  });
  expect(await sharedSource("z:AAAA")()).toEqual(none);
  expect(await sharedSource("a".repeat(300 * 1024 + 1))()).toEqual(none);
  expect(await shareParam("a".repeat(200 * 1024 + 1))()).toEqual(none);
});
