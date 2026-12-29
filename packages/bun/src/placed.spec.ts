import { expect, test } from "bun:test";
import { $placed } from "./placed.ts";

const fails = (): never => {
  throw new TypeError("no");
};

test("a failure gets the line and the column of its offset", () => {
  const thrown = (() => {
    try {
      $placed(fails, import.meta.path, 46)();
    } catch (error) {
      return error as Error;
    }
  })();
  expect(thrown?.stack).toBe(`TypeError: no\n    at spec (${import.meta.path}:2:6)`);
});

test("a failure stays as it is when its source is gone, or when it is no error", () => {
  expect($placed(fails, "/nowhere.mochi", 0)).toThrow(new TypeError("no"));
  const text = () => {
    throw "text";
  };
  expect($placed(text, import.meta.path, 0)).toThrow("text");
});
