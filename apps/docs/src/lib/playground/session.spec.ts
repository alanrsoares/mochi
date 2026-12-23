import { beforeEach, expect, test } from "bun:test";
import { DEFAULT_PRESET_CODE } from "./presets.mochi";
import { keepDraft, markedRun, readDraft, takeUnfinishedRun } from "./session";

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
  expect(readDraft()).toBeNull();
  keepDraft("let mine = 1");
  keepDraft(DEFAULT_PRESET_CODE);
  expect(readDraft()).toBe("let mine = 1");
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
