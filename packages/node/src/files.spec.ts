import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "@mochi-lang/bun/preload";

type Task<A> = () => Promise<{ _tag: "Ok"; value: A } | { _tag: "Err" }>;
type Files = {
  readText: (path: string) => Task<string>;
  writeText: (path: string, text: string) => Task<void>;
  removeFolder: (path: string) => Task<void>;
};

const files: Files = await import(new URL("../files.mochi", import.meta.url).href);
const root = await mkdtemp(join(tmpdir(), "mochi-node-"));
afterAll(() => rm(root, { recursive: true, force: true }));

test("a write makes its folders, and a removed folder has no files", async () => {
  const path = join(root, "a/b.txt");
  expect((await files.writeText(path, "é")())._tag).toBe("Ok");
  expect(await files.readText(path)()).toEqual({ _tag: "Ok", value: "é" });
  expect((await files.removeFolder(join(root, "a"))())._tag).toBe("Ok");
  expect((await files.readText(path)())._tag).toBe("Err");
  expect((await files.removeFolder(join(root, "a"))())._tag).toBe("Ok");
});
