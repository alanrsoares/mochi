import { afterEach, beforeEach, expect, test } from "bun:test";

type Dom = {
  after: (ms: number, run: () => void) => () => void;
  setUrlParam: (name: string, value: string) => void;
  urlParam: (name: string) => unknown;
};

// This package has no generated declarations, so the types are written here.
const { after, setUrlParam, urlParam }: Dom = await import(
  new URL("../dom.mochi", import.meta.url).href
);

const saved = Object.getOwnPropertyDescriptor(globalThis, "document");
let calls: unknown[][];

beforeEach(() => {
  calls = [];
  const document = {
    location: { search: "?code=a%2Bb&x=1", pathname: "/mochi/", hash: "#here" },
    defaultView: { history: { replaceState: (...args: unknown[]) => void calls.push(args) } },
  };
  Object.defineProperty(globalThis, "document", { value: document, configurable: true });
});

afterEach(() => {
  if (saved) Object.defineProperty(globalThis, "document", saved);
  else Reflect.deleteProperty(globalThis, "document");
});

test("urlParam reads a parameter of the address", () => {
  expect(urlParam("code")).toEqual({ _tag: "Some", value: "a+b" });
  expect(urlParam("none")).toEqual({ _tag: "None" });
});

test("setUrlParam keeps the other parts of the address", () => {
  setUrlParam("code", "z:é");
  expect(calls).toEqual([["", "", "/mochi/?code=z%3A%C3%A9&x=1#here"]]);
});

test("after runs once, and not after its cleanup", async () => {
  let runs = 0;
  const run = (): void => {
    runs += 1;
  };
  after(1, run);
  after(1, run)();
  await Bun.sleep(15);
  expect(runs).toBe(1);
});
